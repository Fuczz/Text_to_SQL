"""Báo cáo qua email, chạy trên CSDL thử ở máy mình. Không gửi email thật: hàm gửi được thay bằng hộp thư giả."""
from __future__ import annotations

import datetime as dt

import pytest
from sqlalchemy import text

from backend.tests.test_assistant import _ask, _user, ai, client  # noqa: F401 — dùng chung fixture, tự bỏ qua khi không có CSDL thử
from backend.app.config import settings
from backend.app.db import app_engine
from backend.app.services import reports

DAILY = ("SELECT ngay_dat::date AS ngay, count(*) AS so_don FROM demo.don_hang"
         " WHERE ngay_dat >= '2026-11-01' AND ngay_dat < '2026-12-01' GROUP BY 1 ORDER BY 1")
MONDAY = dt.datetime(2030, 1, 7, 8, tzinfo=reports.VN)


@pytest.fixture()
def inbox(monkeypatch):
    with app_engine.begin() as conn:
        conn.execute(text("DELETE FROM app.report_settings"))
    box: list[tuple] = []
    monkeypatch.setattr(settings, "smtp_host", "smtp.example")
    monkeypatch.setattr(settings, "smtp_from", "bao-cao@test.example")
    monkeypatch.setattr(reports, "send", lambda *message: box.append(message))
    yield box
    with app_engine.begin() as conn:
        conn.execute(text("DELETE FROM app.report_settings"))


def _pin(client, ai, who, sql, title):
    ai.sql = sql
    out = _ask(client, who, title)
    assert client.post("/pins", json={"query_id": out["query_id"], "title": title}, headers=who).status_code == 201


def test_weekly_goes_once_to_own_address(client, ai, inbox):
    who = _user("admin")
    _pin(client, ai, who, DAILY, "Đơn <b>theo ngày</b>")
    assert client.put("/reports", json={"weekly_day": 1, "hour": 8}, headers=who).status_code == 200
    assert reports.run_due(MONDAY - dt.timedelta(hours=1)) == 0             # chưa tới giờ
    assert reports.run_due(MONDAY) == 1 and reports.run_due(MONDAY + dt.timedelta(hours=2)) == 0
    assert reports.run_due(MONDAY + dt.timedelta(days=1)) == 0              # sai ngày
    (to, subject, html, plain), = inbox
    assert to == client.get("/reports", headers=who).json()["email"] and "07/01/2030" in subject
    assert "&lt;b&gt;" in html and "<b>theo" not in html
    assert "Bất thường" in plain and "Còn 20 dòng nữa" in html


def test_alert_only_for_new_points(client, ai, inbox):
    who = _user("admin")
    _pin(client, ai, who, DAILY, "Đơn theo ngày")
    client.put("/reports", json={"alerts": True, "hour": 0}, headers=who)
    reports.run_due(MONDAY)
    reports.run_due(MONDAY + dt.timedelta(days=1))
    assert len(inbox) == 1 and "bất thường" in inbox[0][1]


def test_failure_is_kept_and_retried(client, ai, inbox, monkeypatch):
    who = _user("admin")
    _pin(client, ai, who, DAILY, "Đơn theo ngày")
    client.put("/reports", json={"weekly_day": 1, "hour": 0}, headers=who)

    def broken(*_):
        raise reports.MailError("Không gửi được email")
    with monkeypatch.context() as m:
        m.setattr(reports, "send", broken)
        assert reports.run_due(MONDAY) == 0
    assert client.get("/reports", headers=who).json()["last_error"] == "Không gửi được email"
    assert reports.run_due(MONDAY) == 0                                     # chờ một giờ mới thử lại
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.report_settings SET retry_after = now() - interval '1 minute'"))
    assert reports.run_due(MONDAY) == 1 and len(inbox) == 1
    assert client.get("/reports", headers=who).json()["last_error"] is None


def test_approved_data_never_leaves_by_email(client, ai, inbox):
    admin, manager = _user("admin"), _user("quan_ly")
    ai.sql = "SELECT ho_ten, count(*) AS so FROM demo.khach_hang GROUP BY 1 ORDER BY 2 DESC LIMIT 5"
    out = _ask(client, manager, "Tên khách")
    rid = client.post("/approvals", json={"query_id": out["query_id"], "reason": "Cần"}, headers=manager).json()["id"]
    client.post(f"/approvals/{rid}/decide", json={"approve": True, "show_pii": True}, headers=admin)
    name = client.post(f"/approvals/{rid}/run", headers=manager).json()["rows"][0][0]
    with app_engine.begin() as conn:
        sql = conn.execute(text("SELECT sql FROM app.approval_requests WHERE id = :i"), {"i": rid}).scalar_one()
        conn.execute(text("INSERT INTO app.pins (user_id, title, question, sql) VALUES (:u, 'Khách', 'Khách', :s)"),
                     {"u": manager["X-Test-User"], "s": sql})
    html = client.get("/reports/preview", headers=manager).json()["html"]
    assert name not in html and "dữ liệu nhạy cảm" in html


def test_locked_account_and_manual_send(client, ai, inbox):
    who = _user("admin")
    _pin(client, ai, who, DAILY, "Đơn theo ngày")
    assert client.post("/reports/test", headers=who).status_code == 200
    assert client.post("/reports/test", headers=who).status_code == 429
    client.put("/reports", json={"weekly_day": 1, "hour": 0}, headers=who)
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.profiles SET bi_khoa = true, ly_do_khoa = 'thử' WHERE user_id = :u"), {"u": who["X-Test-User"]})
    reports.run_due(MONDAY)
    assert len(inbox) == 1                                                  # chỉ có lần gửi thử
    assert client.put("/reports", json={"weekly_day": 8}, headers=who).status_code == 422


def test_not_configured_says_so(client):
    assert not reports.configured()
    assert client.post("/reports/test", headers=_user("admin")).status_code == 409
