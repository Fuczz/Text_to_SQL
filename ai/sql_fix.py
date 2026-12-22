"""Sửa những lỗi SQL hay gặp mà sửa máy móc được, không cần hỏi lại AI.

Cột tháng ('YYYY-MM', kiểu chữ) bị so với ngày đầy đủ: thang_gui >= '2025-01-01' loại mất tháng 1, vì so chữ thì '2025-01'
đứng trước '2025-01-01'. Chỉ đổi khi chắc chắn cùng nghĩa: mốc đầu tháng với >=, <, =, mốc cuối tháng với <=, >; còn lại
để nguyên cho Guard và người dùng thấy.
"""
from __future__ import annotations

import calendar
import re
from functools import lru_cache

import sqlglot
from sqlglot import exp

from . import semantic

_DAY = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


@lru_cache(maxsize=8)
def _month_columns(version: int) -> frozenset[str]:
    """Các cột chữ mô tả là 'YYYY-MM' trong Semantic Layer."""
    found = set()
    for table in semantic.load_semantic_layer()["tables"].values():
        for name, column in (table.get("columns") or {}).items():
            if str(column.get("type")) == "text" and "YYYY-MM'" in str(column.get("description") or ""):
                found.add(name)
    return frozenset(found)


def _month(literal: exp.Expression, edge: str) -> str | None:
    """'2025-03-01' → '2025-03' khi là ngày đầu tháng (edge 'first') hoặc ngày cuối tháng (edge 'last')."""
    if not (isinstance(literal, exp.Literal) and literal.is_string):
        return None
    day = _DAY.fullmatch(literal.this)
    if not day:
        return None
    year, month, date = int(day[1]), int(day[2]), int(day[3])
    if not 1 <= month <= 12:
        return None
    wanted = 1 if edge == "first" else calendar.monthrange(year, month)[1]
    return f"{year:04d}-{month:02d}" if date == wanted else None


def _named(node: exp.Expression, columns: frozenset[str]) -> bool:
    return isinstance(node, exp.Column) and node.name in columns


def month_literals(sql: str) -> str:
    """Trả về câu đã sửa, hoặc đúng câu cũ khi không có gì phải sửa hay không đọc được."""
    columns = _month_columns(semantic.version())
    if not columns or not any(c in sql for c in columns) or not _DAY.search(sql):
        return sql
    try:
        tree = sqlglot.parse_one(sql, read="postgres")
    except sqlglot.errors.ParseError:
        return sql
    changed = False
    edges = {exp.GTE: "first", exp.LT: "first", exp.EQ: "first", exp.LTE: "last", exp.GT: "last"}
    for node in list(tree.find_all(exp.GTE, exp.LT, exp.EQ, exp.LTE, exp.GT, exp.Between)):
        if isinstance(node, exp.Between):
            if _named(node.this, columns):
                low, high = _month(node.args["low"], "first"), _month(node.args["high"], "last")
                if low and high:
                    node.set("low", exp.Literal.string(low))
                    node.set("high", exp.Literal.string(high))
                    changed = True
            continue
        if _named(node.this, columns) and (fixed := _month(node.expression, edges[type(node)])):
            node.set("expression", exp.Literal.string(fixed))
            changed = True
    return tree.sql(dialect="postgres") if changed else sql
