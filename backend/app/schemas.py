"""Hợp đồng A: dữ liệu trao đổi giữa frontend và backend."""
from __future__ import annotations

from typing import Any, Literal, Optional
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, StringConstraints
from typing_extensions import Annotated

AskStatus = Literal["ok", "needs_clarification", "needs_approval", "blocked", "error"]


def _no_nul(value: str) -> str:
    if "\x00" in value:        # PostgreSQL không lưu được: câu hỏi vẫn tốn lượt AI mà không vào nhật ký, tức không tính hạn mức
        raise ValueError("Câu hỏi có ký tự không hợp lệ")
    return value


Question = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000), AfterValidator(_no_nul)]


class AskRequest(BaseModel):
    question: Question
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
    insight: Optional[str] = None               # nhận xét bằng lời, tính từ kết quả
    anomalies: list[dict[str, Any]] = []        # điểm lệch hẳn mức thường
    suggestions: list[str] = []                 # câu có thể hỏi tiếp
    analysis: Optional[dict[str, Any]] = None   # có khi câu hỏi là "vì sao" (services/analysis.py)
    forecast: Optional[dict[str, Any]] = None   # có khi câu hỏi là "dự báo" (services/forecast.py)
    comparison: Optional[dict[str, Any]] = None # khác gì so với lần hỏi trước của cùng câu SQL (services/memory.py)
    basis: Optional[dict[str, Any]] = None      # câu SQL tính trên bảng nào, lọc gì, nói bằng lời (services/basis.py)
    approval_tables: list[str] = []             # bảng nhạy cảm khiến câu này phải chờ duyệt
    meta: dict[str, Any] = {}


class FeedbackRequest(BaseModel):
    query_id: UUID
    rating: Literal[1, -1]
    comment: Optional[str] = Field(default=None, max_length=2000)
