"""API của trợ lý, chạy trên CSDL thử ở máy mình (xem test_market.py). AI được thay bằng hàm giả nên không tốn lượt gọi."""
from __future__ import annotations

import json
import os
import uuid
from urllib.parse import urlsplit

import pytest

if not os.environ.get("TEST_DATABASE_URL"):
    pytest.skip("chưa đặt TEST_DATABASE_URL", allow_module_level=True)

from fastapi import Header  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from ai import semantic  # noqa: E402
from ai.types import AIResult, UserContext  # noqa: E402
from backend.app.auth import get_current_user  # noqa: E402
from backend.app.config import settings  # noqa: E402
from backend.app.db import app_engine  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.services import ask_service, cache  # noqa: E402

for url in (settings.app_database_url, settings.demo_database_url):
    if urlsplit(url).hostname not in ("127.0.0.1", "localhost"):
        pytest.skip("APP_DATABASE_URL và DEMO_DATABASE_URL phải trỏ vào máy mình", allow_module_level=True)


def _login(x_test_user: str = Header()) -> UserContext:
    with app_engine.connect() as conn:
        p = conn.execute(text("SELECT role, cua_hang_id, ma_kh FROM app.profiles WHERE user_id = :u"), {"u": x_test_user}).mappings().one()
    return UserContext(x_test_user, p["role"], semantic.allowed_tables_for_role(p["role"]), p["cua_hang_id"], p["ma_kh"],
                       semantic.approval_tables_for_role(p["role"]))


def _user(role: str) -> dict[str, str]:
    uid = str(uuid.uuid4())
    with app_engine.begin() as conn:
        conn.execute(text("INSERT INTO auth.users (id, email) VALUES (:u, :e)"), {"u": uid, "e": f"{uid[:8]}@test.example"})
        conn.execute(text("UPDATE app.profiles SET role = :r WHERE user_id = :u"), {"r": role, "u": uid})
    return {"X-Test-User": uid}


@pytest.fixture()
def client():
    app.dependency_overrides[get_current_user] = _login
    with TestClient(app) as c:
        cache.answers.forget()
        cache.results.forget()
        yield c
    app.dependency_overrides.clear()
    with app_engine.begin() as conn:      # trả lớp ngữ nghĩa và câu mẫu về như cũ
        conn.execute(text("DELETE FROM app.semantic_versions"))
        conn.execute(text("DELETE FROM app.few_shot_examples WHERE 'phan_hoi' = ANY(tags)"))
    semantic.set_overlay({}, 0)


@pytest.fixture()
def ai(monkeypatch):
    """Đặt ai.sql là câu AI sẽ trả về; ai.calls đếm số lần gọi."""
    class Fake:
        sql, calls = "SELECT trang_thai, count(*) AS so_don FROM demo.don_hang GROUP BY 1 ORDER BY 2 DESC", 0

    def generate(question, user, history):
        Fake.calls += 1
        return AIResult(status="ok", sql=Fake.sql, explanation="Giải thích", suggestions=["Câu tiếp"],
                        meta={"model": "gia/thu", "tokens": 30, "prompt_tokens": 20, "completion_tokens": 10, "cost_usd": 0.001})
    monkeypatch.setattr(ask_service.pipeline, "generate_sql", generate)
    return Fake


def _ask(client, who, question="câu thử"):
    return client.post("/ask", json={"question": question}, headers=who).json()


def test_answer_has_insight_cost_and_is_remembered(client, ai):
    admin = _user("admin")
    first = _ask(client, admin, "Số đơn theo trạng thái?")
    assert first["status"] == "ok" and first["insight"].startswith("Cao nhất là") and first["suggestions"] == ["Câu tiếp"]
    assert first["meta"]["cost_usd"] == 0.001 and not first["meta"]["answer_from_cache"]
    again = _ask(client, admin, "số đơn theo  trạng thái")
    assert again["rows"] == first["rows"] and again["meta"]["answer_from_cache"] and again["meta"]["cost_usd"] == 0 and ai.calls == 1
    client.post("/feedback", json={"query_id": again["query_id"], "rating": -1}, headers=admin)
    _ask(client, admin, "Số đơn theo trạng thái?")
    assert ai.calls == 2            # báo sai thì AI phải làm lại
    _ask(client, _user("quan_ly"), "Số đơn theo trạng thái?")
    assert ai.calls == 3            # vai trò khác không dùng chung câu trả lời


def test_stream_reports_steps(client, ai):
    with client.stream("POST", "/ask/stream", json={"question": "hỏi"}, headers=_user("admin")) as r:
        events = [json.loads(line[6:]) for line in r.iter_lines() if line.startswith("data: ")]
    assert [e["step"] for e in events[:-1]] == ["viet_sql", "kiem_duyet", "chay", "doc_ket_qua"]
    assert events[-1]["result"]["status"] == "ok"


def test_too_expensive_is_stopped(client, ai, monkeypatch):
    monkeypatch.setattr(settings, "max_query_cost", 1)
    out = _ask(client, _user("admin"))
    assert out["status"] == "blocked" and "quá nhiều dữ liệu" in out["explanation"]


def test_edited_sql_still_goes_through_the_guard(client):
    admin = _user("admin")
    ok = client.post("/sql", json={"sql": "SELECT count(*) AS so FROM demo.san_pham;", "question": "q"}, headers=admin).json()
    assert ok["status"] == "ok" and ok["query_id"]
    for bad in ("DELETE FROM demo.san_pham", "SELECT * FROM app.profiles"):
        assert client.post("/sql", json={"sql": bad, "question": "q"}, headers=admin).json()["status"] == "blocked"
    for role in ("khach_hang", "nguoi_ban"):
        assert client.post("/sql", json={"sql": "SELECT 1", "question": "q"}, headers=_user(role)).status_code == 403


def test_masked_in_results_and_files(client, ai):
    admin = _user("admin")
    ai.sql = "SELECT ho_ten, email, so_dien_thoai, ngay_sinh FROM demo.khach_hang ORDER BY ma_kh LIMIT 5"
    out = _ask(client, admin)
    for name, email, phone, born in out["rows"]:
        assert name.endswith("***") and "***@" in email and phone.startswith("*****") and (born is None or born.endswith("-01-01"))
    for fmt in ("csv", "xlsx"):
        r = client.post("/export", json={"query_id": out["query_id"], "format": fmt}, headers=admin)
        assert r.status_code == 200 and r.headers["X-Row-Count"] == "5"
    assert client.post("/export", json={"query_id": out["query_id"], "format": "csv"}, headers=_user("admin")).status_code == 404


def test_approval_flow(client, ai):
    manager, admin, other = _user("quan_ly"), _user("admin"), _user("quan_ly")
    ai.sql = "SELECT email FROM demo.khach_hang ORDER BY ma_kh LIMIT 3"
    out = _ask(client, manager)
    assert out["status"] == "needs_approval" and out["rows"] == [] and out["approval_tables"] == ["khach_hang"]
    body = {"query_id": out["query_id"], "reason": "Chăm sóc khách"}
    assert client.post("/approvals", json=body, headers=other).status_code == 404
    rid = client.post("/approvals", json=body, headers=manager).json()["id"]
    assert client.post("/approvals", json=body, headers=manager).status_code == 409
    assert client.post(f"/approvals/{rid}/run", headers=manager).status_code == 404            # chưa duyệt
    assert client.post(f"/approvals/{rid}/decide", json={"approve": True}, headers=manager).status_code == 403
    assert client.post(f"/approvals/{rid}/decide", json={"approve": False}, headers=admin).status_code == 422
    assert client.post(f"/approvals/{rid}/decide", json={"approve": True}, headers=admin).status_code == 200
    assert client.post(f"/approvals/{rid}/decide", json={"approve": True}, headers=admin).status_code == 409
    rows = client.post(f"/approvals/{rid}/run", headers=manager).json()["rows"]
    assert len(rows) == 3 and all("***@" in r[0] for r in rows)
    assert client.post(f"/approvals/{rid}/run", headers=other).status_code == 404
    assert _ask(client, other)["status"] == "needs_approval"                                    # lượt duyệt không dùng chung
    assert [a["id"] for a in client.get("/approvals", headers=other).json()] == []
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.approval_requests SET expires_at = now() - interval '1 minute' WHERE id = :i"), {"i": rid})
    assert client.post(f"/approvals/{rid}/run", headers=manager).status_code == 403
    assert client.get("/approvals", headers=manager).json()[0]["status"] == "het_han"


def test_admin_may_allow_personal_data(client, ai):
    manager, admin = _user("quan_ly"), _user("admin")
    ai.sql = "SELECT email FROM demo.khach_hang ORDER BY ma_kh LIMIT 3"
    rid = client.post("/approvals", json={"query_id": _ask(client, manager)["query_id"], "reason": "Cần gọi"}, headers=manager).json()["id"]
    client.post(f"/approvals/{rid}/decide", json={"approve": True, "show_pii": True}, headers=admin)
    rows = client.post(f"/approvals/{rid}/run", headers=manager).json()["rows"]
    assert all("***" not in r[0] for r in rows)
    assert "***" in _ask(client, admin)["rows"][0][0]                                           # người khác vẫn bị che


def test_favorites_and_pins(client, ai):
    admin, other = _user("admin"), _user("admin")
    out = _ask(client, admin, "Đơn theo trạng thái")
    _ask(client, admin, "Đơn theo trạng thái")
    assert client.get("/favorites", headers=admin).json()["frequent"][0]["times"] == 2
    for _ in range(2):
        client.post("/favorites", json={"question": "Đơn theo trạng thái"}, headers=admin)
    got = client.get("/favorites", headers=admin).json()
    assert len(got["saved"]) == 1 and got["frequent"] == []
    client.delete(f"/favorites/{got['saved'][0]['id']}", headers=other)
    assert len(client.get("/favorites", headers=admin).json()["saved"]) == 1

    body = {"query_id": out["query_id"], "title": "Trạng thái", "chart": {"type": "bar", "x": "trang_thai", "y": "so_don"}}
    assert client.post("/pins", json=body, headers=other).status_code == 404
    pins = [client.post("/pins", json=body, headers=admin).json()["id"] for _ in range(2)]
    assert client.post(f"/pins/{pins[0]}/run", headers=admin).json()["rows"] == out["rows"]
    assert client.post(f"/pins/{pins[0]}/run", headers=other).status_code == 404
    client.put("/pins/order", json={"ids": pins[::-1]}, headers=admin)
    assert [p["id"] for p in client.get("/pins", headers=admin).json()] == pins[::-1]
    client.delete(f"/pins/{pins[0]}", headers=admin)
    assert len(client.get("/pins", headers=admin).json()) == 1


def test_semantic_versions(client):
    admin = _user("admin")
    now = client.get("/semantic-layer", headers=admin).json()["version"]
    body = {"base_version": now, "note": "thử", "tables": {"don_hang": {"description": "Đơn mới"}}}
    v1 = client.put("/semantic-layer", json=body, headers=admin).json()["version"]
    assert client.get("/semantic-layer", headers=admin).json()["tables"]["don_hang"]["description"] == "Đơn mới"
    assert client.put("/semantic-layer", json=body, headers=admin).status_code == 409           # người sau không đè người trước
    assert client.put("/semantic-layer", json=body, headers=_user("quan_ly")).status_code == 403
    v2 = client.post("/semantic-layer/versions/0/restore", headers=admin).json()["version"]
    assert v2 > v1 and client.get("/semantic-layer", headers=admin).json()["tables"]["don_hang"]["description"] != "Đơn mới"
    client.post(f"/semantic-layer/versions/{v1}/restore", headers=admin)
    assert client.get("/semantic-layer", headers=admin).json()["tables"]["don_hang"]["description"] == "Đơn mới"
    assert len(client.get("/semantic-layer/versions", headers=admin).json()["versions"]) == 3


def test_feedback_becomes_an_example(client, ai):
    admin = _user("admin")
    question = f"câu học thử {uuid.uuid4().hex[:8]}"
    out = _ask(client, admin, question)
    client.post("/feedback", json={"query_id": out["query_id"], "rating": 1}, headers=admin)
    waiting = [w for w in client.get("/admin/examples", headers=admin).json()["waiting"] if w["question"] == question]
    assert waiting and waiting[0]["problem"] is None
    body = {"query_id": out["query_id"], "question": question, "sql": out["sql"]}
    assert client.post("/admin/examples", json={**body, "sql": "DROP TABLE demo.don_hang"}, headers=admin).status_code == 422
    new = client.post("/admin/examples", json=body, headers=admin).json()["id"]
    assert client.post("/admin/examples", json=body, headers=admin).status_code == 422
    from ai.retrieval import load_examples
    assert any(e["question"] == question for e in load_examples())
    client.delete(f"/admin/examples/{new}", headers=admin)
    assert not any(e["question"] == question for e in load_examples())
