"""Kiểm tra nhanh trước buổi demo: các câu trong data/demo_questions.json còn chạy đúng không, và các dịch vụ trên mạng còn sống không.

Chạy buổi sáng hôm bảo vệ (tốn khoảng 8 đến 12 lượt gọi AI):
    python scripts/kiem_tra_demo.py
    python scripts/kiem_tra_demo.py --mang https://<backend>.onrender.com https://<web-1> https://<web-2> ...
    python scripts/kiem_tra_demo.py --chi-mang https://...      (chỉ kiểm tra dịch vụ, không gọi AI)

Mỗi câu đi đúng đường như trên web: AI viết SQL, Guard kiểm tra theo vai trò, CSDL chạy bằng tài khoản chỉ đọc
(DEMO_DATABASE_URL) với RLS của vai trò đó, lỗi SQL thì cho AI sửa một lần.
Kết quả mong đợi của từng câu:
    rows      có số dòng trong khoảng min_rows..max_rows
    approval  Guard giữ lại chờ admin duyệt
    refused   AI không viết SQL, hoặc Guard chặn
Thoát với mã 1 nếu có câu không đạt, để dùng được trong script khác.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")

import psycopg  # noqa: E402

from ai import pipeline  # noqa: E402
from ai.semantic import allowed_tables_for_role, approval_tables_for_role  # noqa: E402
from ai.types import UserContext  # noqa: E402
from backend.app.config import settings  # noqa: E402
from backend.app.guard import check_sql  # noqa: E402

QUESTIONS = ROOT / "data" / "demo_questions.json"
TEST_SET = ROOT / "eval" / "questions_test.jsonl"
GAP_SECONDS = 4.0   # giãn nhịp gọi AI cho khỏi vượt hạn mức mỗi phút của gói miễn phí


def _connect() -> psycopg.Connection:
    return psycopg.connect(settings.demo_database_url.replace("postgresql+psycopg://", "postgresql://"), connect_timeout=15)


def _as_role(conn: psycopg.Connection, user: UserContext) -> None:
    conn.execute(
        "SELECT set_config('app.role', %s, true), set_config('app.cua_hang_id', %s, true), set_config('app.ma_kh', %s, true)",
        (user.role, "" if user.cua_hang_id is None else str(user.cua_hang_id), user.ma_kh or ""),
    )


def _some_customer(conn: psycopg.Connection) -> str:
    """Một khách bình thường (10 đến 30 đơn năm 2026), không phải tài khoản đặt cả nghìn đơn, để con số trông tự nhiên khi demo."""
    _as_role(conn, UserContext("demo", "admin", None))
    row = conn.execute("SELECT ma_kh FROM demo.don_hang WHERE ngay_dat >= '2026-01-01' GROUP BY ma_kh HAVING count(*) BETWEEN 10 AND 30 ORDER BY ma_kh LIMIT 1").fetchone()
    conn.rollback()
    if row is None:
        raise SystemExit("Không tìm được khách nào có đơn năm 2026 để thử vai trò khách hàng.")
    return row[0]


def _user(item: dict, conn: psycopg.Connection) -> UserContext:
    role = item["role"]
    ma_kh = _some_customer(conn) if item.get("ma_kh") == "auto" else item.get("ma_kh")
    return UserContext("demo", role, allowed_tables_for_role(role), item.get("cua_hang_id"), ma_kh, approval_tables_for_role(role))


def check_question(item: dict, conn: psycopg.Connection) -> tuple[bool, str]:
    """(đạt hay không, mô tả ngắn)."""
    user = _user(item, conn)
    want = item["expect"]
    ai = pipeline.generate_sql(item["question"], user)
    for attempt in (1, 2):
        if ai.status != "ok" or not ai.sql:
            said = ai.clarification or ai.explanation or ai.status
            return want == "refused", f"AI không viết SQL ({ai.status}): {str(said)[:90]}"
        guard = check_sql(ai.sql, user)
        if guard.needs_approval:
            return want == "approval", f"Guard giữ lại chờ duyệt: {', '.join(guard.needs_approval)}"
        if not guard.allowed:
            if want == "refused" or not guard.retryable or attempt == 2:
                return want == "refused", f"Guard chặn: {guard.reason}"
            ai = pipeline.repair_sql(item["question"], ai.sql, guard.reason, user)
            continue
        try:
            _as_role(conn, user)
            rows = conn.execute(guard.safe_sql).fetchall()
        except psycopg.Error as exc:
            conn.rollback()
            if attempt == 2:
                return False, f"CSDL báo lỗi: {str(exc).strip().splitlines()[0][:120]}"
            ai = pipeline.repair_sql(item["question"], ai.sql, str(exc), user)
            continue
        conn.rollback()
        if want != "rows":
            return False, f"Lẽ ra phải {'chờ duyệt' if want == 'approval' else 'bị chặn'}, nhưng đã chạy ra {len(rows)} dòng"
        low, high = item.get("min_rows", 1), item.get("max_rows")
        fits = len(rows) >= low and (high is None or len(rows) <= high)
        sample = ", ".join(str(v) for v in rows[0])[:70] if rows else ""
        return fits, f"{len(rows)} dòng{' (cần ' + str(low) + (f'..{high}' if high else '+') + ')' if not fits else ''}" + (f"; dòng đầu: {sample}" if sample else "")
    return False, "Sửa SQL hai lần vẫn không chạy được"


def check_services(urls: list[str]) -> bool:
    """Gọi từng địa chỉ; backend (có /health) thì hỏi luôn CSDL. Máy chủ miễn phí đang ngủ có thể mất tới 60 giây."""
    ok = True
    for url in urls:
        base = url.rstrip("/")
        target = f"{base}/health?db=true" if "onrender.com" in base or base.endswith(":8000") else base
        started = time.monotonic()
        try:
            with urllib.request.urlopen(urllib.request.Request(target, headers={"User-Agent": "kiem-tra-demo"}), timeout=90) as resp:
                status = resp.status
        except urllib.error.HTTPError as exc:
            status = exc.code
        except (urllib.error.URLError, TimeoutError) as exc:
            status = f"lỗi: {exc}"
        seconds = time.monotonic() - started
        good = status == 200
        ok &= good
        note = " (lâu: có thể vừa thức dậy, gọi lại sẽ nhanh)" if good and seconds > 10 else ""
        print(f"  {'ĐẠT ' if good else 'HỎNG'}  {base}  {status}  {seconds:.1f}s{note}")
    return ok


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--mang", nargs="*", default=[], metavar="URL", help="địa chỉ backend và các web cần kiểm tra")
    parser.add_argument("--chi-mang", nargs="*", metavar="URL", help="chỉ kiểm tra dịch vụ, không gọi AI")
    parser.add_argument("--cau", nargs="*", metavar="ID", help="chỉ chạy các câu này, ví dụ d1 d5")
    args = parser.parse_args(argv)

    passed = True
    services = args.chi_mang if args.chi_mang is not None else args.mang
    if services:
        print("Dịch vụ trên mạng:")
        passed &= check_services(services)
    if args.chi_mang is not None:
        return 0 if passed else 1

    items = json.loads(QUESTIONS.read_text(encoding="utf-8"))["questions"]
    if args.cau:
        items = [i for i in items if i["id"] in args.cau]
    test = {json.loads(line)["question"].strip().lower() for line in TEST_SET.read_text(encoding="utf-8").splitlines() if line.strip()}
    leaked = [i["id"] for i in items if i["question"].strip().lower() in test]
    if leaked:
        raise SystemExit(f"Câu demo trùng tập test, hãy đổi: {leaked}")

    print(f"\n{len(items)} câu demo (mỗi câu gọi AI 1 đến 2 lần):")
    with _connect() as conn:
        for n, item in enumerate(items):
            if n:
                time.sleep(GAP_SECONDS)
            started = time.monotonic()
            try:
                good, note = check_question(item, conn)
            except Exception as exc:  # noqa: BLE001 — một câu hỏng không làm dừng cả buổi kiểm tra
                conn.rollback()
                good, note = False, f"lỗi: {type(exc).__name__}: {str(exc)[:120]}"
            passed &= good
            print(f"  {'ĐẠT ' if good else 'HỎNG'}  {item['id']}  [{item['role']}]  {item['question']}")
            print(f"        {note}  ({time.monotonic() - started:.1f}s)")
    print("\nTất cả đều đạt." if passed else "\nCó mục HỎNG: thử lại câu đó vài lần, vẫn hỏng thì đổi câu khác trong data/demo_questions.json.")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
