"""Kiểm tra chéo một câu trả lời: nhờ AI viết lại câu truy vấn từ đầu (không cho xem câu cũ), chạy rồi so kết quả.

Hai câu viết độc lập mà ra cùng kết quả thì đáng tin hơn. Nếu khác nhau thì viết thêm câu thứ ba để lấy đa số.
Đây không phải bằng chứng chắc chắn: AI có thể hiểu sai giống nhau ở cả ba lần, nên lời kết luận luôn nói rõ mức độ.
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from typing import Any, Optional

from ai import pipeline
from ai.matching import match_relaxed
from ai.types import Turn, UserContext
from backend.app.db import QueryError
from backend.app.schemas import AskResponse
from backend.app.services import ask_service, runner

log = logging.getLogger("backend.crosscheck")

LOG_PREFIX = "Kiểm tra chéo: "
MAX_ROWS = 1000


class CannotCheck(Exception):
    """Nội dung viết cho người dùng đọc."""


@dataclass
class Vote:
    outcome: runner.Outcome
    explanation: Optional[str]


def same(a: runner.Outcome, b: runner.Outcome) -> bool:
    """Cùng số liệu, không kể tên cột, thứ tự cột, thứ tự dòng; một bên được có thêm cột."""
    return match_relaxed(a.rows, b.rows, False) or match_relaxed(b.rows, a.rows, False)


def _words(sql: str) -> str:
    return " ".join(sql.lower().split())


def check(question: str, sql: str, model: Optional[str], user: UserContext, history: list[Turn]) -> dict[str, Any]:
    started = time.perf_counter()
    try:
        first = runner.run(sql, user, MAX_ROWS)
    except (runner.Blocked, runner.NeedsApproval, QueryError) as exc:
        raise CannotCheck("Câu này hiện không chạy lại được nên không kiểm tra được.") from exc
    if first.truncated:
        raise CannotCheck(f"Kết quả dài hơn {MAX_ROWS} dòng nên không so được. Hãy hỏi hẹp hơn.")

    usage, votes, doubts, reached, used = ask_service.Usage(), [], [], False, None
    agree: Optional[Vote] = None
    for again in (False, True):
        result = pipeline.second_opinion(question, user, history, used_model=model, again=again)
        usage.add(result.meta)
        reached, used = reached or bool(result.meta), result.meta.get("model") or used
        if result.status == "needs_clarification" and result.clarification:
            doubts.append(result.clarification)
        if result.status != "ok" or not result.sql:
            continue
        try:
            vote = Vote(runner.run(result.sql, user, MAX_ROWS), result.explanation)
        except (runner.Blocked, runner.NeedsApproval, QueryError) as exc:
            log.info("Câu kiểm tra chéo không chạy được: %s", exc)
            continue
        if same(first, vote.outcome):
            agree = vote
            break
        votes.append(vote)
    if not reached:
        raise CannotCheck("Chưa gọi được AI để kiểm tra. Hãy thử lại sau.")

    other: Optional[Vote] = None
    if agree and not votes:
        verdict = "khop"
        text = ("AI viết lại từ đầu và ra đúng câu truy vấn cũ." if _words(agree.outcome.sql) == _words(first.sql)
                else "AI viết lại câu truy vấn theo cách khác và vẫn ra cùng kết quả.")
    elif agree:
        verdict, other = "da_so", votes[0]
        text = "Hai trong ba lần viết ra cùng kết quả này, một lần ra kết quả khác. Hãy so hai cách hiểu bên dưới."
    elif len(votes) == 2 and same(votes[0].outcome, votes[1].outcome):
        verdict, other = "nguoc", votes[0]
        text = "Hai lần viết lại ra cùng một kết quả, nhưng khác câu trả lời ở trên. Nhiều khả năng câu trả lời ở trên chưa đúng ý bạn."
    elif votes:
        verdict, other = "khac", votes[0]
        text = "Viết lại thì ra kết quả khác. Câu hỏi có thể hiểu theo nhiều cách, hãy hỏi rõ hơn."
    else:
        verdict = "khong_ro"
        text = f"Khi đọc lại, AI thấy câu hỏi chưa rõ: {doubts[0]}" if doubts else "Câu viết lại không chạy được nên chưa kiểm tra được."

    shown = None
    if other:
        out = other.outcome
        shown = {"sql": out.sql, "explanation": other.explanation, **ask_service.read(out, None)}
        shown["rows"] = out.rows[:ask_service.settings.max_rows]
    latency = int((time.perf_counter() - started) * 1000)
    meta = {"model": used, **usage.meta(), "latency_ms": latency}
    ask_service.write_log(user, LOG_PREFIX + question, AskResponse(status="ok", sql=(agree or other or Vote(first, None)).outcome.sql, meta=meta), 1, latency, None, None)
    return {"verdict": verdict, "text": text, "other": shown, "meta": meta}
