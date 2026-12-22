"""Đưa bốn web lên Cloudflare Workers dưới dạng web tĩnh. Chạy lại để cập nhật.

    npx wrangler login                                       # một lần, đăng nhập trên trình duyệt
    python scripts/deploy_web.py env --ten nhom28            # tạo .env.render để dán vào Render
    python scripts/deploy_web.py web --ten nhom28 --api https://<tên>.onrender.com   # thêm --chi frontend để chỉ cập nhật web trợ lý

--ten là tên miền workers.dev của tài khoản Cloudflare: web có địa chỉ https://tro-ly.<ten>.workers.dev.
Giá trị Supabase đọc từ frontend/.env.local (địa chỉ và khóa anon, vốn là khóa công khai). Không gửi gì từ .env lên Cloudflare.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent.parent
WEBS = {"frontend": "tro-ly", "shop": "cho-may", "admin": "quan-tri", "seller": "ban-hang"}

# Không cho web khác nhúng trang vào khung để lừa bấm nút (nhất là web quản trị).
HEADERS = """/*
  X-Frame-Options: DENY
  Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: camera=(), microphone=(self), geolocation=()
/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
"""


def addresses(name: str) -> dict[str, str]:
    return {folder: f"https://{suffix}.{name}.workers.dev" for folder, suffix in WEBS.items()}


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


def run(folder: str, command: str, extra: dict[str, str] | None = None) -> None:
    done = subprocess.run(command, cwd=ROOT / folder, shell=True, env={**os.environ, "NEXT_TELEMETRY_DISABLED": "1", **(extra or {})})
    if done.returncode:
        sys.exit(f"Lỗi khi chạy `{command}` ở {folder}.")


def build(name: str, api: str, folders: list[str]) -> None:
    """Xuất các web thành file tĩnh trong <web>/out."""
    urls = addresses(name)
    local = dotenv_values(ROOT / "frontend" / ".env.local")
    values = {k: local.get(k) or "" for k in ("NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY")}
    if not all(values.values()):
        sys.exit("frontend/.env.local thiếu địa chỉ Supabase hoặc khóa anon")
    values |= {
        "NEXT_PUBLIC_API_URL": api.rstrip("/"), "NEXT_PUBLIC_USE_MOCK": "false", "NEXT_PUBLIC_ASSISTANT_URL": urls["frontend"],
        "NEXT_PUBLIC_SHOP_URL": urls["shop"], "NEXT_PUBLIC_ADMIN_URL": urls["admin"], "NEXT_PUBLIC_SELLER_URL": urls["seller"],
        "NEXT_STATIC": "1"}
    for folder in folders:
        print(f"\n== Build {folder}", flush=True)
        run(folder, "npm run build", values)
        out = ROOT / folder / "out"
        # Build trên Windows, Next ghi __next.a/__PAGE__.txt trong khi trang lại xin __next.a.__PAGE__.txt: gộp lại cho đúng tên.
        for item in [p for p in out.rglob("__next.*/**/*") if p.is_file()]:
            parts = item.relative_to(out).parts
            at = next(i for i, x in enumerate(parts) if x.startswith("__next."))
            item.replace(out.joinpath(*parts[:at], ".".join(parts[at:])))
        # Tên file trong _next/static đổi theo nội dung nên trình duyệt giữ mãi được.
        (out / "_headers").write_text(HEADERS, encoding="utf-8")
        if folder == "shop":
            (out / "_redirects").write_text(
                f"/quan-ly {urls['admin']} 302\n/kenh-nguoi-ban {urls['seller']} 302\n/kenh-nguoi-ban/phieu {urls['seller']}/phieu 302\n"
                "/san-pham/:id /san-pham?id=:id 301\n/cua-hang/:id /cua-hang?id=:id 301\n", encoding="utf-8")


def deploy(name: str, api: str, folders: list[str]) -> None:
    urls = addresses(name)
    build(name, api, folders)
    for folder in folders:
        print(f"\n== Đưa {folder} lên Cloudflare", flush=True)
        run(folder, "npx --yes wrangler deploy")
    print()
    for url in (urls[f] for f in folders):
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        try:
            with urllib.request.urlopen(request, timeout=30) as resp:
                print(url, resp.status)
        except OSError as exc:
            print(url, "chưa mở được:", exc, "(tên miền mới tạo có thể cần vài phút; nếu Wrangler in ra địa chỉ khác thì --ten đang sai)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Đưa web lên mạng")
    parser.add_argument("viec", choices=["env", "build", "web"])
    parser.add_argument("--ten", required=True, help="tên miền workers.dev của tài khoản, ví dụ nhom28")
    parser.add_argument("--api", default="", help="địa chỉ backend trên Render")
    parser.add_argument("--chi", choices=list(WEBS), help="chỉ làm một web, bỏ trống là cả bốn")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?", args.ten):
        parser.error("--ten chỉ gồm chữ thường, số và dấu gạch ngang")
    if args.viec == "env":
        return make_env(args.ten)
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+/?", args.api):
        parser.error("--api phải là địa chỉ https của backend")
    (build if args.viec == "build" else deploy)(args.ten, args.api, [args.chi] if args.chi else list(WEBS))


if __name__ == "__main__":
    main()
