"""Điều phối một câu hỏi (vòng điều phối trong hợp đồng B).

generate_sql → check_sql → chạy trên schema demo → nếu lỗi thì repair_sql (tối đa N lần)
→ trả AskResponse và ghi app.query_logs.
"""
from __future__ import annotations

import logging
import time
from typing import Any, Optional

from sqlalchemy import text

from ai import pipeline
from ai.types import AIResult, Turn, UserContext
from backend.app.config import settings
from backend.app.db import QueryError, app_engine, quick, run_readonly
from backend.app.guard import check_sql
from backend.app.schemas import AskResponse

log = logging.getLogger("backend.ask")


def _infer_chart(columns: list[dict]) -> Optional[dict[str, Any]]:
    """Gợi ý biểu đồ đơn giản khi AI không đề xuất: cột chữ đầu tiên × cột số đầu tiên."""
    if len(columns) < 2:
        return None
    x = next((c["name"] for c in columns if c["type"] == "text"), None)
    y = next((c["name"] for c in columns if c["type"] == "numeric"), None)
    return {"type": "bar", "x": x, "y": y} if x and y else None


def _log(user: UserContext, question: str, resp: AskResponse, attempts: int,
         latency_ms: int, blocked_reason: Optional[str], conversation_id: Optional[str]) -> Optional[str]:
    try:
        with quick(app_engine) as conn:
            query_id = conn.execute(
                text(
                    "INSERT INTO app.query_logs"
                    " (user_id, conversation_id, question, sql, status, blocked_reason, attempts, latency_ms, model, tokens)"
                    " VALUES (:uid, :cid, :q, :sql, :status, :reason, :attempts, :latency, :model, :tokens)"
                    " RETURNING id"
                ),
                {
                    "uid": user.user_id, "cid": conversation_id, "q": question, "sql": resp.sql, "status": resp.status,
                    "reason": blocked_reason, "attempts": attempts, "latency": latency_ms,
                    "model": resp.meta.get("model"), "tokens": resp.meta.get("tokens"),
                },
            ).scalar_one()
        return str(query_id)
    except Exception:  # noqa: BLE001 — lỗi ghi log không được làm hỏng câu trả lời
        log.exception("Không ghi được query_logs")
        return None


def ask(question: str, user: UserContext, history: Optional[list[Turn]] = None,
        conversation_id: Optional[str] = None) -> AskResponse:
    started = time.perf_counter()
    attempts = 1
    tokens = 0
    blocked_reason: Optional[str] = None

    def finish(**fields: Any) -> AskResponse:
        meta = dict(result.meta)
        meta.update(attempts=attempts, tokens=tokens, latency_ms=int((time.perf_counter() - started) * 1000))
        resp = AskResponse(meta=meta, **fields)
        resp.query_id = _log(user, question, resp, attempts, meta["latency_ms"], blocked_reason, conversation_id)
        return resp

    result: AIResult = pipeline.generate_sql(question, user, history or [])
    tokens += int(result.meta.get("tokens", 0) or 0)

    if result.status == "needs_clarification":
        return finish(status="needs_clarification", clarification=result.clarification,
                      explanation=result.explanation)
    if result.status == "error" or not result.sql:
        return finish(status="error", explanation=result.explanation or "Không sinh được SQL.")

    sql = result.sql
    while True:
        guard = check_sql(sql, user, settings.max_rows)
        error_message: Optional[str] = None

        if guard.allowed:
            try:
                columns, rows, truncated = run_readonly(guard.safe_sql, user, settings.max_rows)
                sql = guard.safe_sql
                break
            except QueryError as exc:
                error_message = str(exc)
        elif guard.retryable:
            error_message = guard.reason
        else:
            blocked_reason = guard.reason
            return finish(status="blocked", sql=sql,
                          explanation=f"Câu truy vấn bị chặn vì lý do an toàn: {guard.reason}")

        # SQL lỗi → cho AI tự sửa (tối đa max_repair_attempts lần)
        if attempts > settings.max_repair_attempts:
            return finish(status="error", sql=sql,
                          explanation=f"Không chạy được truy vấn sau {attempts} lần thử: {error_message}")
        result = pipeline.repair_sql(question, sql, error_message or "", user)
        tokens += int(result.meta.get("tokens", 0) or 0)
        attempts += 1
        if result.status != "ok" or not result.sql:
            return finish(status="error", sql=sql, explanation=result.explanation or "AI không sửa được truy vấn.")
        sql = result.sql

    warnings: list[str] = []
    if truncated:
        warnings.append(f"Chỉ hiển thị {settings.max_rows} dòng đầu tiên.")
    if not rows:
        warnings.append("Truy vấn không trả về dòng nào. Kiểm tra lại điều kiện lọc.")

    return finish(
        status="ok",
        sql=sql,
        explanation=result.explanation,
        columns=columns,
        rows=rows,
        chart=result.chart_hint or _infer_chart(columns),
        warnings=warnings,
    )
