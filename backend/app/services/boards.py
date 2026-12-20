"""Dựng bản nháp của bảng theo dõi từ một câu mô tả. Từng ô vẫn qua Guard và quyền của người hỏi như một câu hỏi thường."""
from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from ai import board, pipeline
from ai.types import UserContext
from backend.app.db import QueryError, TooExpensive
from backend.app.schemas import AskResponse
from backend.app.services import ask_service, runner


def _fill(tile: board.TileDraft, user: UserContext) -> tuple[dict[str, Any], dict[str, Any], int]:
    """(ô để hiển thị, token và chi phí sửa lỗi, số ms). Câu lỗi được AI sửa một lần."""
    started = time.perf_counter()
    usage, sql, model = ask_service.Usage(), tile.sql, None
    out: dict[str, Any] = {"title": tile.title, "question": tile.question, "query_id": None, "data": None, "message": None, "sql": sql}
    for attempt in (1, 2):
        try:
            outcome = runner.run(sql, user)
            out["data"] = {"sql": outcome.sql, **ask_service.read(outcome, tile.chart)}
            out["sql"] = outcome.sql
            break
        except runner.NeedsApproval:
            out["message"] = "Ô này dùng dữ liệu nhạy cảm, cần admin duyệt. Hãy hỏi riêng ở mục Hỏi đáp."
            break
        except TooExpensive:
            out["message"] = "Ô này đọc quá nhiều dữ liệu nên không chạy."
            break
        except (runner.Blocked, QueryError) as exc:
            if attempt == 2 or (isinstance(exc, runner.Blocked) and not exc.retryable):
                out["message"] = "Không chạy được ô này."
                break
            fixed = pipeline.repair_sql(tile.question, sql, str(exc), user)
            usage.add(fixed.meta)
            model = fixed.meta.get("model")
            if fixed.status != "ok" or not fixed.sql:
                out["message"] = "Không chạy được ô này."
                break
            sql = out["sql"] = fixed.sql
    return out, {"model": model, **usage.meta()}, int((time.perf_counter() - started) * 1000)


def draft(request: str, user: UserContext) -> dict[str, Any]:
    started = time.perf_counter()
    plan = board.design(request, user)
    spent = int((time.perf_counter() - started) * 1000)
    if not plan.tiles:
        if plan.meta:
            ask_service.write_log(user, f"Tạo bảng: {request}", AskResponse(status="error", meta=plan.meta), 1, spent, None, None)
        return {"tiles": [], "message": plan.message, "latency_ms": spent}

    with ThreadPoolExecutor(max_workers=3) as pool:
        filled = list(pool.map(lambda t: _fill(t, user), plan.tiles))
    tiles = []
    for i, (tile, meta, latency) in enumerate(filled):
        if i == 0:          # lần gọi AI chung của cả bảng ghi vào ô đầu
            total = ask_service.Usage()
            total.add(plan.meta)
            total.add(meta)
            meta, latency = {"model": plan.meta.get("model"), **total.meta()}, latency + spent
        sql = tile.pop("sql")
        resp = AskResponse(status="ok" if tile["data"] else "error", sql=sql, meta=meta)
        query_id = ask_service.write_log(user, tile["question"], resp, 1, latency, None, None)
        tiles.append({**tile, "query_id": query_id if tile["data"] else None})
    return {"tiles": tiles, "message": None, "latency_ms": int((time.perf_counter() - started) * 1000)}
