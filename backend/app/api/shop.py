"""API chỉ đọc cho web cửa hàng Chợ Mây (thư mục shop/, port 3001) — trưng bày dữ liệu chợ TMĐT trong schema demo.

Mọi câu SQL ở đây do backend viết sẵn (không phải SQL của AI), tham số hóa đầy đủ, và chạy
bằng role readonly_ai trong transaction CHỈ ĐỌC — giống đường chạy SQL của AI, nên RLS vẫn áp dụng:
  - Danh mục, sản phẩm, cửa hàng, số đã bán, đánh giá: ngữ cảnh 'quan_ly' (chỉ số liệu tổng hợp,
    không trả cột cá nhân nào của khách).
  - "Đơn hàng của tôi": ngữ cảnh của chính người dùng (khach_hang + ma_kh) → RLS chỉ trả đơn của họ.
Các thao tác GHI (đặt đơn, đánh giá, quản lý sản phẩm...) nằm ở market.py và manage.py.
"""
from __future__ import annotations

import copy
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ai.types import UserContext
from backend.app.auth import get_current_user
from backend.app.db import app_engine, demo_engine, records

router = APIRouter(prefix="/shop", tags=["shop"])

# Bỏ dấu tiếng Việt ngay trong SQL để tìm "tai nghe" ra "Tai nghe" và "tai nghẹ" ra "Tai nghe".
_CO_DAU = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
_KHONG_DAU = "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd"
_UNACCENT = f"translate(lower({{}}), '{_CO_DAU}', '{_KHONG_DAU}')"

PUBLIC_CONTEXT = {"role": "quan_ly", "cua_hang_id": "", "ma_kh": ""}

SORTS = {
    "ban_chay": "da_ban DESC, sp.id",
    "moi": "sp.ngay_dang DESC, sp.id",
    "gia_tang": "sp.gia_niem_yet ASC, sp.id",
    "gia_giam": "sp.gia_niem_yet DESC, sp.id",
    "giam_gia": "(1 - sp.gia_niem_yet / NULLIF(sp.gia_goc, 0)) DESC NULLS LAST, sp.id",
    "danh_gia": "so_sao_tb DESC NULLS LAST, so_danh_gia DESC, sp.id",
}

def _stats(only: str = "") -> str:
    """Số đã bán và điểm đánh giá theo sản phẩm. `only`: điều kiện trên san_pham_id để khỏi tính cả sàn khi chỉ cần vài món."""
    return f"""
  ban AS (
    SELECT ct.san_pham_id, SUM(ct.so_luong) AS da_ban
    FROM demo.chi_tiet_don_hang ct
    JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.trang_thai = 'Đã giao'
    {only and 'WHERE ct.san_pham_id ' + only}
    GROUP BY ct.san_pham_id
  ),
  dg AS (
    SELECT san_pham_id, COUNT(*) AS so_danh_gia, ROUND(AVG(so_sao), 1) AS so_sao_tb
    FROM demo.danh_gia {only and 'WHERE san_pham_id ' + only} GROUP BY san_pham_id
  )
"""


_STATS = _stats()

_PRODUCT_COLUMNS = """
  sp.id, sp.ma_sp, sp.ten_san_pham, sp.thuong_hieu, sp.gia_niem_yet, sp.gia_goc, sp.hinh_anh[1] AS anh, sp.ton_kho, sp.trang_thai, sp.ngay_dang,
  dm.id AS danh_muc_id, dm.ten_danh_muc, COALESCE(dm.danh_muc_cha_id, dm.id) AS danh_muc_cap_1_id,
  c.id AS cua_hang_id, c.ten_cua_hang, c.loai AS loai_cua_hang, c.trang_thai AS trang_thai_cua_hang, c.tinh_thanh,
  COALESCE(ban.da_ban, 0) AS da_ban, COALESCE(dg.so_danh_gia, 0) AS so_danh_gia, dg.so_sao_tb
"""

_PRODUCT_FROM = """
  FROM demo.san_pham sp
  JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id
  JOIN demo.cua_hang c  ON c.id = sp.cua_hang_id
  LEFT JOIN ban ON ban.san_pham_id = sp.id
  LEFT JOIN dg  ON dg.san_pham_id = sp.id
"""


Queries = list[tuple[str, dict[str, Any]]]


def _query_many(queries: Queries, ctx: dict[str, str]) -> list[list[dict[str, Any]]]:
    """Cả giao dịch chỉ đọc (mở, đặt ngữ cảnh RLS, các câu SELECT, đóng) đi trong MỘT lượt về Supabase."""
    proxy = demo_engine.raw_connection()
    conn = proxy.driver_connection
    try:
        conn.autocommit = True   # tự gửi BEGIN và ROLLBACK bên dưới để gộp chung lượt
        with conn.pipeline():
            conn.execute("BEGIN READ ONLY")
            conn.execute(
                "SELECT set_config('app.role', %(role)s, true), set_config('app.cua_hang_id', %(cua_hang_id)s, true),"
                " set_config('app.ma_kh', %(ma_kh)s, true)",
                ctx,
            )
            cursors = [conn.execute(sql, params) for sql, params in queries]
            conn.execute("ROLLBACK")
        conn.autocommit = False
        return [records(c) for c in cursors]
    except BaseException:
        proxy.invalidate()   # lỗi giữa chừng: bỏ hẳn kết nối, không trả về pool khi còn dở giao dịch
        raise
    finally:
        proxy.close()


def _query(sql: str, params: dict[str, Any], ctx: dict[str, str]) -> list[dict[str, Any]]:
    return _query_many([(sql, params)], ctx)[0]


# Dữ liệu công khai ít đổi (mỗi lần ghi đều xóa bộ nhớ tạm), nên nhớ tạm kết quả để khỏi gọi Supabase mỗi lần xem trang.
# Chỉ dùng cho ngữ cảnh công khai; đơn hàng của khách KHÔNG đi qua đây.
CACHE_SECONDS = 300
CACHE_MAX = 500
_cache: dict[tuple, tuple[float, list[dict[str, Any]]]] = {}
_refreshing: set[tuple] = set()
_version = 0   # tăng mỗi lần ghi, để kết quả đọc dở từ trước lúc ghi không lọt vào bộ nhớ tạm
_background = ThreadPoolExecutor(max_workers=2, thread_name_prefix="shop-cache")


def clear_cache() -> None:
    """Gọi sau mỗi lần ghi làm đổi dữ liệu công khai (giá, tồn kho, đánh giá...)."""
    global _version
    _version += 1
    _cache.clear()


def _key(sql: str, params: dict[str, Any]) -> tuple:
    return sql, tuple(sorted(params.items()))


def _load(queries: Queries) -> None:
    """Tải lại ở nền."""
    try:
        _load_now(queries)
    finally:
        _refreshing.difference_update(_key(*q) for q in queries)


def _load_now(queries: Queries) -> list[list[dict[str, Any]]]:
    version = _version
    found = _query_many(queries, PUBLIC_CONTEXT)
    if version == _version:
        if len(_cache) + len(queries) > CACHE_MAX:
            _cache.clear()
        for q, r in zip(queries, found):
            _cache[_key(*q)] = (time.monotonic(), r)
    return found


def _public_many(*queries: tuple[str, dict[str, Any]]) -> list[list[dict[str, Any]]]:
    hits = [_cache.get(_key(*q)) for q in queries]
    missing = [q for q, h in zip(queries, hits) if h is None]
    fresh = iter(_load_now(missing) if missing else [])
    old = [q for q, h in zip(queries, hits) if h and time.monotonic() - h[0] >= CACHE_SECONDS and _key(*q) not in _refreshing]
    if old:
        # Hết hạn: trả ngay bản cũ, tải bản mới ở nền cho lần xem sau.
        _refreshing.update(_key(*q) for q in old)
        _background.submit(_load, old)
    return [copy.deepcopy(h[1] if h else next(fresh)) for h in hits]


def _public(sql: str, params: Optional[dict[str, Any]] = None) -> list[dict[str, Any]]:
    return _public_many((sql, params or {}))[0]


def warm_up() -> None:
    """Chạy nền lúc khởi động: mở sẵn kết nối và nạp dữ liệu trang chủ, để người vào đầu tiên không phải chờ."""
    try:
        for engine in (demo_engine, app_engine):   # mở một kết nối mất gần cả giây; trang nào cũng gọi vài API cùng lúc
            opened = [engine.connect() for _ in range(3)]
            for conn in opened:
                conn.close()
        categories()
        vouchers()
        malls()
        everything = dict(q=None, category=None, store=None, min_price=None, max_price=None, min_rating=None, mall=False, sale=False, ids=None, page=1)
        products(**{**everything, "sale": True}, sort="giam_gia", page_size=9)   # ba kệ hàng ở shop/app/page.tsx
        products(**everything, sort="ban_chay", page_size=6)
        products(**everything, sort="danh_gia", page_size=24)
    except Exception:  # noqa: BLE001 — chỉ để chạy nhanh hơn; CSDL chưa sẵn sàng thì lần gọi thật sẽ báo lỗi
        logging.getLogger("backend.shop").warning("Chưa nạp sẵn được dữ liệu", exc_info=True)


@router.get("/categories")
def categories() -> list[dict]:
    """Danh mục cấp 1 kèm danh mục con và số sản phẩm đang bán."""
    rows = _public(
        """
        SELECT dm.id, dm.ten_danh_muc, dm.danh_muc_cha_id,
               COUNT(c.id) AS so_san_pham
        FROM demo.danh_muc dm
        LEFT JOIN demo.san_pham sp ON sp.danh_muc_id = dm.id AND sp.trang_thai = 'Đang bán'
        LEFT JOIN demo.cua_hang c ON c.id = sp.cua_hang_id AND c.trang_thai = 'Hoạt động'
        GROUP BY dm.id ORDER BY dm.id
        """
    )
    parents = {r["id"]: {**r, "con": []} for r in rows if r["danh_muc_cha_id"] is None}
    for r in rows:
        if r["danh_muc_cha_id"] is not None:
            parent = parents[r["danh_muc_cha_id"]]
            parent["con"].append(r)
            parent["so_san_pham"] += r["so_san_pham"]
    return list(parents.values())


@router.get("/products")
def products(
    q: Optional[str] = Query(None, max_length=100),
    category: Optional[int] = None,
    store: Optional[int] = None,
    min_price: Optional[int] = Query(None, ge=0, le=1_000_000_000),
    max_price: Optional[int] = Query(None, ge=0, le=1_000_000_000),
    min_rating: Optional[float] = Query(None, ge=1, le=5),
    mall: bool = False,
    sale: bool = False,
    ids: Optional[str] = Query(None, pattern=r"^\d{1,9}(,\d{1,9}){0,47}$"),
    sort: Literal["ban_chay", "moi", "gia_tang", "gia_giam", "danh_gia", "giam_gia"] = "ban_chay",
    page: int = Query(1, ge=1, le=500),
    page_size: int = Query(24, ge=1, le=48),
) -> dict:
    where = ["sp.trang_thai = 'Đang bán'", "c.trang_thai = 'Hoạt động'"]
    params: dict[str, Any] = {"limit": page_size, "offset": (page - 1) * page_size}
    if q and q.strip():
        # mọi từ người dùng gõ đều phải có trong tên hoặc thương hiệu, không cần đúng thứ tự
        ten = _UNACCENT.format("sp.ten_san_pham || ' ' || COALESCE(sp.thuong_hieu, '')")
        for i, tu in enumerate(q.split()[:8]):
            where.append(f"strpos({ten}, {_UNACCENT.format(f'%(q{i})s')}) > 0")
            params[f"q{i}"] = tu
    if category is not None:
        where.append("(dm.id = %(category)s OR dm.danh_muc_cha_id = %(category)s)")
        params["category"] = category
    if store is not None:
        where.append("c.id = %(store)s")
        params["store"] = store
    if ids:
        where.append("sp.id = ANY(string_to_array(%(ids)s, ',')::int[])")
        params["ids"] = ids
    if min_price is not None:
        where.append("sp.gia_niem_yet >= %(min_price)s")
        params["min_price"] = min_price
    if max_price is not None:
        where.append("sp.gia_niem_yet <= %(max_price)s")
        params["max_price"] = max_price
    if min_rating is not None:
        where.append("dg.so_sao_tb >= %(min_rating)s")
        params["min_rating"] = min_rating
    if sale:
        where.append("sp.gia_goc IS NOT NULL AND sp.ton_kho > 0")
    if mall:
        where.append("c.loai = 'Mall'")
    rows = _public(
        f"WITH {_STATS} SELECT {_PRODUCT_COLUMNS}, COUNT(*) OVER () AS tong {_PRODUCT_FROM}"
        f" WHERE {' AND '.join(where)} ORDER BY {SORTS[sort]} LIMIT %(limit)s OFFSET %(offset)s",
        params,
    )
    total = rows[0]["tong"] if rows else 0
    for r in rows:
        r.pop("tong")
    return {"items": rows, "total": total, "page": page, "page_size": page_size}


@router.get("/products/{product_id}")
def product_detail(product_id: int) -> dict:
    one_item = {"id": product_id}
    same_kind = "(SELECT id FROM demo.san_pham WHERE danh_muc_id = (SELECT danh_muc_id FROM demo.san_pham WHERE id = %(id)s))"
    rows, stars, reviews, related = _public_many(
        (
            f"WITH {_stats('= %(id)s')} SELECT {_PRODUCT_COLUMNS}, sp.mo_ta, sp.hinh_anh {_PRODUCT_FROM}"
            " WHERE sp.id = %(id)s AND sp.trang_thai <> 'Bị khóa' AND c.trang_thai <> 'Bị khóa'",
            one_item,
        ),
        ("SELECT so_sao, COUNT(*) AS so_luong FROM demo.danh_gia WHERE san_pham_id = %(id)s GROUP BY so_sao", one_item),
        # Chỉ trả mã khách đã che bớt, không trả tên hay thông tin liên hệ.
        (
            """
            SELECT dg.id, dg.so_sao, dg.noi_dung, dg.co_hinh_anh, dg.ngay_danh_gia, dg.phan_hoi, dg.ngay_phan_hoi,
                   left(dg.ma_kh, 2) || '****' || right(dg.ma_kh, 2) AS khach
            FROM demo.danh_gia dg WHERE dg.san_pham_id = %(id)s
            ORDER BY dg.ngay_danh_gia DESC, dg.id DESC LIMIT 20
            """,
            one_item,
        ),
        (
            f"WITH {_stats('IN ' + same_kind)} SELECT {_PRODUCT_COLUMNS} {_PRODUCT_FROM}"
            f" WHERE sp.id IN {same_kind} AND sp.id <> %(id)s AND sp.trang_thai = 'Đang bán' AND c.trang_thai = 'Hoạt động'"
            " ORDER BY da_ban DESC, sp.id LIMIT 6",
            one_item,
        ),
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sản phẩm")
    product = rows[0]
    product["phan_bo_sao"] = {str(r["so_sao"]): r["so_luong"] for r in stars}
    product["danh_gia"] = reviews
    product["lien_quan"] = related
    return product


@router.get("/vouchers")
def vouchers() -> list[dict]:
    """Mã giảm giá còn hạn hôm nay (giờ Việt Nam)."""
    return _public(
        """
        SELECT v.id, v.ma_code, v.loai, v.gia_tri, v.giam_toi_da, v.don_toi_thieu, v.ngay_ket_thuc,
               v.cua_hang_id, c.ten_cua_hang
        FROM demo.ma_giam_gia v LEFT JOIN demo.cua_hang c ON c.id = v.cua_hang_id
        WHERE (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN v.ngay_bat_dau AND v.ngay_ket_thuc AND v.dang_bat
          AND (c.id IS NULL OR c.trang_thai = 'Hoạt động')
          AND (v.so_luot_toi_da IS NULL OR v.so_luot_toi_da >
               (SELECT COUNT(*) FROM demo.don_hang d WHERE d.ma_giam_gia_id = v.id AND d.trang_thai <> 'Đã hủy'))
        ORDER BY v.cua_hang_id NULLS FIRST, v.id LIMIT 60
        """
    )


@router.get("/malls")
def malls() -> list[dict]:
    return _public(
        """
        SELECT c.id, c.ten_cua_hang, c.tinh_thanh,
               COUNT(sp.id) FILTER (WHERE sp.trang_thai = 'Đang bán') AS so_san_pham,
               MODE() WITHIN GROUP (ORDER BY COALESCE(dm.danh_muc_cha_id, dm.id)) AS danh_muc_chinh_id,
               (ARRAY_AGG(sp.hinh_anh[1] ORDER BY sp.id) FILTER (WHERE sp.trang_thai = 'Đang bán'))[1:3] AS anh
        FROM demo.cua_hang c
        LEFT JOIN demo.san_pham sp ON sp.cua_hang_id = c.id
        LEFT JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id
        WHERE c.loai = 'Mall' AND c.trang_thai = 'Hoạt động' GROUP BY c.id ORDER BY c.id
        """
    )


@router.get("/stores/{store_id}")
def store_detail(store_id: int) -> dict:
    rows = _public(
        f"""
        WITH {_stats('IN (SELECT id FROM demo.san_pham WHERE cua_hang_id = %(id)s)')}
        SELECT c.id, c.ma_cua_hang, c.ten_cua_hang, c.tinh_thanh, c.loai, c.ngay_tham_gia, c.trang_thai, c.gioi_thieu, c.anh_dai_dien,
               COUNT(sp.id) FILTER (WHERE sp.trang_thai = 'Đang bán') AS so_san_pham,
               COALESCE(SUM(ban.da_ban), 0) AS da_ban,
               COALESCE(SUM(dg.so_danh_gia), 0) AS so_danh_gia,
               ROUND(SUM(dg.so_sao_tb * dg.so_danh_gia) / NULLIF(SUM(dg.so_danh_gia), 0), 1) AS so_sao_tb
        FROM demo.cua_hang c
        LEFT JOIN demo.san_pham sp ON sp.cua_hang_id = c.id
        LEFT JOIN ban ON ban.san_pham_id = sp.id
        LEFT JOIN dg  ON dg.san_pham_id = sp.id
        WHERE c.id = %(id)s AND c.trang_thai <> 'Bị khóa'
        GROUP BY c.id
        """,
        {"id": store_id},
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Không tìm thấy cửa hàng")
    return rows[0]


@router.get("/my-orders")
def my_orders(user: UserContext = Depends(get_current_user)) -> list[dict]:
    """Đơn hàng của chính khách đang đăng nhập; RLS bảo đảm không lộ đơn của người khác."""
    if not user.ma_kh:
        return []   # tài khoản chưa từng mua hàng
    # Người bán cũng có thể mua hàng ở cửa hàng khác: luôn đọc với tư cách khách.
    ctx = {"role": "khach_hang", "cua_hang_id": "", "ma_kh": user.ma_kh}
    orders, items = _query_many(
        [
          ("""
        SELECT d.id, d.ma_don, d.ngay_dat, d.trang_thai, d.ly_do_huy, d.phuong_thuc_thanh_toan,
               d.tien_hang, d.giam_gia, d.phi_van_chuyen, d.tong_thanh_toan,
               c.id AS cua_hang_id, c.ten_cua_hang,
               vc.don_vi_van_chuyen, vc.ngay_giao_du_kien, vc.ngay_giao_thuc_te
        FROM demo.don_hang d
        JOIN demo.cua_hang c ON c.id = d.cua_hang_id
        LEFT JOIN demo.van_chuyen vc ON vc.don_hang_id = d.id
        ORDER BY d.ngay_dat DESC LIMIT 100
        """, {}),
          ("""
        SELECT ct.don_hang_id, ct.san_pham_id, sp.ten_san_pham, sp.hinh_anh[1] AS anh, ct.so_luong, ct.don_gia,
               ct.thanh_tien, dg.so_sao
        FROM demo.chi_tiet_don_hang ct
        JOIN demo.san_pham sp ON sp.id = ct.san_pham_id
        LEFT JOIN demo.danh_gia dg ON dg.don_hang_id = ct.don_hang_id AND dg.san_pham_id = ct.san_pham_id
        ORDER BY ct.id
        """, {}),
        ],
        ctx,
    )
    by_order: dict[Any, list[dict]] = {}
    for it in items:
        by_order.setdefault(it.pop("don_hang_id"), []).append(it)
    for o in orders:
        o["san_pham"] = by_order.get(o["id"], [])
    return orders
