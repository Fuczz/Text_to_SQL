"""Tin nhắn với cửa hàng và chăm sóc khách hàng (backend/app/api/chat.py, services/support_ai.py).

Chạy trên CSDL thử ở máy (đã chạy migration 010). AI được thay bằng hàm giả: test không gọi nhà cung cấp AI nào.
Không đặt TEST_DATABASE_URL thì bỏ qua.
"""
from __future__ import annotations

import json

import pytest

from backend.tests.test_market import _order, _scalar, _signup, client, engine, product  # noqa: F401 — fixture dùng chung
from backend.app.api import chat
from backend.app.services import support_ai


class FakeAI:
    def __init__(self):
        self.calls: list[tuple[str, str]] = []
        self.reply = {"tra_loi": "Đơn của bạn đang chờ cửa hàng xác nhận.", "can_nguoi": False, "ly_do": ""}
        self.fail = False

    def __call__(self, system, user, **_):
        self.calls.append((system, user))
        if self.fail:
            raise RuntimeError("AI hỏng")
        return type("R", (), {"text": json.dumps(self.reply, ensure_ascii=False)})()


@pytest.fixture()
def ai(client, monkeypatch):
    fake = FakeAI()
    monkeypatch.setattr(support_ai.llm_gateway, "chat", fake)
    monkeypatch.setattr(chat, "app_engine", engine)
    monkeypatch.setattr(support_ai, "app_engine", engine)
    return fake


def _cskh(client, who):
    t = client.post("/chat/threads", headers=who, json={"loai": "cskh"})
    assert t.status_code == 200, t.text
    return t.json()


def _say(client, who, tid, text, **extra):
    r = client.post(f"/chat/threads/{tid}/messages", headers=who, json={"noi_dung": text, **extra})
    assert r.status_code == 201, r.text
    return r.json()


def _messages(client, who, tid):
    return client.get(f"/chat/threads/{tid}", headers=who).json()


def test_buyer_and_shop_talk_and_nobody_else_reads_it(client, product, ai):
    me, other = _signup(), _signup()
    seller, seller2, boss = _signup("nguoi_ban", 1), _signup("nguoi_ban", 2), _signup("admin")
    t = client.post("/chat/threads", headers=me, json={"loai": "shop", "cua_hang_id": 1}).json()
    again = client.post("/chat/threads", headers=me, json={"loai": "shop", "cua_hang_id": 1}).json()
    assert t["id"] == again["id"] and t["loai"] == "shop" and t["trang_thai"] == "mo"
    _say(client, me, t["id"], "Món này còn màu đỏ không shop?", san_pham_id=product["id"])

    listed = client.get("/seller/chat/threads", headers=seller).json()
    mine = next(x for x in listed if x["id"] == t["id"])
    assert mine["chua_doc"] == 1 and mine["ten_khach"] == "Khách Thử"
    assert mine["tin_cuoi"]["nguoi_gui"] == "khach" and mine["tin_cuoi"]["noi_dung"].startswith("Món này")
    assert client.get("/seller/chat/unread", headers=seller).json()["so"] >= 1
    seen = client.get(f"/seller/chat/threads/{t['id']}", headers=seller).json()
    assert seen["tin_nhan"][0]["san_pham"]["id"] == product["id"]
    assert client.post(f"/seller/chat/threads/{t['id']}/messages", headers=seller, json={"noi_dung": "Còn bạn nhé"}).status_code == 201
    assert client.get("/chat/unread", headers=me).json()["so"] == 1
    got = _messages(client, me, t["id"])
    assert [m["nguoi_gui"] for m in got["tin_nhan"]] == ["khach", "shop"]
    assert client.get("/chat/unread", headers=me).json()["so"] == 0      # mở ra là đã đọc
    assert ai.calls == []                                                 # cuộc với shop không gọi AI

    # Người ngoài: khách khác, cửa hàng khác, admin (admin chỉ thấy CSKH) đều không đọc được.
    assert client.get(f"/chat/threads/{t['id']}", headers=other).status_code == 404
    assert client.post(f"/chat/threads/{t['id']}/messages", headers=other, json={"noi_dung": "xin chào"}).status_code == 404
    assert client.get(f"/seller/chat/threads/{t['id']}", headers=seller2).status_code == 404
    assert t["id"] not in [x["id"] for x in client.get("/seller/chat/threads", headers=seller2).json()]
    assert client.get(f"/admin/support/threads/{t['id']}", headers=boss).status_code == 404
    # Người bán không tự nhắn cho cửa hàng của mình.
    assert client.post("/chat/threads", headers=seller, json={"loai": "shop", "cua_hang_id": 1}).status_code == 409


def test_attachments_must_belong_to_the_sender(client, product, ai):
    me, other = _signup(), _signup()
    oid = _order(client, other, product).json()["don_hang"][0]["id"]
    t = _cskh(client, me)
    r = client.post(f"/chat/threads/{t['id']}/messages", headers=me, json={"noi_dung": "Đơn này sao rồi?", "don_hang_id": oid})
    assert r.status_code == 404
    mine = _order(client, me, product).json()["don_hang"][0]["id"]
    _say(client, me, t["id"], "Đơn này sao rồi?", don_hang_id=mine)
    assert _messages(client, me, t["id"])["tin_nhan"][-2]["don_hang"]["id"] == mine


def test_ai_answers_first_with_only_my_orders(client, product, ai):
    me, other = _signup(), _signup()
    my_order = _order(client, me, product).json()["don_hang"][0]
    other_order = _order(client, other, product).json()["don_hang"][0]
    t = _cskh(client, me)
    first = _messages(client, me, t["id"])["tin_nhan"]
    assert len(first) == 1 and first[0]["nguoi_gui"] == "ai"            # lời chào
    assert _say(client, me, t["id"], "Đơn của mình giao chưa?")["ai_dang_viet"] is True
    got = _messages(client, me, t["id"])
    assert got["trang_thai"] == "ai" and got["ai_dang_viet"] is False
    assert got["tin_nhan"][-1]["nguoi_gui"] == "ai" and "chờ cửa hàng" in got["tin_nhan"][-1]["noi_dung"]
    system, user = ai.calls[-1]
    assert my_order["ma_don"] in user and other_order["ma_don"] not in user
    assert "@test.example" not in user and "0912345678" not in user      # không gửi email, SĐT cho nhà cung cấp AI
    assert "Đơn của mình giao chưa?" in user and "trả hàng" in system.lower()


def test_asking_for_a_person_skips_ai_and_reaches_admin(client, ai):
    me, boss, manager = _signup(), _signup("admin"), _signup("quan_ly")
    t = _cskh(client, me)
    _say(client, me, t["id"], "Cho mình gặp nhân viên với")
    assert ai.calls == []
    got = _messages(client, me, t["id"])
    assert got["trang_thai"] == "cho_nguoi" and "nhân viên" in got["tin_nhan"][-1]["noi_dung"]

    waiting = client.get("/admin/support/threads", headers=boss).json()
    row = next(x for x in waiting["items"] if x["id"] == t["id"])
    assert "gap nhan vien" in row["ly_do_chuyen"] and waiting["dem"]["cho_nguoi"] >= 1
    assert client.get("/admin/todo", headers=boss).json()["cskh_cho"] >= 1
    assert client.get("/admin/support/threads", headers=manager).status_code == 403
    assert client.get("/admin/support/threads", headers=me).status_code == 403
    detail = client.get(f"/admin/support/threads/{t['id']}", headers=boss).json()
    assert detail["khach"]["ten"] == "Khách Thử"

    assert client.post(f"/admin/support/threads/{t['id']}/messages", headers=boss, json={"noi_dung": "Mình là Lan, bạn cần gì?"}).status_code == 201
    assert _messages(client, me, t["id"])["trang_thai"] == "nguoi"
    _say(client, me, t["id"], "Đơn mình bị giao trễ")
    assert ai.calls == []                                                 # người đang giữ thì AI im lặng

    assert client.post(f"/admin/support/threads/{t['id']}/state", headers=boss, json={"trang_thai": "ai"}).status_code == 200
    _say(client, me, t["id"], "Phí giao bao nhiêu?")
    assert len(ai.calls) == 1 and _messages(client, me, t["id"])["tin_nhan"][-1]["nguoi_gui"] == "ai"

    assert client.post(f"/admin/support/threads/{t['id']}/state", headers=boss, json={"trang_thai": "dong"}).status_code == 200
    _say(client, me, t["id"], "Cảm ơn nhé")                                # nhắn lại là mở lại, AI tiếp
    assert _messages(client, me, t["id"])["trang_thai"] == "ai" and len(ai.calls) == 2


def test_ai_hands_off_when_it_cannot_help_or_breaks(client, ai):
    me, you = _signup(), _signup()
    ai.reply = {"tra_loi": "Việc này cần nhân viên kiểm tra.", "can_nguoi": True, "ly_do": "Tranh chấp với cửa hàng"}
    t = _cskh(client, me)
    _say(client, me, t["id"], "Shop giao thiếu một món mà không chịu nhận")
    got = _messages(client, me, t["id"])
    assert got["trang_thai"] == "cho_nguoi"
    assert _scalar("SELECT ly_do_chuyen FROM app.hoi_thoai WHERE id = :t", t=t["id"]) == "Tranh chấp với cửa hàng"

    ai.fail = True
    t2 = _cskh(client, you)
    _say(client, you, t2["id"], "Mã giảm giá dùng sao?")
    assert _messages(client, you, t2["id"])["trang_thai"] == "cho_nguoi"


def test_button_hand_off_and_limits(client, ai):
    me = _signup()
    t = _cskh(client, me)
    assert client.post(f"/chat/threads/{t['id']}/human", headers=me).json()["trang_thai"] == "cho_nguoi"
    assert client.post(f"/chat/threads/{t['id']}/human", headers=me).json()["trang_thai"] == "cho_nguoi"   # bấm lại không sao
    assert client.post(f"/chat/threads/{t['id']}/messages", headers=me, json={"noi_dung": "   "}).status_code == 422
    assert client.post(f"/chat/threads/{t['id']}/messages", headers=me, json={"noi_dung": "x" * 1001}).status_code == 422
    codes = [client.post(f"/chat/threads/{t['id']}/messages", headers=me, json={"noi_dung": f"tin {i}"}).status_code for i in range(14)]
    assert codes.count(201) == chat.PER_MINUTE and codes[-1] == 429
    assert client.get("/chat/threads").status_code in (401, 422)


def test_parse_and_keywords():
    assert support_ai.parse('{"tra_loi": "Chào bạn", "can_nguoi": false}') == ("Chào bạn", False, "")
    assert support_ai.parse('Đây là JSON: {"tra_loi": "A", "can_nguoi": true, "ly_do": "B"} hết') == ("A", True, "B")
    assert support_ai.parse("Câu trả lời thường") == ("Câu trả lời thường", False, "")
    assert support_ai.wants_human("Shop này LỪA ĐẢO") and support_ai.wants_human("gap nhan vien")
    for fine in ["Mình có ý kiến về món này", "sự kiện giảm giá khi nào", "Có hàng giá rẻ không", "Đơn giao chưa?"]:
        assert support_ai.wants_human(fine) is None


def test_order_line_tells_ai_the_return_deadline():
    import datetime as dt
    base = {"ma_don": "DH1", "ngay_dat": "2026-11-20", "ten_cua_hang": "Shop A", "tong_thanh_toan": 100000,
            "phuong_thuc_thanh_toan": "COD", "trang_thai": "Đã giao", "ngay_giao_thuc_te": "2026-11-27", "mon": "Áo x1"}
    assert "còn trả hàng được tới hết ngày 04/12/2026" in support_ai._order_line(base, dt.date(2026, 12, 4))
    assert "ĐÃ QUÁ hạn trả hàng" in support_ai._order_line(base, dt.date(2026, 12, 5))
    assert "trả hàng" not in support_ai._order_line({**base, "trang_thai": "Đang giao", "ngay_giao_thuc_te": None}, dt.date(2026, 12, 1))


# ---------------------------------------------------------------- WebSocket báo tin

import asyncio  # noqa: E402

from starlette.websockets import WebSocketDisconnect  # noqa: E402

from backend.app.services import live  # noqa: E402
from backend.tests.test_market import _fake_login  # noqa: E402


@pytest.fixture()
def ws_login(monkeypatch):
    """Token giả = mã người dùng; token lạ thì từ chối như token Supabase hỏng."""
    def fake(token, reading=False):
        if not token.count("-") == 4:
            raise chat.HTTPException(401, "Token không hợp lệ")
        return _fake_login(token)
    monkeypatch.setattr(chat, "user_from_token", fake)


def _connect(client, who):
    ws = client.websocket_connect("/ws", headers={"origin": "http://localhost:3000"})
    s = ws.__enter__()
    s.send_json({"type": "auth", "token": who["X-Test-User"]})
    assert s.receive_json() == {"type": "ready"}
    return ws, s


def test_socket_refuses_bad_token_and_foreign_site(client, ws_login):
    with client.websocket_connect("/ws", headers={"origin": "http://localhost:3000"}) as s:
        s.send_json({"type": "auth", "token": "sai"})
        with pytest.raises(WebSocketDisconnect) as e:
            s.receive_json()
        assert e.value.code == 4401
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws", headers={"origin": "https://trang-la.example"}) as s:
            s.receive_json()


def test_socket_tells_each_side_at_once(client, product, ai, ws_login):
    me, seller = _signup(), _signup("nguoi_ban", 1)
    t = client.post("/chat/threads", headers=me, json={"loai": "shop", "cua_hang_id": 1}).json()
    ws_me, me_s = _connect(client, me)
    ws_shop, shop_s = _connect(client, seller)
    try:
        _say(client, me, t["id"], "Shop ơi")
        assert shop_s.receive_json() == {"type": "thread", "id": t["id"]}   # shop biết có tin
        assert me_s.receive_json() == {"type": "thread", "id": t["id"]}     # tab khác của khách cũng biết
        client.get(f"/seller/chat/threads/{t['id']}", headers=seller)       # shop mở ra đọc
        assert me_s.receive_json() == {"type": "thread", "id": t["id"]}     # khách thấy "Đã xem"
        shop_s.receive_json()

        shop_s.send_json({"type": "typing", "id": t["id"]})
        assert me_s.receive_json() == {"type": "typing", "id": t["id"], "tu": "shop"}
        assert shop_s.receive_json()["tu"] == "shop"                          # cùng phòng, trình duyệt tự bỏ qua
    finally:
        ws_me.__exit__(None, None, None)
        ws_shop.__exit__(None, None, None)
    assert live.hub.listeners(f"user:{me['X-Test-User']}") == 0             # đóng là rời phòng


def test_socket_typing_needs_access_and_ai_reply_is_pushed(client, ai, ws_login):
    me, stranger, boss = _signup(), _signup(), _signup("admin")
    t = _cskh(client, me)
    ws_me, me_s = _connect(client, me)
    ws_x, x_s = _connect(client, stranger)
    ws_boss, boss_s = _connect(client, boss)
    try:
        x_s.send_json({"type": "typing", "id": t["id"]})      # người ngoài giả vờ đang gõ: không ai nhận
        _say(client, me, t["id"], "Đơn của mình tới đâu rồi?")
        seen = [me_s.receive_json() for _ in range(4)]       # tin mới, AI bắt đầu viết, AI trả lời, AI thôi viết
        assert all(e == {"type": "thread", "id": t["id"]} for e in seen)
        assert boss_s.receive_json() == {"type": "thread", "id": t["id"]}   # admin nghe các cuộc CSKH
        assert _messages(client, me, t["id"])["tin_nhan"][-1]["nguoi_gui"] == "ai"
    finally:
        for w in (ws_me, ws_x, ws_boss):
            w.__exit__(None, None, None)


def test_hub_only_reaches_its_rooms():
    async def run():
        hub, a, b = live.Hub(), asyncio.Queue(), asyncio.Queue()
        hub.join(["user:1"], a)
        hub.join(["store:9"], b)
        hub.publish(live.rooms_of_thread(1, None), {"type": "thread", "id": 5})
        await asyncio.sleep(0)
        assert a.get_nowait() == {"type": "thread", "id": 5} and b.empty()
        hub.publish(live.rooms_of_thread(2, 9), {"type": "thread", "id": 6})
        await asyncio.sleep(0)
        assert b.get_nowait()["id"] == 6 and a.empty()
        hub.leave(["user:1"], a)
        assert hub.listeners("user:1") == 0
    asyncio.run(run())
