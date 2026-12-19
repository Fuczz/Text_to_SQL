"""Hai kết nối tới Supabase.

- app_engine  (user postgres):    ghi log, đọc hồ sơ người dùng — schema app.
- demo_engine (user readonly_ai): CHỈ dùng để chạy SQL do AI sinh — schema demo, chỉ đọc.
"""
from __future__ import annotations

import datetime as dt
import uuid
from decimal import Decimal
from typing import Any

import psycopg
from sqlalchemy import create_engine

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

app_engine = create_engine(
    _sqlalchemy_url(settings.app_database_url), pool_pre_ping=True, connect_args=_connect_args
)
demo_engine = create_engine(
    _sqlalchemy_url(settings.demo_database_url), pool_pre_ping=True, pool_size=5, connect_args=_connect_args
)


class QueryError(Exception):
    """CSDL báo lỗi khi chạy SQL (thông báo được gửi lại cho AI để tự sửa)."""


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

    Trả về (columns, rows, truncated).
    """
    raw = demo_engine.raw_connection()
    try:
        cur = raw.cursor()
        try:
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute(
                "SELECT set_config('statement_timeout', %s, true),"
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
