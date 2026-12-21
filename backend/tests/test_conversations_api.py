"""Lưu, mở lại, so sánh và xóa cuộc trò chuyện, chạy trên CSDL thử ở máy mình. AI là hàm giả."""
from __future__ import annotations

import uuid

from sqlalchemy import text

from backend.tests.test_assistant import _user, ai, client  # noqa: F401 — dùng chung fixture, tự bỏ qua khi không có CSDL thử
from backend.app.db import app_engine
from backend.app.services import cache


def _ask(client, who, question, cid=None):
    return client.post("/ask", json={"question": question, "conversation_id": cid}, headers=who).json()


def _pretend_earlier(query_id, value):
    """Coi như lần hỏi đó là hôm qua và lúc ấy ra số khác."""
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.query_logs SET created_at = created_at - interval '1 day',"
                          " answer = jsonb_set(answer, '{rows}', CAST(:r AS jsonb)) WHERE id = :q"), {"r": f"[[{value}]]", "q": query_id})


def test_conversation_is_saved_reopened_and_private(client, ai):
    me, other, cid = _user("admin"), _user("admin"), str(uuid.uuid4())
    first = _ask(client, me, "Số đơn theo trạng thái?", cid)
    _ask(client, me, "Còn tháng này?", cid)
    listed = client.get("/conversations", headers=me).json()
    assert [(c["id"], c["title"], c["turns"]) for c in listed] == [(cid, "Số đơn theo trạng thái?", 2)]
    turns = client.get(f"/conversations/{cid}", headers=me).json()
    assert [t["question"] for t in turns] == ["Số đơn theo trạng thái?", "Còn tháng này?"]
    assert turns[0]["response"]["rows"] == first["rows"] and turns[0]["response"]["meta"]["saved"]

    assert client.get("/conversations", headers=other).json() == []
    for call in (client.get, client.delete):
        assert call(f"/conversations/{cid}", headers=other).status_code == 404
    assert client.delete(f"/history/{first['query_id']}", headers=other).status_code == 404
    assert client.post(f"/history/{first['query_id']}/refresh", headers=other).status_code == 404


def test_new_number_is_compared_and_old_one_is_kept(client, ai):
    me, cid = _user("admin"), str(uuid.uuid4())
    ai.sql = "SELECT count(*) AS so_don FROM demo.don_hang"
    first = _ask(client, me, "Có bao nhiêu đơn?", cid)
    assert first["comparison"] is None
    now = first["rows"][0][0]
    _pretend_earlier(first["query_id"], now - 100)

    cache.results._items = {k: (t, (v[0], [[-1]], v[2])) for k, (t, v) in cache.results._items.items()}   # bộ nhớ tạm đang giữ số cũ
    calls = ai.calls
    again = client.post(f"/history/{first['query_id']}/refresh", headers=me).json()
    assert again["rows"] == [[now]] and ai.calls == calls          # số thật từ CSDL, không gọi AI
    assert not again["comparison"]["same"] and again["comparison"]["changes"][0]["up"]
    kept = client.get(f"/conversations/{cid}", headers=me).json()
    assert kept[0]["response"]["rows"] == [[now - 100]]            # mốc cũ còn nguyên

    cache.results.forget()
    asked = _ask(client, me, "Đếm số đơn giúp tôi")                # câu khác chữ nhưng cùng SQL
    assert asked["comparison"]["changes"][0]["before"] and not asked["comparison"]["same"]
    assert _ask(client, _user("admin"), "Có bao nhiêu đơn?")["comparison"] is None      # không so với số của người khác


def test_delete_hides_but_quota_and_admin_log_remain(client, ai, monkeypatch):
    who, admin, cid = _user("quan_ly"), _user("admin"), str(uuid.uuid4())
    out = _ask(client, who, "Câu sẽ xóa", cid)
    _ask(client, who, "Câu thứ hai", cid)
    assert client.delete(f"/history/{out['query_id']}", headers=who).status_code == 200
    assert client.delete(f"/history/{out['query_id']}", headers=who).status_code == 404
    assert [h["question"] for h in client.get("/history", headers=who).json()] == ["Câu thứ hai"]
    assert client.get("/conversations", headers=who).json()[0]["title"] == "Câu thứ hai"
    assert client.delete(f"/conversations/{cid}", headers=who).status_code == 200
    assert client.get("/conversations", headers=who).json() == [] == client.get("/history", headers=who).json()

    with app_engine.connect() as conn:
        left = conn.execute(text("SELECT count(*), count(answer) FROM app.query_logs WHERE user_id = :u"), {"u": who["X-Test-User"]}).one()
    assert tuple(left) == (2, 0)                                   # nhật ký còn, nội dung trả lời đã bỏ
    assert "Câu sẽ xóa" in [r["question"] for r in client.get("/admin/logs", headers=admin).json()]
    from backend.app.api import routes
    monkeypatch.setattr(routes, "merge_settings", lambda _saved: {"cau_hoi_moi_ngay": 2})
    assert client.post("/ask", json={"question": "xóa rồi hỏi thêm"}, headers=who).status_code == 429


def test_deleted_turns_are_forgotten_by_the_ai(client, ai, monkeypatch):
    from ai.types import AIResult
    from backend.app.services import ask_service
    seen, me, cid = [], _user("admin"), str(uuid.uuid4())
    monkeypatch.setattr(ask_service.pipeline, "generate_sql",
                        lambda q, u, h: seen.append([t.question for t in h]) or AIResult(status="needs_clarification", clarification="?"))
    first = _ask(client, me, "một", cid)
    client.delete(f"/history/{first['query_id']}", headers=me)
    _ask(client, me, "hai", cid)
    _ask(client, me, "ba", cid)
    assert seen == [[], [], ["hai"]]


def test_delete_all_and_dismiss(client, ai):
    me = _user("admin")
    for _ in range(2):
        _ask(client, me, "Số đơn theo trạng thái?")
    assert [f["question"] for f in client.get("/favorites", headers=me).json()["frequent"]] == ["Số đơn theo trạng thái?"]
    client.post("/favorites/dismiss", json={"question": "số đơn theo trạng thái?"}, headers=me)
    assert client.get("/favorites", headers=me).json()["frequent"] == []
    assert len(client.get("/history", headers=me).json()) == 2     # bỏ gợi ý không xóa lịch sử
    assert client.delete("/history", headers=me).json()["deleted"] == 2
    assert client.get("/history", headers=me).json() == []


def test_old_topic_questions_are_not_suggested(client):
    me = _user("admin")
    with app_engine.begin() as conn:
        for _ in range(3):
            conn.execute(text("INSERT INTO app.query_logs (user_id, question, sql, status) VALUES (:u, 'Mỗi khoa có bao nhiêu sinh viên?',"
                              " 'SELECT count(*) FROM demo.sinh_vien', 'ok')"), {"u": me["X-Test-User"]})
    assert client.get("/favorites", headers=me).json()["frequent"] == []


def test_forecast_reopens_whole_and_is_asked_again(client):
    me, cid = _user("admin"), str(uuid.uuid4())
    out = _ask(client, me, "Dự báo doanh thu 3 tháng tới", cid)
    assert out["status"] == "ok" and out["forecast"] and out["comparison"] is None
    saved = client.get(f"/conversations/{cid}", headers=me).json()[0]["response"]
    assert saved["forecast"] == out["forecast"]
    assert client.post(f"/history/{out['query_id']}/refresh", headers=me).status_code == 409


def test_question_from_before_this_feature_can_still_be_refreshed(client):
    me = _user("admin")
    cache.results.forget()
    with app_engine.begin() as conn:
        q = conn.execute(text("INSERT INTO app.query_logs (user_id, question, sql, status) VALUES (:u, 'cũ', 'SELECT count(*) AS n FROM demo.don_hang', 'ok')"
                              " RETURNING id"), {"u": me["X-Test-User"]}).scalar_one()
    out = client.post(f"/history/{q}/refresh", headers=me).json()
    assert out["status"] == "ok" and out["rows"] and out["comparison"] is None and out["meta"]["edited"] is False
