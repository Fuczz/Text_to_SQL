"""Báo tin tức thì qua WebSocket cho tin nhắn.

Kênh chỉ mang tín hiệu "cuộc trò chuyện X vừa đổi" (và "bên kia đang soạn tin"), KHÔNG mang nội dung tin.
Nhận tín hiệu xong, trình duyệt gọi lại API thường (GET /chat/threads/{id}?after=…) để lấy tin. API đó kiểm tra
quyền như mọi lần, nên kênh này không thể làm lộ tin của ai.

Mỗi kết nối nghe vài "phòng", do SERVER chọn theo tài khoản, trình duyệt không tự xin được:
  user:<id>     các cuộc của chính người mua này
  store:<id>    các cuộc gửi tới cửa hàng của người bán này
  support       các cuộc chăm sóc khách hàng (chỉ admin)

Backend chạy MỘT tiến trình (Dockerfile không bật --workers) nên giữ danh sách trong bộ nhớ là đủ. Chạy nhiều
tiến trình thì tín hiệu chỉ tới người nối vào cùng tiến trình; trình duyệt vẫn còn đường hỏi lại định kỳ.
"""
from __future__ import annotations

import asyncio
import threading
from typing import Any, Iterable, Optional

QUEUE_SIZE = 100


class Hub:
    def __init__(self) -> None:
        self._rooms: dict[str, set[asyncio.Queue]] = {}
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._lock = threading.Lock()

    def join(self, rooms: Iterable[str], queue: asyncio.Queue) -> None:
        self._loop = asyncio.get_running_loop()
        with self._lock:
            for r in rooms:
                self._rooms.setdefault(r, set()).add(queue)

    def leave(self, rooms: Iterable[str], queue: asyncio.Queue) -> None:
        with self._lock:
            for r in rooms:
                members = self._rooms.get(r)
                if members:
                    members.discard(queue)
                    if not members:
                        del self._rooms[r]

    def listeners(self, room: str) -> int:
        return len(self._rooms.get(room, ()))

    def publish(self, rooms: Iterable[str], event: dict[str, Any]) -> None:
        """Gọi được từ code đồng bộ (API thường, AI chạy nền) lẫn từ trong vòng lặp asyncio."""
        loop = self._loop
        rooms = list(rooms)
        if loop is None or loop.is_closed() or not any(r in self._rooms for r in rooms):
            return
        try:
            running = asyncio.get_running_loop()
        except RuntimeError:
            running = None
        if running is loop:
            self._deliver(rooms, event)
        else:
            loop.call_soon_threadsafe(self._deliver, rooms, event)

    def _deliver(self, rooms: list[str], event: dict[str, Any]) -> None:
        with self._lock:
            targets = {q for r in rooms for q in self._rooms.get(r, ())}
        for q in targets:
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:   # trình duyệt không đọc kịp: bỏ tín hiệu, nó vẫn tự hỏi lại định kỳ
                pass


hub = Hub()


def rooms_of_thread(khach_id: Any, cua_hang_id: Optional[int]) -> list[str]:
    return [f"user:{khach_id}", f"store:{cua_hang_id}" if cua_hang_id is not None else "support"]


def notify(thread_id: int, khach_id: Any, cua_hang_id: Optional[int]) -> None:
    """Cuộc trò chuyện vừa đổi (tin mới, đổi trạng thái, đã xem, AI bắt đầu hoặc thôi viết)."""
    hub.publish(rooms_of_thread(khach_id, cua_hang_id), {"type": "thread", "id": thread_id})
