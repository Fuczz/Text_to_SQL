"""Bot Telegram trên CSDL thử ở máy mình. Không gọi Telegram thật: hàm gọi Bot API được thay bằng hộp thư giả."""
from __future__ import annotations

import itertools
import random

import pytest
from sqlalchemy import text

from backend.tests.test_assistant import _ask, _user, ai, client  # noqa: F401 — dùng chung fixture, tự bỏ qua khi không có CSDL thử
from backend.app.api import telegram
from backend.app.config import settings
from backend.app.db import app_engine
from backend.app.services import telegram_text

ids = itertools.count(random.randrange(10**9))


@pytest.fixture()
def bot(monkeypatch):
    """bot(chat, chữ) gửi một tin và trả về câu bot đáp."""
    sent: list[dict] = []

    def call(method, wait=20, photo=None, **body):
        if method == "sendPhoto":
            if say.photo_fails:
                raise telegram.TelegramError("sendPhoto: 400")
            say.photos.append(photo)
            if "caption" in body:
                sent.append({**body, "text": body["caption"]})
        if method == "sendMessage":
            sent.append(body)
        return {"username": "thu_bot"} if method == "getMe" else True
    monkeypatch.setattr(telegram, "call", call)
    monkeypatch.setattr(telegram, "_me", None)
    monkeypatch.setattr(settings, "telegram_bot_token", "123:thu")

    def say(chat, words, kind="private", update_id=None):
        before = len(sent)
        telegram.handle({"update_id": update_id or next(ids), "message": {"chat": {"id": chat, "type": kind}, "text": words}})
        return sent[-1]["text"] if len(sent) > before else None
    say.sent, say.photos, say.photo_fails = sent, [], False
    return say


def _connect(client, bot, who):
    chat = next(ids)
    url = client.post("/telegram/link", headers=who).json()["url"]
    assert url.startswith("https://t.me/thu_bot?start=")
    code = url.split("start=")[1]
    assert "Đã nối" in bot(chat, f"/start {code}")
    return chat, code


def test_strangers_get_nothing(client, ai, bot):
    assert "chỉ trả lời tài khoản đã nối" in bot(next(ids), "Doanh thu tháng này?") and ai.calls == 0
    assert "hết hạn" in bot(next(ids), "/start ma-bia")


def test_code_works_once_and_expires(client, bot):
    who = _user("admin")
    _, code = _connect(client, bot, who)
    assert "đã dùng" in bot(next(ids), f"/start {code}")
    late = client.post("/telegram/link", headers=who).json()["url"].split("start=")[1]
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.telegram_links SET code_expires = now() - interval '1 second' WHERE user_id = :u"), {"u": who["X-Test-User"]})
    assert "hết hạn" in bot(next(ids), f"/start {late}")
    assert client.get("/telegram", headers=who).json() == {"ready": True, "linked": True}


def test_answers_with_current_rights(client, ai, bot):
    who = _user("admin")
    chat, _ = _connect(client, bot, who)
    reply = bot(chat, "Số đơn theo trạng thái?")
    assert "Đã giao" in reply and "<pre>" in reply and bot.sent[-1]["reply_markup"]["keyboard"] == [[{"text": "Câu tiếp"}]]
    assert client.get("/history", headers=who).json()[0]["question"] == "Số đơn theo trạng thái?"
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.profiles SET bi_khoa = true, ly_do_khoa = 'thử' WHERE user_id = :u"), {"u": who["X-Test-User"]})
    assert "bị khóa" in bot(chat, "Số đơn theo trạng thái?")


def test_why_and_forecast(client, ai, bot):
    chat, _ = _connect(client, bot, _user("admin"))
    assert "Tốc Hành 24h" in bot(chat, "Vì sao tỷ lệ giao trễ tháng 3/2026 giảm?")
    assert "Thử lùi" in bot(chat, "Dự báo doanh thu 3 tháng tới") and ai.calls == 0


def test_chart_is_sent_and_text_survives_a_broken_picture(client, ai, bot, monkeypatch):
    chat, _ = _connect(client, bot, _user("admin"))
    assert "Đã giao" in bot(chat, "Số đơn theo trạng thái?") and len(bot.photos) == 1 and bot.photos[0].startswith(b"\x89PNG")
    bot(chat, "Dự báo doanh thu 3 tháng tới")
    assert len(bot.photos) == 2
    bot.photo_fails = True
    assert "Đã giao" in bot(chat, "Số đơn theo trạng thái?")          # Telegram từ chối ảnh
    monkeypatch.setattr(telegram.chart_image, "draw", lambda *_: 1 / 0)
    assert "Đã giao" in bot(chat, "Số đơn theo trạng thái?")          # vẽ hỏng


def test_approved_data_never_leaves_by_telegram(client, ai, bot):
    admin, manager = _user("admin"), _user("quan_ly")
    ai.sql = "SELECT ho_ten, count(*) AS so FROM demo.khach_hang GROUP BY 1 ORDER BY 2 DESC LIMIT 5"
    asked = _ask(client, manager, "Khách nào trùng tên nhiều nhất?")
    assert asked["status"] == "needs_approval"
    request = client.post("/approvals", json={"query_id": asked["query_id"], "reason": "thử"}, headers=manager).json()["id"]
    assert client.post(f"/approvals/{request}/decide", json={"approve": True, "show_pii": True}, headers=admin).status_code == 200
    chat, _ = _connect(client, bot, manager)
    assert "cần admin duyệt" in bot(chat, "Khách nào trùng tên nhiều nhất?")


def test_daily_limit_counts_here_too(client, ai, bot, monkeypatch):
    chat, _ = _connect(client, bot, _user("quan_ly"))
    monkeypatch.setattr("backend.app.api.routes.merge_settings", lambda _saved: {"cau_hoi_moi_ngay": 0})
    assert "dùng hết" in bot(chat, "Số đơn?") and ai.calls == 0


def test_commands_groups_and_repeats(client, ai, bot):
    who = _user("admin")
    chat, _ = _connect(client, bot, who)
    assert "chưa ghim" in bot(chat, "/bang") and "mới" in bot(chat, "/moi") and "/bang" in bot(chat, "/linhtinh")
    assert bot(chat, "Số đơn?", kind="group") is None
    number = next(ids)
    assert bot(chat, "Số đơn?", update_id=number) and bot(chat, "Số đơn?", update_id=number) is None
    assert "ngắt" in bot(chat, "/huy") and client.get("/telegram", headers=who).json()["linked"] is False


def test_one_chat_one_account(client, bot):
    first, second = _user("admin"), _user("quan_ly")
    chat, _ = _connect(client, bot, first)
    code = client.post("/telegram/link", headers=second).json()["url"].split("start=")[1]
    bot(chat, f"/start {code}")
    assert [client.get("/telegram", headers=w).json()["linked"] for w in (first, second)] == [False, True]


def test_webhook_needs_the_secret(client, bot, monkeypatch):
    got = []
    monkeypatch.setattr(telegram._pool, "submit", lambda _f, update: got.append(update))
    assert client.post("/telegram/webhook", json={}).status_code == 403
    assert client.post("/telegram/webhook", json={}, headers={"X-Telegram-Bot-Api-Secret-Token": "sai"}).status_code == 403
    assert client.post("/telegram/webhook", json={"a": 1}, headers={"X-Telegram-Bot-Api-Secret-Token": telegram._secret()}).status_code == 200
    assert got == [{"a": 1}]


def test_text_is_escaped_and_fits():
    columns = [{"name": "ten", "type": "text"}, {"name": "so_don", "type": "numeric"}]
    out = telegram_text.table(columns, [["<b>A&B</b>" * 10, 1234567]] * 30)
    assert "<b>" not in out and "&lt;b&gt;" in out and "1.234.567" in out and "Còn 20 dòng" in out
    wide = [{"name": f"c{i}", "type": "text"} for i in range(12)]
    message = telegram_text.join(["đầu", *[telegram_text.table(wide, [["&" * 60] * 12] * 10)] * 3])
    assert len(message) <= 4096 and message.endswith("xem trên web.")


def test_many_number_columns_take_one_line_each():
    columns = [{"name": "thang", "type": "text"}, *({"name": n, "type": "numeric"} for n in ("doanh_thu_nam_ngoai", "doanh_thu_nam_nay", "phan_tram_tang_truong"))]
    out = telegram_text.table(columns, [[f"{m:02d}", 5620033000, None, -3.1] for m in range(1, 13)])
    assert out.split("\n")[0] == "<i>Tháng: doanh thu năm ngoái | doanh thu năm nay | phần trăm tăng trưởng</i>"
    assert out.split("\n")[1] == "<b>Tháng 1</b>: 5,62 tỷ | – | -3,1%" and "Tháng 12" in out and "Còn" not in out


def test_sql_command_and_web_link(client, ai, bot, monkeypatch):
    monkeypatch.setattr(settings, "assistant_url", "https://tro-ly.example")
    chat, _ = _connect(client, bot, _user("admin"))
    assert "Chưa có câu trả lời" in bot(chat, "/sql")
    reply = bot(chat, "Số đơn theo trạng thái?")
    assert '<a href="https://tro-ly.example/chat?c=' in reply and "Mở trên web" in reply
    assert "<pre>SELECT trang_thai" in bot(chat, "/sql")
    bot(chat, "/moi")
    assert "Chưa có câu trả lời" in bot(chat, "/sql")


def test_reports_and_alerts_come_by_bot_without_email(client, ai, bot):
    import datetime as dt

    from backend.app.services import reports
    from backend.tests.test_reports import DAILY, MONDAY

    who = _user("admin")
    with app_engine.begin() as conn:
        conn.execute(text("DELETE FROM app.report_settings"))
    try:
        chat, _ = _connect(client, bot, who)
        ai.sql = DAILY
        query = client.post("/ask", json={"question": "Đơn theo ngày"}, headers=who).json()["query_id"]
        client.post("/pins", json={"query_id": query, "title": "Đơn theo ngày"}, headers=who)
        assert client.get("/reports", headers=who).json()["telegram"] is True
        client.put("/reports", json={"weekly_day": 1, "alerts": True, "hour": 0}, headers=who)
        before = len(bot.sent)
        assert not reports.configured() and reports.run_due(MONDAY) == 1
        texts = [m["text"] for m in bot.sent[before:]]
        assert texts[0].startswith("<b>Báo cáo tuần</b>") and bot.photos                      # báo cáo tuần kèm ảnh
        client.put("/reports", json={"weekly_day": None, "alerts": True, "hour": 0}, headers=who)
        with app_engine.begin() as conn:
            conn.execute(text("UPDATE app.report_settings SET seen = '[]' WHERE user_id = :u"), {"u": who["X-Test-User"]})
        before = len(bot.sent)
        reports.run_due(MONDAY + dt.timedelta(days=1))
        assert "điểm bất thường mới" in bot.sent[before]["text"]
        bot(chat, "/huy")
        with app_engine.begin() as conn:
            conn.execute(text("UPDATE app.report_settings SET last_check = NULL, seen = '[]' WHERE user_id = :u"), {"u": who["X-Test-User"]})
        assert reports.run_due(MONDAY + dt.timedelta(days=2)) == 0                             # không còn kênh nào
        assert "Chưa nối Telegram" in client.get("/reports", headers=who).json()["last_error"]
    finally:
        with app_engine.begin() as conn:
            conn.execute(text("DELETE FROM app.report_settings"))


def test_examples_command_fits_the_role_and_skips_approval(client, ai, bot):
    chat, _ = _connect(client, bot, _user("quan_ly"))
    reply = bot(chat, "/vidu")
    assert "Bạn thử hỏi" in reply and ai.calls == 0
    buttons = [row[0]["text"] for row in bot.sent[-1]["reply_markup"]["keyboard"]]
    assert 1 <= len(buttons) <= 3 and all(b in reply for b in buttons)
    # quản lý hỏi khách hàng, đơn hàng phải chờ duyệt, mà dữ liệu cần duyệt không bao giờ gửi qua Telegram
    assert "Mỗi nhóm tuổi của khách có bao nhiêu người?" not in reply
    assert "/vidu" in telegram.HELP
