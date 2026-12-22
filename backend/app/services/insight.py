"""Đọc kết quả truy vấn: viết nhận xét bằng tiếng Việt và tìm điểm bất thường.

Tính bằng công thức, không nhờ AI: con số trong nhận xét luôn đúng với bảng, không tốn lượt gọi, và dữ liệu không rời
khỏi hệ thống.
"""
from __future__ import annotations

import datetime as dt
import re
from statistics import median
from typing import Any, Optional

MIN_POINTS = 6            # ít điểm hơn thì chưa đủ để gọi điểm nào là bất thường
THRESHOLD = 3.5           # ngưỡng điểm z hiệu chỉnh (Iglewicz & Hoaglin)
MIN_GAP = 0.25            # lệch dưới 25% so với mức thường thì bỏ qua dù điểm z cao

_TIME_NAME = re.compile(r"^(thang|ngay|nam|quy|tuan|gio|thu)(_|$)")
_TIME_VALUE = re.compile(r"^(Quý \d|\d{4}-\d{2}(-\d{2})?)")
_RATIO = re.compile(r"^(ty_le|ti_le)")
_PERCENT = re.compile(r"phan_tram")
_MONEY = re.compile(r"doanh_thu|tien|chi|gia(_|$)|gmv|giam")
_NOT_ADDITIVE = re.compile(r"^(ty_le|ti_le|phan_tram|gia_tri|so_sao|so_ngay|hang$|xep_hang)|_tb$|trung_binh|trung_vi|luy_ke|^gia(_|$)")
_IDENTIFIER = re.compile(r"(^|_)(id|ma)$|^(nam|thang|quy|tuan|ngay|gio|thu|hang|xep_hang)$")

_THIS_YEAR = re.compile(r"(^|_)nam_nay(_|$)")
_LAST_YEAR = re.compile(r"(^|_)nam_(ngoai|truoc)(_|$)")

# Tên cột do AI đặt không có dấu. Cụm dài đứng trước. Chỉ thêm dấu khi biết hết các chữ trong tên: thêm nửa vời ("giao hạng")
# còn khó đọc hơn để nguyên. "hang" (hàng/hạng) và "gia" (giá/gia) chỉ nằm trong cụm, vì đứng riêng thì không biết là chữ nào.
_WORDS = {tuple(k.split("_")): v for k, v in {
    "phan_tram": "phần trăm", "tang_truong": "tăng trưởng", "doanh_thu": "doanh thu", "nam_ngoai": "năm ngoái", "nam_truoc": "năm trước",
    "nam_nay": "năm nay", "nam_sau": "năm sau", "thang_truoc": "tháng trước", "thang_nay": "tháng này", "cung_ky": "cùng kỳ",
    "ky_truoc": "kỳ trước", "ky_nay": "kỳ này", "so_luong": "số lượng", "so_don_hang": "số đơn hàng", "so_don": "số đơn",
    "so_san_pham": "số sản phẩm", "so_khach_hang": "số khách hàng", "so_khach": "số khách", "so_cua_hang": "số cửa hàng",
    "so_danh_gia": "số đánh giá", "so_danh_muc": "số danh mục", "so_ngay": "số ngày", "so_lan": "số lần", "so_sao": "số sao", "so_ma": "số mã",
    "san_pham": "sản phẩm", "cua_hang": "cửa hàng", "danh_muc": "danh mục", "khach_hang": "khách hàng", "don_hang": "đơn hàng",
    "giao_hang": "giao hàng", "tra_hang": "trả hàng", "tien_hang": "tiền hàng", "mat_hang": "mặt hàng", "xep_hang": "xếp hạng",
    "danh_gia": "đánh giá", "giam_gia": "giảm giá", "gia_niem_yet": "giá niêm yết", "gia_goc": "giá gốc", "gia_tri": "giá trị",
    "gia_ban": "giá bán", "don_gia": "đơn giá", "gia_tb": "giá trung bình", "gia_cao_nhat": "giá cao nhất", "gia_thap_nhat": "giá thấp nhất",
    "tinh_thanh": "tỉnh thành", "thuong_hieu": "thương hiệu", "trang_thai": "trạng thái", "van_chuyen": "vận chuyển",
    "thanh_toan": "thanh toán", "ty_le": "tỷ lệ", "ti_le": "tỷ lệ", "trung_binh": "trung bình", "trung_vi": "trung vị",
    "chenh_lech": "chênh lệch", "thay_doi": "thay đổi", "luy_ke": "lũy kế", "tien_hoan": "tiền hoàn", "tong_tien": "tổng tiền",
    "ton_kho": "tồn kho", "thuc_te": "thực tế", "du_kien": "dự kiến", "bat_dau": "bắt đầu", "ket_thuc": "kết thúc", "phan_hoi": "phản hồi",
    "chi_tiet": "chi tiết", "toi_thieu": "tối thiểu", "toi_da": "tối đa", "cao_nhat": "cao nhất", "thap_nhat": "thấp nhất",
    "lon_nhat": "lớn nhất", "nho_nhat": "nhỏ nhất", "gioi_tinh": "giới tính", "nhom_tuoi": "nhóm tuổi", "ngay_sinh": "ngày sinh",
    "tre_han": "trễ hạn", "hoan_tien": "hoàn tiền", "tham_gia": "tham gia", "niem_yet": "niêm yết", "tang_them": "tăng thêm",
    "ben_phat_hanh": "bên phát hành", "hinh_anh": "hình ảnh", "danh_muc_cap": "danh mục cấp", "cap": "cấp", "don_vi": "đơn vị",
    "thanh_vien": "thành viên", "ho_ten": "họ tên", "ly_do": "lý do", "mo_ta": "mô tả", "dang_ky": "đăng ký", "ngay_dang": "ngày đăng",
    "noi_dung": "nội dung", "tra_loi": "trả lời", "phuong_thuc": "phương thức", "so_dien_thoai": "số điện thoại", "da_giao": "đã giao",
    "thanh_tien": "thành tiền", "ton": "tồn", "co": "có", "code": "code", "email": "email",
    "ma_kh": "mã khách hàng", "kh": "khách hàng", "sp": "sản phẩm", "dt": "doanh thu", "tb": "trung bình",
    "thang": "tháng", "ngay": "ngày", "nam": "năm", "quy": "quý", "tuan": "tuần", "gio": "giờ", "thu": "thứ", "ten": "tên", "ma": "mã",
    "tong": "tổng", "huy": "hủy", "tre": "trễ", "ban": "bán", "chi": "chi", "phi": "phí", "nhom": "nhóm", "dat": "đặt", "gui": "gửi",
    "giao": "giao", "kenh": "kênh", "loai": "loại", "cha": "cha", "con": "con", "moi": "mới", "cu": "cũ", "theo": "theo", "va": "và",
    "cua": "của", "truoc": "trước", "sau": "sau", "dau": "đầu", "cuoi": "cuối", "lan": "lần", "luot": "lượt", "muc": "mức",
    "sao": "sao", "don": "đơn", "tien": "tiền", "hoan": "hoàn", "mua": "mua", "tra": "trả", "tang": "tăng", "giam": "giảm",
    "nguoi": "người", "khach": "khách", "dong": "dòng", "so": "số", "it": "ít", "nhieu": "nhiều", "nhat": "nhất", "cao": "cao", "thap": "thấp",
}.items()}


def name(column: str) -> str:
    """Tên cột viết cho người đọc: doanh_thu_nam_ngoai thành doanh thu năm ngoái; cua_hang_id thành mã cửa hàng."""
    words = [w for w in column.lower().split("_") if w]
    if words and words[-1] == "id":
        words = words[:-1] if words[0] == "ma" else ["ma", *words[:-1]]
    out, i = [], 0
    while i < len(words):
        size = next((n for n in (3, 2, 1) if tuple(words[i:i + n]) in _WORDS), 0)
        if not size and not words[i].isdigit():
            return column.replace("_", " ")
        out.append(_WORDS[tuple(words[i:i + size])] if size else words[i])
        i += size or 1
    return " ".join(out)


def _month_number(value: Any, column: str) -> Optional[int]:
    """Cột tháng chỉ ghi 1 đến 12, không kèm năm."""
    if column != "thang" or isinstance(value, bool) or not re.fullmatch(r"(0?[1-9]|1[0-2])(\.0)?", str(value)):
        return None
    return int(float(value))


def _this_year(columns: list[dict], y: str, question: str) -> bool:
    """Tháng không kèm năm: chỉ coi là của năm nay khi tên cột hoặc câu hỏi nói rõ."""
    if _LAST_YEAR.search(y):
        return False
    year = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).year
    return any(_THIS_YEAR.search(c["name"]) for c in columns) or bool(re.search(rf"năm nay|\b{year}\b", question.lower()))


def short(value: float, column: str) -> str:
    """Số gọn cho chỗ hẹp: 1,25 tỷ; 820 triệu."""
    for size, unit in ((1e9, " tỷ"), (1e6, " triệu")):
        if abs(value) >= size:
            return f"{value / size:,.2f}".rstrip("0").rstrip(".").replace(",", "_").replace(".", ",").replace("_", ".") + unit
    return _number(value, column).removesuffix(" đ")


def _number(value: float, column: str) -> str:
    if _RATIO.search(column) and abs(value) <= 1:
        value, unit = value * 100, "%"
    elif _PERCENT.search(column):
        unit = "%"
    else:
        unit = " đ" if _MONEY.search(column) and abs(value) >= 1000 else ""
    shown = f"{value:,.0f}" if abs(value) >= 1000 or float(value).is_integer() else f"{value:,.2f}".rstrip("0").rstrip(".")
    return shown.replace(",", "_").replace(".", ",").replace("_", ".") + unit


def _label(value: Any, column: str = "") -> str:
    if number := _month_number(value, column):
        return f"tháng {number}"
    text = "(không rõ)" if value is None else "Có" if value is True else "Không" if value is False else str(value)
    month = re.fullmatch(r"(\d{4})-(\d{2})", text)
    if month:
        return f"tháng {int(month[2])}/{month[1]}"
    day = re.match(r"(\d{4})-(\d{2})-(\d{2})", text)
    return f"ngày {int(day[3])}/{int(day[2])}/{day[1]}" if day else text if len(text) <= 60 else text[:57] + "..."


def _series(columns: list[dict], rows: list[list[Any]], chart: Optional[dict]) -> Optional[tuple[str, str, list[tuple[Any, float]]]]:
    """(cột nhãn, cột số, các điểm) đáng đọc nhất trong bảng."""
    names = [c["name"] for c in columns]
    numeric = [i for i, c in enumerate(columns) if c["type"] == "numeric" and not _IDENTIFIER.search(c["name"])]
    if not numeric:
        return None
    wanted = (chart or {}).get("y")
    y = names.index(wanted) if wanted in names and names.index(wanted) in numeric else numeric[0]
    wanted = (chart or {}).get("x")
    others = [i for i in range(len(names)) if i != y]
    if not others:
        return None
    x = names.index(wanted) if wanted in names and wanted != names[y] else next(
        (i for i in others if columns[i]["type"] != "numeric"), others[0])
    points = [(r[x], float(r[y])) for r in rows if isinstance(r[y], (int, float)) and not isinstance(r[y], bool)]
    return names[x], names[y], points


def _split_unfinished(column: str, points: list[tuple[Any, float]], this_year: bool = False) -> tuple[list[tuple[Any, float]], Optional[Any]]:
    """Bỏ tháng này / hôm nay ra khỏi phép so sánh: kỳ chưa hết thì số luôn thấp, không phải bất thường."""
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).date()
    now = {today.isoformat()[:7], today.isoformat()}
    if column.startswith("thang"):
        now.add(today.replace(day=1).isoformat())
    open_ = next((v for v, _ in points if isinstance(v, str) and v.removesuffix("T00:00:00") in now
                  or this_year and _month_number(v, column) == today.month), None)
    return ([p for p in points if p[0] != open_], open_) if open_ else (points, None)


def _is_time(column: str, points: list[tuple[Any, float]]) -> bool:
    labels = [p[0] for p in points]
    looks = bool(_TIME_NAME.search(column)) or all(isinstance(v, str) and _TIME_VALUE.match(v) for v in labels)
    return looks and len(set(map(str, labels))) == len(labels) and (
        labels == sorted(labels, key=lambda v: (str(type(v)), v)) if all(v is not None for v in labels) else False)


def find_anomalies(columns: list[dict], rows: list[list[Any]], chart: Optional[dict] = None, question: str = "") -> list[dict]:
    """Điểm lệch hẳn mức thường của cả cột (z hiệu chỉnh theo trung vị, không bị chính điểm lạ kéo lệch)."""
    series = _series(columns, rows, chart)
    if series is None or len(series[2]) < MIN_POINTS or len({str(p[0]) for p in series[2]}) < len(series[2]):
        return []
    x, y, points = series
    points, _ = _split_unfinished(x, points, _this_year(columns, y, question))
    if len(points) < MIN_POINTS:
        return []
    values = [v for _, v in points]
    middle = median(values)
    spread = median(abs(v - middle) for v in values)
    if spread == 0:
        return []
    found = []
    for label, value in points:
        score = 0.6745 * (value - middle) / spread
        gap = abs(value - middle) / abs(middle) if middle else 1.0
        if abs(score) > THRESHOLD and gap >= MIN_GAP:
            found.append((abs(score), {
                "label": _label(label, x), "column": y, "value": value, "direction": "cao" if value > middle else "thấp",
                "text": f"{_label(label, x).capitalize()}: {_number(value, y)}, "
                        f"{'cao' if value > middle else 'thấp'} hơn hẳn mức thường (khoảng {_number(middle, y)}).",
            }))
    return [a for _, a in sorted(found, key=lambda x: -x[0])[:3]]


def describe(columns: list[dict], rows: list[list[Any]], chart: Optional[dict] = None, truncated: bool = False, question: str = "") -> Optional[str]:
    """Một, hai câu tiếng Việt nói kết quả ra sao. None khi không có gì đáng nói ngoài bảng."""
    if not rows:
        return "Không có dữ liệu nào khớp câu hỏi."
    if len(rows) == 1:
        parts = []
        for c, v in zip(columns, rows[0]):
            if v is None:
                shown = "không có dữ liệu"
            elif isinstance(v, (int, float)) and not isinstance(v, bool) and not _IDENTIFIER.search(c["name"]):
                shown = _number(float(v), c["name"])
            else:
                shown = _label(v)
            parts.append((name(c["name"]), shown))
        if len(parts) > 5:
            return None
        return "Kết quả: " + "; ".join(f"{n} là {v}" for n, v in parts) + "."

    series = _series(columns, rows, chart)
    if series is None or len(series[2]) < 2:
        return f"Có {len(rows)} dòng{' đầu tiên' if truncated else ''} khớp câu hỏi."
    x, y, points = series
    total = sum(v for _, v in points)
    points, unfinished = _split_unfinished(x, points, _this_year(columns, y, question))
    if len(points) < 2:
        return f"Có {len(rows)} dòng khớp câu hỏi."
    top, low = max(points, key=lambda p: p[1]), min(points, key=lambda p: p[1])
    if top[1] == low[1]:
        return f"Cả {len(points)} dòng đều bằng nhau: {_number(top[1], y)}."
    text = f"Cao nhất là {_label(top[0], x)} ({_number(top[1], y)}), thấp nhất là {_label(low[0], x)} ({_number(low[1], y)})"
    if not truncated and len(points) > 2 and not _NOT_ADDITIVE.search(y):
        text += f", tổng cộng {_number(total, y)}"
    text += "."
    if _is_time(x, points):
        first, last = points[0], points[-1]
        if _RATIO.search(y) or _PERCENT.search(y):      # "tỷ lệ tăng 32%" dễ hiểu nhầm, nói thẳng hai đầu
            text += f" {_label(first[0], x).capitalize()} là {_number(first[1], y)}, {_label(last[0], x)} là {_number(last[1], y)}."
        elif first[1]:
            change = 100 * (last[1] - first[1]) / abs(first[1])
            text += (f" Từ {_label(first[0], x)} đến {_label(last[0], x)} gần như không đổi." if abs(change) < 1 else
                     f" Từ {_label(first[0], x)} đến {_label(last[0], x)} {'tăng' if change > 0 else 'giảm'} {_number(abs(round(change, 1)), 'phan_tram')}.")
    elif not truncated and len(points) > 2 and total > 0 and low[1] >= 0 and not _NOT_ADDITIVE.search(y):
        text += f" Riêng {_label(top[0], x)} chiếm {_number(round(100 * top[1] / total, 1), 'phan_tram')} của {len(points)} dòng này."
    if unfinished:
        text += f" {_label(unfinished, x).capitalize()} chưa hết nên không đem ra so sánh."
    return text
