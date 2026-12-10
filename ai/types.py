"""Kiểu dữ liệu dùng chung giữa module AI và backend (hợp đồng B)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Optional

ROLES = ("admin", "lanh_dao", "can_bo_khoa", "sinh_vien")


@dataclass
class UserContext:
    user_id: str
    role: str
    # None = được hỏi mọi bảng có trong semantic layer; list = chỉ các bảng này.
    allowed_tables: Optional[list[str]]
    khoa_id: Optional[int] = None   # dùng cho vai trò can_bo_khoa (RLS)
    ma_sv: Optional[str] = None     # dùng cho vai trò sinh_vien (RLS)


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
    meta: dict[str, Any] = field(default_factory=dict)  # model, tokens, độ trễ...
