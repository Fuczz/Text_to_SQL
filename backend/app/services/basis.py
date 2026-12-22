"""Nói bằng lời câu SQL đã tính trên dữ liệu nào: bảng nào, lọc điều kiện gì.

Người dùng không đọc SQL vẫn kiểm tra được AI có hiểu đúng ý không ("sao lại chỉ tính đơn đã giao?"). Đọc thẳng từ câu SQL
đã chạy, không nhờ AI, nên lời giải thích luôn khớp với số liệu. Điều kiện nào không dịch được thì đếm vào "điều kiện khác",
không đoán.
"""
from __future__ import annotations

import datetime as dt
import re
from typing import Any, Optional

import sqlglot
from sqlglot import exp

from backend.app.services import insight

MAX_FILTERS = 6
_UNIT = {"YEAR": "năm", "QUARTER": "quý", "MONTH": "tháng", "WEEK": "tuần", "DAY": "ngày"}
_START = {"YEAR": "đầu năm nay", "QUARTER": "đầu quý này", "MONTH": "đầu tháng này", "WEEK": "đầu tuần này", "DAY": "hôm nay"}
_INTERVAL = re.compile(r"^\s*(\d+)\s*(year|month|week|day)s?\s*$", re.I)
_INTERVAL_NAME = {"year": "năm", "month": "tháng", "week": "tuần", "day": "ngày"}


class _Unknown(Exception):
    pass


def _column(node: exp.Expression) -> str:
    if isinstance(node, exp.Cast):
        node = node.this
    if not isinstance(node, exp.Column):
        raise _Unknown
    return insight.name(node.name)


def _when(text: str) -> str:
    """'2025-01-01' → 01/01/2025, '2025-03' → tháng 3/2025, chữ khác giữ nguyên."""
    day = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})(?:[ T]00:00(?::00)?)?", text)
    if day:
        return f"{day[3]}/{day[2]}/{day[1]}"
    month = re.fullmatch(r"(\d{4})-(\d{2})", text)
    return f"tháng {int(month[2])}/{month[1]}" if month else f"“{text}”"


def _number(text: str) -> str:
    value = float(text)
    shown = f"{value:,.0f}" if value.is_integer() else f"{value:,.4f}".rstrip("0")
    return shown.replace(",", "_").replace(".", ",").replace("_", ".")


def _value(node: exp.Expression) -> str:
    if isinstance(node, exp.Cast):
        return _value(node.this)
    if isinstance(node, exp.Literal):
        return _when(node.this) if node.is_string else _number(node.this)
    if isinstance(node, exp.Boolean):
        return "có" if node.this else "không"
    if isinstance(node, (exp.CurrentDate, exp.CurrentTimestamp)):
        return "hôm nay"
    if isinstance(node, (exp.TimestampTrunc, exp.DateTrunc)):
        unit = str(node.args.get("unit").this if isinstance(node.args.get("unit"), exp.Var) else node.args.get("unit") or "").strip("'").upper()
        if unit in _START and isinstance(node.this, (exp.CurrentDate, exp.CurrentTimestamp)):
            return _START[unit]
    if isinstance(node, exp.Sub) and isinstance(node.expression, exp.Interval):
        base, gap = _value(node.this), _interval(node.expression)
        return f"{gap} trước" if base == "hôm nay" else f"{gap} trước {base}"
    if isinstance(node, exp.Add) and isinstance(node.expression, exp.Interval):
        return f"{_interval(node.expression)} sau {_value(node.this)}"
    raise _Unknown


def _interval(node: exp.Interval) -> str:
    raw = f"{node.this.this if isinstance(node.this, exp.Literal) else node.this} {node.args.get('unit').name if node.args.get('unit') else ''}"
    found = _INTERVAL.match(raw.strip("' ").replace("'", ""))
    if not found:
        raise _Unknown
    return f"{found[1]} {_INTERVAL_NAME[found[2].lower()]}"


def _say(node: exp.Expression) -> str:
    if isinstance(node, exp.Paren):
        return _say(node.this)
    if isinstance(node, exp.Or):
        return f"{_say(node.this)} hoặc {_say(node.expression)}"
    if isinstance(node, exp.Not):
        inner = node.this
        if isinstance(inner, exp.In):
            return f"{_column(inner.this)} không phải {_list(inner)}"
        if isinstance(inner, (exp.Like, exp.ILike)):
            return f"{_column(inner.this)} không {_like(inner)}"
        if isinstance(inner, exp.Is):
            return f"đã có {_column(inner.this)}"
        raise _Unknown
    if isinstance(node, exp.Is) and isinstance(node.expression, exp.Null):
        return f"{'đã có' if node.args.get('negate') else 'chưa có'} {_column(node.this)}"
    if isinstance(node, exp.EQ):
        return f"{_column(node.this)} là {_value(node.expression)}"
    if isinstance(node, exp.NEQ):
        return f"{_column(node.this)} khác {_value(node.expression)}"
    words = {exp.GTE: "từ", exp.GT: "sau", exp.LTE: "đến hết", exp.LT: "trước"}
    for kind, word in words.items():
        if isinstance(node, kind):
            if isinstance(node.this, exp.Column):
                return f"{_column(node.this)} {word if _is_time(node.expression) else _math(kind)} {_value(node.expression)}"
            raise _Unknown
    if isinstance(node, exp.Between):
        return f"{_column(node.this)} từ {_value(node.args['low'])} đến {_value(node.args['high'])}"
    if isinstance(node, exp.In):
        return f"{_column(node.this)} là {_list(node)}"
    if isinstance(node, (exp.Like, exp.ILike)):
        return f"{_column(node.this)} {_like(node)}"
    raise _Unknown


def _math(kind: type) -> str:
    return {exp.GTE: "từ", exp.GT: "lớn hơn", exp.LTE: "không quá", exp.LT: "nhỏ hơn"}[kind]


def _is_time(node: exp.Expression) -> bool:
    if isinstance(node, exp.Cast):
        node = node.this
    if isinstance(node, exp.Literal):
        return node.is_string and bool(re.match(r"\d{4}-\d{2}", node.this))
    return not isinstance(node, exp.Literal)


def _list(node: exp.In) -> str:
    values = node.expressions
    if not values or len(values) > 6:
        raise _Unknown
    shown = [_value(v) for v in values]
    return shown[0] if len(shown) == 1 else ", ".join(shown[:-1]) + " hoặc " + shown[-1]


def _like(node: exp.Expression) -> str:
    pattern = node.expression
    if not (isinstance(pattern, exp.Literal) and pattern.is_string):
        raise _Unknown
    text = pattern.this
    year = re.fullmatch(r"(\d{4})-%", text)
    if year:
        return f"trong năm {year[1]}"
    month = re.fullmatch(r"(\d{4})-(\d{2})-?%", text)
    if month:
        return f"trong tháng {int(month[2])}/{month[1]}"
    core = text.strip("%")
    if not core or "%" in core or "_" in core:
        raise _Unknown
    if text.startswith("%") and text.endswith("%"):
        return f"chứa “{core}”"
    return f"bắt đầu bằng “{core}”" if text.endswith("%") else f"kết thúc bằng “{core}”" if text.startswith("%") else f"là “{core}”"


def _parts(node: exp.Expression) -> list[exp.Expression]:
    while isinstance(node, exp.Paren):
        node = node.this
    return [*_parts(node.this), *_parts(node.expression)] if isinstance(node, exp.And) else [node]


def _joins_columns(node: exp.Expression) -> bool:
    """Điều kiện nối hai bảng (a.id = b.a_id) chỉ là cách ghép dữ liệu, không phải bộ lọc."""
    return isinstance(node, exp.EQ) and isinstance(node.this, exp.Column) and isinstance(node.expression, exp.Column)


def _periods(tree: exp.Expression) -> list[str]:
    """Câu hỏi tiếp để xem cùng phép tính cho năm khác, khi câu SQL chỉ nói tới đúng một năm."""
    years = {int(m) for lit in tree.find_all(exp.Literal) if lit.is_string for m in re.findall(r"^(20\d\d)(?:-|$)", lit.this)}
    if len(years) != 1:
        return []
    year, now = years.pop(), dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).year
    return [f"Như câu trên nhưng tính cho năm {y}" for y in (year - 1, year + 1) if 2025 <= y <= now]


def describe(sql: Optional[str]) -> Optional[dict[str, Any]]:
    """{"tables", "filters", "other": số điều kiện không dịch được, "periods": câu hỏi đổi kỳ}, hoặc None khi không đọc được."""
    if not sql:
        return None
    try:
        tree = sqlglot.parse_one(sql, read="postgres")
    except sqlglot.errors.ParseError:
        return None
    ctes = {c.alias_or_name for c in tree.find_all(exp.CTE)}
    tables = list(dict.fromkeys(insight.name(t.name.removeprefix("v_")) for t in tree.find_all(exp.Table) if t.name and t.name not in ctes))
    filters, other = [], 0
    for clause in tree.find_all(exp.Where, exp.Filter):
        condition = clause.this if isinstance(clause, exp.Where) else clause.expression
        condition = condition.this if isinstance(condition, exp.Where) else condition
        if condition is None:
            continue
        for part in _parts(condition):
            if _joins_columns(part):
                continue
            try:
                said = _say(part)
            except (_Unknown, AttributeError, KeyError, TypeError):
                other += 1
                continue
            if said not in filters:
                filters.append(said)
    other += max(0, len(filters) - MAX_FILTERS)
    if not tables:
        return None
    return {"tables": tables, "filters": filters[:MAX_FILTERS], "other": other, "periods": _periods(tree)}
