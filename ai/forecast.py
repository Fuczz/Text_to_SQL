"""Hiểu câu "dự báo": chỉ số nào, đến tháng nào. Đọc bằng luật, không gọi AI; số do backend/app/services/forecast.py tính."""
from __future__ import annotations

import datetime as dt
import re
from dataclasses import dataclass
from typing import Optional

from .analyze import _FILLER, _METRIC_WORDS, month_add, month_count
from .retrieval import strip_accents

MAX_AHEAD = 6           # mới có khoảng hai năm số liệu theo tháng, đoán xa hơn thì không có gì để kiểm chứng
_ASK = re.compile(r"\b(du bao|du doan)\b")
_WORDS = _FILLER | set("nay du bao doan se bao nhieu tiep theo toi sau den het cuoi ke sap dat khoang hang moi tung cac cho ca".split())
_COUNT = re.compile(r"\b(\d{1,2}) thang (?:toi|sau|tiep theo|ke tiep|nua)\b")
_MONTH = re.compile(r"\bthang (1[0-2]|0?[1-9])(?!\d)(?:\s*(?:/|-|nam)?\s*(20\d\d))?")
_NUMBERS = {"mot": 1, "hai": 2, "ba": 3, "bon": 4, "nam": 5, "sau": 6}


@dataclass
class ForecastPlan:
    metric: str             # doanh_thu | so_don
    ahead: int              # số tháng sau tháng này; 0 = chỉ tháng này


@dataclass
class ForecastAsk:
    plan: Optional[ForecastPlan] = None
    clarification: Optional[str] = None


def _ahead(q: str, this_month: str) -> Optional[int]:
    """None = câu không nêu thời gian."""
    if m := _COUNT.search(q):
        return int(m[1])
    month = int(this_month[5:])
    if re.search(r"\bquy (toi|sau|tiep theo|ke tiep)\b", q):
        return 3 - (month - 1) % 3 + 2
    if re.search(r"\bnam (toi|sau|tiep theo)\b", q):
        return 24 - month
    if re.search(r"\b(het|cuoi) nam\b|\bnam nay\b", q):
        return 12 - month
    if re.search(r"\bthang nay\b", q):
        return 0
    if re.search(r"\bthang (toi|sau|tiep theo|ke tiep)\b", q):
        return 1
    if m := _MONTH.search(q):
        year = int(m[2]) if m[2] else int(this_month[:4])
        wanted = f"{year}-{int(m[1]):02d}"
        if not m[2] and wanted < this_month:
            wanted = month_add(wanted, 12)
        return month_count((this_month, wanted)) - 1
    return None


def understand(question: str, today: dt.date) -> Optional[ForecastAsk]:
    """None = không phải câu dự báo doanh thu hay số đơn, trả lời như câu thường."""
    q = re.sub(r"[?!.,;:\"']", " ", strip_accents(question))
    q = re.sub(r"\b(mot|hai|ba|bon|nam|sau) (?=thang (?:toi|sau|tiep|ke|nua))", lambda m: f"{_NUMBERS[m[1]]} ", q)
    if not _ASK.search(q):
        return None
    found, rest = [], q
    for name, pattern in _METRIC_WORDS:
        if re.search(rf"\b(?:{pattern})\b", rest):
            found.append(name)
            rest = re.sub(rf"\b(?:{pattern})\b", " ", rest)
    if not found:
        return None
    extra = {w for w in re.findall(r"\w+", rest) if not w.isdigit()} - _WORDS
    if len(found) > 1 or found[0] not in ("doanh_thu", "so_don") or extra:
        return ForecastAsk(clarification="Hiện chỉ dự báo được tổng doanh thu hoặc tổng số đơn theo tháng, chưa tách riêng theo"
                                         " cửa hàng, danh mục, sản phẩm hay khu vực. Bạn muốn xem dự báo tổng không?")
    ahead = _ahead(rest, today.strftime("%Y-%m"))
    if ahead is None:
        ahead = 3
    if ahead < 0:
        return ForecastAsk(clarification="Tháng đó đã qua rồi nên có số thật, không cần dự báo. Bạn muốn dự báo đến tháng nào?")
    if ahead > MAX_AHEAD:
        return ForecastAsk(clarification=f"Chỉ dự báo được tối đa {MAX_AHEAD} tháng tới, vì chưa đủ số liệu cũ để kiểm tra dự báo xa hơn."
                                         " Bạn muốn xem mấy tháng?")
    return ForecastAsk(ForecastPlan(found[0], ahead))
