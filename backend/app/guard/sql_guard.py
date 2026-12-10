"""Lớp kiểm duyệt SQL (hợp đồng C) — Người 2 phụ trách.

Phân tích câu SQL do AI sinh thành cây cú pháp bằng sqlglot rồi kiểm tra:
1. Đúng MỘT câu lệnh, và là SELECT (có thể kèm WITH / UNION).
2. Không chứa lệnh ghi/xóa/sửa ở bất kỳ đâu (kể cả trong CTE), không SELECT ... INTO.
3. Không gọi hàm nguy hiểm (set_config có thể giả mạo vai trò cho RLS, pg_sleep, pg_read_file...).
4. Chỉ đọc schema demo, và chỉ các bảng mà vai trò được phép.
5. Luôn có LIMIT, không vượt quá max_rows.

Đây là lớp chặn thứ hai. Lớp thứ nhất nằm ở CSDL: role readonly_ai chỉ có quyền đọc + RLS.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Optional

import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError

from ai.types import UserContext

ALLOWED_SCHEMA = "demo"

_FORBIDDEN_NODE_NAMES = (
    "Insert", "Update", "Delete", "Merge", "Drop", "Create", "Alter", "AlterTable",
    "TruncateTable", "Command", "Grant", "Revoke", "Into", "Copy", "Set",
    "Transaction", "Commit", "Rollback", "Lock",
)
FORBIDDEN_NODES = tuple(getattr(exp, n) for n in _FORBIDDEN_NODE_NAMES if hasattr(exp, n))

BLOCKED_FUNCTIONS = {
    "set_config", "current_setting", "pg_sleep", "pg_read_file", "pg_read_binary_file",
    "pg_ls_dir", "pg_stat_file", "lo_import", "lo_export", "dblink", "dblink_exec",
    "query_to_xml", "table_to_xml", "pg_terminate_backend", "pg_cancel_backend",
}
BLOCKED_PREFIXES = ("pg_", "lo_", "dblink")

_QUERY_TYPES = (exp.Select, exp.Union, exp.Intersect, exp.Except)


@dataclass
class GuardResult:
    allowed: bool
    reason: Optional[str] = None
    safe_sql: Optional[str] = None
    # True khi lỗi là do SQL viết sai cú pháp → nên cho AI tự sửa thay vì chặn hẳn.
    retryable: bool = False


def _blocked(reason: str, retryable: bool = False) -> GuardResult:
    return GuardResult(allowed=False, reason=reason, retryable=retryable)


def _function_name(func: exp.Func) -> str:
    if isinstance(func, exp.Anonymous):
        return str(func.this).lower()
    return func.sql_name().lower()


def _referenced_tables(stmt: exp.Expression) -> Iterable[tuple[str, str]]:
    """(schema, tên bảng) của mọi bảng được đọc, bỏ qua tên CTE."""
    cte_names = {cte.alias_or_name.lower() for cte in stmt.find_all(exp.CTE)}
    for table in stmt.find_all(exp.Table):
        name = (table.name or "").lower()
        schema = (table.db or "").lower()
        if not name:
            continue  # ví dụ FROM generate_series(...): hàm đã được kiểm tra riêng
        if not schema and name in cte_names:
            continue
        yield schema, name


def _apply_limit(stmt: exp.Expression, max_rows: int) -> exp.Expression:
    if isinstance(stmt, exp.Select):
        limit = stmt.args.get("limit")
        if limit is not None:
            value = limit.args.get("expression")
            if isinstance(value, exp.Literal) and value.is_int and int(value.this) <= max_rows:
                return stmt
        return stmt.limit(max_rows)
    # UNION / INTERSECT / EXCEPT: bọc lại rồi đặt LIMIT ở ngoài
    return exp.select("*").from_(stmt.subquery("q")).limit(max_rows)


def check_sql(
    sql: str,
    user: UserContext,
    max_rows: int = 200,
    known_tables: Optional[set[str]] = None,
) -> GuardResult:
    if not sql or not sql.strip():
        return _blocked("SQL rỗng", retryable=True)

    try:
        statements = [s for s in sqlglot.parse(sql, read="postgres") if s is not None]
    except ParseError as exc:
        first_line = str(exc).splitlines()[0] if str(exc) else "lỗi cú pháp"
        return _blocked(f"Không phân tích được SQL: {first_line}", retryable=True)

    if len(statements) != 1:
        return _blocked("Chỉ được phép một câu lệnh")
    stmt = statements[0]

    if not isinstance(stmt, _QUERY_TYPES):
        return _blocked("Chỉ cho phép câu lệnh SELECT")

    forbidden = next(stmt.find_all(*FORBIDDEN_NODES), None)
    if forbidden is not None:
        return _blocked(f"Không cho phép thao tác {forbidden.key.upper()}")

    for func in stmt.find_all(exp.Func):
        name = _function_name(func)
        if name in BLOCKED_FUNCTIONS or name.startswith(BLOCKED_PREFIXES):
            return _blocked(f"Không cho phép gọi hàm {name}")

    if known_tables is None:
        from ai.semantic import all_table_names  # nạp lười: test có thể truyền known_tables
        known_tables = all_table_names()
    known = {t.lower() for t in known_tables}
    allowed = known if user.allowed_tables is None else {t.lower() for t in user.allowed_tables} & known

    for schema, name in _referenced_tables(stmt):
        if schema and schema != ALLOWED_SCHEMA:
            return _blocked(f"Chỉ được truy vấn schema {ALLOWED_SCHEMA} (gặp {schema}.{name})")
        if name not in allowed:
            return _blocked(f"Vai trò {user.role} không có quyền truy cập bảng {name}")

    safe_sql = _apply_limit(stmt, max_rows).sql(dialect="postgres")
    return GuardResult(allowed=True, safe_sql=safe_sql)
