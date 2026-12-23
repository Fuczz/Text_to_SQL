"""Điểm khởi chạy backend.

Chạy từ thư mục gốc repo:
    uvicorn backend.app.main:app --reload
Xem tài liệu API tự sinh tại http://localhost:8000/docs
"""
from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager

import psycopg
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError

from ai import llm_gateway
from backend.app.api.admin import router as admin_router
from backend.app.api.assistant import router as assistant_router
from backend.app.api.buyer import router as buyer_router
from backend.app.api import chat
from backend.app.api.conversations import router as conversations_router
from backend.app.api.guide import router as guide_router
from backend.app.api.manage import router as manage_router
from backend.app.api.market import router as market_router
from backend.app.api.routes import router
from backend.app.api.seller import router as seller_router
from backend.app.api import telegram
from backend.app.api.shop import router as shop_router, warm_up
from backend.app.config import settings
from backend.app.services import reports
from backend.app.services.knowledge import load_at_start

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def _warm_up() -> None:
    warm_up()                  # trang chủ Chợ Mây trước: nạp LiteLLM chiếm CPU khá lâu
    llm_gateway.warm_up()


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_at_start()      # trước khi nhận câu hỏi đầu tiên
    threading.Thread(target=_warm_up, name="warm-up", daemon=True).start()
    stop = threading.Event()
    reports.start(stop)
    telegram.start(stop)
    yield
    stop.set()


# Bản trên mạng (có địa chỉ công khai) không bày danh sách API ra cho người lạ.
app = FastAPI(title="Trợ lý Text-to-SQL an toàn", version="0.1.0", lifespan=lifespan,
              openapi_url=None if settings.public_url else "/openapi.json")


@app.exception_handler(DataError)
@app.exception_handler(psycopg.DataError)
def bad_value(request: Request, exc: Exception) -> JSONResponse:
    """Giá trị CSDL không nhận (số quá lớn, ký tự NUL): lỗi của dữ liệu gửi lên, không phải máy chủ hỏng."""
    logging.getLogger("backend").warning("Giá trị không hợp lệ ở %s %s: %s", request.method, request.url.path, type(exc).__name__)
    return JSONResponse({"detail": "Dữ liệu gửi lên không hợp lệ."}, status_code=422)


app.add_middleware(GZipMiddleware, minimum_size=1000)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    max_age=7200,   # trình duyệt nhớ kết quả hỏi quyền CORS 2 giờ, khỏi hỏi lại trước mỗi lượt gọi
)

app.include_router(router)
app.include_router(assistant_router)
app.include_router(conversations_router)
app.include_router(guide_router)
app.include_router(shop_router)
app.include_router(buyer_router)
app.include_router(market_router)
app.include_router(manage_router)
app.include_router(seller_router)
app.include_router(admin_router)
app.include_router(telegram.router)
app.include_router(chat.buyer)
app.include_router(chat.seller)
app.include_router(chat.admin)
app.include_router(chat.socket)
