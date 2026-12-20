"""Nạp câu mẫu từ data/few_shot.jsonl vào app.few_shot_examples kèm vector (pgvector).

Chỉ cần khi muốn so câu hỏi theo nghĩa (đặt FEW_SHOT_EMBEDDING_MODEL trong .env). Không đặt thì backend so theo từ,
đọc thẳng file này và không cần nạp.

    python data/load_few_shot.py                 # dùng FEW_SHOT_EMBEDDING_MODEL trong .env
    python data/load_few_shot.py --model gemini/gemini-embedding-001

Chạy lại bao nhiêu lần cũng được: thay các câu do file này quản lý (tag "few_shot.jsonl"), không đụng câu khác.
Đổi model embedding thì phải nạp lại, vì vector của hai model không so được với nhau.
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")

import psycopg  # noqa: E402

from ai.retrieval import _file_examples, embed  # noqa: E402

OWNER_TAG = "few_shot.jsonl"


def main() -> None:
    parser = argparse.ArgumentParser(description="Nạp câu mẫu vào app.few_shot_examples")
    parser.add_argument("--model", default=os.getenv("FEW_SHOT_EMBEDDING_MODEL", "").strip())
    args = parser.parse_args()
    if not args.model:
        parser.error("chưa có model: đặt FEW_SHOT_EMBEDDING_MODEL trong .env hoặc dùng --model")

    examples = _file_examples()
    vectors = embed([e["question"] for e in examples], args.model)
    rows = [(e["question"], e["sql"], [*e["tags"], OWNER_TAG], "[" + ",".join(f"{x:.6f}" for x in v) + "]")
            for e, v in zip(examples, vectors, strict=True)]
    url = os.environ["APP_DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(url, prepare_threshold=None) as conn, conn.cursor() as cur:
        cur.execute("DELETE FROM app.few_shot_examples WHERE %s = ANY(tags)", (OWNER_TAG,))
        cur.executemany(
            "INSERT INTO app.few_shot_examples (question, sql, tags, embedding, verified)"
            " VALUES (%s, %s, %s, %s::extensions.vector, true)", rows)
    print(f"Đã nạp {len(rows)} câu mẫu ({len(vectors[0])} chiều) bằng {args.model}")


if __name__ == "__main__":
    main()
