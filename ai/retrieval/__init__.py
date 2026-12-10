"""RAG lược đồ + câu mẫu.

Bản v0 (baseline) chưa dùng vector: pipeline đưa toàn bộ lược đồ được phép vào prompt
và chưa có câu mẫu. Người 1 thay dần từ tuần 3:

1. retrieve_examples: nhúng câu hỏi (embedding của OpenAI hoặc Gemini qua LiteLLM),
   tìm k câu gần nhất trong app.few_shot_examples bằng pgvector (chỉ lấy verified = true).
2. retrieve_tables: chọn các bảng liên quan nhất thay vì đưa cả lược đồ.

Nhớ đo trước/sau bằng eval/run_eval.py để có số liệu ablation cho báo cáo.
"""
from __future__ import annotations

from typing import Optional


def retrieve_examples(question: str, k: int = 5) -> list[dict]:
    """Trả về [{'question': ..., 'sql': ...}, ...]. v0: chưa có câu mẫu."""
    return []


def retrieve_tables(question: str, allowed: Optional[list[str]]) -> Optional[list[str]]:
    """v0: giữ nguyên danh sách bảng được phép (đưa toàn bộ vào prompt)."""
    return allowed
