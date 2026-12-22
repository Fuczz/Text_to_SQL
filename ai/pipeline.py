"""Pipeline sinh SQL — bản v0 (baseline).

v0: đưa toàn bộ lược đồ được phép vào prompt → LLM trả JSON → lấy SQL.
Các bước nâng cấp (tuần 3–6): RAG chọn bảng, few-shot động, hỏi lại khi mơ hồ tốt hơn.
"""
from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from string import Template
from typing import Optional

from . import llm_gateway, semantic, sql_fix
from .retrieval import retrieve_examples, retrieve_tables
from .types import AIResult, Turn, UserContext

log = logging.getLogger("ai.pipeline")

PROMPT_DIR = Path(__file__).parent / "prompts"


def _prompt(name: str) -> str:
    return (PROMPT_DIR / name).read_text(encoding="utf-8")


def _parse_json(text: str) -> dict:
    """Lấy đối tượng JSON trong phản hồi, kể cả khi LLM bọc trong ```json ... ```."""
    body = text.strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", body, re.S)
    if fenced:
        body = fenced.group(1).strip()
    start, end = body.find("{"), body.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("LLM không trả về JSON")
    return json.loads(body[start:end + 1])


def _meta(resp: llm_gateway.LLMResponse) -> dict:
    return {
        "model": resp.model,
        "tokens": resp.total_tokens,
        "llm_latency_ms": resp.latency_ms,
        "used_fallback": resp.used_fallback,
        "prompt_tokens": resp.prompt_tokens,
        "completion_tokens": resp.completion_tokens,
        "cost_usd": resp.cost_usd,
    }


def _to_result(data: dict, resp: llm_gateway.LLMResponse) -> AIResult:
    status = data.get("status") or "ok"
    if status not in ("ok", "needs_clarification"):
        status = "ok"
    sql = sql_fix.month_literals((data.get("sql") or "").strip().rstrip(";").strip()) or None
    if status == "ok" and not sql:
        return AIResult(status="error", explanation="LLM không sinh được câu SQL.", meta=_meta(resp))
    chart = data.get("chart") if isinstance(data.get("chart"), dict) else None
    return AIResult(
        status=status,
        sql=sql if status == "ok" else None,
        explanation=data.get("explanation"),
        chart_hint=chart,
        clarification=data.get("clarification"),
        suggestions=[str(s).strip()[:200] for s in data.get("suggestions") or [] if str(s).strip()][:3]
        if isinstance(data.get("suggestions"), list) else [],
        meta=_meta(resp),
    )


def _fmt_examples(examples: list[dict]) -> str:
    return "\n\n".join(f"Hỏi: {e['question']}\nSQL: {e['sql']}" for e in examples) or "(chưa có)"


def _fmt_history(history: Optional[list[Turn]]) -> str:
    if not history:
        return "(không có)"
    return "\n".join(f"- {t.question}" + (f"\n  SQL: {t.sql}" if t.sql else "") for t in history[-3:])


def _fmt_user(ctx: UserContext) -> str:
    """Người hỏi là ai, để hiểu đúng "của tôi". Chỉ giúp viết SQL đúng ý; quyền xem dữ liệu do RLS quyết định."""
    if ctx.role == "nguoi_ban" and ctx.cua_hang_id is not None:
        return (
            f"Người bán, chủ cửa hàng có cua_hang_id = {int(ctx.cua_hang_id)}. "
            f'"Của tôi", "shop tôi", "cửa hàng mình" hoặc câu hỏi không nêu cửa hàng nào: lọc cua_hang_id = {int(ctx.cua_hang_id)}. '
            "Người này không xem được đơn hàng và doanh thu của cửa hàng khác; nếu họ hỏi tới, trả về needs_clarification và nói rõ điều đó."
        )
    if ctx.role == "khach_hang" and re.fullmatch(r"[A-Za-z0-9]+", ctx.ma_kh or ""):
        return f"Khách hàng có ma_kh = '{ctx.ma_kh}'. \"Của tôi\", \"tôi đã mua\": lọc ma_kh = '{ctx.ma_kh}'. Người này chỉ xem được đơn của chính mình."
    if ctx.role in ("admin", "quan_ly"):
        return 'Người quản lý toàn sàn. "Của tôi", "sàn mình" nghĩa là toàn bộ các cửa hàng.'
    return "(không rõ)"


def _call(user_prompt: str, model: Optional[str], temperature: float = 0.0) -> AIResult:
    try:
        resp = llm_gateway.chat(_prompt("system.md"), user_prompt, model=model, temperature=temperature, json_mode=True)
    except llm_gateway.LLMError:        # chi tiết từng model đã nằm trong nhật ký máy chủ; người hỏi chỉ cần biết phải làm gì
        return AIResult(status="error", explanation="Các dịch vụ AI đang quá tải hoặc hết lượt nên chưa trả lời được. Hãy hỏi lại sau vài phút.")
    try:
        return _to_result(_parse_json(resp.text), resp)
    except (ValueError, json.JSONDecodeError) as exc:
        log.warning("Không đọc được phản hồi của %s: %s", resp.model, exc)
        return AIResult(status="error", explanation="AI trả lời sai định dạng. Hãy hỏi lại.", meta=_meta(resp))


def build_context(question: str, user_ctx: UserContext) -> tuple[Optional[list[str]], list[dict], str]:
    """(bảng được mô tả chi tiết, câu mẫu, phần lược đồ) đưa vào prompt sinh SQL."""
    examples = retrieve_examples(question, k=5, user=user_ctx)
    tables = retrieve_tables(question, user_ctx.allowed_tables, examples)
    others = None
    if tables is not user_ctx.allowed_tables and tables is not None:
        chosen = {t.lower() for t in tables}
        permitted = None if user_ctx.allowed_tables is None else {t.lower() for t in user_ctx.allowed_tables}
        others = [t for t in semantic.load_semantic_layer()["tables"]
                  if t.lower() not in chosen and (permitted is None or t.lower() in permitted)]
    return tables, examples, semantic.render_schema(tables, others, user_ctx.approval_tables)


def generate_sql(
    question: str,
    user_ctx: UserContext,
    history: Optional[list[Turn]] = None,
    *,
    model: Optional[str] = None,
) -> AIResult:
    # Câu hỏi nối tiếp ("còn tháng trước thì sao?") thiếu ngữ cảnh: ghép lượt gần nhất để chọn đúng bảng.
    topic = f"{history[-1].question} {question}" if history else question
    _, examples, schema = build_context(topic, user_ctx)
    user_prompt = Template(_prompt("generate_sql.md")).safe_substitute(
        schema=schema,
        examples=_fmt_examples(examples),
        history=_fmt_history(history),
        user=_fmt_user(user_ctx),
        question=question,
    )
    return _call(user_prompt, model)


def second_opinion(question: str, user_ctx: UserContext, history: Optional[list[Turn]] = None, *,
                   used_model: Optional[str] = None, again: bool = False) -> AIResult:
    """Viết lại câu SQL từ đầu để so với câu đã có. AI không được cho xem câu đó.

    Lần đầu: bỏ câu mẫu, đưa toàn bộ lược đồ, ưu tiên model khác. again: cách đưa bài như thường nhưng cho câu chữ đa dạng hơn."""
    if again:
        topic = f"{history[-1].question} {question}" if history else question
        _, examples, schema = build_context(topic, user_ctx)
        model = None
    else:
        examples, schema = [], semantic.render_schema(user_ctx.allowed_tables, None, user_ctx.approval_tables)
        model = llm_gateway.other_model(used_model)
    prompt = Template(_prompt("generate_sql.md")).safe_substitute(
        schema=schema, examples=_fmt_examples(examples), history=_fmt_history(history), user=_fmt_user(user_ctx), question=question)
    result = _call(prompt, model, 0.7 if again else 0.0)
    if model and result.status == "error" and not result.meta:      # model kia không gọi được: dùng model nào còn chạy
        result = _call(prompt, None)
    return result


def repair_sql(
    question: str,
    bad_sql: str,
    error: str,
    user_ctx: UserContext,
    *,
    model: Optional[str] = None,
) -> AIResult:
    user_prompt = Template(_prompt("repair_sql.md")).safe_substitute(
        schema=semantic.render_schema(user_ctx.allowed_tables, None, user_ctx.approval_tables),
        user=_fmt_user(user_ctx),
        question=question,
        bad_sql=bad_sql,
        error=error,
    )
    return _call(user_prompt, model)
