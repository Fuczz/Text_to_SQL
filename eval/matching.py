"""So khớp kết quả SQL của AI với kết quả gold_sql (Execution Accuracy).

Hai cách chấm:
- chặt (strict): kết quả của AI phải có đúng các cột như gold, không thừa không thiếu.
- chứa đủ cột (relaxed): kết quả của AI được phép có THÊM cột, miễn là chọn ra được
  đúng số cột của gold sao cho khớp hoàn toàn với gold. Ví dụ gold trả về tên khoa,
  AI trả về tên khoa + điểm trung bình → vẫn tính đúng.

Ở cả hai cách: không phân biệt tên cột và thứ tự cột; không phân biệt thứ tự dòng trừ khi
gold_sql có ORDER BY; số được làm tròn 2 chữ số; số dòng phải bằng nhau.

Module này không phụ thuộc database hay .env để test được độc lập.
"""
from __future__ import annotations

from decimal import Decimal
from itertools import combinations
from typing import Any, Sequence

# Giới hạn số tổ hợp cột thử khi chấm relaxed, tránh chạy quá lâu với kết quả rất nhiều cột.
MAX_COMBINATIONS = 5000


def norm_value(v: Any) -> Any:
    if isinstance(v, (Decimal, float)):
        return round(float(v), 2)
    if isinstance(v, bool) or v is None or isinstance(v, (int, str)):
        return v
    return str(v)


def norm_rows(rows: Sequence[Sequence[Any]], ordered: bool) -> list[tuple]:
    normed = [tuple(sorted((norm_value(v) for v in row), key=repr)) for row in rows]
    return normed if ordered else sorted(normed, key=repr)


def match_strict(predicted: Sequence[Sequence[Any]], gold: Sequence[Sequence[Any]], ordered: bool) -> bool:
    return norm_rows(predicted, ordered) == norm_rows(gold, ordered)


def match_relaxed(predicted: Sequence[Sequence[Any]], gold: Sequence[Sequence[Any]], ordered: bool) -> bool:
    if match_strict(predicted, gold, ordered):
        return True
    if len(predicted) != len(gold) or not gold:
        return False

    k = len(gold[0])
    m = len(predicted[0])
    if m <= k:
        return False

    target = norm_rows(gold, ordered)
    for n, cols in enumerate(combinations(range(m), k)):
        if n >= MAX_COMBINATIONS:
            return False
        projected = [[row[i] for i in cols] for row in predicted]
        if norm_rows(projected, ordered) == target:
            return True
    return False
