"""Xác minh access token của Supabase Auth và nạp vai trò từ app.profiles.

Frontend đăng nhập trực tiếp với Supabase, rồi gửi `Authorization: Bearer <access_token>`.
"""
from __future__ import annotations

from typing import Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from sqlalchemy import text

from ai.semantic import allowed_tables_for_role
from ai.types import UserContext
from backend.app.config import settings
from backend.app.db import app_engine

_bearer = HTTPBearer(auto_error=False)
_jwks_client: Optional[PyJWKClient] = None


def _jwks() -> PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = PyJWKClient(f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json")
    return _jwks_client


def _decode(token: str) -> dict:
    if settings.supabase_jwt_secret:
        # Project dùng JWT secret kiểu cũ (HS256)
        return jwt.decode(token, settings.supabase_jwt_secret, algorithms=["HS256"], audience="authenticated")
    # Project dùng khóa ký bất đối xứng: lấy khóa công khai qua JWKS
    signing_key = _jwks().get_signing_key_from_jwt(token).key
    return jwt.decode(token, signing_key, algorithms=["RS256", "ES256"], audience="authenticated")


def _unauthorized(message: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail=message, headers={"WWW-Authenticate": "Bearer"})


def get_current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(_bearer)) -> UserContext:
    if creds is None:
        raise _unauthorized("Chưa đăng nhập")
    try:
        claims = _decode(creds.credentials)
    except jwt.PyJWTError as exc:
        raise _unauthorized(f"Token không hợp lệ: {exc}") from exc

    user_id = claims.get("sub")
    with app_engine.connect() as conn:
        profile = conn.execute(
            text("SELECT role, cua_hang_id, ma_kh, bi_khoa, ly_do_khoa FROM app.profiles WHERE user_id = :uid"),
            {"uid": user_id},
        ).mappings().first()
    if profile is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Tài khoản chưa có hồ sơ trong app.profiles")
    if profile["bi_khoa"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=f"Tài khoản đã bị khóa. Lý do: {profile['ly_do_khoa'] or 'không ghi'}")

    return UserContext(
        user_id=user_id,
        role=profile["role"],
        allowed_tables=allowed_tables_for_role(profile["role"]),
        cua_hang_id=profile["cua_hang_id"],
        ma_kh=profile["ma_kh"],
    )


def require_admin(user: UserContext = Depends(get_current_user)) -> UserContext:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Chỉ admin được dùng chức năng này")
    return user
