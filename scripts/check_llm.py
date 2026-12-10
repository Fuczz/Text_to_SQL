"""Kiểm tra key OpenAI và Gemini đã điền đúng chưa.

    python scripts/check_llm.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")

from ai.llm_gateway import LLMError, chat, configured_models  # noqa: E402


def main() -> int:
    for key in ("OPENAI_API_KEY", "GEMINI_API_KEY"):
        print(f"{key}: {'đã điền' if os.getenv(key) else 'CHƯA ĐIỀN'}")

    models = configured_models()
    if not models:
        print("Chưa đặt LLM_PRIMARY_MODEL / LLM_FALLBACK_MODEL trong .env")
        return 1

    failed = 0
    for model in models:
        try:
            resp = chat("Bạn là trợ lý kiểm tra kết nối.", "Chỉ trả lời đúng một từ: OK", model=model)
            print(f"[OK]   {model}: {resp.text.strip()[:40]!r} · {resp.latency_ms} ms · {resp.total_tokens} token")
        except LLMError as exc:
            failed += 1
            print(f"[LỖI]  {model}: {exc}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
