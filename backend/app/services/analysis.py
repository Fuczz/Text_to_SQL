"""Phân tích nguyên nhân: vì sao một chỉ số đổi giữa hai kỳ.

1. Yếu tố: doanh thu = số ngày × đơn mỗi ngày × tỷ lệ giao thành công × giá trị mỗi đơn. Tách bằng phép chia theo lô-ga
   (LMDI), nên phần đóng góp của các yếu tố cộng lại đúng bằng mức thay đổi.
2. Nhóm: chia theo cửa hàng, danh mục, tỉnh thành... Một nhóm chỉ được gọi là nổi bật khi lệch khỏi mức thay đổi chung, độ
   lệch lớn hơn dao động ngẫu nhiên, và đủ lớn so với tổng. Nếu không, nhóm to nhất luôn bị "đổ lỗi" chỉ vì nó to.

Con số và kết luận tính bằng công thức, không nhờ AI. Mọi câu SQL đi qua runner.run nên đúng quyền của người hỏi.
"""
from __future__ import annotations

import calendar
import datetime as dt
import math
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any, Optional

from ai.analyze import METRICS, Plan, month_add
from ai.retrieval import strip_accents
from ai.types import UserContext
from backend.app.services import insight, runner

SIGMAS = 3.0            # so nhiều nhóm cùng lúc nên đòi lệch 3 độ lệch chuẩn, không phải 2
MIN_SHARE = 0.10        # nhóm lệch dưới 10% mức thay đổi chung thì không đáng nêu
DOMINANT = 0.40         # chưa chắc có ý nghĩa thống kê, nhưng gánh quá nhiều để im lặng: nêu kèm lưu ý
SMALL_CHANGE = 0.03
GROUPS_SHOWN = 6
MAX_DAYS = 62           # kỳ dài hơn thì không xem theo từng ngày
# chỉ số tỷ lệ → (cột tử số, các cột cộng lại thành mẫu số) trong bảng tổng
RATIOS = {
    "ty_le_huy": ("so_don_huy", ("so_don",)),
    "ty_le_tra_hang": ("so_don_tra", ("so_don_da_giao", "so_don_tra")),
    "ty_le_tre_han": ("so_don_tre", ("so_don_da_giao",)),
}


class CannotAnalyse(Exception):
    """Nội dung viết cho người dùng đọc."""


@dataclass
class Dim:
    """Một cách chia nhóm. Nguồn đọc từng đơn đặt tên là d (v_don_hang) hoặc g (v_giao_hang)."""
    name: str
    source: str                         # phần FROM
    group: str
    value: str                          # tử số, hoặc giá trị cộng dồn
    base: str                           # mẫu số, hoặc số đơn
    square: Optional[str] = None        # bình phương giá trị từng đơn, để ước lượng dao động
    where: str = ""
    note: Optional[str] = None
    parts: bool = False                 # nhóm chia tử số, mẫu số dùng chung (lý do hủy)
    date: str = "d.ngay"


# ---------------------------------------------------------------- thời gian

def _first(month: str) -> dt.date:
    return dt.date(int(month[:4]), int(month[5:]), 1)


def _after(month: str) -> dt.date:
    first = _first(month)
    return first + dt.timedelta(days=calendar.monthrange(first.year, first.month)[1])


class Window:
    """Hai kỳ so sánh: theo ngày khi đọc được từng đơn, theo tháng khi chỉ đọc được bảng tổng hợp."""

    def __init__(self, plan: Plan, last_day: Optional[dt.date], today: dt.date) -> None:
        self.months = {"now": plan.current, "then": plan.baseline}
        self.days = {k: (_first(a), _after(b)) for k, (a, b) in self.months.items()}
        self.notes: list[str] = []
        self.unfinished = False
        start, end = self.days["now"]
        if start >= today:
            raise CannotAnalyse("Kỳ này chưa có đủ một ngày dữ liệu để so sánh.")
        if end <= today:
            return
        if last_day is None:
            raise CannotAnalyse("Vai trò của bạn xem số liệu tổng hợp theo tháng, mà kỳ này chưa hết tháng nên so sánh sẽ sai. Hãy chọn kỳ đã trọn tháng.")
        self.unfinished = True
        known = min(today, last_day + dt.timedelta(days=1))     # không tính hôm nay vì ngày chưa hết
        if known <= start:
            raise CannotAnalyse("Kỳ này chưa có đủ một ngày dữ liệu để so sánh.")
        length = known - start
        base, base_end = self.days["then"]
        self.days = {"now": (start, known), "then": (base, min(base + length, base_end))}
        self.notes.append(f"Kỳ này chưa hết nên chỉ so {length.days} ngày đầu của mỗi kỳ. Đơn mới đặt có thể chưa giao xong.")

    def length(self, which: str) -> int:
        a, b = self.days[which]
        return (b - a).days

    def sql(self, which: str, column: str) -> str:
        if column.endswith(".thang"):
            a, b = self.months[which]
            return f"{column} >= '{a}' AND {column} <= '{b}'"
        a, b = self.days[which]
        return f"{column} >= '{a}' AND {column} < '{b}'"


# ---------------------------------------------------------------- dựng SQL

_PRETAX = "Tính trên tiền hàng trước voucher, vì voucher áp cho cả đơn."


def _case(condition: str) -> str:
    return f"(CASE WHEN {condition} THEN 1 ELSE 0 END)"


def _group_sql(dim: Dim, window: Window, scope: str) -> str:
    now, then = window.sql("now", dim.date), window.sql("then", dim.date)

    def total(expr: str, period: str) -> str:
        return f"COALESCE(SUM({expr}) FILTER (WHERE {period}), 0)"
    exprs = {"gia_tri": dim.value, "nen": dim.base, **({"binh_phuong": dim.square} if dim.square else {})}
    columns = ", ".join(f"{total(e, p)} AS {name}_{k}" for name, e in exprs.items() for k, p in (("truoc", then), ("nay", now)))
    return (f"SELECT {dim.group} AS nhom, {columns} FROM {dim.source} WHERE (({now}) OR ({then})){dim.where}{scope}"
            f" GROUP BY 1 ORDER BY ABS({total(dim.value, now)} - {total(dim.value, then)}) DESC LIMIT 200")


def _late_dims(one_shop: bool, plan: Plan, detail: bool) -> list[Dim]:
    late, done = _case("g.tre_han"), _case("g.ngay_giao_thuc_te IS NOT NULL")
    orders = " JOIN demo.v_don_hang d ON d.don_hang_id = g.don_hang_id"
    source = "demo.v_giao_hang g" + (orders if plan.province or plan.channel else "")
    dims = [Dim("Đơn vị vận chuyển", source, "g.don_vi_van_chuyen", late, done, date="g.ngay_gui")]
    if detail and not plan.province:
        with_orders = source if plan.channel else source + orders
        dims.append(Dim("Tỉnh thành nhận hàng", with_orders, "d.tinh_thanh_giao", late, done, date="g.ngay_gui"))
    if not one_shop:
        dims.append(Dim("Cửa hàng", source + " JOIN demo.cua_hang c ON c.id = g.cua_hang_id", "c.ten_cua_hang", late, done, date="g.ngay_gui"))
    return dims


def _order_dims(one_shop: bool, plan: Plan) -> list[Dim]:
    """Đọc từng đơn: admin và người bán."""
    delivered, cancelled, returned = (_case(f"d.trang_thai = '{s}'") for s in ("Đã giao", "Đã hủy", "Trả hàng"))
    value, base, square = {
        "doanh_thu": ("d.doanh_thu", delivered, "d.doanh_thu * d.doanh_thu"),
        "so_don": ("1", "1", "1"),
        "ty_le_huy": (cancelled, "1", None),
        "ty_le_tra_hang": (returned, _case("d.trang_thai IN ('Đã giao', 'Trả hàng')"), None),
    }[plan.metric]
    orders, dims = "demo.v_don_hang d", []
    if plan.metric == "doanh_thu":
        items = (f"{orders} JOIN demo.chi_tiet_don_hang ct ON ct.don_hang_id = d.don_hang_id JOIN demo.san_pham sp ON sp.id = ct.san_pham_id"
                 " JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id LEFT JOIN demo.danh_muc cha ON cha.id = dm.danh_muc_cha_id")
        for name, column in [("Danh mục", "COALESCE(cha.ten_danh_muc, dm.ten_danh_muc)")] + ([("Sản phẩm", "sp.ten_san_pham")] if one_shop else []):
            dims.append(Dim(name, items, column, "ct.thanh_tien", "1", "ct.thanh_tien * ct.thanh_tien", " AND d.trang_thai = 'Đã giao'", _PRETAX))
    if plan.metric == "ty_le_huy":
        dims.append(Dim("Lý do hủy", f"{orders} JOIN demo.don_hang o ON o.id = d.don_hang_id", "COALESCE(o.ly_do_huy, 'Không ghi lý do')",
                        "1", "1", where=" AND d.trang_thai = 'Đã hủy'", parts=True))
    for name, column, skip in (("Cửa hàng", "ten_cua_hang", one_shop), ("Tỉnh thành nhận hàng", "tinh_thanh_giao", plan.province),
                               ("Kênh đặt hàng", "kenh", plan.channel), ("Cách thanh toán", "phuong_thuc_thanh_toan", None)):
        if not skip:
            dims.append(Dim(name, orders, f"d.{column}", value, base, square))
    return dims


def _summary_dims(one_shop: bool, plan: Plan) -> list[Dim]:
    """Chỉ đọc bảng tổng hợp theo tháng: quản lý."""
    if one_shop:
        return []
    done = "(d.so_don - d.so_don_huy - d.so_don_tra)"
    value, base, square = {
        "doanh_thu": ("d.doanh_thu", done, None),
        "so_don": ("d.so_don", "d.so_don", "d.so_don"),
        "ty_le_huy": ("d.so_don_huy", "d.so_don", None),
        "ty_le_tra_hang": ("d.so_don_tra", f"({done} + d.so_don_tra)", None),
    }[plan.metric]
    shops = "demo.v_doanh_thu_theo_cua_hang d"
    dims = [Dim("Cửa hàng", shops, "d.ten_cua_hang", value, base, square, date="d.thang"),
            Dim("Loại cửa hàng", shops, "d.loai", value, base, square, date="d.thang")]
    if plan.metric == "doanh_thu":
        dims.insert(0, Dim("Danh mục", "demo.v_doanh_thu_theo_danh_muc d", "d.danh_muc_cap_1", "d.doanh_thu_truoc_giam_gia",
                           "d.so_luong_ban", note=_PRETAX, date="d.thang"))
    return dims


def _total_sql(plan: Plan, window: Window, detail: bool, scope: str) -> str:
    if plan.metric == "ty_le_tre_han":
        source, date = "demo.v_giao_hang g", "g.ngay_gui"
        if plan.province or plan.channel:
            source += " JOIN demo.v_don_hang d ON d.don_hang_id = g.don_hang_id"
        fields = "COUNT(g.ngay_giao_thuc_te) AS so_don_da_giao, COUNT(*) FILTER (WHERE g.tre_han) AS so_don_tre"
    elif detail:
        source, date = "demo.v_don_hang d", "d.ngay"
        counts = ", ".join(f"COUNT(*) FILTER (WHERE d.trang_thai = '{s}') AS {c}" for s, c in (
            ("Đã giao", "so_don_da_giao"), ("Đã hủy", "so_don_huy"), ("Trả hàng", "so_don_tra")))
        fields = f"COUNT(*) AS so_don, {counts}, SUM(d.doanh_thu) AS doanh_thu"
    else:
        source, date = "demo.v_doanh_thu_theo_cua_hang d", "d.thang"
        fields = ("SUM(d.so_don) AS so_don, SUM(d.so_don - d.so_don_huy - d.so_don_tra) AS so_don_da_giao,"
                  " SUM(d.so_don_huy) AS so_don_huy, SUM(d.so_don_tra) AS so_don_tra, SUM(d.doanh_thu) AS doanh_thu")
    now, then = window.sql("now", date), window.sql("then", date)
    return (f"SELECT CASE WHEN {now} THEN 'Kỳ này' ELSE 'Kỳ so sánh' END AS ky, {fields} FROM {source}"
            f" WHERE (({now}) OR ({then})){scope} GROUP BY 1 ORDER BY 1 DESC")


# ---------------------------------------------------------------- công thức

def factors(then: dict[str, float], now: dict[str, float], days: tuple[int, int]) -> list[dict[str, Any]]:
    """Tách thay đổi doanh thu theo yếu tố; phần đóng góp cộng lại đúng bằng mức thay đổi. [] khi có yếu tố bằng 0."""
    if any(not t[k] for t in (then, now) for k in ("so_don", "so_don_da_giao", "doanh_thu")):
        return []

    def split(t: dict[str, float], n: int) -> tuple[float, ...]:
        return n, t["so_don"] / n, t["so_don_da_giao"] / t["so_don"], t["doanh_thu"] / t["so_don_da_giao"]
    r0, r1 = then["doanh_thu"], now["doanh_thu"]
    weight = r0 if math.isclose(r0, r1) else (r1 - r0) / math.log(r1 / r0)
    named = (("Số ngày trong kỳ", "so_ngay"), ("Số đơn mỗi ngày", "so_don"), ("Tỷ lệ giao thành công", "ty_le"), ("Giá trị mỗi đơn đã giao", "doanh_thu"))
    out = [{"name": name, "unit": unit, "before": a, "after": b, "contribution": weight * math.log(b / a)}
           for (name, unit), a, b in zip(named, split(then, days[0]), split(now, days[1]))]
    return [f for f in out if f["unit"] != "so_ngay" or f["before"] != f["after"]]


def _ratio_part(a: float, b: float, n0: float, n1: float, d0: float, d1: float, middle: float, change: float) -> tuple[float, ...]:
    """Nhóm góp vào thay đổi tỷ lệ chung theo hai đường: tỷ lệ của chính nó đổi, và tỷ trọng của nó đổi."""
    before = a / n0 if n0 else b / n1 if n1 else 0.0
    after = b / n1 if n1 else before
    w0, w1 = n0 / d0, n1 / d1
    weight = (w0 + w1) / 2
    part = weight * (after - before) + (w1 - w0) * ((before + after) / 2 - middle)
    pooled = (a + b) / (n0 + n1) if n0 + n1 else 0.0
    noise = weight * math.sqrt(pooled * (1 - pooled) * (1 / n0 + 1 / n1)) if n0 and n1 else math.inf
    return before, after, part, change * weight, noise


def split_groups(rows: list[dict[str, Any]], kind: str, totals: tuple[float, float] = (1, 1)) -> tuple[float, list[dict[str, Any]]]:
    """(mức thay đổi của cả bảng, các nhóm). Phần đóng góp của các nhóm cộng lại bằng mức thay đổi.

    kind: "sum" = giá trị cộng dồn; "ratio" = tỷ lệ tính riêng trong từng nhóm; "parts" = nhóm chia tử số, totals là mẫu số chung."""
    rows = [{k: v if k == "nhom" else float(v or 0) for k, v in r.items()} for r in rows]
    v0, v1 = sum(r["gia_tri_truoc"] for r in rows), sum(r["gia_tri_nay"] for r in rows)
    d0, d1 = totals if kind == "parts" else (sum(r["nen_truoc"] for r in rows), sum(r["nen_nay"] for r in rows))
    if not rows or (kind != "sum" and not (d0 and d1)):
        return 0.0, []
    change = v1 - v0 if kind == "sum" else v1 / d1 - v0 / d0
    middle = 0.0 if kind == "sum" else (v0 / d0 + v1 / d1) / 2
    growth = v1 / v0 if v0 else 1.0
    groups = []
    for r in rows:
        a, b, n0, n1 = r["gia_tri_truoc"], r["gia_tri_nay"], r["nen_truoc"], r["nen_nay"]
        if kind == "ratio":
            before, after, part, usual, noise = _ratio_part(a, b, n0, n1, d0, d1, middle, change)
        elif kind == "parts":
            before, after = a / d0, b / d1
            part, usual = after - before, change * a / v0 if v0 else 0.0
            noise = math.sqrt(before / d0 + after / d1)
        else:
            before, after, part, usual = a, b, b - a, a * (growth - 1)
            # Không có bình phương từng đơn thì giả định độ lệch chuẩn của giá trị đơn gấp đôi trung bình.
            s0 = r.get("binh_phuong_truoc", 5 * a * a / n0 if n0 else 0.0)
            s1 = r.get("binh_phuong_nay", 5 * b * b / n1 if n1 else 0.0)
            noise = math.sqrt(s0 * growth ** 2 + s1)
        excess = part - usual
        sure = abs(excess) > SIGMAS * noise
        groups.append({
            "name": "(không rõ)" if r["nhom"] is None else str(r["nhom"]), "before": before, "after": after, "contribution": part, "excess": excess,
            "standout": len(rows) > 1 and sure and abs(excess) >= MIN_SHARE * abs(change),
            "dominant": len(rows) > 1 and not sure and excess * change > 0 and abs(excess) >= DOMINANT * abs(change),
        })
    # Nhóm đẩy thay đổi đi theo chiều chung đứng trước: đó là thứ người hỏi đang tìm.
    groups.sort(key=lambda g: (not g["standout"], not g["dominant"], g["standout"] and g["excess"] * change < 0, -abs(g["excess"] if g["standout"] or g["dominant"] else g["contribution"])))
    return change, groups


# ---------------------------------------------------------------- viết bằng lời

def _vn(value: float, digits: int) -> str:
    text = f"{value:,.{digits}f}"
    if digits:
        text = text.rstrip("0").rstrip(".")
    return text.replace(",", "_").replace(".", ",").replace("_", ".")


def show(value: float, unit: str) -> str:
    if unit == "ty_le":
        return f"{_vn(value * 100, 1)}%"
    if unit == "doanh_thu":
        size = abs(value)
        return f"{_vn(value / 1e9, 2)} tỷ đ" if size >= 1e9 else f"{_vn(value / 1e6, 1)} triệu đ" if size >= 1e6 else f"{_vn(value, 0)} đ"
    return _vn(value, 0 if float(value).is_integer() or abs(value) >= 1000 else 1)


def show_gap(value: float, unit: str) -> str:
    """Độ lớn của một mức chênh lệch; chênh lệch giữa hai tỷ lệ đọc là điểm phần trăm."""
    return f"{_vn(abs(value) * 100, 2)} điểm phần trăm" if unit == "ty_le" else show(abs(value), unit)


def period_name(period: tuple[str, str]) -> str:
    (y0, m0), (y1, m1) = ((int(m[:4]), int(m[5:])) for m in period)
    if period[0] == period[1]:
        return f"tháng {m0}/{y0}"
    if y0 == y1 and (m0, m1) == (1, 12):
        return f"năm {y0}"
    if y0 == y1 and m1 - m0 == 2 and m0 % 3 == 1:
        return f"quý {m0 // 3 + 1}/{y0}"
    return f"tháng {m0}/{y0} đến {m1}/{y1}"


def _lower(text: str) -> str:
    return text[0].lower() + text[1:]


def _move(item: dict[str, Any], unit: str) -> str:
    a, b = show(item["before"], unit), show(item["after"], unit)
    if a == b:
        return f"giữ ở mức {a}"
    return f"tăng từ {a} lên {b}" if item["after"] > item["before"] else f"giảm từ {a} xuống {b}"


def _share(part: float, whole: float) -> str:
    ratio = part / whole if whole else 0
    return f", bằng {_vn(ratio * 100, 0)}% mức {'tăng' if whole > 0 else 'giảm'} chung" if 0.005 <= ratio <= 1 else ""


def conclude(result: dict[str, Any], direction: Optional[str]) -> list[str]:
    total, unit, label = result["total"], result["unit"], result["metric_label"]
    change, up = total["change"], total["change"] > 0
    word = "tăng" if up else "giảm"
    now, then = result["current"]["name"], result["baseline"]["name"]
    if not change:
        return [f"{label} {now} bằng đúng {then}: {show(total['after'], unit)}."]
    percent = f" ({_vn(abs(change / total['before']) * 100, 1)}%)" if total["before"] and unit != "ty_le" else ""
    head = f"{label} {now} là {show(total['after'], unit)}, {word} {show_gap(change, unit)}{percent} so với {then}."
    lines = [f"Số liệu ngược với câu hỏi. {head}" if direction and direction != ("tang" if up else "giam") else head]
    if total["ordinary"]:
        lines.append("Mức thay đổi này nằm trong dao động bình thường của số liệu, nên chưa đủ căn cứ để chỉ ra một nguyên nhân.")

    big = [] if total["ordinary"] else sorted((f for f in result["factors"] if abs(f["contribution"]) >= 0.2 * abs(change)), key=lambda f: -abs(f["contribution"]))
    same_way = [f for f in big if f["contribution"] * change > 0]
    for i, f in enumerate(same_way[:2]):
        lines.append(f"{'Tiếp theo' if i else 'Yếu tố chính'}: {_lower(f['name'])} {_move(f, f['unit'])}, làm {label.lower()} {word} "
                     f"{show_gap(f['contribution'], unit)}{_share(f['contribution'], change)}."
                     + (" Một phần là do đơn mới đặt chưa kịp giao." if result["unfinished"] and f["unit"] == "ty_le" else ""))
    for f in [f for f in big if f["contribution"] * change < 0][:1]:
        lines.append(f"Ngược lại, {_lower(f['name'])} {_move(f, f['unit'])}, bù lại {show_gap(f['contribution'], unit)}.")

    plain, unsure = [], 0
    for d in result["dimensions"]:
        g = d["groups"][0]
        if not g["standout"]:
            if g["dominant"] and unsure < 2 and not total["ordinary"]:
                unsure += 1
                lines.append(f"Theo {_lower(d['name'])}, “{g['name']}” {_move(g, unit)}{_share(g['contribution'], d['change'])}."
                             " Nhóm này có ít đơn hoặc có vài đơn rất lớn, nên cũng có thể chỉ là ngẫu nhiên.")
            elif not g["dominant"] and len(d["groups"]) > 1:
                plain.append(_lower(d["name"]))
            continue
        how = "ngược hướng với mức chung" if g["contribution"] * change <= 0 else "mạnh hơn hẳn mức chung" if g["excess"] * change > 0 else "ít hơn hẳn mức chung"
        lines.append(f"Theo {_lower(d['name'])}, “{g['name']}” {_move(g, unit)}, {how}{_share(g['contribution'], d['change'])}.")
    if plain and not total["ordinary"]:
        lines.append(f"Chưa thấy nhóm nào lệch hẳn mức chung khi chia theo {', '.join(plain)}.")
    if result["odd_days"]:
        days = ", ".join(f"{_lower(a['label'])} ({show(a['value'], unit)}, {a['direction']} hơn hẳn)" for a in result["odd_days"])
        lines.append(f"Những ngày khác thường trong hai kỳ: {days}.")
    return lines


# ---------------------------------------------------------------- chạy

def _dicts(outcome: runner.Outcome) -> list[dict[str, Any]]:
    names = [c["name"] for c in outcome.columns]
    return [dict(zip(names, r)) for r in outcome.rows]


def _pick(wanted: str, known: list[str], what: str) -> str:
    """Giá trị thật trong CSDL ứng với chữ người dùng gõ (không phân biệt dấu)."""
    key = " ".join(strip_accents(wanted).split())
    close = [k for k in known if strip_accents(k) == key] or [k for k in known if key in strip_accents(k)]
    if len(close) == 1:
        return close[0]
    some = ", ".join((close or sorted(known))[:8])
    raise CannotAnalyse(f"Có nhiều {what} giống “{wanted}”: {some}. Bạn muốn xem {what} nào?" if close else f"Không tìm thấy {what} “{wanted}”. Ví dụ: {some}.")


def _scope(plan: Plan, user: UserContext, detail: bool) -> tuple[str, list[str]]:
    """(điều kiện lọc thêm, tên phạm vi để hiển thị). Giá trị lọc luôn là giá trị có thật trong CSDL."""
    conditions, names = [], []
    if plan.shop and user.role != "nguoi_ban":
        shops = {r["ten_cua_hang"]: int(r["id"]) for r in _dicts(runner.run("SELECT id, ten_cua_hang FROM demo.cua_hang ORDER BY 2", user))}
        name = _pick(plan.shop, list(shops), "cửa hàng")
        conditions.append(f"{'g' if plan.metric == 'ty_le_tre_han' else 'd'}.cua_hang_id = {shops[name]}")
        names.append(name)
    if (plan.province or plan.channel) and not detail:
        raise CannotAnalyse("Vai trò của bạn chỉ xem được số liệu tổng hợp, không lọc được theo tỉnh thành hay kênh đặt hàng.")
    for column, wanted, what in (("tinh_thanh_giao", plan.province, "tỉnh thành"), ("kenh", plan.channel, "kênh đặt hàng")):
        if wanted:
            known = [r["ten"] for r in _dicts(runner.run(f"SELECT DISTINCT d.{column} AS ten FROM demo.v_don_hang d", user)) if r["ten"]]
            name = _pick(wanted, known, what)
            quoted = name.replace("'", "''")
            conditions.append(f"d.{column} = '{quoted}'")
            names.append(name)
    return "".join(f" AND {c}" for c in conditions), names


def _last_day(late: bool, user: UserContext) -> Optional[dt.date]:
    column, source = ("ngay_gui", "demo.v_giao_hang") if late else ("ngay", "demo.v_don_hang")
    rows = runner.run(f"SELECT MAX({column}) AS ngay_cuoi FROM {source}", user).rows
    return dt.date.fromisoformat(str(rows[0][0])[:10]) if rows and rows[0][0] else None


def _daily(outcome: runner.Outcome, window: Window) -> tuple[list[dict], list[dict]]:
    """(điểm từng ngày của hai kỳ, những ngày bất thường)."""
    points, odd = [], []
    for which in ("then", "now"):
        start, end = window.days[which]
        part = [r for r in outcome.rows if start.isoformat() <= str(r[0])[:10] < end.isoformat()]
        points += [{"period": which, "day": (dt.date.fromisoformat(str(r[0])[:10]) - start).days + 1, "value": r[1]} for r in part]
        odd += insight.find_anomalies(outcome.columns, part)
    return points, odd


def run(plan: Plan, user: UserContext, today: Optional[dt.date] = None) -> tuple[runner.Outcome, dict[str, Any]]:
    """(kết quả tổng, phần phân tích). Ném CannotAnalyse khi không làm được; lỗi của runner để nơi gọi xử lý."""
    today = today or dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date()
    if user.role == "khach_hang":
        raise CannotAnalyse("Phân tích nguyên nhân dành cho người bán và quản lý.")
    detail = user.allowed_tables is None or "v_don_hang" in user.allowed_tables
    late = plan.metric == "ty_le_tre_han"
    one_shop = user.role == "nguoi_ban" or plan.shop is not None
    where, names = _scope(plan, user, detail)
    window = Window(plan, _last_day(late, user) if late or detail else None, today)

    dims = _late_dims(one_shop, plan, detail) if late else _order_dims(one_shop, plan) if detail else _summary_dims(one_shop, plan)
    jobs = [_total_sql(plan, window, detail, where), *(_group_sql(d, window, where) for d in dims)]
    by_day = detail and plan.metric in ("doanh_thu", "so_don") and max(window.length("now"), window.length("then")) <= MAX_DAYS
    if by_day:
        value = "SUM(d.doanh_thu) AS doanh_thu" if plan.metric == "doanh_thu" else "COUNT(*) AS so_don"
        jobs.append(f"SELECT d.ngay AS ngay, {value} FROM demo.v_don_hang d"
                    f" WHERE (({window.sql('now', 'd.ngay')}) OR ({window.sql('then', 'd.ngay')})){where} GROUP BY 1 ORDER BY 1")
    with ThreadPoolExecutor(max_workers=3) as pool:     # kết nối tới CSDL có hạn, chừa phần cho người khác
        outcomes = list(pool.map(lambda sql: runner.run(sql, user), jobs))

    ratio = plan.metric in RATIOS
    unit = "ty_le" if ratio else plan.metric
    periods = {r["ky"]: {k: v or 0 for k, v in r.items()} for r in _dicts(outcomes[0])}
    if len(periods) < 2:
        raise CannotAnalyse("Một trong hai kỳ không có dữ liệu để so sánh.")
    then, now = periods["Kỳ so sánh"], periods["Kỳ này"]
    top, under = RATIOS.get(plan.metric, (plan.metric, ()))
    d0, d1 = (float(sum(t[c] for c in under)) if ratio else 1.0 for t in (then, now))
    if not (d0 and d1):
        raise CannotAnalyse("Một trong hai kỳ không có dữ liệu để so sánh.")
    before, after = then[top] / d0, now[top] / d1

    dimensions, spread = [], 0.0
    for dim, outcome in zip(dims, outcomes[1:]):
        rows = _dicts(outcome)
        change, groups = split_groups(rows, "parts" if dim.parts else "ratio" if ratio else "sum", (d0, d1))
        if not groups:
            continue
        if dim.square and not dim.note:
            spread = max(spread, sum(r["binh_phuong_truoc"] + r["binh_phuong_nay"] for r in rows))
        dimensions.append({"name": dim.name, "note": dim.note, "change": change, "more": max(0, len(groups) - GROUPS_SHOWN),
                           "groups": groups[:GROUPS_SHOWN]})

    def weight(d: dict[str, Any]) -> float:
        return max((abs(g["excess"] / d["change"]) for g in d["groups"] if (g["standout"] or g["dominant"]) and d["change"]), default=0)
    dimensions.sort(key=weight, reverse=True)

    if ratio:
        pooled = (then[top] + now[top]) / (d0 + d1)
        ordinary = abs(after - before) < 2 * math.sqrt(pooled * (1 - pooled) * (1 / d0 + 1 / d1))
    else:
        ordinary = abs(after - before) < max(2 * math.sqrt(spread), SMALL_CHANGE * max(before, after))
    days, odd = _daily(outcomes[-1], window) if by_day else ([], [])

    def period(which: str, months: tuple[str, str]) -> dict[str, Any]:
        return {"from": months[0], "to": months[1], "name": period_name(months), "days": window.length(which)}
    result = {
        "metric": plan.metric, "metric_label": METRICS[plan.metric], "unit": unit, "scope": names,
        "shop": plan.shop, "province": plan.province, "channel": plan.channel,
        "current": period("now", plan.current), "baseline": period("then", plan.baseline),
        "total": {"before": before, "after": after, "change": after - before, "ordinary": ordinary},
        "factors": factors(then, now, (window.length("then"), window.length("now"))) if plan.metric == "doanh_thu" else [],
        "dimensions": dimensions, "days": days, "odd_days": odd, "notes": [*plan.notes, *window.notes],
        "unfinished": window.unfinished, "queries": [o.sql for o in outcomes],
    }
    result["conclusion"] = conclude(result, plan.direction)
    return outcomes[0], result


def ask_why(sql: str, columns: list[dict], rows: list[list[Any]], user: UserContext) -> Optional[str]:
    """Câu "vì sao" gợi ý cho một bảng số liệu theo tháng: tháng đã trọn có mức đổi lớn nhất so với tháng liền trước.

    Chỉ gợi ý khi bảng là số của cả phạm vi người hỏi, vì câu gợi ý không mang theo điều kiện lọc của bảng."""
    names = [c["name"] for c in columns]
    metric = next((n for n in names if n in METRICS), None)
    if user.role == "khach_hang" or not metric or "thang" not in names or "v_doanh_thu_theo_thang" not in sql:
        return None
    m, y = names.index("thang"), names.index(metric)
    this_month = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).strftime("%Y-%m")
    values = {str(r[m]): float(r[y]) for r in rows if r[y] and str(r[m]) < this_month}
    moves = [(v / values[month_add(k, -1)] - 1, k) for k, v in values.items() if len(k) == 7 and month_add(k, -1) in values]
    if not moves:
        return None
    move, month = max(moves, key=lambda x: abs(x[0]))
    return f"Vì sao {METRICS[metric].lower()} {period_name((month, month))} {'tăng' if move > 0 else 'giảm'}?" if abs(move) >= 0.1 else None


def follow_ups(result: dict[str, Any]) -> list[str]:
    if result["scope"]:
        return []
    name, label = result["current"]["name"], result["metric_label"].lower()
    others = [m for m in ("doanh_thu", "so_don", "ty_le_huy") if m != result["metric"]][:2]
    now, then = result["current"]["from"], result["baseline"]["from"]
    same_season = now[5:] == then[5:]
    return ([] if same_season else [f"Vì sao {label} {name} thay đổi so với cùng kỳ năm ngoái?"]) + [
        f"Vì sao {METRICS[m].lower()} {name} thay đổi?" for m in others]
