"""API cho người mua trên Chợ Mây: tổng hợp việc mua sắm của chính mình, và gợi ý sản phẩm.

Đọc như shop.py: SQL viết sẵn, chạy bằng readonly_ai trong giao dịch chỉ đọc.
  - /shop/my-summary: ngữ cảnh khach_hang + ma_kh của chính người gọi, nên RLS chỉ trả đơn của họ.
    Bảng đánh giá ai cũng đọc được, nên câu nào đụng tới nó đều lọc thêm theo ma_kh.
  - Gợi ý: kho hàng ứng viên đọc ở ngữ cảnh công khai (có bộ nhớ tạm); lịch sử mua của người gọi đọc ở ngữ cảnh của họ.

Gợi ý không dùng AI. Mỗi món có điểm (hợp gu, bán chạy, được chấm cao, đang giảm), rồi rút ngẫu nhiên theo điểm:
món điểm cao dễ ra hơn nhưng không chắc chắn ra, nên mỗi lần vào trang thứ tự lại khác. Cùng một `seed` thì cùng thứ tự,
để bấm "Xem thêm" không lặp món.
"""
from __future__ import annotations

import math
import random
from collections import Counter
from datetime import date
from typing import Any, Optional

from fastapi import APIRouter, Depends, Query

from ai.types import UserContext
from backend.app.api.shop import _PRODUCT_COLUMNS, _PRODUCT_FROM, _STATS, _public, _public_many, _query_many
from backend.app.auth import get_current_user

router = APIRouter(prefix="/shop", tags=["shop"])

# Mốc hạng thành viên, cùng mốc với market.update_tier và data/seed/seed.py.
TIERS = [("Đồng", 0), ("Bạc", 6_000_000), ("Vàng", 25_000_000), ("Kim cương", 60_000_000)]
DONE = "'Đã giao'"


def _me(user: UserContext) -> dict[str, str]:
    # Người bán cũng mua hàng ở cửa hàng khác: luôn đọc với tư cách khách.
    return {"role": "khach_hang", "cua_hang_id": "", "ma_kh": user.ma_kh or ""}


def _tier(spent: float) -> dict[str, Any]:
    now = next(i for i in range(len(TIERS) - 1, -1, -1) if spent >= TIERS[i][1])
    nxt = TIERS[now + 1] if now + 1 < len(TIERS) else None
    return {
        "hang": TIERS[now][0],
        "hang_sau": nxt and nxt[0],
        "moc_sau": nxt and nxt[1],
        "con_thieu": nxt and max(nxt[1] - spent, 0),
        # phần đã đi được giữa hai mốc, để vẽ thanh tiến độ
        "tien_do": 1.0 if not nxt else round((spent - TIERS[now][1]) / (nxt[1] - TIERS[now][1]), 3),
    }


@router.get("/my-summary")
def my_summary(user: UserContext = Depends(get_current_user)) -> dict:
    """Số liệu mua sắm của chính người gọi: tổng chi, hạng, chi theo tháng, danh mục và cửa hàng hay mua, món mua lại."""
    empty = {
        "so_don": 0, "da_giao": 0, "dang_xu_ly": 0, "da_huy": 0, "tra_hang": 0, "tong_chi": 0, "tiet_kiem": 0, "phi_van_chuyen": 0,
        "so_mon": 0, "so_cua_hang": 0, "don_dau_tien": None, "don_gan_nhat": None, "gia_tri_tb": 0, "thanh_toan_hay_dung": None,
        "theo_thang": [], "danh_muc": [], "cua_hang": [], "thuong_hieu": [], "mua_lai": [], "da_danh_gia": 0, "sao_tb_da_cho": None,
        "cho_danh_gia": 0, **_tier(0),
    }
    if not user.ma_kh:
        return empty
    m = {"m": user.ma_kh}
    totals, months, cats, stores, brands, again, reviews, waiting = _query_many(
        [
            (f"""
            SELECT count(*) AS so_don,
                   count(*) FILTER (WHERE trang_thai = {DONE}) AS da_giao,
                   count(*) FILTER (WHERE trang_thai IN ('Chờ xác nhận', 'Đang giao')) AS dang_xu_ly,
                   count(*) FILTER (WHERE trang_thai = 'Đã hủy') AS da_huy,
                   count(*) FILTER (WHERE trang_thai = 'Trả hàng') AS tra_hang,
                   coalesce(sum(tien_hang - giam_gia) FILTER (WHERE trang_thai = {DONE}), 0) AS tong_chi,
                   coalesce(sum(giam_gia) FILTER (WHERE trang_thai = {DONE}), 0) AS tiet_kiem,
                   coalesce(sum(phi_van_chuyen) FILTER (WHERE trang_thai = {DONE}), 0) AS phi_van_chuyen,
                   count(DISTINCT cua_hang_id) FILTER (WHERE trang_thai = {DONE}) AS so_cua_hang,
                   min(ngay_dat)::date AS don_dau_tien, max(ngay_dat)::date AS don_gan_nhat,
                   round(avg(tien_hang - giam_gia) FILTER (WHERE trang_thai = {DONE})) AS gia_tri_tb,
                   mode() WITHIN GROUP (ORDER BY phuong_thuc_thanh_toan) AS thanh_toan_hay_dung
            FROM demo.don_hang WHERE ma_kh = %(m)s
            """, m),
            # 12 tháng gần nhất, kể cả tháng không mua gì
            (f"""
            SELECT to_char(t, 'YYYY-MM') AS thang, coalesce(sum(d.tien_hang - d.giam_gia), 0) AS chi, count(d.id) AS so_don
            FROM generate_series(date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '11 months',
                                 date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh'), interval '1 month') t
            LEFT JOIN demo.don_hang d ON d.ma_kh = %(m)s AND d.trang_thai = {DONE} AND date_trunc('month', d.ngay_dat) = t
            GROUP BY t ORDER BY t
            """, m),
            (f"""
            SELECT p.id, p.ten_danh_muc, sum(ct.thanh_tien) AS chi, sum(ct.so_luong) AS so_mon
            FROM demo.chi_tiet_don_hang ct
            JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.ma_kh = %(m)s AND d.trang_thai = {DONE}
            JOIN demo.san_pham sp ON sp.id = ct.san_pham_id
            JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id
            JOIN demo.danh_muc p ON p.id = coalesce(dm.danh_muc_cha_id, dm.id)
            GROUP BY p.id, p.ten_danh_muc ORDER BY chi DESC LIMIT 6
            """, m),
            (f"""
            SELECT c.id, c.ten_cua_hang, c.loai, count(*) AS so_don, sum(d.tien_hang - d.giam_gia) AS chi
            FROM demo.don_hang d JOIN demo.cua_hang c ON c.id = d.cua_hang_id
            WHERE d.ma_kh = %(m)s AND d.trang_thai = {DONE} AND c.trang_thai <> 'Bị khóa'
            GROUP BY c.id ORDER BY so_don DESC, chi DESC LIMIT 5
            """, m),
            (f"""
            SELECT sp.thuong_hieu, sum(ct.so_luong) AS so_mon
            FROM demo.chi_tiet_don_hang ct
            JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.ma_kh = %(m)s AND d.trang_thai = {DONE}
            JOIN demo.san_pham sp ON sp.id = ct.san_pham_id
            WHERE sp.thuong_hieu IS NOT NULL AND sp.thuong_hieu <> ''
            GROUP BY sp.thuong_hieu ORDER BY so_mon DESC LIMIT 5
            """, m),
            # Món đã mua mà vẫn đang bán, để mua lại nhanh
            (f"""
            SELECT sp.id, sp.ten_san_pham, sp.hinh_anh[1] AS anh, sp.gia_niem_yet, sp.ton_kho,
                   sum(ct.so_luong) AS da_mua, max(d.ngay_dat)::date AS lan_cuoi, max(ct.don_gia) AS gia_lan_truoc
            FROM demo.chi_tiet_don_hang ct
            JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.ma_kh = %(m)s AND d.trang_thai = {DONE}
            JOIN demo.san_pham sp ON sp.id = ct.san_pham_id AND sp.trang_thai = 'Đang bán'
            JOIN demo.cua_hang c ON c.id = sp.cua_hang_id AND c.trang_thai = 'Hoạt động'
            GROUP BY sp.id ORDER BY max(d.ngay_dat) DESC LIMIT 12
            """, m),
            ("SELECT count(*) AS so, round(avg(so_sao), 1) AS tb FROM demo.danh_gia WHERE ma_kh = %(m)s", m),
            (f"""
            SELECT count(*) AS so FROM demo.chi_tiet_don_hang ct
            JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.ma_kh = %(m)s AND d.trang_thai = {DONE}
            WHERE NOT EXISTS (SELECT 1 FROM demo.danh_gia dg
                              WHERE dg.don_hang_id = ct.don_hang_id AND dg.san_pham_id = ct.san_pham_id AND dg.ma_kh = %(m)s)
            """, m),
        ],
        _me(user),
    )
    t = totals[0]
    so_mon = sum(c["so_mon"] for c in cats)
    return {
        **empty, **t, "so_mon": so_mon, "theo_thang": months, "danh_muc": cats, "cua_hang": stores, "thuong_hieu": brands,
        "mua_lai": again, "da_danh_gia": reviews[0]["so"], "sao_tb_da_cho": reviews[0]["tb"], "cho_danh_gia": waiting[0]["so"],
        **_tier(float(t["tong_chi"])),
    }


# ----- Gợi ý -------------------------------------------------------------------------------------------------------

POOL_PER_CATEGORY = 80   # món ứng viên lấy từ mỗi danh mục người dùng quan tâm
POOL_POPULAR = 160       # món bán chạy toàn sàn, để luôn có thứ mới lạ
MAX_PER_STORE = 3        # trong mỗi 24 món, một cửa hàng không chiếm quá chừng này
IDS = r"^\d{1,9}(,\d{1,9}){0,47}$"


def _ids(raw: Optional[str]) -> list[int]:
    return [int(x) for x in raw.split(",")] if raw else []


def _pool(categories: list[int], leaf: Optional[int] = None) -> list[dict[str, Any]]:
    """Món đang bán, còn hàng: bán chạy toàn sàn, cộng món bán chạy trong các danh mục cấp 1 được quan tâm nhất
    (`categories` xếp từ quan tâm nhiều tới ít), cộng cả danh mục con của món đang xem."""
    base = f"WITH {_STATS} SELECT {_PRODUCT_COLUMNS} {_PRODUCT_FROM} WHERE sp.trang_thai = 'Đang bán' AND c.trang_thai = 'Hoạt động' AND sp.ton_kho > 0"
    queries = [(f"{base} ORDER BY da_ban DESC, sp.id LIMIT {POOL_POPULAR}", {})]
    for cat in categories[:6]:
        queries.append((f"{base} AND COALESCE(dm.danh_muc_cha_id, dm.id) = %(c)s ORDER BY da_ban DESC, sp.id LIMIT {POOL_PER_CATEGORY}", {"c": cat}))
    if leaf is not None:
        queries.append((f"{base} AND dm.id = %(c)s ORDER BY da_ban DESC, sp.id LIMIT {POOL_PER_CATEGORY}", {"c": leaf}))
    seen: dict[int, dict[str, Any]] = {}
    for rows in _public_many(*queries):   # một lượt về CSDL, có bộ nhớ tạm
        for r in rows:
            seen.setdefault(r["id"], r)
    return list(seen.values())


def _bought(user: Optional[UserContext]) -> list[dict[str, Any]]:
    if not user or not user.ma_kh:
        return []
    return _query_many(
        [(
            """
            SELECT sp.id, sp.danh_muc_id, COALESCE(dm.danh_muc_cha_id, dm.id) AS cap_1, sp.thuong_hieu, sp.ten_san_pham,
                   ct.don_gia, d.ngay_dat::date AS ngay
            FROM demo.chi_tiet_don_hang ct
            JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.ma_kh = %(m)s AND d.trang_thai <> 'Đã hủy'
            JOIN demo.san_pham sp ON sp.id = ct.san_pham_id
            JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id
            ORDER BY d.ngay_dat DESC LIMIT 60
            """,
            {"m": user.ma_kh},
        )],
        _me(user),
    )[0]


def _known(ids: list[int]) -> list[dict[str, Any]]:
    """Danh mục và thương hiệu của các món vừa xem, đã thích (mã do trình duyệt gửi)."""
    if not ids:
        return []
    return _public(
        "SELECT sp.id, sp.danh_muc_id, COALESCE(dm.danh_muc_cha_id, dm.id) AS cap_1, sp.thuong_hieu, sp.ten_san_pham, sp.gia_niem_yet AS don_gia"
        " FROM demo.san_pham sp JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id WHERE sp.id = ANY(string_to_array(%(ids)s, ',')::int[])",
        {"ids": ",".join(map(str, sorted(set(ids))))},
    )


def recommend(seed: int, seen: list[int], liked: list[int], about: Optional[int], user: Optional[UserContext],
              page: int, size: int) -> dict[str, Any]:
    bought = _bought(user)
    known = {r["id"]: r for r in _known(seen + liked + ([about] if about else []))}

    # Sở thích: món gần đây nặng ký hơn; đang xem một món thì món đó nặng nhất.
    leaf, top, brand = Counter(), Counter(), Counter()
    reason_of: dict[tuple[str, Any], str] = {}

    def like(r: dict[str, Any], weight: float, why: str) -> None:
        leaf[r["danh_muc_id"]] += weight
        top[r["cap_1"]] += weight * 0.5
        if r.get("thuong_hieu"):
            brand[r["thuong_hieu"]] += weight * 0.6
        reason_of.setdefault(("leaf", r["danh_muc_id"]), why)
        if r.get("thuong_hieu"):
            reason_of.setdefault(("brand", r["thuong_hieu"]), f"{r['thuong_hieu']}, hãng bạn hay chọn")

    for i, pid in enumerate(liked[:24]):
        if pid in known:
            like(known[pid], 3 / (1 + i * 0.15), "Giống món bạn đã thích")
    for i, pid in enumerate(seen[:24]):
        if pid in known:
            like(known[pid], 2 / (1 + i * 0.25), "Giống món bạn vừa xem")
    for i, r in enumerate(bought):
        like(r, 2.5 / (1 + i * 0.1), "Vì bạn hay mua {}")
    if about and about in known:
        # Đang xem một món: loại hàng đó phải nổi hơn mọi sở thích cũ cộng lại.
        reason_of.pop(("leaf", known[about]["danh_muc_id"]), None)
        like(known[about], max(6.0, 1.5 * max(leaf.values(), default=0), 0.8 * sum(leaf.values())), "Cùng loại món đang xem")

    prices = [float(r["don_gia"]) for r in bought + list(known.values()) if r.get("don_gia")]
    typical = sorted(prices)[len(prices) // 2] if prices else None
    owned = {r["id"] for r in bought}
    skip = owned | set(seen[:8]) | set(liked) | ({about} if about else set())

    viewing = known[about]["danh_muc_id"] if about and about in known else None
    pool = [p for p in _pool([c for c, _ in top.most_common()], viewing) if p["id"] not in skip]
    lead = max(leaf.values(), default=0) or 1
    lead_top = max(top.values(), default=0) or 1
    lead_brand = max(brand.values(), default=0) or 1
    best_sold = max((p["da_ban"] for p in pool), default=0) or 1

    scored = []
    for p in pool:
        fit_leaf = leaf.get(p["danh_muc_id"], 0) / lead
        fit_top = top.get(p["danh_muc_cap_1_id"], 0) / lead_top
        fit_brand = brand.get(p["thuong_hieu"], 0) / lead_brand if p["thuong_hieu"] else 0
        popular = math.log1p(p["da_ban"]) / math.log1p(best_sold)
        stars = max((float(p["so_sao_tb"] or 0) - 3.5) / 1.5, 0) * min(p["so_danh_gia"] / 20, 1)
        off = 1 - float(p["gia_niem_yet"]) / float(p["gia_goc"]) if p["gia_goc"] else 0
        # Hợp tầm giá hay mua: gần giá thường mua thì cộng, đắt gấp mấy lần thì trừ nhẹ.
        price = 0.0
        if typical:
            gap = abs(math.log(float(p["gia_niem_yet"]) / typical))
            price = max(1 - gap / 1.6, -0.5)
        score = 0.25 + 2.2 * fit_leaf + 1.0 * fit_top + 0.9 * fit_brand + 0.9 * popular + 0.6 * stars + 0.8 * off + 0.4 * price
        if about:
            score *= 1 + 1.5 * fit_leaf + 0.5 * fit_top   # trang sản phẩm: khoảng một nửa kệ là cùng loại, còn lại để khám phá
        leaf_why = reason_of.get(("leaf", p["danh_muc_id"]))
        parts = [
            (2.2 * fit_leaf, leaf_why and leaf_why.format(p["ten_danh_muc"].lower())),
            (0.9 * fit_brand, reason_of.get(("brand", p["thuong_hieu"]))),
            (0.8 * off if off >= 0.2 else 0, f"Đang giảm {round(off * 100)}%"),
            (0.6 * stars if (p["so_sao_tb"] or 0) >= 4.6 else 0, f"Được chấm {str(p['so_sao_tb']).replace('.', ',')} sao"),
            (0.5 * popular if p["da_ban"] >= 100 else 0, f"Bán chạy ở {p['ten_danh_muc'].lower()}"),
            (0.3 * fit_top, f"Hợp gu {p['ten_danh_muc'].lower()} của bạn"),
        ]
        why = max((x for x in parts if x[1] and x[0] > 0), default=(0, "Có thể bạn sẽ thích"))[1]
        scored.append((score, p, why))

    # Rút ngẫu nhiên theo điểm (khóa u^(1/w)): điểm cao dễ lên đầu, nhưng thứ tự đổi theo seed.
    rng = random.Random(seed)
    keyed = sorted(scored, key=lambda s: rng.random() ** (1 / max(s[0], 0.01) ** 2), reverse=True)

    # Rải đều: không để một cửa hàng chiếm nhiều chỗ trong cùng một khung 24 món.
    ordered: list[tuple[float, dict, str]] = []
    rest = keyed
    while rest:
        used: Counter = Counter()
        window, later = [], []
        for s in rest:
            if len(window) < 24 and used[s[1]["cua_hang_id"]] < MAX_PER_STORE:
                used[s[1]["cua_hang_id"]] += 1
                window.append(s)
            else:
                later.append(s)
        ordered += window
        rest = later

    start = (page - 1) * size
    items = [{**p, "ly_do": why} for _, p, why in ordered[start:start + size]]
    return {"items": items, "total": len(ordered), "page": page, "page_size": size,
            "theo_so_thich": bool(leaf), "ngay": date.today().isoformat()}


def _params(
    seed: int = Query(0, ge=0, le=2**31),
    seen: Optional[str] = Query(None, pattern=IDS),
    liked: Optional[str] = Query(None, pattern=IDS),
    about: Optional[int] = Query(None, ge=1),
    page: int = Query(1, ge=1, le=20),
    page_size: int = Query(24, ge=1, le=48),
) -> dict[str, Any]:
    return {"seed": seed, "seen": _ids(seen), "liked": _ids(liked), "about": about, "page": page, "size": page_size}


@router.get("/recommendations")
def recommendations(p: dict = Depends(_params)) -> dict:
    """Gợi ý cho khách chưa đăng nhập: dựa trên món vừa xem và đã thích (trình duyệt gửi mã)."""
    return recommend(user=None, **p)


@router.get("/for-you")
def for_you(p: dict = Depends(_params), user: UserContext = Depends(get_current_user)) -> dict:
    """Như /recommendations, cộng thêm lịch sử mua của chính người gọi."""
    return recommend(user=user, **p)
