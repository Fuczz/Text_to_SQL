"""So số mới với lần hỏi trước và lưu câu trả lời (services/memory.py). Không cần CSDL."""
from __future__ import annotations

import datetime as dt

import pytest

from ai.types import UserContext
from backend.app.schemas import AskResponse
from backend.app.services import memory

ADMIN = UserContext("u", "admin", None)
SHOP = [{"name": "ten", "type": "text"}, {"name": "doanh_thu", "type": "numeric"}]
ONE = [{"name": "doanh_thu", "type": "numeric"}]


def _past(rows, columns=ONE, when="2026-12-20T01:00:00+00:00", user=ADMIN):
    return {"created_at": when, "answer": {"scope": memory.scope(user), "columns": columns, "rows": rows}}


def _now(rows, columns=ONE, **kw):
    return AskResponse(status="ok", sql="SELECT 1", columns=columns, rows=rows, **kw)


def test_single_number_goes_up():
    out = memory.with_previous(_now([[1100.0]]), ADMIN, [_past([[1000]])])
    assert not out["same"] and out["asked_at"].startswith("2026-12-20")
    assert out["changes"] == [{"label": "", "column": "doanh_thu", "before": "1.000 đ", "after": "1.100 đ", "up": True, "percent": 10.0}]


def test_rows_are_matched_by_label_not_by_order():
    out = memory.compare(SHOP, [["A", 10], ["B", 20], ["C", 5]], [["B", 20.0], ["A", 15], ["D", 1]])
    assert [(c["label"], c["up"]) for c in out["changes"]] == [("A", True)]
    assert out["changed"] == 1 and out["added"] == ["D"] and out["removed"] == ["C"]
    assert memory.compare(SHOP, [["A", 10], ["B", 0.1 + 0.2]], [["B", 0.3], ["A", 10]]) is None


def test_repeated_labels_are_not_guessed():
    assert memory.compare(SHOP, [["A", 1], ["A", 2]], [["A", 1], ["A", 3]])["changed"] is None
    assert memory.compare(SHOP, [["A", 1], ["A", 2]], [["A", 2], ["A", 1]]) is None


def test_ratio_has_no_percent_and_zero_does_not_divide():
    ratio = memory.compare([{"name": "ty_le_huy", "type": "numeric"}], [[0.04]], [[0.05]])["changes"][0]
    assert ratio["percent"] is None and (ratio["before"], ratio["after"]) == ("4%", "5%")
    assert memory.compare(ONE, [[0]], [[5]])["changes"][0]["percent"] is None
    assert memory.compare(ONE, [[None]], [[5]])["changed"] == 1


def test_unchanged_today_still_compares_with_the_last_different_day():
    marks = [_past([[7]], when="2026-12-21T02:00:00+00:00"), _past([[7]], when="2026-12-21T01:00:00+00:00"), _past([[5]])]
    assert memory.with_previous(_now([[7]]), ADMIN, marks)["asked_at"].startswith("2026-12-20")
    same = memory.with_previous(_now([[7]]), ADMIN, marks[:2])
    assert same["same"] and same["asked_at"].startswith("2026-12-21T01")        # giữ nguyên từ mốc cũ nhất
    assert memory.with_previous(_now([[7]]), ADMIN, []) is None


def test_other_scope_or_cut_result_is_not_compared():
    seller, other = (UserContext("u", "nguoi_ban", None, cua_hang_id=i) for i in (1, 2))
    assert memory.with_previous(_now([[7]]), seller, [_past([[5]], user=other)]) is None
    many = [[str(i), i] for i in range(200)]
    assert memory.with_previous(_now(many, SHOP), ADMIN, [_past(many[:199], SHOP)]) is None


@pytest.mark.parametrize("sql, kept", [
    ("SELECT count(*) AS n FROM demo.khach_hang", True),
    ("SELECT hang_thanh_vien, count(*) FROM demo.khach_hang GROUP BY 1", True),
    ("SELECT ho_ten FROM demo.khach_hang", False),
    ("SELECT count(*) FROM demo.khach_hang WHERE email LIKE 'a%'", False),
    ("SELECT * FROM demo.khach_hang", False),
    ("SELECT k.* FROM demo.khach_hang k", False),
    ("SELECT x.a FROM (SELECT so_dien_thoai AS a FROM khach_hang) x", False),
    ("SELECT khach_hang FROM demo.khach_hang", False),
    ("SELECT k FROM demo.khach_hang k", False),
    ("SELECT * FROM demo.cua_hang", True),
])
def test_personal_data_is_never_saved(sql, kept):
    resp = AskResponse(status="ok", sql=sql, explanation="lời", columns=ONE, rows=[[1]], insight="x")
    packed = memory.pack(resp, ADMIN)
    assert ('"rows"' in packed) == kept and ('"insight"' in packed) == kept and "lời" in packed


def test_result_from_an_approval_is_not_saved():
    manager = UserContext("u", "quan_ly", ["cua_hang"], approval_tables=["don_hang"])
    assert '"rows"' not in memory.pack(AskResponse(status="ok", sql="SELECT count(*) FROM demo.don_hang", columns=ONE, rows=[[1]]), manager)


def test_big_results_keep_only_words_and_nan_is_valid_json():
    def pack(rows):
        return memory.pack(AskResponse(status="ok", sql="SELECT 1", explanation="lời", columns=SHOP, rows=rows), ADMIN)
    big = pack([["x" * 100, i] for i in range(900)])
    assert '"rows"' not in big and "lời" in big
    assert "NaN" not in pack([["a", float("nan")]])


def _saved(user, sql="SELECT count(*) AS n FROM demo.don_hang"):
    import json
    resp = AskResponse(status="ok", sql=sql, explanation="lời", columns=ONE, rows=[[1]])
    return {"id": "1", "sql": sql, "status": "ok", "answer": json.loads(memory.pack(resp, user)), "created_at": dt.datetime.now()}


def test_reopening_follows_todays_rights():
    row = _saved(ADMIN)
    assert memory.unpack(row, ADMIN)["rows"] == [[1]]
    assert memory.unpack(row, UserContext("u", "khach_hang", None, ma_kh="KH1")) is None            # đổi vai trò
    limited = memory.unpack(row, UserContext("u", "admin", ["cua_hang"]))                           # bị rút quyền xem bảng
    assert limited["rows"] == [] and limited["explanation"] == "lời"
    assert memory.unpack({**row, "answer": None}, ADMIN) is None


def test_questions_about_removed_tables_are_not_suggested():
    assert memory.on_known_tables("WITH t AS (SELECT 1 FROM demo.don_hang) SELECT * FROM t")
    assert not memory.on_known_tables("SELECT count(*) FROM demo.sinh_vien")
    assert not memory.on_known_tables(None)
