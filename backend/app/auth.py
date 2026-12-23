"""Xác minh access token của Supabase Auth và nạp vai trò từ app.profiles.

Frontend đăng nhập trực tiếp với Supabase, rồi gửi `Authorization: Bearer <access_token>`.
"""
from __future__ import annotations

import time
from typing import Any, Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from sqlalchemy import text

from ai.semantic import allowed_tables_for_role, approval_tables_for_role
from ai.types import UserContext
from backend.app.config import settings
from backend.app.db import app_engine, quick

_bearer = HTTPBearer(auto_error=False)
_jwks_client: Optional[PyJWKClient] = None

# Nhớ hồ sơ trong chốc lát để các lượt XEM liên tiếp khỏi hỏi lại CSDL. Thao tác ghi và hỏi AI luôn đọc hồ sơ mới.
# Khóa tài khoản hay đổi vai trò qua API thì xóa ngay (forget_profiles); sửa thẳng trong CSDL thì chậm nhất 15 giây.
PROFILE_SECONDS = 15
_profiles: dict[str, tuple[float, dict[str, Any]]] = {}


def forget_profiles() -> None:
    global _profiles
    _profiles = {}


def _profile(user_id: str, reading: bool) -> Optional[dict[str, Any]]:
    kept = _profiles   # giữ bản đang dùng: nếu bị xóa giữa chừng thì kết quả cũ không lọt vào bản mới
    hit = kept.get(user_id)
    if reading and hit and time.monotonic() - hit[0] < PROFILE_SECONDS:
        return hit[1]
    with quick(app_engine) as conn:
        row = conn.execute(
            text("SELECT role, cua_hang_id, ma_kh, bi_khoa, ly_do_khoa FROM app.profiles WHERE user_id = :uid"),
            {"uid": user_id},
        ).mappings().first()
    if row is None:
        kept.pop(user_id, None)
        return None
    profile = dict(row)
    if profile["ma_kh"] or profile["role"] in ("admin", "quan_ly"):
        if len(kept) > 1000:
            kept.clear()
        kept[user_id] = (time.monotonic(), profile)
    # else: chưa có mã khách thì mã có thể xuất hiện ngay ở lần mua đầu, không nhớ.
    return profile


def _jwks() -> PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = PyJWKClient(f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json", lifespan=3600)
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


def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(_bearer), request: Request = None  # type: ignore[assignment]
) -> UserContext:
    if creds is None:
        raise _unauthorized("Chưa đăng nhập")
    return user_from_token(creds.credentials, reading=request is not None and request.method == "GET")


def user_from_token(token: str, reading: bool = False) -> UserContext:
    """Token Supabase → quyền hiện tại. Dùng cho API thường và cho kết nối WebSocket (gửi token trong tin đầu tiên)."""
    try:
        claims = _decode(token)
    except jwt.PyJWTError as exc:
        raise _unauthorized(f"Token không hợp lệ: {exc}") from exc

    user_id = claims.get("sub")
    profile = _profile(user_id, reading=reading)
    if profile is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Tài khoản chưa có hồ sơ trong app.profiles")
    if profile["bi_khoa"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=f"Tài khoản đã bị khóa. Lý do: {profile['ly_do_khoa'] or 'không ghi'}")

    return _context(user_id, profile)


def _context(user_id: str, profile: dict[str, Any]) -> UserContext:
    return UserContext(
        user_id=user_id,
        role=profile["role"],
        allowed_tables=allowed_tables_for_role(profile["role"]),
        cua_hang_id=profile["cua_hang_id"],
        ma_kh=profile["ma_kh"],
        approval_tables=approval_tables_for_role(profile["role"]),
    )


def load_user(user_id: str) -> Optional[UserContext]:
    """Quyền hiện tại của một người khi không có lượt gọi web (gửi báo cáo định kỳ). None = không có hoặc đã bị khóa."""
    profile = _profile(user_id, reading=False)
    return None if profile is None or profile["bi_khoa"] else _context(user_id, profile)


def require_admin(user: UserContext = Depends(get_current_user)) -> UserContext:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Chỉ admin được dùng chức năng này")
    return user
