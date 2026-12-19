"""Hợp đồng A: dữ liệu trao đổi giữa frontend và backend."""
from __future__ import annotations

from typing import Any, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field

AskStatus = Literal["ok", "needs_clarification", "blocked", "error"]


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    # UUID do giao diện tự sinh cho mỗi cuộc trò chuyện; gửi lại ở các câu sau để hỏi nối tiếp.
    conversation_id: Optional[UUID] = None


class Column(BaseModel):
    name: str
    type: str


class AskResponse(BaseModel):
    query_id: Optional[str] = None
    status: AskStatus
    clarification: Optional[str] = None
    sql: Optional[str] = None
    explanation: Optional[str] = None
    columns: list[Column] = []
    rows: list[list[Any]] = []
    chart: Optional[dict[str, Any]] = None
    warnings: list[str] = []
    meta: dict[str, Any] = {}


class FeedbackRequest(BaseModel):
    query_id: str
    rating: Literal[1, -1]
    comment: Optional[str] = Field(default=None, max_length=2000)
