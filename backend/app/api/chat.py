"""Tin nhắn trên Chợ Mây.

Hai loại cuộc trò chuyện:
  - shop: người mua với một cửa hàng. Người bán trả lời ở web người bán.
  - cskh: người mua với chăm sóc khách hàng của sàn. AI trả lời trước (services/support_ai.py); câu nào cần người
    thì chuyển sang trạng thái "chờ người", admin trả lời ở web quản trị.

Quyền kiểm tra ở SERVER trong từng hàm:
  - khách chỉ thấy cuộc của mình (khach_id = tài khoản đang đăng nhập),
  - người bán chỉ thấy cuộc gửi tới cửa hàng của mình,
  - admin chỉ thấy cuộc CSKH, không đọc tin nhắn riêng giữa khách và cửa hàng.
Cuộc không thuộc quyền trả 404 để không lộ là có tồn tại.
"""
from __future__ import annotations

import asyncio
import json
import time
from typing import Annotated, Any, Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, StringConstraints
from sqlalchemy import Connection, text

from ai.types import UserContext
from backend.app.api.manage import require_seller
from backend.app.api.market import err, one, require_buyer, rows
from backend.app.auth import require_admin, user_from_token
from backend.app.config import settings
from backend.app.db import app_engine, quick
from backend.app.services import live, support_ai

buyer = APIRouter(prefix="/chat", tags=["chat"])
seller = APIRouter(prefix="/seller/chat", tags=["chat"])
admin = APIRouter(prefix="/admin/support", tags=["chat"])
socket = APIRouter(tags=["chat"])

PER_MINUTE = 12          # tin một người gửi được trong một phút, chặn gửi dồn
CSKH_NAME = "Chăm sóc khách hàng Chợ Mây"

NoiDung = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class StartIn(BaseModel):
    loai: Literal["shop", "cskh"]
    cua_hang_id: Optional[int] = None


class MessageIn(BaseModel):
    noi_dung: NoiDung
    san_pham_id: Optional[int] = None
    don_hang_id: Optional[int] = None


class StateIn(BaseModel):
    trang_thai: Literal["ai", "dong"]


_ready = False


def _check_ready(conn: Connection) -> None:
    """Chưa chạy migration 010 thì báo rõ thay vì lỗi 500."""
    global _ready
    if not _ready:
        if conn.execute(text("SELECT to_regclass('app.tin_nhan') IS NOT NULL")).scalar_one():
            _ready = True
        else:
            raise err(status.HTTP_503_SERVICE_UNAVAILABLE, "Tin nhắn chưa sẵn sàng: máy chủ chưa chạy migration 010")


def waiting_count(conn: Connection) -> int:
    """Số cuộc CSKH đang chờ người, cho số đếm ở menu admin. Chưa có bảng thì 0."""
    if not conn.execute(text("SELECT to_regclass('app.hoi_thoai') IS NOT NULL")).scalar_one():
        return 0
    return conn.execute(text("SELECT count(*) FROM app.hoi_thoai WHERE loai = 'cskh' AND trang_thai = 'cho_nguoi'")).scalar_one()


# ---------------------------------------------------------------- dùng chung

LAST = """
  (SELECT json_build_object('noi_dung', left(m.noi_dung, 120), 'nguoi_gui', m.nguoi_gui, 'created_at', m.created_at)::text
     FROM app.tin_nhan m WHERE m.hoi_thoai_id = h.id ORDER BY m.id DESC LIMIT 1) AS tin_cuoi
"""

MESSAGES = """
SELECT * FROM (
  SELECT m.id, m.nguoi_gui, m.noi_dung, m.created_at,
         m.san_pham_id, sp.ten_san_pham, sp.gia_niem_yet, sp.hinh_anh[1] AS anh,
         m.don_hang_id, d.ma_don, d.trang_thai AS don_trang_thai, d.tong_thanh_toan
  FROM app.tin_nhan m
  LEFT JOIN demo.san_pham sp ON sp.id = m.san_pham_id
  LEFT JOIN demo.don_hang d ON d.id = m.don_hang_id
  WHERE m.hoi_thoai_id = :t AND m.id > :after
  ORDER BY m.id DESC LIMIT 100
) x ORDER BY id
"""


def _listed(found: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Cột tin_cuoi là JSON; rows() đổi nó thành chuỗi nên đọc lại thành đối tượng."""
    for r in found:
        if isinstance(r.get("tin_cuoi"), str):
            r["tin_cuoi"] = json.loads(r["tin_cuoi"])
    return found


def _messages(conn: Connection, thread_id: int, after: int) -> list[dict[str, Any]]:
    out = []
    for r in rows(conn, MESSAGES, t=thread_id, after=after):
        out.append({
            "id": r["id"], "nguoi_gui": r["nguoi_gui"], "noi_dung": r["noi_dung"], "created_at": r["created_at"],
            "san_pham": {"id": r["san_pham_id"], "ten": r["ten_san_pham"], "gia": r["gia_niem_yet"], "anh": r["anh"]} if r["ten_san_pham"] else None,
            "don_hang": {"id": r["don_hang_id"], "ma_don": r["ma_don"], "trang_thai": r["don_trang_thai"], "tong": r["tong_thanh_toan"]} if r["ma_don"] else None,
        })
    return out


def _too_fast(conn: Connection, author: str) -> None:
    sent = conn.execute(
        text("SELECT count(*) FROM app.tin_nhan WHERE tac_gia_id = :a AND created_at >= now() - interval '1 minute'"), {"a": author}
    ).scalar_one()
    if sent >= PER_MINUTE:
        raise err(status.HTTP_429_TOO_MANY_REQUESTS, "Bạn gửi hơi nhanh, chờ một chút rồi gửi tiếp nhé")


def _insert(conn: Connection, thread_id: int, who: str, author: str, body: MessageIn, *, store: Optional[int] = None,
            ma_kh: Optional[str] = None) -> int:
    """Ghi một tin, kiểm tra món và đơn đính kèm có thật và đúng chủ."""
    if body.san_pham_id is not None:
        found = one(conn, "SELECT cua_hang_id FROM demo.san_pham WHERE id = :p", p=body.san_pham_id)
        if not found or (who == "shop" and found["cua_hang_id"] != store):
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy sản phẩm đính kèm")
    if body.don_hang_id is not None:
        found = one(conn, "SELECT ma_kh, cua_hang_id FROM demo.don_hang WHERE id = :d", d=body.don_hang_id)
        if not found or (ma_kh is not None and found["ma_kh"] != ma_kh) or (store is not None and found["cua_hang_id"] != store):
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy đơn hàng đính kèm")
    new_id = conn.execute(
        text("INSERT INTO app.tin_nhan (hoi_thoai_id, nguoi_gui, tac_gia_id, noi_dung, san_pham_id, don_hang_id)"
             " VALUES (:t, :w, :a, :b, :p, :d) RETURNING id"),
        {"t": thread_id, "w": who, "a": author, "b": body.noi_dung, "p": body.san_pham_id, "d": body.don_hang_id},
    ).scalar_one()
    mark = "khach_doc_den" if who == "khach" else "ben_kia_doc_den"
    conn.execute(text(f"UPDATE app.hoi_thoai SET tin_cuoi_luc = now(), {mark} = :i WHERE id = :t"), {"t": thread_id, "i": new_id})
    return new_id


def _read(conn: Connection, t: dict[str, Any], column: str, messages: list[dict[str, Any]]) -> None:
    """Đánh dấu đã xem. Có tin mới thì báo bên kia để hiện "Đã xem" và bớt số chưa đọc ở các tab khác."""
    if messages and messages[-1]["id"] > t[column]:
        conn.execute(text(f"UPDATE app.hoi_thoai SET {column} = greatest({column}, :i) WHERE id = :t"),
                     {"t": t["id"], "i": messages[-1]["id"]})
        live.notify(t["id"], t["khach_id"], t["cua_hang_id"])


# ---------------------------------------------------------------- người mua

def _my_thread(conn: Connection, user: UserContext, thread_id: int, lock: bool = False) -> dict[str, Any]:
    t = one(conn, "SELECT h.*, c.ten_cua_hang FROM app.hoi_thoai h LEFT JOIN demo.cua_hang c ON c.id = h.cua_hang_id"
                  f" WHERE h.id = :t AND h.khach_id = :u{' FOR UPDATE OF h' if lock else ''}", t=thread_id, u=user.user_id)
    if t is None:
        raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy cuộc trò chuyện")
    return t


def _buyer_view(t: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": t["id"], "loai": t["loai"], "trang_thai": t["trang_thai"], "cua_hang_id": t["cua_hang_id"],
        "ten": t["ten_cua_hang"] if t["loai"] == "shop" else CSKH_NAME,
        "ai_dang_viet": t["ai_dang_viet"], "ben_kia_doc_den": t["ben_kia_doc_den"],
    }


@buyer.get("/threads")
def my_threads(user: UserContext = Depends(require_buyer)) -> list[dict]:
    with quick(app_engine) as conn:
        _check_ready(conn)
        return _listed(rows(
            conn,
            f"""
            SELECT h.id, h.loai, h.trang_thai, h.cua_hang_id, h.ai_dang_viet, h.tin_cuoi_luc,
                   CASE WHEN h.loai = 'cskh' THEN :cskh ELSE c.ten_cua_hang END AS ten, c.loai AS loai_cua_hang,
                   (SELECT count(*) FROM app.tin_nhan m WHERE m.hoi_thoai_id = h.id AND m.id > h.khach_doc_den AND m.nguoi_gui <> 'khach') AS chua_doc,
                   {LAST}
            FROM app.hoi_thoai h LEFT JOIN demo.cua_hang c ON c.id = h.cua_hang_id
            WHERE h.khach_id = :u
            ORDER BY (h.loai = 'cskh') DESC, h.tin_cuoi_luc DESC
            LIMIT 100
            """,
            u=user.user_id, cskh=CSKH_NAME,
        ))


@buyer.get("/unread")
def my_unread(user: UserContext = Depends(require_buyer)) -> dict:
    with quick(app_engine) as conn:
        _check_ready(conn)
        return {"so": conn.execute(
            text("SELECT count(*) FROM app.hoi_thoai h JOIN app.tin_nhan m ON m.hoi_thoai_id = h.id"
                 " WHERE h.khach_id = :u AND m.id > h.khach_doc_den AND m.nguoi_gui <> 'khach'"), {"u": user.user_id}
        ).scalar_one()}


@buyer.post("/threads")
def start(body: StartIn, user: UserContext = Depends(require_buyer)) -> dict:
    with app_engine.begin() as conn:
        _check_ready(conn)
        if body.loai == "shop":
            if body.cua_hang_id is None:
                raise err(status.HTTP_422_UNPROCESSABLE_ENTITY, "Thiếu cửa hàng")
            store = one(conn, "SELECT trang_thai FROM demo.cua_hang WHERE id = :c", c=body.cua_hang_id)
            if store is None:
                raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy cửa hàng")
            if user.cua_hang_id == body.cua_hang_id:
                raise err(status.HTTP_409_CONFLICT, "Đây là cửa hàng của bạn")
            if store["trang_thai"] == "Bị khóa":
                raise err(status.HTTP_409_CONFLICT, "Cửa hàng đang bị khóa, chưa nhắn được")
            conn.execute(
                text("INSERT INTO app.hoi_thoai (loai, khach_id, cua_hang_id) VALUES ('shop', :u, :c)"
                     " ON CONFLICT (khach_id, cua_hang_id) WHERE loai = 'shop' DO NOTHING"),
                {"u": user.user_id, "c": body.cua_hang_id},
            )
            t = one(conn, "SELECT id FROM app.hoi_thoai WHERE loai = 'shop' AND khach_id = :u AND cua_hang_id = :c",
                    u=user.user_id, c=body.cua_hang_id)
        else:
            created = conn.execute(
                text("INSERT INTO app.hoi_thoai (loai, khach_id, trang_thai) VALUES ('cskh', :u, 'ai')"
                     " ON CONFLICT (khach_id) WHERE loai = 'cskh' DO NOTHING RETURNING id"),
                {"u": user.user_id},
            ).first()
            if created:
                name = conn.execute(text("SELECT full_name FROM app.profiles WHERE user_id = :u"), {"u": user.user_id}).scalar()
                hello = f"Chào {name.split()[-1]}" if name and name.strip() else "Chào bạn"
                support_ai.add_message(
                    conn, created[0], "ai",
                    f"{hello}, mình là trợ lý AI của Chợ Mây. Bạn hỏi mình về đơn hàng, phí giao, trả hàng hay mã giảm giá nhé. "
                    "Cần nói chuyện với nhân viên thì bấm \"Gặp nhân viên\".",
                )
            t = one(conn, "SELECT id FROM app.hoi_thoai WHERE loai = 'cskh' AND khach_id = :u", u=user.user_id)
        return _buyer_view(_my_thread(conn, user, t["id"]))


@buyer.get("/threads/{thread_id}")
def my_thread(thread_id: int, after: int = Query(0, ge=0), user: UserContext = Depends(require_buyer)) -> dict:
    with quick(app_engine) as conn:
        _check_ready(conn)
        t = _my_thread(conn, user, thread_id)
        messages = _messages(conn, thread_id, after)
        _read(conn, t, "khach_doc_den", messages)
        return {**_buyer_view(t), "tin_nhan": messages}


@buyer.post("/threads/{thread_id}/messages", status_code=status.HTTP_201_CREATED)
def send(thread_id: int, body: MessageIn, tasks: BackgroundTasks, user: UserContext = Depends(require_buyer)) -> dict:
    run_ai = False
    with app_engine.begin() as conn:
        _check_ready(conn)
        t = _my_thread(conn, user, thread_id, lock=True)
        _too_fast(conn, user.user_id)
        new_id = _insert(conn, thread_id, "khach", user.user_id, body, ma_kh=user.ma_kh or "",
                         store=t["cua_hang_id"] if t["loai"] == "shop" else None)
        if t["loai"] == "cskh" and t["trang_thai"] in ("ai", "dong"):
            conn.execute(text("UPDATE app.hoi_thoai SET trang_thai = 'ai', nhan_vien_id = NULL WHERE id = :t"), {"t": thread_id})
            reason = support_ai.wants_human(body.noi_dung)
            if reason:
                support_ai.hand_off(conn, thread_id, reason)
            else:
                run_ai = True
    live.notify(thread_id, user.user_id, t["cua_hang_id"])
    if run_ai:
        tasks.add_task(support_ai.answer, thread_id)   # chạy sau khi trả lời trình duyệt; AI viết xong thì báo qua WebSocket
    return {"id": new_id, "ai_dang_viet": run_ai}


@buyer.post("/threads/{thread_id}/human")
def ask_human(thread_id: int, user: UserContext = Depends(require_buyer)) -> dict:
    with app_engine.begin() as conn:
        _check_ready(conn)
        t = _my_thread(conn, user, thread_id, lock=True)
        if t["loai"] != "cskh":
            raise err(status.HTTP_409_CONFLICT, "Cuộc trò chuyện với cửa hàng đã là người thật trả lời")
        support_ai.hand_off(conn, thread_id, "Khách bấm Gặp nhân viên")
        result = _buyer_view(_my_thread(conn, user, thread_id))
    live.notify(thread_id, user.user_id, None)
    return result


# ---------------------------------------------------------------- người bán

def _store_thread(conn: Connection, user: UserContext, thread_id: int) -> dict[str, Any]:
    t = one(conn, "SELECT * FROM app.hoi_thoai WHERE id = :t AND loai = 'shop' AND cua_hang_id = :c", t=thread_id, c=user.cua_hang_id)
    if t is None:
        raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy cuộc trò chuyện")
    return t


CUSTOMER = """
  coalesce(nullif(trim(p.full_name), ''), 'Khách') AS ten_khach, p.ma_kh
"""


@seller.get("/threads")
def store_threads(user: UserContext = Depends(require_seller)) -> list[dict]:
    with quick(app_engine) as conn:
        _check_ready(conn)
        return _listed(rows(
            conn,
            f"""
            SELECT h.id, h.tin_cuoi_luc, {CUSTOMER},
                   (SELECT count(*) FROM demo.don_hang d WHERE d.ma_kh = p.ma_kh AND d.cua_hang_id = h.cua_hang_id) AS so_don,
                   (SELECT count(*) FROM app.tin_nhan m WHERE m.hoi_thoai_id = h.id AND m.id > h.ben_kia_doc_den AND m.nguoi_gui = 'khach') AS chua_doc,
                   {LAST}
            FROM app.hoi_thoai h JOIN app.profiles p ON p.user_id = h.khach_id
            WHERE h.loai = 'shop' AND h.cua_hang_id = :c AND EXISTS (SELECT 1 FROM app.tin_nhan m WHERE m.hoi_thoai_id = h.id)
            ORDER BY h.tin_cuoi_luc DESC
            LIMIT 100
            """,
            c=user.cua_hang_id,
        ))


@seller.get("/unread")
def store_unread(user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        _check_ready(conn)
        return {"so": conn.execute(
            text("SELECT count(*) FROM app.hoi_thoai h JOIN app.tin_nhan m ON m.hoi_thoai_id = h.id"
                 " WHERE h.loai = 'shop' AND h.cua_hang_id = :c AND m.id > h.ben_kia_doc_den AND m.nguoi_gui = 'khach'"),
            {"c": user.cua_hang_id},
        ).scalar_one()}


@seller.get("/threads/{thread_id}")
def store_thread(thread_id: int, after: int = Query(0, ge=0), user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        _check_ready(conn)
        t = _store_thread(conn, user, thread_id)
        who = one(conn, f"SELECT {CUSTOMER} FROM app.profiles p WHERE p.user_id = :u", u=t["khach_id"]) or {}
        messages = _messages(conn, thread_id, after)
        _read(conn, t, "ben_kia_doc_den", messages)
        return {"id": t["id"], "ten_khach": who.get("ten_khach"), "ma_kh": who.get("ma_kh"),
                "khach_doc_den": t["khach_doc_den"], "tin_nhan": messages}


@seller.post("/threads/{thread_id}/messages", status_code=status.HTTP_201_CREATED)
def store_send(thread_id: int, body: MessageIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        _check_ready(conn)
        t = _store_thread(conn, user, thread_id)
        _too_fast(conn, user.user_id)
        new_id = _insert(conn, thread_id, "shop", user.user_id, body, store=user.cua_hang_id)
    live.notify(thread_id, t["khach_id"], user.cua_hang_id)
    return {"id": new_id}


# ---------------------------------------------------------------- admin: chăm sóc khách hàng

def _support_thread(conn: Connection, thread_id: int, lock: bool = False) -> dict[str, Any]:
    t = one(conn, f"SELECT * FROM app.hoi_thoai WHERE id = :t AND loai = 'cskh'{' FOR UPDATE' if lock else ''}", t=thread_id)
    if t is None:
        raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy cuộc trò chuyện")
    return t


@admin.get("/threads")
def support_threads(
    trang_thai: Literal["cho_nguoi", "nguoi", "ai", "dong", "tat_ca"] = "cho_nguoi",
    _: UserContext = Depends(require_admin),
) -> dict:
    with quick(app_engine) as conn:
        _check_ready(conn)
        where = "" if trang_thai == "tat_ca" else "AND h.trang_thai = :s"
        order = "h.chuyen_luc" if trang_thai == "cho_nguoi" else "h.tin_cuoi_luc DESC"
        found = rows(
            conn,
            f"""
            SELECT h.id, h.trang_thai, h.ly_do_chuyen, h.chuyen_luc, h.tin_cuoi_luc, h.ai_dang_viet, {CUSTOMER},
                   nv.full_name AS nhan_vien,
                   (SELECT count(*) FROM app.tin_nhan m WHERE m.hoi_thoai_id = h.id AND m.id > h.ben_kia_doc_den AND m.nguoi_gui = 'khach') AS chua_doc,
                   {LAST}
            FROM app.hoi_thoai h
            JOIN app.profiles p ON p.user_id = h.khach_id
            LEFT JOIN app.profiles nv ON nv.user_id = h.nhan_vien_id
            WHERE h.loai = 'cskh' {where}
            ORDER BY {order}
            LIMIT 100
            """,
            s=trang_thai,
        )
        counts = rows(conn, "SELECT trang_thai, count(*) AS so FROM app.hoi_thoai WHERE loai = 'cskh' GROUP BY trang_thai")
        return {"items": _listed(found), "dem": {r["trang_thai"]: r["so"] for r in counts}}


@admin.get("/threads/{thread_id}")
def support_thread(thread_id: int, after: int = Query(0, ge=0), _: UserContext = Depends(require_admin)) -> dict:
    with quick(app_engine) as conn:
        _check_ready(conn)
        t = _support_thread(conn, thread_id)
        messages = _messages(conn, thread_id, after)
        _read(conn, t, "ben_kia_doc_den", messages)
        result = {"id": t["id"], "trang_thai": t["trang_thai"], "ly_do_chuyen": t["ly_do_chuyen"], "chuyen_luc": t["chuyen_luc"],
                  "ai_dang_viet": t["ai_dang_viet"], "khach_doc_den": t["khach_doc_den"], "tin_nhan": messages}
        if after == 0:   # lần mở đầu: kèm thông tin khách để nhân viên khỏi phải tra
            result["khach"] = support_ai.customer_facts(conn, str(t["khach_id"]))
        return result


@admin.post("/threads/{thread_id}/messages", status_code=status.HTTP_201_CREATED)
def support_send(thread_id: int, body: MessageIn, me: UserContext = Depends(require_admin)) -> dict:
    with app_engine.begin() as conn:
        _check_ready(conn)
        t = _support_thread(conn, thread_id, lock=True)
        _too_fast(conn, me.user_id)
        new_id = _insert(conn, thread_id, "nhan_vien", me.user_id, body)
        # Nhân viên trả lời là nhận cuộc này: AI thôi trả lời cho tới khi được trả lại.
        conn.execute(text("UPDATE app.hoi_thoai SET trang_thai = 'nguoi', nhan_vien_id = :u, chuyen_luc = coalesce(chuyen_luc, now())"
                          " WHERE id = :t"), {"t": thread_id, "u": me.user_id})
    live.notify(thread_id, t["khach_id"], None)
    return {"id": new_id}


@admin.post("/threads/{thread_id}/state")
def support_state(thread_id: int, body: StateIn, me: UserContext = Depends(require_admin)) -> dict:
    with app_engine.begin() as conn:
        _check_ready(conn)
        t = _support_thread(conn, thread_id, lock=True)
        say = ("Nhân viên đã chuyển cuộc trò chuyện lại cho trợ lý AI. Bạn cần gì cứ nhắn nhé."
               if body.trang_thai == "ai" else "Nhân viên đã kết thúc phiên hỗ trợ. Bạn nhắn tiếp bất cứ lúc nào nhé.")
        conn.execute(text("UPDATE app.hoi_thoai SET trang_thai = :s, nhan_vien_id = NULL, ly_do_chuyen = NULL, chuyen_luc = NULL"
                          " WHERE id = :t"), {"t": thread_id, "s": body.trang_thai})
        support_ai.add_message(conn, thread_id, "he_thong", say, me.user_id)
    live.notify(thread_id, t["khach_id"], None)
    return {"trang_thai": body.trang_thai}


# ---------------------------------------------------------------- WebSocket: báo tin tức thì

SOCKET_LIFETIME = 50 * 60    # giây; hết thì đóng để trình duyệt nối lại bằng token mới (token Supabase sống 1 giờ)
PING_EVERY = 25              # giây; giữ kết nối qua proxy hay cắt kết nối im lặng
TYPING_GAP = 2.0             # giây giữa hai lần báo "đang soạn" của cùng một kết nối


def _rooms_of(user: Any) -> list[str]:
    rooms = []
    if user.role in ("khach_hang", "nguoi_ban"):
        rooms.append(f"user:{user.user_id}")
    if user.role == "nguoi_ban" and user.cua_hang_id is not None:
        rooms.append(f"store:{user.cua_hang_id}")
    if user.role == "admin":
        rooms.append("support")
    return rooms


def _typing_side(user: Any, thread_id: int) -> Optional[tuple[str, list[str]]]:
    """Người này được báo "đang soạn" trong cuộc nào, với tư cách gì. Không thuộc quyền thì None."""
    with quick(app_engine) as conn:
        t = one(conn, "SELECT khach_id, cua_hang_id, loai FROM app.hoi_thoai WHERE id = :t", t=thread_id)
    if t is None:
        return None
    rooms = live.rooms_of_thread(t["khach_id"], t["cua_hang_id"])
    if str(t["khach_id"]) == user.user_id:
        return "khach", rooms
    if t["loai"] == "shop" and user.role == "nguoi_ban" and t["cua_hang_id"] == user.cua_hang_id:
        return "shop", rooms
    if t["loai"] == "cskh" and user.role == "admin":
        return "nhan_vien", rooms
    return None


@socket.websocket("/ws")
async def live_socket(ws: WebSocket) -> None:
    """Trình duyệt nối vào rồi gửi {"type": "auth", "token": "<token Supabase>"} trong 10 giây đầu.
    Token không đi trên địa chỉ (địa chỉ hay bị ghi vào nhật ký máy chủ)."""
    origin = ws.headers.get("origin")
    if origin and origin not in settings.cors_origin_list:
        await ws.close(code=1008)
        return
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), timeout=10)
        user = await run_in_threadpool(user_from_token, str(first.get("token", "")) if isinstance(first, dict) else "")
    except (asyncio.TimeoutError, HTTPException, ValueError, WebSocketDisconnect, KeyError):
        await ws.close(code=4401)
        return

    rooms = _rooms_of(user)
    queue: asyncio.Queue = asyncio.Queue(maxsize=live.QUEUE_SIZE)
    live.hub.join(rooms, queue)
    allowed: dict[int, Optional[tuple[str, list[str]]]] = {}
    last_typing = 0.0
    ends = time.monotonic() + SOCKET_LIFETIME

    async def pump() -> None:
        while time.monotonic() < ends:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=PING_EVERY)
            except asyncio.TimeoutError:
                event = {"type": "ping"}
            await ws.send_json(event)

    async def listen() -> None:
        nonlocal last_typing
        while True:
            msg = await ws.receive_json()
            if not isinstance(msg, dict) or msg.get("type") != "typing" or not isinstance(msg.get("id"), int):
                continue
            now = time.monotonic()
            if now - last_typing < TYPING_GAP:
                continue
            last_typing = now
            tid = msg["id"]
            if tid not in allowed:
                allowed[tid] = await run_in_threadpool(_typing_side, user, tid)
            side = allowed[tid]
            if side:
                live.hub.publish(side[1], {"type": "typing", "id": tid, "tu": side[0]})

    try:
        await ws.send_json({"type": "ready"})
        tasks = [asyncio.create_task(pump()), asyncio.create_task(listen())]
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for p in pending:
            p.cancel()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        live.hub.leave(rooms, queue)
        try:
            await ws.close()
        except RuntimeError:
            pass
