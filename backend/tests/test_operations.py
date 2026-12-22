"""Vận hành sàn: web quản trị và phần mở rộng của Kênh người bán. Dùng chung cách chạy và dữ liệu với test_market.py."""
from __future__ import annotations

import datetime as dt
import uuid

import pytest

from backend.tests.test_market import GIAO_TOI, _order, _scalar, _signup, client, engine, product  # noqa: F401

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import text  # noqa: E402

from backend.app import auth  # noqa: E402

ADMIN_GETS = [
    "/admin/todo", "/admin/orders", "/admin/returns", "/admin/products", "/admin/store-list", "/admin/customers", "/admin/categories",
    "/admin/vouchers", "/admin/reviews", "/admin/audit", "/admin/settings", "/admin/ai/overview", "/admin/ai/logs",
]
SELLER_GETS = ["/seller/returns", "/seller/vouchers", "/seller/reviews", "/seller/customers", "/seller/store",
               "/seller/report?tu=2026-01-01&den=2026-01-31"]
TODAY = dt.date.today()


def _voucher(**extra) -> dict:
    return {"ma_code": f"THU{uuid.uuid4().hex[:8].upper()}", "loai": "Số tiền", "gia_tri": 10_000, "don_toi_thieu": 10_000,
            "ngay_bat_dau": str(TODAY - dt.timedelta(days=1)), "ngay_ket_thuc": str(TODAY + dt.timedelta(days=5)), **extra}


def _delivered(client, buyer, product, pay="Thẻ") -> int:
    oid = _order(client, buyer, product, pay=pay).json()["don_hang"][0]["id"]
    seller = _signup("nguoi_ban", product["cua_hang_id"])
    for act in ("xac_nhan", "da_giao"):
        assert client.post(f"/seller/orders/{oid}", headers=seller, json={"hanh_dong": act}).status_code == 200
    return oid


@pytest.mark.parametrize("role,store", [("khach_hang", None), ("nguoi_ban", 1), ("quan_ly", None), ("admin", None)])
def test_who_can_read_what(client, role, store):
    who = _signup(role, store)
    for path in ADMIN_GETS:
        assert client.get(path, headers=who).status_code == (200 if role == "admin" else 403), (role, path)
    for path in SELLER_GETS:
        assert client.get(path, headers=who).status_code == (200 if role == "nguoi_ban" else 403), (role, path)


def test_manager_reads_the_aggregated_report_only(client):
    path = "/admin/report?tu=2026-01-01&den=2026-03-31"
    seen = {r: client.get(path, headers=_signup(r, s)).status_code for r, s in
            (("admin", None), ("quan_ly", None), ("nguoi_ban", 1), ("khach_hang", None))}
    assert seen == {"admin": 200, "quan_ly": 200, "nguoi_ban": 403, "khach_hang": 403}


def test_admin_writes_are_refused_to_everyone_else(client):
    writes = [
        ("post", "/admin/orders/1", {"hanh_dong": "huy", "ly_do": "thử"}), ("post", "/admin/products/1/lock", {"khoa": True, "ly_do": "thử"}),
        ("post", "/admin/stores/1/lock", {"khoa": True, "ly_do": "thử"}), ("put", "/admin/stores/1", {"ten_cua_hang": "abc", "tinh_thanh": "Huế", "loai": "Mall"}),
        ("post", "/admin/categories", {"ten_danh_muc": "abc"}), ("delete", "/admin/categories/1", None), ("post", "/admin/vouchers", _voucher()),
        ("post", "/admin/reviews/1", {"an": True, "ly_do": "thử"}), ("post", f"/admin/users/{uuid.uuid4()}/lock", {"khoa": True, "ly_do": "thử"}),
        ("put", "/admin/settings", {"mien_phi_giao_tu": 0, "phi_giao_cung_tinh": 0, "phi_giao_khac_tinh": 0, "cau_hoi_moi_ngay": 1}),
        ("post", f"/admin/returns/{uuid.uuid4()}", {"chap_nhan": True}),
    ]
    for who in (_signup(), _signup("nguoi_ban", 1), _signup("quan_ly")):
        for method, path, body in writes:
            assert client.request(method.upper(), path, headers=who, json=body).status_code == 403, path


def test_return_flow_restocks_refunds_and_is_private(client, product):
    buyer, seller, other = _signup(), _signup("nguoi_ban", 1), _signup("nguoi_ban", 2)
    oid = _delivered(client, buyer, product)
    ask = {"ly_do": "Giao sai sản phẩm", "mo_ta": "Nhận nhầm màu"}
    assert client.post(f"/shop/orders/{oid}/return", headers=_signup(), json=ask).status_code == 404
    assert client.post(f"/shop/orders/{oid}/return", headers=buyer, json=ask).status_code == 201
    assert client.post(f"/shop/orders/{oid}/return", headers=buyer, json=ask).status_code == 409
    rid = next(r["id"] for r in client.get("/seller/returns", headers=seller).json()["items"] if r["don_hang_id"] == oid)
    assert oid not in [r["don_hang_id"] for r in client.get("/seller/returns", headers=other).json()["items"]]
    assert client.post(f"/seller/returns/{rid}", headers=other, json={"chap_nhan": True}).status_code == 404
    assert client.post(f"/seller/returns/{rid}", headers=seller, json={"chap_nhan": False}).status_code == 400
    assert client.post(f"/seller/returns/{rid}", headers=seller, json={"chap_nhan": True}).status_code == 200
    assert client.post(f"/seller/returns/{rid}", headers=seller, json={"chap_nhan": True}).status_code == 409
    assert _scalar("SELECT trang_thai FROM demo.don_hang WHERE id = :i", i=oid) == "Trả hàng"
    assert _scalar("SELECT sum(so_tien) FROM demo.thanh_toan WHERE don_hang_id = :i", i=oid) == 0
    assert _scalar("SELECT ton_kho FROM demo.san_pham WHERE id = :i", i=product["id"]) == product["ton_kho"]
    assert client.get("/shop/returns", headers=buyer).json()[0]["trang_thai"] == "Chấp nhận"


def test_return_window_closes(client, product):
    buyer = _signup()
    oid = _delivered(client, buyer, product)
    with engine.begin() as conn:
        conn.execute(text("UPDATE demo.van_chuyen SET ngay_gui = ngay_gui - 20, ngay_giao_du_kien = ngay_giao_du_kien - 20,"
                          " ngay_giao_thuc_te = ngay_giao_thuc_te - 20 WHERE don_hang_id = :i"), {"i": oid})
    assert client.post(f"/shop/orders/{oid}/return", headers=buyer, json={"ly_do": "Thiếu hàng"}).status_code == 409


def test_order_detail_belongs_to_store(client, product):
    oid = _order(client, _signup(), product).json()["don_hang"][0]["id"]
    d = client.get(f"/seller/orders/{oid}", headers=_signup("nguoi_ban", 1)).json()
    assert d["so_dien_thoai"] == GIAO_TOI["so_dien_thoai"] and d["san_pham"][0]["so_luong"] == 2
    assert client.get(f"/seller/orders/{oid}", headers=_signup("nguoi_ban", 2)).status_code == 404
    assert client.get(f"/admin/orders/{oid}", headers=_signup("admin")).json()["ma_don"] == d["ma_don"]


def test_bulk_confirm_skips_other_stores_orders(client, product):
    a, b = (_order(client, _signup(), product, qty=1).json()["don_hang"][0]["id"] for _ in range(2))
    foreign = _scalar("SELECT id FROM demo.don_hang WHERE cua_hang_id = 2 LIMIT 1")
    r = client.post("/seller/orders-confirm", headers=_signup("nguoi_ban", 1), json={"ids": [a, b, foreign]}).json()
    assert r["xong"] == 2 and [x["id"] for x in r["loi"]] == [foreign]


def test_voucher_limit_switch_and_ownership(client, product):
    seller, other = _signup("nguoi_ban", 1), _signup("nguoi_ban", 2)
    body = _voucher(so_luot_toi_da=1)
    vid = client.post("/seller/vouchers", headers=seller, json=body).json()["id"]
    assert client.post("/seller/vouchers", headers=other, json={**body, "ma_code": body["ma_code"].lower()}).status_code == 409
    assert client.put(f"/seller/vouchers/{vid}", headers=other, json=body).status_code == 404
    assert client.post(f"/seller/vouchers/{vid}/switch", headers=other, json={"bat": False}).status_code == 404
    use = {"ma_giam_gia": {"1": body["ma_code"].lower()}}
    r = _order(client, _signup(), product, **use)
    assert r.status_code == 201, r.text
    assert "hết lượt" in _order(client, _signup(), product, **use).json()["detail"]
    assert client.put(f"/seller/vouchers/{vid}", headers=seller, json={**body, "gia_tri": 5_000}).status_code == 409   # đã có đơn dùng
    assert client.put(f"/seller/vouchers/{vid}", headers=seller, json={**body, "so_luot_toi_da": 5}).status_code == 200
    assert client.post(f"/seller/vouchers/{vid}/switch", headers=seller, json={"bat": False}).status_code == 200
    assert "không tồn tại" in _order(client, _signup(), product, **use).json()["detail"]
    for bad in ({"loai": "Phần trăm", "gia_tri": 95}, {"ngay_ket_thuc": "2020-01-01"}, {"ma_code": "có dấu"}, {"don_toi_thieu": 0}):
        assert client.post("/seller/vouchers", headers=seller, json=_voucher(**bad)).status_code == 422, bad


def test_platform_voucher_cannot_be_spent_twice_in_one_cart(client, product):
    code = _voucher(so_luot_toi_da=1)
    assert client.post("/admin/vouchers", headers=_signup("admin"), json=code).status_code == 201
    other = _scalar("SELECT id FROM demo.san_pham WHERE cua_hang_id = 2 AND trang_thai = 'Đang bán' AND ton_kho > 0 LIMIT 1")
    q = client.post("/shop/quote", headers=_signup(), json={
        "items": [{"san_pham_id": product["id"], "so_luong": 1}, {"san_pham_id": other, "so_luong": 1}],
        "ma_giam_gia": {"1": code["ma_code"], "2": code["ma_code"]}}).json()
    assert sorted(bool(s["loi_ma"]) for s in q["cua_hang"]) == [False, True]


def test_locked_product_disappears_and_seller_cannot_reopen(client, product):
    admin, seller = _signup("admin"), _signup("nguoi_ban", 1)
    pid = product["id"]
    assert client.post(f"/admin/products/{pid}/lock", headers=admin, json={"khoa": True}).status_code == 422       # thiếu lý do
    assert client.post(f"/admin/products/{pid}/lock", headers=admin, json={"khoa": True, "ly_do": "Hàng giả"}).status_code == 200
    try:
        assert client.get(f"/shop/products/{pid}").status_code == 404
        assert client.get(f"/shop/products?ids={pid}").json()["total"] == 0
        assert _order(client, _signup(), product).status_code == 409
        assert client.post("/seller/products-status", headers=seller, json={"ids": [pid], "trang_thai": "Đang bán"}).json()["xong"] == 0
        edit = {"ten_san_pham": "Sản phẩm thử", "danh_muc_id": 101, "gia_niem_yet": 5000, "ton_kho": 1, "hinh_anh": ["https://a.vn/a.jpg"]}
        assert client.put(f"/seller/products/{pid}", headers=seller, json=edit).status_code == 409
    finally:
        assert client.post(f"/admin/products/{pid}/lock", headers=admin, json={"khoa": False}).status_code == 200
        assert client.post("/seller/products-status", headers=seller, json={"ids": [pid], "trang_thai": "Đang bán"}).json()["xong"] == 1
    assert client.get(f"/shop/products/{pid}").status_code == 200


def test_locked_store_hides_everything_and_seller_cannot_unlock(client, product):
    admin, seller = _signup("admin"), _signup("nguoi_ban", 1)
    assert client.post("/admin/stores/1/lock", headers=admin, json={"khoa": True, "ly_do": "Bán hàng cấm"}).status_code == 200
    try:
        assert client.get("/shop/products?store=1").json()["total"] == 0 and client.get("/shop/stores/1").status_code == 404
        assert _order(client, _signup(), product).status_code == 409
        s = client.get("/seller/store", headers=seller).json()
        assert s["ly_do_khoa"] == "Bán hàng cấm"
        s = client.put("/seller/store", headers=seller, json={k: s[k] for k in ("ten_cua_hang", "tinh_thanh")}).json()
        assert s["trang_thai"] == "Bị khóa"
    finally:
        assert client.post("/admin/stores/1/lock", headers=admin, json={"khoa": False}).status_code == 200
    assert client.get("/shop/products?store=1").json()["total"] > 0


def test_store_can_pause_itself(client, product):
    seller = _signup("nguoi_ban", 1)
    s = client.get("/seller/store", headers=seller).json()
    keep = {k: s[k] for k in ("ten_cua_hang", "tinh_thanh", "gioi_thieu", "anh_dai_dien")}
    assert client.put("/seller/store", headers=seller, json={**keep, "tam_nghi": True}).json()["trang_thai"] == "Tạm nghỉ"
    assert "tạm ngừng" in _order(client, _signup(), product).json()["detail"]
    assert client.put("/seller/store", headers=seller, json=keep).json()["trang_thai"] == "Hoạt động"
    taken = _scalar("SELECT ten_cua_hang FROM demo.cua_hang WHERE id = 2")
    assert client.put("/seller/store", headers=seller, json={**keep, "ten_cua_hang": taken}).status_code == 409
    assert client.put("/seller/store", headers=seller, json={**keep, "anh_dai_dien": "javascript:alert(1)"}).status_code == 422


def test_review_reply_and_hide(client, product):
    buyer, admin = _signup(), _signup("admin")
    oid = _delivered(client, buyer, product)
    assert client.post("/shop/reviews", headers=buyer, json={"don_hang_id": oid, "san_pham_id": product["id"], "so_sao": 1,
                                                             "noi_dung": "Nội dung xấu"}).status_code == 201
    rid = _scalar("SELECT id FROM demo.danh_gia WHERE don_hang_id = :i", i=oid)
    assert client.post(f"/seller/reviews/{rid}/reply", headers=_signup("nguoi_ban", 2), json={"noi_dung": "abc"}).status_code == 404
    assert client.post(f"/seller/reviews/{rid}/reply", headers=_signup("nguoi_ban", 1), json={"noi_dung": "Xin lỗi bạn"}).status_code == 200
    shown = client.get(f"/shop/products/{product['id']}").json()
    assert next(r for r in shown["danh_gia"] if r["id"] == rid)["phan_hoi"] == "Xin lỗi bạn"
    assert client.post(f"/admin/reviews/{rid}", headers=admin, json={"an": True}).status_code == 400
    assert client.post(f"/admin/reviews/{rid}", headers=admin, json={"an": True, "ly_do": "Từ ngữ xúc phạm"}).status_code == 200
    assert client.get("/admin/reviews?an=true", headers=admin).json()["items"][0]["an"] is True
    with engine.begin() as conn:     # role của AI và trang cửa hàng không còn thấy đánh giá này
        conn.execute(text("SET LOCAL ROLE readonly_ai"))
        assert conn.execute(text("SELECT count(*) FROM demo.danh_gia WHERE id = :i"), {"i": rid}).scalar_one() == 0


def test_settings_change_shipping_fee(client, product):
    admin, buyer = _signup("admin"), _signup()
    before = client.get("/admin/settings", headers=admin).json()["gia_tri"]
    body = {"items": [{"san_pham_id": product["id"], "so_luong": 1}], "tinh_thanh": "Cà Mau"}
    try:
        new = {**before, "mien_phi_giao_tu": 100_000_000, "phi_giao_khac_tinh": 41_000, "phi_giao_cung_tinh": 41_000}
        assert client.put("/admin/settings", headers=admin, json=new).status_code == 200
        assert client.post("/shop/quote", headers=buyer, json=body).json()["cua_hang"][0]["phi_van_chuyen"] == 41_000
        assert client.get("/shop/config").json()["phi_giao_khac_tinh"] == 41_000
    finally:
        client.put("/admin/settings", headers=admin, json=before)
    assert "41000" in client.get("/admin/audit?q=giao", headers=admin).json()["items"][0]["ghi_chu"]


def test_categories(client):
    admin = _signup("admin")
    name = f"Nhóm {uuid.uuid4().hex[:6]}"
    cid = client.post("/admin/categories", headers=admin, json={"ten_danh_muc": name}).json()["id"]
    sub = client.post("/admin/categories", headers=admin, json={"ten_danh_muc": name + " con", "danh_muc_cha_id": cid}).json()["id"]
    assert client.post("/admin/categories", headers=admin, json={"ten_danh_muc": name}).status_code == 409
    assert client.post("/admin/categories", headers=admin, json={"ten_danh_muc": "cháu", "danh_muc_cha_id": sub}).status_code == 400
    assert client.delete(f"/admin/categories/{cid}", headers=admin).status_code == 409
    assert client.put(f"/admin/categories/{sub}", headers=admin, json={"ten_danh_muc": name + " mới"}).status_code == 200
    assert [client.delete(f"/admin/categories/{i}", headers=admin).status_code for i in (sub, cid)] == [200, 200]


def test_admin_steps_in_on_an_order_and_it_is_logged(client, product):
    admin = _signup("admin")
    oid = _order(client, _signup(), product, pay="Thẻ").json()["don_hang"][0]["id"]
    assert client.post(f"/admin/orders/{oid}", headers=admin, json={"hanh_dong": "da_giao", "ly_do": "thử"}).status_code == 409
    logged = _scalar("SELECT count(*) FROM app.nhat_ky_quan_tri")
    assert client.post(f"/admin/orders/{oid}", headers=admin, json={"hanh_dong": "huy", "ly_do": "Shop không phản hồi"}).status_code == 200
    assert _scalar("SELECT ly_do_huy FROM demo.don_hang WHERE id = :i", i=oid) == "Sàn hủy"
    assert _scalar("SELECT count(*) FROM app.nhat_ky_quan_tri") == logged + 1        # lần bị từ chối không ghi


def test_locked_account_is_refused_by_real_auth(client, monkeypatch):
    who, admin = _signup(), _signup("admin")
    uid = who["X-Test-User"]
    monkeypatch.setattr(auth, "app_engine", engine)
    monkeypatch.setattr(auth, "_decode", lambda token: {"sub": token})

    class Creds:
        credentials = uid

    assert auth.get_current_user(Creds()).role == "khach_hang"
    assert client.post(f"/admin/users/{admin['X-Test-User']}/lock", headers=admin, json={"khoa": True, "ly_do": "thử"}).status_code == 409
    assert client.post(f"/admin/users/{uid}/lock", headers=admin, json={"khoa": True, "ly_do": "Gian lận"}).status_code == 200
    with pytest.raises(HTTPException) as e:
        auth.get_current_user(Creds())
    assert e.value.status_code == 403 and "Gian lận" in e.value.detail
    assert client.post(f"/admin/users/{uid}/lock", headers=admin, json={"khoa": False}).status_code == 200
    assert auth.get_current_user(Creds()).role == "khach_hang"


def test_remembered_profile_never_outlives_a_lock_or_role_change(client, monkeypatch):
    """Lượt GET được nhớ hồ sơ 15 giây, nhưng khóa hay đổi vai trò phải có hiệu lực ngay, và ghi thì luôn đọc mới."""
    from starlette.requests import Request

    admin, uid = _signup("admin"), _signup("quan_ly")["X-Test-User"]
    monkeypatch.setattr(auth, "app_engine", engine)
    monkeypatch.setattr(auth, "_decode", lambda token: {"sub": token})

    class Creds:
        credentials = uid

    def role(method="GET"):
        return auth.get_current_user(Creds(), Request({"type": "http", "method": method, "headers": []})).role

    assert role() == "quan_ly"
    with engine.begin() as conn:                                   # sửa thẳng trong CSDL, không qua API
        conn.execute(text("UPDATE app.profiles SET bi_khoa = true WHERE user_id = :u"), {"u": uid})
    assert role() == "quan_ly"                                     # đang nhớ
    with pytest.raises(HTTPException):
        role("POST")
    assert client.post(f"/admin/users/{uid}/lock", headers=admin, json={"khoa": False}).status_code == 200
    assert role() == "quan_ly"
    assert client.put(f"/admin/users/{uid}/role", headers=admin, json={"role": "khach_hang"}).status_code == 200
    assert role() == "khach_hang"
    assert client.post(f"/admin/users/{uid}/lock", headers=admin, json={"khoa": True, "ly_do": "thử"}).status_code == 200
    with pytest.raises(HTTPException):
        role()


def test_report_matches_orders_and_stays_in_store(client):
    span = "tu=2026-03-01&den=2026-03-31"
    mine = client.get(f"/seller/report?{span}", headers=_signup("nguoi_ban", 1)).json()
    expect = _scalar("SELECT sum(tien_hang - giam_gia) FROM demo.don_hang WHERE cua_hang_id = 1 AND trang_thai = 'Đã giao'"
                     " AND ngay_dat >= '2026-03-01' AND ngay_dat < '2026-04-01'")
    assert mine["tong"]["doanh_thu"] == float(expect) == sum(x["doanh_thu"] for x in mine["theo_moc"])
    assert len(mine["theo_moc"]) == 31 and "cua_hang" not in mine
    feb = client.get("/seller/report?tu=2026-01-29&den=2026-02-28", headers=_signup("nguoi_ban", 1)).json()
    assert mine["ky_truoc"] == feb["tong"]          # kỳ trước dài bằng kỳ này, sát liền trước
    everyone = client.get(f"/admin/report?{span}", headers=_signup("admin")).json()
    assert next(c for c in everyone["cua_hang"] if c["id"] == 1)["doanh_thu"] == mine["tong"]["doanh_thu"]
    assert client.get("/admin/report?tu=2026-03-01&den=2026-02-01", headers=_signup("admin")).status_code == 400
