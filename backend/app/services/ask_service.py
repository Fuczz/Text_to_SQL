"""Điều phối một câu hỏi (vòng điều phối trong hợp đồng B).

generate_sql → kiểm duyệt → chạy trên schema demo → nếu lỗi thì repair_sql (tối đa N lần)
→ đọc kết quả → trả AskResponse và ghi app.query_logs.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import re
import time
import unicodedata
from contextlib import contextmanager
from typing import Any, Callable, Iterator, Optional

from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError

from ai import analyze, forecast as predictions, pipeline, semantic
from ai.types import AIResult, Turn, UserContext
from backend.app.config import settings
from backend.app.db import QueryError, TooExpensive, app_engine, quick
from backend.app.schemas import AskResponse
from backend.app.services import analysis, basis, cache, forecast, insight, memory, runner

log = logging.getLogger("backend.ask")

Step = Callable[[str], None]


def _infer_chart(columns: list[dict], rows: list[list[Any]]) -> Optional[dict[str, Any]]:
    """Gợi ý biểu đồ đơn giản khi AI không đề xuất: cột chữ đầu tiên × cột số đầu tiên."""
    if len(columns) < 2:
        return None
    x = next((c["name"] for c in columns if c["type"] == "text"), None)
    y = next((c["name"] for c in columns if c["type"] == "numeric"), None)
    if not (x and y):
        return None
    i = [c["name"] for c in columns].index(x)
    over_time = len(rows) > 2 and all(re.match(r"\d{4}-\d{2}", str(r[i])) for r in rows)
    return {"type": "line" if over_time else "bar", "x": x, "y": y}


class Clock:
    """Cộng dồn thời gian theo từng bước: with clock("ai"): ..."""

    def __init__(self) -> None:
        self.spent: dict[str, int] = {}

    @contextmanager
    def __call__(self, step: str) -> Iterator[None]:
        started = time.perf_counter()
        try:
            yield
        finally:
            self.spent[step] = self.spent.get(step, 0) + int((time.perf_counter() - started) * 1000)


_has_steps = True       # CSDL chưa chạy migration 009 thì bỏ cột steps, vẫn ghi nhật ký như cũ


def write_log(user: UserContext, question: str, resp: AskResponse, attempts: int,
         latency_ms: int, blocked_reason: Optional[str], conversation_id: Optional[str]) -> Optional[str]:
    """Ghi nhật ký kèm câu trả lời, và điền resp.comparison nếu người này từng chạy đúng câu SQL đó."""
    global _has_steps
    try:
        steps = json.dumps(resp.meta["steps"]) if _has_steps and resp.meta.get("steps") else None
        with quick(app_engine) as conn:
            query_id, previous = conn.execute(
                text(
                    "INSERT INTO app.query_logs"
                    " (user_id, conversation_id, question, sql, status, blocked_reason, attempts, latency_ms, model, tokens,"
                    "  prompt_tokens, completion_tokens, cost_usd, from_cache, answer" + (", steps)" if steps else ")") +
                    " VALUES (:uid, :cid, :q, :sql, :status, :reason, :attempts, :latency, :model, :tokens, :pt, :ct, :cost, :cached, CAST(:answer AS jsonb)"
                    + (", CAST(:steps AS jsonb))" if steps else ")") +
                    " RETURNING id, (SELECT json_agg(p) FROM (SELECT created_at, answer FROM app.query_logs"      # cùng một lượt đi về
                    "   WHERE user_id = :uid AND sql = :sql AND NOT hidden AND answer->'rows' IS NOT NULL"
                    "   ORDER BY created_at DESC LIMIT 10) p)"
                ),
                {
                    "uid": user.user_id, "cid": conversation_id, "q": question, "sql": resp.sql, "status": resp.status,
                    "reason": blocked_reason, "attempts": attempts, "latency": latency_ms,
                    "model": resp.meta.get("model"), "tokens": resp.meta.get("tokens"),
                    "pt": resp.meta.get("prompt_tokens"), "ct": resp.meta.get("completion_tokens"),
                    "cost": resp.meta.get("cost_usd"), "cached": bool(resp.meta.get("answer_from_cache")),
                    "answer": memory.pack(resp, user), "steps": steps,
                },
            ).one()
        resp.comparison = memory.with_previous(resp, user, previous or [])
        return str(query_id)
    except ProgrammingError as exc:
        if steps and "steps" in str(exc):
            log.warning("Chưa chạy migration 009: nhật ký chưa ghi thời gian từng bước")
            _has_steps = False
            return write_log(user, question, resp, attempts, latency_ms, blocked_reason, conversation_id)
        log.exception("Không ghi được query_logs")
        return None
    except Exception:  # noqa: BLE001 — lỗi ghi log không được làm hỏng câu trả lời
        log.exception("Không ghi được query_logs")
        return None


def _plain(question: str) -> str:
    """Chỉ bỏ khác biệt vô hại (hoa thường, khoảng trắng, dấu cuối câu). Giữ mọi ký hiệu khác: "giá > 500" khác "giá < 500"."""
    return " ".join(unicodedata.normalize("NFC", question).lower().split()).rstrip(" ?!.")


# Cách nói khác nhau của cùng một ý, để câu hỏi nói khác chữ vẫn dùng lại được câu SQL đã có mà không gọi AI.
# Chỉ gộp những cách nói chắc chắn cùng nghĩa; không đụng tới số, ký hiệu so sánh hay từ chỉ thời gian khác nhau.
_SAME = [(re.compile(rf"(?<!\w)(?:{a})(?!\w)"), b) for a, b in (
    (r"bán được bao nhiêu tiền|thu được bao nhiêu tiền|doanh số bán hàng|doanh số|tiền bán hàng|tổng tiền bán", "doanh thu"),
    (r"bao nhiêu đơn hàng|bao nhiêu đơn|số lượng đơn hàng|số lượng đơn|tổng số đơn hàng|tổng số đơn|số đơn hàng", "số đơn"),
    (r"tháng hiện tại", "tháng này"), (r"năm hiện tại", "năm nay"), (r"ngày hôm nay", "hôm nay"),
    (r"gian hàng|shop", "cửa hàng"),
    (r"cho (?:tôi|mình|em|anh|chị) (?:biết|xem|hỏi)|(?:giúp|giùm) (?:tôi|mình|em)|xin (?:cho biết|hỏi)|vui lòng|làm ơn|hãy", ""),
    (r"là bao nhiêu|là mấy|được bao nhiêu", ""),
)]


def _meaning(question: str) -> str:
    """Câu hỏi đã bỏ cách nói khác nhau: "Cho tôi biết doanh số tháng hiện tại là bao nhiêu?" thành "doanh thu tháng này"."""
    words = _plain(question)
    for pattern, same in _SAME:
        words = pattern.sub(same, words)
    words = re.sub(r"(?:\s(?:vậy|thế|nhé|nha|ạ|ơi))+[\s?!.]*$", "", words)      # chỉ bỏ ở cuối câu: "thế giới" vẫn giữ
    return " ".join(words.replace(",", " ").split()).rstrip(" ?!.")


def _question_key(question: str, user: UserContext) -> tuple:
    # Có ngày hôm nay: "năm nay", "hôm qua" trong câu SQL đã nhớ chỉ đúng trong ngày.
    return (_meaning(question), user.role, user.cua_hang_id, user.ma_kh, semantic.version(), semantic.today())


def forget_answer(question: str) -> None:
    """Người dùng báo sai: lần sau hỏi lại thì để AI làm lại từ đầu."""
    words = _meaning(question)
    cache.answers.forget(lambda key: key[0] == words)


class Usage:
    """Cộng dồn token và chi phí của mọi lần gọi AI trong một câu hỏi."""

    def __init__(self) -> None:
        self.total = {"tokens": 0, "prompt_tokens": 0, "completion_tokens": 0}
        self.cost: Optional[float] = 0.0

    def add(self, meta: dict[str, Any]) -> None:
        for k in self.total:
            self.total[k] += int(meta.get(k, 0) or 0)
        if meta.get("tokens"):
            price = meta.get("cost_usd")
            self.cost = None if price is None or self.cost is None else round(self.cost + price, 6)

    def meta(self) -> dict[str, Any]:
        return {**self.total, "cost_usd": self.cost}


def read(outcome: runner.Outcome, chart: Optional[dict], question: str = "") -> dict[str, Any]:
    """Phần trả lời dựng từ kết quả: biểu đồ, nhận xét, bất thường, cảnh báo."""
    names = {c["name"] for c in outcome.columns}
    if not (chart and chart.get("x") in names and chart.get("y") in names):
        chart = _infer_chart(outcome.columns, outcome.rows)
    warnings = []
    if outcome.truncated:
        warnings.append(f"Chỉ hiển thị {settings.max_rows} dòng đầu tiên.")
    if not outcome.rows:
        warnings.append("Truy vấn không trả về dòng nào. Kiểm tra lại điều kiện lọc.")
    return {
        "columns": outcome.columns, "rows": outcome.rows, "chart": chart, "warnings": warnings,
        "insight": insight.describe(outcome.columns, outcome.rows, chart, outcome.truncated, question),
        "anomalies": insight.find_anomalies(outcome.columns, outcome.rows, chart, question),
        "basis": basis.describe(outcome.sql),
    }


def _computed(work: Callable[[], dict[str, Any]], question: str, user: UserContext, conversation_id: Optional[str] = None,
              meta: Optional[dict[str, Any]] = None, started: Optional[float] = None) -> AskResponse:
    """Câu trả lời tính bằng công thức (phân tích nguyên nhân, dự báo): đổi lỗi thành lời và ghi nhật ký. Không gọi AI."""
    started = started or time.perf_counter()
    reason: Optional[str] = None
    try:
        fields = work()
    except analysis.CannotAnalyse as exc:
        fields = {"status": "needs_clarification", "clarification": str(exc)}
    except (runner.Blocked, runner.NeedsApproval, TooExpensive) as exc:
        reason = str(exc)
        fields = {"status": "blocked", "explanation": f"Không tính được với quyền của bạn: {exc}"}
    except QueryError as exc:
        log.warning("Câu tính bằng công thức lỗi SQL: %s", exc)
        fields = {"status": "error", "explanation": "Không chạy được phép tính này. Hãy thử kỳ khác."}
    latency = int((time.perf_counter() - started) * 1000)
    resp = AskResponse(meta={**(meta or {}), "latency_ms": latency}, **fields)
    resp.query_id = write_log(user, question, resp, 1, latency, reason, conversation_id)
    return resp


def explain_change(plan: analyze.Plan, question: str, user: UserContext, conversation_id: Optional[str] = None,
                   meta: Optional[dict[str, Any]] = None, started: Optional[float] = None) -> AskResponse:
    """Chạy phân tích nguyên nhân theo kế hoạch đã có."""
    def work() -> dict[str, Any]:
        outcome, result = analysis.run(plan, user)
        return {"status": "ok", "sql": outcome.sql, "columns": outcome.columns, "rows": outcome.rows, "analysis": result,
                "explanation": " ".join(result["conclusion"]), "suggestions": analysis.follow_ups(result), "warnings": result["notes"]}
    return _computed(work, question, user, conversation_id, meta, started)


def _predict(question: str, user: UserContext, conversation_id: Optional[str], on_step: Step) -> Optional[AskResponse]:
    """Trả lời câu "dự báo". None = không phải loại câu này."""
    if user.role == "khach_hang":
        return None
    wanted = predictions.understand(question, dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date())
    if wanted is None:
        return None
    on_step("du_bao")

    def work() -> dict[str, Any]:
        if wanted.plan is None:
            return {"status": "needs_clarification", "clarification": wanted.clarification,
                    "suggestions": ["Dự báo doanh thu 3 tháng tới", "Dự báo số đơn 3 tháng tới"]}
        outcome, result = forecast.run(wanted.plan, user)
        return {"status": "ok", "sql": outcome.sql, "columns": outcome.columns, "rows": outcome.rows, "forecast": result,
                "explanation": " ".join(result["conclusion"]), "suggestions": forecast.follow_ups(result), "warnings": result["notes"]}
    return _computed(work, question, user, conversation_id)


def _why(question: str, user: UserContext, history: list[Turn], conversation_id: Optional[str], on_step: Step) -> Optional[AskResponse]:
    """Trả lời câu "vì sao". None = không phải loại câu này, đi đường viết SQL như thường."""
    if user.role == "khach_hang" or not analyze.wants_analysis(question, history):
        return None
    started = time.perf_counter()
    on_step("lap_ke_hoach")
    understood = analyze.understand(question, user, history)
    if understood is None:
        return None
    if understood.plan:
        on_step("phan_tich")
        return explain_change(understood.plan, question, user, conversation_id, understood.meta, started)
    latency = int((time.perf_counter() - started) * 1000)
    resp = AskResponse(status="error" if understood.error else "needs_clarification", explanation=understood.error,
                       clarification=understood.clarification, meta={**understood.meta, "latency_ms": latency})
    resp.query_id = write_log(user, question, resp, 1, latency, None, conversation_id)
    return resp


def ask(question: str, user: UserContext, history: Optional[list[Turn]] = None,
        conversation_id: Optional[str] = None, on_step: Step = lambda _name: None, use_grant: bool = True) -> AskResponse:
    """on_step nhận tên bước đang làm: viet_sql, kiem_duyet, chay, sua_loi, doc_ket_qua; câu "vì sao" là lap_ke_hoach,
    phan_tich; câu dự báo là du_bao. use_grant=False: bỏ qua lượt duyệt, khi câu trả lời đi ra ngoài web."""
    answer = _predict(question, user, conversation_id, on_step) or _why(question, user, history or [], conversation_id, on_step)
    if answer is not None:
        return answer
    started = time.perf_counter()
    attempts = 1
    usage = Usage()
    blocked_reason: Optional[str] = None
    key = _question_key(question, user)
    clock = Clock()

    def finish(**fields: Any) -> AskResponse:
        meta = {**result.meta, **usage.meta(), "attempts": attempts, "answer_from_cache": kept is not None,
                "latency_ms": int((time.perf_counter() - started) * 1000), "steps": clock.spent}
        resp = AskResponse(meta=meta, **fields)
        resp.query_id = write_log(user, question, resp, attempts, meta["latency_ms"], blocked_reason, conversation_id)
        return resp

    on_step("viet_sql")
    # Câu hỏi nối tiếp phụ thuộc lượt trước nên không dùng lại câu trả lời cũ.
    kept: Optional[AIResult] = None if history else cache.answers.get(key)
    if kept is not None:
        result = kept
    else:
        with clock("ai"):
            result = pipeline.generate_sql(question, user, history or [])
        usage.add(result.meta)

    if result.status == "needs_clarification":
        return finish(status="needs_clarification", clarification=result.clarification,
                      explanation=result.explanation, suggestions=result.suggestions)
    if result.status == "error" or not result.sql:
        return finish(status="error", explanation=result.explanation or "Không sinh được SQL.")

    first = result
    sql = result.sql
    while True:
        on_step("kiem_duyet")
        try:
            on_step("chay")
            with clock("chay"):
                outcome = runner.run(sql, user, use_grant=use_grant)
            break
        except runner.NeedsApproval as exc:
            blocked_reason = exc.reason
            return finish(status="needs_approval", sql=exc.sql, explanation=first.explanation, approval_tables=exc.tables)
        except TooExpensive as exc:
            blocked_reason = str(exc)
            return finish(status="blocked", sql=sql, explanation=str(exc))
        except runner.Blocked as exc:
            if not exc.retryable:
                blocked_reason = exc.reason
                return finish(status="blocked", sql=sql, explanation=f"Câu truy vấn bị chặn vì lý do an toàn: {exc.reason}")
            error_message = exc.reason
        except QueryError as exc:
            error_message = str(exc)

        # SQL lỗi → cho AI tự sửa (tối đa max_repair_attempts lần)
        if attempts > settings.max_repair_attempts:
            return finish(status="error", sql=sql,
                          explanation=f"Không chạy được truy vấn sau {attempts} lần thử: {error_message}")
        on_step("sua_loi")
        with clock("ai"):
            result = pipeline.repair_sql(question, sql, error_message, user)
        usage.add(result.meta)
        attempts += 1
        if result.status != "ok" or not result.sql:
            return finish(status="error", sql=sql, explanation=result.explanation or "AI không sửa được truy vấn.")
        sql = result.sql

    on_step("doc_ket_qua")
    suggestions = result.suggestions or first.suggestions
    if kept is None and not history:
        cache.answers.put(key, AIResult(status="ok", sql=sql, explanation=result.explanation, chart_hint=result.chart_hint,
                                        suggestions=suggestions, meta={"model": result.meta.get("model")}))
    with clock("doc"):
        why = analysis.ask_why(outcome.sql, outcome.columns, outcome.rows, user)
        fields = read(outcome, result.chart_hint, question)
    return finish(status="ok", sql=outcome.sql, explanation=result.explanation, suggestions=[why, *suggestions[:2]] if why else suggestions,
                  **fields)


def run_sql(sql: str, question: str, user: UserContext, explanation: str = "Kết quả của câu SQL bạn đã sửa.",
            chart: Optional[dict] = None, edited: bool = True, fresh: bool = False) -> AskResponse:
    """Chạy câu SQL do người dùng tự sửa, hoặc chạy lại câu đã lưu để lấy số mới nhất. Không gọi AI, nhưng vẫn qua đủ
    các lớp kiểm duyệt và vẫn ghi nhật ký."""
    started = time.perf_counter()
    reason: Optional[str] = None
    try:
        outcome = runner.run(sql, user, fresh=fresh)
        fields: dict[str, Any] = {"status": "ok", "sql": outcome.sql, "explanation": explanation, **read(outcome, chart, question)}
    except runner.NeedsApproval as exc:
        reason = exc.reason
        fields = {"status": "needs_approval", "sql": exc.sql, "approval_tables": exc.tables}
    except (runner.Blocked, TooExpensive) as exc:
        reason = str(exc)
        fields = {"status": "blocked", "sql": sql, "explanation": f"Câu SQL bị chặn: {exc}"}
    except QueryError as exc:
        fields = {"status": "error", "sql": sql, "explanation": f"CSDL báo lỗi: {exc}"}
    latency = int((time.perf_counter() - started) * 1000)
    resp = AskResponse(meta={"latency_ms": latency, "edited": edited}, **fields)
    resp.query_id = write_log(user, question, resp, 1, latency, reason, None)
    return resp


def show(sql: str, user: UserContext, chart: Optional[dict] = None, use_grant: bool = True) -> dict[str, Any]:
    """Chạy lại một câu đã lưu (kết quả ghim, truy vấn đã duyệt). Lỗi để nơi gọi xử lý."""
    outcome = runner.run(sql, user, use_grant=use_grant)
    return {"sql": outcome.sql, **read(outcome, chart)}
