"""Điểm khởi chạy backend.

Chạy từ thư mục gốc repo:
    uvicorn backend.app.main:app --reload
Xem tài liệu API tự sinh tại http://localhost:8000/docs
"""
from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.admin import router as admin_router
from backend.app.api.manage import router as manage_router
from backend.app.api.market import router as market_router
from backend.app.api.routes import router
from backend.app.api.seller import router as seller_router
from backend.app.api.shop import router as shop_router
from backend.app.config import settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

app = FastAPI(title="Trợ lý Text-to-SQL an toàn", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(shop_router)
app.include_router(market_router)
app.include_router(manage_router)
app.include_router(seller_router)
app.include_router(admin_router)
