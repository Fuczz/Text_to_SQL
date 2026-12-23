"""Trang "Hỏi được gì" và gợi ý khi gõ. Phần đầu không cần CSDL; phần API chạy trên CSDL thử ở máy mình."""
from __future__ import annotations

import os
import uuid
from urllib.parse import urlsplit

import pytest

from ai import semantic
from ai.types import UserContext
from backend.app.api.guide import examples_for, matches


def _ctx(role: str, cua_hang_id=None, ma_kh=None) -> UserContext:
    return UserContext("u", role, semantic.allowed_tables_for_role(role), cua_hang_id, ma_kh, semantic.approval_tables_for_role(role))


# ---------------------------------------------------------------- so khớp chữ đang gõ

def test_match_ignores_accents_and_accepts_unfinished_last_word():
    assert matches("doanh thu thá", "Doanh thu tháng này là bao nhiêu?") is not None
    assert matches("doanh thu thang n", "Doanh thu tháng này là bao nhiêu?") is not None
    assert matches("DOANH", "Doanh thu tháng này") is not None


def test_match_needs_every_typed_word():
    assert matches("doanh thu shop", "Doanh thu tháng này là bao nhiêu?") is None
    assert matches("xyz", "Doanh thu tháng này") is None
    assert matches("  ", "Doanh thu tháng này") is None


def test_match_prefers_questions_that_start_with_what_was_typed():
    starts = matches("doanh thu", "Doanh thu theo tháng")
    inside = matches("doanh thu", "Tháng nào doanh thu cao nhất")
    assert starts is not None and inside is not None and starts > inside


# ---------------------------------------------------------------- câu mẫu theo vai trò

def test_examples_respect_each_role():
    for role, extra in (("quan_ly", {}), ("nguoi_ban", {"cua_hang_id": 1}), ("khach_hang", {"ma_kh": "KH00001"})):
        user = _ctx(role, **extra)
        allowed = set(user.allowed_tables) | set(user.approval_tables)
        found = examples_for(user)
        assert found, role
        for e in found:
            assert e["tables"] <= allowed, (role, e["question"])


def test_seller_and_buyer_get_no_market_wide_order_examples():
    # "3 cửa hàng nhiều đơn nhất" chạy với RLS của người bán chỉ thấy đơn của chính họ: kết quả sai nghĩa.
    for role, extra in (("nguoi_ban", {"cua_hang_id": 1}), ("khach_hang", {"ma_kh": "KH00001"})):
        questions = {e["question"] for e in examples_for(_ctx(role, **extra))}
        assert "3 cửa hàng nhiều đơn nhất trong tháng 10/2026" not in questions, role
        assert "Mỗi nhóm tuổi của khách có bao nhiêu người?" not in questions, role
        assert "Các cửa hàng ở Sài Gòn" in questions, role      # bảng công khai vẫn hiện


def test_own_scope_examples_only_for_their_role():
    from ai.retrieval import _file_examples
    own_shop = {e["question"] for e in _file_examples() if "{cua_hang_id}" in e["sql"]}
    own_buyer = {e["question"] for e in _file_examples() if "{ma_kh}" in e["sql"]}
    assert own_shop and own_buyer
    admin = {e["question"] for e in examples_for(_ctx("admin"))}
    assert not admin & (own_shop | own_buyer)
    seller = {e["question"] for e in examples_for(_ctx("nguoi_ban", cua_hang_id=3))}
    assert own_shop <= seller and not seller & own_buyer


def test_manager_sees_approval_examples_marked():
    found = examples_for(_ctx("quan_ly"))
    marked = [e for e in found if e["approval"]]
    assert marked and all(e["tables"] & {"khach_hang", "don_hang"} for e in marked)
    assert all(not e["tables"] & {"khach_hang", "don_hang"} for e in found if not e["approval"])


# ---------------------------------------------------------------- API

needs_db = pytest.mark.skipif(not os.environ.get("TEST_DATABASE_URL"), reason="chưa đặt TEST_DATABASE_URL")


@pytest.fixture()
def api():
    from fastapi import Header
    from fastapi.testclient import TestClient
    from sqlalchemy import text

    from backend.app.auth import get_current_user
    from backend.app.config import settings
    from backend.app.db import app_engine
    from backend.app.main import app

    for url in (settings.app_database_url, settings.demo_database_url):
        if urlsplit(url).hostname not in ("127.0.0.1", "localhost"):
            pytest.skip("APP_DATABASE_URL và DEMO_DATABASE_URL phải trỏ vào máy mình")

    def login(x_test_user: str = Header()) -> UserContext:
        with app_engine.connect() as conn:
            p = conn.execute(text("SELECT role, cua_hang_id, ma_kh FROM app.profiles WHERE user_id = :u"), {"u": x_test_user}).mappings().one()
        return UserContext(x_test_user, p["role"], semantic.allowed_tables_for_role(p["role"]), p["cua_hang_id"], p["ma_kh"],
                           semantic.approval_tables_for_role(p["role"]))

    def user(role: str) -> dict[str, str]:
        uid = str(uuid.uuid4())
        with app_engine.begin() as conn:
            conn.execute(text("INSERT INTO auth.users (id, email) VALUES (:u, :e)"), {"u": uid, "e": f"{uid[:8]}@test.example"})
            conn.execute(text("UPDATE app.profiles SET role = :r WHERE user_id = :u"), {"r": role, "u": uid})
        return {"X-Test-User": uid}

    def log(headers: dict, question: str, status: str = "ok", hidden: bool = False) -> None:
        with app_engine.begin() as conn:
            conn.execute(text("INSERT INTO app.query_logs (user_id, question, sql, status, hidden) VALUES (:u, :q, 'SELECT 1', :s, :h)"),
                         {"u": headers["X-Test-User"], "q": question, "s": status, "h": hidden})

    app.dependency_overrides[get_current_user] = login
    with TestClient(app) as c:
        yield c, user, log
    app.dependency_overrides.clear()


@needs_db
def test_guide_lists_topics_by_role(api):
    c, user, _ = api
    admin = c.get("/guide", headers=user("admin")).json()
    titles = [t["title"] for t in admin["topics"]]
    assert "Doanh thu" in titles and "Khách hàng" in titles
    assert all(t["examples"] for t in admin["topics"] if t["id"] in ("doanh-thu", "don-hang"))
    assert admin["metrics"] and admin["glossary"]

    buyer = c.get("/guide", headers=user("khach_hang")).json()
    assert "Doanh thu" not in [t["title"] for t in buyer["topics"]]
    assert not buyer["metrics"]
    assert all(g["word"] != "giao trễ" for g in buyer["glossary"])   # giải nghĩa bằng v_giao_hang, khách không xem được
    meanings = [g["meaning"] for g in admin["glossary"] if g["meaning"]]
    assert "năm 2026" in meanings and not any("_" in m or "=" in m for m in meanings)
    assert {"word": "COD", "meaning": "thanh toán khi nhận hàng"} in admin["glossary"]
    assert {"name": "Tỷ lệ giao trễ", "about": "Tỷ lệ đơn giao trễ hẹn trên số đơn đã giao xong"} in admin["metrics"]

    manager = c.get("/guide", headers=user("quan_ly")).json()
    customers = next(t for t in manager["topics"] if t["id"] == "khach-hang")
    assert customers["approval"] is True


@needs_db
def test_suggest_puts_own_questions_first_and_keeps_them_private(api):
    c, user, log = api
    me, other = user("admin"), user("admin")
    log(me, "Doanh thu quý này của tôi thế nào")
    log(me, "Doanh thu câu đã xóa", hidden=True)
    log(me, "Doanh thu câu bị lỗi", status="error")
    log(other, "Doanh thu bí mật của người khác")

    got = c.post("/suggest", json={"q": "doanh th"}, headers=me).json()
    questions = [g["question"] for g in got]
    assert got[0] == {"question": "Doanh thu quý này của tôi thế nào", "source": "history"}
    assert "Doanh thu bí mật của người khác" not in questions
    assert "Doanh thu câu đã xóa" not in questions and "Doanh thu câu bị lỗi" not in questions
    assert any(g["source"] == "example" for g in got)
    assert len(got) <= 6

    assert c.post("/suggest", json={"q": "d"}, headers=me).json() == []
    assert c.post("/suggest", json={"q": "khong co cau nao nhu vay"}, headers=me).json() == []


@needs_db
def test_suggest_hides_examples_the_role_cannot_ask(api):
    c, user, _ = api
    got = c.post("/suggest", json={"q": "doanh thu"}, headers=user("khach_hang")).json()
    for g in got:
        assert g["source"] == "example"
    buyer_examples = {e["question"] for e in examples_for(_ctx("khach_hang", ma_kh="KH00001"))}
    assert {g["question"] for g in got} <= buyer_examples


def test_schema_tells_ai_to_still_write_sql_for_tables_waiting_approval():
    # Trước đây AI đọc "phải chờ admin duyệt" thành "không được hỏi", nên quản lý không gửi được yêu cầu duyệt nào.
    user = _ctx("quan_ly")
    schema = semantic.render_schema(user.allowed_tables, None, user.approval_tables)
    assert "VẪN viết SQL" in schema and "demo.khach_hang(" in schema
    assert "VẪN viết SQL" not in semantic.render_schema(None)
