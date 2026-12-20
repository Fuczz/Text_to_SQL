"""Dự báo, kiểm tra chéo và dựng bảng bằng một câu, chạy trên CSDL thử ở máy mình. AI là hàm giả."""
from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from sqlalchemy import text

from backend.tests.test_assistant import _ask, _user, ai, client  # noqa: F401 — dùng chung fixture, tự bỏ qua khi không có CSDL thử
from ai import board
from ai.types import AIResult
from backend.app.db import app_engine
from backend.app.services import boards, crosscheck

META = {"model": "gia/khac", "tokens": 30, "prompt_tokens": 20, "completion_tokens": 10, "cost_usd": 0.001}
SAME = "SELECT count(*) AS n, d.trang_thai AS tt FROM demo.don_hang d GROUP BY d.trang_thai"
DIFFERENT = "SELECT trang_thai, count(*) + 1 AS so_don FROM demo.don_hang GROUP BY 1"
BROKEN = "SELECT khong_co FROM demo.don_hang"


@pytest.fixture()
def second(monkeypatch):
    """second(sql, sql...) đặt các câu AI viết lại, theo thứ tự."""
    def use(*answers):
        left, seen = list(answers), []

        def opinion(question, user, history, *, used_model, again):
            seen.append((question, [t.question for t in history], used_model, again))
            a = left.pop(0)
            return a if isinstance(a, AIResult) else AIResult(status="ok", sql=a, explanation="Cách khác", meta=META)
        monkeypatch.setattr(crosscheck.pipeline, "second_opinion", opinion)
        return seen
    return use


def _check(client, who, query_id):
    return client.post("/check", json={"query_id": query_id}, headers=who)


@pytest.mark.parametrize("answers, verdict, shows_other", [
    ([SAME], "khop", False),
    ([BROKEN, SAME], "khop", False),
    ([DIFFERENT, SAME], "da_so", True),
    ([DIFFERENT, DIFFERENT], "nguoc", True),
    ([DIFFERENT, BROKEN], "khac", True),
    ([BROKEN, BROKEN], "khong_ro", False),
])
def test_verdicts(client, ai, second, answers, verdict, shows_other):
    admin = _user("admin")
    asked = _ask(client, admin, "Số đơn theo trạng thái?")
    second(*answers)
    out = _check(client, admin, asked["query_id"]).json()
    assert out["verdict"] == verdict and bool(out["other"]) == shows_other and out["text"]


def test_check_is_private_logged_and_out_of_history(client, ai, second):
    admin = _user("admin")
    asked = _ask(client, admin, "Số đơn theo trạng thái?")
    seen = second(SAME)
    assert _check(client, _user("admin"), asked["query_id"]).status_code == 404 and not seen
    assert _check(client, admin, asked["query_id"]).status_code == 200 and seen[0][2] == "gia/thu"
    assert [h["question"] for h in client.get("/history", headers=admin).json()] == ["Số đơn theo trạng thái?"]
    with app_engine.connect() as conn:
        tokens = conn.execute(text("SELECT tokens FROM app.query_logs WHERE user_id = :u AND question LIKE 'Kiểm tra chéo%'"), {"u": admin["X-Test-User"]}).scalar_one()
    assert tokens == 30


def test_check_without_ai_says_so(client, ai, second):
    admin = _user("admin")
    asked = _ask(client, admin, "Số đơn theo trạng thái?")
    second(AIResult(status="error"), AIResult(status="error"))
    out = _check(client, admin, asked["query_id"])
    assert out.status_code == 409 and "AI" in out.json()["detail"]


def test_second_sql_still_goes_through_the_guard(client, ai, second):
    manager = _user("quan_ly")
    ai.sql = "SELECT sum(so_don) AS so_don FROM demo.v_doanh_thu_theo_thang"
    asked = _ask(client, manager, "Tổng số đơn?")
    second("SELECT email FROM auth.users", "DELETE FROM demo.don_hang")
    assert _check(client, manager, asked["query_id"]).json()["verdict"] == "khong_ro"


def test_forecast_needs_no_ai(client, ai):
    for role in ("admin", "quan_ly"):
        out = _ask(client, _user(role), "Dự báo doanh thu 3 tháng tới")
        assert out["status"] == "ok" and ai.calls == 0 and len(out["rows"]) == 4
        assert all(p["low"] <= p["value"] <= p["high"] for p in out["forecast"]["points"]) and len(out["forecast"]["methods"]) >= 4


def test_seller_forecast_is_about_one_shop(client, ai):
    everyone = _ask(client, _user("admin"), "Dự báo số đơn tháng sau")["forecast"]
    seller = _user("nguoi_ban")
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.profiles SET cua_hang_id = 1 WHERE user_id = :u"), {"u": seller["X-Test-User"]})
    mine = _ask(client, seller, "Dự báo số đơn tháng sau")["forecast"]
    assert 0 < mine["history"][-1]["value"] < everyone["history"][-1]["value"]
    # Đơn thử tạo trong tháng này có thể vượt mức đoán; dự báo không được thấp hơn số đã có.
    assert mine["points"][0]["value"] >= mine["so_far"]


def _board(monkeypatch, data):
    def chat(system, prompt, **_):
        assert "MỘT câu SELECT" in system and "lịch sử" not in prompt
        return SimpleNamespace(text=json.dumps(data), model="gia/thu", total_tokens=100, latency_ms=1, used_fallback=False,
                               prompt_tokens=80, completion_tokens=20, cost_usd=0.002)
    monkeypatch.setattr(board.llm_gateway, "chat", chat)


def test_board_from_one_sentence(client, monkeypatch):
    by_status = "SELECT trang_thai, count(*) AS so_don FROM demo.don_hang GROUP BY 1"
    _board(monkeypatch, {"status": "ok", "tiles": [
        {"title": "Đơn theo trạng thái", "question": "Số đơn theo trạng thái?", "sql": by_status + ";", "chart": {"type": "bar", "x": "trang_thai", "y": "so_don"}},
        {"title": "Ô lỗi", "question": "Câu lỗi?", "sql": BROKEN},
        {"title": "Ô cấm", "question": "Câu cấm?", "sql": "DELETE FROM demo.don_hang"},
        "rác"]})
    fixes = []

    def repair(question, *_a, **_k):
        fixes.append(question)
        return AIResult(status="ok", sql=by_status, meta=META)
    monkeypatch.setattr(boards.pipeline, "repair_sql", repair)
    admin = _user("admin")
    out = client.post("/boards/draft", json={"request": "theo dõi đơn hàng"}, headers=admin).json()
    good, fixed, banned = out["tiles"]
    assert good["data"]["chart"]["type"] == "bar" and fixed["data"]["rows"] and fixes == ["Câu lỗi?"]
    assert banned["data"] is None and banned["message"] and banned["query_id"] is None
    assert client.get("/pins", headers=admin).json() == []              # mới là bản nháp
    pinned = client.post("/pins", json={"query_id": fixed["query_id"], "title": fixed["title"], "chart": None}, headers=admin).json()
    assert client.post(f"/pins/{pinned['id']}/run", headers=admin).json()["rows"]
    with app_engine.connect() as conn:
        tokens = conn.execute(text("SELECT sum(tokens) FROM app.query_logs WHERE user_id = :u"), {"u": admin["X-Test-User"]}).scalar_one()
    assert tokens == 130


def test_board_unclear_request(client, monkeypatch):
    _board(monkeypatch, {"status": "needs_clarification", "clarification": "Bạn muốn theo dõi gì?", "tiles": []})
    out = client.post("/boards/draft", json={"request": "làm bảng"}, headers=_user("admin")).json()
    assert out["tiles"] == [] and out["message"] == "Bạn muốn theo dõi gì?"
