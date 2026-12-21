"""Cửa duy nhất để chạy SQL thay người dùng: câu của AI, câu sửa tay, kết quả ghim, file xuất và truy vấn đã duyệt
đều đi qua đây, nên lần nào cũng kiểm duyệt lại theo quyền HIỆN TẠI của người chạy."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

from sqlalchemy import text

from ai.types import UserContext
from backend.app.config import settings
from backend.app.db import app_engine, quick, run_readonly
from backend.app.guard import check_sql
from backend.app.services import cache


class Blocked(Exception):
    def __init__(self, reason: str, retryable: bool = False, sql: Optional[str] = None) -> None:
        super().__init__(reason)
        self.reason, self.retryable, self.sql = reason, retryable, sql


class NeedsApproval(Exception):
    def __init__(self, reason: str, tables: list[str], sql: str) -> None:
        super().__init__(reason)
        self.reason, self.tables, self.sql = reason, tables, sql


@dataclass
class Outcome:
    sql: str                      # câu để hiển thị và lưu
    columns: list[dict]
    rows: list[list[Any]]
    truncated: bool
    from_cache: bool


def _granted(user: UserContext, sql: str) -> Optional[dict]:
    """Lượt duyệt còn hạn cho đúng câu SQL này của đúng người này."""
    with quick(app_engine) as conn:
        row = conn.execute(
            text("SELECT tables, show_pii FROM app.approval_requests WHERE user_id = :u AND sql = :s"
                 " AND status = 'da_duyet' AND expires_at > now() ORDER BY decided_at DESC LIMIT 1"),
            {"u": user.user_id, "s": sql},
        ).mappings().first()
    return dict(row) if row else None


def run(sql: str, user: UserContext, max_rows: Optional[int] = None, use_grant: bool = True, fresh: bool = False) -> Outcome:
    """Ném Blocked, NeedsApproval hoặc db.QueryError khi không chạy được. fresh=True: bỏ qua kết quả nhớ tạm."""
    limit = max_rows or settings.max_rows
    guard = check_sql(sql, user, limit)
    if guard.needs_approval:
        grant = _granted(user, guard.display_sql) if use_grant else None
        if grant is None:
            raise NeedsApproval(guard.reason, guard.needs_approval, guard.display_sql)
        guard = check_sql(sql, user, limit, approved=grant["tables"], show_pii=grant["show_pii"])
    if not guard.allowed:
        raise Blocked(guard.reason, guard.retryable, guard.display_sql or sql)

    key = (guard.safe_sql, limit, user.role, user.cua_hang_id, user.ma_kh)
    kept = None if fresh else cache.results.get(key)
    if kept is None:
        kept = run_readonly(guard.safe_sql, user, limit)
        if limit <= settings.max_rows:      # file xuất lớn thì không giữ trong bộ nhớ
            cache.results.put(key, kept)
        return Outcome(guard.display_sql, *kept, from_cache=False)
    return Outcome(guard.display_sql, *kept, from_cache=True)
