"""Kiểu dữ liệu dùng chung giữa module AI và backend (hợp đồng B)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Optional

ROLES = ("admin", "quan_ly", "nguoi_ban", "khach_hang")


@dataclass
class UserContext:
    user_id: str
    role: str
    # None = được hỏi mọi bảng có trong semantic layer; list = chỉ các bảng này.
    allowed_tables: Optional[list[str]]
    cua_hang_id: Optional[int] = None   # dùng cho vai trò nguoi_ban (RLS)
    ma_kh: Optional[str] = None         # dùng cho vai trò khach_hang (RLS)
    approval_tables: list[str] = field(default_factory=list)   # bảng nhạy cảm: hỏi được, nhưng phải có người duyệt


@dataclass
class Turn:
    """Một lượt hỏi trước đó trong cùng cuộc hội thoại."""
    question: str
    sql: Optional[str] = None


@dataclass
class AIResult:
    status: Literal["ok", "needs_clarification", "error"]
    sql: Optional[str] = None
    explanation: Optional[str] = None
    chart_hint: Optional[dict[str, Any]] = None   # {"type": "bar"|"line", "x": "...", "y": "..."}
    clarification: Optional[str] = None
    suggestions: list[str] = field(default_factory=list)   # câu hỏi có thể hỏi tiếp
    meta: dict[str, Any] = field(default_factory=dict)  # model, tokens, độ trễ...
