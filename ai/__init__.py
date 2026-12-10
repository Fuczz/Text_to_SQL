"""Module AI — Người 1 phụ trách.

Hai hàm backend gọi (hợp đồng B trong tài liệu khởi động):
    ai.pipeline.generate_sql(question, user_ctx, history) -> AIResult
    ai.pipeline.repair_sql(question, bad_sql, error, user_ctx) -> AIResult

Không import thư viện nặng ở đây, để test của backend chạy được mà không cần LiteLLM.
"""
