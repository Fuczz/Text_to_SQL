"""Nhớ câu trả lời: lưu để mở lại cuộc trò chuyện, và so số liệu mới với lần hỏi trước của CÙNG một câu SQL.

Số mới luôn lấy từ CSDL; bản đã lưu chỉ để xem lại và để so, không bao giờ dùng thay cho kết quả. Mỗi lần hỏi là một mốc
riêng, không ghi đè.
"""
from __future__ import annotations

import json
import logging
import math
from typing import Any, Optional

import sqlglot
from sqlglot import exp
from sqlglot.errors import SqlglotError

from ai import semantic
from ai.types import UserContext
from backend.app.config import settings
from backend.app.guard import check_sql
from backend.app.schemas import AskResponse
from backend.app.services import basis, insight

log = logging.getLogger("backend.memory")

MAX_BYTES = 60_000        # câu trả lời lớn hơn thì chỉ giữ phần lời
MAX_CHANGES = 6           # số dòng thay đổi được kể ra
_DATA = {"columns", "rows", "chart", "insight", "anomalies", "analysis", "forecast"}
_KEPT = _DATA | {"explanation", "clarification", "warnings", "suggestions", "approval_tables"}


def scope(user: UserContext) -> list[Any]:
    """Cùng câu SQL nhưng khác vai trò hay cửa hàng thì RLS cho ra số khác: không xem lại, không so."""
    return [user.role, user.cua_hang_id, user.ma_kh]


def _tables(sql: str) -> tuple[Optional[exp.Expression], set[str]]:
    try:
        stmt = sqlglot.parse_one(sql, read="postgres")
    except SqlglotError:
        return None, set()
    ctes = {c.alias_or_name.lower() for c in stmt.find_all(exp.CTE)}
    return stmt, {t.name.lower() for t in stmt.find_all(exp.Table) if t.name and (t.db or t.name.lower() not in ctes)}


def on_known_tables(sql: Optional[str]) -> bool:
    """False: câu hỏi về bảng không còn trong hệ thống (ví dụ dữ liệu của đề tài cũ)."""
    return bool(sql) and _tables(sql)[1] <= semantic.all_table_names()


def _sensitive(sql: str, user: UserContext) -> bool:
    """Kết quả có thông tin cá nhân, hoặc chỉ xem được nhờ một lượt duyệt có hạn."""
    stmt, tables = _tables(sql)
    if stmt is None or tables & {t.lower() for t in user.approval_tables}:
        return True
    hidden = {c for t in tables for c in semantic.pii_columns(t)}
    if not hidden:
        return False
    used = {c.name.lower() for c in stmt.find_all(exp.Column)}
    whole_row = any(not isinstance(s.parent, exp.Count) for s in stmt.find_all(exp.Star))
    names = tables | {t.alias.lower() for t in stmt.find_all(exp.Table) if t.alias}
    return whole_row or bool(used & hidden) or bool(used & names)       # SELECT k FROM khach_hang k trả về cả dòng


def pack(resp: AskResponse, user: UserContext) -> str:
    kept = {k: v for k, v in resp.model_dump(mode="json", include=_KEPT).items() if v not in (None, [], {})}
    kept |= {"scope": scope(user), "edited": bool(resp.meta.get("edited"))}
    words = {k: v for k, v in kept.items() if k not in _DATA}
    if resp.sql and _sensitive(resp.sql, user):
        kept = words
    packed = json.dumps(kept, ensure_ascii=False)       # model_dump(mode="json") đã đổi NaN thành null, jsonb nhận được
    return packed if len(packed.encode()) <= MAX_BYTES else json.dumps(words, ensure_ascii=False)


def unpack(row: dict[str, Any], user: UserContext) -> Optional[dict[str, Any]]:
    """Câu trả lời đã lưu, dựng lại theo quyền HIỆN TẠI. None = không có gì để xem lại."""
    saved = row["answer"]
    if not saved or saved.get("scope") != scope(user):
        return None
    fields = {k: v for k, v in saved.items() if k in _KEPT}
    if fields.keys() & _DATA and not (row["sql"] and check_sql(row["sql"], user, settings.max_rows).allowed):
        fields = {k: v for k, v in fields.items() if k not in _DATA}
    return AskResponse(query_id=str(row["id"]), status=row["status"], sql=row["sql"], basis=basis.describe(row["sql"]) if row["status"] == "ok" else None,
                       meta={"saved": True, "edited": bool(saved.get("edited"))}, **fields).model_dump()


# ---------------------------------------------------------------- so với lần trước

def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _same(a: Any, b: Any) -> bool:
    return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9) if _number(a) and _number(b) else a == b


def _change(label: str, column: str, before: float, after: float) -> dict[str, Any]:
    ratio = bool(insight._RATIO.search(column) or insight._PERCENT.search(column))
    if ratio or not before:         # tỷ lệ đổi từ 4% lên 5% mà nói "tăng 25%" thì dễ hiểu nhầm
        percent = None
    else:
        percent = round((after - before) / abs(before) * 100, 1)
    return {"label": label, "column": column, "before": insight._number(before, column), "after": insight._number(after, column),
            "up": after > before, "percent": percent}


def compare(columns: list[dict], old: list[list[Any]], new: list[list[Any]]) -> Optional[dict[str, Any]]:
    """Khác nhau giữa hai kết quả của cùng một câu SQL. None = giống hệt (không kể thứ tự dòng)."""
    values = [i for i, c in enumerate(columns) if c["type"] == "numeric" and not insight._IDENTIFIER.search(c["name"])]
    keys = [i for i in range(len(columns)) if i not in values]

    def index(rows: list[list[Any]]) -> Optional[dict[str, list[Any]]]:
        found = {json.dumps([r[i] for i in keys], ensure_ascii=False): r for r in rows}
        return found if len(found) == len(rows) else None       # hai dòng cùng nhãn thì không biết dòng nào ứng với dòng nào

    before, after = index(old), index(new)
    if before is None or after is None:
        same = sorted(map(json.dumps, old)) == sorted(map(json.dumps, new))
        return None if same else {"changes": [], "changed": None, "added": [], "removed": []}

    changes, changed = [], 0
    for key, row in after.items():
        past = before.get(key)
        if past is None:
            continue
        moved = [i for i in values if not _same(past[i], row[i])]
        changed += bool(moved)
        label = " · ".join(insight._label(row[i]) for i in keys)
        changes += [(abs(row[i] - past[i]) / (abs(past[i]) or 1), _change(label, columns[i]["name"], past[i], row[i]))
                    for i in moved if _number(past[i]) and _number(row[i])]

    def names(rows: dict[str, list[Any]], other: dict[str, list[Any]]) -> list[str]:
        return [" · ".join(insight._label(r[i]) for i in keys) for k, r in rows.items() if k not in other]

    added, removed = names(after, before), names(before, after)
    if not (changed or added or removed):
        return None
    changes.sort(key=lambda c: -c[0])
    return {"changes": [c for _, c in changes[:MAX_CHANGES]], "changed": changed, "added": added, "removed": removed}


def with_previous(resp: AskResponse, user: UserContext, previous: list[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """So kết quả vừa chạy với các mốc cũ (mới nhất trước). Lấy mốc gần nhất có số KHÁC, để hỏi lại ngay sau đó
    không làm mất phần so với hôm trước."""
    if resp.status != "ok" or resp.analysis or resp.forecast or not resp.columns or len(resp.rows) >= settings.max_rows:
        return None                 # đủ số dòng tối đa: phần bị cắt có thể khác nhau, so vào sẽ sai
    new = json.loads(json.dumps(resp.rows))
    names = [c.name for c in resp.columns]
    columns = [c.model_dump() for c in resp.columns]
    since = None
    for past in previous:
        saved = past["answer"]
        if saved.get("scope") != scope(user) or [c["name"] for c in saved["columns"]] != names:
            continue
        found = compare(columns, saved["rows"], new)
        if found:
            return {"same": False, "asked_at": past["created_at"], **found}
        since = past["created_at"]
    return {"same": True, "asked_at": since, "changes": [], "changed": 0, "added": [], "removed": []} if since else None
