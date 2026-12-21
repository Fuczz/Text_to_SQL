"""Tạo file CSV và Excel từ kết quả truy vấn."""
from __future__ import annotations

import csv
import io
import re
from typing import Any

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")       # Excel không nhận, openpyxl sẽ báo lỗi


def _safe(value: Any) -> Any:
    """Chữ bắt đầu bằng = + - @ bị Excel hiểu là công thức: thêm dấu nháy để nó chỉ là chữ."""
    if isinstance(value, bool):
        return "Có" if value else "Không"
    if isinstance(value, list):
        value = ", ".join(map(str, value))
    if not isinstance(value, str):
        return value
    value = _CONTROL.sub("", value)
    return "'" + value if value[:1] in ("=", "+", "-", "@", "\t", "\r") else value


def to_csv(columns: list[dict], rows: list[list[Any]]) -> bytes:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow([_safe(c["name"]) for c in columns])
    writer.writerows([[_safe(v) for v in row] for row in rows])
    return out.getvalue().encode("utf-8-sig")       # có BOM thì Excel mới đọc đúng tiếng Việt


def to_xlsx(columns: list[dict], rows: list[list[Any]], question: str, note: str) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font
    from openpyxl.utils import get_column_letter

    book = Workbook()
    sheet = book.active
    sheet.title = "Ket qua"
    sheet.append([_safe(c["name"]) for c in columns])
    for row in rows:
        sheet.append([_safe(v) for v in row])
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    sheet.freeze_panes = "A2"
    for i, column in enumerate(columns, start=1):
        longest = max([len(column["name"]), *(len(str(r[i - 1])) for r in rows[:200] if r[i - 1] is not None)])
        sheet.column_dimensions[get_column_letter(i)].width = min(longest + 2, 60)
    info = book.create_sheet("Thong tin")
    for line in (["Câu hỏi", _safe(question)], ["Phạm vi", note]):
        info.append(line)
    info.column_dimensions["B"].width = 100
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()
