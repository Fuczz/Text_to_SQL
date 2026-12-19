"""Mua bán trên Chợ Mây: thao tác GHI của khách và người mở cửa hàng. Màn hình quản lý nằm ở manage.py.

An toàn:
  - SQL ở đây do backend viết sẵn và tham số hóa, chạy bằng app_engine. SQL của AI không bao giờ đi đường này:
    AI vẫn chỉ dùng role readonly_ai, chỉ đọc.
  - Quyền kiểm tra ở SERVER trong từng hàm. Ẩn nút trên giao diện không phải là phân quyền.
  - Giá, phí giao, giảm giá luôn tính lại từ CSDL; không tin con số trình duyệt gửi lên.
  - Thanh toán chỉ là MÔ PHỎNG: ghi một dòng thanh_toan, không có cổng thanh toán hay số thẻ nào.
"""
from __future__ import annotations

from typing import Annotated, Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from ai.types import UserContext
from backend.app.api.shop import clear_cache
from backend.app.auth import get_current_user
from backend.app.db import _json_value, app_engine

router = APIRouter(prefix="/shop", tags=["market"])

NOW = "(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')"
FREESHIP_FROM = 300_000
LY_DO_HUY_KHACH = ["Khách đổi ý", "Đặt nhầm sản phẩm", "Giao quá lâu", "Tìm được giá tốt hơn"]

Ten = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
SoDienThoai = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^0\d{9}$")]


# ---------------------------------------------------------------- tiện ích dùng chung với manage.py

def err(code: int, message: str) -> HTTPException:
    return HTTPException(code, detail=message)


def rows(conn: Connection, sql: str, **params: Any) -> list[dict[str, Any]]:
    return [{k: _json_value(v) for k, v in r.items()} for r in conn.execute(text(sql), params).mappings()]


def one(conn: Connection, sql: str, **params: Any) -> Optional[dict[str, Any]]:
    found = rows(conn, sql, **params)
    return found[0] if found else None


def ensure_customer(conn: Connection, user: UserContext) -> str:
    """Trả mã khách của tài khoản, tạo mới ở lần dùng đầu tiên. Email/SĐT thật không chép vào schema demo."""
    profile = conn.execute(
        text("SELECT full_name, ma_kh FROM app.profiles WHERE user_id = :u FOR UPDATE"), {"u": user.user_id}
    ).mappings().one()
    if profile["ma_kh"]:
        return profile["ma_kh"]
    ma_kh = conn.execute(
        text(
            "INSERT INTO demo.khach_hang (ma_kh, ho_ten, ngay_dang_ky, hang_thanh_vien)"
            f" VALUES ('KH' || lpad(nextval('demo.ma_kh_seq')::text, 6, '0'), :ten, {NOW}::date, 'Đồng') RETURNING ma_kh"
        ),
        {"ten": (profile["full_name"] or "").strip()[:80] or "Khách mới"},
    ).scalar_one()
    conn.execute(text("UPDATE app.profiles SET ma_kh = :m WHERE user_id = :u"), {"m": ma_kh, "u": user.user_id})
    return ma_kh


def require_buyer(user: UserContext = Depends(get_current_user)) -> UserContext:
    """Khách và người bán được mua hàng; tài khoản nội bộ (admin, quản lý) thì không."""
    if user.role not in ("khach_hang", "nguoi_ban"):
        raise err(status.HTTP_403_FORBIDDEN, "Tài khoản quản trị không dùng để mua hàng")
    return user


def shipping_fee(net: int, same_province: bool) -> int:
    if net >= FREESHIP_FROM:
        return 0
    return 15_000 if same_province else 30_000


def voucher_discount(v: dict[str, Any], subtotal: int) -> int:
    """Số tiền được giảm, làm tròn tới nghìn đồng và không vượt tiền hàng."""
    if v["loai"] == "Số tiền":
        value = int(v["gia_tri"])
    else:
        value = round(subtotal * float(v["gia_tri"]) / 100 / 1000) * 1000
        if v["giam_toi_da"] is not None:
            value = min(value, int(v["giam_toi_da"]))
    return min(value, subtotal)


def add_payment(conn: Connection, don_id: int, amount: int, method: str, kind: str) -> None:
    conn.execute(
        text("INSERT INTO demo.thanh_toan (don_hang_id, ngay_thanh_toan, so_tien, phuong_thuc, loai)"
             f" VALUES (:d, {NOW}, :t, :p, :l)"),
        {"d": don_id, "t": amount, "p": method, "l": kind},
    )


def lock_order(conn: Connection, order_id: int, *, ma_kh: Optional[str] = None, store: Optional[int] = None) -> dict:
    """Khóa đơn để đổi trạng thái. Đơn của người khác trả 404 để không lộ là đơn có tồn tại."""
    if (ma_kh is None) == (store is None):
        raise ValueError("phải lọc theo đúng một chủ: khách hoặc cửa hàng")
    d = one(
        conn,
        "SELECT id, ma_kh, cua_hang_id, trang_thai, phuong_thuc_thanh_toan, tong_thanh_toan, tinh_thanh_giao FROM demo.don_hang"
        f" WHERE id = :id AND {'ma_kh = :chu' if ma_kh is not None else 'cua_hang_id = :chu'} FOR UPDATE",
        id=order_id, chu=ma_kh if ma_kh is not None else store,
    )
    if d is None:
        raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy đơn hàng")
    return d


def cancel(conn: Connection, d: dict, reason: str) -> None:
    """Hủy đơn chưa xác nhận: trả hàng về kho, hoàn lại tiền (mô phỏng) nếu đã thanh toán."""
    if d["trang_thai"] != "Chờ xác nhận":
        raise err(status.HTTP_409_CONFLICT, f"Đơn đang ở trạng thái “{d['trang_thai']}”, không hủy được nữa")
    conn.execute(text("UPDATE demo.don_hang SET trang_thai = 'Đã hủy', ly_do_huy = :l WHERE id = :id"),
                 {"l": reason, "id": d["id"]})
    conn.execute(
        text("UPDATE demo.san_pham sp SET ton_kho = ton_kho + ct.so_luong FROM demo.chi_tiet_don_hang ct"
             " WHERE ct.don_hang_id = :id AND sp.id = ct.san_pham_id"),
        {"id": d["id"]},
    )
    paid = conn.execute(text("SELECT COALESCE(SUM(so_tien), 0) FROM demo.thanh_toan WHERE don_hang_id = :id"),
                        {"id": d["id"]}).scalar_one()
    if paid > 0:
        add_payment(conn, d["id"], -int(paid), d["phuong_thuc_thanh_toan"], "Hoàn tiền")


def deliver(conn: Connection, d: dict) -> None:
    if d["trang_thai"] != "Đang giao":
        raise err(status.HTTP_409_CONFLICT, f"Đơn đang ở trạng thái “{d['trang_thai']}”, chưa thể hoàn tất")
    conn.execute(text("UPDATE demo.don_hang SET trang_thai = 'Đã giao' WHERE id = :id"), {"id": d["id"]})
    conn.execute(
        text(f"UPDATE demo.van_chuyen SET ngay_giao_thuc_te = greatest({NOW}::date, ngay_gui) WHERE don_hang_id = :id"),
        {"id": d["id"]},
    )
    if d["phuong_thuc_thanh_toan"] == "COD":
        add_payment(conn, d["id"], int(d["tong_thanh_toan"]), "COD", "Thanh toán")
    conn.execute(   # hạng thành viên theo tổng chi tiêu, cùng mốc với data/seed/seed.py
        text(
            """
            UPDATE demo.khach_hang k SET hang_thanh_vien = CASE WHEN t.tong >= 60000000 THEN 'Kim cương'
              WHEN t.tong >= 25000000 THEN 'Vàng' WHEN t.tong >= 6000000 THEN 'Bạc' ELSE 'Đồng' END
            FROM (SELECT SUM(tien_hang - giam_gia) AS tong FROM demo.don_hang
                  WHERE ma_kh = :m AND trang_thai = 'Đã giao') t
            WHERE k.ma_kh = :m
            """
        ),
        {"m": d["ma_kh"]},
    )


# ---------------------------------------------------------------- tài khoản

class AddressIn(BaseModel):
    nguoi_nhan: Ten
    so_dien_thoai: SoDienThoai
    tinh_thanh: Ten
    dia_chi: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=200)]


def _save_address(conn: Connection, user: UserContext, a: AddressIn) -> None:
    conn.execute(
        text(
            """
            INSERT INTO app.dia_chi (user_id, nguoi_nhan, so_dien_thoai, tinh_thanh, dia_chi)
            VALUES (:u, :nguoi_nhan, :so_dien_thoai, :tinh_thanh, :dia_chi)
            ON CONFLICT (user_id) DO UPDATE SET nguoi_nhan = EXCLUDED.nguoi_nhan, so_dien_thoai = EXCLUDED.so_dien_thoai,
              tinh_thanh = EXCLUDED.tinh_thanh, dia_chi = EXCLUDED.dia_chi, updated_at = now()
            """
        ),
        {"u": user.user_id, **a.model_dump()},
    )


@router.get("/account")
def account(user: UserContext = Depends(get_current_user)) -> dict:
    with app_engine.begin() as conn:
        if user.role == "khach_hang":
            ensure_customer(conn, user)
        info = one(
            conn,
            """
            SELECT p.full_name, p.role, p.cua_hang_id, p.ma_kh, u.email, c.ten_cua_hang, k.hang_thanh_vien, k.ngay_dang_ky
            FROM app.profiles p JOIN auth.users u ON u.id = p.user_id
            LEFT JOIN demo.cua_hang c ON c.id = p.cua_hang_id
            LEFT JOIN demo.khach_hang k ON k.ma_kh = p.ma_kh
            WHERE p.user_id = :u
            """,
            u=user.user_id,
        )
        info["dia_chi"] = one(
            conn, "SELECT nguoi_nhan, so_dien_thoai, tinh_thanh, dia_chi FROM app.dia_chi WHERE user_id = :u", u=user.user_id
        )
        info["don_mo_cua_hang"] = one(
            conn,
            "SELECT ten_cua_hang, tinh_thanh, gioi_thieu, trang_thai, ly_do, created_at FROM app.don_mo_cua_hang"
            " WHERE user_id = :u ORDER BY created_at DESC LIMIT 1",
            u=user.user_id,
        )
    return info


class AccountIn(BaseModel):
    full_name: Ten
    dia_chi: Optional[AddressIn] = None


@router.put("/account")
def update_account(body: AccountIn, user: UserContext = Depends(get_current_user)) -> dict:
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.profiles SET full_name = :n WHERE user_id = :u"),
                     {"n": body.full_name, "u": user.user_id})
        if user.role == "khach_hang":
            ma_kh = ensure_customer(conn, user)
            conn.execute(
                text("UPDATE demo.khach_hang SET ho_ten = :n, tinh_thanh = COALESCE(:t, tinh_thanh) WHERE ma_kh = :m"),
                {"n": body.full_name, "t": body.dia_chi.tinh_thanh if body.dia_chi else None, "m": ma_kh},
            )
        if body.dia_chi:
            _save_address(conn, user, body.dia_chi)
    return account(user)


# ---------------------------------------------------------------- đặt hàng

class CartLine(BaseModel):
    san_pham_id: int
    so_luong: int = Field(ge=1, le=99)


class QuoteIn(BaseModel):
    items: list[CartLine] = Field(min_length=1, max_length=50)
    ma_giam_gia: dict[int, str] = Field(default_factory=dict, description="cua_hang_id → mã giảm giá")
    tinh_thanh: Optional[str] = None

    @model_validator(mode="after")
    def no_duplicate(self) -> "QuoteIn":
        if len({i.san_pham_id for i in self.items}) != len(self.items):
            raise ValueError("Mỗi sản phẩm chỉ xuất hiện một lần trong giỏ")
        return self


class OrderIn(QuoteIn):
    phuong_thuc: Literal["COD", "Ví điện tử", "Thẻ", "Chuyển khoản"]
    giao_toi: AddressIn


def _price_cart(conn: Connection, body: QuoteIn, tinh: Optional[str], own_store: Optional[int], lock: bool) -> list[dict]:
    """Chia giỏ theo cửa hàng và tính tiền từ CSDL. lock=True giữ khóa dòng sản phẩm để không bán quá tồn kho."""
    want = {i.san_pham_id: i.so_luong for i in body.items}
    products = rows(
        conn,
        "SELECT sp.id, sp.ten_san_pham, sp.gia_niem_yet, sp.ton_kho, sp.trang_thai, sp.cua_hang_id, sp.hinh_anh[1] AS anh,"
        " c.ten_cua_hang, c.loai AS loai_cua_hang, c.tinh_thanh FROM demo.san_pham sp"
        " JOIN demo.cua_hang c ON c.id = sp.cua_hang_id WHERE sp.id = ANY(:ids) ORDER BY sp.id"
        + (" FOR UPDATE OF sp" if lock else ""),
        ids=list(want),
    )
    if len(products) != len(want):
        raise err(status.HTTP_409_CONFLICT, "Có sản phẩm không còn tồn tại. Hãy xóa khỏi giỏ rồi thử lại.")
    groups: dict[int, dict] = {}
    for p in products:
        sl = want[p["id"]]
        if p["trang_thai"] != "Đang bán":
            raise err(status.HTTP_409_CONFLICT, f"“{p['ten_san_pham']}” đã ngừng bán")
        if p["ton_kho"] < sl:
            raise err(status.HTTP_409_CONFLICT, f"“{p['ten_san_pham']}” chỉ còn {p['ton_kho']} sản phẩm")
        if p["cua_hang_id"] == own_store:
            raise err(status.HTTP_409_CONFLICT, f"“{p['ten_san_pham']}” là hàng của chính cửa hàng bạn")
        g = groups.setdefault(p["cua_hang_id"], {
            "cua_hang_id": p["cua_hang_id"], "ten_cua_hang": p["ten_cua_hang"], "loai_cua_hang": p["loai_cua_hang"],
            "tinh_thanh": p["tinh_thanh"], "san_pham": [], "tien_hang": 0,
        })
        gia = int(p["gia_niem_yet"])
        g["san_pham"].append({"san_pham_id": p["id"], "ten_san_pham": p["ten_san_pham"], "anh": p["anh"],
                              "so_luong": sl, "don_gia": gia, "thanh_tien": gia * sl})
        g["tien_hang"] += gia * sl
    codes = {k: v.strip().upper() for k, v in body.ma_giam_gia.items() if v.strip()}
    if set(codes) - set(groups):
        raise err(status.HTTP_400_BAD_REQUEST, "Có mã giảm giá cho cửa hàng không nằm trong đơn")
    for g in groups.values():
        g |= {"ma_giam_gia_id": None, "ma_giam_gia": None, "giam_gia": 0, "loi_ma": None}
        code = codes.get(g["cua_hang_id"])
        if code:
            v = one(
                conn,
                "SELECT id, ma_code, loai, gia_tri, giam_toi_da, don_toi_thieu, cua_hang_id FROM demo.ma_giam_gia"
                f" WHERE upper(ma_code) = :c AND {NOW}::date BETWEEN ngay_bat_dau AND ngay_ket_thuc",
                c=code,
            )
            if v is None:
                g["loi_ma"] = f"Mã {code} không tồn tại hoặc đã hết hạn"
            elif v["cua_hang_id"] not in (None, g["cua_hang_id"]):
                g["loi_ma"] = f"Mã {code} của cửa hàng khác"
            elif g["tien_hang"] < v["don_toi_thieu"]:
                g["loi_ma"] = f"Mã {code} cần đơn từ {int(v['don_toi_thieu']):,}đ".replace(",", ".")
            else:
                g |= {"ma_giam_gia_id": v["id"], "ma_giam_gia": v["ma_code"],
                      "giam_gia": voucher_discount(v, g["tien_hang"])}
        g["phi_van_chuyen"] = shipping_fee(g["tien_hang"] - g["giam_gia"], bool(tinh) and tinh == g["tinh_thanh"])
        g["tong_thanh_toan"] = g["tien_hang"] - g["giam_gia"] + g["phi_van_chuyen"]
    return list(groups.values())


@router.post("/quote")
def quote(body: QuoteIn, user: UserContext = Depends(require_buyer)) -> dict:
    """Tính thử tiền trước khi đặt, cùng công thức với lúc đặt thật."""
    with app_engine.connect() as conn:
        groups = _price_cart(conn, body, body.tinh_thanh, user.cua_hang_id, lock=False)
    return {"cua_hang": groups, "tong": sum(g["tong_thanh_toan"] for g in groups)}


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def place_order(body: OrderIn, user: UserContext = Depends(require_buyer)) -> dict:
    """Mỗi cửa hàng trong giỏ thành một đơn. Lỗi ở bất kỳ đơn nào thì không đơn nào được tạo."""
    created = []
    with app_engine.begin() as conn:
        ma_kh = ensure_customer(conn, user)
        for g in _price_cart(conn, body, body.giao_toi.tinh_thanh, user.cua_hang_id, lock=True):
            if g["loi_ma"]:
                raise err(status.HTTP_409_CONFLICT, g["loi_ma"])
            don = conn.execute(
                text(
                    f"""
                    WITH moi AS (SELECT nextval(pg_get_serial_sequence('demo.don_hang', 'id')) AS id)
                    INSERT INTO demo.don_hang (id, ma_don, ma_kh, cua_hang_id, ngay_dat, trang_thai, phuong_thuc_thanh_toan,
                      kenh, ma_giam_gia_id, tien_hang, giam_gia, phi_van_chuyen, tong_thanh_toan, tinh_thanh_giao)
                    SELECT id, 'DH' || to_char({NOW}, 'YYMMDD') || lpad(id::text, 6, '0'), :ma_kh, :ch, {NOW},
                      'Chờ xác nhận', :pttt, 'Web', :mgg, :th, :gg, :pvc, :tong, :tinh
                    FROM moi RETURNING id, ma_don
                    """
                ),
                {"ma_kh": ma_kh, "ch": g["cua_hang_id"], "pttt": body.phuong_thuc, "mgg": g["ma_giam_gia_id"],
                 "th": g["tien_hang"], "gg": g["giam_gia"], "pvc": g["phi_van_chuyen"], "tong": g["tong_thanh_toan"],
                 "tinh": body.giao_toi.tinh_thanh},
            ).mappings().one()
            for p in g["san_pham"]:
                conn.execute(
                    text("INSERT INTO demo.chi_tiet_don_hang (don_hang_id, san_pham_id, so_luong, don_gia, thanh_tien)"
                         " VALUES (:d, :sp, :sl, :gia, :tt)"),
                    {"d": don["id"], "sp": p["san_pham_id"], "sl": p["so_luong"], "gia": p["don_gia"], "tt": p["thanh_tien"]},
                )
                conn.execute(text("UPDATE demo.san_pham SET ton_kho = ton_kho - :sl WHERE id = :sp"),
                             {"sl": p["so_luong"], "sp": p["san_pham_id"]})
            conn.execute(
                text("INSERT INTO app.giao_hang (don_hang_id, nguoi_nhan, so_dien_thoai, dia_chi) VALUES (:d, :n, :s, :a)"),
                {"d": don["id"], "n": body.giao_toi.nguoi_nhan, "s": body.giao_toi.so_dien_thoai,
                 "a": f"{body.giao_toi.dia_chi}, {body.giao_toi.tinh_thanh}"},
            )
            if body.phuong_thuc != "COD":   # mô phỏng: coi như đã trả tiền ngay
                add_payment(conn, don["id"], g["tong_thanh_toan"], body.phuong_thuc, "Thanh toán")
            created.append({"id": don["id"], "ma_don": don["ma_don"], "ten_cua_hang": g["ten_cua_hang"],
                            "tong_thanh_toan": g["tong_thanh_toan"]})
        _save_address(conn, user, body.giao_toi)
    clear_cache()
    return {"don_hang": created, "tong": sum(d["tong_thanh_toan"] for d in created)}


class CancelIn(BaseModel):
    ly_do: str


@router.post("/orders/{order_id}/cancel")
def cancel_order(order_id: int, body: CancelIn, user: UserContext = Depends(require_buyer)) -> dict:
    if body.ly_do not in LY_DO_HUY_KHACH:
        raise err(status.HTTP_400_BAD_REQUEST, "Lý do hủy không hợp lệ")
    with app_engine.begin() as conn:
        cancel(conn, lock_order(conn, order_id, ma_kh=user.ma_kh or ""), body.ly_do)
    clear_cache()
    return {"status": "ok"}


@router.post("/orders/{order_id}/received")
def order_received(order_id: int, user: UserContext = Depends(require_buyer)) -> dict:
    with app_engine.begin() as conn:
        deliver(conn, lock_order(conn, order_id, ma_kh=user.ma_kh or ""))
    clear_cache()
    return {"status": "ok"}


class ReviewIn(BaseModel):
    don_hang_id: int
    san_pham_id: int
    so_sao: int = Field(ge=1, le=5)
    noi_dung: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


@router.post("/reviews", status_code=status.HTTP_201_CREATED)
def review(body: ReviewIn, user: UserContext = Depends(require_buyer)) -> dict:
    try:
        with app_engine.begin() as conn:
            d = lock_order(conn, body.don_hang_id, ma_kh=user.ma_kh or "")
            if d["trang_thai"] != "Đã giao":
                raise err(status.HTTP_409_CONFLICT, "Chỉ đánh giá được khi đơn đã giao")
            if not one(conn, "SELECT 1 AS co FROM demo.chi_tiet_don_hang WHERE don_hang_id = :d AND san_pham_id = :s",
                       d=body.don_hang_id, s=body.san_pham_id):
                raise err(status.HTTP_404_NOT_FOUND, "Sản phẩm không có trong đơn này")
            conn.execute(
                text("INSERT INTO demo.danh_gia (don_hang_id, san_pham_id, ma_kh, so_sao, noi_dung, ngay_danh_gia)"
                     f" VALUES (:d, :s, :m, :sao, :nd, {NOW}::date)"),
                {"d": body.don_hang_id, "s": body.san_pham_id, "m": user.ma_kh, "sao": body.so_sao,
                 "nd": body.noi_dung or None},
            )
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Bạn đã đánh giá sản phẩm này rồi") from exc
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- xin mở cửa hàng

class StoreApplicationIn(BaseModel):
    ten_cua_hang: Ten
    tinh_thanh: Ten
    gioi_thieu: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=500)]


@router.post("/seller-application", status_code=status.HTTP_201_CREATED)
def apply_for_store(body: StoreApplicationIn, user: UserContext = Depends(get_current_user)) -> dict:
    if user.role != "khach_hang":
        raise err(status.HTTP_403_FORBIDDEN, "Chỉ tài khoản khách hàng mới gửi được đơn mở cửa hàng")
    try:
        with app_engine.begin() as conn:
            if one(conn, "SELECT 1 AS co FROM demo.cua_hang WHERE lower(ten_cua_hang) = lower(:t)", t=body.ten_cua_hang):
                raise err(status.HTTP_409_CONFLICT, "Tên cửa hàng đã có người dùng")
            conn.execute(
                text("INSERT INTO app.don_mo_cua_hang (user_id, ten_cua_hang, tinh_thanh, gioi_thieu)"
                     " VALUES (:u, :t, :tt, :g)"),
                {"u": user.user_id, "t": body.ten_cua_hang, "tt": body.tinh_thanh, "g": body.gioi_thieu},
            )
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Bạn đã có một đơn đang chờ duyệt") from exc
    return {"status": "ok"}
