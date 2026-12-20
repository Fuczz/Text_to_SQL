"""Dự báo doanh thu và số đơn theo tháng.

Thử vài cách đoán đơn giản, chọn cách đoán trúng nhất khi "thử lùi": đứng ở từng tháng cũ, chỉ dùng số liệu tới lúc đó để đoán
các tháng sau, rồi so với số thật. Khoảng dao động cũng lấy từ sai số thử lùi, không phải con số tự đặt. Không dùng AI.
"""
from __future__ import annotations

import calendar
import datetime as dt
import math
from typing import Any, Callable, Optional

from ai.analyze import METRICS, month_add
from ai.forecast import ForecastPlan
from ai.types import UserContext
from backend.app.services import runner
from backend.app.services.analysis import CannotAnalyse, period_name, show

MIN_MONTHS = 9
SEASONAL_MONTHS = 15        # cần đủ 12 tháng trước và 3 tháng để so mức tăng
Z80 = 1.28                  # khoảng chứa số thật khoảng 8 trên 10 lần
Series = list[float]


# ---------------------------------------------------------------- các cách đoán, đều trả về mức mỗi ngày của `steps` tháng tới

def _last(y: Series, steps: int) -> Series:
    return [y[-1]] * steps


def _recent(y: Series, steps: int) -> Series:
    return [sum(y[-3:]) / len(y[-3:])] * steps


def _trend(y: Series, steps: int) -> Series:
    """Đường thẳng qua 12 tháng gần nhất."""
    part = y[-12:]
    n = len(part)
    mx, my = (n - 1) / 2, sum(part) / n
    slope = sum((i - mx) * (v - my) for i, v in enumerate(part)) / sum((i - mx) ** 2 for i in range(n))
    return [max(0.0, my + slope * (n - 1 + s - mx)) for s in range(1, steps + 1)]


def _damped(y: Series, steps: int, alpha: float = 0.5, beta: float = 0.2, phi: float = 0.9) -> Series:
    """San bằng hàm mũ, xu hướng yếu dần."""
    level, slope = y[0], y[1] - y[0]
    for v in y[1:]:
        before = level
        level = alpha * v + (1 - alpha) * (level + phi * slope)
        slope = beta * (level - before) + (1 - beta) * phi * slope
    out, total = [], 0.0
    for s in range(1, steps + 1):
        total += phi ** s
        out.append(max(0.0, level + total * slope))
    return out


def _season(y: Series, steps: int) -> Series:
    """Cùng tháng năm ngoái nhân với mức tăng của 3 tháng gần nhất."""
    growth = sum(y[-3:]) / (sum(y[-15:-12]) or math.inf)
    return [y[len(y) - 12 + s] * growth for s in range(steps)]


METHODS: dict[str, tuple[Callable[[Series, int], Series], int]] = {
    "Giữ nguyên mức tháng gần nhất": (_last, 1),
    "Trung bình 3 tháng gần nhất": (_recent, 3),
    "Đường xu hướng 12 tháng": (_trend, 6),
    "Xu hướng yếu dần": (_damped, 3),
    "Cùng kỳ năm ngoái nhân mức tăng": (_season, SEASONAL_MONTHS),
}


def backtest(y: Series, steps: int) -> tuple[dict[str, list[Series]], int]:
    """({cách đoán: sai số tương đối theo từng bước}, số lần thử). Mọi cách được chấm trên cùng những lần thử."""
    methods = {k: m for k, m in METHODS.items() if m[1] <= len(y) - 4}
    first = max(6, *(need for _, need in methods.values()))
    errors: dict[str, list[Series]] = {k: [[] for _ in range(steps)] for k in methods}
    for origin in range(first, len(y)):
        real = y[origin:origin + steps]
        for name, (guess, _) in methods.items():
            for step, (a, b) in enumerate(zip(real, guess(y[:origin], len(real)))):
                if a:
                    errors[name][step].append((b - a) / a)
    return errors, len(y) - first


def predict(y: Series, steps: int) -> dict[str, Any]:
    """y: mức mỗi ngày của từng tháng đã trọn. Trả về điểm dự báo, độ lệch tương đối từng bước và điểm của các cách đoán."""
    errors, trials = backtest(y, steps)
    scores = {}
    for name, by_step in errors.items():
        flat = [abs(e) for step in by_step for e in step]
        if flat:
            scores[name] = sum(flat) / len(flat)
    if not scores:
        raise CannotAnalyse("Số liệu cũ có quá nhiều tháng bằng 0 nên chưa dự báo được.")
    best = min(scores, key=lambda k: scores[k])
    spread, widest = [], 0.0
    for step in errors[best]:
        if len(step) >= 3:                                  # đoán càng xa thì khoảng không được hẹp lại
            widest = max(widest, math.sqrt(sum(e * e for e in step) / len(step)))
        spread.append(widest)
    return {"method": best, "values": METHODS[best][0](y, steps), "spread": spread, "scores": scores, "trials": trials}


def _days(month: str) -> int:
    return calendar.monthrange(int(month[:4]), int(month[5:]))[1]


def run(plan: ForecastPlan, user: UserContext, today: Optional[dt.date] = None) -> tuple[runner.Outcome, dict[str, Any]]:
    today = today or dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date()
    if user.role == "khach_hang":
        raise CannotAnalyse("Dự báo dành cho người bán và quản lý.")
    this_month, label = today.strftime("%Y-%m"), METRICS[plan.metric]
    outcome = runner.run(f"SELECT d.thang AS thang, SUM(d.{plan.metric}) AS {plan.metric} FROM demo.v_doanh_thu_theo_cua_hang d GROUP BY 1 ORDER BY 1", user)
    known = {str(m): float(v or 0) for m, v in outcome.rows}
    done = sorted(m for m in known if m < this_month)
    if not done:
        raise CannotAnalyse("Chưa có tháng nào trọn số liệu để dự báo.")
    months, m = [], done[0]
    while m < this_month:                                   # tháng không có đơn không có dòng trong kết quả
        months.append(m)
        m = month_add(m, 1)
    if len(months) < MIN_MONTHS:
        raise CannotAnalyse(f"Mới có {len(months)} tháng trọn số liệu, cần ít nhất {MIN_MONTHS} tháng để dự báo và tự kiểm tra.")
    # Tính theo mức mỗi ngày, để tháng 2 không bị coi là sụt giảm chỉ vì ngắn.
    series = [known.get(m, 0.0) / _days(m) for m in months]
    got = predict(series, plan.ahead + 1)
    points = []
    for step, (value, spread) in enumerate(zip(got["values"], got["spread"])):
        month = month_add(this_month, step)
        total = value * _days(month)
        points.append({"month": month, "value": total, "low": max(0.0, total * (1 - Z80 * spread)), "high": total * (1 + Z80 * spread)})

    error = got["scores"][got["method"]]
    notes = []
    so_far = known.get(this_month, 0.0)
    if so_far > points[0]["value"]:                         # tháng này chưa hết mà đã hơn mức đoán: số thật thắng
        points[0] = {**points[0], "value": so_far, "low": so_far, "high": max(so_far, points[0]["high"])}
        notes.append(f"Tháng này chưa hết mà đã đạt {show(so_far, plan.metric)}, cao hơn mức đoán từ số cũ. Các tháng sau có thể cũng cao hơn dự báo.")
    if plan.metric == "doanh_thu" and today.day <= 10:
        notes.append(f"Một số đơn của {period_name((months[-1],) * 2)} có thể chưa giao xong, nên số gốc còn tăng thêm.")
    if error > 0.2:
        notes.append("Sai số khi thử lùi khá lớn, chỉ nên dùng để tham khảo.")
    result = {
        "metric": plan.metric, "metric_label": label, "unit": plan.metric,
        "history": [{"month": m, "value": known.get(m, 0.0)} for m in months],
        "so_far": so_far, "points": points, "this_month": this_month,
        "method": got["method"], "error": error, "trials": got["trials"],
        "methods": [{"name": k, "error": v} for k, v in sorted(got["scores"].items(), key=lambda kv: kv[1])],
        "notes": notes,
    }
    result["conclusion"] = _conclude(result)
    columns = [{"name": "thang", "type": "text"}, *({"name": n, "type": "numeric"} for n in ("du_bao", "thap", "cao"))]
    rows = [[p["month"], round(p["value"]), round(p["low"]), round(p["high"])] for p in points]
    return runner.Outcome(outcome.sql, columns, rows, False, outcome.from_cache), result


def _conclude(r: dict[str, Any]) -> list[str]:
    unit, label, points = r["unit"], r["metric_label"].lower(), r["points"]
    last = r["history"][-1]
    final = points[-1]
    name = period_name((final["month"],) * 2)
    lines = [f"Dự báo {label} {name} khoảng {show(round(final['value']), unit)}, nhiều khả năng trong khoảng "
             f"{show(round(final['low']), unit)} đến {show(round(final['high']), unit)}."]
    later = points[1:]
    if len(later) > 1:
        lines.append(f"Cộng {len(later)} tháng sau tháng này: khoảng {show(round(sum(p['value'] for p in later)), unit)}.")
    lines.append(f"Tháng gần nhất đã trọn là {period_name((last['month'],) * 2)}: {show(last['value'], unit)}.")
    lines.append(f"Cách đoán được chọn: {r['method'].lower()}. Thử lùi {r['trials']} lần trên số liệu cũ, trung bình lệch {show(r['error'], 'ty_le')} so với số thật.")
    return lines


def follow_ups(result: dict[str, Any]) -> list[str]:
    other = "so_don" if result["metric"] == "doanh_thu" else "doanh_thu"
    ahead = len(result["points"]) - 1
    last = period_name((result["history"][-1]["month"],) * 2)
    return [f"Dự báo {METRICS[other].lower()} {ahead or 1} tháng tới", f"Vì sao {result['metric_label'].lower()} {last} thay đổi?"]
