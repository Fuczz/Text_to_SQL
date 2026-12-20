"""Dựng cả bảng theo dõi từ một câu mô tả: một lần gọi AI trả về nhiều ô, mỗi ô là một câu hỏi kèm câu SQL."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Optional

from . import llm_gateway, semantic
from .pipeline import _fmt_user, _meta, _parse_json, _prompt
from .types import UserContext

MAX_TILES = 6

OUTPUT = f"""Việc của bạn lần này: dựng một bảng theo dõi theo mô tả của người dùng, gồm 4 đến {MAX_TILES} ô (ít hơn nếu người dùng nêu rõ số ô).
- Mỗi ô trả lời một câu hỏi riêng và có MỘT câu SELECT theo các quy tắc trên. Các ô không lặp ý nhau.
- Số liệu phải tự đúng khi mở lại vào ngày khác: thời gian tương đối thì tính từ CURRENT_DATE, không ghi cứng ngày hôm nay.
- Có ít nhất một ô theo thời gian (biểu đồ "line") và một ô so sánh các nhóm (biểu đồ "bar"), nếu hợp với mô tả. Ô so sánh lấy tối đa 10 dòng.
- Ô chỉ có một con số thì trả về một dòng, chart là null.
- Không dùng bảng cần phê duyệt.

Chỉ trả lời bằng MỘT đối tượng JSON, không thêm chữ nào khác:
{{
  "status": "ok" hoặc "needs_clarification",
  "clarification": "câu hỏi lại ngắn" hoặc null,
  "tiles": [{{"title": "tên ô, tối đa 60 ký tự", "question": "câu hỏi tiếng Việt đầy đủ ý mà ô này trả lời", "sql": "câu SELECT",
             "chart": {{"type": "bar" hoặc "line", "x": "tên cột", "y": "tên cột"}} hoặc null}}]
}}"""


@dataclass
class TileDraft:
    title: str
    question: str
    sql: str
    chart: Optional[dict[str, Any]] = None


@dataclass
class BoardDraft:
    tiles: list[TileDraft] = field(default_factory=list)
    message: Optional[str] = None               # có khi không dựng được
    meta: dict[str, Any] = field(default_factory=dict)


def _tile(raw: Any) -> Optional[TileDraft]:
    if not isinstance(raw, dict):
        return None
    title, question, sql = (str(raw.get(k) or "").strip() for k in ("title", "question", "sql"))
    chart = raw.get("chart")
    chart = {k: str(chart[k])[:100] for k in ("type", "x", "y")} if isinstance(chart, dict) and all(chart.get(k) for k in ("type", "x", "y")) else None
    if chart and chart["type"] not in ("bar", "line"):
        chart = None
    sql = sql.rstrip("; \n")
    return TileDraft((title or question)[:120], (question or title)[:1000], sql, chart) if sql and (title or question) else None


def design(request: str, user: UserContext) -> BoardDraft:
    rules = _prompt("system.md").split("Chỉ trả lời bằng MỘT đối tượng JSON")[0]
    prompt = (f"LƯỢC ĐỒ (chỉ được dùng các bảng dưới đây):\n{semantic.render_schema(user.allowed_tables, None, [])}\n\n"
              f"NGƯỜI DÙNG:\n{_fmt_user(user)}\n\nMÔ TẢ BẢNG CẦN DỰNG:\n{request}")
    try:
        resp = llm_gateway.chat(rules + OUTPUT, prompt, json_mode=True)
    except llm_gateway.LLMError:
        return BoardDraft(message="Chưa gọi được AI để dựng bảng. Hãy thử lại sau.")
    meta = _meta(resp)
    try:
        data = _parse_json(resp.text)
    except (ValueError, json.JSONDecodeError):
        return BoardDraft(message="Không đọc được phản hồi của AI. Hãy thử lại.", meta=meta)
    raw = data.get("tiles") if isinstance(data.get("tiles"), list) else []
    tiles = [t for t in map(_tile, raw) if t][:MAX_TILES]
    if data.get("status") == "needs_clarification" or not tiles:
        return BoardDraft(message=str(data.get("clarification") or "AI chưa dựng được ô nào. Hãy mô tả rõ hơn bạn muốn theo dõi gì."), meta=meta)
    return BoardDraft(tiles, meta=meta)
