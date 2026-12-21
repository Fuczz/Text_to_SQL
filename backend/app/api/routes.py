"""Các endpoint REST (hợp đồng A)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text

from ai.semantic import load_semantic_layer, version as semantic_version
from ai.types import Turn, UserContext
from backend.app.api.market import SETTINGS_QUERY, merge_settings
from backend.app.auth import get_current_user, require_admin
from backend.app.db import app_engine, many, quick
from backend.app.schemas import AskRequest, AskResponse, FeedbackRequest
from backend.app.services import ask_service, crosscheck, slots

router = APIRouter()


@router.get("/health")
def health(db: bool = False) -> dict:
    """`/health?db=true` chạm vào CSDL — workflow keepalive dùng để Supabase không bị tạm dừng."""
    if db:
        with quick(app_engine) as conn:
            conn.execute(text("SELECT 1"))
    return {"status": "ok"}


@router.get("/me")
def me(user: UserContext = Depends(get_current_user)) -> dict:
    return {
        "user_id": user.user_id,
        "role": user.role,
        "cua_hang_id": user.cua_hang_id,
        "ma_kh": user.ma_kh,
        "allowed_tables": user.allowed_tables,
    }


def check_daily_limit(user: UserContext) -> None:
    with quick(app_engine) as conn:
        today, saved = many(
            conn,
            ("SELECT count(*) AS so_cau FROM app.query_logs WHERE user_id = :uid AND created_at >= date_trunc('day', now(), 'Asia/Ho_Chi_Minh')"
             " AND model IS NOT NULL AND NOT from_cache",
             {"uid": user.user_id}),
            SETTINGS_QUERY,
        )
    used, limit = today[0]["so_cau"], merge_settings(saved)["cau_hoi_moi_ngay"]
    if used >= limit:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Bạn đã dùng hết {limit} câu hỏi hôm nay.",
        )


def _open_conversation(cid: str, user: UserContext) -> list[Turn]:
    """Tạo cuộc trò chuyện nếu chưa có, trả về 3 lượt gần nhất (cũ trước). Không đọc được của người khác."""
    with app_engine.begin() as conn:
        conn.execute(
            text("INSERT INTO app.conversations (id, user_id) VALUES (:cid, :uid) ON CONFLICT (id) DO NOTHING"),
            {"cid": cid, "uid": user.user_id},
        )
        owner = conn.execute(text("SELECT user_id FROM app.conversations WHERE id = :cid"), {"cid": cid}).scalar_one()
        if str(owner) != user.user_id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Không tìm thấy cuộc trò chuyện")
        rows = conn.execute(
            text(
                "SELECT question, sql FROM app.query_logs"
                " WHERE conversation_id = :cid AND status IN ('ok', 'needs_clarification') AND NOT hidden"
                " ORDER BY created_at DESC LIMIT 3"
            ),
            {"cid": cid},
        ).all()
    return [Turn(question=q, sql=sql) for q, sql in reversed(rows)]


def prepare_question(req: AskRequest, user: UserContext) -> tuple[list[Turn], str | None]:
    """Kiểm tra hạn mức và lấy các lượt trước. Dùng chung cho /ask và /ask/stream."""
    if user.role != "admin":
        check_daily_limit(user)
    if req.conversation_id is None:
        return [], None
    cid = str(req.conversation_id)
    return _open_conversation(cid, user), cid


@router.post("/ask", response_model=AskResponse)
def ask(req: AskRequest, user: UserContext = Depends(get_current_user)) -> AskResponse:
    with slots.slot(user.user_id):
        history, cid = prepare_question(req, user)
        return ask_service.ask(req.question, user, history, cid)


@router.get("/history")
def history(user: UserContext = Depends(get_current_user)) -> list[dict]:
    with quick(app_engine) as conn:
        rows = conn.execute(
            text(
                "SELECT id, question, sql, status, created_at FROM app.query_logs"
                " WHERE user_id = :uid AND NOT hidden AND question NOT LIKE :check ORDER BY created_at DESC LIMIT 50"
            ),
            {"uid": user.user_id, "check": crosscheck.LOG_PREFIX + "%"},
        ).mappings().all()
    return [{**r, "id": str(r["id"]), "created_at": r["created_at"].isoformat()} for r in rows]


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
def feedback(req: FeedbackRequest, user: UserContext = Depends(get_current_user)) -> dict:
    with app_engine.begin() as conn:
        asked = conn.execute(
            text("SELECT user_id, question FROM app.query_logs WHERE id = :qid"), {"qid": req.query_id}
        ).first()
        if asked is None or str(asked.user_id) != user.user_id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Không tìm thấy câu hỏi")
        conn.execute(
            text("INSERT INTO app.feedback (query_id, user_id, rating, comment) VALUES (:qid, :uid, :r, :c)"),
            {"qid": req.query_id, "uid": user.user_id, "r": req.rating, "c": req.comment},
        )
    if req.rating == -1:
        ask_service.forget_answer(asked.question)
    return {"status": "ok"}


@router.get("/semantic-layer")
def get_semantic_layer(_: UserContext = Depends(require_admin)) -> dict:
    return {**load_semantic_layer(), "version": semantic_version()}


@router.get("/admin/logs")
def admin_logs(_: UserContext = Depends(require_admin)) -> list[dict]:
    with quick(app_engine) as conn:
        rows = conn.execute(
            text(
                "SELECT id, user_id, question, sql, status, blocked_reason, attempts,"
                " latency_ms, model, tokens, cost_usd, from_cache, created_at"
                " FROM app.query_logs ORDER BY created_at DESC LIMIT 200"
            )
        ).mappings().all()
    return [
        {**r, "id": str(r["id"]), "user_id": str(r["user_id"]) if r["user_id"] else None,
         "cost_usd": None if r["cost_usd"] is None else float(r["cost_usd"]), "created_at": r["created_at"].isoformat()}
        for r in rows
    ]
