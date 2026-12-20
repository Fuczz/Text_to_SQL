"""Bộ nhớ đệm có hạn dùng, nằm trong tiến trình backend (chạy nhiều tiến trình thì mỗi tiến trình một bản)."""
from __future__ import annotations

import threading
import time
from typing import Any, Callable, Hashable, Optional

from backend.app.config import settings


class TimedCache:
    def __init__(self, seconds: int, size: int = 500) -> None:
        self._seconds, self._size = seconds, size
        self._items: dict[Hashable, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: Hashable) -> Optional[Any]:
        with self._lock:
            hit = self._items.get(key)
            return hit[1] if hit and time.monotonic() - hit[0] < self._seconds else None

    def put(self, key: Hashable, value: Any) -> None:
        with self._lock:
            self._items.pop(key, None)
            if len(self._items) >= self._size:
                self._items.pop(next(iter(self._items)))     # bỏ mục cũ nhất
            self._items[key] = (time.monotonic(), value)

    def forget(self, match: Callable[[Any], bool] = lambda _key: True) -> None:
        with self._lock:
            self._items = {k: v for k, v in self._items.items() if not match(k)}


# Khóa luôn gồm người hỏi là ai, vì cùng một câu nhưng mỗi vai trò, mỗi cửa hàng thấy dữ liệu khác nhau.
answers = TimedCache(settings.answer_cache_seconds)   # câu hỏi → SQL và lời giải thích của AI
results = TimedCache(settings.result_cache_seconds)   # SQL → kết quả
