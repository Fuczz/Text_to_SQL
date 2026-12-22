"""Tổng hợp mua sắm của tôi và gợi ý sản phẩm (backend/app/api/buyer.py), chạy trên CSDL thử ở máy.

Dùng chung cách đăng nhập giả và đặt đơn của test_market.py. Không đặt TEST_DATABASE_URL thì bỏ qua.
"""
from __future__ import annotations

import pytest

from backend.tests.test_market import _order, _scalar, _signup, client, engine, product  # noqa: F401 — fixture dùng chung
from backend.app.api import buyer
from sqlalchemy import text


def _deliver(client, who, product, seller):
    oid = _order(client, who, product).json()["don_hang"][0]["id"]
    assert client.post(f"/seller/orders/{oid}", headers=seller, json={"hanh_dong": "xac_nhan"}).status_code == 200
    assert client.post(f"/shop/orders/{oid}/received", headers=who).status_code == 200
    return oid


def test_summary_counts_only_my_orders(client, product):
    me, other, seller = _signup(), _signup(), _signup("nguoi_ban", 1)
    empty = client.get("/shop/my-summary", headers=me).json()
    assert empty["so_don"] == 0 and empty["hang"] == "Đồng" and empty["hang_sau"] == "Bạc"
    oid = _deliver(client, me, product, seller)
    _order(client, other, product)                      # đơn của người khác không được tính
    s = client.get("/shop/my-summary", headers=me).json()
    paid = _scalar("SELECT tien_hang - giam_gia FROM demo.don_hang WHERE id = :i", i=oid)
    assert (s["so_don"], s["da_giao"], s["dang_xu_ly"]) == (1, 1, 0)
    assert float(s["tong_chi"]) == float(paid) and s["cho_danh_gia"] == 1
    assert len(s["theo_thang"]) == 12 and float(s["theo_thang"][-1]["chi"]) == float(paid)
    assert [m["id"] for m in s["mua_lai"]] == [product["id"]]
    assert s["con_thieu"] == pytest.approx(6_000_000 - float(paid))
    client.post("/shop/reviews", headers=me, json={"don_hang_id": oid, "san_pham_id": product["id"], "so_sao": 4})
    s = client.get("/shop/my-summary", headers=me).json()
    assert (s["da_danh_gia"], s["cho_danh_gia"], float(s["sao_tb_da_cho"])) == (1, 0, 4.0)
    assert client.get("/shop/my-summary").status_code in (401, 422)   # đăng nhập giả của test trả 422 khi thiếu header


def test_tier_steps():
    assert buyer._tier(0)["hang"] == "Đồng"
    assert buyer._tier(6_000_000) | {} == {"hang": "Bạc", "hang_sau": "Vàng", "moc_sau": 25_000_000, "con_thieu": 19_000_000, "tien_do": 0.0}
    assert buyer._tier(70_000_000)["hang_sau"] is None and buyer._tier(70_000_000)["tien_do"] == 1.0


def _ids(client, url, **kw):
    return [p["id"] for p in client.get(url, **kw).json()["items"]]


def test_recommendations_shuffle_by_seed_and_page_without_repeats(client):
    a = _ids(client, "/shop/recommendations?seed=1")
    assert a == _ids(client, "/shop/recommendations?seed=1")          # cùng seed, cùng thứ tự
    assert a != _ids(client, "/shop/recommendations?seed=2")          # vào lại là xáo khác
    two = _ids(client, "/shop/recommendations?seed=1&page=2")
    assert a and two and not set(a) & set(two)
    assert client.get("/shop/recommendations?seen=1);drop").status_code == 422


def test_recommendations_follow_what_i_look_at(client):
    with engine.connect() as conn:
        cat, ids = conn.execute(text(
            "SELECT COALESCE(dm.danh_muc_cha_id, dm.id), array_agg(sp.id ORDER BY sp.id) FROM demo.san_pham sp"
            " JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id WHERE sp.trang_thai = 'Đang bán'"
            " GROUP BY 1 ORDER BY count(*) DESC LIMIT 1")).one()
    seen = ",".join(map(str, ids[:5]))
    share = []
    for seed in range(5):
        r = client.get(f"/shop/recommendations?seed={seed}&seen={seen}").json()
        assert r["theo_so_thich"] and not set(ids[:5]) & {p["id"] for p in r["items"]}   # không gợi lại món vừa xem
        share.append(sum(p["danh_muc_cap_1_id"] == cat for p in r["items"]) / len(r["items"]))
        assert all(p["ly_do"] for p in r["items"])
    assert sum(share) / len(share) > 0.3


def test_product_page_leans_to_the_product_being_viewed(client, product):
    me, seller = _signup(), _signup("nguoi_ban", 1)
    _deliver(client, me, product, seller)
    with engine.connect() as conn:
        about, cat = conn.execute(text(
            "SELECT sp.id, COALESCE(dm.danh_muc_cha_id, dm.id) FROM demo.san_pham sp JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id"
            " WHERE sp.trang_thai = 'Đang bán' AND COALESCE(dm.danh_muc_cha_id, dm.id) <> ("
            "   SELECT COALESCE(d2.danh_muc_cha_id, d2.id) FROM demo.san_pham s2 JOIN demo.danh_muc d2 ON d2.id = s2.danh_muc_id WHERE s2.id = :p)"
            " ORDER BY sp.id LIMIT 1"), {"p": product["id"]}).one()
    items = client.get(f"/shop/for-you?seed=1&about={about}&page_size=12", headers=me).json()["items"]
    assert about not in [p["id"] for p in items]
    assert sum(p["danh_muc_cap_1_id"] == cat for p in items) >= 4


def test_bought_items_are_not_recommended_again(client, product):
    me, seller = _signup(), _signup("nguoi_ban", 1)
    _deliver(client, me, product, seller)
    for seed in range(3):
        assert product["id"] not in _ids(client, f"/shop/for-you?seed={seed}&page_size=48", headers=me)
    assert client.get("/shop/for-you").status_code in (401, 422)


def test_one_store_does_not_fill_a_page(client):
    from collections import Counter
    items = client.get("/shop/recommendations?seed=7").json()["items"]
    assert max(Counter(p["cua_hang_id"] for p in items).values()) <= buyer.MAX_PER_STORE
