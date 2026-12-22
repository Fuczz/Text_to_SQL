"""Nói bằng lời câu SQL lọc gì. Không cần CSDL."""
from __future__ import annotations

import datetime as dt

import pytest

from backend.app.services import basis, insight


def test_filters_in_plain_words():
    found = basis.describe(
        "SELECT sum(tong_thanh_toan) FILTER (WHERE kenh = 'App') FROM demo.don_hang d JOIN demo.cua_hang c ON c.id = d.cua_hang_id"
        " WHERE d.trang_thai IN ('Đã giao', 'Trả hàng') AND d.ngay_dat >= '2025-01-01' AND d.ngay_dat < '2026-01-01'"
        " AND d.ma_giam_gia_id IS NOT NULL AND d.tong_thanh_toan > 500000 AND c.ten_cua_hang ILIKE '%mart%'")
    assert found["tables"] == ["đơn hàng", "cửa hàng"]
    every = {"kênh là “App”", "trạng thái là “Đã giao” hoặc “Trả hàng”", "ngày đặt từ 01/01/2025", "ngày đặt trước 01/01/2026",
             "đã có mã giảm giá", "tổng thanh toán lớn hơn 500.000", "tên cửa hàng chứa “mart”"}
    assert set(found["filters"]) < every and len(found["filters"]) == basis.MAX_FILTERS and found["other"] == 1      # quá 6 thì đếm
    assert "kênh là “App”" in basis.describe("SELECT count(*) FILTER (WHERE kenh = 'App') FROM demo.don_hang")["filters"]


@pytest.mark.parametrize("where,said", [
    ("thang LIKE '2025-%'", "tháng trong năm 2025"),
    ("thang_gui BETWEEN '2026-01' AND '2026-03'", "tháng gửi từ tháng 1/2026 đến tháng 3/2026"),
    ("ngay_dat >= date_trunc('month', CURRENT_DATE)", "ngày đặt từ đầu tháng này"),
    ("ngay_dat >= CURRENT_DATE - INTERVAL '30 days'", "ngày đặt từ 30 ngày trước"),
    ("ngay_giao_thuc_te IS NULL", "chưa có ngày giao thực tế"),
    ("(trang_thai = 'Đã hủy' OR trang_thai = 'Trả hàng')", "trạng thái là “Đã hủy” hoặc trạng thái là “Trả hàng”"),
])
def test_each_kind_of_condition(where, said):
    assert basis.describe(f"SELECT 1 FROM demo.don_hang WHERE {where}")["filters"] == [said]


def test_unknown_conditions_are_counted_not_guessed():
    found = basis.describe("SELECT 1 FROM demo.don_hang WHERE abs(tong_thanh_toan - 5) > 2 AND trang_thai = 'Đã giao'")
    assert found["filters"] == ["trạng thái là “Đã giao”"] and found["other"] == 1
    assert basis.describe("SELECT 1 FROM demo.don_hang")["filters"] == []
    assert basis.describe("không phải SQL ((") is None and basis.describe(None) is None
    with_cte = basis.describe("WITH t AS (SELECT * FROM demo.v_doanh_thu_theo_thang WHERE thang LIKE '2025-%') SELECT * FROM t")
    assert with_cte["tables"] == ["doanh thu theo tháng"]


def test_other_years_are_offered_only_for_one_year():
    now = dt.date.today().year
    one = basis.describe(f"SELECT 1 FROM demo.v_doanh_thu_theo_thang WHERE thang LIKE '{now}-%'")["periods"]
    assert one == [f"Như câu trên nhưng tính cho năm {now - 1}"]
    assert basis.describe("SELECT 1 FROM demo.don_hang WHERE ngay_dat >= '2025-01-01' AND ngay_dat < '2026-01-01'")["periods"] == []


def test_names_get_accents_only_when_every_word_is_known():
    assert insight.name("ngay_giao_thuc_te") == "ngày giao thực tế" and insight.name("cua_hang_id") == "mã cửa hàng"
    assert insight.name("ma_giam_gia_id") == "mã giảm giá" and insight.name("percentile_cont") == "percentile cont"


def test_same_question_in_other_words_reuses_the_sql():
    from backend.app.services.ask_service import _meaning
    same = ["Doanh thu tháng này", "Cho tôi biết doanh số tháng hiện tại là bao nhiêu?", "tháng hiện tại bán được bao nhiêu tiền"]
    assert {_meaning(q) for q in same[:2]} == {"doanh thu tháng này"} and _meaning(same[2]) == "tháng này doanh thu"
    assert _meaning("Số đơn của shop tôi vậy?") == _meaning("Bao nhiêu đơn hàng của cửa hàng tôi")
    for a, b in [("giá > 500", "giá < 500"), ("doanh thu năm nay", "doanh thu năm ngoái"), ("top 5 cửa hàng", "top 3 cửa hàng")]:
        assert _meaning(a) != _meaning(b)
    assert "thế giới" in _meaning("Doanh thu của Thế Giới Phụ Kiện thế")


def test_no_two_known_questions_with_different_sql_share_a_key():
    import collections
    import json
    from pathlib import Path

    from backend.app.services.ask_service import _meaning
    root, found = Path(__file__).parents[2], collections.defaultdict(set)
    for name in ("eval/questions_dev.jsonl", "eval/questions_test.jsonl", "eval/questions_go_nhanh.jsonl", "data/few_shot.jsonl"):
        for line in (root / name).read_text(encoding="utf-8").splitlines():
            if line.strip():
                item = json.loads(line)
                found[_meaning(item["question"])].add(" ".join((item.get("gold_sql") or item.get("sql") or "").split()))
    assert [k for k, sqls in found.items() if len(sqls) > 1] == []
