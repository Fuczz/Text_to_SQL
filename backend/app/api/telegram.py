"""Bot Telegram: hỏi trợ lý bằng tin nhắn, đúng quyền của tài khoản đã nối.

- Nối: đăng nhập web, bấm nút, nhận liên kết t.me/<bot>?start=<mã>. Mã dùng một lần, hết hạn sau 10 phút. Người lạ nhắn bot
  chỉ nhận được hướng dẫn.
- Mỗi tin nhắn đọc lại quyền hiện tại, tính vào hạn mức câu hỏi trong ngày và đi qua đủ các lớp kiểm duyệt như trên web.
- Dữ liệu phải xin duyệt không bao giờ gửi qua Telegram, vì tin nhắn nằm ngoài tầm kiểm soát của hệ thống.
- Nhận tin: trên mạng (có địa chỉ công khai) dùng webhook; ở máy thì tự hỏi Telegram (long polling).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import random
import secrets
import threading
import time
import urllib.error
import urllib.request
import uuid
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from html import escape
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError

from ai.types import UserContext
from backend.app.api import guide
from backend.app.api.routes import prepare_question
from backend.app.auth import get_current_user, load_user
from backend.app.config import settings
from backend.app.db import app_engine, quick
from backend.app.schemas import AskRequest, AskResponse
from backend.app.services import ask_service, chart_image, reports, telegram_text

router = APIRouter(prefix="/telegram", tags=["telegram"])
log = logging.getLogger("backend.telegram")

CODE_MINUTES = 10
MAX_QUESTION = 1000
MAX_CAPTION = 1024      # mức Telegram cho chữ dưới ảnh
HELP = """Gõ câu hỏi bằng tiếng Việt, ví dụ:
• Doanh thu từng tháng năm nay
• Vì sao doanh thu tháng trước giảm?
• Dự báo doanh thu 3 tháng tới

/vidu xem vài câu ví dụ hợp với quyền của bạn
/bang xem nhanh các ô đã ghim
/sql xem câu SQL của câu trả lời vừa rồi
/moi bắt đầu cuộc trò chuyện mới
/huy ngắt kết nối với tài khoản

Bật "Báo khi có số liệu bất thường" ở trang Bảng của tôi thì bot tự nhắn khi các ô đã ghim có số lạ."""
COMMANDS = [("vidu", "Xem câu hỏi ví dụ"), ("bang", "Xem nhanh các ô đã ghim"), ("sql", "Xem câu SQL của câu trả lời vừa rồi"), ("moi", "Bắt đầu cuộc trò chuyện mới"),
            ("trogiup", "Cách dùng"), ("huy", "Ngắt kết nối tài khoản")]
MAX_REPORT_PICTURES = 3

_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="telegram")
_busy: set[int] = set()                         # cuộc trò chuyện đang được trả lời
_seen: "OrderedDict[int, None]" = OrderedDict()   # Telegram gửi lại khi tưởng lỗi: không trả lời hai lần
_lock = threading.Lock()
_me: Optional[str] = None                       # tên bot, hỏi Telegram một lần


class TelegramError(Exception):
    pass


def configured() -> bool:
    return bool(settings.telegram_bot_token)


def _form(fields: dict[str, Any], photo: bytes) -> tuple[bytes, str]:
    """Đóng gói multipart/form-data: gửi file cho Telegram không dùng JSON được."""
    edge = uuid.uuid4().hex
    parts = [f'--{edge}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v if isinstance(v, str) else json.dumps(v)}\r\n'.encode() for k, v in fields.items()]
    head = f'--{edge}\r\nContent-Disposition: form-data; name="photo"; filename="bieu-do.png"\r\nContent-Type: image/png\r\n\r\n'.encode()
    return b"".join([*parts, head, photo, f"\r\n--{edge}--\r\n".encode()]), f"multipart/form-data; boundary={edge}"


def call(method: str, wait: float = 20, photo: Optional[bytes] = None, **body: Any) -> Any:
    """Gọi Bot API. Địa chỉ chứa token nên không bao giờ ghi địa chỉ hay lỗi gốc ra nhật ký."""
    data, kind = _form(body, photo) if photo else (json.dumps(body).encode(), "application/json")
    request = urllib.request.Request(f"https://api.telegram.org/bot{settings.telegram_bot_token}/{method}", data, {"Content-Type": kind})
    try:
        with urllib.request.urlopen(request, timeout=wait) as resp:
            return json.load(resp)["result"]
    except urllib.error.HTTPError as exc:
        try:
            reason = json.load(exc).get("description", "")
        except ValueError:
            reason = ""
        raise TelegramError(f"{method}: {exc.code} {reason}") from None
    except (OSError, ValueError, KeyError) as exc:
        raise TelegramError(f"{method}: {type(exc).__name__}") from None


def bot_name() -> str:
    global _me
    if _me is None:
        _me = call("getMe")["username"]
    return _me


def send(chat: int, html: str, suggestions: Optional[list[str]] = None, photo: Optional[bytes] = None) -> None:
    """Câu gợi ý thành các nút dưới ô nhập; bấm là gửi đúng câu đó. Có ảnh thì chữ ngắn nằm ngay dưới ảnh, chữ dài gửi thành
    tin riêng; ảnh không gửi được thì vẫn gửi chữ."""
    markup = ({"keyboard": [[{"text": s[:200]}] for s in suggestions[:3]], "resize_keyboard": True, "one_time_keyboard": True}
              if suggestions else {"remove_keyboard": True})
    if photo:
        fits = len(html) <= MAX_CAPTION
        try:
            call("sendPhoto", photo=photo, chat_id=chat, **({"caption": html, "parse_mode": "HTML", "reply_markup": markup} if fits else {}))
            if fits:
                return
        except TelegramError as exc:
            log.warning("Không gửi được ảnh biểu đồ: %s", exc)
    call("sendMessage", chat_id=chat, text=html, parse_mode="HTML", reply_markup=markup, link_preview_options={"is_disabled": True})


# ---------------------------------------------------------------- nối tài khoản

def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def new_code(user_id: str) -> str:
    code = secrets.token_urlsafe(24)
    with quick(app_engine) as conn:
        conn.execute(
            text("INSERT INTO app.telegram_links (user_id, code_hash, code_expires) VALUES (:u, :h, now() + make_interval(mins => :m))"
                 " ON CONFLICT (user_id) DO UPDATE SET code_hash = :h, code_expires = now() + make_interval(mins => :m)"),
            {"u": user_id, "h": _hash(code), "m": CODE_MINUTES})
    return code


def _link(chat: int, code: str) -> str:
    with app_engine.begin() as conn:
        owner = conn.execute(
            text("SELECT user_id FROM app.telegram_links WHERE code_hash = :h AND code_expires > now() FOR UPDATE"), {"h": _hash(code)}).scalar_one_or_none()
        if owner is None:
            return "Liên kết này đã dùng hoặc hết hạn. Vào web, mục Bảng của tôi, để lấy liên kết mới."
        conn.execute(text("UPDATE app.telegram_links SET chat_id = NULL, linked_at = NULL WHERE chat_id = :c AND user_id <> :u"), {"c": chat, "u": owner})
        conn.execute(text("UPDATE app.telegram_links SET chat_id = :c, linked_at = now(), code_hash = NULL, code_expires = NULL, conversation_id = NULL"
                          " WHERE user_id = :u"), {"c": chat, "u": owner})
    return f"Đã nối với tài khoản của bạn.\n\n{HELP}"


def _unlink(where: str, value: Any) -> None:
    with quick(app_engine) as conn:
        conn.execute(text(f"DELETE FROM app.telegram_links WHERE {where} = :v"), {"v": value})


# ---------------------------------------------------------------- trả lời

def _ask(chat: int, question: str, user: UserContext, conversation: Optional[uuid.UUID]) -> None:
    if len(question) > MAX_QUESTION:
        return send(chat, f"Câu hỏi dài quá {MAX_QUESTION} chữ. Hãy viết ngắn hơn.")
    if conversation is None:
        conversation = uuid.uuid4()
        with quick(app_engine) as conn:
            conn.execute(text("UPDATE app.telegram_links SET conversation_id = :c WHERE chat_id = :chat"), {"c": conversation, "chat": chat})
    try:
        history, cid = prepare_question(AskRequest(question=question, conversation_id=conversation), user)
    except HTTPException as exc:
        return send(chat, escape(str(exc.detail)))
    try:
        call("sendChatAction", chat_id=chat, action="typing")
    except TelegramError:
        pass        # chỉ là dòng "đang soạn tin"
    resp = ask_service.ask(question, user, history, cid, use_grant=False)
    send(chat, telegram_text.answer(resp) + _web_link(cid), resp.suggestions, _picture(question, resp))


def _web_link(conversation: Optional[str]) -> str:
    """Mở đúng cuộc trò chuyện này trên web: bảng đầy đủ, biểu đồ, tải Excel."""
    base = settings.assistant_url.rstrip("/")
    if not (conversation and base.startswith("https://")):
        return ""
    return f'\n\n<a href="{escape(base)}/chat?c={conversation}">Mở trên web</a>'


def _last_sql(chat: int, user: UserContext, conversation: Optional[uuid.UUID]) -> str:
    if conversation is None:
        return "Chưa có câu trả lời nào trong cuộc trò chuyện này."
    with quick(app_engine) as conn:
        sql = conn.execute(text("SELECT sql FROM app.query_logs WHERE user_id = :u AND conversation_id = :c AND sql IS NOT NULL"
                                " AND NOT hidden ORDER BY created_at DESC LIMIT 1"), {"u": user.user_id, "c": conversation}).scalar_one_or_none()
    return f"<pre>{escape(sql[:3500])}</pre>" if sql else "Câu trả lời vừa rồi không có câu SQL nào."


def report(chat: int, items: list[dict[str, Any]], alert: Optional[dict[str, list[dict]]] = None) -> None:
    """Báo cáo tuần (alert None) hoặc tin báo bất thường cho các ô đã ghim, gửi bằng bot. Báo cáo tuần kèm ảnh biểu đồ."""
    if alert is not None:
        return send(chat, telegram_text.alert(items, alert))
    send(chat, "<b>Báo cáo tuần</b>\n\n" + telegram_text.board(items))
    drawn = 0
    for item in items:
        data = item["data"]
        if drawn >= MAX_REPORT_PICTURES or not data:
            continue
        picture = _picture(item["title"], AskResponse(status="ok", **{k: data[k] for k in ("columns", "rows", "chart")}))
        if picture:
            send(chat, f"<b>{escape(item['title'])}</b>", photo=picture)
            drawn += 1


def _picture(question: str, resp: AskResponse) -> Optional[bytes]:
    try:
        return chart_image.draw(question, resp)
    except Exception:  # noqa: BLE001 — hỏng ảnh thì người hỏi vẫn phải nhận được câu trả lời
        log.exception("Không vẽ được biểu đồ")
        return None


def _reply(chat: int, words: str) -> None:
    command, _, rest = words.partition(" ")
    command = command.split("@")[0].lower() if words.startswith("/") else ""
    if command == "/start" and rest.strip():
        return send(chat, _link(chat, rest.strip()))
    with quick(app_engine) as conn:
        link = conn.execute(text("SELECT user_id, conversation_id FROM app.telegram_links WHERE chat_id = :c"), {"c": chat}).mappings().first()
    if link is None:
        return send(chat, "Bot này chỉ trả lời tài khoản đã nối. Đăng nhập web trợ lý, vào mục Bảng của tôi rồi bấm “Nối với Telegram”.")
    if command == "/huy":
        _unlink("chat_id", chat)
        return send(chat, "Đã ngắt kết nối. Muốn dùng lại thì nối từ web.")
    user = load_user(str(link["user_id"]))
    if user is None:
        return send(chat, "Tài khoản đã bị khóa hoặc không còn.")
    if command == "/moi":
        with quick(app_engine) as conn:
            conn.execute(text("UPDATE app.telegram_links SET conversation_id = NULL WHERE chat_id = :c"), {"c": chat})
        return send(chat, "Đã bắt đầu cuộc trò chuyện mới.")
    if command == "/bang":
        return send(chat, telegram_text.board(reports.collect(user)))
    if command == "/vidu":
        return _examples(chat, user)
    if command == "/sql":
        return send(chat, _last_sql(chat, user, link["conversation_id"]))
    if command:
        return send(chat, HELP)
    return _ask(chat, words, user, link["conversation_id"])


EXAMPLES_SHOWN = 6


def _examples(chat: int, user: UserContext) -> None:
    """Vài câu mẫu hợp quyền, mỗi lần một khác; ba câu đầu thành nút bấm là hỏi ngay."""
    found = [e["question"] for e in guide.examples_for(user) if not e["approval"]]   # câu cần duyệt không chạy qua Telegram
    if not found:
        return send(chat, HELP)
    picked = random.sample(found, min(EXAMPLES_SHOWN, len(found)))
    lines = "\n".join(f"• {escape(q)}" for q in picked)
    send(chat, f"Bạn thử hỏi:\n{lines}\n\nGõ /vidu lần nữa để xem câu khác.", suggestions=picked[:3])


def handle(update: dict[str, Any]) -> None:
    """Xử lý một tin. Không ném lỗi ra ngoài."""
    message = update.get("message") or {}
    chat = message.get("chat") or {}
    if chat.get("type") != "private":       # trong nhóm thì người khác cũng đọc được câu trả lời
        return
    number, words = int(chat["id"]), str(message.get("text") or "").strip()
    with _lock:
        if update.get("update_id") in _seen:
            return
        _seen[update.get("update_id")] = None
        while len(_seen) > 1000:
            _seen.popitem(last=False)
        waiting = number in _busy
        _busy.add(number)
    try:
        if waiting:
            return send(number, "Đang trả lời câu trước, bạn chờ một chút rồi gửi lại nhé.")
        if not words:
            return send(number, "Bot chỉ đọc được tin nhắn chữ.")
        _reply(number, words)
    except TelegramError as exc:
        log.warning("Telegram lỗi %s", exc)
    except Exception:  # noqa: BLE001 — luồng riêng: người dùng phải biết là đã lỗi
        log.exception("Lỗi khi trả lời Telegram")
        try:
            send(number, "Máy chủ gặp lỗi khi trả lời. Hãy thử lại.")
        except TelegramError:
            pass
    finally:
        if not waiting:
            with _lock:
                _busy.discard(number)


# ---------------------------------------------------------------- nhận tin

def _secret() -> str:
    return hmac.new(settings.telegram_bot_token.encode(), b"webhook", hashlib.sha256).hexdigest()


@router.post("/webhook", include_in_schema=False)
async def webhook(request: Request, x_telegram_bot_api_secret_token: str = Header(default="")) -> dict:
    if not configured() or not hmac.compare_digest(x_telegram_bot_api_secret_token.encode(), _secret().encode()):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Không được phép")
    _pool.submit(handle, await request.json())      # trả lời Telegram ngay; chờ lâu thì Telegram gửi lại tin
    return {"ok": True}


def _poll(stop: threading.Event) -> None:
    offset = 0
    while not stop.is_set():
        try:
            for update in call("getUpdates", wait=40, timeout=25, offset=offset, allowed_updates=["message"]):
                offset = update["update_id"] + 1
                _pool.submit(handle, update)
        except TelegramError as exc:
            log.warning("Không nhận được tin Telegram: %s", exc)
            stop.wait(15)


def start(stop: threading.Event) -> None:
    """Chạy nền cùng backend. Không có token thì không làm gì."""
    if not configured():
        log.info("Chưa đặt TELEGRAM_BOT_TOKEN, không chạy bot Telegram")
        return

    def run() -> None:
        while not stop.is_set():
            try:
                call("setMyCommands", commands=[{"command": c, "description": d} for c, d in COMMANDS])
                if settings.public_url:
                    call("setWebhook", url=f"{settings.public_url.rstrip('/')}/telegram/webhook", secret_token=_secret(), allowed_updates=["message"])
                    log.info("Bot Telegram nhận tin qua webhook")
                    return
                if call("getWebhookInfo").get("url"):
                    # Bot đang phục vụ ở bản trên mạng: nhận tin ở đây sẽ cướp tin của bản đó.
                    log.warning("Bot Telegram đang chạy ở máy chủ khác, máy này không nhận tin. Muốn thử ở máy thì dùng một bot khác.")
                    return
                log.info("Bot Telegram nhận tin bằng long polling")
                return _poll(stop)
            except TelegramError as exc:
                log.warning("Chưa khởi động được bot Telegram: %s", exc)
                stop.wait(60)
    threading.Thread(target=run, name="telegram", daemon=True).start()


# ---------------------------------------------------------------- trang web

@router.get("")
def link_status(user: UserContext = Depends(get_current_user)) -> dict:
    if not configured():
        return {"ready": False, "linked": False}
    try:
        with quick(app_engine) as conn:
            linked = conn.execute(text("SELECT chat_id IS NOT NULL FROM app.telegram_links WHERE user_id = :u"), {"u": user.user_id}).scalar_one_or_none()
    except ProgrammingError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="Chưa chạy migration 007 nên chưa dùng được bot Telegram") from exc
    return {"ready": True, "linked": bool(linked)}


@router.post("/link")
def make_link(user: UserContext = Depends(get_current_user)) -> dict:
    if not configured():
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Máy chủ chưa cấu hình bot Telegram")
    try:
        name = bot_name()
    except TelegramError as exc:
        log.warning("Telegram lỗi %s", exc)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail="Chưa gọi được Telegram. Hãy thử lại sau.") from exc
    return {"url": f"https://t.me/{name}?start={new_code(user.user_id)}", "minutes": CODE_MINUTES}


@router.delete("/link")
def remove_link(user: UserContext = Depends(get_current_user)) -> dict:
    _unlink("user_id", user.user_id)
    return {"status": "ok"}
