"""Giới hạn số câu một người được hỏi AI cùng lúc.

Hạn mức ngày đếm theo nhật ký, mà nhật ký chỉ ghi khi trả lời xong: gửi hàng trăm câu cùng lúc thì câu nào cũng thấy
"còn lượt". Chặn số câu đang chạy thì vượt hạn mức nhiều nhất vài câu, và một người không chiếm hết máy chủ.
"""
from __future__ import annotations

import threading
from collections import Counter
from contextlib import contextmanager
from typing import Iterator

from fastapi import HTTPException, status

MAX_RUNNING = 3
_running: Counter = Counter()
_lock = threading.Lock()


def take(user_id: str) -> None:
    with _lock:
        if _running[user_id] >= MAX_RUNNING:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail="Bạn đang có nhiều câu chờ trả lời. Chờ xong rồi hỏi tiếp.")
        _running[user_id] += 1


def give_back(user_id: str) -> None:
    with _lock:
        _running[user_id] -= 1
        if _running[user_id] <= 0:
            del _running[user_id]


@contextmanager
def slot(user_id: str) -> Iterator[None]:
    take(user_id)
    try:
        yield
    finally:
        give_back(user_id)
