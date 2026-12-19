"""Hỏi nối tiếp trong một cuộc trò chuyện và danh tính người hỏi trong prompt. Không gọi LLM thật."""
from __future__ import annotations

import os
import uuid
from urllib.parse import urlsplit

import pytest

from ai import pipeline
from ai.types import AIResult, UserContext


def _ctx(role: str, **kw) -> UserContext:
    return UserContext(user_id="u", role=role, allowed_tables=None, **kw)


@pytest.mark.parametrize("ctx, expected", [
    (_ctx("nguoi_ban", cua_hang_id=7), "cua_hang_id = 7"),
    (_ctx("khach_hang", ma_kh="KH000001"), "ma_kh = 'KH000001'"),
    (_ctx("quan_ly"), "toàn sàn"),
])
def test_prompt_says_who_is_asking(monkeypatch, ctx, expected):
    seen: list[str] = []
    monkeypatch.setattr(pipeline, "_call", lambda prompt, model: seen.append(prompt) or AIResult(status="ok", sql="SELECT 1"))
    pipeline.generate_sql("doanh thu của tôi", ctx)
    pipeline.repair_sql("doanh thu của tôi", "SELECT 2", "lỗi", ctx)
    assert all(expected in p and "$user" not in p for p in seen) and len(seen) == 2


URL = os.environ.get("TEST_DATABASE_URL", "")


@pytest.mark.skipif(not URL, reason="chưa đặt TEST_DATABASE_URL")
def test_follow_up_sees_own_turns_only(monkeypatch):
    assert urlsplit(URL).hostname in ("127.0.0.1", "localhost"), "Chỉ chạy test ghi dữ liệu trên CSDL ở máy mình"
    from fastapi import HTTPException
    from sqlalchemy import create_engine, text

    from backend.app.api import routes
    from backend.app.schemas import AskRequest
    from backend.app.services import ask_service

    engine = create_engine(URL.replace("postgresql://", "postgresql+psycopg://", 1))
    monkeypatch.setattr(routes, "app_engine", engine)
    monkeypatch.setattr(ask_service, "app_engine", engine)
    histories: list[list[str]] = []

    def fake(question, user, history):
        histories.append([t.question for t in history])
        return AIResult(status="needs_clarification", clarification="Tháng nào?")

    monkeypatch.setattr(ask_service.pipeline, "generate_sql", fake)
    users = [str(uuid.uuid4()) for _ in range(2)]
    with engine.begin() as conn:
        for u in users:
            conn.execute(text("INSERT INTO auth.users (id, email) VALUES (:u, :e)"), {"u": u, "e": f"{u[:8]}@test.example"})
    me, other = (UserContext(user_id=u, role="quan_ly", allowed_tables=None) for u in users)
    cid = uuid.uuid4()

    for q in ("doanh thu", "tháng này"):
        routes.ask(AskRequest(question=q, conversation_id=cid), me)
    routes.ask(AskRequest(question="câu rời"), me)
    assert histories == [[], ["doanh thu"], []]

    with pytest.raises(HTTPException) as exc:
        routes.ask(AskRequest(question="xem trộm", conversation_id=cid), other)
    assert exc.value.status_code == 404
