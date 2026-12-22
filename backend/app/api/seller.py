"""Kênh người bán, phần mở rộng: chi tiết đơn, trả hàng, mã giảm giá, đánh giá, khách hàng, báo cáo, thiết lập cửa hàng.

Cửa hàng luôn lấy từ hồ sơ đăng nhập (require_seller), không nhận từ trình duyệt. Đồ của cửa hàng khác trả 404.
"""
from __future__ import annotations

import datetime as dt
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Annotated, Literal, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from ai.types import UserContext
from backend.app.api import ops
from backend.app.api.manage import OrderActionIn, require_seller, seller_order_action
from backend.app.api.market import NOW, Ten, decide_return, err, one, rows
from backend.app.api.shop import clear_cache
from backend.app.db import app_engine, many, quick

router = APIRouter(prefix="/seller", tags=["seller"])
Page = Annotated[int, Query(ge=1, le=1000)]


@router.get("/orders/{order_id}")
def order(order_id: int, user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        return ops.order_detail(conn, order_id, user.cua_hang_id)


class BulkConfirmIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=50)
    don_vi_van_chuyen: Literal["Giao Nhanh Việt", "Tốc Hành 24h", "Phương Nam Express", "Sao Mai Logistics"] = "Giao Nhanh Việt"


@router.post("/orders-confirm")
def confirm_many(body: BulkConfirmIn, user: UserContext = Depends(require_seller)) -> dict:
    """Xác nhận từng đơn một; đơn nào không được thì báo lại, các đơn khác vẫn xong."""
    def confirm(order_id: int) -> Optional[dict]:
        try:
            seller_order_action(order_id, OrderActionIn(hanh_dong="xac_nhan", don_vi_van_chuyen=body.don_vi_van_chuyen), user)
        except HTTPException as exc:
            return {"id": order_id, "loi": exc.detail}
        return None

    # Mỗi đơn là một giao dịch riêng nên làm được 4 đơn cùng lúc; tuần tự thì 50 đơn mất cả phút vì đường truyền.
    with ThreadPoolExecutor(max_workers=4) as pool:
        failed = [f for f in pool.map(confirm, dict.fromkeys(body.ids)) if f]
    return {"xong": len(set(body.ids)) - len(failed), "loi": failed}


# ---------------------------------------------------------------- trả hàng

@router.get("/returns")
def returns(trang_thai: ops.RETURN_STATUS = "", page: Page = 1, user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        return ops.list_returns(conn, user.cua_hang_id, trang_thai, page)


@router.post("/returns/{request_id}")
def answer_return(request_id: uuid.UUID, body: ops.ReturnDecision, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        decide_return(conn, request_id, body.chap_nhan, body.phan_hoi, user.user_id, user.cua_hang_id)
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- sản phẩm: làm nhiều món một lúc

class BulkProductIn(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=100)
    trang_thai: Literal["Đang bán", "Ngừng bán"]


@router.post("/products-status")
def set_many(body: BulkProductIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        n = conn.execute(
            text("UPDATE demo.san_pham SET trang_thai = :t WHERE id = ANY(:ids) AND cua_hang_id = :c AND trang_thai <> 'Bị khóa'"),
            {"t": body.trang_thai, "ids": body.ids, "c": user.cua_hang_id},
        ).rowcount
    clear_cache()
    return {"xong": n}


# ---------------------------------------------------------------- mã giảm giá

@router.get("/vouchers")
def vouchers(q: str = Query("", max_length=40), tinh_trang: ops.VOUCHER_STATE = "", page: Page = 1,
             user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        return ops.list_vouchers(conn, user.cua_hang_id, q, tinh_trang, page)


@router.post("/vouchers", status_code=status.HTTP_201_CREATED)
def add_voucher(body: ops.VoucherIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        new_id = ops.create_voucher(conn, body, user.cua_hang_id)
    clear_cache()
    return {"id": new_id}


@router.put("/vouchers/{voucher_id}")
def edit_voucher(voucher_id: int, body: ops.VoucherIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        ops.update_voucher(conn, voucher_id, body, user.cua_hang_id)
    clear_cache()
    return {"id": voucher_id}


@router.post("/vouchers/{voucher_id}/switch")
def switch_voucher(voucher_id: int, body: ops.SwitchIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        ops.switch_voucher(conn, voucher_id, body.bat, user.cua_hang_id)
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- đánh giá

@router.get("/reviews")
def reviews(
    so_sao: Optional[int] = Query(None, ge=1, le=5),
    chua_tra_loi: bool = False,
    page: Page = 1,
    user: UserContext = Depends(require_seller),
) -> dict:
    with quick(app_engine) as conn:
        found, stars = many(
            conn,
            ("""
            SELECT dg.id, dg.so_sao, dg.noi_dung, dg.ngay_danh_gia, dg.phan_hoi, dg.ngay_phan_hoi, sp.id AS san_pham_id,
                   sp.ten_san_pham, sp.hinh_anh[1] AS anh, d.ma_don, left(dg.ma_kh, 2) || '****' || right(dg.ma_kh, 2) AS khach,
                   count(*) OVER () AS tong
            FROM demo.danh_gia dg JOIN demo.san_pham sp ON sp.id = dg.san_pham_id JOIN demo.don_hang d ON d.id = dg.don_hang_id
            WHERE sp.cua_hang_id = :c AND NOT dg.an AND (CAST(:sao AS int) IS NULL OR dg.so_sao = :sao)
              AND (NOT :chua OR dg.phan_hoi IS NULL)
            ORDER BY dg.ngay_danh_gia DESC, dg.id DESC LIMIT :lim OFFSET :off
            """, {"c": user.cua_hang_id, "sao": so_sao, "chua": chua_tra_loi, **ops.window(page)}),
            ("SELECT dg.so_sao, count(*) AS so_luong FROM demo.danh_gia dg JOIN demo.san_pham sp ON sp.id = dg.san_pham_id"
            " WHERE sp.cua_hang_id = :c AND NOT dg.an GROUP BY 1", {"c": user.cua_hang_id}),
        )
    return {**ops.paged(found, page), "phan_bo_sao": {str(s["so_sao"]): s["so_luong"] for s in stars}}


class ReplyIn(BaseModel):
    noi_dung: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=500)]


@router.post("/reviews/{review_id}/reply")
def reply(review_id: int, body: ReplyIn, user: UserContext = Depends(require_seller)) -> dict:
    with app_engine.begin() as conn:
        n = conn.execute(
            text(f"UPDATE demo.danh_gia dg SET phan_hoi = :n, ngay_phan_hoi = {NOW}::date FROM demo.san_pham sp"
                 " WHERE dg.id = :id AND sp.id = dg.san_pham_id AND sp.cua_hang_id = :c AND NOT dg.an"),
            {"n": body.noi_dung, "id": review_id, "c": user.cua_hang_id},
        ).rowcount
        if n == 0:
            raise err(status.HTTP_404_NOT_FOUND, "Không tìm thấy đánh giá")
    clear_cache()
    return {"status": "ok"}


# ---------------------------------------------------------------- khách hàng của cửa hàng

@router.get("/customers")
def customers(
    q: str = Query("", max_length=80),
    sap_xep: Literal["chi_tieu", "so_don", "gan_day"] = "chi_tieu",
    page: Page = 1,
    user: UserContext = Depends(require_seller),
) -> dict:
    """Chỉ số liệu mua hàng tại cửa hàng này; không có email, số điện thoại hay đơn ở cửa hàng khác."""
    order_by = {"chi_tieu": "chi_tieu DESC", "so_don": "so_don DESC", "gan_day": "don_gan_nhat DESC"}[sap_xep]
    with quick(app_engine) as conn:
        found = rows(
            conn,
            f"""
            SELECT k.ma_kh, k.ho_ten, k.tinh_thanh, count(*) AS so_don, count(*) FILTER (WHERE d.trang_thai = 'Đã hủy') AS da_huy,
                   coalesce(sum(d.tien_hang - d.giam_gia) FILTER (WHERE d.trang_thai = 'Đã giao'), 0) AS chi_tieu,
                   max(d.ngay_dat) AS don_gan_nhat, count(*) OVER () AS tong
            FROM demo.don_hang d JOIN demo.khach_hang k ON k.ma_kh = d.ma_kh
            WHERE d.cua_hang_id = :c AND strpos(lower(k.ho_ten || ' ' || k.ma_kh), lower(:q)) > 0
            GROUP BY k.ma_kh ORDER BY {order_by}, k.ma_kh LIMIT :lim OFFSET :off
            """,
            c=user.cua_hang_id, q=q.strip(), **ops.window(page),
        )
    return ops.paged(found, page)


@router.get("/report")
def report(span: tuple[dt.date, dt.date] = Depends(ops.date_range), user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        return ops.report(conn, user.cua_hang_id, span)


# ---------------------------------------------------------------- thiết lập cửa hàng

class StoreIn(BaseModel):
    ten_cua_hang: Ten
    tinh_thanh: Ten
    gioi_thieu: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]] = None
    anh_dai_dien: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)]] = None
    tam_nghi: bool = False

    @field_validator("anh_dai_dien")
    @classmethod
    def https_only(cls, u: Optional[str]) -> Optional[str]:
        if not u:
            return None
        parts = urlsplit(u)
        if parts.scheme != "https" or not parts.hostname or any(c in u for c in ' "<>\\'):
            raise ValueError("Link ảnh phải bắt đầu bằng https://")
        return u


@router.get("/store")
def store(user: UserContext = Depends(require_seller)) -> dict:
    with quick(app_engine) as conn:
        return one(
            conn,
            "SELECT id, ma_cua_hang, ten_cua_hang, tinh_thanh, loai, ngay_tham_gia, trang_thai, gioi_thieu, anh_dai_dien, ly_do_khoa"
            " FROM demo.cua_hang WHERE id = :c",
            c=user.cua_hang_id,
        )


@router.put("/store")
def update_store(body: StoreIn, user: UserContext = Depends(require_seller)) -> dict:
    """Cửa hàng đang bị sàn khóa vẫn sửa được thông tin nhưng không tự mở lại được."""
    try:
        with app_engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE demo.cua_hang SET ten_cua_hang = :ten_cua_hang, tinh_thanh = :tinh_thanh, gioi_thieu = :gioi_thieu,"
                    " anh_dai_dien = :anh_dai_dien, trang_thai = CASE WHEN trang_thai = 'Bị khóa' THEN trang_thai"
                    " WHEN :tam_nghi THEN 'Tạm nghỉ' ELSE 'Hoạt động' END WHERE id = :c"
                ),
                {**body.model_dump(), "gioi_thieu": body.gioi_thieu or None, "c": user.cua_hang_id},
            )
    except IntegrityError as exc:
        raise err(status.HTTP_409_CONFLICT, "Tên cửa hàng đã có người dùng") from exc
    clear_cache()
    return store(user)
