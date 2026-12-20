"""Đưa ba web lên Vercel bằng Vercel CLI, không cần nối GitHub. Chạy lại để cập nhật.

    npx vercel login                                         # một lần, đăng nhập trên trình duyệt
    python scripts/deploy_web.py env  --ten nhom28           # tạo .env.render để dán vào Render
    python scripts/deploy_web.py web  --ten nhom28 --api https://<tên>.onrender.com

Giá trị Supabase đọc từ frontend/.env.local (địa chỉ và khóa anon, vốn là khóa công khai). Không gửi gì từ .env lên Vercel.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent.parent
WEBS = {"frontend": "tro-ly", "shop": "cho-may", "admin": "quan-tri"}


def addresses(name: str) -> dict[str, str]:
    return {folder: f"https://{name}-{suffix}.vercel.app" for folder, suffix in WEBS.items()}


def make_env(name: str) -> None:
    """.env cho Render: như .env ở máy, chỉ đổi địa chỉ web. File bị .gitignore chặn (mẫu .env.*)."""
    urls = addresses(name)
    values = {k: v for k, v in dotenv_values(ROOT / ".env").items() if v and k not in ("PUBLIC_URL", "SMTP_HOST")}
    missing = [k for k in ("SUPABASE_URL", "APP_DATABASE_URL", "DEMO_DATABASE_URL", "LLM_PRIMARY_MODEL") if k not in values]
    if missing:
        sys.exit(f"Trong .env còn thiếu: {', '.join(missing)}")
    for key in ("APP_DATABASE_URL", "DEMO_DATABASE_URL"):
        if "pooler.supabase.com" not in values[key]:
            sys.exit(f"{key} phải dùng chuỗi Session pooler của Supabase, vì Render không kết nối được địa chỉ IPv6.")
    values |= {"CORS_ORIGINS": ",".join(urls.values()), "ASSISTANT_URL": urls["frontend"]}
    (ROOT / ".env.render").write_text("".join(f"{k}={v}\n" for k, v in values.items()), encoding="utf-8")
    print("Đã tạo .env.render. File này có key bí mật: chỉ dán vào Render, dán xong thì xóa.")
    print("Các biến:", ", ".join(values))


def vercel(folder: str, *args: str) -> None:
    done = subprocess.run(["npx", "--yes", "vercel", *args], cwd=ROOT / folder, shell=sys.platform == "win32")
    if done.returncode:
        sys.exit(f"Vercel báo lỗi ở {folder}. Đã chạy `npx vercel login` chưa?")


def deploy(name: str, api: str) -> None:
    urls = addresses(name)
    local = dotenv_values(ROOT / "frontend" / ".env.local")
    values = {"NEXT_PUBLIC_" + k: local.get("NEXT_PUBLIC_" + k) or "" for k in ("SUPABASE_URL", "SUPABASE_ANON_KEY")}
    if not all(values.values()):
        sys.exit("frontend/.env.local thiếu địa chỉ Supabase hoặc khóa anon")
    values |= {
        "NEXT_PUBLIC_API_URL": api.rstrip("/"), "NEXT_PUBLIC_USE_MOCK": "false", "NEXT_PUBLIC_ASSISTANT_URL": urls["frontend"],
        "NEXT_PUBLIC_SHOP_URL": urls["shop"], "NEXT_PUBLIC_ADMIN_URL": urls["admin"]}
    flags = [x for k, v in values.items() for x in ("--build-env", f"{k}={v}")]
    for folder, suffix in WEBS.items():
        print(f"\n== {folder}")
        vercel(folder, "link", "--yes", "--project", f"{name}-{suffix}")
        vercel(folder, "deploy", "--prod", "--yes", *flags)
    print()
    for url in urls.values():
        try:
            with urllib.request.urlopen(url, timeout=30) as resp:
                print(url, resp.status)
        except OSError as exc:
            print(url, "chưa mở được:", exc, "(tên có thể đã có người dùng, hãy chọn --ten khác và sửa CORS_ORIGINS)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Đưa web lên mạng")
    parser.add_argument("viec", choices=["env", "web"])
    parser.add_argument("--ten", required=True, help="tiền tố tên project, ví dụ nhom28")
    parser.add_argument("--api", default="", help="địa chỉ backend trên Render")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?", args.ten):
        parser.error("--ten chỉ gồm chữ thường, số và dấu gạch ngang")
    if args.viec == "env":
        return make_env(args.ten)
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+/?", args.api):
        parser.error("--api phải là địa chỉ https của backend")
    deploy(args.ten, args.api)


if __name__ == "__main__":
    main()
