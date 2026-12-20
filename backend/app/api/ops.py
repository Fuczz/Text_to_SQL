"""Phần dùng chung của seller.py (một cửa hàng) và admin.py (toàn sàn): chi tiết đơn, mã giảm giá, báo cáo, nhật ký.

Tham số `store` là cua_hang_id lấy từ hồ sơ người bán; None nghĩa là admin, không giới hạn cửa hàng.
"""
from __future__ import annotations

import datetime as dt
from typing import Annotated, Any, Literal, Optional

from fastapi import Query, status
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from backend.app.api.market import NOW, err, one, rows
from backend.app.db import many

PAGE_SIZE = 20


def paged(found: list[dict], page: int) -> dict:
    """Mỗi dòng có cột `tong` = count(*) OVER ()."""
    total = found[0]["tong"] if found else 0
    for r in found:
        r.pop("tong")
    return {"items": found, "total": total, "page": page, "page_size": PAGE_SIZE}


def window(page: int) -> dict[str, int]:
    return {"lim": PAGE_SIZE, "off": (page - 1) * PAGE_SIZE}


def log(conn: Connection, user_id: str, action: str, target: str, note: Optional[str] = None) -> None:
    """Ghi nhật ký quản trị trong cùng transaction với thao tác: thao tác hỏng thì dòng này cũng không còn."""
    conn.execute(
        text("INSERT INTO app.nhat_ky_quan_tri (user_id, hanh_dong, doi_tuong, ghi_chu) VALUES (:u, :h, :d, :g)"),
        {"u": user_id, "h": action, "d": target, "g": note},
    )


# ---------------------------------------------------------------- đơn hàng

def order_detail(conn: Connection, order_id: int, store: Optional[int]) -> dict:
    this = {"id": order_id}
    found, items, payments, returns = many(
        conn,
        ("""
        SELECT d.id, d.ma_don, d.ngay_dat, d.trang_thai, d.ly_do_huy, d.phuong_thuc_thanh_toan, d.kenh, d.tien_hang, d.giam_gia,
               d.phi_van_chuyen, d.tong_thanh_toan, d.tinh_thanh_giao, d.ma_kh, d.cua_hang_id, c.ten_cua_hang,
               c.tinh_thanh AS tinh_thanh_gui, v.ma_code AS ma_giam_gia,
               vc.don_vi_van_chuyen, vc.ngay_gui, vc.ngay_giao_du_kien, vc.ngay_giao_thuc_te,
               coalesce(g.nguoi_nhan, k.ho_ten) AS nguoi_nhan, g.so_dien_thoai, g.dia_chi
        FROM demo.don_hang d JOIN demo.khach_hang k ON k.ma_kh = d.ma_kh JOIN demo.cua_hang c ON c.id = d.cua_hang_id
        LEFT JOIN demo.ma_giam_gia v ON v.id = d.ma_giam_gia_id
        LEFT JOIN demo.van_chuyen vc ON vc.don_hang_id = d.id LEFT JOIN app.giao_hang g ON g.don_hang_id = d.id
        WHERE d.id = :id AND (CAST(:c AS int) IS NULL OR d.cua_hang_id = :c)
        """, {**this, "c": store}),
        ("SELECT ct.san_pham_id, sp.ma_sp, sp.ten_san_pham, sp.hinh_anh[1] AS anh, ct.so_luong, ct.don_gia, ct.thanh_tien"
        " FROM demo.chi_tiet_don_hang ct JOIN demo.san_pham sp ON sp.id = ct.san_pham_id WHERE ct.don_hang_id = :id ORDER BY ct.id", this),
        ("SELECT ngay_thanh_toan, so_tien, phuong_thuc, loai FROM demo.thanh_toan WHERE don_hang_id = :id ORDER BY id", this),
        ("SELECT id, ly_do, mo_ta, trang_thai, phan_hoi, created_at, xu_ly_luc FROM app.yeu_cau_tra_hang WHERE don_hang_id = :id", this),
    )
    if not found:   # đơn không có, hoặc của cửa hàng khác: bỏ luôn ba kết quả kia
        raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy đơn hàng")
    return {**found[0], "san_pham": items, "thanh_toan": payments, "tra_hang": returns[0] if returns else None}


RETURN_STATUS = Literal["", "Chờ xử lý", "Chấp nhận", "Từ chối"]


def list_returns(conn: Connection, store: Optional[int], state: str, page: int) -> dict:
    found = rows(
        conn,
        """
        SELECT y.id, y.don_hang_id, y.ly_do, y.mo_ta, y.trang_thai, y.phan_hoi, y.created_at, y.xu_ly_luc, d.ma_don,
               d.tong_thanh_toan, d.cua_hang_id, c.ten_cua_hang, coalesce(g.nguoi_nhan, k.ho_ten) AS nguoi_nhan,
               (SELECT string_agg(sp.ten_san_pham || ' x' || ct.so_luong, ', ' ORDER BY ct.id) FROM demo.chi_tiet_don_hang ct
                  JOIN demo.san_pham sp ON sp.id = ct.san_pham_id WHERE ct.don_hang_id = d.id) AS san_pham,
               count(*) OVER () AS tong
        FROM app.yeu_cau_tra_hang y JOIN demo.don_hang d ON d.id = y.don_hang_id JOIN demo.cua_hang c ON c.id = d.cua_hang_id
        JOIN demo.khach_hang k ON k.ma_kh = d.ma_kh LEFT JOIN app.giao_hang g ON g.don_hang_id = d.id
        WHERE (CAST(:c AS int) IS NULL OR d.cua_hang_id = :c) AND (CAST(:tt AS text) = '' OR y.trang_thai = :tt)
        ORDER BY (y.trang_thai = 'Chờ xử lý') DESC, y.created_at DESC LIMIT :lim OFFSET :off
        """,
        c=store, tt=state, **window(page),
    )
    return paged(found, page)


class ReturnDecision(BaseModel):
    chap_nhan: bool
    phan_hoi: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]] = None


# ---------------------------------------------------------------- mã giảm giá

class VoucherIn(BaseModel):
    ma_code: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z0-9-]{4,20}$")]
    loai: Literal["Phần trăm", "Số tiền"]
    gia_tri: int = Field(gt=0, le=999_999_999)
    giam_toi_da: Optional[int] = Field(None, gt=0, le=999_999_999)
    don_toi_thieu: int = Field(0, ge=0, le=999_999_999)
    ngay_bat_dau: dt.date
    ngay_ket_thuc: dt.date
    so_luot_toi_da: Optional[int] = Field(None, gt=0, le=1_000_000)

    @model_validator(mode="after")
    def sensible(self) -> "VoucherIn":
        if self.ngay_ket_thuc < self.ngay_bat_dau:
            raise ValueError("Ngày kết thúc phải sau ngày bắt đầu")
        if self.loai == "Phần trăm":
            if self.gia_tri > 90:
                raise ValueError("Giảm nhiều nhất 90%")
        else:
            self.giam_toi_da = None
            if self.gia_tri > self.don_toi_thieu:
                raise ValueError("Đơn tối thiểu phải từ bằng số tiền được giảm trở lên")
        return self


VOUCHER_STATE = Literal["", "dang_chay", "sap_toi", "ket_thuc"]


def list_vouchers(conn: Connection, store: Optional[int], q: str, state: str, page: int, platform_only: bool = False) -> dict:
    found = rows(
        conn,
        f"""
        WITH v AS (
          SELECT v.*, c.ten_cua_hang,
                 CASE WHEN NOT v.dang_bat OR v.ngay_ket_thuc < {NOW}::date THEN 'ket_thuc'
                      WHEN v.ngay_bat_dau > {NOW}::date THEN 'sap_toi' ELSE 'dang_chay' END AS tinh_trang
          FROM demo.ma_giam_gia v LEFT JOIN demo.cua_hang c ON c.id = v.cua_hang_id
          WHERE (CAST(:c AS int) IS NULL OR v.cua_hang_id = :c) AND (NOT :san OR v.cua_hang_id IS NULL)
            AND strpos(upper(v.ma_code), upper(:q)) > 0
        )
        SELECT v.id, v.ma_code, v.loai, v.gia_tri, v.giam_toi_da, v.don_toi_thieu, v.ngay_bat_dau, v.ngay_ket_thuc, v.cua_hang_id,
               v.ten_cua_hang, v.dang_bat, v.so_luot_toi_da, v.tinh_trang, count(*) OVER () AS tong,
               (SELECT count(*) FROM demo.don_hang d WHERE d.ma_giam_gia_id = v.id AND d.trang_thai <> 'Đã hủy') AS da_dung,
               (SELECT coalesce(sum(d.giam_gia), 0) FROM demo.don_hang d WHERE d.ma_giam_gia_id = v.id AND d.trang_thai <> 'Đã hủy') AS da_giam
        FROM v WHERE CAST(:tt AS text) = '' OR v.tinh_trang = :tt
        ORDER BY (v.tinh_trang = 'dang_chay') DESC, v.ngay_ket_thuc DESC, v.id DESC LIMIT :lim OFFSET :off
        """,
        c=store, san=platform_only, q=q.strip(), tt=state, **window(page),
    )
    return paged(found, page)


def create_voucher(conn: Connection, body: VoucherIn, store: Optional[int]) -> int:
    try:
        return conn.execute(
            text(
                "INSERT INTO demo.ma_giam_gia (ma_code, loai, gia_tri, giam_toi_da, don_toi_thieu, ngay_bat_dau, ngay_ket_thuc,"
                " so_luot_toi_da, cua_hang_id) VALUES (:ma_code, :loai, :gia_tri, :giam_toi_da, :don_toi_thieu, :ngay_bat_dau,"
                " :ngay_ket_thuc, :so_luot_toi_da, :c) RETURNING id"
            ),
            {**body.model_dump(), "c": store},
        ).scalar_one()
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Mã này đã có người dùng, hãy đặt mã khác") from exc


def _own_voucher(conn: Connection, voucher_id: int, store: Optional[int]) -> dict:
    v = one(conn, "SELECT * FROM demo.ma_giam_gia WHERE id = :id AND (CAST(:c AS int) IS NULL OR cua_hang_id = :c) FOR UPDATE",
            id=voucher_id, c=store)
    if v is None:
        raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy mã giảm giá")
    return v


def update_voucher(conn: Connection, voucher_id: int, body: VoucherIn, store: Optional[int]) -> dict:
    """Mã đã có đơn dùng thì chỉ đổi được hạn kết thúc và số lượt, để đơn cũ không lệch với điều kiện của mã."""
    old = _own_voucher(conn, voucher_id, store)
    last = one(conn, "SELECT max(ngay_dat)::date AS ngay FROM demo.don_hang WHERE ma_giam_gia_id = :id", id=voucher_id)["ngay"]
    if last:
        new = body.model_dump(mode="json")
        if any(new[k] != old[k] for k in ("ma_code", "loai", "gia_tri", "giam_toi_da", "don_toi_thieu", "ngay_bat_dau")):
            raise err(status.HTTP_409_CONFLICT, "Mã đã có đơn sử dụng, chỉ đổi được ngày kết thúc và số lượt")
        if new["ngay_ket_thuc"] < last:
            raise err(status.HTTP_409_CONFLICT, "Ngày kết thúc không được trước đơn gần nhất đã dùng mã. Muốn dừng ngay thì tắt mã.")
    try:
        conn.execute(
            text(
                "UPDATE demo.ma_giam_gia SET ma_code = :ma_code, loai = :loai, gia_tri = :gia_tri, giam_toi_da = :giam_toi_da,"
                " don_toi_thieu = :don_toi_thieu, ngay_bat_dau = :ngay_bat_dau, ngay_ket_thuc = :ngay_ket_thuc,"
                " so_luot_toi_da = :so_luot_toi_da WHERE id = :id"
            ),
            {**body.model_dump(), "id": voucher_id},
        )
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Mã này đã có người dùng, hãy đặt mã khác") from exc
    return old


class SwitchIn(BaseModel):
    bat: bool


def switch_voucher(conn: Connection, voucher_id: int, on: bool, store: Optional[int]) -> dict:
    v = _own_voucher(conn, voucher_id, store)
    conn.execute(text("UPDATE demo.ma_giam_gia SET dang_bat = :b WHERE id = :id"), {"b": on, "id": voucher_id})
    return v


# ---------------------------------------------------------------- báo cáo theo khoảng ngày

def date_range(
    tu: dt.date = Query(description="từ ngày"), den: dt.date = Query(description="đến hết ngày")
) -> tuple[dt.date, dt.date]:
    if den < tu:
        raise err(status.HTTP_400_BAD_REQUEST, "Ngày kết thúc phải sau ngày bắt đầu")
    if (den - tu).days > 731:
        raise err(status.HTTP_400_BAD_REQUEST, "Chỉ xem được tối đa 2 năm mỗi lần")
    return tu, den


def report(conn: Connection, store: Optional[int], span: tuple[dt.date, dt.date]) -> dict[str, Any]:
    """Doanh thu = tiền hàng trừ giảm giá của đơn đã giao, tính theo ngày đặt (cùng quy ước với Semantic Layer)."""
    tu, den = span
    unit = "day" if (den - tu).days <= 62 else "month"
    fmt = "YYYY-MM-DD" if unit == "day" else "YYYY-MM"
    p = {"c": store, "tu": tu, "den": den + dt.timedelta(days=1)}
    scope = "d.ngay_dat >= :tu AND d.ngay_dat < :den AND (CAST(:c AS int) IS NULL OR d.cua_hang_id = :c)"
    money = "coalesce(sum(d.tien_hang - d.giam_gia) FILTER (WHERE d.trang_thai = 'Đã giao'), 0)"
    prev = {"c": store, "tu": tu - (den - tu) - dt.timedelta(days=1), "den": tu}
    total_sql = f"""
        SELECT count(*) AS so_don, count(*) FILTER (WHERE d.trang_thai = 'Đã giao') AS da_giao,
               count(*) FILTER (WHERE d.trang_thai = 'Đã hủy') AS da_huy, count(*) FILTER (WHERE d.trang_thai = 'Trả hàng') AS tra_hang,
               {money} AS doanh_thu, coalesce(sum(d.giam_gia) FILTER (WHERE d.trang_thai = 'Đã giao'), 0) AS giam_gia,
               count(DISTINCT d.ma_kh) AS so_khach
        FROM demo.don_hang d WHERE {scope}"""
    queries: dict[str, tuple[str, dict[str, Any]]] = {
        "tong": (total_sql, p),
        "ky_truoc": (total_sql, prev),
        "theo_moc": (
            f"""
            SELECT to_char(n, '{fmt}') AS moc, count(d.id) AS so_don, {money} AS doanh_thu
            FROM generate_series(date_trunc('{unit}', CAST(:tu AS timestamp)), CAST(:den AS timestamp) - interval '1 day', interval '1 {unit}') n
            LEFT JOIN demo.don_hang d ON date_trunc('{unit}', d.ngay_dat) = n AND {scope}
            GROUP BY n ORDER BY n
            """,
            p,
        ),
        "thanh_toan": (
            f"SELECT d.phuong_thuc_thanh_toan AS ten, count(*) AS so_don, {money} AS doanh_thu FROM demo.don_hang d"
            f" WHERE {scope} GROUP BY 1 ORDER BY 3 DESC",
            p,
        ),
        "tinh_thanh": (
            f"SELECT d.tinh_thanh_giao AS ten, count(*) AS so_don, {money} AS doanh_thu FROM demo.don_hang d"
            f" WHERE {scope} GROUP BY 1 ORDER BY 3 DESC LIMIT 10",
            p,
        ),
        "ly_do_huy": (
            f"SELECT coalesce(d.ly_do_huy, 'Không ghi') AS ten, count(*) AS so_don FROM demo.don_hang d"
            f" WHERE {scope} AND d.trang_thai = 'Đã hủy' GROUP BY 1 ORDER BY 2 DESC",
            p,
        ),
        "san_pham": (
            f"""
            SELECT sp.id, sp.ma_sp, sp.ten_san_pham AS ten, sum(ct.so_luong) AS so_luong, sum(ct.thanh_tien) AS doanh_thu
            FROM demo.chi_tiet_don_hang ct JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.trang_thai = 'Đã giao'
            JOIN demo.san_pham sp ON sp.id = ct.san_pham_id WHERE {scope} GROUP BY sp.id ORDER BY 5 DESC, 1 LIMIT 20
            """,
            p,
        ),
    }
    if store is None:
        queries["cua_hang"] = (
            f"SELECT c.id, c.ten_cua_hang AS ten, count(*) AS so_don, count(*) FILTER (WHERE d.trang_thai = 'Đã hủy') AS da_huy,"
            f" {money} AS doanh_thu FROM demo.don_hang d JOIN demo.cua_hang c ON c.id = d.cua_hang_id WHERE {scope}"
            " GROUP BY c.id ORDER BY 5 DESC, 1",
            p,
        )
        queries["danh_muc"] = (
            f"""
            SELECT coalesce(cha.ten_danh_muc, dm.ten_danh_muc) AS ten, sum(ct.so_luong) AS so_luong, sum(ct.thanh_tien) AS doanh_thu
            FROM demo.chi_tiet_don_hang ct JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.trang_thai = 'Đã giao'
            JOIN demo.san_pham sp ON sp.id = ct.san_pham_id JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id
            LEFT JOIN demo.danh_muc cha ON cha.id = dm.danh_muc_cha_id WHERE {scope} GROUP BY 1 ORDER BY 3 DESC
            """,
            p,
        )
    found = dict(zip(queries, many(conn, *queries.values())))
    return {
        "tu": tu.isoformat(), "den": den.isoformat(), "don_vi": "ngay" if unit == "day" else "thang",
        **found, "tong": found["tong"][0], "ky_truoc": found["ky_truoc"][0],
    }
