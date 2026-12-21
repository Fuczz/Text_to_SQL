"""Lớp kiểm duyệt SQL (hợp đồng C) — Người 2 phụ trách.

Phân tích câu SQL do AI sinh thành cây cú pháp bằng sqlglot rồi kiểm tra:
1. Đúng MỘT câu lệnh, và là SELECT (có thể kèm WITH / UNION).
2. Không chứa lệnh ghi/xóa/sửa ở bất kỳ đâu (kể cả trong CTE), không SELECT ... INTO.
3. Không gọi hàm nguy hiểm (set_config có thể giả mạo vai trò cho RLS, pg_sleep, pg_read_file...).
4. Chỉ đọc schema demo, và chỉ các bảng mà vai trò được phép.
5. Không ghép chéo hai bảng thật mà thiếu điều kiện nối (tích Descartes).
6. Luôn có LIMIT, không vượt quá max_rows.
7. Che cột dữ liệu cá nhân (pii trong Semantic Layer) bằng cách thay bảng gốc bằng bảng con đã che, nên đổi tên cột,
   nối chuỗi hay lọc theo giá trị thật đều không lách được. Khách hàng chỉ thấy dòng của mình (RLS) nên không che.

Đây là lớp chặn thứ hai. Lớp thứ nhất nằm ở CSDL: role readonly_ai chỉ có quyền đọc + RLS.
"""
from __future__ import annotations

from dataclasses import dataclass, field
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
    "repeat", "space", "format", "pad", "lpad", "rpad",   # tạo được chuỗi hàng trăm MB chỉ bằng một dòng
}
BLOCKED_PREFIXES = ("pg_", "lo_", "dblink", "has_", "inet_", "ts_stat", "ts_rewrite", "xpath")
BLOCKED_WORDS = ("_to_xml", "version", "current_user", "session_user", "current_role", "current_catalog", "current_schema")

# Hàm mà sqlglot không nhận ra phải nằm trong danh sách này. Danh sách đen không đủ: PostgreSQL có những hàm chạy một
# chuỗi SQL bên trong (ts_stat, query_to_xml_and_xmlschema...), qua đó gọi được set_config và vượt RLS.
ALLOWED_UNKNOWN_FUNCTIONS = {
    "age", "btrim", "char_length", "clock_timestamp", "cume_dist", "date", "date_part", "date_trunc", "div", "extract",
    "initcap", "isfinite", "justify_days", "left", "length", "ltrim", "make_date", "make_interval", "mod",
    "now", "ntile", "num_nonnulls", "num_nulls", "numeric", "octet_length", "percent_rank", "position", "regexp_count",
    "regexp_match", "regexp_replace", "regexp_split_to_array", "replace", "reverse", "right", "rtrim", "scale",
    "split_part", "starts_with", "statement_timestamp", "string_to_array", "strpos", "substr", "substring", "text",
    "timezone", "to_char", "to_date", "to_number", "to_timestamp", "translate", "trim", "trim_scale", "trunc", "unnest",
    "array_length", "array_to_string", "array_position", "cardinality", "width_bucket", "regr_slope", "regr_intercept",
    "regr_r2", "bool_and", "bool_or", "every", "mode", "greatest", "least", "isodow",
}

_QUERY_TYPES = (exp.Select, exp.Union, exp.Intersect, exp.Except)


@dataclass
class GuardResult:
    allowed: bool
    reason: Optional[str] = None
    safe_sql: Optional[str] = None
    # True khi lỗi là do SQL viết sai cú pháp → nên cho AI tự sửa thay vì chặn hẳn.
    retryable: bool = False
    # Bảng nhạy cảm cần có người duyệt. allowed = False và danh sách này có giá trị → xin duyệt được.
    needs_approval: list[str] = field(default_factory=list)
    # Câu SQL để hiển thị và lưu lại: chưa thêm LIMIT, chưa thay bảng đã che.
    display_sql: Optional[str] = None


def _blocked(reason: str, retryable: bool = False) -> GuardResult:
    return GuardResult(allowed=False, reason=reason, retryable=retryable)


def _function_name(func: exp.Func) -> str:
    if isinstance(func, exp.Anonymous):
        return func.name.lower()   # .name bỏ dấu nháy, nên "set_config"(...) không lách được
    return func.sql_name().lower()


def _bad_function(stmt: exp.Expression) -> Optional[GuardResult]:
    for func in stmt.find_all(exp.Func):
        name = _function_name(func)
        if name in BLOCKED_FUNCTIONS or name.startswith(BLOCKED_PREFIXES) or any(word in name for word in BLOCKED_WORDS):
            return _blocked(f"Không cho phép gọi hàm {name}")
        if isinstance(func, exp.Anonymous) and name not in ALLOWED_UNKNOWN_FUNCTIONS:
            return _blocked(f"Hàm {name} không nằm trong danh sách được dùng, hãy viết cách khác", retryable=True)
    return None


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


def _cross_join(stmt: exp.Expression) -> Optional[str]:
    """Tên bảng được ghép mà không có điều kiện nối nào, hoặc None."""
    for select in stmt.find_all(exp.Select):
        joins = select.args.get("joins") or []
        where = select.args.get("where")
        links = [c for c in (where.find_all(exp.EQ) if where else ())
                 if len({col.table for col in c.find_all(exp.Column)}) > 1 or any(not col.table for col in c.find_all(exp.Column))
                 and len(list(c.find_all(exp.Column))) > 1]
        for join in joins:
            if isinstance(join.this, exp.Table) and join.this.name and not (join.args.get("on") or join.args.get("using") or links):
                if str(join.args.get("method") or "").upper() != "NATURAL" and join.this.db:
                    return join.this.name
    return None


def _masked(column: str, kind: str) -> str:
    if kind == "date":
        return f"date_trunc('year', {column})::date AS {column}"     # giữ năm sinh để còn thống kê theo tuổi
    return (f"CASE WHEN position('@' IN {column}) > 0 THEN left({column}, 1) || '***@' || split_part({column}, '@', 2)"
            f" WHEN {column} ~ '^[0-9+ ]+$' THEN '*****' || right({column}, 3)"
            f" ELSE left({column}, 1) || '***' END AS {column}")


def _mask_tables(stmt: exp.Expression) -> exp.Expression:
    from ai.semantic import load_semantic_layer, pii_columns
    stmt = stmt.copy()
    for column in stmt.find_all(exp.Column):
        if column.args.get("db"):
            column.set("db", None)      # demo.khach_hang.email → khach_hang.email, vì bảng gốc sắp được thay
    for table in list(stmt.find_all(exp.Table)):
        name = table.name.lower()
        hidden = pii_columns(name)
        if not hidden:
            continue
        columns = load_semantic_layer()["tables"][name]["columns"]
        inner = sqlglot.parse_one(
            "SELECT " + ", ".join(_masked(c, (spec or {}).get("type", "")) if c in hidden else c for c, spec in columns.items())
            + f" FROM {ALLOWED_SCHEMA}.{name}", read="postgres")
        alias = table.args.get("alias") or exp.TableAlias(this=exp.to_identifier(table.name))
        table.replace(exp.Subquery(this=inner, alias=alias.copy()))
    return stmt


def check_sql(
    sql: str,
    user: UserContext,
    max_rows: int = 200,
    known_tables: Optional[set[str]] = None,
    *,
    approved: Iterable[str] = (),
    show_pii: bool = False,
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

    display_sql = stmt.sql(dialect="postgres")
    # Kiểm tra cả câu sqlglot viết lại, vì đó mới là câu được chạy: space(n) được viết lại thành REPEAT(' ', n).
    bad = _bad_function(stmt) or _bad_function(sqlglot.parse_one(display_sql, read="postgres"))
    if bad:
        return bad

    if known_tables is None:
        from ai.semantic import all_table_names  # nạp lười: test có thể truyền known_tables
        known_tables = all_table_names()
    known = {t.lower() for t in known_tables}
    allowed = known if user.allowed_tables is None else {t.lower() for t in user.allowed_tables} & known
    allowed |= {t.lower() for t in approved} & known
    sensitive = {t.lower() for t in user.approval_tables} & known
    waiting: list[str] = []

    # Bảng tạm trùng tên bảng thật hoặc bảng hệ thống: bên trong nó vẫn đọc được bảng gốc mà không bị kiểm tra.
    for cte in stmt.find_all(exp.CTE):
        name = cte.alias_or_name.lower()
        if name in known or name.startswith("pg_"):
            return _blocked(f"Bảng tạm không được trùng tên bảng có sẵn ({name}), hãy đặt tên khác", retryable=True)

    for schema, name in _referenced_tables(stmt):
        if schema and schema != ALLOWED_SCHEMA:
            return _blocked(f"Chỉ được truy vấn schema {ALLOWED_SCHEMA} (gặp {schema}.{name})")
        if name not in allowed and name in sensitive:
            waiting.append(name)
        elif name not in allowed:
            return _blocked(f"Vai trò {user.role} không có quyền truy cập bảng {name}")

    lone = _cross_join(stmt)
    if lone:
        return _blocked(f"Bảng {lone} được ghép mà không có điều kiện nối, kết quả sẽ sai và rất nặng", retryable=True)

    if waiting:
        tables = sorted(set(waiting))
        return GuardResult(allowed=False, reason=f"Cần admin duyệt vì dùng dữ liệu nhạy cảm: {', '.join(tables)}",
                           needs_approval=tables, display_sql=display_sql)
    masked = stmt if show_pii or user.role == "khach_hang" else _mask_tables(stmt)
    return GuardResult(allowed=True, safe_sql=_apply_limit(masked, max_rows).sql(dialect="postgres"), display_sql=display_sql)
