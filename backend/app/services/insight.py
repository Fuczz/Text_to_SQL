"""Đọc kết quả truy vấn: viết nhận xét bằng tiếng Việt và tìm điểm bất thường.

Tính bằng công thức, không nhờ AI: con số trong nhận xét luôn đúng với bảng, không tốn lượt gọi, và dữ liệu không rời
khỏi hệ thống.
"""
from __future__ import annotations

import datetime as dt
import re
from statistics import median
from typing import Any, Optional

MIN_POINTS = 6            # ít điểm hơn thì chưa đủ để gọi điểm nào là bất thường
THRESHOLD = 3.5           # ngưỡng điểm z hiệu chỉnh (Iglewicz & Hoaglin)
MIN_GAP = 0.25            # lệch dưới 25% so với mức thường thì bỏ qua dù điểm z cao

_TIME_NAME = re.compile(r"^(thang|ngay|nam|quy|tuan|gio|thu)(_|$)")
_TIME_VALUE = re.compile(r"^(Quý \d|\d{4}-\d{2}(-\d{2})?)")
_RATIO = re.compile(r"^(ty_le|ti_le)")
_PERCENT = re.compile(r"phan_tram")
_MONEY = re.compile(r"doanh_thu|tien|chi|gia(_|$)|gmv|giam")
_NOT_ADDITIVE = re.compile(r"^(ty_le|ti_le|phan_tram|gia_tri|so_sao|so_ngay|hang$|xep_hang)|_tb$|trung_binh|trung_vi|luy_ke|^gia(_|$)")
_IDENTIFIER = re.compile(r"(^|_)(id|ma)$|^(nam|thang|quy|tuan|ngay|gio|thu|hang|xep_hang)$")


def _number(value: float, column: str) -> str:
    if _RATIO.search(column) and abs(value) <= 1:
        value, unit = value * 100, "%"
    elif _PERCENT.search(column):
        unit = "%"
    else:
        unit = " đ" if _MONEY.search(column) and abs(value) >= 1000 else ""
    shown = f"{value:,.0f}" if abs(value) >= 1000 or float(value).is_integer() else f"{value:,.2f}".rstrip("0").rstrip(".")
    return shown.replace(",", "_").replace(".", ",").replace("_", ".") + unit


def _label(value: Any) -> str:
    text = "(không rõ)" if value is None else "Có" if value is True else "Không" if value is False else str(value)
    month = re.fullmatch(r"(\d{4})-(\d{2})", text)
    if month:
        return f"tháng {int(month[2])}/{month[1]}"
    day = re.match(r"(\d{4})-(\d{2})-(\d{2})", text)
    return f"ngày {int(day[3])}/{int(day[2])}/{day[1]}" if day else text if len(text) <= 60 else text[:57] + "..."


def _series(columns: list[dict], rows: list[list[Any]], chart: Optional[dict]) -> Optional[tuple[str, str, list[tuple[Any, float]]]]:
    """(cột nhãn, cột số, các điểm) đáng đọc nhất trong bảng."""
    names = [c["name"] for c in columns]
    numeric = [i for i, c in enumerate(columns) if c["type"] == "numeric" and not _IDENTIFIER.search(c["name"])]
    if not numeric:
        return None
    wanted = (chart or {}).get("y")
    y = names.index(wanted) if wanted in names and names.index(wanted) in numeric else numeric[0]
    wanted = (chart or {}).get("x")
    others = [i for i in range(len(names)) if i != y]
    if not others:
        return None
    x = names.index(wanted) if wanted in names and wanted != names[y] else next(
        (i for i in others if columns[i]["type"] != "numeric"), others[0])
    points = [(r[x], float(r[y])) for r in rows if isinstance(r[y], (int, float)) and not isinstance(r[y], bool)]
    return names[x], names[y], points


def _split_unfinished(column: str, points: list[tuple[Any, float]]) -> tuple[list[tuple[Any, float]], Optional[Any]]:
    """Bỏ tháng này / hôm nay ra khỏi phép so sánh: kỳ chưa hết thì số luôn thấp, không phải bất thường."""
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date()
    now = {today.isoformat()[:7], today.isoformat()}
    if column.startswith("thang"):
        now.add(today.replace(day=1).isoformat())
    open_ = next((v for v, _ in points if isinstance(v, str) and v.removesuffix("T00:00:00") in now), None)
    return ([p for p in points if p[0] != open_], open_) if open_ else (points, None)


def _is_time(column: str, points: list[tuple[Any, float]]) -> bool:
    labels = [p[0] for p in points]
    looks = bool(_TIME_NAME.search(column)) or all(isinstance(v, str) and _TIME_VALUE.match(v) for v in labels)
    return looks and len(set(map(str, labels))) == len(labels) and (
        labels == sorted(labels, key=lambda v: (str(type(v)), v)) if all(v is not None for v in labels) else False)


def find_anomalies(columns: list[dict], rows: list[list[Any]], chart: Optional[dict] = None) -> list[dict]:
    """Điểm lệch hẳn mức thường của cả cột (z hiệu chỉnh theo trung vị, không bị chính điểm lạ kéo lệch)."""
    series = _series(columns, rows, chart)
    if series is None or len(series[2]) < MIN_POINTS or len({str(p[0]) for p in series[2]}) < len(series[2]):
        return []
    x, y, points = series
    points, _ = _split_unfinished(x, points)
    if len(points) < MIN_POINTS:
        return []
    values = [v for _, v in points]
    middle = median(values)
    spread = median(abs(v - middle) for v in values)
    if spread == 0:
        return []
    found = []
    for label, value in points:
        score = 0.6745 * (value - middle) / spread
        gap = abs(value - middle) / abs(middle) if middle else 1.0
        if abs(score) > THRESHOLD and gap >= MIN_GAP:
            found.append((abs(score), {
                "label": _label(label), "column": y, "value": value, "direction": "cao" if value > middle else "thấp",
                "text": f"{_label(label).capitalize()}: {_number(value, y)}, "
                        f"{'cao' if value > middle else 'thấp'} hơn hẳn mức thường (khoảng {_number(middle, y)}).",
            }))
    return [a for _, a in sorted(found, key=lambda x: -x[0])[:3]]


def describe(columns: list[dict], rows: list[list[Any]], chart: Optional[dict] = None, truncated: bool = False) -> Optional[str]:
    """Một, hai câu tiếng Việt nói kết quả ra sao. None khi không có gì đáng nói ngoài bảng."""
    if not rows:
        return "Không có dữ liệu nào khớp câu hỏi."
    if len(rows) == 1:
        parts = []
        for c, v in zip(columns, rows[0]):
            if v is None:
                shown = "không có dữ liệu"
            elif isinstance(v, (int, float)) and not isinstance(v, bool) and not _IDENTIFIER.search(c["name"]):
                shown = _number(float(v), c["name"])
            else:
                shown = _label(v)
            parts.append((c["name"].replace("_", " "), shown))
        if len(parts) > 5:
            return None
        return "Kết quả: " + "; ".join(f"{n} là {v}" for n, v in parts) + "."

    series = _series(columns, rows, chart)
    if series is None or len(series[2]) < 2:
        return f"Có {len(rows)} dòng{' đầu tiên' if truncated else ''} khớp câu hỏi."
    x, y, points = series
    total = sum(v for _, v in points)
    points, unfinished = _split_unfinished(x, points)
    if len(points) < 2:
        return f"Có {len(rows)} dòng khớp câu hỏi."
    top, low = max(points, key=lambda p: p[1]), min(points, key=lambda p: p[1])
    if top[1] == low[1]:
        return f"Cả {len(points)} dòng đều bằng nhau: {_number(top[1], y)}."
    text = f"Cao nhất là {_label(top[0])} ({_number(top[1], y)}), thấp nhất là {_label(low[0])} ({_number(low[1], y)})"
    if not truncated and len(points) > 2 and not _NOT_ADDITIVE.search(y):
        text += f", tổng cộng {_number(total, y)}"
    text += "."
    if _is_time(x, points):
        first, last = points[0], points[-1]
        if _RATIO.search(y) or _PERCENT.search(y):      # "tỷ lệ tăng 32%" dễ hiểu nhầm, nói thẳng hai đầu
            text += f" {_label(first[0]).capitalize()} là {_number(first[1], y)}, {_label(last[0])} là {_number(last[1], y)}."
        elif first[1]:
            change = 100 * (last[1] - first[1]) / abs(first[1])
            text += (f" Từ {_label(first[0])} đến {_label(last[0])} gần như không đổi." if abs(change) < 1 else
                     f" Từ {_label(first[0])} đến {_label(last[0])} {'tăng' if change > 0 else 'giảm'} {_number(abs(round(change, 1)), 'phan_tram')}.")
    elif not truncated and len(points) > 2 and total > 0 and low[1] >= 0 and not _NOT_ADDITIVE.search(y):
        text += f" Riêng {_label(top[0])} chiếm {_number(round(100 * top[1] / total, 1), 'phan_tram')} của {len(points)} dòng này."
    if unfinished:
        text += f" {_label(unfinished).capitalize()} chưa hết nên không đem ra so sánh."
    return text
