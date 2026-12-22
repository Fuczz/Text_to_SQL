"""Sửa máy móc cột tháng 'YYYY-MM' bị so với ngày đầy đủ. Không cần CSDL."""
from __future__ import annotations

import pytest

from ai import sql_fix


@pytest.mark.parametrize("before,after", [
    ("thang_gui >= '2025-01-01' AND thang_gui < '2026-01-01'", "thang_gui >= '2025-01' AND thang_gui < '2026-01'"),
    ("thang BETWEEN '2025-01-01' AND '2025-06-30'", "thang BETWEEN '2025-01' AND '2025-06'"),
    ("thang <= '2024-02-29' AND thang > '2023-12-31'", "thang <= '2024-02' AND thang > '2023-12'"),
    ("thang = '2025-03-01'", "thang = '2025-03'"),
])
def test_month_columns_compared_with_whole_days(before, after):
    fixed = sql_fix.month_literals(f"SELECT 1 FROM demo.v_giao_hang WHERE {before}")
    assert fixed == f"SELECT 1 FROM demo.v_giao_hang WHERE {after}"


@pytest.mark.parametrize("sql", [
    "SELECT 1 FROM demo.v_giao_hang WHERE thang_gui >= '2025-01-15'",          # giữa tháng: không chắc ý, để nguyên
    "SELECT 1 FROM demo.v_giao_hang WHERE thang_gui <= '2025-01-01'",
    "SELECT 1 FROM demo.don_hang WHERE ngay_dat >= '2025-01-01'",               # cột ngày thật
    "SELECT 1 FROM demo.v_giao_hang WHERE thang_gui LIKE '2025-%'",
    "không đọc được ((",
])
def test_everything_else_is_left_alone(sql):
    assert sql_fix.month_literals(sql) == sql
