"""Đo Execution Accuracy của pipeline AI trên bộ câu hỏi.

Một câu được tính là ĐÚNG khi kết quả chạy SQL của AI trùng với kết quả chạy gold_sql.
In ra hai con số (chi tiết cách so khớp ở eval/matching.py):
- chặt: kết quả của AI có đúng các cột như gold.
- chứa đủ cột: kết quả của AI được phép có thêm cột, miễn chứa đủ các cột của gold.
Kèm thống kê theo mức độ khó và theo tags. Với câu sai, file kết quả lưu lại prompt và
phản hồi thô của LLM ở từng lượt gọi (trường "llm_calls") để phân tích lỗi.

Ví dụ:
    python eval/run_eval.py                                   # bộ dev, model trong .env
    python eval/run_eval.py --self-check                      # kiểm tra bộ chấm: gold_sql làm dự đoán, phải 100%
    python eval/run_eval.py --model openai/<tên model>        # ép một model để so sánh
    python eval/run_eval.py --file eval/questions_test.jsonl --save --notes "baseline v0"
    python eval/run_eval.py --no-repair                       # ablation: tắt tự sửa lỗi
    python eval/run_eval.py --no-rag                          # ablation: tắt câu mẫu và chọn bảng
    python eval/run_eval.py --ids q004,q036 --model gemini/<tên model>   # chạy thử vài câu
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")

import psycopg  # noqa: E402

from ai import llm_gateway, pipeline, retrieval  # noqa: E402
from ai.semantic import allowed_tables_for_role, approval_tables_for_role  # noqa: E402
from ai.types import AIResult, UserContext  # noqa: E402
from backend.app.guard import check_sql  # noqa: E402
from eval.matching import match_relaxed, match_strict  # noqa: E402


# ---------------------------------------------------------------------------
# Ghi lại prompt và phản hồi của LLM.
# pipeline gọi llm_gateway.chat qua thuộc tính của module, nên bọc hàm này ở đây là bắt
# được mọi lượt gọi mà không phải sửa pipeline hay thêm trường vào AIResult (hợp đồng B).
# ---------------------------------------------------------------------------
_llm_calls: list[dict] = []
_original_chat = llm_gateway.chat


_gap = 0.0          # giây tối thiểu giữa hai lượt gọi (--rpm), để không vượt hạn mức mỗi phút của gói miễn phí
_last_call = 0.0
_waited = 0.0       # thời gian chờ theo nhịp, trừ ra khỏi độ trễ của câu


def _wait(seconds: float) -> None:
    global _waited
    seconds = max(0.0, seconds)
    _waited += seconds
    time.sleep(seconds)


def _paced_chat(system: str, user: str, **kwargs):
    """Gọi đúng nhịp; lỡ vượt hạn mức phút hoặc model quá tải thì chờ rồi thử lại, hết hạn mức ngày thì báo lỗi."""
    global _last_call
    for wait in (30, 60, None):
        _wait(_last_call + _gap - time.monotonic())
        _last_call = time.monotonic()
        try:
            return _original_chat(system, user, **kwargs)
        except llm_gateway.LLMError as exc:
            temporary = "PerMinute" in str(exc) or "ServiceUnavailable" in str(exc) or "Timeout" in str(exc)
            if not _gap or wait is None or not temporary or "PerDay" in str(exc):
                raise
            _wait(wait)


def _recording_chat(system: str, user: str, **kwargs):
    call = {"system": system, "user": user, "response": None, "model": None, "error": None}
    _llm_calls.append(call)
    try:
        resp = _paced_chat(system, user, **kwargs)
    except Exception as exc:
        call["error"] = str(exc)
        raise
    call["response"], call["model"] = resp.text, resp.model
    return resp


llm_gateway.chat = _recording_chat


def _run(conn, sql: str, user: UserContext):
    with conn.cursor() as cur:
        cur.execute(
            "SELECT set_config('app.role', %s, true), set_config('app.cua_hang_id', %s, true),"
            " set_config('app.ma_kh', %s, true)",
            (user.role, "" if user.cua_hang_id is None else str(user.cua_hang_id), user.ma_kh or ""),
        )
        cur.execute(sql)
        return cur.fetchall()


def _user_for(item: dict) -> UserContext:
    role = item.get("role", "admin")
    return UserContext(
        user_id="eval", role=role, allowed_tables=allowed_tables_for_role(role),
        cua_hang_id=item.get("cua_hang_id"), ma_kh=item.get("ma_kh"),
        approval_tables=approval_tables_for_role(role),
    )


def _generate(item: dict, user: UserContext, model: Optional[str], self_check: bool) -> AIResult:
    if self_check:
        # Không gọi LLM: dùng chính gold_sql làm dự đoán để kiểm tra bộ chấm và đường chạy SQL.
        return AIResult(status="ok", sql=item["gold_sql"], explanation="self-check", meta={"tokens": 0})
    return pipeline.generate_sql(item["question"], user, model=model)


def _tally(results: list[dict], key) -> dict:
    """Đếm đúng (chặt / chứa đủ cột) theo nhóm. key(r) trả về danh sách nhóm của một câu."""
    groups: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
    for r in results:
        for g in key(r):
            groups[g][0] += int(r["correct"])
            groups[g][1] += int(r["correct_relaxed"])
            groups[g][2] += 1
    return {g: {"correct": c, "correct_relaxed": cr, "total": t} for g, (c, cr, t) in sorted(groups.items())}


def evaluate(path: Path, model: Optional[str], repair: bool, limit: Optional[int],
             self_check: bool = False, ids: Optional[set[str]] = None) -> dict:
    items = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if ids:
        items = [i for i in items if i["id"] in ids]
    if limit:
        items = items[:limit]

    results, unanswered = [], []
    with psycopg.connect(os.environ["DEMO_DATABASE_URL"], prepare_threshold=None) as conn:
        conn.read_only = True
        for item in items:
            user = _user_for(item)
            started = time.perf_counter()
            waited = _waited
            _llm_calls.clear()
            record = {"id": item["id"], "difficulty": item.get("difficulty", "?"),
                      "tags": item.get("tags", []), "question": item["question"]}

            ai = _generate(item, user, model, self_check)
            if _llm_calls and _llm_calls[-1]["error"]:
                # Nhà cung cấp quá tải hoặc hết hạn mức: chưa có câu trả lời để chấm, không tính là sai.
                unanswered.append({"id": item["id"], "error": _llm_calls[-1]["error"][:300]})
                print(f"[KHÔNG GỌI ĐƯỢC AI] {item['id']}: {_llm_calls[-1]['error'][:150]}")
                continue
            tokens = int(ai.meta.get("tokens", 0) or 0)
            attempts, error = 1, None
            predicted_rows = None
            sql = ai.sql

            while ai.status == "ok" and sql:
                guard = check_sql(sql, user)
                if not guard.allowed and not guard.retryable:
                    error = f"blocked: {guard.reason}"
                    break
                try:
                    if not guard.allowed:
                        raise psycopg.Error(guard.reason)
                    predicted_rows = _run(conn, guard.safe_sql, user)
                    conn.rollback()
                    break
                except psycopg.Error as exc:
                    conn.rollback()
                    error = str(exc).strip()
                    if self_check or not repair or attempts > 2:
                        break
                    ai = pipeline.repair_sql(item["question"], sql, error, user, model=model)
                    tokens += int(ai.meta.get("tokens", 0) or 0)
                    attempts += 1
                    sql = ai.sql

            try:
                gold_rows = _run(conn, item["gold_sql"], user)
            except psycopg.Error as exc:
                conn.rollback()
                print(f"[GOLD LỖI] {item['id']}: gold_sql chạy không được — sửa lại trong file câu hỏi: {exc}")
                continue
            conn.rollback()
            ordered = "order by" in item["gold_sql"].lower()
            correct = predicted_rows is not None and match_strict(predicted_rows, gold_rows, ordered)
            correct_relaxed = predicted_rows is not None and match_relaxed(predicted_rows, gold_rows, ordered)

            record.update(
                status=ai.status, sql=sql, correct=correct, correct_relaxed=correct_relaxed,
                attempts=attempts, tokens=tokens,
                error=None if correct_relaxed else (error or ai.clarification or ai.explanation),
                latency_ms=int((time.perf_counter() - started - (_waited - waited)) * 1000),
            )
            if not correct:
                # Lưu cả câu "thừa cột" để xem AI đã trả thêm gì.
                record["llm_calls"] = [dict(c) for c in _llm_calls]
                record["gold_sql"] = item["gold_sql"]
            results.append(record)
            label = "ĐÚNG" if correct else ("THỪA CỘT" if correct_relaxed else "SAI ")
            print(f"[{label}] {item['id']} ({record['difficulty']}) {item['question']}")
            if not correct_relaxed and record["error"]:
                print(f"        ↳ {record['error'][:200]}")

    correct = sum(int(r["correct"]) for r in results)
    correct_relaxed = sum(int(r["correct_relaxed"]) for r in results)
    return {
        "model": "self-check (gold_sql)" if self_check else (model or (llm_gateway.configured_models() or ["?"])[0]),
        "total": len(results),
        "unanswered": unanswered,
        "correct": correct,
        "accuracy": correct / len(results) if results else 0.0,
        "correct_relaxed": correct_relaxed,
        "accuracy_relaxed": correct_relaxed / len(results) if results else 0.0,
        "by_difficulty": _tally(results, lambda r: [r["difficulty"]]),
        "by_tag": _tally(results, lambda r: r["tags"] or ["(không có tag)"]),
        "avg_latency_ms": int(sum(r["latency_ms"] for r in results) / max(len(results), 1)),
        "avg_tokens": int(sum(r["tokens"] for r in results) / max(len(results), 1)),
        "results": results,
    }


def _print_groups(title: str, groups: dict) -> None:
    print(title)
    for name, s in groups.items():
        print(f"  {name:>14}: chặt {s['correct']}/{s['total']} · chứa đủ cột {s['correct_relaxed']}/{s['total']}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Chạy bộ đánh giá Text-to-SQL")
    parser.add_argument("--file", default="eval/questions_dev.jsonl")
    parser.add_argument("--model", default=None, help="ép một model, ví dụ openai/<tên model>")
    parser.add_argument("--no-repair", action="store_true", help="tắt bước tự sửa lỗi (ablation)")
    parser.add_argument("--no-rag", action="store_true", help="tắt câu mẫu và chọn bảng (ablation)")
    parser.add_argument("--ids", default="", help="chỉ chạy các câu này, cách nhau bằng dấu phẩy")
    parser.add_argument("--self-check", action="store_true",
                        help="dùng gold_sql làm dự đoán, không gọi LLM; kết quả phải là 100%%")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--rpm", type=float, default=0, help="số lượt gọi AI tối đa mỗi phút (gói Gemini miễn phí: 10)")
    parser.add_argument("--save", action="store_true", help="ghi kết quả vào app.eval_runs")
    parser.add_argument("--notes", default="")
    args = parser.parse_args()
    if args.self_check and args.save:
        parser.error("--self-check chỉ để kiểm tra bộ chấm, không ghi vào app.eval_runs")

    if args.rpm:
        global _gap
        _gap = 60 / args.rpm
    if args.no_rag:
        os.environ["RETRIEVAL"] = "off"

    summary = evaluate(ROOT / args.file, args.model, repair=not args.no_repair, limit=args.limit,
                       self_check=args.self_check, ids={i.strip() for i in args.ids.split(",") if i.strip()})

    print("\n===== KẾT QUẢ =====")
    print(f"Model: {summary['model']}")
    print(f"Đúng (chặt):          {summary['correct']}/{summary['total']} = {summary['accuracy']:.1%}")
    print(f"Đúng (chứa đủ cột):   {summary['correct_relaxed']}/{summary['total']} = {summary['accuracy_relaxed']:.1%}")
    if summary["unanswered"]:
        print(f"Không gọi được AI (không tính vào điểm): {len(summary['unanswered'])} câu: "
              + ",".join(u["id"] for u in summary["unanswered"]))
    _print_groups("Theo mức độ khó:", summary["by_difficulty"])
    _print_groups("Theo tag:", summary["by_tag"])
    print(f"Độ trễ TB: {summary['avg_latency_ms']} ms · Token TB: {summary['avg_tokens']}")

    if args.self_check:
        if summary["correct"] == summary["total"]:
            print("SELF-CHECK ĐẠT: bộ chấm và đường chạy SQL hoạt động đúng.")
        else:
            print("SELF-CHECK KHÔNG ĐẠT: gold_sql không khớp với chính nó qua Guard. Xem các câu SAI ở trên.")
            sys.exit(1)
        return

    out_dir = ROOT / "eval" / "results"
    out_dir.mkdir(exist_ok=True)
    out_file = out_dir / f"{time.strftime('%Y%m%d-%H%M%S')}.json"
    out_file.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Chi tiết: {out_file.relative_to(ROOT)}")

    if args.save:
        # Cột accuracy giữ điểm chặt; điểm chứa đủ cột ghi trong config để không phải đổi schema.
        config = {"file": args.file, "repair": not args.no_repair, "limit": args.limit, "ids": args.ids,
                  "rag": retrieval.enabled(), "few_shot_embedding": os.getenv("FEW_SHOT_EMBEDDING_MODEL", ""),
                  "correct_relaxed": summary["correct_relaxed"],
                  "accuracy_relaxed": round(summary["accuracy_relaxed"], 4)}
        with psycopg.connect(os.environ["APP_DATABASE_URL"], prepare_threshold=None) as conn:
            conn.execute(
                "INSERT INTO app.eval_runs (model, config, total, correct, accuracy, notes)"
                " VALUES (%s, %s, %s, %s, %s, %s)",
                (summary["model"], json.dumps(config), summary["total"], summary["correct"],
                 round(summary["accuracy"], 4), args.notes),
            )
        print("Đã ghi vào app.eval_runs")


if __name__ == "__main__":
    main()
