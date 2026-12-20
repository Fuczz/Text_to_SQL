"""Phân quyền và mua bán trên Chợ Mây, chạy trên CSDL THẬT nhưng phải là CSDL thử ở máy mình.

    $env:TEST_DATABASE_URL = "postgresql://postgres:...@127.0.0.1:55432/postgres"
    python -m pytest backend/tests/test_market.py

Không đặt TEST_DATABASE_URL thì cả file được bỏ qua. Test ghi dữ liệu nên từ chối chạy với máy chủ ở xa.
"""
from __future__ import annotations

import os
import uuid
from urllib.parse import urlsplit

import pytest

URL = os.environ.get("TEST_DATABASE_URL", "")
if not URL:
    pytest.skip("chưa đặt TEST_DATABASE_URL", allow_module_level=True)
assert urlsplit(URL).hostname in ("127.0.0.1", "localhost"), "Chỉ chạy test ghi dữ liệu trên CSDL ở máy mình"

from fastapi import Header  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

from ai.types import UserContext  # noqa: E402
from backend.app.api import admin, manage, market, seller, shop  # noqa: E402
from backend.app.auth import get_current_user  # noqa: E402
from backend.app.main import app  # noqa: E402

engine = create_engine(URL.replace("postgresql://", "postgresql+psycopg://", 1))
GIAO_TOI = {"nguoi_nhan": "Nguyễn Thử", "so_dien_thoai": "0912345678", "tinh_thanh": "Hà Nội", "dia_chi": "12 Đường Thử"}


def _fake_login(x_test_user: str = Header()) -> UserContext:
    with engine.connect() as conn:
        p = conn.execute(text("SELECT role, cua_hang_id, ma_kh FROM app.profiles WHERE user_id = :u"),
                         {"u": x_test_user}).mappings().one()
    return UserContext(user_id=x_test_user, role=p["role"], allowed_tables=[], cua_hang_id=p["cua_hang_id"], ma_kh=p["ma_kh"])


@pytest.fixture(scope="module")
def client():
    original = market.app_engine
    for m in (market, manage, seller, admin):
        m.app_engine = engine
    shop_engine, shop.demo_engine = shop.demo_engine, engine
    app.dependency_overrides[get_current_user] = _fake_login
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
    for m in (market, manage, seller, admin):
        m.app_engine = original
    shop.demo_engine = shop_engine


def _signup(role: str = "khach_hang", store: int | None = None) -> dict[str, str]:
    """Giống Supabase Auth: thêm vào auth.users, trigger tự tạo hồ sơ khach_hang."""
    uid = str(uuid.uuid4())
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES (:u, :e, '{\"full_name\": \"Khách Thử\"}')"),
                     {"u": uid, "e": f"{uid[:8]}@test.example"})
        if role != "khach_hang":
            conn.execute(text("UPDATE app.profiles SET role = :r, cua_hang_id = :c WHERE user_id = :u"),
                         {"r": role, "c": store, "u": uid})
    return {"X-Test-User": uid}


def _scalar(sql: str, **p):
    with engine.connect() as conn:
        return conn.execute(text(sql), p).scalar_one()


@pytest.fixture()
def product(client):
    """Một sản phẩm đang bán, còn hàng, của cửa hàng 1."""
    with engine.connect() as conn:
        return dict(conn.execute(text(
            "SELECT id, gia_niem_yet::bigint AS gia, ton_kho, cua_hang_id FROM demo.san_pham"
            " WHERE cua_hang_id = 1 AND trang_thai = 'Đang bán' AND ton_kho > 5 ORDER BY id LIMIT 1")).mappings().one())


def _order(client, who, product, qty=2, pay="COD", **extra):
    return client.post("/shop/orders", headers=who, json={
        "items": [{"san_pham_id": product["id"], "so_luong": qty}], "phuong_thuc": pay, "giao_toi": GIAO_TOI, **extra})


def test_signup_creates_customer_without_real_email_in_demo(client):
    who = _signup()
    acc = client.get("/shop/account", headers=who).json()
    assert acc["role"] == "khach_hang" and acc["ma_kh"].startswith("KH")
    assert client.get("/shop/account", headers=who).json()["ma_kh"] == acc["ma_kh"]   # không tạo lần hai
    assert _scalar("SELECT email IS NULL AND so_dien_thoai IS NULL FROM demo.khach_hang WHERE ma_kh = :m", m=acc["ma_kh"])


def test_full_order_life(client, product):
    buyer, seller = _signup(), _signup("nguoi_ban", 1)
    client.get("/shop/account", headers=buyer)
    r = _order(client, buyer, product)
    assert r.status_code == 201, r.text
    oid = r.json()["don_hang"][0]["id"]
    assert _scalar("SELECT ton_kho FROM demo.san_pham WHERE id = :i", i=product["id"]) == product["ton_kho"] - 2
    review = {"don_hang_id": oid, "san_pham_id": product["id"], "so_sao": 5, "noi_dung": "Tốt"}
    assert client.post("/shop/reviews", headers=buyer, json=review).status_code == 409        # chưa giao
    assert client.post(f"/shop/orders/{oid}/received", headers=buyer).status_code == 409      # chưa gửi
    assert client.post(f"/seller/orders/{oid}", headers=seller, json={"hanh_dong": "xac_nhan"}).status_code == 200
    assert client.post(f"/shop/orders/{oid}/cancel", headers=buyer, json={"ly_do": "Khách đổi ý"}).status_code == 409
    assert client.post(f"/shop/orders/{oid}/received", headers=buyer).status_code == 200
    assert client.post("/shop/reviews", headers=buyer, json=review).status_code == 201
    assert client.post("/shop/reviews", headers=buyer, json=review).status_code == 409        # không đánh giá hai lần
    assert _scalar("SELECT sum(t.so_tien) = max(d.tong_thanh_toan) FROM demo.thanh_toan t"
                   " JOIN demo.don_hang d ON d.id = t.don_hang_id WHERE d.id = :i", i=oid)
    mine = client.get("/shop/my-orders", headers=buyer).json()
    assert oid in [o["id"] for o in mine]


def test_cancel_restores_stock_and_refunds(client, product):
    buyer = _signup()
    oid = _order(client, buyer, product, pay="Thẻ").json()["don_hang"][0]["id"]
    assert client.post(f"/shop/orders/{oid}/cancel", headers=buyer, json={"ly_do": "Khách đổi ý"}).status_code == 200
    assert _scalar("SELECT ton_kho FROM demo.san_pham WHERE id = :i", i=product["id"]) == product["ton_kho"]
    assert _scalar("SELECT sum(so_tien) FROM demo.thanh_toan WHERE don_hang_id = :i", i=oid) == 0


def test_price_comes_from_server_and_stock_is_checked(client, product):
    buyer = _signup()
    body = {"items": [{"san_pham_id": product["id"], "so_luong": 1, "don_gia": 1}], "ma_giam_gia": {"1": "KHONGCO"}}
    q = client.post("/shop/quote", headers=buyer, json=body).json()
    assert q["cua_hang"][0]["tien_hang"] == product["gia"] and "không tồn tại" in q["cua_hang"][0]["loi_ma"]
    assert _order(client, buyer, product, ma_giam_gia={"1": "KHONGCO"}).status_code == 409
    with engine.begin() as conn:
        conn.execute(text("UPDATE demo.san_pham SET ton_kho = 1 WHERE id = :i"), {"i": product["id"]})
    try:
        r = _order(client, buyer, product, qty=2)
        assert r.status_code == 409 and "chỉ còn 1" in r.json()["detail"]
    finally:
        with engine.begin() as conn:
            conn.execute(text("UPDATE demo.san_pham SET ton_kho = :t WHERE id = :i"), {"t": product["ton_kho"], "i": product["id"]})


def test_nobody_touches_others_orders_or_products(client, product):
    owner, stranger = _signup(), _signup()
    other_seller = _signup("nguoi_ban", 2)
    oid = _order(client, owner, product).json()["don_hang"][0]["id"]
    assert client.post(f"/shop/orders/{oid}/cancel", headers=stranger, json={"ly_do": "Khách đổi ý"}).status_code == 404
    assert client.post(f"/seller/orders/{oid}", headers=other_seller, json={"hanh_dong": "xac_nhan"}).status_code == 404
    assert oid not in [o["id"] for o in client.get("/seller/orders", headers=other_seller).json()["items"]]
    new = {"ten_san_pham": "Sản phẩm thử", "danh_muc_id": 101, "gia_niem_yet": 5000, "ton_kho": 1, "hinh_anh": ["https://a.vn/a.jpg"]}
    assert client.put(f"/seller/products/{product['id']}", headers=other_seller, json=new).status_code == 404
    assert client.post(f"/shop/orders/{oid}/cancel", headers=owner, json={"ly_do": "Khách đổi ý"}).status_code == 200


def test_seller_cannot_buy_from_own_store(client, product):
    assert _order(client, _signup("nguoi_ban", 1), product).status_code == 409


@pytest.mark.parametrize("role,store,allowed", [
    ("khach_hang", None, set()),
    ("nguoi_ban", 1, {"/seller/summary", "/seller/orders", "/seller/products"}),
    ("quan_ly", None, {"/manage/overview"}),
    ("admin", None, {"/manage/overview", "/admin/users", "/admin/applications", "/admin/stores"}),
])
def test_role_matrix(client, role, store, allowed):
    who = _signup(role, store)
    for path in ("/seller/summary", "/seller/orders", "/seller/products", "/manage/overview",
                 "/admin/users", "/admin/applications", "/admin/stores"):
        assert client.get(path, headers=who).status_code == (200 if path in allowed else 403), (role, path)


def test_open_store_needs_admin_and_only_admin_sets_roles(client):
    applicant, admin = _signup(), _signup("admin")
    name = f"Shop Thử {uuid.uuid4().hex[:6]}"
    body = {"ten_cua_hang": name, "tinh_thanh": "Huế", "gioi_thieu": "Bán đồ thủ công"}
    assert client.post("/shop/seller-application", headers=applicant, json=body).status_code == 201
    assert client.post("/shop/seller-application", headers=applicant, json=body).status_code == 409
    app_id = next(a["id"] for a in client.get("/admin/applications", headers=admin).json() if a["ten_cua_hang"] == name)
    assert client.post(f"/admin/applications/{app_id}", headers=applicant, json={"duyet": True}).status_code == 403
    assert client.post(f"/admin/applications/{app_id}", headers=admin, json={"duyet": False}).status_code == 400
    r = client.post(f"/admin/applications/{app_id}", headers=admin, json={"duyet": True})
    assert r.status_code == 200, r.text
    acc = client.get("/shop/account", headers=applicant).json()
    assert acc["role"] == "nguoi_ban" and acc["cua_hang_id"] == r.json()["cua_hang_id"]
    new = {"ten_san_pham": "Nón lá Huế", "danh_muc_id": 304, "gia_niem_yet": 90_000, "ton_kho": 5,
           "hinh_anh": ["https://a.vn/a.jpg"]}
    created = client.post("/seller/products", headers=applicant, json=new)
    assert created.status_code == 201, created.text
    assert client.get(f"/shop/products/{created.json()['id']}").json()["hinh_anh"] == ["https://a.vn/a.jpg"]
    for bad in ({"hinh_anh": ["javascript:alert(1)"]}, {"gia_goc": 1000}, {"gia_niem_yet": -1}):
        assert client.post("/seller/products", headers=applicant, json={**new, **bad}).status_code == 422
    uid = applicant["X-Test-User"]
    assert client.put(f"/admin/users/{uid}/role", headers=applicant, json={"role": "admin"}).status_code == 403
    assert client.put(f"/admin/users/{admin['X-Test-User']}/role", headers=admin, json={"role": "khach_hang"}).status_code == 409
    assert client.put(f"/admin/users/{uid}/role", headers=admin, json={"role": "quan_ly"}).status_code == 200
    assert client.get("/seller/summary", headers=applicant).status_code == 403


def test_admin_cannot_shop(client, product):
    assert _order(client, _signup("admin"), product).status_code == 403


def test_seller_dashboard_and_filters(client, product):
    seller, other = _signup("nguoi_ban", 1), _signup("nguoi_ban", 2)
    s = client.get("/seller/summary", headers=seller).json()
    assert len(s["theo_ngay"]) == 30 and len(s["ban_chay"]) <= 5
    assert all(p["ton_kho"] < 10 for p in s["can_nhap"])
    low = client.get("/seller/products?loc=sap_het", headers=seller).json()
    assert low["total"] == s["sap_het"] and all(p["ton_kho"] < 10 and p["trang_thai"] == "Đang bán" for p in low["items"])
    top = {p["id"] for p in s["ban_chay"]}
    assert top.isdisjoint(p["id"] for p in client.get("/seller/summary", headers=other).json()["ban_chay"])
    assert client.get("/seller/products?loc=tat", headers=seller).status_code == 422


def test_products_by_ids(client, product):
    found = client.get(f"/shop/products?ids={product['id']},999999999").json()
    assert [p["id"] for p in found["items"]] == [product["id"]]
    assert client.get("/shop/products?ids=1);drop").status_code == 422


def test_public_context_is_read_only(client):
    import psycopg

    with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
        shop._query("UPDATE demo.san_pham SET ton_kho = 0 RETURNING id", {}, shop.PUBLIC_CONTEXT)
