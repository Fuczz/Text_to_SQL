"""Điểm khởi chạy backend.

Chạy từ thư mục gốc repo:
    uvicorn backend.app.main:app --reload
Xem tài liệu API tự sinh tại http://localhost:8000/docs
"""
from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from backend.app.api.admin import router as admin_router
from backend.app.api.assistant import router as assistant_router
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


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_at_start()      # trước khi nhận câu hỏi đầu tiên
    threading.Thread(target=warm_up, name="warm-up", daemon=True).start()
    stop = threading.Event()
    reports.start(stop)
    telegram.start(stop)
    yield
    stop.set()


app = FastAPI(title="Trợ lý Text-to-SQL an toàn", version="0.1.0", lifespan=lifespan)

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
app.include_router(shop_router)
app.include_router(market_router)
app.include_router(manage_router)
app.include_router(seller_router)
app.include_router(admin_router)
app.include_router(telegram.router)
