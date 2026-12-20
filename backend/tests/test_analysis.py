"""Phân tích nguyên nhân: đọc câu hỏi và công thức (không cần CSDL). Phần chạy trên CSDL ở test_analysis_api.py."""
from __future__ import annotations

import datetime as dt
import json

import pytest

from ai import analyze
from ai.types import Turn, UserContext
from backend.app.services import analysis

TODAY = dt.date(2026, 12, 20)
ADMIN = UserContext("u", "admin", None)


@pytest.mark.parametrize("question, metric, current, baseline, direction", [
    ("Vì sao doanh thu tháng 2/2026 giảm?", "doanh_thu", "2026-02", "2026-01", "giam"),
    ("vi sao doanh thu thang 2 giam", "doanh_thu", "2026-02", "2026-01", "giam"),
    ("Tại sao số đơn tháng 11/2026 tăng so với cùng kỳ năm ngoái?", "so_don", "2026-11", "2025-11", "tang"),
    ("Vì sao doanh thu tháng 1/2026 giảm?", "doanh_thu", "2026-01", "2025-12", "giam"),
    ("Nguyên nhân giao trễ tháng 2 năm 2026 cao", "ty_le_tre_han", "2026-02", "2026-01", "tang"),
    ("Vì sao tỷ lệ hủy đơn tháng 3 tăng so với tháng 1?", "ty_le_huy", "2026-03", "2026-01", "tang"),
    ("Vì sao doanh thu giảm?", "doanh_thu", "2026-11", "2026-10", "giam"),
])
def test_common_questions_need_no_ai(question, metric, current, baseline, direction):
    assert analyze.wants_analysis(question)
    plan = analyze.by_rules(question, TODAY)
    assert (plan.metric, plan.current, plan.baseline, plan.direction) == (metric, (current,) * 2, (baseline,) * 2, direction)


def test_quarter_and_year():
    assert analyze.by_rules("Vì sao doanh thu quý 2/2026 tăng?", TODAY).baseline == ("2026-01", "2026-03")
    assert analyze.by_rules("Vì sao doanh thu quý 1/2026 tăng?", TODAY).baseline == ("2025-10", "2025-12")
    assert analyze.by_rules("Vì sao số đơn năm 2026 tăng so với năm 2025?", TODAY).current == ("2026-01", "2026-12")


@pytest.mark.parametrize("question", [
    "Vì sao doanh thu của Lumo tháng 2 giảm?",          # tên cửa hàng: luật không được lờ đi
    "Vì sao doanh thu laptop tháng 2 giảm?",
    "Vì sao doanh thu và số đơn tháng 2 giảm?",
    "Vì sao doanh thu giảm so với tháng 1?",
    "Vì sao doanh thu tháng 1 thấp hơn tháng 3?",       # kỳ so sánh nằm sau
])
def test_rules_give_up_when_unsure(question):
    assert analyze.by_rules(question, TODAY) is None


@pytest.mark.parametrize("question", ["Doanh thu tháng 2 là bao nhiêu?", "Lý do hủy đơn phổ biến nhất", "Vì sao trời mưa?", "Top 5 cửa hàng"])
def test_other_questions_take_the_normal_road(question):
    assert not analyze.wants_analysis(question)


def test_short_follow_up_needs_history():
    assert not analyze.wants_analysis("Vì sao vậy?")
    assert analyze.wants_analysis("Vì sao vậy?", [Turn("Doanh thu tháng 2/2026")])


def _reply(monkeypatch, **data):
    resp = analyze.llm_gateway.LLMResponse(json.dumps(data), "gia/thu", 10, 5, 1, False)
    monkeypatch.setattr(analyze.llm_gateway, "chat", lambda *a, **k: resp)
    return analyze.understand("Vì sao doanh thu của Lumo tháng 2 giảm?", ADMIN, today=TODAY)


def test_ai_fills_the_plan(monkeypatch):
    got = _reply(monkeypatch, status="ok", metric="doanh_thu", current=["2026-02", "2026-02"], shop="Lumo", direction="giam")
    assert got.plan.shop == "Lumo" and got.plan.baseline == ("2026-01", "2026-01") and got.meta["tokens"] == 15
    assert _reply(monkeypatch, status="not_analysis") is None
    assert _reply(monkeypatch, status="needs_clarification", clarification="Hỏi gì?").clarification == "Hỏi gì?"
    for bad in ({"metric": "DROP TABLE", "current": ["2026-02", "2026-02"]}, {"metric": "so_don", "current": ["tháng 2"]},
                {"metric": "so_don", "current": ["2026-02", "2026-02"], "baseline": ["2026-03", "2026-03"]}):
        assert _reply(monkeypatch, status="ok", **bad).clarification


def test_no_ai_is_an_error_not_a_guess(monkeypatch):
    def down(*_a, **_k):
        raise analyze.llm_gateway.LLMError("hết lượt")
    monkeypatch.setattr(analyze.llm_gateway, "chat", down)
    got = analyze.understand("Vì sao doanh thu của Lumo tháng 2 giảm?", ADMIN, today=TODAY)
    assert got.plan is None and got.error


# ---------------------------------------------------------------- công thức

def test_factors_add_up():
    then = {"so_don": 2395, "so_don_da_giao": 2188, "doanh_thu": 5_445_892_000}
    now = {"so_don": 2228, "so_don_da_giao": 2052, "doanh_thu": 3_843_439_000}
    got = analysis.factors(then, now, (31, 28))
    assert len(got) == 4 and sum(f["contribution"] for f in got) == pytest.approx(now["doanh_thu"] - then["doanh_thu"])
    assert [f["name"] for f in analysis.factors(then, now, (30, 30))][0] == "Số đơn mỗi ngày"      # số ngày bằng nhau thì không nêu
    assert analysis.factors({**then, "doanh_thu": 0}, now, (30, 30)) == []


def _rows(*groups, square=None):
    keys = ("gia_tri_truoc", "gia_tri_nay", "nen_truoc", "nen_nay")
    return [{"nhom": name, **dict(zip(keys, v)), **({"binh_phuong_truoc": v[0] * square, "binh_phuong_nay": v[1] * square} if square else {})}
            for name, *v in groups]


def test_a_big_group_is_not_blamed_for_being_big():
    change, groups = analysis.split_groups(_rows(("To", 9000, 8100, 9000, 8100), ("Nhỏ", 1000, 900, 1000, 900), square=1), "sum")
    assert change == -1000 and not any(g["standout"] or g["dominant"] for g in groups)


def test_the_odd_group_stands_out():
    _, groups = analysis.split_groups(_rows(("A", 5000, 5000, 5000, 5000), ("B", 5000, 5000, 5000, 5000), ("C", 1000, 100, 1000, 100), square=1), "sum")
    assert groups[0]["name"] == "C" and groups[0]["standout"]


def test_few_huge_orders_are_flagged_with_doubt():
    _, groups = analysis.split_groups(_rows(("A", 1000, 1000, 100, 100), ("B", 1000, 100, 2, 1), square=500), "sum")
    assert groups[0]["name"] == "B" and groups[0]["dominant"] and not groups[0]["standout"]


@pytest.mark.parametrize("kind, totals", [("ratio", (1, 1)), ("parts", (2000, 2100))])
def test_ratio_parts_add_up(kind, totals):
    change, groups = analysis.split_groups(_rows(("A", 50, 160, 1000, 900), ("B", 40, 42, 1000, 1100), ("Mới", 0, 5, 0, 100)), kind, totals)
    assert sum(g["contribution"] for g in groups) == pytest.approx(change)
    assert groups[0]["name"] == "A" and groups[0]["standout"]


def test_unfinished_period_compares_equal_days():
    plan = analyze.Plan("doanh_thu", ("2026-12", "2026-12"), ("2026-11", "2026-11"))
    window = analysis.Window(plan, TODAY, TODAY)
    assert window.days["now"] == (dt.date(2026, 12, 1), TODAY) and window.length("then") == 19 and window.notes
    with pytest.raises(analysis.CannotAnalyse):         # chỉ đọc được số theo tháng
        analysis.Window(plan, None, TODAY)
    with pytest.raises(analysis.CannotAnalyse):
        analysis.Window(plan, TODAY, dt.date(2026, 12, 1))


def test_numbers_are_written_the_vietnamese_way():
    assert analysis.show(3_843_439_000, "doanh_thu") == "3,84 tỷ đ" and analysis.show(1234, "so_don") == "1.234"
    assert analysis.show(0.2561, "ty_le") == "25,6%" and analysis.show_gap(-0.0032, "ty_le") == "0,32 điểm phần trăm"
    assert analysis.period_name(("2026-04", "2026-06")) == "quý 2/2026"
