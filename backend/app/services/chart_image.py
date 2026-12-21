"""Vẽ biểu đồ của câu trả lời thành ảnh PNG để gửi qua Telegram.

Vẽ bằng Pillow ngay trên máy chủ: số liệu không gửi cho dịch vụ vẽ nào bên ngoài, và nhẹ hơn Matplotlib nhiều (gói miễn
phí của Render ít bộ nhớ). Số trong ảnh lấy thẳng từ kết quả truy vấn, không nhờ AI.
"""
from __future__ import annotations

import io
import math
import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional

from PIL import Image, ImageDraw, ImageFont

from backend.app.schemas import AskResponse
from backend.app.services import insight

FONTS = Path(__file__).parents[1] / "assets"
WIDTH, PAD = 1080, 48
SCALE = 2                     # vẽ lớn gấp đôi rồi thu nhỏ cho nét mịn
MAX_BARS, MAX_POINTS = 12, 120
HISTORY = 18                  # số tháng thật vẽ kèm dự báo

GROUND, GRID, INK, MUTED = "#0a1c26", "#1d3643", "#f2f8fa", "#a9c0ca"
REAL, GUESS, BAND = "#2f9dbd", "#c4732f", "#35302b"


@lru_cache(maxsize=16)
def _font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    name = "BeVietnamPro_700Bold.ttf" if bold else "BeVietnamPro_500Medium.ttf"
    return ImageFont.truetype(str(FONTS / name), size * SCALE)


def _clean(text: str) -> str:
    """Bỏ biểu tượng cảm xúc và ký tự điều khiển: phông chữ không có, sẽ thành ô vuông."""
    return " ".join("".join(c for c in unicodedata.normalize("NFC", text) if unicodedata.category(c)[0] != "C" and unicodedata.category(c) != "So").split())


def _ticks(low: float, high: float) -> list[float]:
    """Bốn, năm vạch tròn số phủ hết dữ liệu, luôn có vạch 0."""
    low, high = min(low, 0.0), max(high, 0.0)
    if low == high:
        high = 1.0
    raw = (high - low) / 4
    base = 10 ** math.floor(math.log10(raw))
    step = next(m * base for m in (1, 2, 2.5, 5, 10) if m * base >= raw * 0.999)
    return [i * step for i in range(math.floor(low / step), math.ceil(high / step) + 1)]


class _Canvas:
    """Tọa độ tính theo ảnh cuối cùng; phóng to nằm gọn trong lớp này."""

    def __init__(self, height: int) -> None:
        self.height = height
        self.image = Image.new("RGB", (WIDTH * SCALE, height * SCALE), GROUND)
        self.draw = ImageDraw.Draw(self.image)

    def text(self, x: float, y: float, value: str, size: int, color: str = INK, anchor: str = "la", bold: bool = False,
             halo: int = 0) -> None:
        """halo: viền màu nền quanh chữ, để đường kẻ đi qua không làm khó đọc."""
        self.draw.text((x * SCALE, y * SCALE), value, font=_font(size, bold), fill=color, anchor=anchor, stroke_width=halo * SCALE, stroke_fill=GROUND)

    def line(self, points: list[tuple[float, float]], color: str, width: float) -> None:
        self.draw.line([(x * SCALE, y * SCALE) for x, y in points], fill=color, width=round(width * SCALE), joint="curve")

    def dashed(self, points: list[tuple[float, float]], color: str, width: float) -> None:
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            steps = max(1, round(math.dist((x0, y0), (x1, y1)) / 11))
            for i in range(0, steps, 2):
                a, b = i / steps, min(1.0, (i + 1) / steps)
                self.line([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * b, y0 + (y1 - y0) * b)], color, width)

    def dot(self, x: float, y: float, color: str, radius: float = 7) -> None:
        for r, c in ((radius + 3, GROUND), (radius, color)):
            self.draw.ellipse([(x - r) * SCALE, (y - r) * SCALE, (x + r) * SCALE, (y + r) * SCALE], fill=c)

    def png(self) -> bytes:
        out = io.BytesIO()
        self.image.resize((WIDTH, self.height), Image.Resampling.LANCZOS).save(out, "PNG", optimize=True)
        return out.getvalue()


def _wide(text: str, size: int, bold: bool = False) -> float:
    return _font(size, bold).getlength(text) / SCALE


def _fit(text: str, room: float, size: int, bold: bool = False) -> str:
    if _wide(text, size, bold) <= room:
        return text
    text = text[:200]       # chuỗi quá dài thì cắt trước, khỏi đo từng chữ
    while text and _wide(text + "…", size, bold) > room:
        text = text[:-1]
    return text.rstrip() + "…"


def _title(question: str) -> list[str]:
    """Câu hỏi làm tiêu đề, tối đa hai dòng."""
    room, lines, words = WIDTH - 2 * PAD, [""], _clean(question).split(" ")
    for i, word in enumerate(words):
        longer = f"{lines[-1]} {word}".strip()
        if _wide(longer, 34, True) <= room or not lines[-1]:
            lines[-1] = longer
        elif len(lines) == 1:
            lines.append(word)
        else:
            lines[-1] = " ".join([lines[-1], *words[i:]])
            break
    return [_fit(line, room, 34, True) for line in lines]


def _start(question: str, body: int, note: Optional[str]) -> tuple[_Canvas, float]:
    title = _title(question)
    top = PAD + len(title) * 46 + 26
    canvas = _Canvas(int(top + body + (44 if note else 0) + PAD))
    for i, line in enumerate(title):
        canvas.text(PAD, PAD + i * 46, line, 34, bold=True)
    if note:
        canvas.text(PAD, canvas.height - PAD, _fit(note, WIDTH - 2 * PAD, 22), 22, MUTED, "ls")
    return canvas, top


def _bars(question: str, across: str, column: str, points: list[tuple[Any, float]], total: int) -> bytes:
    """Cột nằm ngang: tên cửa hàng, sản phẩm dài vẫn đọc được trên điện thoại."""
    shown = points[:MAX_BARS]
    row = 58
    canvas, top = _start(question, len(shown) * row, f"Vẽ {len(shown)} dòng đầu trong {total} dòng" if total > len(shown) else None)
    names = [_clean(insight._label(k, across)) for k, _ in shown]
    numbers = [insight.short(v, column) for _, v in shown]
    left = PAD + min(360, max(_wide(n, 24) for n in names)) + 20
    side = max(_wide(n, 24, True) for n in numbers) + 14
    low, high = min(0.0, *(v for _, v in shown)), max(0.0, *(v for _, v in shown))
    left += side if low < 0 else 0
    per = (WIDTH - PAD - side - left) / ((high - low) or 1)
    zero = left - low * per
    for i, ((_, value), name, number) in enumerate(zip(shown, names, numbers)):
        middle = top + i * row + row / 2
        canvas.text(PAD, middle, _fit(name, 360, 24), 24, anchor="lm")
        end = zero + value * per
        a, b = sorted((zero, end))
        if b - a >= 1:
            canvas.draw.rounded_rectangle([a * SCALE, (middle - 15) * SCALE, b * SCALE, (middle + 15) * SCALE], radius=4 * SCALE, fill=REAL,
                                          corners=(value < 0, value > 0, value > 0, value < 0))
        canvas.text(end + 12 if value >= 0 else end - 12, middle, number, 24, anchor="lm" if value >= 0 else "rm", bold=True)
    canvas.line([(zero, top), (zero, top + len(shown) * row)], MUTED, 1.5)
    return canvas.png()


def _axis(value: Any, across: str) -> str:
    """Nhãn trục thời gian ngắn: 3/26 thay cho tháng 3/2026."""
    if number := insight._month_number(value, across):
        return f"T{number}"
    parts = str(value)[:10].split("-")
    if len(parts) == 3 and not (parts[2] == "01" and str(value).endswith("T00:00:00")):
        return f"{int(parts[2])}/{int(parts[1])}"
    return f"{int(parts[1])}/{parts[0][2:]}" if len(parts) >= 2 and all(p.isdigit() for p in parts) else _clean(str(value))


def _lines(question: str, across: str, column: str, real: list[tuple[Any, float]], guess: list[dict[str, Any]], note: Optional[str]) -> bytes:
    body, legend = 590, 50 if guess else 0        # chừa đáy ảnh: Telegram đè giờ gửi lên góc phải
    canvas, top = _start(question, body, note)
    if guess:
        canvas.line([(PAD, top + 14), (PAD + 44, top + 14)], REAL, 4)
        canvas.text(PAD + 56, top + 14, "Số thật", 24, MUTED, "lm")
        canvas.dashed([(PAD + 190, top + 14), (PAD + 234, top + 14)], GUESS, 4)
        canvas.text(PAD + 246, top + 14, "Dự báo và khoảng có thể xảy ra", 24, MUTED, "lm")
    labels = [k for k, _ in real] + [p["month"] for p in guess]
    values = [v for _, v in real] + [p[k] for p in guess for k in ("value", "low", "high")]
    ticks = _ticks(min(values), max(values))
    if ticks[0] < 0 and min(values) - ticks[0] < (ticks[-1] - ticks[0]) * 0.13:       # chừa chỗ ghi số dưới mốc thấp
        ticks.insert(0, ticks[0] - (ticks[1] - ticks[0]))
    left = PAD + max(_wide(insight.short(t, column), 22) for t in ticks) + 18
    right, upper, lower = WIDTH - PAD - 22, top + legend + 44, top + body - 76

    def x(i: int) -> float:
        return left + 14 + (right - left - 14) * i / max(1, len(labels) - 1)

    def y(v: float) -> float:
        return lower - (v - ticks[0]) / (ticks[-1] - ticks[0]) * (lower - upper)

    for t in ticks:
        canvas.line([(left, y(t)), (WIDTH - PAD, y(t))], MUTED if t == 0 else GRID, 1.5)
        canvas.text(left - 12, y(t), insight.short(t, column), 22, MUTED, "rm")
    names = [_axis(k, across) for k in labels]
    every = math.ceil(len(names) * (max(_wide(n, 22) for n in names) + 22) / (right - left)) or 1
    for i in range(len(names) - 1, -1, -every):         # tính từ cuối: mốc mới nhất luôn có nhãn
        canvas.text(x(i), lower + 16, names[i], 22, MUTED, "ma")

    path = [(x(i), y(v)) for i, (_, v) in enumerate(real)]
    marks = [(max(range(len(real)), key=lambda i: real[i][1]), REAL), (len(real) - 1, REAL)]
    if guess:
        first = len(real)
        ahead = [(x(first + i), p) for i, p in enumerate(guess)]
        band = [path[-1], *((px, y(p["high"])) for px, p in ahead), *((px, y(p["low"])) for px, p in reversed(ahead))]
        canvas.draw.polygon([(a * SCALE, b * SCALE) for a, b in band], fill=BAND)
        canvas.dashed([path[-1], *((px, y(p["value"])) for px, p in ahead)], GUESS, 5)
        for px, p in ahead:
            canvas.dot(px, y(p["value"]), GUESS)
        marks = marks[:1] + [(len(labels) - 1, GUESS)]
    canvas.line(path, REAL, 5)
    if len(real) <= 24:
        for px, py in path:
            canvas.dot(px, py, REAL, 5)

    every_value = [v for _, v in real] + [p["value"] for p in guess]
    written: list[tuple[float, float]] = []
    for i, color in sorted(set(marks), reverse=True):      # chỉ ghi số ở mốc mới nhất và mốc cao nhất
        value = every_value[i]
        text = insight.short(value, column)
        half = _wide(text, 24, True) / 2
        px = min(max(x(i), left + half), WIDTH - PAD - half)
        # Đường đi từ trên xuống thì ghi số ở dưới, để chữ không đè lên đường.
        below = i > 0 and every_value[i - 1] > value and y(value) + 54 < lower
        py = y(value) + (18 if below else -18)
        if any(abs(px - a) < half * 2 + 20 and abs(py - b) < 40 for a, b in written):
            continue
        written.append((px, py))
        canvas.dot(x(i), y(value), color, 8)
        canvas.text(px, py, text, 24, anchor="mt" if below else "mb", bold=True, halo=5)
    return canvas.png()


def draw(question: str, resp: AskResponse) -> Optional[bytes]:
    """Ảnh PNG, hoặc None khi vẽ ra cũng không rõ hơn chữ."""
    if resp.status != "ok" or resp.analysis:
        return None
    if resp.forecast:
        f = resp.forecast
        real = [(h["month"], float(h["value"])) for h in f["history"]][-HISTORY:]
        return _lines(question, "month", f["metric"], real, f["points"], None) if len(real) > 1 and f["points"] else None
    if not resp.chart or len(resp.rows) < 2:
        return None
    series = insight._series([c.model_dump() for c in resp.columns], resp.rows, resp.chart)
    if series is None:
        return None
    across, column, points = series
    points = [(k, v) for k, v in points if math.isfinite(v)]
    if len(points) < 2 or len({str(k) for k, _ in points}) < len(points):       # nhãn lặp: còn một cột nữa mà hình không thể hiện được
        return None
    if insight._is_time(across, points) and 3 <= len(points) <= MAX_POINTS and len(points) == len(resp.rows):
        columns = [c.model_dump() for c in resp.columns]
        _, unfinished = insight._split_unfinished(across, points, insight._this_year(columns, column, question))
        note = f"{insight._label(unfinished, across).capitalize()} chưa kết thúc nên số còn thay đổi" if unfinished else None
        return _lines(question, across, column, points, [], note)
    return _bars(question, across, column, points, len(resp.rows))
