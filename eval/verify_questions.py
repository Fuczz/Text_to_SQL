"""Xác minh bộ câu hỏi đánh giá trên CSDL (NV3.10): chạy từng gold_sql và ghi báo cáo.

    python eval/verify_questions.py --database-url postgresql://readonly_ai:<mật khẩu>@127.0.0.1:55432/postgres

Không truyền --database-url thì dùng DEMO_DATABASE_URL trong .env. Phải là role readonly_ai
(để RLS có hiệu lực) trên CSDL đã chạy migration 003 + data/seed/seed.py.

Với mỗi câu, kiểm tra:
1. gold_sql qua được SQL Guard với vai trò của câu (semantic layer v2).
2. Chạy được dưới đúng vai trò (set_config app.role / app.khoa_id / app.ma_sv như backend).
3. Có từ 1 đến 200 dòng (Guard luôn thêm LIMIT 200) và không phải toàn NULL.
4. Có ORDER BY thì khóa sắp xếp không bị trùng giữa các dòng, kể cả dòng ngay sau LIMIT;
   nếu trùng, đáp án phụ thuộc may rủi về thứ tự → phải sửa câu hỏi.
Kết quả ghi vào eval/BAO_CAO_XAC_MINH.md. Thoát với mã 1 nếu có câu lỗi.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.setdefault("SEMANTIC_LAYER_PATH", "data/semantic_layer_v2.yaml")

import psycopg  # noqa: E402
import sqlglot  # noqa: E402
from dotenv import load_dotenv  # noqa: E402
from sqlglot import exp  # noqa: E402

from ai.semantic import allowed_tables_for_role  # noqa: E402
from ai.types import UserContext  # noqa: E402
from backend.app.guard import check_sql  # noqa: E402

MAX_ROWS = 200


def _user(item: dict) -> UserContext:
    role = item.get("role", "admin")
    return UserContext(user_id="verify", role=role, allowed_tables=allowed_tables_for_role(role),
                       khoa_id=item.get("khoa_id"), ma_sv=item.get("ma_sv"))


def _run(conn, sql: str, user: UserContext):
    with conn.cursor() as cur:
        cur.execute(
            "SELECT set_config('app.role', %s, true), set_config('app.khoa_id', %s, true),"
            " set_config('app.ma_sv', %s, true)",
            (user.role, "" if user.khoa_id is None else str(user.khoa_id), user.ma_sv or ""),
        )
        cur.execute(sql)
        return cur.fetchall()


def _order_key_sql(sql: str) -> tuple[str, int, int | None] | None:
    """Câu SQL trả về khóa sắp xếp của câu ngoài cùng (thêm 1 dòng nếu có LIMIT).
    Trả về (sql, số cột khóa, limit) hoặc None nếu câu ngoài cùng không có ORDER BY."""
    stmt = sqlglot.parse_one(sql, read="postgres")
    order = stmt.args.get("order")
    if not isinstance(stmt, exp.Select) or order is None:
        return None
    # ORDER BY <bí danh của cột SELECT> → thay bằng biểu thức gốc của bí danh đó
    aliases = {e.alias: e.this for e in stmt.expressions if isinstance(e, exp.Alias)}
    keys = []
    for o in order.expressions:
        key = o.this
        if isinstance(key, exp.Column) and not key.table and key.name in aliases:
            key = aliases[key.name]
        keys.append(key.copy())
    probe = stmt.copy()
    probe.set("expressions", [k.as_(f"_k{i}") for i, k in enumerate(keys)])
    for o, k in zip(probe.args["order"].expressions, keys):
        o.set("this", k.copy())
    limit = stmt.args.get("limit")
    n = None
    if limit is not None:
        n = int(limit.expression.this)
        probe = probe.limit(n + 1)
    return probe.sql(dialect="postgres"), len(keys), n


def _preview(rows) -> str:
    def cell(v):
        if isinstance(v, float):
            return f"{v:.4g}"
        s = str(v)
        return s if len(s) <= 28 else s[:25] + "..."
    first = ", ".join(cell(v) for v in rows[0])
    return f"{first}" + (f" … (+{len(rows) - 1} dòng)" if len(rows) > 1 else "")


def verify(items: list[dict], url: str) -> list[dict]:
    report = []
    with psycopg.connect(url, prepare_threshold=None) as conn:
        conn.read_only = True
        for item in items:
            user = _user(item)
            problems: list[str] = []
            rows = []
            guard = check_sql(item["gold_sql"], user)
            if not guard.allowed:
                problems.append(f"Guard chặn: {guard.reason}")
            try:
                rows = _run(conn, item["gold_sql"], user)
            except psycopg.Error as exc:
                problems.append(f"Lỗi SQL: {str(exc).strip().splitlines()[0]}")
            finally:
                conn.rollback()
            if not problems:
                if not rows:
                    problems.append("Không có dòng nào")
                elif len(rows) > MAX_ROWS:
                    problems.append(f"{len(rows)} dòng > {MAX_ROWS} (Guard sẽ cắt)")
                elif all(v is None for r in rows for v in r):
                    problems.append("Toàn NULL")
                probe = _order_key_sql(item["gold_sql"])
                if probe:
                    try:
                        keys = [tuple(r) for r in _run(conn, probe[0], user)]
                    except psycopg.Error as exc:
                        keys = []
                        problems.append(f"Không kiểm tra được thứ tự: {str(exc).strip().splitlines()[0]}")
                    finally:
                        conn.rollback()
                    dup = [k for k, c in Counter(keys).items() if c > 1]
                    if probe[2] is not None and len(keys) > probe[2] and keys[probe[2] - 1] == keys[probe[2]]:
                        problems.append(f"Trùng giá trị ở chỗ cắt LIMIT {probe[2]}: {keys[probe[2]]}")
                    elif dup:
                        problems.append(f"Khóa ORDER BY trùng giữa các dòng: {dup[0]}")
            report.append({**item, "rows": len(rows), "preview": _preview(rows) if rows else "",
                           "problems": problems})
    return report


def write_report(report: list[dict], path: Path) -> None:
    ok = sum(not r["problems"] for r in report)
    by = Counter((r["split"], r["difficulty"]) for r in report)
    roles = Counter(r["role"] for r in report)
    tags = Counter(t for r in report for t in r["tags"])
    lines = [
        "# Báo cáo xác minh bộ câu hỏi đánh giá (NV3.10)",
        "",
        f"Sinh bởi `eval/verify_questions.py` lúc {datetime.now():%Y-%m-%d %H:%M}. "
        "CSDL: migration 001→003 + `data/seed/seed.py` (SEED=2026), chạy bằng role `readonly_ai` "
        "dưới đúng vai trò của từng câu; Guard dùng `data/semantic_layer_v2.yaml`.",
        "",
        f"**Kết quả: {ok}/{len(report)} câu đạt.**",
        "",
        "| Tập | Dễ | Trung bình | Khó | Tổng |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for split in ("dev", "test"):
        e, m, h = (by[(split, lv)] for lv in ("easy", "medium", "hard"))
        lines.append(f"| {split} | {e} | {m} | {h} | {e + m + h} |")
    lines += ["", "Vai trò: " + ", ".join(f"{k} {v}" for k, v in roles.most_common()) + ".",
              "", "Tags: " + ", ".join(f"`{k}` {v}" for k, v in sorted(tags.items())) + ".", ""]
    bad = [r for r in report if r["problems"]]
    if bad:
        lines += ["## Câu cần sửa", ""]
        lines += [f"- **{r['id']}**: {'; '.join(r['problems'])}" for r in bad]
        lines.append("")
    lines += ["## Từng câu", "",
              "| id | Tập | Độ khó | Vai trò | Câu hỏi | Số dòng | Dòng đầu của đáp án | Đạt |",
              "| --- | --- | --- | --- | --- | ---: | --- | :---: |"]
    for r in report:
        who = r["role"] + (f" (khoa {r['khoa_id']})" if r.get("khoa_id") else "") + (
            f" ({r['ma_sv']})" if r.get("ma_sv") else "")
        question = r["question"].replace("|", "\\|")
        preview = r["preview"].replace("|", "\\|")
        lines.append(f"| {r['id']} | {r['split']} | {r['difficulty']} | {who} | {question} | {r['rows']} | "
                     f"{preview} | {'✅' if not r['problems'] else '❌'} |")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--database-url", default=os.getenv("DEMO_DATABASE_URL"))
    parser.add_argument("--report", default="eval/BAO_CAO_XAC_MINH.md")
    args = parser.parse_args()
    if not args.database_url:
        sys.exit("Thiếu --database-url (hoặc DEMO_DATABASE_URL trong .env)")

    items = []
    for split in ("dev", "test"):
        path = ROOT / "eval" / f"questions_{split}.jsonl"
        items += [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    items.sort(key=lambda it: it["id"])

    report = verify(items, args.database_url)
    write_report(report, ROOT / args.report)
    bad = [r for r in report if r["problems"]]
    for r in bad:
        print(f"[LỖI] {r['id']}: {'; '.join(r['problems'])}")
    print(f"{len(report) - len(bad)}/{len(report)} câu đạt. Báo cáo: {args.report}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
