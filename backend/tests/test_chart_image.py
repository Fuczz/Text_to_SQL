"""Ảnh biểu đồ cho Telegram: khi nào vẽ, khi nào không. Không cần CSDL."""
from __future__ import annotations

import io

import pytest
from PIL import Image

from backend.app.api import telegram
from backend.app.schemas import AskResponse
from backend.app.services import chart_image

NAME, MONEY = {"name": "ten", "type": "text"}, {"name": "doanh_thu", "type": "numeric"}
BAR = {"type": "bar", "x": "ten", "y": "doanh_thu"}


def _resp(rows, columns=(NAME, MONEY), chart=BAR, **kw):
    return AskResponse(**{"status": "ok", "columns": list(columns), "rows": rows, "chart": chart, **kw})


@pytest.mark.parametrize("rows", [
    [["A", 5], ["B", 3]],
    [["A", 0], ["B", 0]],
    [["A", -5], ["B", 3]],
    [["A", -5], ["B", -3]],
    [[None, 5], ["B", None], ["C" * 300, 1e15]],
    [[f"cửa hàng {i}", i] for i in range(200)],
])
def test_bars_are_drawn(rows):
    image = Image.open(io.BytesIO(chart_image.draw("Câu hỏi 📈 " + "rất dài " * 60, _resp(rows))))
    assert image.format == "PNG" and image.width == chart_image.WIDTH and image.width + image.height < 10_000      # giới hạn của Telegram


@pytest.mark.parametrize("values", [[0, 0, 0], [1, 2, 3], [-2, 5, -1], [0.04, 0.05, 0.06], [1e12, 2e12, 3e12]])
def test_months_become_a_line(values, monkeypatch):
    used = []
    real = chart_image._lines
    monkeypatch.setattr(chart_image, "_lines", lambda *a: used.append(1) or real(*a))
    columns = ({"name": "thang", "type": "text"}, MONEY)
    assert chart_image.draw("q", _resp([[f"2026-0{i + 1}", v] for i, v in enumerate(values)], columns, {"type": "bar", "x": "thang", "y": "doanh_thu"})) and used


@pytest.mark.parametrize("resp", [
    _resp([["A", 5]]),                                           # một dòng
    _resp([["A", 5], ["B", 3]], chart=None),
    _resp([["A", 5], ["A", 3]]),                                 # nhãn lặp
    _resp([["A", "x"], ["B", "y"]], (NAME, {"name": "doanh_thu", "type": "text"})),
    _resp([["A", 5], ["B", 3]], status="blocked"),
    AskResponse(status="needs_approval"),
])
def test_no_picture_when_it_would_not_help(resp):
    assert chart_image.draw("q", resp) is None


def test_ticks_are_round_and_cover_the_data():
    assert chart_image._ticks(0, 5.21e9) == [0, 2e9, 4e9, 6e9]
    for low, high in ((0, 0), (-3, 7), (0.01, 0.083), (-9, -2)):
        ticks = chart_image._ticks(low, high)
        assert ticks[0] <= low and ticks[-1] >= high and 0 in ticks and len(ticks) <= 7


def test_upload_form_keeps_text_and_bytes():
    data, kind = telegram._form({"chat_id": 5, "caption": "Đơn <b>1</b>"}, b"\x89PNG\r\n\x00")
    edge = kind.split("boundary=")[1].encode()
    assert data.count(b"--" + edge) == 4 and data.endswith(b"--" + edge + b"--\r\n")
    assert "Đơn <b>1</b>".encode() in data and b"\x89PNG\r\n\x00\r\n" in data and b'name="chat_id"\r\n\r\n5\r\n' in data
