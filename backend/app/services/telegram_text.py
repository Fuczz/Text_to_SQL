"""Viết câu trả lời của trợ lý thành tin nhắn Telegram (HTML, tối đa 4096 ký tự)."""
from __future__ import annotations

from html import escape
from typing import Any, Optional

from backend.app.schemas import AskResponse
from backend.app.services import insight
from backend.app.services.analysis import show
from backend.app.services.reports import cell

LIMIT = 3900            # chừa chỗ so với mức 4096 của Telegram
MAX_ROWS = 10
MAX_LINES = 12          # đủ 12 tháng
WIDTH = 36              # số chữ một dòng vừa màn hình điện thoại


def _cut(value: str, size: int) -> str:
    return value if len(value) <= size else value[:size - 1] + "…"


def _compact(columns: list[dict], rows: list[list[Any]]) -> Optional[str]:
    """Một cột tên và vài cột số: mỗi dòng gọn một hàng, tên các cột số ghi một lần ở trên."""
    first, *others = columns
    if not 2 <= len(others) <= 4 or any(c["type"] != "numeric" or insight._IDENTIFIER.search(c["name"]) for c in others):
        return None
    if first["type"] == "numeric" and not insight._IDENTIFIER.search(first["name"]):
        return None

    def number(value: Any, column: str) -> str:
        return insight.short(value, column) if isinstance(value, (int, float)) and not isinstance(value, bool) else cell(value)
    names = insight.name(first["name"]) + ": " + " | ".join(insight.name(c["name"]) for c in others)
    lines = []
    for label, *values in rows[:MAX_LINES]:
        shown = insight._label(label, first["name"])
        shown = shown[:1].upper() + shown[1:]
        lines.append(f"<b>{escape(_cut(shown, 40))}</b>: " + " | ".join(escape(number(v, c["name"])) for v, c in zip(values, others)))
    more = len(rows) - MAX_LINES
    return f"<i>{escape(names[:1].upper() + names[1:])}</i>\n" + "\n".join(lines) + (f"\nCòn {more} dòng nữa, xem trên web." if more > 0 else "")


def table(columns: list[dict], rows: list[list[Any]]) -> str:
    """Ít cột thì kẻ bảng chữ đều nhau; nhiều cột thì mỗi dòng thành một đoạn, vì bảng rộng vỡ hàng trên điện thoại."""
    if len(columns) > 3 and (compact := _compact(columns, rows)):
        return compact
    shown = [[cell(v) for v in r] for r in rows[:MAX_ROWS]]
    names = [insight.name(c["name"]) for c in columns]
    widths = [max(len(x) for x in col) for col in zip(names, *shown)] if shown else []
    if len(names) <= 3 and len(names) > 1:
        numeric = [c["type"] == "numeric" for c in columns]
        room = WIDTH - 2 * (len(names) - 1) - sum(w for w, n in zip(widths, numeric) if n)
        texts = max(1, numeric.count(False))
        widths = [w if n else min(w, max(8, room // texts)) for w, n in zip(widths, numeric)]
        lines = ["  ".join(v.rjust(w) if n else _cut(v, w).ljust(w) for v, w, n in zip(r, widths, numeric)).rstrip() for r in [names, *shown]]
        body = f"<pre>{escape(chr(10).join(lines))}</pre>"
    else:
        body = "\n".join(f"{i}. " + ", ".join(f"{escape(n)}: <b>{escape(_cut(v, 60))}</b>" for n, v in zip(names[:8], r)) for i, r in enumerate(shown, 1))
    more = len(rows) - MAX_ROWS
    return body + (f"\nCòn {more} dòng nữa, xem trên web." if more > 0 else "")


def join(parts: list[Optional[str]]) -> str:
    """Nối các đoạn cho tới khi đầy. Bỏ cả đoạn chứ không cắt giữa chừng, để không hỏng thẻ HTML."""
    out, size = [], 0
    for part in parts:
        if not part:
            continue
        if size + len(part) + 2 > LIMIT:
            out.append("Phần còn lại xem trên web.")
            break
        out.append(part)
        size += len(part) + 2
    return "\n\n".join(out)


def _bars(result: dict[str, Any]) -> Optional[str]:
    """Nhóm góp nhiều nhất của phân tích nguyên nhân."""
    if not result["dimensions"]:
        return None
    d, unit = result["dimensions"][0], result["unit"]
    lines = [f"{'🔺' if g['contribution'] > 0 else '🔻'} {escape(_cut(g['name'], 40))}: {show(g['before'], unit)} → {show(g['after'], unit)}" for g in d["groups"][:5]]
    return f"<b>Theo {escape(d['name'][0].lower() + d['name'][1:])}</b>\n" + "\n".join(lines)


def _basis(found: Optional[dict[str, Any]]) -> Optional[str]:
    if not found or not (found["filters"] or found["other"]):
        return None
    lines = [*found["filters"], *([f"{found['other']} điều kiện khác, gõ /sql để xem"] if found["other"] else [])]
    return "<i>Chỉ tính " + escape("; ".join(lines)) + "</i>"


def answer(resp: AskResponse) -> str:
    if resp.status == "needs_clarification":
        return escape(_cut(resp.clarification or "Bạn nói rõ hơn được không?", 1500))
    if resp.status == "needs_approval":
        return "Câu này dùng dữ liệu nhạy cảm, cần admin duyệt. Hãy hỏi trên web để gửi yêu cầu; kết quả cũng chỉ xem được trên web."
    if resp.status != "ok":
        return escape(_cut(resp.explanation or "Không trả lời được câu này.", 1500))
    if resp.analysis or resp.forecast:
        computed = resp.analysis or resp.forecast
        head, *rest = computed["conclusion"]
        parts = [f"<b>{escape(head)}</b>", "\n".join(f"• {escape(x)}" for x in rest)]
        if resp.analysis:
            parts.append(_bars(resp.analysis))
        else:
            unit = resp.forecast["unit"]
            parts.append("\n".join(f"{int(p['month'][5:])}/{p['month'][:4]}: <b>{show(round(p['value']), unit)}</b> ({show(round(p['low']), unit)} đến {show(round(p['high']), unit)})"
                                   for p in resp.forecast["points"]))
        return join([*parts, *(escape(n) for n in computed["notes"])])
    columns = [c.model_dump() for c in resp.columns]
    return join([
        f"<b>{escape(_cut(resp.insight, 1000))}</b>" if resp.insight else None,
        escape(_cut(resp.explanation, 800)) if resp.explanation else None,
        _basis(resp.basis),
        table(columns, resp.rows) if len(resp.rows) > 1 or len(columns) > 5 else None,
        *(f"⚠ {escape(a['text'])}" for a in resp.anomalies),
        *(escape(w) for w in resp.warnings),
    ])


def alert(items: list[dict[str, Any]], new: dict[str, list[dict]]) -> str:
    """Tin báo điểm bất thường mới của các ô đã ghim."""
    parts = []
    for item in items:
        if new.get(item["id"]):
            parts.append(f"<b>{escape(item['title'])}</b>\n" + "\n".join(f"⚠ {escape(a['text'])}" for a in new[item["id"]]))
    count = sum(len(v) for v in new.values())
    return join([f"<b>Có {count} điểm bất thường mới</b> trong các ô bạn đã ghim.", *parts])


def board(items: list[dict[str, Any]]) -> str:
    if not items:
        return "Bạn chưa ghim ô nào. Ghim trên web ở mục Bảng của tôi."
    parts = []
    for item in items:
        data = item["data"]
        note = (data["insight"] or f"{len(data['rows'])} dòng.") if data else "Không xem được ô này ở đây. Mở web để xem."
        parts.append(f"<b>{escape(item['title'])}</b>\n{escape(_cut(note, 500))}")
    return join(parts)
