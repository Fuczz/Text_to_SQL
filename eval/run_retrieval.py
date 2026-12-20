"""Đo phần truy hồi (RAG) mà không gọi LLM sinh SQL.

- Đủ bảng: phần lược đồ chi tiết chứa mọi bảng mà gold_sql dùng. Thiếu thì LLM vẫn thấy tên cột ở danh sách rút gọn.
- Câu mẫu cùng bảng: trong các câu mẫu được chọn có câu dùng đúng bộ bảng của gold_sql.
- Độ dài prompt so với khi tắt RAG.

    python eval/run_retrieval.py                                # bộ dev
    python eval/run_retrieval.py --file eval/questions_test.jsonl
    python eval/run_retrieval.py --verbose                      # in các câu thiếu bảng
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")

from ai import semantic  # noqa: E402
from ai.pipeline import build_context  # noqa: E402
from ai.retrieval import tables_in  # noqa: E402
from ai.types import UserContext  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Đo chọn bảng và câu mẫu")
    parser.add_argument("--file", default="eval/questions_dev.jsonl")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()

    items = [json.loads(line) for line in (ROOT / args.file).read_text(encoding="utf-8").splitlines() if line.strip()]
    enough = same_tables = chosen = permitted = length = full_length = 0
    for item in items:
        allowed = semantic.allowed_tables_for_role(item["role"])
        user = UserContext("eval", item["role"], allowed, item.get("cua_hang_id"), item.get("ma_kh"))
        tables, examples, schema = build_context(item["question"], user)
        everything = semantic.all_table_names() if allowed is None else {t.lower() for t in allowed}
        selected = everything if tables is None else {t.lower() for t in tables}
        gold = tables_in(item["gold_sql"])
        enough += gold <= selected
        same_tables += any(tables_in(e["sql"]) == gold for e in examples)
        chosen, permitted = chosen + len(selected), permitted + len(everything)
        length += len(schema) + sum(len(e["question"]) + len(e["sql"]) for e in examples)
        full_length += len(semantic.render_schema(allowed))
        if args.verbose and not gold <= selected:
            print(f"[THIẾU] {item['id']} {item['question']} → {', '.join(sorted(gold - selected))}")

    n = len(items)
    print(f"{args.file}: {n} câu")
    print(f"Đủ bảng:             {enough}/{n} = {enough / n:.1%}")
    print(f"Câu mẫu cùng bảng:   {same_tables}/{n} = {same_tables / n:.1%}")
    print(f"Số bảng mô tả chi tiết: {chosen / n:.1f} (trước đây {permitted / n:.1f})")
    print(f"Lược đồ + câu mẫu:   {length // n} ký tự (trước đây {full_length // n}, {length / full_length - 1:+.0%})")


if __name__ == "__main__":
    main()
