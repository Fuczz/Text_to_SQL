"""API của web quản trị (thư mục admin/, port 3002). Mọi đường ở đây đều đòi vai trò admin (riêng báo cáo: cả quản lý sàn), kiểm tra ở server.

Thao tác GHI nào cũng ghi một dòng vào app.nhat_ky_quan_tri trong cùng transaction.
Duyệt cửa hàng, đổi vai trò và số liệu tổng hợp cho quản lý nằm ở manage.py.
"""
from __future__ import annotations

import datetime as dt
import uuid
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from ai.types import UserContext
from backend.app.api import ops
from backend.app.api.manage import require_manager
from backend.app.api.market import (
    DEFAULT_SETTINGS, NOW, Ten, cancel, decide_return, deliver, err, forget_config, load_settings, lock_order, one, rows,
)
from backend.app.api.shop import clear_cache
from backend.app.auth import forget_profiles, require_admin
from backend.app.db import app_engine, many, quick

router = APIRouter(prefix="/admin", tags=["admin"])
Page = Annotated[int, Query(ge=1, le=5000)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=300)]


class LockIn(BaseModel):
    khoa: bool
    ly_do: Optional[Reason] = None

    @model_validator(mode="after")
    def need_reason(self) -> "LockIn":
        if self.khoa and not self.ly_do:
            raise ValueError("Hãy ghi lý do khóa")
        return self


@router.get("/todo")
def todo(_: UserContext = Depends(require_admin)) -> dict:
    """Việc đang chờ và sức khỏe trợ lý, cho trang Tổng quan."""
    from backend.app.api.chat import waiting_count   # tránh import vòng

    with quick(app_engine) as conn:
        return {"cskh_cho": waiting_count(conn)} | one(
            conn,
            f"""
            SELECT
              (SELECT count(*) FROM app.don_mo_cua_hang WHERE trang_thai = 'Chờ duyệt') AS cho_duyet,
              (SELECT count(*) FROM app.yeu_cau_tra_hang WHERE trang_thai = 'Chờ xử lý') AS tra_hang_cho,
              (SELECT count(*) FROM demo.don_hang WHERE trang_thai = 'Chờ xác nhận') AS cho_xac_nhan,
              (SELECT count(*) FROM demo.don_hang WHERE trang_thai = 'Chờ xác nhận' AND ngay_dat < {NOW} - interval '2 days') AS qua_han,
              (SELECT count(*) FROM demo.san_pham WHERE trang_thai = 'Bị khóa') AS san_pham_khoa,
              (SELECT count(*) FROM demo.cua_hang WHERE trang_thai = 'Bị khóa') AS cua_hang_khoa,
              (SELECT count(*) FROM demo.danh_gia WHERE so_sao <= 2 AND NOT an AND ngay_danh_gia >= {NOW}::date - 7) AS danh_gia_xau,
              (SELECT count(*) FROM app.query_logs WHERE created_at >= now() - interval '24 hours') AS cau_hoi_24h,
              (SELECT count(*) FROM app.query_logs WHERE created_at >= now() - interval '24 hours' AND status = 'error') AS cau_loi_24h
            """,
        )


# ---------------------------------------------------------------- đơn hàng

@router.get("/orders")
def orders(
    q: str = Query("", max_length=80),
    trang_thai: str = Query("", max_length=20),
    cua_hang: Optional[int] = None,
    ma_kh: Optional[str] = Query(None, max_length=20),
    tu: Optional[dt.date] = None,
    den: Optional[dt.date] = None,
    qua_han: bool = False,
    page: Page = 1,
    _: UserContext = Depends(require_admin),
) -> dict:
    with quick(app_engine) as conn:
        found = rows(
            conn,
            f"""
            SELECT d.id, d.ma_don, d.ngay_dat, d.trang_thai, d.phuong_thuc_thanh_toan, d.tong_thanh_toan, d.ma_kh, d.cua_hang_id,
                   c.ten_cua_hang, k.ho_ten AS khach, d.tinh_thanh_giao, count(*) OVER () AS tong
            FROM demo.don_hang d JOIN demo.cua_hang c ON c.id = d.cua_hang_id JOIN demo.khach_hang k ON k.ma_kh = d.ma_kh
            WHERE (CAST(:tt AS text) = '' OR d.trang_thai = :tt) AND (CAST(:c AS int) IS NULL OR d.cua_hang_id = :c)
              AND (CAST(:m AS text) IS NULL OR d.ma_kh = :m)
              AND (CAST(:q AS text) = '' OR strpos(lower(d.ma_don || ' ' || k.ho_ten || ' ' || d.ma_kh), lower(:q)) > 0)
              AND (CAST(:tu AS date) IS NULL OR d.ngay_dat >= :tu) AND (CAST(:den AS date) IS NULL OR d.ngay_dat < CAST(:den AS date) + 1)
              AND (NOT :qh OR (d.trang_thai = 'Chờ xác nhận' AND d.ngay_dat < {NOW} - interval '2 days'))
            ORDER BY d.ngay_dat DESC, d.id DESC LIMIT :lim OFFSET :off
            """,
            tt=trang_thai, c=cua_hang, m=ma_kh, q=q.strip(), tu=tu, den=den, qh=qua_han, **ops.window(page),
        )
    return ops.paged(found, page)


@router.get("/orders/{order_id}")
def order(order_id: int, _: UserContext = Depends(require_admin)) -> dict:
    with quick(app_engine) as conn:
        return ops.order_detail(conn, order_id, None)


class AdminOrderIn(BaseModel):
    hanh_dong: Literal["huy", "da_giao"]
    ly_do: Reason


@router.post("/orders/{order_id}")
def act_on_order(order_id: int, body: AdminOrderIn, admin: UserContext = Depends(require_admin)) -> dict:
    """Can thiệp khi cửa hàng không xử lý được. Luôn phải ghi lý do."""
    with app_engine.begin() as conn:
        owner = one(conn, "SELECT cua_hang_id, ma_don FROM demo.don_hang WHERE id = :id", id=order_id)
        if owner is None:
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy đơn hàng")
        d = lock_order(conn, order_id, store=owner["cua_hang_id"])
        if body.hanh_dong == "huy":
            cancel(conn, d, "Sàn hủy")
        else:
            deliver(conn, d)
        ops.log(conn, admin.user_id, "Hủy đơn" if body.hanh_dong == "huy" else "Xác nhận đã giao", f"Đơn {owner['ma_don']}", body.ly_do)
    clear_cache()
    return {"status": "ok"}


@router.get("/returns")
def returns(trang_thai: ops.RETURN_STATUS = "", page: Page = 1, _: UserContext = Depends(require_admin)) -> dict:
    with quick(app_engine) as conn:
        return ops.list_returns(conn, None, trang_thai, page)


@router.post("/returns/{request_id}")
def answer_return(request_id: uuid.UUID, body: ops.ReturnDecision, admin: UserContext = Depends(require_admin)) -> dict:
    with app_engine.begin() as conn:
        r = decide_return(conn, request_id, body.chap_nhan, body.phan_hoi, admin.user_id, None)
        ops.log(conn, admin.user_id, "Chấp nhận trả hàng" if body.chap_nhan else "Từ chối trả hàng", f"Đơn {r['ma_don']}", body.phan_hoi)
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- sản phẩm

@router.get("/products")
def products(
    q: str = Query("", max_length=100),
    loc: Literal["", "dang_ban", "ngung_ban", "bi_khoa", "het_hang"] = "",
    cua_hang: Optional[int] = None,
    danh_muc: Optional[int] = None,
    page: Page = 1,
    _: UserContext = Depends(require_admin),
) -> dict:
    with quick(app_engine) as conn:
        found = rows(
            conn,
            """
            SELECT sp.id, sp.ma_sp, sp.ten_san_pham, sp.hinh_anh[1] AS anh, sp.gia_niem_yet, sp.gia_goc, sp.ton_kho, sp.trang_thai,
                   sp.ly_do_khoa, sp.ngay_dang, dm.ten_danh_muc, sp.cua_hang_id, c.ten_cua_hang, count(*) OVER () AS tong,
                   (SELECT coalesce(sum(ct.so_luong), 0) FROM demo.chi_tiet_don_hang ct JOIN demo.don_hang d
                      ON d.id = ct.don_hang_id AND d.trang_thai = 'Đã giao' WHERE ct.san_pham_id = sp.id) AS da_ban,
                   (SELECT round(avg(dg.so_sao), 1) FROM demo.danh_gia dg WHERE dg.san_pham_id = sp.id AND NOT dg.an) AS so_sao_tb
            FROM demo.san_pham sp JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id JOIN demo.cua_hang c ON c.id = sp.cua_hang_id
            WHERE strpos(lower(sp.ten_san_pham || ' ' || sp.ma_sp), lower(:q)) > 0
              AND (CAST(:c AS int) IS NULL OR sp.cua_hang_id = :c)
              AND (CAST(:dm AS int) IS NULL OR dm.id = :dm OR dm.danh_muc_cha_id = :dm)
              AND CASE CAST(:loc AS text) WHEN 'dang_ban' THEN sp.trang_thai = 'Đang bán' WHEN 'ngung_ban' THEN sp.trang_thai = 'Ngừng bán'
                  WHEN 'bi_khoa' THEN sp.trang_thai = 'Bị khóa' WHEN 'het_hang' THEN sp.ton_kho = 0 ELSE true END
            ORDER BY sp.id DESC LIMIT :lim OFFSET :off
            """,
            q=q.strip(), loc=loc, c=cua_hang, dm=danh_muc, **ops.window(page),
        )
    return ops.paged(found, page)


@router.post("/products/{product_id}/lock")
def lock_product(product_id: int, body: LockIn, admin: UserContext = Depends(require_admin)) -> dict:
    """Mở khóa thì sản phẩm về 'Ngừng bán', người bán tự bật bán lại sau khi đã sửa."""
    with app_engine.begin() as conn:
        p = one(
            conn,
            "UPDATE demo.san_pham SET trang_thai = :t, ly_do_khoa = :l WHERE id = :id AND (trang_thai = 'Bị khóa') <> :k RETURNING ma_sp, ten_san_pham",
            t="Bị khóa" if body.khoa else "Ngừng bán", l=body.ly_do if body.khoa else None, id=product_id, k=body.khoa,
        )
        if p is None:
            raise err(status.HTTP_409_CONFLICT, "Sản phẩm không tồn tại hoặc đã ở trạng thái này")
        ops.log(conn, admin.user_id, "Khóa sản phẩm" if body.khoa else "Mở khóa sản phẩm", f"{p['ma_sp']} {p['ten_san_pham']}", body.ly_do)
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- cửa hàng

@router.get("/store-list")
def store_list(
    q: str = Query("", max_length=80),
    loc: Literal["", "mall", "thuong", "bi_khoa", "tam_nghi"] = "",
    page: Page = 1,
    _: UserContext = Depends(require_admin),
) -> dict:
    with quick(app_engine) as conn:
        found = rows(
            conn,
            f"""
            SELECT c.id, c.ma_cua_hang, c.ten_cua_hang, c.tinh_thanh, c.loai, c.trang_thai, c.ly_do_khoa, c.ngay_tham_gia, c.gioi_thieu,
                   count(*) OVER () AS tong,
                   (SELECT count(*) FROM demo.san_pham sp WHERE sp.cua_hang_id = c.id AND sp.trang_thai = 'Đang bán') AS dang_ban,
                   (SELECT round(avg(dg.so_sao), 1) FROM demo.danh_gia dg JOIN demo.san_pham sp ON sp.id = dg.san_pham_id
                      WHERE sp.cua_hang_id = c.id AND NOT dg.an) AS so_sao_tb,
                   o.so_don, o.da_huy, o.doanh_thu,
                   (SELECT string_agg(u.email, ', ') FROM app.profiles p JOIN auth.users u ON u.id = p.user_id
                      WHERE p.cua_hang_id = c.id AND p.role = 'nguoi_ban') AS chu_cua_hang
            FROM demo.cua_hang c
            LEFT JOIN LATERAL (
              SELECT count(*) AS so_don, count(*) FILTER (WHERE d.trang_thai = 'Đã hủy') AS da_huy,
                     coalesce(sum(d.tien_hang - d.giam_gia) FILTER (WHERE d.trang_thai = 'Đã giao'), 0) AS doanh_thu
              FROM demo.don_hang d WHERE d.cua_hang_id = c.id AND d.ngay_dat >= {NOW}::date - 29
            ) o ON true
            WHERE strpos(lower(c.ten_cua_hang || ' ' || c.ma_cua_hang), lower(:q)) > 0
              AND CASE CAST(:loc AS text) WHEN 'mall' THEN c.loai = 'Mall' WHEN 'thuong' THEN c.loai = 'Thường'
                  WHEN 'bi_khoa' THEN c.trang_thai = 'Bị khóa' WHEN 'tam_nghi' THEN c.trang_thai = 'Tạm nghỉ' ELSE true END
            ORDER BY o.doanh_thu DESC, c.id LIMIT :lim OFFSET :off
            """,
            q=q.strip(), loc=loc, **ops.window(page),
        )
    return ops.paged(found, page)


class AdminStoreIn(BaseModel):
    ten_cua_hang: Ten
    tinh_thanh: Ten
    loai: Literal["Mall", "Thường"]


@router.put("/stores/{store_id}")
def edit_store(store_id: int, body: AdminStoreIn, admin: UserContext = Depends(require_admin)) -> dict:
    try:
        with app_engine.begin() as conn:
            old = one(conn, "SELECT ten_cua_hang, tinh_thanh, loai FROM demo.cua_hang WHERE id = :id FOR UPDATE", id=store_id)
            if old is None:
                raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy cửa hàng")
            new = body.model_dump()
            changes = [f"{old[k]} thành {new[k]}" for k in new if new[k] != old[k]]
            if changes:
                conn.execute(text("UPDATE demo.cua_hang SET ten_cua_hang = :ten_cua_hang, tinh_thanh = :tinh_thanh, loai = :loai WHERE id = :id"),
                             {**new, "id": store_id})
                ops.log(conn, admin.user_id, "Sửa cửa hàng", old["ten_cua_hang"], ", ".join(changes))
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Tên cửa hàng đã có người dùng") from exc
    clear_cache()
    return {"status": "ok"}


@router.post("/stores/{store_id}/lock")
def lock_store(store_id: int, body: LockIn, admin: UserContext = Depends(require_admin)) -> dict:
    """Khóa thì mọi sản phẩm của cửa hàng biến mất khỏi sàn; đơn đang chạy vẫn được xử lý tiếp."""
    with app_engine.begin() as conn:
        s = one(
            conn,
            "UPDATE demo.cua_hang SET trang_thai = :t, ly_do_khoa = :l WHERE id = :id AND (trang_thai = 'Bị khóa') <> :k RETURNING ten_cua_hang",
            t="Bị khóa" if body.khoa else "Hoạt động", l=body.ly_do if body.khoa else None, id=store_id, k=body.khoa,
        )
        if s is None:
            raise err(status.HTTP_409_CONFLICT, "Cửa hàng không tồn tại hoặc đã ở trạng thái này")
        ops.log(conn, admin.user_id, "Khóa cửa hàng" if body.khoa else "Mở khóa cửa hàng", s["ten_cua_hang"], body.ly_do)
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- khách hàng

@router.get("/customers")
def customers(
    q: str = Query("", max_length=80),
    hang: str = Query("", max_length=20),
    sap_xep: Literal["chi_tieu", "so_don", "moi"] = "chi_tieu",
    page: Page = 1,
    _: UserContext = Depends(require_admin),
) -> dict:
    order_by = {"chi_tieu": "chi_tieu DESC", "so_don": "so_don DESC", "moi": "k.ngay_dang_ky DESC"}[sap_xep]
    with quick(app_engine) as conn:
        found = rows(
            conn,
            f"""
            SELECT k.ma_kh, k.ho_ten, k.tinh_thanh, k.hang_thanh_vien, k.ngay_dang_ky, count(d.id) AS so_don,
                   coalesce(sum(d.tien_hang - d.giam_gia) FILTER (WHERE d.trang_thai = 'Đã giao'), 0) AS chi_tieu,
                   max(d.ngay_dat) AS don_gan_nhat, count(*) OVER () AS tong
            FROM demo.khach_hang k LEFT JOIN demo.don_hang d ON d.ma_kh = k.ma_kh
            WHERE strpos(lower(k.ho_ten || ' ' || k.ma_kh), lower(:q)) > 0 AND (CAST(:h AS text) = '' OR k.hang_thanh_vien = :h)
            GROUP BY k.ma_kh ORDER BY {order_by}, k.ma_kh LIMIT :lim OFFSET :off
            """,
            q=q.strip(), h=hang, **ops.window(page),
        )
    return ops.paged(found, page)


# ---------------------------------------------------------------- danh mục

@router.get("/categories")
def categories(_: UserContext = Depends(require_admin)) -> list[dict]:
    with quick(app_engine) as conn:
        return rows(
            conn,
            "SELECT dm.id, dm.ten_danh_muc, dm.danh_muc_cha_id, count(sp.id) AS so_san_pham FROM demo.danh_muc dm"
            " LEFT JOIN demo.san_pham sp ON sp.danh_muc_id = dm.id GROUP BY dm.id ORDER BY dm.id",
        )


class CategoryIn(BaseModel):
    ten_danh_muc: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]


class NewCategoryIn(CategoryIn):
    danh_muc_cha_id: Optional[int] = None


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def add_category(body: NewCategoryIn, admin: UserContext = Depends(require_admin)) -> dict:
    try:
        with app_engine.begin() as conn:
            conn.execute(text("LOCK TABLE demo.danh_muc IN SHARE ROW EXCLUSIVE MODE"))   # id tự đánh số theo nhóm, tránh trùng
            if body.danh_muc_cha_id is not None and not one(
                conn, "SELECT 1 AS co FROM demo.danh_muc WHERE id = :id AND danh_muc_cha_id IS NULL", id=body.danh_muc_cha_id
            ):
                raise err(status.HTTP_400_BAD_REQUEST, "Danh mục cha không hợp lệ")
            new_id = one(conn, "INSERT INTO demo.danh_muc (id, ten_danh_muc, danh_muc_cha_id)"
                               " SELECT coalesce(max(id), 0) + 1, :t, CAST(:c AS int) FROM demo.danh_muc RETURNING id",
                         t=body.ten_danh_muc, c=body.danh_muc_cha_id)["id"]
            ops.log(conn, admin.user_id, "Thêm danh mục", body.ten_danh_muc)
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Đã có danh mục tên này") from exc
    clear_cache()
    return {"id": new_id}


@router.put("/categories/{category_id}")
def rename_category(category_id: int, body: CategoryIn, admin: UserContext = Depends(require_admin)) -> dict:
    try:
        with app_engine.begin() as conn:
            old = one(conn, "SELECT ten_danh_muc FROM demo.danh_muc WHERE id = :id FOR UPDATE", id=category_id)
            if old is None:
                raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy danh mục")
            conn.execute(text("UPDATE demo.danh_muc SET ten_danh_muc = :t WHERE id = :id"), {"t": body.ten_danh_muc, "id": category_id})
            ops.log(conn, admin.user_id, "Đổi tên danh mục", old["ten_danh_muc"], f"Tên mới: {body.ten_danh_muc}")
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Đã có danh mục tên này") from exc
    clear_cache()
    return {"status": "ok"}


@router.delete("/categories/{category_id}")
def delete_category(category_id: int, admin: UserContext = Depends(require_admin)) -> dict:
    """Chỉ xóa được danh mục rỗng: khóa ngoại chặn nếu còn sản phẩm hoặc danh mục con."""
    try:
        with app_engine.begin() as conn:
            gone = one(conn, "DELETE FROM demo.danh_muc WHERE id = :id RETURNING ten_danh_muc", id=category_id)
            if gone is None:
                raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy danh mục")
            ops.log(conn, admin.user_id, "Xóa danh mục", gone["ten_danh_muc"])
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Danh mục còn sản phẩm hoặc danh mục con, chưa xóa được") from exc
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- mã giảm giá

@router.get("/vouchers")
def vouchers(q: str = Query("", max_length=40), tinh_trang: ops.VOUCHER_STATE = "", cua_san: bool = False, page: Page = 1,
             _: UserContext = Depends(require_admin)) -> dict:
    with quick(app_engine) as conn:
        return ops.list_vouchers(conn, None, q, tinh_trang, page, platform_only=cua_san)


@router.post("/vouchers", status_code=status.HTTP_201_CREATED)
def add_voucher(body: ops.VoucherIn, admin: UserContext = Depends(require_admin)) -> dict:
    """Mã do admin tạo là mã của sàn, dùng được ở mọi cửa hàng."""
    with app_engine.begin() as conn:
        new_id = ops.create_voucher(conn, body, None)
        ops.log(conn, admin.user_id, "Tạo mã giảm giá", body.ma_code)
    clear_cache()
    return {"id": new_id}


@router.put("/vouchers/{voucher_id}")
def edit_voucher(voucher_id: int, body: ops.VoucherIn, admin: UserContext = Depends(require_admin)) -> dict:
    with app_engine.begin() as conn:
        old = ops.update_voucher(conn, voucher_id, body, None)
        ops.log(conn, admin.user_id, "Sửa mã giảm giá", old["ma_code"])
    clear_cache()
    return {"id": voucher_id}


@router.post("/vouchers/{voucher_id}/switch")
def switch_voucher(voucher_id: int, body: ops.SwitchIn, admin: UserContext = Depends(require_admin)) -> dict:
    with app_engine.begin() as conn:
        v = ops.switch_voucher(conn, voucher_id, body.bat, None)
        ops.log(conn, admin.user_id, "Bật mã giảm giá" if body.bat else "Tắt mã giảm giá", v["ma_code"])
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- đánh giá

@router.get("/reviews")
def reviews(
    q: str = Query("", max_length=80),
    so_sao: Optional[int] = Query(None, ge=1, le=5),
    an: bool = False,
    page: Page = 1,
    _: UserContext = Depends(require_admin),
) -> dict:
    with quick(app_engine) as conn:
        found = rows(
            conn,
            """
            SELECT dg.id, dg.so_sao, dg.noi_dung, dg.ngay_danh_gia, dg.phan_hoi, dg.an, dg.ma_kh, sp.id AS san_pham_id, sp.ten_san_pham,
                   sp.hinh_anh[1] AS anh, c.ten_cua_hang, count(*) OVER () AS tong
            FROM demo.danh_gia dg JOIN demo.san_pham sp ON sp.id = dg.san_pham_id JOIN demo.cua_hang c ON c.id = sp.cua_hang_id
            WHERE dg.an = :an AND (CAST(:sao AS int) IS NULL OR dg.so_sao = :sao)
              AND (CAST(:q AS text) = '' OR strpos(lower(sp.ten_san_pham || ' ' || coalesce(dg.noi_dung, '') || ' ' || c.ten_cua_hang), lower(:q)) > 0)
            ORDER BY dg.ngay_danh_gia DESC, dg.id DESC LIMIT :lim OFFSET :off
            """,
            an=an, sao=so_sao, q=q.strip(), **ops.window(page),
        )
    return ops.paged(found, page)


class HideIn(BaseModel):
    an: bool
    ly_do: Optional[Reason] = None


@router.post("/reviews/{review_id}")
def hide_review(review_id: int, body: HideIn, admin: UserContext = Depends(require_admin)) -> dict:
    if body.an and not body.ly_do:
        raise err(status.HTTP_400_BAD_REQUEST, "Hãy ghi lý do ẩn đánh giá")
    with app_engine.begin() as conn:
        r = one(conn, "UPDATE demo.danh_gia dg SET an = :a FROM demo.san_pham sp WHERE dg.id = :id AND sp.id = dg.san_pham_id"
                      " RETURNING sp.ten_san_pham, dg.so_sao", a=body.an, id=review_id)
        if r is None:
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy đánh giá")
        ops.log(conn, admin.user_id, "Ẩn đánh giá" if body.an else "Hiện lại đánh giá", f"{r['so_sao']} sao, {r['ten_san_pham']}", body.ly_do)
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- báo cáo, tài khoản, nhật ký, cài đặt

@router.get("/report")
def report(
    span: tuple[dt.date, dt.date] = Depends(ops.date_range), _: UserContext = Depends(require_manager)
) -> dict:
    """Quản lý sàn cũng xem được: chỉ có số liệu tổng hợp, không có thông tin khách."""
    with quick(app_engine) as conn:
        return ops.report(conn, None, span)


@router.post("/users/{user_id}/lock")
def lock_user(user_id: uuid.UUID, body: LockIn, admin: UserContext = Depends(require_admin)) -> dict:
    if str(user_id) == admin.user_id:
        raise err(status.HTTP_409_CONFLICT, "Không thể tự khóa tài khoản của mình")
    with app_engine.begin() as conn:
        u = one(conn, "UPDATE app.profiles p SET bi_khoa = :k, ly_do_khoa = :l FROM auth.users u WHERE p.user_id = :u AND u.id = p.user_id"
                      " RETURNING u.email", k=body.khoa, l=body.ly_do if body.khoa else None, u=user_id)
        if u is None:
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy tài khoản")
        ops.log(conn, admin.user_id, "Khóa tài khoản" if body.khoa else "Mở khóa tài khoản", u["email"], body.ly_do)
    forget_profiles()
    return {"status": "ok"}


@router.get("/audit")
def audit(q: str = Query("", max_length=80), page: Page = 1, _: UserContext = Depends(require_admin)) -> dict:
    with quick(app_engine) as conn:
        found = rows(
            conn,
            """
            SELECT n.id, n.hanh_dong, n.doi_tuong, n.ghi_chu, n.created_at, coalesce(p.full_name, u.email, 'Tài khoản đã xóa') AS nguoi,
                   count(*) OVER () AS tong
            FROM app.nhat_ky_quan_tri n LEFT JOIN app.profiles p ON p.user_id = n.user_id LEFT JOIN auth.users u ON u.id = n.user_id
            WHERE strpos(lower(n.hanh_dong || ' ' || n.doi_tuong || ' ' || coalesce(n.ghi_chu, '')), lower(:q)) > 0
            ORDER BY n.id DESC LIMIT :lim OFFSET :off
            """,
            q=q.strip(), **ops.window(page),
        )
    return ops.paged(found, page)


class SettingsIn(BaseModel):
    mien_phi_giao_tu: int = Field(ge=0, le=100_000_000)
    phi_giao_cung_tinh: int = Field(ge=0, le=1_000_000)
    phi_giao_khac_tinh: int = Field(ge=0, le=1_000_000)
    cau_hoi_moi_ngay: int = Field(ge=1, le=10_000)


SETTING_NAME = {"mien_phi_giao_tu": "Miễn phí giao từ", "phi_giao_cung_tinh": "Phí giao cùng tỉnh",
                "phi_giao_khac_tinh": "Phí giao khác tỉnh", "cau_hoi_moi_ngay": "Câu hỏi mỗi ngày"}


@router.get("/settings")
def get_settings(_: UserContext = Depends(require_admin)) -> dict:
    with quick(app_engine) as conn:
        return {"gia_tri": load_settings(conn), "mac_dinh": DEFAULT_SETTINGS}


@router.put("/settings")
def put_settings(body: SettingsIn, admin: UserContext = Depends(require_admin)) -> dict:
    with app_engine.begin() as conn:
        old, new = load_settings(conn), body.model_dump()
        for k, v in new.items():
            if v != old[k]:
                conn.execute(
                    text("INSERT INTO app.cai_dat (khoa, gia_tri) VALUES (:k, :v)"
                         " ON CONFLICT (khoa) DO UPDATE SET gia_tri = EXCLUDED.gia_tri, updated_at = now()"),
                    {"k": k, "v": v},
                )
                ops.log(conn, admin.user_id, "Đổi cài đặt", SETTING_NAME[k], f"{old[k]} thành {v}")
    forget_config()
    return {"status": "ok"}


# ---------------------------------------------------------------- trợ lý AI

LAST_RATING = "LEFT JOIN LATERAL (SELECT f.rating, f.comment FROM app.feedback f WHERE f.query_id = l.id ORDER BY f.created_at DESC LIMIT 1) f ON true"


@router.get("/ai/overview")
def ai_overview(ngay: int = Query(30, ge=1, le=365), _: UserContext = Depends(require_admin)) -> dict:
    since = "l.created_at >= now() - make_interval(days => :n)"
    with quick(app_engine) as conn:
        queries = {
            "tong": (
                f"""
                SELECT count(*) AS so_cau, count(*) FILTER (WHERE l.status = 'ok') AS ok, count(*) FILTER (WHERE l.status = 'error') AS loi,
                       count(*) FILTER (WHERE l.status = 'blocked') AS chan, count(*) FILTER (WHERE l.status = 'needs_clarification') AS hoi_lai,
                       percentile_cont(0.5) WITHIN GROUP (ORDER BY l.latency_ms) AS tre_giua,
                       percentile_cont(0.95) WITHIN GROUP (ORDER BY l.latency_ms) AS tre_95, coalesce(sum(l.tokens), 0) AS tokens,
                       coalesce(sum(l.cost_usd), 0) AS chi_phi, count(*) FILTER (WHERE l.from_cache) AS tu_bo_nho,
                       count(*) FILTER (WHERE l.tokens > 0 AND l.cost_usd IS NULL) AS chua_co_gia,
                       count(*) FILTER (WHERE f.rating = 1) AS dung, count(*) FILTER (WHERE f.rating = -1) AS sai,
                       count(DISTINCT l.user_id) AS so_nguoi
                FROM app.query_logs l {LAST_RATING} WHERE {since}
                """,
                {"n": ngay},
            ),
            "theo_ngay": (
                f"""
                SELECT to_char(g, 'YYYY-MM-DD') AS moc, count(l.id) AS so_cau, count(l.id) FILTER (WHERE l.status = 'error') AS loi,
                       count(*) FILTER (WHERE f.rating = 1) AS dung, count(*) FILTER (WHERE f.rating = -1) AS sai,
                       coalesce(sum(l.cost_usd), 0) AS chi_phi
                FROM generate_series({NOW}::date - CAST(:n AS int) + 1, {NOW}::date, interval '1 day') g
                LEFT JOIN app.query_logs l ON (l.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = g::date
                {LAST_RATING}
                GROUP BY g ORDER BY g
                """,
                {"n": ngay},
            ),
            "theo_vai_tro": (
                f"SELECT p.role AS ten, count(*) AS so_cau FROM app.query_logs l JOIN app.profiles p ON p.user_id = l.user_id"
                f" WHERE {since} GROUP BY 1 ORDER BY 2 DESC",
                {"n": ngay},
            ),
            "theo_model": (
                f"SELECT coalesce(l.model, 'Không ghi') AS ten, count(*) AS so_cau, count(*) FILTER (WHERE l.status = 'ok') AS ok,"
                f" percentile_cont(0.5) WITHIN GROUP (ORDER BY l.latency_ms) AS tre_giua, coalesce(sum(l.tokens), 0) AS tokens,"
                f" sum(l.cost_usd) AS chi_phi"
                f" FROM app.query_logs l WHERE {since} GROUP BY 1 ORDER BY 2 DESC",
                {"n": ngay},
            ),
        }
        found = dict(zip(queries, many(conn, *queries.values())))
    return {**found, "tong": found["tong"][0], "theo_buoc": _steps(ngay)}


STEP_NAMES = {"ai": "AI viết SQL", "chay": "Kiểm duyệt và chạy truy vấn", "doc": "Đọc kết quả, viết nhận xét"}


def _steps(days: int) -> list[dict]:
    """Thời gian từng bước (cột steps, migration 009). Chưa chạy migration thì trả về danh sách rỗng."""
    try:
        with quick(app_engine) as conn:
            found = rows(conn, """
                SELECT s.key AS buoc, count(*) AS so_cau,
                       percentile_cont(0.5) WITHIN GROUP (ORDER BY s.value::int) AS giua,
                       percentile_cont(0.95) WITHIN GROUP (ORDER BY s.value::int) AS cham
                FROM app.query_logs l, jsonb_each_text(l.steps) s
                WHERE l.created_at >= now() - make_interval(days => :n) AND l.steps IS NOT NULL
                GROUP BY s.key""", n=days)
    except ProgrammingError:
        return []
    order = list(STEP_NAMES)
    return sorted(({**r, "ten": STEP_NAMES.get(r["buoc"], r["buoc"])} for r in found),
                  key=lambda r: order.index(r["buoc"]) if r["buoc"] in order else len(order))


@router.get("/ai/logs")
def ai_logs(
    q: str = Query("", max_length=100),
    trang_thai: Literal["", "ok", "needs_clarification", "needs_approval", "blocked", "error"] = "",
    gop_y: Literal["", "dung", "sai"] = "",
    page: Page = 1,
    _: UserContext = Depends(require_admin),
) -> dict:
    with quick(app_engine) as conn:
        found = rows(
            conn,
            f"""
            SELECT l.id, l.question, l.sql, l.status, l.blocked_reason, l.attempts, l.latency_ms, l.model, l.tokens, l.cost_usd, l.created_at,
                   p.role, u.email, f.rating, f.comment, count(*) OVER () AS tong
            FROM app.query_logs l LEFT JOIN app.profiles p ON p.user_id = l.user_id LEFT JOIN auth.users u ON u.id = l.user_id {LAST_RATING}
            WHERE strpos(lower(l.question), lower(:q)) > 0 AND (CAST(:tt AS text) = '' OR l.status = :tt)
              AND CASE CAST(:g AS text) WHEN 'dung' THEN f.rating = 1 WHEN 'sai' THEN f.rating = -1 ELSE true END
            ORDER BY l.created_at DESC LIMIT :lim OFFSET :off
            """,
            q=q.strip(), tt=trang_thai, g=gop_y, **ops.window(page),
        )
    return ops.paged(found, page)
