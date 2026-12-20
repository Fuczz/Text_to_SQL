"""Màn hình quản lý của Chợ Mây theo vai trò. Quy tắc an toàn chung: xem đầu file market.py.

  - nguoi_ban: sản phẩm và đơn hàng của ĐÚNG cửa hàng mình (cua_hang_id lấy từ hồ sơ, không nhận từ trình duyệt)
  - quan_ly:   số liệu tổng hợp toàn sàn, không có thông tin cá nhân của khách
  - admin:     mọi thứ quan_ly thấy, cộng duyệt đơn mở cửa hàng và đổi vai trò tài khoản
"""
from __future__ import annotations

import uuid
from typing import Annotated, Literal, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from ai.types import UserContext
from backend.app.api.market import NOW, cancel, deliver, err, lock_order, one, rows
from backend.app.api.ops import log
from backend.app.api.shop import clear_cache
from backend.app.auth import forget_profiles, get_current_user, require_admin
from backend.app.db import app_engine, many, quick

router = APIRouter(tags=["manage"])
LY_DO_HUY_SHOP = ["Hết hàng", "Không liên hệ được khách", "Sai giá niêm yết"]
PAGE_SIZE = 20
ROLE_NAME = {"admin": "Admin", "quan_ly": "Quản lý sàn", "nguoi_ban": "Người bán", "khach_hang": "Khách hàng"}


def require_seller(user: UserContext = Depends(get_current_user)) -> UserContext:
    if user.role != "nguoi_ban" or user.cua_hang_id is None:
        raise err(status.HTTP_403_FORBIDDEN, "Chỉ người bán đã được duyệt mới dùng được Kênh người bán")
    return user


def require_manager(user: UserContext = Depends(get_current_user)) -> UserContext:
    if user.role not in ("admin", "quan_ly"):
        raise err(status.HTTP_403_FORBIDDEN, "Chỉ quản lý sàn mới xem được trang này")
    return user


def _page(found: list[dict], page: int) -> dict:
    total = found[0]["tong"] if found else 0
    for r in found:
        r.pop("tong")
    return {"items": found, "total": total, "page": page, "page_size": PAGE_SIZE}


# ---------------------------------------------------------------- kênh người bán

@router.get("/seller/summary")
def seller_summary(user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        mine = {"c": user.cua_hang_id}
        found, by_month, by_day, best, low = many(
            conn,
            (
            f"""
            SELECT c.id, c.ten_cua_hang, c.loai, c.tinh_thanh, c.trang_thai, c.ly_do_khoa,
              (SELECT count(*) FROM app.yeu_cau_tra_hang y JOIN demo.don_hang d ON d.id = y.don_hang_id
                 WHERE d.cua_hang_id = c.id AND y.trang_thai = 'Chờ xử lý') AS tra_hang_cho,
              (SELECT count(*) FROM demo.danh_gia dg JOIN demo.san_pham sp ON sp.id = dg.san_pham_id
                 WHERE sp.cua_hang_id = c.id AND NOT dg.an AND dg.phan_hoi IS NULL AND dg.ngay_danh_gia >= {NOW}::date - 30) AS cho_tra_loi,
              (SELECT count(*) FROM demo.don_hang WHERE cua_hang_id = c.id AND trang_thai = 'Chờ xác nhận') AS cho_xac_nhan,
              (SELECT count(*) FROM demo.don_hang WHERE cua_hang_id = c.id AND trang_thai = 'Đang giao') AS dang_giao,
              (SELECT count(*) FROM demo.san_pham WHERE cua_hang_id = c.id AND trang_thai = 'Đang bán') AS dang_ban,
              (SELECT count(*) FROM demo.san_pham WHERE cua_hang_id = c.id AND trang_thai = 'Đang bán'
                 AND ton_kho < 10) AS sap_het,
              (SELECT coalesce(sum(tien_hang - giam_gia), 0) FROM demo.don_hang WHERE cua_hang_id = c.id
                 AND trang_thai = 'Đã giao' AND ngay_dat >= date_trunc('month', {NOW})) AS doanh_thu_thang,
              (SELECT coalesce(sum(tien_hang - giam_gia), 0) FROM demo.don_hang WHERE cua_hang_id = c.id
                 AND trang_thai = 'Đã giao' AND ngay_dat >= date_trunc('month', {NOW}) - interval '1 month'
                 AND ngay_dat < {NOW} - interval '1 month') AS doanh_thu_cung_ky,
              (SELECT round(avg(dg.so_sao), 1) FROM demo.danh_gia dg JOIN demo.san_pham sp ON sp.id = dg.san_pham_id
                 WHERE sp.cua_hang_id = c.id AND NOT dg.an) AS so_sao_tb
            FROM demo.cua_hang c WHERE c.id = :c
            """,
            mine),
            (
            "SELECT thang, so_don, doanh_thu FROM demo.v_doanh_thu_theo_cua_hang WHERE cua_hang_id = :c"
            f" AND thang > to_char({NOW} - interval '12 months', 'YYYY-MM') ORDER BY thang",
            mine),
            (
            f"""
            SELECT to_char(n, 'YYYY-MM-DD') AS ngay, count(d.id) AS so_don, coalesce(sum(d.tien_hang - d.giam_gia), 0) AS doanh_thu
            FROM generate_series({NOW}::date - 29, {NOW}::date, interval '1 day') n
            LEFT JOIN demo.don_hang d ON d.cua_hang_id = :c AND d.trang_thai = 'Đã giao'
              AND d.ngay_dat >= n AND d.ngay_dat < n + interval '1 day'
            GROUP BY n ORDER BY n
            """,
            mine),
            (
            f"""
            SELECT sp.id, sp.ten_san_pham, sp.hinh_anh[1] AS anh, sum(ct.so_luong) AS da_ban, sum(ct.thanh_tien) AS doanh_thu
            FROM demo.chi_tiet_don_hang ct JOIN demo.san_pham sp ON sp.id = ct.san_pham_id
            JOIN demo.don_hang d ON d.id = ct.don_hang_id AND d.trang_thai = 'Đã giao' AND d.ngay_dat >= {NOW}::date - 29
            WHERE d.cua_hang_id = :c GROUP BY sp.id ORDER BY da_ban DESC, sp.id LIMIT 5
            """,
            mine),
            (
            "SELECT id, ten_san_pham, hinh_anh[1] AS anh, ton_kho FROM demo.san_pham WHERE cua_hang_id = :c"
            " AND trang_thai = 'Đang bán' AND ton_kho < 10 ORDER BY ton_kho, id LIMIT 5",
            mine),
        )
    return {**found[0], "theo_thang": by_month, "theo_ngay": by_day, "ban_chay": best, "can_nhap": low}


@router.get("/seller/orders")
def seller_orders(
    trang_thai: Optional[str] = None,
    q: str = Query("", max_length=100),
    page: int = Query(1, ge=1, le=1000),
    user: UserContext = Depends(require_seller),
) -> dict:
    with quick(app_engine) as conn:
        orders = rows(
            conn,
            """
            SELECT d.id, d.ma_don, d.ngay_dat, d.trang_thai, d.ly_do_huy, d.phuong_thuc_thanh_toan, d.tien_hang, d.giam_gia,
                   d.phi_van_chuyen, d.tong_thanh_toan, d.tinh_thanh_giao, vc.don_vi_van_chuyen, vc.ngay_giao_du_kien,
                   coalesce(g.nguoi_nhan, k.ho_ten) AS nguoi_nhan, g.so_dien_thoai, g.dia_chi, count(*) OVER () AS tong
            FROM demo.don_hang d JOIN demo.khach_hang k ON k.ma_kh = d.ma_kh
            LEFT JOIN demo.van_chuyen vc ON vc.don_hang_id = d.id
            LEFT JOIN app.giao_hang g ON g.don_hang_id = d.id
            WHERE d.cua_hang_id = :c AND (CAST(:tt AS text) IS NULL OR d.trang_thai = :tt)
              AND strpos(lower(d.ma_don || ' ' || coalesce(g.nguoi_nhan, k.ho_ten)), lower(:q)) > 0
            ORDER BY d.ngay_dat DESC LIMIT :lim OFFSET :off
            """,
            c=user.cua_hang_id, tt=trang_thai, q=q.strip(), lim=PAGE_SIZE, off=(page - 1) * PAGE_SIZE,
        )
        items = rows(
            conn,
            "SELECT ct.don_hang_id, ct.san_pham_id, sp.ten_san_pham, sp.hinh_anh[1] AS anh, ct.so_luong, ct.don_gia"
            " FROM demo.chi_tiet_don_hang ct JOIN demo.san_pham sp ON sp.id = ct.san_pham_id"
            " WHERE ct.don_hang_id = ANY(:ids) ORDER BY ct.id",
            ids=[o["id"] for o in orders],
        )
    for o in orders:
        o["san_pham"] = [i for i in items if i["don_hang_id"] == o["id"]]
    return _page(orders, page)


class OrderActionIn(BaseModel):
    hanh_dong: Literal["xac_nhan", "da_giao", "huy"]
    don_vi_van_chuyen: Literal["Giao Nhanh Việt", "Tốc Hành 24h", "Phương Nam Express", "Sao Mai Logistics"] = "Giao Nhanh Việt"
    ly_do: Optional[str] = None


@router.post("/seller/orders/{order_id}")
def seller_order_action(order_id: int, body: OrderActionIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        d = lock_order(conn, order_id, store=user.cua_hang_id)
        if body.hanh_dong == "xac_nhan":
            if d["trang_thai"] != "Chờ xác nhận":
                raise err(status.HTTP_409_CONFLICT, f"Đơn đang ở trạng thái “{d['trang_thai']}”")
            conn.execute(text("UPDATE demo.don_hang SET trang_thai = 'Đang giao' WHERE id = :id"), {"id": order_id})
            conn.execute(
                text("INSERT INTO demo.van_chuyen (don_hang_id, don_vi_van_chuyen, ngay_gui, ngay_giao_du_kien)"
                     f" SELECT :id, :dv, {NOW}::date, {NOW}::date + CASE WHEN c.tinh_thanh = :tinh THEN 2 ELSE 4 END"
                     " FROM demo.cua_hang c WHERE c.id = :c"),
                {"id": order_id, "dv": body.don_vi_van_chuyen, "tinh": d["tinh_thanh_giao"], "c": user.cua_hang_id},
            )
        elif body.hanh_dong == "da_giao":
            deliver(conn, d)
        else:
            if body.ly_do not in LY_DO_HUY_SHOP:
                raise err(status.HTTP_400_BAD_REQUEST, "Hãy chọn lý do hủy đơn")
            cancel(conn, d, body.ly_do)
    clear_cache()
    return {"status": "ok"}


class ProductIn(BaseModel):
    ten_san_pham: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=150)]
    danh_muc_id: int
    gia_niem_yet: int = Field(ge=1_000, le=999_999_999)
    gia_goc: Optional[int] = Field(None, le=999_999_999)
    ton_kho: int = Field(ge=0, le=1_000_000)
    thuong_hieu: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)]] = None
    mo_ta: Annotated[str, StringConstraints(strip_whitespace=True, max_length=3000)] = ""
    hinh_anh: list[Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)]] = Field(min_length=1, max_length=8)
    trang_thai: Literal["Đang bán", "Ngừng bán"] = "Đang bán"

    @field_validator("hinh_anh")
    @classmethod
    def https_only(cls, urls: list[str]) -> list[str]:
        for u in urls:
            parts = urlsplit(u)
            if parts.scheme != "https" or not parts.hostname or any(c in u for c in ' "<>\\'):
                raise ValueError("Link ảnh phải bắt đầu bằng https://")
        return urls

    @model_validator(mode="after")
    def real_discount(self) -> "ProductIn":
        if self.gia_goc is not None and self.gia_goc <= self.gia_niem_yet:
            raise ValueError("Giá gốc phải lớn hơn giá bán, hoặc để trống")
        self.thuong_hieu = self.thuong_hieu or None
        return self


@router.get("/seller/products")
def seller_products(
    q: str = Query("", max_length=100),
    loc: Literal["", "dang_ban", "sap_het", "ngung_ban"] = "",
    page: int = Query(1, ge=1, le=1000),
    user: UserContext = Depends(require_seller),
) -> dict:
    with quick(app_engine) as conn:
        found = rows(
            conn,
            """
            SELECT sp.id, sp.ma_sp, sp.ten_san_pham, sp.danh_muc_id, dm.ten_danh_muc, sp.gia_niem_yet, sp.gia_goc, sp.ton_kho,
                   sp.thuong_hieu, sp.mo_ta, sp.hinh_anh, sp.trang_thai, sp.ly_do_khoa, sp.ngay_dang, count(*) OVER () AS tong,
                   (SELECT coalesce(sum(ct.so_luong), 0) FROM demo.chi_tiet_don_hang ct JOIN demo.don_hang d
                      ON d.id = ct.don_hang_id AND d.trang_thai = 'Đã giao' WHERE ct.san_pham_id = sp.id) AS da_ban
            FROM demo.san_pham sp JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id
            WHERE sp.cua_hang_id = :c AND strpos(lower(sp.ten_san_pham || ' ' || sp.ma_sp), lower(:q)) > 0
              AND (CAST(:loc AS text) = '' OR CASE WHEN :loc = 'ngung_ban' THEN sp.trang_thai <> 'Đang bán' ELSE sp.trang_thai = 'Đang bán' END)
              AND (CAST(:loc AS text) <> 'sap_het' OR sp.ton_kho < 10)
            ORDER BY sp.id DESC LIMIT :lim OFFSET :off
            """,
            c=user.cua_hang_id, q=q.strip(), loc=loc, lim=PAGE_SIZE, off=(page - 1) * PAGE_SIZE,
        )
    return _page(found, page)


def _check_category(conn: Connection, category_id: int) -> None:
    if not one(conn, "SELECT 1 AS co FROM demo.danh_muc WHERE id = :id AND danh_muc_cha_id IS NOT NULL", id=category_id):
        raise err(status.HTTP_400_BAD_REQUEST, "Hãy chọn danh mục con")


@router.post("/seller/products", status_code=status.HTTP_201_CREATED)
def create_product(body: ProductIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        _check_category(conn, body.danh_muc_id)
        new_id = conn.execute(
            text(
                f"""
                WITH moi AS (SELECT nextval(pg_get_serial_sequence('demo.san_pham', 'id')) AS id)
                INSERT INTO demo.san_pham (id, ma_sp, ten_san_pham, danh_muc_id, cua_hang_id, gia_niem_yet, gia_goc, ton_kho,
                  thuong_hieu, mo_ta, hinh_anh, trang_thai, ngay_dang)
                SELECT id, 'SP' || lpad(id::text, 5, '0'), :ten_san_pham, :danh_muc_id, :c, :gia_niem_yet, :gia_goc, :ton_kho,
                  :thuong_hieu, :mo_ta, :hinh_anh, :trang_thai, {NOW}::date FROM moi RETURNING id
                """
            ),
            {**body.model_dump(), "c": user.cua_hang_id},
        ).scalar_one()
    clear_cache()
    return {"id": new_id}


@router.put("/seller/products/{product_id}")
def update_product(product_id: int, body: ProductIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        _check_category(conn, body.danh_muc_id)
        changed = conn.execute(
            text(
                """
                UPDATE demo.san_pham SET ten_san_pham = :ten_san_pham, danh_muc_id = :danh_muc_id, gia_niem_yet = :gia_niem_yet,
                  gia_goc = :gia_goc, ton_kho = :ton_kho, thuong_hieu = :thuong_hieu, mo_ta = :mo_ta, hinh_anh = :hinh_anh,
                  trang_thai = :trang_thai
                WHERE id = :id AND cua_hang_id = :c AND trang_thai <> 'Bị khóa'
                """
            ),
            {**body.model_dump(), "id": product_id, "c": user.cua_hang_id},
        ).rowcount
        if changed == 0:
            if one(conn, "SELECT 1 AS co FROM demo.san_pham WHERE id = :id AND cua_hang_id = :c", id=product_id, c=user.cua_hang_id):
                raise err(status.HTTP_409_CONFLICT, "Sản phẩm đang bị sàn khóa, liên hệ quản trị để được mở lại")
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy sản phẩm trong cửa hàng của bạn")
    clear_cache()
    return {"id": product_id}


# ---------------------------------------------------------------- quản lý sàn (chỉ số liệu tổng hợp)

@router.get("/manage/overview")
def overview(_: UserContext = Depends(require_manager)) -> dict:
    with quick(app_engine) as conn:
        queries = {
            "theo_thang": (
                "SELECT thang, so_don, so_don_huy, so_don_tra, doanh_thu, so_khach_mua FROM demo.v_doanh_thu_theo_thang"
                " ORDER BY thang DESC LIMIT 12",
                {},
            ),
            "trang_thai": (
                f"SELECT trang_thai, count(*) AS so_don FROM demo.don_hang WHERE ngay_dat >= {NOW} - interval '30 days'"
                " GROUP BY 1 ORDER BY 2 DESC",
                {},
            ),
            "cua_hang": (
                "SELECT cua_hang_id, ten_cua_hang, loai, sum(so_don) AS so_don, sum(so_don_huy) AS so_don_huy,"
                " sum(doanh_thu) AS doanh_thu FROM demo.v_doanh_thu_theo_cua_hang"
                f" WHERE thang >= to_char({NOW} - interval '2 months', 'YYYY-MM') GROUP BY 1, 2, 3 ORDER BY 6 DESC LIMIT 10",
                {},
            ),
            "danh_muc": (
                "SELECT danh_muc_cap_1 AS ten, sum(so_luong_ban) AS so_luong, sum(doanh_thu_truoc_giam_gia) AS doanh_thu"
                f" FROM demo.v_doanh_thu_theo_danh_muc WHERE thang >= to_char({NOW} - interval '2 months', 'YYYY-MM')"
                " GROUP BY 1 ORDER BY 3 DESC",
                {},
            ),
        }
        found = dict(zip(queries, many(conn, *queries.values())))
    return {**found, "theo_thang": found["theo_thang"][::-1]}


# ---------------------------------------------------------------- admin

@router.get("/admin/applications")
def list_applications(_: UserContext = Depends(require_admin)) -> list[dict]:
    with quick(app_engine) as conn:
        return rows(
            conn,
            "SELECT a.id, a.ten_cua_hang, a.tinh_thanh, a.gioi_thieu, a.trang_thai, a.ly_do, a.created_at, p.full_name, u.email"
            " FROM app.don_mo_cua_hang a JOIN app.profiles p ON p.user_id = a.user_id JOIN auth.users u ON u.id = a.user_id"
            " ORDER BY (a.trang_thai = 'Chờ duyệt') DESC, a.created_at DESC LIMIT 100",
        )


class ApplicationDecision(BaseModel):
    duyet: bool
    ly_do: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]] = None


@router.post("/admin/applications/{application_id}")
def decide_application(
    application_id: uuid.UUID, body: ApplicationDecision, admin: UserContext = Depends(require_admin)
) -> dict:
    if not body.duyet and not body.ly_do:
        raise err(status.HTTP_400_BAD_REQUEST, "Hãy ghi lý do từ chối để người nộp đơn biết")
    store_id = None
    try:
        with app_engine.begin() as conn:
            a = one(
                conn,
                "SELECT a.user_id, a.ten_cua_hang, a.tinh_thanh, a.trang_thai, p.role FROM app.don_mo_cua_hang a"
                " JOIN app.profiles p ON p.user_id = a.user_id WHERE a.id = :id FOR UPDATE",
                id=application_id,
            )
            if a is None:
                raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy đơn")
            if a["trang_thai"] != "Chờ duyệt":
                raise err(status.HTTP_409_CONFLICT, f"Đơn này đã được xử lý: {a['trang_thai']}")
            if body.duyet:
                if a["role"] != "khach_hang":
                    raise err(status.HTTP_409_CONFLICT, "Tài khoản này không còn là khách hàng")
                store_id = conn.execute(
                    text(
                        f"""
                        WITH moi AS (SELECT nextval(pg_get_serial_sequence('demo.cua_hang', 'id')) AS id)
                        INSERT INTO demo.cua_hang (id, ma_cua_hang, ten_cua_hang, tinh_thanh, loai, ngay_tham_gia)
                        SELECT id, 'CH' || lpad(id::text, 3, '0'), :t, :tt, 'Thường', {NOW}::date FROM moi RETURNING id
                        """
                    ),
                    {"t": a["ten_cua_hang"], "tt": a["tinh_thanh"]},
                ).scalar_one()
                conn.execute(text("UPDATE app.profiles SET role = 'nguoi_ban', cua_hang_id = :c WHERE user_id = :u"),
                             {"c": store_id, "u": a["user_id"]})
            conn.execute(
                text("UPDATE app.don_mo_cua_hang SET trang_thai = :t, ly_do = :l, xu_ly_luc = now(), xu_ly_boi = :b"
                     " WHERE id = :id"),
                {"t": "Đã duyệt" if body.duyet else "Từ chối", "l": None if body.duyet else body.ly_do,
                 "b": admin.user_id, "id": application_id},
            )
            log(conn, admin.user_id, "Duyệt cửa hàng" if body.duyet else "Từ chối mở cửa hàng", a["ten_cua_hang"],
                None if body.duyet else body.ly_do)
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Tên cửa hàng đã có người dùng, hãy từ chối và đề nghị đổi tên") from exc
    clear_cache()
    forget_profiles()
    return {"status": "ok", "cua_hang_id": store_id}


@router.get("/admin/users")
def list_users(q: str = Query("", max_length=100), _: UserContext = Depends(require_admin)) -> list[dict]:
    with quick(app_engine) as conn:
        return rows(
            conn,
            "SELECT p.user_id, p.full_name, u.email, p.role, p.cua_hang_id, c.ten_cua_hang, p.ma_kh, p.created_at,"
            " p.bi_khoa, p.ly_do_khoa"
            " FROM app.profiles p JOIN auth.users u ON u.id = p.user_id LEFT JOIN demo.cua_hang c ON c.id = p.cua_hang_id"
            " WHERE strpos(lower(coalesce(p.full_name, '') || ' ' || coalesce(u.email, '')), lower(:q)) > 0"
            " ORDER BY p.created_at DESC LIMIT 200",
            q=q.strip(),
        )


class RoleIn(BaseModel):
    role: Literal["admin", "quan_ly", "nguoi_ban", "khach_hang"]
    cua_hang_id: Optional[int] = None


@router.put("/admin/users/{user_id}/role")
def set_role(user_id: uuid.UUID, body: RoleIn, admin: UserContext = Depends(require_admin)) -> dict:
    if str(user_id) == admin.user_id:
        raise err(status.HTTP_409_CONFLICT, "Không thể tự đổi vai trò của chính mình")
    if body.role == "nguoi_ban" and body.cua_hang_id is None:
        raise err(status.HTTP_400_BAD_REQUEST, "Người bán phải gắn với một cửa hàng")
    with app_engine.begin() as conn:
        if body.role == "nguoi_ban" and not one(conn, "SELECT 1 AS co FROM demo.cua_hang WHERE id = :c", c=body.cua_hang_id):
            raise err(status.HTTP_400_BAD_REQUEST, "Cửa hàng không tồn tại")
        changed = conn.execute(
            text("UPDATE app.profiles SET role = :r, cua_hang_id = :c WHERE user_id = :u"),
            {"r": body.role, "c": body.cua_hang_id if body.role == "nguoi_ban" else None, "u": user_id},
        ).rowcount
        if changed == 0:
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy tài khoản")
        email = one(conn, "SELECT email FROM auth.users WHERE id = :u", u=user_id)["email"]
        log(conn, admin.user_id, "Đổi vai trò", email, f"Vai trò mới: {ROLE_NAME[body.role]}")
    forget_profiles()
    return {"status": "ok"}


@router.get("/admin/stores")
def list_stores(_: UserContext = Depends(require_admin)) -> list[dict]:
    with quick(app_engine) as conn:
        return rows(conn, "SELECT id, ten_cua_hang FROM demo.cua_hang ORDER BY ten_cua_hang")
