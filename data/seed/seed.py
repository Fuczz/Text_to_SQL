"""Sinh dữ liệu mẫu nhất quán cho chợ thương mại điện tử nhiều người bán (schema demo).

Chạy sau supabase/migrations/002 và 003, bằng user postgres (APP_DATABASE_URL):

    python data/seed/seed.py               # xóa dữ liệu cũ trong demo rồi nạp lại
    python data/seed/seed.py --dry-run     # chỉ sinh và in thống kê, không ghi gì

Sản phẩm là THẬT (tên, ảnh, giá, mô tả trong san_pham_that.json, xem lam_sach_san_pham.py).
Phần còn lại là MÔ PHỎNG: tên người ghép ngẫu nhiên, email miền .example, số điện thoại giả, cửa hàng,
đơn vị vận chuyển, đơn hàng và đánh giá đều tự sinh. random.seed cố định nên cả nhóm luôn có cùng dữ liệu;
sửa file này thì nhớ chạy lại bộ đánh giá.

CẢNH BÁO: chạy script là xóa cả đơn hàng, cửa hàng, sản phẩm mà người dùng thật đã tạo trên Chợ Mây.

Khoảng thời gian: 01/01/2025 → 18/12/2026. Câu chuyện cài sẵn để AI có điều để "phát hiện":
  1. Ngày hội mua sắm: 9/9, 10/10, 11/11 (mạnh nhất), 12/12 tăng vọt số đơn; trước Tết tăng, trong Tết giảm.
  2. Cửa hàng "Thế Giới Phụ Kiện" (id 3) bị hủy đơn bất thường (~28% so với ~6% bình thường, lý do "Hết hàng") trong quý 2/2026.
  3. Sản phẩm SP00001 (tai nghe TWS không thương hiệu) của id 3 bị trả hàng nhiều và điểm đánh giá thấp.
  4. Đơn vị "Tốc Hành 24h" giao trễ hẳn trong tháng 1-2/2026 (cao điểm Tết).
  5. Xu hướng: "Điện thoại & Phụ kiện" tăng mạnh năm 2026; "Thời trang nữ" giảm từ giữa năm 2026.
  6. Thanh toán: COD giảm dần, Ví điện tử tăng dần theo thời gian.
"""

from __future__ import annotations

import argparse
import bisect
import datetime as dt
import json
import os
import random
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

SEED = 2026
START = dt.date(2025, 1, 1)
END = dt.date(2026, 12, 18)
VOUCHER_END = dt.date(2027, 2, 28)   # mã giảm giá phát sẵn vài tháng để Chợ Mây dùng được ngay
BASE_ORDERS_PER_DAY = 62

DANH_MUC_CAP_1 = [
    (1, "Điện thoại & Phụ kiện"), (2, "Thời trang nữ"), (3, "Thời trang nam"), (4, "Nhà cửa & Đời sống"),
    (5, "Sức khỏe & Sắc đẹp"), (6, "Mẹ & Bé"), (7, "Điện gia dụng"), (8, "Sách & Văn phòng phẩm"),
    (9, "Thể thao & Dã ngoại"), (10, "Máy tính & Điện tử"), (11, "Ô tô & Xe máy"), (12, "Thú cưng"),
]
DANH_MUC_CAP_2 = {  # id = cấp 1 * 100 + số thứ tự
    101: "Điện thoại", 102: "Tai nghe", 103: "Sạc & Cáp", 104: "Ốp lưng & Bao da", 105: "Sạc dự phòng",
    106: "Dán màn hình & Giá đỡ",
    201: "Váy đầm", 202: "Áo nữ", 203: "Quần nữ", 204: "Túi xách & Balo", 205: "Giày dép nữ", 206: "Đồ lót & Đồ ngủ",
    301: "Áo nam", 302: "Quần nam", 303: "Giày nam", 304: "Đồng hồ & Phụ kiện",
    401: "Đồ dùng nhà bếp", 402: "Chăn ga gối & Rèm", 403: "Trang trí nhà", 404: "Nội thất", 405: "Đèn & Chiếu sáng",
    406: "Dụng cụ sửa chữa", 407: "Phòng tắm & Giặt là",
    501: "Chăm sóc da", 502: "Trang điểm", 503: "Chăm sóc tóc", 504: "Nước hoa & Cơ thể", 505: "Thực phẩm bổ sung",
    602: "Đồ chơi", 603: "Quần áo trẻ em", 604: "Đồ dùng cho bé", 605: "Giày trẻ em",
    701: "Nồi & Bếp điện", 702: "Máy pha & Máy xay", 703: "Quạt", 704: "Máy hút bụi",
    801: "Dụng cụ mỹ thuật", 802: "Sách", 803: "Văn phòng phẩm",
    901: "Dụng cụ tập luyện", 902: "Giày thể thao", 903: "Dã ngoại", 904: "Môn thể thao",
    1001: "Laptop", 1002: "Máy tính & Màn hình", 1003: "Chuột & Bàn phím", 1004: "Loa & Micro",
    1005: "Máy ảnh & Quay phim", 1006: "Tivi", 1007: "Đồng hồ thông minh", 1008: "Máy in & Máy quét",
    1009: "Thiết bị mạng & Lưu trữ",
    1101: "Phụ kiện ô tô", 1102: "Phụ tùng", 1103: "Đồ đi mô tô",
    1201: "Thức ăn thú cưng", 1202: "Đồ dùng thú cưng",
}
SAN_PHAM_THAT = Path(__file__).with_name("san_pham_that.json")
TEN_SAN_PHAM_LOI = "Tai nghe Bluetooth không dây chống ồn TWS cao cấp"   # câu chuyện 3, món không có thương hiệu

# Cửa hàng: tên, loại, tỉnh, các danh mục cấp 1 chuyên bán. 3 cửa hàng đầu được dùng cho câu chuyện cài sẵn.
CUA_HANG = [
    ("Lumo Official Store", "Mall", "TP. Hồ Chí Minh", [1]),
    ("Thời Trang Mây", "Thường", "Hà Nội", [2]),
    ("Thế Giới Phụ Kiện", "Thường", "TP. Hồ Chí Minh", [1]),
    ("Nhà Xinh Decor", "Thường", "Hà Nội", [4]),
    ("Novi Beauty Mall", "Mall", "TP. Hồ Chí Minh", [5]),
    ("Mẹ Bé An Khang", "Thường", "Đà Nẵng", [6]),
    ("Điện Máy Gia Đình", "Mall", "Hà Nội", [7]),
    ("Nhà Sách Trí Tuệ", "Thường", "TP. Hồ Chí Minh", [8]),
    ("Thể Thao Năng Động", "Thường", "Bình Dương", [9]),
    ("Kava Men Official", "Mall", "TP. Hồ Chí Minh", [3]),
    ("Điện Tử Số Một", "Mall", "TP. Hồ Chí Minh", [10]),
    ("Phụ Tùng Sài Gòn", "Thường", "TP. Hồ Chí Minh", [11]),
    ("Nhà Của Boss", "Thường", "Hà Nội", [12]),
    ("Mây Boutique", "Mall", "TP. Hồ Chí Minh", [2]),
]
TEN_CUA_HANG_THEM = [
    "Góc Nhỏ", "Tiệm Nhà Mơ", "Phố Mua Sắm", "Chợ Xanh", "Ngôi Nhà Vui", "Kho Hàng Việt", "Trạm Tiện Ích",
    "Siêu Thị Mini", "Tiệm Cô Ba", "Hàng Hiệu Giá Tốt", "Nắng Mai", "Hoa Sen Shop", "Phương Đông", "Tân Thời",
    "Hạnh Phúc Store", "Sao Việt", "Đại Dương Xanh", "Ánh Dương", "Bình An Mart", "Thịnh Vượng", "Gia Bảo",
    "Minh Châu", "Thiên Phú", "Kim Long", "An Nhiên", "Hoàng Gia", "Vạn Phúc", "Mộc Lan", "Tâm An", "Phúc Lộc",
]
TINH_THANH = [  # (tên, trọng số khách hàng, vùng để tính thời gian giao)
    ("TP. Hồ Chí Minh", 28, "Nam"), ("Hà Nội", 24, "Bắc"), ("Bình Dương", 6, "Nam"), ("Đà Nẵng", 5, "Trung"),
    ("Đồng Nai", 5, "Nam"), ("Hải Phòng", 5, "Bắc"), ("Cần Thơ", 4, "Nam"), ("Khánh Hòa", 3, "Trung"),
    ("Nghệ An", 3, "Trung"), ("Thanh Hóa", 3, "Bắc"), ("Quảng Ninh", 3, "Bắc"), ("Lâm Đồng", 2, "Nam"),
    ("Huế", 2, "Trung"), ("Bà Rịa - Vũng Tàu", 2, "Nam"), ("Long An", 2, "Nam"), ("An Giang", 2, "Nam"),
    ("Bắc Ninh", 2, "Bắc"),
]
VUNG = {t: v for t, _, v in TINH_THANH}
DON_VI_VAN_CHUYEN = ["Giao Nhanh Việt", "Tốc Hành 24h", "Phương Nam Express", "Sao Mai Logistics"]
LY_DO_HUY = ["Khách đổi ý", "Đặt nhầm sản phẩm", "Giao quá lâu", "Hết hàng", "Tìm được giá tốt hơn"]
NHAN_XET = {
    5: ["Sản phẩm rất tốt, đúng mô tả", "Giao nhanh, đóng gói cẩn thận", "Chất lượng tuyệt vời, sẽ ủng hộ tiếp"],
    4: ["Hàng ổn so với giá", "Sản phẩm tốt, giao hơi chậm", "Khá hài lòng"],
    3: ["Tạm được", "Chất lượng trung bình", "Không như kỳ vọng lắm"],
    2: ["Chất lượng kém", "Sản phẩm khác mô tả", "Dùng vài ngày đã lỗi"],
    1: ["Rất thất vọng", "Hàng lỗi, không dùng được", "Không nên mua"],
}

HO = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương"]
DEM_NAM = ["Văn", "Minh", "Quốc", "Đức", "Thành", "Hữu", "Gia", "Anh", "Hoàng", "Công"]
DEM_NU = ["Thị", "Ngọc", "Thu", "Thanh", "Minh", "Phương", "Bảo", "Kim", "Mỹ", "Hồng"]
TEN_NAM = ["An", "Bình", "Cường", "Dũng", "Hải", "Hiếu", "Hùng", "Khoa", "Long", "Nam", "Phúc", "Quân", "Sơn",
           "Tài", "Thắng", "Trung", "Tuấn", "Việt", "Vinh", "Khánh"]
TEN_NU = ["Anh", "Châu", "Dung", "Giang", "Hà", "Hạnh", "Hương", "Lan", "Linh", "Mai", "Ngân", "Nhung", "Oanh",
          "Phương", "Quỳnh", "Thảo", "Trang", "Uyên", "Vy", "Yến"]
KHONG_DAU = str.maketrans(
    "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ",
    "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd",
)


@dataclass
class Data:
    tables: dict[str, list[tuple]] = field(default_factory=lambda: defaultdict(list))


def round_k(x: float) -> int:
    """Làm tròn tới nghìn đồng."""
    return int(round(x / 1000.0)) * 1000


def day_multiplier(d: dt.date) -> float:
    """Hệ số số đơn theo ngày: tăng trưởng, cuối tuần, ngày hội mua sắm, Tết."""
    t = (d - START).days / (END - START).days
    m = 1.0 + 0.55 * t                                    # tăng trưởng đều qua 23 tháng
    if d.weekday() >= 5:
        m *= 1.15
    if d.day == 25:                                       # ngày lương
        m *= 1.2
    if (d.month, d.day) in {(9, 9), (10, 10), (12, 12)}:
        m *= 3.0
    if (d.month, d.day) == (11, 11):
        m *= 5.0
    tet = {2025: dt.date(2025, 1, 29), 2026: dt.date(2026, 2, 17)}[d.year] if d.year in (2025, 2026) else None
    if tet:
        delta = (d - tet).days
        if -14 <= delta < -2:
            m *= 1.35                                     # sắm Tết
        elif -2 <= delta <= 5:
            m *= 0.35                                     # nghỉ Tết
    return m


def category_trend(parent: int, d: dt.date) -> float:
    if parent == 1 and d.year == 2026:
        return 1.0 + 0.08 * d.month                       # Điện thoại & Phụ kiện tăng dần năm 2026
    if parent == 2 and d >= dt.date(2026, 6, 1):
        return 0.55                                       # Thời trang nữ giảm từ giữa 2026
    return 1.0


def payment_method(rng: random.Random, d: dt.date) -> str:
    t = (d - START).days / (END - START).days
    cod = 0.55 - 0.25 * t
    vi = 0.20 + 0.25 * t
    the = 0.15
    return rng.choices(["COD", "Ví điện tử", "Thẻ", "Chuyển khoản"], [cod, vi, the, 1 - cod - vi - the])[0]


def generate() -> Data:
    rng = random.Random(SEED)
    data = Data()
    t = data.tables

    # Danh mục --------------------------------------------------------------
    for i, ten in DANH_MUC_CAP_1:
        t["danh_muc"].append((i, ten, None))
    for i, ten in DANH_MUC_CAP_2.items():
        t["danh_muc"].append((i, ten, i // 100))
    that = json.loads(SAN_PHAM_THAT.read_text(encoding="utf-8"))
    theo_cha = defaultdict(list)
    for p in that:
        theo_cha[p["danh_muc_id"] // 100].append(p)
    # Cửa hàng --------------------------------------------------------------
    shops = list(CUA_HANG)
    tinh_names = [x[0] for x in TINH_THANH]
    tinh_w = [x[1] for x in TINH_THANH]
    for ten in TEN_CUA_HANG_THEM:
        n_cat = 1 if rng.random() < 0.7 else 2
        # ngành hàng càng nhiều sản phẩm càng nhiều cửa hàng bán
        cats = list(dict.fromkeys(rng.choices(list(theo_cha), [len(v) for v in theo_cha.values()], k=n_cat)))
        shops.append((ten, "Mall" if rng.random() < 0.12 else "Thường", rng.choices(tinh_names, tinh_w)[0], cats))
    shop_cats, shop_weight, shop_tinh = {}, {}, {}
    for idx, (ten, loai, tinh, cats) in enumerate(shops, start=1):
        joined = START - dt.timedelta(days=rng.randint(60, 900))
        if idx > 30:                                      # vài cửa hàng mới tham gia trong kỳ
            joined = START + dt.timedelta(days=rng.randint(30, 400))
        t["cua_hang"].append((idx, f"CH{idx:03d}", ten, tinh, loai, joined))
        shop_cats[idx] = cats
        shop_tinh[idx] = tinh
        shop_weight[idx] = (2.2 if loai == "Mall" else 1.0) * rng.uniform(0.5, 1.6)
    shop_joined = {r[0]: r[5] for r in t["cua_hang"]}

    # Sản phẩm --------------------------------------------------------------
    products_of_shop = defaultdict(list)    # shop -> [(id, gia, weight, parent)]
    product_info = {}
    sp_id = 0

    def add_product(shop: int, p: dict, weight: float | None = None) -> int:
        nonlocal sp_id
        sp_id += 1
        gia = p["gia"]
        ngay_dang = max(shop_joined[shop], START - dt.timedelta(days=200)) + dt.timedelta(days=rng.randint(0, 500))
        ngay_dang = min(ngay_dang, END - dt.timedelta(days=rng.randint(3, 30)))
        trang_thai = "Ngừng bán" if rng.random() < 0.04 else "Đang bán"
        # hàng đắt bán ít hơn: máy quay 700 triệu không thể bán chạy như cáp sạc
        w = weight if weight is not None else min(rng.paretovariate(1.6), 12) * min(1.0, (400_000 / gia) ** 1.1)
        ton = 0 if rng.random() < 0.02 else rng.randint(5, 400) if gia < 5_000_000 else rng.randint(2, 40)
        t["san_pham"].append((sp_id, f"SP{sp_id:05d}", p["ten"], p["danh_muc_id"], shop, gia, ton, ngay_dang, trang_thai,
                              p["thuong_hieu"], p["gia_goc"], p["mo_ta"], p["hinh_anh"]))
        products_of_shop[shop].append(sp_id)
        product_info[sp_id] = {"gia": gia, "w": w, "shop": shop, "ngay_dang": ngay_dang}
        return sp_id

    # Câu chuyện 3: sản phẩm lỗi, bán chạy ở cửa hàng 3
    loi = next(p for p in that if p["ten"] == TEN_SAN_PHAM_LOI)
    BAD_PRODUCT = add_product(3, loi, weight=6.0)
    product_info[BAD_PRODUCT]["ngay_dang"] = START
    t["san_pham"][-1] = t["san_pham"][-1][:7] + (START, "Đang bán") + t["san_pham"][-1][9:]
    for cha, ds in theo_cha.items():
        ban = [sh for sh, cats in shop_cats.items() if cha in cats]
        ds = [p for p in ds if p is not loi]
        rng.shuffle(ds)
        for k, p in enumerate(ds):          # chia đều vòng đầu, sau đó ngẫu nhiên theo độ lớn cửa hàng
            add_product(ban[k % len(ban)] if k < 8 * len(ban) else rng.choices(ban, [shop_weight[x] for x in ban])[0], p)

    # Khách hàng ------------------------------------------------------------
    n_kh = 6000
    customers = []
    for i in range(1, n_kh + 1):
        gioi = "Nữ" if rng.random() < 0.58 else "Nam"
        ho = rng.choice(HO)
        dem = rng.choice(DEM_NU if gioi == "Nữ" else DEM_NAM)
        ten = rng.choice(TEN_NU if gioi == "Nữ" else TEN_NAM)
        ho_ten = f"{ho} {dem} {ten}"
        email = f"{ten.lower().translate(KHONG_DAU)}.{ho.lower().translate(KHONG_DAU)}{i}@khachhang.example"
        sdt = "09" + "".join(str(rng.randint(0, 9)) for _ in range(8))
        ngay_sinh = dt.date(rng.randint(1970, 2006), rng.randint(1, 12), rng.randint(1, 28))
        # 55% đăng ký trước kỳ dữ liệu, phần còn lại rải đều trong kỳ
        if rng.random() < 0.55:
            dk = START - dt.timedelta(days=rng.randint(1, 900))
        else:
            dk = START + dt.timedelta(days=rng.randint(0, (END - START).days - 20))
        customers.append([f"KH{i:06d}", ho_ten, email, sdt, gioi, ngay_sinh, rng.choices(tinh_names, tinh_w)[0], dk,
                          rng.paretovariate(1.3)])
    customers.sort(key=lambda c: c[7])
    reg_dates = [c[7] for c in customers]
    cum_w, acc = [], 0.0
    for c in customers:
        acc += c[8]
        cum_w.append(acc)

    def pick_customer(d: dt.date):
        k = bisect.bisect_right(reg_dates, d)
        r = rng.random() * cum_w[k - 1]
        return customers[bisect.bisect_left(cum_w, r, 0, k)]

    # Mã giảm giá -----------------------------------------------------------
    vouchers = []
    vid = 0
    sale_days = [dt.date(y, m, m) for y in (2025, 2026) for m in (9, 10, 11, 12) if dt.date(y, m, m) <= END]
    sale_days += [dt.date(2027, 1, 1), dt.date(2027, 2, 2)]
    for d in sale_days:
        vid += 1
        vouchers.append((vid, f"SALE{d.month}{d.month}-{d.year % 100}", "Phần trăm", 15, 100_000, 199_000, d, d, None))
        vid += 1
        vouchers.append((vid, f"FREESHIP{d.month}{d.month}-{d.year % 100}", "Số tiền", 30_000, None, 0, d, d, None))
    m = dt.date(2025, 1, 1)
    while m <= VOUCHER_END:
        nxt = dt.date(m.year + (m.month == 12), m.month % 12 + 1, 1)
        vid += 1
        vouchers.append((vid, f"THANG{m.month:02d}-{m.year % 100}", "Số tiền", 20_000, None, 150_000, m,
                         nxt - dt.timedelta(days=1), None))
        for shop in rng.sample(range(1, len(shops) + 1), 3):
            vid += 1
            pct = rng.choice([5, 10, 12])
            vouchers.append((vid, f"CH{shop:03d}-{m.year % 100}{m.month:02d}", "Phần trăm", pct, 80_000, 250_000, m,
                             nxt - dt.timedelta(days=1), shop))
        m = nxt
    t["ma_giam_gia"] = vouchers

    def find_voucher(d: dt.date, shop: int, tien: int):
        ok = [v for v in vouchers if v[6] <= d <= v[7] and (v[8] is None or v[8] == shop) and tien >= v[5]]
        if not ok:
            return None, 0
        v = rng.choice(ok)
        giam = v[3] if v[2] == "Số tiền" else min(round_k(tien * v[3] / 100), v[4])
        return v[0], min(giam, tien)

    # Đơn hàng --------------------------------------------------------------
    shop_ids = list(shop_cats)
    don_id = ct_id = tt_id = dg_id = 0
    spend = Counter()
    d = START
    while d <= END:
        n = int(BASE_ORDERS_PER_DAY * day_multiplier(d) * rng.uniform(0.85, 1.15))
        active = [s for s in shop_ids if shop_joined[s] <= d]
        weights = [shop_weight[s] * max(category_trend(c, d) for c in shop_cats[s]) for s in active]
        sale_day = (d.month, d.day) in {(9, 9), (10, 10), (11, 11), (12, 12)}
        for _ in range(n):
            kh = pick_customer(d)
            shop = rng.choices(active, weights)[0]
            prods = [p for p in products_of_shop[shop] if product_info[p]["ngay_dang"] <= d]
            if not prods:
                continue
            k = min(len(prods), rng.choices([1, 2, 3, 4], [62, 25, 9, 4])[0])
            chosen = set()
            pw = [product_info[p]["w"] for p in prods]
            while len(chosen) < k:
                chosen.add(rng.choices(prods, pw)[0])

            don_id += 1
            ngay_dat = dt.datetime.combine(d, dt.time(rng.choices(range(24), [1, 1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 6, 7, 6,
                                                                              5, 5, 5, 6, 7, 9, 10, 10, 8, 4])[0],
                                                       rng.randint(0, 59), rng.randint(0, 59)))
            items = []
            for p in sorted(chosen):
                gia = product_info[p]["gia"]
                if sale_day:
                    gia = round_k(gia * rng.uniform(0.8, 0.95))
                sl = rng.choices([1, 2, 3], [80, 15, 5])[0] if gia < 2_000_000 else 1
                items.append((p, sl, gia))
            tien_hang = sum(sl * g for _, sl, g in items)
            voucher_id, giam = (None, 0)
            if rng.random() < (0.6 if sale_day else 0.22):
                voucher_id, giam = find_voucher(d, shop, tien_hang)
            phi_vc = 0 if tien_hang - giam >= 300_000 else rng.choice([15_000, 20_000, 25_000, 30_000, 35_000])
            tong = tien_hang - giam + phi_vc
            pttt = payment_method(rng, d)
            tinh_giao = kh[6] if rng.random() < 0.92 else rng.choices(tinh_names, tinh_w)[0]

            # Trạng thái
            days_left = (END - d).days
            ly_do = None
            p_huy = 0.06
            if shop == 3 and dt.date(2026, 4, 1) <= d <= dt.date(2026, 6, 30):
                p_huy = 0.35                              # câu chuyện 2
            p_tra = 0.025 + (0.22 if BAD_PRODUCT in chosen else 0)
            if days_left <= 1 and rng.random() < 0.6:
                trang_thai = "Chờ xác nhận"
            elif rng.random() < p_huy:
                trang_thai = "Đã hủy"
                ly_do = "Hết hàng" if p_huy > 0.3 and rng.random() < 0.8 else rng.choice(LY_DO_HUY)
            elif days_left <= 5:
                trang_thai = "Đang giao"
            elif rng.random() < p_tra:
                trang_thai = "Trả hàng"
            else:
                trang_thai = "Đã giao"

            t["don_hang"].append((don_id, f"DH{d:%y%m%d}{don_id:06d}", kh[0], shop, ngay_dat, trang_thai, ly_do, pttt,
                                  "App" if rng.random() < 0.72 else "Web", voucher_id, tien_hang, giam, phi_vc, tong,
                                  tinh_giao))
            for p, sl, g in items:
                ct_id += 1
                t["chi_tiet_don_hang"].append((ct_id, don_id, p, sl, g, sl * g))

            # Vận chuyển
            giao = None
            if trang_thai not in ("Chờ xác nhận", "Đã hủy"):
                dv = rng.choices(DON_VI_VAN_CHUYEN, [35, 30, 20, 15])[0]
                gui = d + dt.timedelta(days=rng.choice([0, 1, 1, 2]))
                xa = VUNG[shop_tinh[shop]] != VUNG.get(tinh_giao, "Nam")
                du_kien = gui + dt.timedelta(days=(4 if xa else 2) + rng.randint(0, 1))
                p_tre = 0.10
                if dv == "Tốc Hành 24h" and d.year == 2026 and d.month in (1, 2):
                    p_tre = 0.55                          # câu chuyện 4
                elif dv == "Phương Nam Express":
                    p_tre = 0.16
                if trang_thai == "Đang giao":
                    giao = None
                else:
                    giao = du_kien + dt.timedelta(days=rng.randint(1, 4) if rng.random() < p_tre else -rng.randint(0, 1))
                    giao = max(giao, gui)
                    if giao > END:
                        giao = END
                t["van_chuyen"].append((don_id, dv, gui, du_kien, giao))

            # Thanh toán
            if pttt != "COD" and trang_thai != "Chờ xác nhận":
                tt_id += 1
                t["thanh_toan"].append((tt_id, don_id, ngay_dat + dt.timedelta(minutes=rng.randint(1, 20)), tong, pttt,
                                        "Thanh toán"))
                if trang_thai == "Đã hủy":
                    tt_id += 1
                    t["thanh_toan"].append((tt_id, don_id, ngay_dat + dt.timedelta(days=rng.randint(1, 3)), -tong,
                                            pttt, "Hoàn tiền"))
            elif pttt == "COD" and giao is not None:
                tt_id += 1
                t["thanh_toan"].append((tt_id, don_id, dt.datetime.combine(giao, dt.time(rng.randint(8, 19), 0)), tong,
                                        "COD", "Thanh toán"))
            if trang_thai == "Trả hàng" and giao is not None:
                tt_id += 1
                hoan = min(END, giao + dt.timedelta(days=rng.randint(3, 10)))
                t["thanh_toan"].append((tt_id, don_id, dt.datetime.combine(hoan, dt.time(10, 0)), -tong, pttt,
                                        "Hoàn tiền"))

            # Đánh giá
            if trang_thai in ("Đã giao", "Trả hàng") and giao is not None:
                spend[kh[0]] += (tien_hang - giam) if trang_thai == "Đã giao" else 0
                for p, _, _ in items:
                    if rng.random() < (0.6 if trang_thai == "Trả hàng" else 0.33):
                        ngay = giao + dt.timedelta(days=rng.randint(1, 10))
                        if ngay > END:
                            continue
                        if p == BAD_PRODUCT:
                            sao = rng.choices([1, 2, 3, 4, 5], [35, 30, 15, 12, 8])[0]
                        elif trang_thai == "Trả hàng":
                            sao = rng.choices([1, 2, 3, 4, 5], [40, 30, 20, 7, 3])[0]
                        else:
                            sao = rng.choices([1, 2, 3, 4, 5], [2, 3, 8, 25, 62])[0]
                        dg_id += 1
                        t["danh_gia"].append((dg_id, don_id, p, kh[0], sao, rng.choice(NHAN_XET[sao]),
                                              rng.random() < 0.25, ngay))
        d += dt.timedelta(days=1)

    # Hạng thành viên theo tổng chi tiêu đơn đã giao
    def hang(total: int) -> str:
        if total >= 60_000_000:
            return "Kim cương"
        if total >= 25_000_000:
            return "Vàng"
        if total >= 6_000_000:
            return "Bạc"
        return "Đồng"

    customers.sort(key=lambda c: c[0])
    for c in customers:
        t["khach_hang"].append((c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], hang(spend[c[0]])))
    return data


COLUMNS = {
    "danh_muc": "id, ten_danh_muc, danh_muc_cha_id",
    "cua_hang": "id, ma_cua_hang, ten_cua_hang, tinh_thanh, loai, ngay_tham_gia",
    "san_pham": "id, ma_sp, ten_san_pham, danh_muc_id, cua_hang_id, gia_niem_yet, ton_kho, ngay_dang, trang_thai,"
                " thuong_hieu, gia_goc, mo_ta, hinh_anh",
    "khach_hang": "ma_kh, ho_ten, email, so_dien_thoai, gioi_tinh, ngay_sinh, tinh_thanh, ngay_dang_ky, hang_thanh_vien",
    "ma_giam_gia": "id, ma_code, loai, gia_tri, giam_toi_da, don_toi_thieu, ngay_bat_dau, ngay_ket_thuc, cua_hang_id",
    "don_hang": "id, ma_don, ma_kh, cua_hang_id, ngay_dat, trang_thai, ly_do_huy, phuong_thuc_thanh_toan, kenh,"
                " ma_giam_gia_id, tien_hang, giam_gia, phi_van_chuyen, tong_thanh_toan, tinh_thanh_giao",
    "chi_tiet_don_hang": "id, don_hang_id, san_pham_id, so_luong, don_gia, thanh_tien",
    "thanh_toan": "id, don_hang_id, ngay_thanh_toan, so_tien, phuong_thuc, loai",
    "van_chuyen": "don_hang_id, don_vi_van_chuyen, ngay_gui, ngay_giao_du_kien, ngay_giao_thuc_te",
    "danh_gia": "id, don_hang_id, san_pham_id, ma_kh, so_sao, noi_dung, co_hinh_anh, ngay_danh_gia",
}


def load(data: Data, url: str) -> None:
    import psycopg

    with psycopg.connect(url, prepare_threshold=None) as conn, conn.cursor() as cur:
        # app.giao_hang (địa chỉ của đơn) tham chiếu demo.don_hang nên phải xóa cùng lúc
        cur.execute("TRUNCATE app.giao_hang, app.yeu_cau_tra_hang, " + ", ".join(f"demo.{t}" for t in reversed(COLUMNS)))
        for table, cols in COLUMNS.items():  # thứ tự này thỏa mọi khóa ngoại
            with cur.copy(f"COPY demo.{table} ({cols}) FROM STDIN") as copy:
                for row in data.tables[table]:
                    copy.write_row(row)
        for table in ("cua_hang", "san_pham", "ma_giam_gia", "don_hang", "chi_tiet_don_hang", "thanh_toan", "danh_gia"):
            cur.execute(f"SELECT setval(pg_get_serial_sequence('demo.{table}', 'id'), (SELECT max(id) FROM demo.{table}))")
        cur.execute("SELECT setval('demo.ma_kh_seq', (SELECT max(substr(ma_kh, 3)::bigint) FROM demo.khach_hang))")
        # Tài khoản thật đang trỏ tới cửa hàng / mã khách vừa bị xóa: gỡ liên kết, nếu không người sau
        # được cấp lại đúng số đó sẽ bị lẫn dữ liệu. Mã khách mới được cấp lại ở lần đăng nhập kế tiếp.
        cur.execute("UPDATE app.don_mo_cua_hang d SET trang_thai = 'Chờ duyệt', xu_ly_luc = NULL, xu_ly_boi = NULL"
                    " FROM app.profiles p WHERE p.user_id = d.user_id AND d.trang_thai = 'Đã duyệt' AND p.role = 'nguoi_ban'"
                    " AND NOT EXISTS (SELECT 1 FROM demo.cua_hang c WHERE c.id = p.cua_hang_id)")
        cur.execute("UPDATE app.profiles p SET role = 'khach_hang', cua_hang_id = NULL WHERE role = 'nguoi_ban'"
                    " AND NOT EXISTS (SELECT 1 FROM demo.cua_hang c WHERE c.id = p.cua_hang_id)")
        cur.execute("UPDATE app.profiles p SET ma_kh = NULL WHERE ma_kh IS NOT NULL"
                    " AND NOT EXISTS (SELECT 1 FROM demo.khach_hang k WHERE k.ma_kh = p.ma_kh)")
        cur.execute("ANALYZE " + ", ".join(f"demo.{t}" for t in COLUMNS))
    # thoát khối with = COMMIT; lỗi ở bất kỳ bảng nào thì toàn bộ được hoàn tác


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="chỉ sinh dữ liệu và in thống kê")
    parser.add_argument("--database-url", help="mặc định lấy APP_DATABASE_URL trong .env (user postgres)")
    args = parser.parse_args()

    data = generate()
    for table in COLUMNS:
        print(f"{table:18} {len(data.tables[table]):>8,} dòng")
    print("trạng thái đơn:", dict(Counter(r[5] for r in data.tables["don_hang"])))
    print("hạng thành viên:", dict(Counter(r[8] for r in data.tables["khach_hang"])))
    if args.dry_run:
        return

    if not args.database_url:
        from dotenv import load_dotenv

        load_dotenv()
    url = args.database_url or os.environ.get("APP_DATABASE_URL")
    if not url:
        raise SystemExit("Thiếu APP_DATABASE_URL (user postgres) trong .env hoặc --database-url")
    load(data, url)
    print("Đã nạp xong vào schema demo.")


if __name__ == "__main__":
    main()
