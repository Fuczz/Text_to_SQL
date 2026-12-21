"""Các lỗ hổng tìm thấy trong đợt rà soát tháng 12/2026. Không cần CSDL thử, không gọi AI."""
from __future__ import annotations

import datetime as dt
import io
import threading

import psycopg
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from pydantic import ValidationError

from ai import retrieval, semantic
from ai.types import UserContext
from backend.app.api import assistant, routes
from backend.app.auth import get_current_user
from backend.app.guard import check_sql
from backend.app.main import app
from backend.app.schemas import AskRequest, AskResponse, FeedbackRequest
from backend.app.services import ask_service, export, knowledge, slots

ADMIN = UserContext("u1", "admin", None)


@pytest.fixture()
def client():
    app.dependency_overrides[get_current_user] = lambda: ADMIN
    yield TestClient(app, raise_server_exceptions=False)      # không dùng "with": khỏi chạy phần khởi động
    app.dependency_overrides.clear()


@pytest.mark.parametrize("a, b", [
    ("Sản phẩm giá > 500000", "Sản phẩm giá < 500000"),
    ("Tăng 5%", "Tăng 5"),
    ("Đơn từ 1-5", "Đơn từ 1, 5"),
])
def test_different_questions_never_share_an_answer(a, b):
    assert ask_service._question_key(a, ADMIN) != ask_service._question_key(b, ADMIN)


def test_harmless_differences_still_share_an_answer():
    assert ask_service._question_key("Doanh thu  năm nay?", ADMIN) == ask_service._question_key(" doanh thu năm nay", ADMIN)


def test_answers_are_not_kept_past_midnight(monkeypatch):
    before = ask_service._question_key("doanh thu năm nay", ADMIN)
    monkeypatch.setattr(semantic, "today", lambda: dt.date(2027, 1, 1))
    assert ask_service._question_key("doanh thu năm nay", ADMIN) != before


def test_this_year_follows_the_calendar(monkeypatch):
    monkeypatch.setattr(semantic, "today", lambda: dt.date(2027, 1, 1))
    schema = semantic.render_schema(None)
    assert "năm nay -> năm 2027" in schema and "năm ngoái -> năm 2026" in schema and "{nam_" not in schema
    found = retrieval.retrieve_examples("Tỷ lệ hủy đơn năm nay là bao nhiêu?")[0]["sql"]
    assert "'2027-01-01'" in found and "'2028-01-01'" in found and "{nam_" not in found


def test_learned_example_must_not_freeze_the_year():
    question = "câu lạ về đơn hàng năm nay"
    assert "ghi cứng năm" in knowledge.problem_with(question, "SELECT count(*) FROM demo.v_don_hang WHERE thang LIKE '2026-%'")
    assert knowledge.problem_with(question, "SELECT count(*) FROM demo.v_don_hang WHERE thang LIKE '{nam_nay}-%'") is None


@pytest.mark.parametrize("sql", [
    "SELECT format('%999999999s', 'x')", "SELECT format('%*s', 999999999, 'x')",
    "SELECT space(999999999)", "SELECT ma_don FROM demo.don_hang WHERE length(space(999999999)) > 1",
])
def test_guard_stops_giant_strings(sql):
    assert not check_sql(sql, ADMIN).allowed


@pytest.mark.parametrize("bad", ["a\x00b", "   ", ""])
def test_question_that_cannot_be_logged_is_refused(bad):
    with pytest.raises(ValidationError):
        AskRequest(question=bad)


def test_feedback_needs_a_real_id():
    with pytest.raises(ValidationError):
        FeedbackRequest(query_id="abc", rating=1)


def test_value_the_database_refuses_is_a_client_error(client, monkeypatch):
    def refuse(*_a, **_k):
        raise psycopg.errors.NumericValueOutOfRange("integer out of range")
    monkeypatch.setattr(routes, "quick", refuse)
    got = client.get("/history")
    assert got.status_code == 422 and "out of range" not in got.text


def test_formula_hidden_in_a_list_or_control_characters():
    columns, rows = [{"name": "ten", "type": "text"}], [[["=HYPERLINK(1)", "b"]], ["a\x0bb"]]
    assert b"'=HYPERLINK" in export.to_csv(columns, rows)
    sheet = load_workbook(io.BytesIO(export.to_xlsx(columns, rows, "câu\x0b hỏi", ""))).active
    assert sheet["A2"].value.startswith("'=") and sheet["A3"].value == "ab"


def test_slots_are_limited_per_person_and_given_back():
    for _ in range(slots.MAX_RUNNING):
        slots.take("a")
    with pytest.raises(HTTPException) as refused:
        slots.take("a")
    assert refused.value.status_code == 429
    slots.take("b")
    for who in ["a"] * slots.MAX_RUNNING + ["b"]:
        slots.give_back(who)
    assert not slots._running


def test_stream_holds_a_slot_until_the_answer_is_done(client, monkeypatch):
    release, started = threading.Event(), threading.Event()

    def slow(*_a, **_k):
        started.set()
        release.wait(5)
        return AskResponse(status="ok")
    monkeypatch.setattr(assistant, "prepare_question", lambda req, user: ([], None))
    monkeypatch.setattr(ask_service, "ask", slow)
    asking = threading.Thread(target=client.post, args=("/ask/stream",), kwargs={"json": {"question": "x"}})
    asking.start()
    assert started.wait(5) and slots._running["u1"] == 1
    release.set()
    asking.join(5)
    assert not slots._running


def test_slot_is_given_back_when_out_of_quota_or_when_ai_breaks(client, monkeypatch):
    def out(*_a):
        raise HTTPException(429, detail="hết")
    monkeypatch.setattr(assistant, "prepare_question", out)
    monkeypatch.setattr(routes, "prepare_question", out)
    assert client.post("/ask/stream", json={"question": "x"}).status_code == 429
    assert client.post("/ask", json={"question": "x"}).status_code == 429
    assert not slots._running
    monkeypatch.setattr(assistant, "prepare_question", lambda req, user: ([], None))

    def broken(*_a, **_k):
        raise RuntimeError("hỏng")
    monkeypatch.setattr(ask_service, "ask", broken)
    assert '"error"' in client.post("/ask/stream", json={"question": "x"}).text and not slots._running


# ---------------------------------------------------------------- nạp sẵn thư viện AI lúc khởi động

def test_warm_up_never_sends_a_real_question(monkeypatch):
    import litellm
    from ai import llm_gateway
    calls = []
    monkeypatch.setenv("LLM_PRIMARY_MODEL", "gemini/gemini-3.5-flash-lite")
    monkeypatch.setattr(litellm, "completion", lambda **kw: calls.append(kw))
    llm_gateway.warm_up()
    assert len(calls) == 1 and calls[0]["mock_response"]        # có câu trả lời giả thì LiteLLM không ra mạng


def test_warm_up_failure_does_not_stop_the_server(monkeypatch):
    import litellm
    from ai import llm_gateway

    def broken(**_):
        raise RuntimeError("hỏng")

    monkeypatch.setenv("LLM_PRIMARY_MODEL", "gemini/gemini-3.5-flash-lite")
    monkeypatch.setattr(litellm, "completion", broken)
    llm_gateway.warm_up()
