"""Thời gian từng bước của câu hỏi (migration 009), và khi CSDL chưa có cột đó."""
from __future__ import annotations

from sqlalchemy import text

from backend.tests.test_assistant import _ask, _user, ai, client  # noqa: F401 — dùng chung fixture, tự bỏ qua khi không có CSDL thử
from backend.app.db import app_engine
from backend.app.services import ask_service


def _steps(query_id):
    with app_engine.connect() as conn:
        return conn.execute(text("SELECT steps FROM app.query_logs WHERE id = :i"), {"i": query_id}).scalar_one()


def test_each_step_is_timed_and_shown_to_admin(client, ai):
    admin = _user("admin")
    steps = _steps(_ask(client, admin, "Số đơn theo trạng thái?")["query_id"])
    assert set(steps) == {"ai", "chay", "doc"} and all(isinstance(v, int) and v >= 0 for v in steps.values())
    again = _steps(_ask(client, admin, "Số đơn theo trạng thái?")["query_id"])
    assert "ai" not in again and ai.calls == 1                          # dùng lại SQL đã có: không gọi AI
    found = {s["buoc"]: s for s in client.get("/admin/ai/overview?ngay=1", headers=admin).json()["theo_buoc"]}
    assert list(found)[:3] == ["ai", "chay", "doc"] and found["chay"]["so_cau"] >= 2 and found["ai"]["ten"] == "AI viết SQL"


def test_still_logs_before_migration_009(client, ai, monkeypatch):
    admin = _user("admin")
    with app_engine.begin() as conn:
        conn.execute(text("ALTER TABLE app.query_logs DROP COLUMN steps"))
    try:
        answer = _ask(client, admin, "Số đơn theo trạng thái?")
        assert answer["query_id"] and ask_service._has_steps is False
        assert client.get("/history", headers=admin).json()[0]["question"] == "Số đơn theo trạng thái?"
        assert client.get("/admin/ai/overview", headers=admin).json()["theo_buoc"] == []
    finally:
        with app_engine.begin() as conn:
            conn.execute(text("ALTER TABLE app.query_logs ADD COLUMN IF NOT EXISTS steps jsonb"))
        ask_service._has_steps = True
