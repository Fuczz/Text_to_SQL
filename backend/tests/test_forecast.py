"""Đọc câu dự báo và công thức dự báo. Không cần CSDL."""
from __future__ import annotations

import datetime as dt

import pytest

from ai.forecast import understand
from backend.app.services.forecast import backtest, predict

TODAY = dt.date(2026, 12, 20)


@pytest.mark.parametrize("question, metric, ahead", [
    ("Dự báo doanh thu 3 tháng tới", "doanh_thu", 3),
    ("du bao so don hang thang sau", "so_don", 1),
    ("Dự đoán doanh thu hai tháng tới là bao nhiêu?", "doanh_thu", 2),
    ("Dự báo doanh thu quý sau của cửa hàng tôi", "doanh_thu", 3),
    ("Dự báo doanh thu đến tháng 3/2027", "doanh_thu", 3),
    ("Dự báo doanh thu tháng 2", "doanh_thu", 2),
    ("Dự báo số đơn đến hết năm nay", "so_don", 0),
    ("Dự báo doanh thu", "doanh_thu", 3),
])
def test_reads_the_question(question, metric, ahead):
    plan = understand(question, TODAY).plan
    assert (plan.metric, plan.ahead) == (metric, ahead)


@pytest.mark.parametrize("question", [
    "Dự báo doanh thu danh mục Điện tử tháng sau", "Dự báo tỷ lệ hủy đơn tháng sau", "Dự báo doanh thu năm sau", "Dự báo doanh thu tháng 3/2026"])
def test_says_what_it_cannot_do(question):
    asked = understand(question, TODAY)
    assert asked.plan is None and asked.clarification


@pytest.mark.parametrize("question", ["Doanh thu 3 tháng tới hạn", "Dự báo sản phẩm nào sắp hết hàng?", "Doanh thu tháng 11 là bao nhiêu?"])
def test_leaves_other_questions_alone(question):
    assert understand(question, TODAY) is None


def test_steady_growth_is_continued():
    got = predict([100.0 + 5 * i for i in range(24)], 3)
    assert got["method"] == "Đường xu hướng 12 tháng" and got["values"] == pytest.approx([220, 225, 230])
    assert max(got["spread"]) < 0.01


def test_yearly_pattern_is_recognised():
    year = [100, 60, 80, 90, 100, 110, 120, 130, 140, 160, 200, 220]
    got = predict([float(v) for v in year * 3], 2)
    assert got["method"] == "Cùng kỳ năm ngoái nhân mức tăng" and got["values"] == pytest.approx([100, 60])


def test_range_never_narrows_and_backtest_never_peeks():
    noisy = [100, 130, 90, 120, 80, 140, 100, 125, 95, 135, 85, 120, 110, 90, 130, 100, 140, 95, 120.0]
    spread = predict(noisy, 4)["spread"]
    assert spread == sorted(spread) and spread[0] > 0.05
    before, _ = backtest(noisy, 1)
    after, _ = backtest([*noisy[:-1], 999.0], 1)        # đổi tháng cuối chỉ được đổi lần thử cuối
    for name in before:
        assert before[name][0][:-1] == after[name][0][:-1]
