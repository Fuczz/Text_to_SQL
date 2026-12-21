"""Cuộc trò chuyện đã lưu của từng tài khoản: mở lại, lấy số mới nhất, xóa.

Xóa ở đây là ẩn khỏi tài khoản và bỏ câu trả lời đã lưu. Dòng nhật ký vẫn còn, vì hạn mức câu hỏi trong ngày và nhật ký
kiểm tra của admin đều đếm từ đó.
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text

from ai.types import UserContext
from backend.app.auth import get_current_user
from backend.app.db import app_engine, quick
from backend.app.schemas import AskResponse
from backend.app.services import ask_service, memory

router = APIRouter()

HIDE = "UPDATE app.query_logs SET hidden = true, answer = NULL WHERE user_id = :u AND NOT hidden"


def _hide(user: UserContext, where: str = "", **params: object) -> int:
    with quick(app_engine) as conn:
        return conn.execute(text(HIDE + where), {"u": user.user_id, **params}).rowcount


def _missing(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Không tìm thấy {what}")


@router.get("/conversations")
def conversations(user: UserContext = Depends(get_current_user)) -> list[dict]:
    """50 cuộc gần nhất; tên cuộc là câu hỏi đầu tiên còn lại."""
    with quick(app_engine) as conn:
        rows = conn.execute(
            text("SELECT conversation_id AS id, left((array_agg(question ORDER BY created_at))[1], 200) AS title, count(*) AS turns,"
                 " max(created_at) AS updated_at FROM app.query_logs WHERE user_id = :u AND conversation_id IS NOT NULL AND NOT hidden"
                 " GROUP BY 1 ORDER BY 4 DESC LIMIT 50"),
            {"u": user.user_id},
        ).mappings().all()
    return [{**r, "id": str(r["id"]), "updated_at": r["updated_at"].isoformat()} for r in rows]


@router.get("/conversations/{conversation_id}")
def open_conversation(conversation_id: UUID, user: UserContext = Depends(get_current_user)) -> list[dict]:
    """Tối đa 100 lượt gần nhất, cũ trước. response = None khi câu trả lời cũ không còn xem được."""
    with quick(app_engine) as conn:
        rows = conn.execute(
            text("SELECT id, question, sql, status, answer, created_at FROM app.query_logs"
                 " WHERE user_id = :u AND conversation_id = :c AND NOT hidden ORDER BY created_at DESC LIMIT 100"),
            {"u": user.user_id, "c": conversation_id},
        ).mappings().all()
    if not rows:
        raise _missing("cuộc trò chuyện")
    return [{"id": str(r["id"]), "question": r["question"], "created_at": r["created_at"].isoformat(), "response": memory.unpack(dict(r), user)}
            for r in reversed(rows)]


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: UUID, user: UserContext = Depends(get_current_user)) -> dict:
    if not _hide(user, " AND conversation_id = :c", c=conversation_id):
        raise _missing("cuộc trò chuyện")
    return {"status": "ok"}


@router.delete("/history")
def delete_history(user: UserContext = Depends(get_current_user)) -> dict:
    return {"status": "ok", "deleted": _hide(user)}


@router.delete("/history/{query_id}")
def delete_question(query_id: UUID, user: UserContext = Depends(get_current_user)) -> dict:
    if not _hide(user, " AND id = :q", q=query_id):
        raise _missing("câu hỏi")
    return {"status": "ok"}


@router.post("/history/{query_id}/refresh", response_model=AskResponse)
def refresh(query_id: UUID, user: UserContext = Depends(get_current_user)) -> AskResponse:
    """Chạy lại câu SQL đã lưu để lấy số mới nhất và so với lần trước. Không gọi AI, không tính vào hạn mức."""
    with quick(app_engine) as conn:
        row = conn.execute(text("SELECT question, sql, status, answer FROM app.query_logs WHERE id = :q AND user_id = :u AND NOT hidden"),
                           {"q": query_id, "u": user.user_id}).mappings().first()
    if row is None:
        raise _missing("câu hỏi")
    saved = row["answer"] or {}
    if row["status"] != "ok" or not row["sql"] or saved.get("analysis") or saved.get("forecast"):
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Câu này không chạy lại riêng được. Hãy hỏi lại.")
    return ask_service.run_sql(row["sql"], row["question"], user, saved.get("explanation") or "Số liệu mới nhất.", saved.get("chart"),
                               edited=bool(saved.get("edited")), fresh=True)
