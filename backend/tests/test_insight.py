"""Nhận xét, bất thường, xuất file và lớp che dữ liệu: không cần CSDL, không gọi AI."""
from __future__ import annotations

import datetime as dt
import io
import json
from pathlib import Path

import pytest

from ai import retrieval, semantic
from ai.types import UserContext
from backend.app.guard import check_sql
from backend.app.services import cache, export, insight, knowledge

ADMIN = UserContext("a", "admin", None)
MANAGER = UserContext("m", "quan_ly", semantic.allowed_tables_for_role("quan_ly"),
                      approval_tables=semantic.approval_tables_for_role("quan_ly"))
BUYER = UserContext("b", "khach_hang", semantic.allowed_tables_for_role("khach_hang"), ma_kh="KH000001")


def _cols(**types):
    return [{"name": n, "type": t} for n, t in types.items()]


def test_describe_months():
    rows = [["2025-01", 1_000_000], ["2025-02", 1_500_000], ["2025-03", 2_000_000]]
    text = insight.describe(_cols(thang="text", doanh_thu="numeric"), rows)
    assert "Cao nhất là tháng 3/2025 (2.000.000 đ)" in text
    assert "tổng cộng 4.500.000 đ" in text and "tăng 100%" in text


def test_describe_never_sums_ratios_or_truncated_rows():
    rows = [["A", 0.5], ["B", 0.25], ["C", 0.1]]
    text = insight.describe(_cols(danh_muc="text", ty_le_huy="numeric"), rows)
    assert "50%" in text and "tổng" not in text
    assert insight.describe(_cols(thang="text", ty_le_huy="numeric"), [["2026-01", 0.05], ["2026-02", 0.1]]).endswith(
        "Tháng 1/2026 là 5%, tháng 2/2026 là 10%.")
    assert "tổng" not in insight.describe(_cols(ten="text", so_don="numeric"), [["A", 3], ["B", 2], ["C", 1]], truncated=True)


def test_describe_edge_cases():
    assert "Không có dữ liệu" in insight.describe([], [])
    assert insight.describe(_cols(so_don="numeric"), [[1234]]) == "Kết quả: số đơn là 1.234."
    assert "không có dữ liệu" in insight.describe(_cols(tong_tien="numeric"), [[None]])
    assert "bằng nhau" in insight.describe(_cols(ten="text", so="numeric"), [["A", 2], ["B", 2]])


def test_anomaly_found_and_not_invented():
    cols = _cols(thang="text", doanh_thu="numeric")
    usual = [[f"2025-{m:02d}", 100_000 + 1000 * m] for m in range(1, 10)]
    assert insight.find_anomalies(cols, usual) == []
    found = insight.find_anomalies(cols, [*usual, ["2025-10", 900_000]])
    assert len(found) == 1 and found[0]["direction"] == "cao" and "Tháng 10/2025" in found[0]["text"]
    assert insight.find_anomalies(cols, [["2025-01", 1], ["2025-02", 99]]) == []      # quá ít điểm


def test_unfinished_month_is_not_an_anomaly():
    now = (dt.datetime.now(dt.timezone(dt.timedelta(hours=7)))).strftime("%Y-%m")
    rows = [[f"2020-{m:02d}", 100_000 + 1000 * m] for m in range(1, 10)] + [[now, 5]]
    cols = _cols(thang="text", doanh_thu="numeric")
    assert insight.find_anomalies(cols, rows) == []
    text = insight.describe(cols, rows)
    assert "chưa hết" in text and "thấp nhất là tháng 1/2020" in text


def test_export_files():
    from openpyxl import load_workbook
    cols, rows = _cols(ten="text", so="numeric"), [["=HYPERLINK(\"http://x\")", 5], ["Áo thun", -3]]
    raw = export.to_csv(cols, rows)
    assert raw.startswith(b"\xef\xbb\xbf") and "'=HYPERLINK" in raw.decode("utf-8-sig") and ",-3" in raw.decode("utf-8-sig")
    book = load_workbook(io.BytesIO(export.to_xlsx(cols, rows, "=1+1", "2 dòng")))
    assert book["Ket qua"]["A2"].value.startswith("'=") and book["Ket qua"]["B3"].value == -3
    assert book["Thong tin"]["B1"].value == "'=1+1"


@pytest.mark.parametrize("sql", [
    "SELECT email FROM demo.khach_hang",
    "SELECT k.email AS x FROM demo.khach_hang AS k",
    "SELECT demo.khach_hang.ho_ten FROM demo.khach_hang",
    "WITH t AS (SELECT * FROM demo.khach_hang) SELECT so_dien_thoai FROM t",
    "SELECT ma_kh FROM demo.khach_hang WHERE email = 'a@b.vn'",
    "SELECT (SELECT max(ho_ten) FROM demo.khach_hang) FROM demo.san_pham",
])
def test_every_read_of_customers_goes_through_the_mask(sql):
    result = check_sql(sql, ADMIN)
    assert result.allowed and result.safe_sql.count("demo.khach_hang") == result.safe_sql.count("FROM (SELECT ma_kh")
    assert "***" in result.safe_sql and "***" not in result.display_sql


def test_owner_is_not_masked_and_sensitive_tables_wait():
    assert "***" not in check_sql("SELECT email FROM demo.khach_hang", BUYER).safe_sql
    sql = "SELECT tinh_thanh, count(*) FROM demo.khach_hang GROUP BY 1"
    waiting = check_sql(sql, MANAGER)
    assert not waiting.allowed and waiting.needs_approval == ["khach_hang"]
    assert "***" in check_sql(sql, MANAGER, approved=["khach_hang"]).safe_sql
    assert "***" not in check_sql(sql, MANAGER, approved=["khach_hang"], show_pii=True).safe_sql
    # Duyệt một bảng không mở bảng khác, và không mở bảng vai trò không được phép xin.
    assert check_sql("SELECT count(*) FROM demo.don_hang", MANAGER, approved=["khach_hang"]).needs_approval == ["don_hang"]
    assert not check_sql("SELECT count(*) FROM demo.thanh_toan", MANAGER).needs_approval


@pytest.mark.parametrize("sql,ok", [
    ("SELECT count(*) FROM demo.don_hang a, demo.don_hang b", False),
    ("SELECT count(*) FROM demo.don_hang CROSS JOIN demo.san_pham", False),
    ("SELECT count(*) FROM demo.don_hang a, demo.khach_hang b WHERE a.ma_kh = b.ma_kh", True),
    ("SELECT count(*) FROM demo.don_hang a JOIN demo.khach_hang b USING (ma_kh)", True),
    ("WITH t AS (SELECT count(*) AS n FROM demo.don_hang) SELECT d.id, t.n FROM demo.cua_hang d CROSS JOIN t", True),
])
def test_missing_join_condition(sql, ok):
    assert check_sql(sql, ADMIN).allowed is ok


def test_cache_expires_and_forgets():
    c = cache.TimedCache(60, size=2)
    for i in range(3):
        c.put(i, i)
    assert c.get(0) is None and c.get(2) == 2
    c.forget(lambda k: k == 2)
    assert c.get(2) is None and c.get(1) == 1
    old = cache.TimedCache(0)
    old.put(1, 1)
    assert old.get(1) is None


def test_overlay_cannot_change_structure_or_rights():
    clean = knowledge.clean_overlay({"tables": {"don_hang": {"description": "Mô tả mới", "pii": True, "columns": {"trang_thai": "TT"}}},
                                     "roles": {"quan_ly": "*"}, "metrics": None, "synonyms": None})
    assert clean == {"tables": {"don_hang": {"description": "Mô tả mới", "columns": {"trang_thai": "TT"}}}}
    roles = semantic.load_semantic_layer()["roles"]
    try:
        semantic.set_overlay({**clean, "roles": {"quan_ly": {"tables": "*"}}}, 7)
        layer = semantic.load_semantic_layer()
        assert layer["tables"]["don_hang"]["description"] == "Mô tả mới" and layer["roles"] == roles and semantic.version() == 7
        assert semantic.pii_columns("khach_hang")
    finally:
        semantic.set_overlay({}, 0)
    with pytest.raises(ValueError):
        knowledge.clean_overlay({"tables": {"khong_co": {"description": "x"}}})
    with pytest.raises(ValueError):
        knowledge.clean_overlay({"metrics": {"xau": {"sql": "1; DROP TABLE demo.don_hang"}}})


def test_test_questions_are_refused_as_examples():
    root = Path(__file__).resolve().parents[2]
    questions = [json.loads(line)["question"] for line in (root / "eval/questions_test.jsonl").read_text(encoding="utf-8").splitlines()]
    stored = knowledge.TEST_HASHES.read_text(encoding="utf-8").split()
    assert sorted(map(knowledge.question_hash, questions)) == stored, "đổi bộ test thì phải tạo lại data/test_questions.sha256"
    assert "bộ test" in knowledge.problem_with(questions[0].upper() + " ?", "SELECT 1")


def test_learned_examples():
    sql = knowledge.generalize("SELECT * FROM demo.don_hang WHERE cua_hang_id = 12", "nguoi_ban", 12, None)
    assert sql.endswith("{cua_hang_id}") and knowledge.problem_with("câu lạ chưa có ở đâu", sql) is None
    assert "cụ thể" in knowledge.problem_with("câu lạ chưa có ở đâu", "SELECT * FROM demo.don_hang WHERE ma_kh = 'KH000123'")
    before = len(retrieval.load_examples())
    try:
        retrieval.set_learned([{"question": "zebra tím bay ngang trời", "sql": "SELECT 1 AS x FROM demo.don_hang"}])
        assert len(retrieval.load_examples()) == before + 1
        assert retrieval.retrieve_examples("zebra tím bay ngang trời", 3, ADMIN)[0]["question"].startswith("zebra")
    finally:
        retrieval.set_learned([])


def test_month_numbers_of_this_year_skip_the_unfinished_month():
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).month
    cols = _cols(thang="text", doanh_thu_nam_ngoai="numeric", doanh_thu_nam_nay="numeric", phan_tram_tang_truong="numeric")
    rows = [[f"{m:02d}", 100.0, 100.0 + m, -99.0 if m == now else float(m)] for m in range(1, 13)]
    text = insight.describe(cols, rows, {"x": "thang", "y": "phan_tram_tang_truong"})
    assert f"Tháng {now} chưa hết" in text and "-99" not in text and "thấp nhất là tháng" in text
    # Cột của năm ngoái, hay câu không nói năm nào: đủ 12 tháng, không bỏ tháng nào.
    assert "chưa hết" not in insight.describe(cols, rows, {"x": "thang", "y": "doanh_thu_nam_ngoai"})
    plain = _cols(thang="numeric", so_don="numeric")
    counts = [[m, 10 + m] for m in range(1, 13)]
    assert "chưa hết" not in insight.describe(plain, counts, None, False, "Số đơn từng tháng năm 2025")
    assert "chưa hết" in insight.describe(plain, counts, None, False, "Số đơn từng tháng năm nay")


def test_column_names_are_readable():
    assert insight.name("phan_tram_tang_truong") == "phần trăm tăng trưởng" and insight.name("doanh_thu_nam_ngoai") == "doanh thu năm ngoái"
    assert insight.name("cot_la") == "cot la"          # không biết thì không đoán dấu
