"""Báo cáo cho các ô đã ghim: hằng tuần, và cảnh báo khi có điểm bất thường mới. Gửi qua email và qua bot Telegram
(nếu tài khoản đã nối), kênh nào có thì gửi kênh đó.

- Chỉ gửi tới email của chính tài khoản, không cho nhập địa chỉ khác, để không ai chuyển dữ liệu ra ngoài bằng đường này.
- Mỗi lần gửi chạy lại câu truy vấn theo quyền HIỆN TẠI. Câu nhạy cảm đã được duyệt cũng không đưa vào email, vì email
  nằm ngoài tầm kiểm soát của hệ thống; người nhận mở web để xem.
- Không đặt SMTP_HOST thì không gửi gì, vẫn xem trước được trên web.
"""
from __future__ import annotations

import datetime as dt
import logging
import smtplib
import ssl
import threading
from email.message import EmailMessage
from html import escape
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError

from ai.types import UserContext
from backend.app.auth import load_user
from backend.app.config import settings
from backend.app.db import QueryError, app_engine, quick
from backend.app.services import ask_service, runner

log = logging.getLogger("backend.reports")

VN = dt.timezone(dt.timedelta(hours=7))
CHECK_SECONDS = 600
RETRY = dt.timedelta(hours=1)
MAX_ROWS = 10


class MailError(Exception):
    """Không gửi được email; nội dung viết cho người dùng đọc."""


def configured() -> bool:
    return bool(settings.smtp_host and settings.smtp_from)


def telegram_chat(user_id: str) -> Optional[int]:
    """Cuộc trò chuyện Telegram đã nối với tài khoản, nếu máy chủ có bot. CSDL chưa chạy migration 007 thì coi như chưa nối."""
    if not settings.telegram_bot_token:
        return None
    try:
        with quick(app_engine) as conn:
            return conn.execute(text("SELECT chat_id FROM app.telegram_links WHERE user_id = :u AND chat_id IS NOT NULL"),
                                {"u": user_id}).scalar_one_or_none()
    except ProgrammingError:
        return None


# ---------------------------------------------------------------- nội dung

def collect(user: UserContext) -> list[dict[str, Any]]:
    """Chạy lại từng ô đã ghim. Ô lỗi vẫn có mặt kèm lý do, để người nhận biết là thiếu."""
    with quick(app_engine) as conn:
        pins = conn.execute(text("SELECT id, title, sql, chart FROM app.pins WHERE user_id = :u ORDER BY position, created_at"),
                            {"u": user.user_id}).mappings().all()
    found = []
    for pin in pins:
        item: dict[str, Any] = {"id": str(pin["id"]), "title": pin["title"], "error": None, "data": None}
        try:
            item["data"] = ask_service.show(pin["sql"], user, pin["chart"], use_grant=False)
        except runner.NeedsApproval:
            item["error"] = "Câu này dùng dữ liệu nhạy cảm nên không gửi qua email. Mở web để xem."
        except (runner.Blocked, QueryError):
            item["error"] = "Không chạy được câu này. Mở web để xem lý do."
        found.append(item)
    return found


def cell(value: Any) -> str:
    if value is None:
        return "–"
    if isinstance(value, bool):
        return "Có" if value else "Không"
    if isinstance(value, (int, float)):
        shown = f"{value:,.2f}".rstrip("0").rstrip(".") if isinstance(value, float) else f"{value:,}"
        return shown.replace(",", "_").replace(".", ",").replace("_", ".")
    return str(value)


def _table(data: dict[str, Any]) -> str:
    style = "padding:6px 10px;border-bottom:1px solid #dde5e9;text-align:"
    sides = ["right" if c["type"] == "numeric" else "left" for c in data["columns"]]
    head = "".join(f'<th style="{style}{s}">{escape(c["name"])}</th>' for c, s in zip(data["columns"], sides))
    body = "".join(
        "<tr>" + "".join(f'<td style="{style}{s}">{escape(cell(v))}</td>' for v, s in zip(row, sides)) + "</tr>"
        for row in data["rows"][:MAX_ROWS])
    more = len(data["rows"]) - MAX_ROWS
    note = f'<p style="margin:6px 0 0;color:#5b6b73;font-size:13px">Còn {more} dòng nữa, xem trên web.</p>' if more > 0 else ""
    return f'<table style="border-collapse:collapse;font-size:14px"><tr>{head}</tr>{body}</table>{note}'


def compose(items: list[dict[str, Any]], alert: Optional[dict[str, list[dict]]] = None,
            today: Optional[dt.date] = None) -> tuple[str, str, str]:
    """(tiêu đề, HTML, chữ thường). alert: {mã ô: điểm bất thường mới}; None = báo cáo tuần."""
    day = (today or dt.datetime.now(VN).date()).strftime("%d/%m/%Y")
    if alert is None:
        subject, lead = f"Báo cáo tuần, {day}", f"Số liệu các ô bạn đã ghim, tính đến ngày {day}."
    else:
        items = [i for i in items if alert.get(i["id"])]
        count = sum(len(alert[i["id"]]) for i in items)
        subject, lead = f"Có {count} điểm bất thường mới, {day}", "Các ô bạn đã ghim có số liệu lệch hẳn mức thường."
    html, plain = [], [lead, ""]
    for item in items:
        data = item["data"]
        html.append(f'<h2 style="margin:28px 0 6px;font-size:17px">{escape(item["title"])}</h2>')
        plain.append(item["title"])
        notes = [item["error"]] if data is None else [data["insight"]] if alert is None and data["insight"] else []
        strange = (data or {}).get("anomalies") or [] if alert is None else alert[item["id"]]
        for note in notes:
            html.append(f'<p style="margin:0 0 8px">{escape(note)}</p>')
            plain.append(note)
        for a in strange:
            html.append(f'<p style="margin:0 0 8px;color:#9a4b00"><b>Bất thường:</b> {escape(a["text"])}</p>')
            plain.append(f'Bất thường: {a["text"]}')
        if data and data["rows"] and alert is None:
            html.append(_table(data))
        plain.append("")
    if not items:
        html.append("<p>Bạn chưa ghim ô nào.</p>")
    link = f"{settings.assistant_url.rstrip('/')}/board"
    foot = "Bạn nhận email này vì đã bật trong trang Bảng của tôi. Tắt ở cùng trang đó."
    page = ('<!doctype html><html lang="vi"><meta charset="utf-8"><body style="margin:0;background:#f3f6f7">'
            '<div style="max-width:680px;margin:0 auto;padding:24px;background:#fff;color:#14242b;font:15px/1.55 Arial,sans-serif">'
            f'<h1 style="margin:0 0 4px;font-size:21px">{escape(subject)}</h1><p style="margin:0">{escape(lead)}</p>{"".join(html)}'
            f'<p style="margin:28px 0 0"><a href="{escape(link)}" target="_blank" style="color:#0b6d8a">Mở bảng của tôi</a></p>'
            f'<p style="margin:16px 0 0;color:#5b6b73;font-size:13px">{foot}</p></div></body></html>')
    return subject, page, "\n".join([*plain, link, "", foot])


# ---------------------------------------------------------------- gửi

def address_of(user_id: str) -> Optional[str]:
    """Email của tài khoản, chỉ khi đã xác nhận (CSDL thử ở máy không có cột email_confirmed_at thì bỏ qua bước này)."""
    with quick(app_engine) as conn:
        return conn.execute(
            text("SELECT u.email FROM auth.users u WHERE u.id = :u AND (NOT jsonb_exists(to_jsonb(u), 'email_confirmed_at')"
                 " OR to_jsonb(u) ->> 'email_confirmed_at' IS NOT NULL)"), {"u": user_id}).scalar_one_or_none()


def send(to: str, subject: str, html: str, plain: str) -> None:
    if not configured():
        raise MailError("Máy chủ chưa cấu hình gửi email")
    message = EmailMessage()
    message["Subject"], message["From"], message["To"] = subject, settings.smtp_from, to
    message.set_content(plain)
    message.add_alternative(html, subtype="html")
    try:
        secure = ssl.create_default_context()
        if settings.smtp_port == 465:
            server = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=20, context=secure)
        else:
            server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20)
        with server:
            if settings.smtp_port != 465 and settings.smtp_host not in ("127.0.0.1", "localhost"):
                server.starttls(context=secure)      # máy chủ không hỗ trợ mã hóa thì dừng, không gửi mật khẩu dạng chữ
            if settings.smtp_user:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(message)
    except (smtplib.SMTPException, OSError) as exc:
        log.warning("Gửi email lỗi: %s", type(exc).__name__)     # không ghi địa chỉ người nhận hay mật khẩu
        raise MailError("Không gửi được email. Kiểm tra cấu hình SMTP của máy chủ.") from exc


def _key(pin_id: str, anomaly: dict) -> str:
    return f'{pin_id}|{anomaly["column"]}|{anomaly["label"]}|{anomaly["direction"]}'


def _deliver(user_id: str, weekly: bool, alerts: bool, seen: list[str], today: dt.date) -> list[str]:
    """Gửi phần đến hạn cho một người, trả về danh sách điểm bất thường đang có để lần sau không báo lại."""
    from backend.app.api import telegram       # telegram.py cũng dùng module này: nạp lúc cần để không vòng lặp

    user = load_user(user_id)
    if user is None:
        return seen         # tài khoản bị khóa
    to, chat = address_of(user_id) if configured() else None, telegram_chat(user_id)
    if to is None and chat is None:
        raise MailError("Tài khoản chưa có email đã xác nhận" if configured() else "Chưa nối Telegram và máy chủ chưa cấu hình email")
    items = collect(user)
    current = {i["id"]: i["data"]["anomalies"] for i in items if i["data"]}

    def deliver(alert: Optional[dict[str, list[dict]]]) -> None:
        if to:
            send(to, *compose(items, alert, today))
        if chat:
            try:
                telegram.report(chat, items, alert)
            except telegram.TelegramError as exc:
                if not to:
                    raise MailError("Không gửi được qua Telegram. Có thể bạn đã chặn bot.") from exc
                log.warning("Báo cáo qua Telegram lỗi: %s", exc)
    if weekly and items:
        deliver(None)
    if alerts:
        new = {pin: [a for a in found if _key(pin, a) not in seen] for pin, found in current.items()}
        if any(new.values()) and not weekly:        # báo cáo tuần vừa gửi đã có sẵn các điểm này
            deliver(new)
        return [_key(pin, a) for pin, found in current.items() for a in found]
    return seen


_DUE = """hour <= :h AND (retry_after IS NULL OR retry_after <= now())
  AND ((weekly_day = :d AND last_weekly IS DISTINCT FROM :t) OR (alerts AND last_check IS DISTINCT FROM :t))"""


def run_due(now: Optional[dt.datetime] = None) -> int:
    """Gửi cho mọi người đến hạn, trả về số người đã xử lý. Nhiều tiến trình cùng chạy cũng không gửi trùng: ai giữ chỗ
    được dòng nào (UPDATE ... RETURNING) thì chỉ người đó gửi."""
    now = (now or dt.datetime.now(VN)).astimezone(VN)
    when = {"h": now.hour, "d": now.isoweekday(), "t": now.date()}
    with quick(app_engine) as conn:
        waiting = conn.execute(text(f"SELECT user_id, weekly_day, alerts, last_weekly, last_check, seen FROM app.report_settings WHERE {_DUE}"),
                               when).mappings().all()
    done = 0
    for row in waiting:
        weekly = row["weekly_day"] == when["d"] and row["last_weekly"] != when["t"]
        alerts = row["alerts"] and row["last_check"] != when["t"]
        who = {"u": row["user_id"], "w": weekly, "a": alerts}
        with quick(app_engine) as conn:
            mine = conn.execute(
                text("UPDATE app.report_settings SET last_weekly = CASE WHEN :w THEN CAST(:t AS date) ELSE last_weekly END,"
                     f" last_check = CASE WHEN :a THEN CAST(:t AS date) ELSE last_check END WHERE user_id = :u AND {_DUE} RETURNING 1"),
                {**when, **who}).first()
        if mine is None:
            continue
        try:
            seen = _deliver(str(row["user_id"]), weekly, alerts, row["seen"], when["t"])
        except Exception as exc:  # noqa: BLE001 — một người lỗi không được chặn những người còn lại
            if not isinstance(exc, MailError):
                log.exception("Lỗi khi soạn báo cáo")
            with quick(app_engine) as conn:
                conn.execute(
                    text("UPDATE app.report_settings SET last_weekly = :lw, last_check = :lc, retry_after = now() + :r, last_error = :e WHERE user_id = :u"),
                    {"lw": row["last_weekly"], "lc": row["last_check"], "r": RETRY, "u": row["user_id"],
                     "e": str(exc) if isinstance(exc, MailError) else "Không soạn được báo cáo"})
            continue
        with quick(app_engine) as conn:
            conn.execute(text("UPDATE app.report_settings SET seen = to_jsonb(CAST(:s AS text[])), retry_after = NULL, last_error = NULL WHERE user_id = :u"),
                         {"s": seen, "u": row["user_id"]})
        done += 1
    return done


def start(stop: threading.Event) -> None:
    """Chạy nền trong backend. Không có email lẫn bot Telegram thì không làm gì."""
    if not configured() and not settings.telegram_bot_token:
        log.info("Chưa cấu hình email hay bot Telegram, không gửi báo cáo")
        return

    def loop() -> None:
        while not stop.wait(CHECK_SECONDS):
            try:
                run_due()
            except Exception:  # noqa: BLE001 — mất mạng hay chưa chạy migration 006 thì lần sau thử lại
                log.warning("Không kiểm tra được lịch báo cáo", exc_info=True)
    threading.Thread(target=loop, name="reports", daemon=True).start()
