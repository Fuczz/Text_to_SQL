"""Hai kết nối tới Supabase.

- app_engine  (user postgres):    ghi log, đọc hồ sơ người dùng — schema app.
- demo_engine (user readonly_ai): CHỈ dùng để chạy SQL do AI sinh — schema demo, chỉ đọc.
"""
from __future__ import annotations

import datetime as dt
import time
import uuid
from decimal import Decimal
from typing import Any

import psycopg
from sqlalchemy import Connection, Engine, create_engine, event, exc, text

from ai.types import UserContext
from backend.app.config import settings


def _sqlalchemy_url(url: str) -> str:
    """Chuỗi kết nối copy từ Supabase có dạng postgresql://... → thêm driver psycopg 3."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


# prepare_threshold=None: tắt prepared statement để chạy được qua connection pooler của Supabase.
_connect_args = {"prepare_threshold": None}

IDLE_CHECK_SECONDS = 30


def _make_engine(url: str) -> Engine:
    """Mỗi lượt đi về Supabase tốn hơn 100 ms, nên chỉ thăm dò kết nối đã nằm không lâu (thay cho pool_pre_ping,
    vốn thăm dò mọi lần mượn). LIFO để luôn mượn lại kết nối vừa dùng."""
    engine = create_engine(_sqlalchemy_url(url), pool_size=5, pool_use_lifo=True, connect_args=_connect_args)

    @event.listens_for(engine, "connect")
    @event.listens_for(engine, "checkin")
    def used(_conn: Any, record: Any) -> None:
        record.info["dung_luc"] = time.monotonic()

    @event.listens_for(engine, "checkout")
    def check_idle(conn: Any, record: Any, _proxy: Any) -> None:
        if time.monotonic() - record.info.get("dung_luc", 0.0) < IDLE_CHECK_SECONDS:
            return
        try:
            engine.dialect.do_ping(conn)
        except psycopg.Error as e:
            raise exc.InvalidatePoolError() from e   # pool bỏ các kết nối cũ rồi tự mở kết nối mới

    return engine


app_engine = _make_engine(settings.app_database_url)
demo_engine = _make_engine(settings.demo_database_url)


def quick(engine: Engine) -> Connection:
    """Kết nối không mở giao dịch: bớt hai lượt đi về (BEGIN, ROLLBACK). Dùng cho đường chỉ đọc hoặc MỘT câu ghi đơn lẻ.
    Nhiều câu ghi phải cùng thành công thì vẫn dùng engine.begin()."""
    return engine.execution_options(isolation_level="AUTOCOMMIT").connect()


def many(conn: Connection, *queries: tuple[str, dict[str, Any]]) -> list[list[dict[str, Any]]]:
    """Gửi nhiều câu SELECT trong một lượt đi về (pipeline của psycopg). Tham số viết kiểu :ten như text()."""
    raw = conn.connection.driver_connection
    cursors = []
    with raw.pipeline():
        for sql, params in queries:
            cursors.append(raw.execute(str(text(sql).compile(dialect=conn.dialect)), params))
    return [records(c) for c in cursors]


def records(cur: Any) -> list[dict[str, Any]]:
    names = [d.name for d in (cur.description or [])]
    return [{n: _json_value(v) for n, v in zip(names, row)} for row in cur.fetchall()]


class QueryError(Exception):
    """CSDL báo lỗi khi chạy SQL (thông báo được gửi lại cho AI để tự sửa)."""


class TooExpensive(QueryError):
    """CSDL ước lượng câu này quá nặng nên không chạy."""


def _json_value(value: Any) -> Any:
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (dt.date, dt.datetime, dt.time)):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, list):
        return [_json_value(v) for v in value]
    return str(value)


def _column_type(values: list[Any]) -> str:
    present = [v for v in values if v is not None]
    if present and all(isinstance(v, bool) for v in present):
        return "boolean"
    if present and all(isinstance(v, (int, float, Decimal)) and not isinstance(v, bool) for v in present):
        return "numeric"
    return "text"


def run_readonly(sql: str, user: UserContext, max_rows: int) -> tuple[list[dict], list[list[Any]], bool]:
    """Chạy SQL đã qua Guard trong transaction CHỈ ĐỌC, kèm ngữ cảnh người dùng cho RLS.
    Ước lượng chi phí (EXPLAIN) trước; vượt max_query_cost thì không chạy.

    Trả về (columns, rows, truncated).
    """
    raw = demo_engine.raw_connection()
    try:
        cur = raw.cursor()
        try:
            # Gửi chung một lượt; khối này xong (không lỗi) thì SQL của AI mới được chạy.
            plan = raw.cursor()
            with raw.driver_connection.pipeline():
                cur.execute("SET TRANSACTION READ ONLY")
                cur.execute(
                    "SELECT set_config('statement_timeout', %s, true),"
                    " set_config('TimeZone', 'Asia/Ho_Chi_Minh', true),"     # CURRENT_DATE theo ngày Việt Nam, không theo UTC
                    " set_config('app.role', %s, true),"
                    " set_config('app.cua_hang_id', %s, true),"
                    " set_config('app.ma_kh', %s, true)",
                    (
                        str(settings.statement_timeout_ms),
                        user.role,
                        "" if user.cua_hang_id is None else str(user.cua_hang_id),
                        user.ma_kh or "",
                    ),
                )
                plan.execute("EXPLAIN (FORMAT JSON) " + sql)
            cost = float(plan.fetchone()[0][0]["Plan"]["Total Cost"])
            if cost > settings.max_query_cost:
                raise TooExpensive("Câu này phải đọc quá nhiều dữ liệu. Hãy thu hẹp khoảng thời gian hoặc thêm điều kiện lọc.")
            # Không truyền tham số → psycopg không diễn giải ký tự % trong SQL của AI.
            cur.execute(sql)
            fetched = cur.fetchmany(max_rows + 1)
            names = [d.name for d in (cur.description or [])]
        except psycopg.Error as exc:
            raise QueryError(str(exc).strip()) from exc
        finally:
            cur.close()
            raw.rollback()  # transaction chỉ đọc: không có gì để commit
    finally:
        raw.close()  # trả kết nối về pool

    truncated = len(fetched) > max_rows
    fetched = fetched[:max_rows]
    columns = [
        {"name": name, "type": _column_type([row[i] for row in fetched])}
        for i, name in enumerate(names)
    ]
    rows = [[_json_value(v) for v in row] for row in fetched]
    return columns, rows, truncated
