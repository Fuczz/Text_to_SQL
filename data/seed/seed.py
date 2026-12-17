"""Sinh dữ liệu mẫu nhất quán cho 12 bảng của schema demo (NV3.01).

Chạy sau supabase/migrations/003_mo_rong_csdl.sql, bằng user postgres (APP_DATABASE_URL):

    python data/seed/seed.py               # xóa dữ liệu cũ trong demo rồi nạp lại
    python data/seed/seed.py --dry-run     # chỉ sinh và in thống kê, không ghi gì

Toàn bộ là dữ liệu giả (tên ghép ngẫu nhiên, email miền .example). random.seed cố định nên
cả nhóm luôn có cùng dữ liệu; sửa file này thì nhớ chạy lại bộ đánh giá.

Câu chuyện cài sẵn để AI có điều để "phát hiện":
  1. Giải tích của khoa CNTT rớt bất thường ở học kỳ 2025-2 (giữ từ dữ liệu cũ).
  2. Học phí: phần lớn nộp dồn sát hạn; học kỳ mới nhất (2025-2) nợ nhiều hơn hẳn.
  3. Giá trị bất thường: lớp học phần KT101-2025-1-03 (Kinh tế vi mô) điểm cao vọt, vài điểm 0 do bỏ thi.
"""

from __future__ import annotations

import argparse
import datetime as dt
import math
import os
import random
from collections import Counter, defaultdict
from dataclasses import dataclass, field

SEED = 2026
DON_VI_TIEN = 1000  # làm tròn số tiền nộp một phần tới nghìn đồng

KHOA = [
    (1, "Công nghệ thông tin", "CNTT"),
    (2, "Kinh tế", "KT"),
    (3, "Ngoại ngữ", "NN"),
    (4, "Điện - Điện tử", "DDT"),
    (5, "Quản trị kinh doanh", "QTKD"),
    (6, "Luật", "LUAT"),
]

# id, mã, tên, khoa, tín chỉ tốt nghiệp, đơn giá / tín chỉ
NGANH = [
    (1, "KTPM", "Kỹ thuật phần mềm", 1, 140, 520_000),
    (2, "KHMT", "Khoa học máy tính", 1, 140, 520_000),
    (3, "KTQT", "Kinh tế quốc tế", 2, 125, 420_000),
    (4, "TCNH", "Tài chính - Ngân hàng", 2, 125, 420_000),
    (5, "NNA", "Ngôn ngữ Anh", 3, 130, 400_000),
    (6, "NNTQ", "Ngôn ngữ Trung Quốc", 3, 130, 400_000),
    (7, "KTD", "Kỹ thuật điện", 4, 150, 480_000),
    (8, "DTVT", "Điện tử - Viễn thông", 4, 150, 480_000),
    (9, "QTKD", "Quản trị kinh doanh", 5, 125, 430_000),
    (10, "MKT", "Marketing", 5, 125, 430_000),
    (11, "LKT", "Luật kinh tế", 6, 120, 410_000),
    (12, "LDS", "Luật dân sự", 6, 120, 410_000),
]

# Môn đại cương: mã, tên, tín chỉ, khoa phụ trách, học kỳ thứ mấy trong chương trình.
# Bốn môn đầu giữ đúng tên và số tín chỉ của dữ liệu cũ.
DAI_CUONG = [
    ("GT101", "Giải tích", 3, 1, 1),
    ("LT101", "Lập trình cơ bản", 3, 1, 2),
    ("TA101", "Tiếng Anh 1", 2, 3, 1),
    ("KT101", "Kinh tế vi mô", 3, 2, 2),
    ("TA102", "Tiếng Anh 2", 2, 3, 2),
    ("TH101", "Triết học Mác - Lênin", 3, 6, 1),
    ("PL101", "Pháp luật đại cương", 2, 6, 1),
    ("XS201", "Xác suất thống kê", 3, 1, 2),
    ("TT201", "Tư tưởng Hồ Chí Minh", 2, 6, 3),
    ("KN201", "Kỹ năng mềm", 2, 5, 4),
]

# Môn chuyên ngành mỗi khoa (3 tín chỉ), học theo cặp ở học kỳ thứ 3, 4, 5, 6.
CHUYEN_NGANH = {
    1: ("IT", ["Cấu trúc dữ liệu và giải thuật", "Cơ sở dữ liệu", "Mạng máy tính", "Hệ điều hành",
               "Công nghệ phần mềm", "Trí tuệ nhân tạo", "Lập trình web", "Bảo mật thông tin"]),
    2: ("EC", ["Kinh tế vĩ mô", "Kinh tế lượng", "Tài chính doanh nghiệp", "Thương mại quốc tế",
               "Nguyên lý kế toán", "Thị trường chứng khoán", "Kinh tế phát triển", "Phân tích dữ liệu kinh tế"]),
    3: ("NN", ["Ngữ âm học", "Ngữ pháp nâng cao", "Biên dịch", "Phiên dịch",
               "Ngôn ngữ học đối chiếu", "Viết học thuật", "Đọc hiểu nâng cao", "Kỹ năng thuyết trình"]),
    4: ("EE", ["Mạch điện", "Điện tử tương tự", "Kỹ thuật số", "Vi điều khiển",
               "Hệ thống điện", "Xử lý tín hiệu số", "Điều khiển tự động", "Thiết kế vi mạch"]),
    5: ("BA", ["Quản trị học", "Marketing căn bản", "Hành vi người tiêu dùng", "Quản trị nhân lực",
               "Quản trị chiến lược", "Thương mại điện tử", "Quản trị tài chính", "Khởi nghiệp"]),
    6: ("LA", ["Luật hiến pháp", "Luật dân sự 1", "Luật hình sự", "Luật thương mại",
               "Luật lao động", "Tư pháp quốc tế", "Luật đất đai", "Luật sở hữu trí tuệ"]),
}

# Độ khó: cộng vào điểm kỳ vọng
DO_KHO = {"GT101": -0.6, "XS201": -0.4, "LT101": -0.2, "TH101": 0.2, "KN201": 0.5}

# Học kỳ trong dữ liệu: mã, năm, kỳ, bắt đầu, kết thúc, hạn nộp học phí
HOC_KY = [
    ("2024-1", 2024, 1, dt.date(2024, 1, 8), dt.date(2024, 5, 31), dt.date(2024, 3, 1)),
    ("2024-2", 2024, 2, dt.date(2024, 8, 19), dt.date(2024, 12, 31), dt.date(2024, 10, 15)),
    ("2025-1", 2025, 1, dt.date(2025, 1, 6), dt.date(2025, 5, 30), dt.date(2025, 2, 28)),
    ("2025-2", 2025, 2, dt.date(2025, 8, 18), dt.date(2025, 12, 31), dt.date(2025, 10, 15)),
]
KHOA_TUYEN = [2021, 2022, 2023, 2024, 2025]
SI_SO_LHP = 60

HO = ["Nguyễn"] * 6 + ["Trần"] * 3 + ["Lê"] * 3 + ["Phạm"] * 2 + [
    "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý"]
DEM = {
    "Nam": ["Văn", "Hữu", "Đức", "Minh", "Quốc", "Thành", "Gia", "Anh", "Hoàng", "Công"],
    "Nữ": ["Thị", "Ngọc", "Thu", "Thanh", "Minh", "Phương", "Bảo", "Hồng", "Khánh", "Mỹ"],
}
TEN = {
    "Nam": ["An", "Bình", "Cường", "Dũng", "Duy", "Hải", "Hiếu", "Hoàng", "Huy", "Khang", "Khoa", "Long",
            "Minh", "Nam", "Nghĩa", "Phát", "Phúc", "Quân", "Sơn", "Tài", "Thắng", "Thịnh", "Trung",
            "Tuấn", "Việt", "Vinh"],
    "Nữ": ["Anh", "Chi", "Diệp", "Giang", "Hà", "Hân", "Hằng", "Hoa", "Hương", "Lan", "Linh", "Mai", "My",
           "Ngân", "Nhi", "Nhung", "Oanh", "Phương", "Quỳnh", "Thảo", "Trang", "Trinh", "Uyên", "Vy", "Yến"],
}


def ho_ten(rng: random.Random, gioi_tinh: str) -> str:
    return f"{rng.choice(HO)} {rng.choice(DEM[gioi_tinh])} {rng.choice(TEN[gioi_tinh])}"


def hoc_ky_thu(nam_nhap_hoc: int, nam: int, ky: int) -> int:
    """Nhập học tháng 9 năm N nên học kỳ 2 năm N là học kỳ thứ 1 của khóa."""
    return 2 * (nam - nam_nhap_hoc) + (1 if ky == 2 else 0)


@dataclass
class Data:
    tables: dict[str, list[tuple]] = field(default_factory=lambda: defaultdict(list))


def generate() -> Data:
    rng = random.Random(SEED)
    d = Data()
    t = d.tables

    t["khoa"] = list(KHOA)
    t["nganh"] = list(NGANH)
    t["hoc_ky"] = list(HOC_KY)

    # Môn học và chương trình đào tạo (học kỳ thứ → danh sách mã môn)
    mon: dict[str, tuple] = {}
    chuong_trinh: dict[int, dict[int, list[str]]] = {k: defaultdict(list) for k, *_ in KHOA}
    for ma, ten, tc, khoa_id, thu in DAI_CUONG:
        mon[ma] = (ma, ten, tc, khoa_id, "Đại cương")
        for k, *_ in KHOA:
            chuong_trinh[k][thu].append(ma)
    for khoa_id, (tien_to, ten_mons) in CHUYEN_NGANH.items():
        for i, ten in enumerate(ten_mons):
            ma = f"{tien_to}{200 + (i // 2) * 100 + i % 2 + 1}"
            mon[ma] = (ma, ten, 3, khoa_id, "Chuyên ngành")
            chuong_trinh[khoa_id][3 + i // 2].append(ma)
    t["mon_hoc"] = list(mon.values())
    for ma in mon:
        DO_KHO.setdefault(ma, rng.uniform(-0.3, 0.3))

    # Giảng viên: 10 người mỗi khoa
    gv_theo_khoa: dict[int, list[int]] = defaultdict(list)
    gv_id = 0
    for khoa_id, *_ in KHOA:
        for _ in range(10):
            gv_id += 1
            gioi = rng.choice(["Nam", "Nữ"])
            hoc_vi = rng.choices(["Thạc sĩ", "Tiến sĩ", "Phó giáo sư", "Giáo sư"], [50, 35, 12, 3])[0]
            ma_gv = f"GV{gv_id:03d}"
            t["giang_vien"].append((gv_id, ma_gv, ho_ten(rng, gioi), khoa_id, hoc_vi, f"{ma_gv.lower()}@truong.example"))
            gv_theo_khoa[khoa_id].append(gv_id)

    # Lớp sinh hoạt: mỗi ngành mỗi khóa một lớp. Lớp KTPM23A đứng đầu để SV00001 (tài khoản
    # demo vai trò sinh_viên) là sinh viên CNTT có đủ dữ liệu ở cả 4 học kỳ.
    nhom = sorted(((nam, n) for nam in KHOA_TUYEN for n in NGANH), key=lambda x: (x[0] != 2023, x[0], x[1][0]))
    sinh_vien: list[dict] = []
    for lop_id, (nam, (nganh_id, ma_nganh, _, khoa_id, _, don_gia)) in enumerate(nhom, start=1):
        co_van = rng.choice(gv_theo_khoa[khoa_id])
        t["lop"].append((lop_id, f"{ma_nganh}{nam % 100:02d}A", nganh_id, khoa_id, nam, co_van))
        for _ in range(rng.randint(27, 41)):
            ma_sv = f"SV{len(sinh_vien) + 1:05d}"
            gioi = rng.choice(["Nam", "Nữ"])
            tuoi_vao = 18 if rng.random() > 0.05 else rng.randint(19, 22)
            ngay_sinh = dt.date(nam - tuoi_vao, 1, 1) + dt.timedelta(days=rng.randint(0, 364))
            trang_thai, dung_tu = "Đang học", None
            if nam in (2022, 2023, 2024):
                r = rng.random()
                if r < 0.025:
                    trang_thai, dung_tu = "Bảo lưu", rng.choice(HOC_KY[1:])[0]
                elif r < 0.04:
                    trang_thai, dung_tu = "Thôi học", rng.choice(HOC_KY[1:])[0]
            sinh_vien.append(dict(
                ma_sv=ma_sv, ho_ten=ho_ten(rng, gioi), khoa_id=khoa_id, nam=nam, gioi=gioi, lop_id=lop_id,
                ngay_sinh=ngay_sinh, email=f"{ma_sv.lower()}@sv.truong.example", trang_thai=trang_thai,
                dung_tu=dung_tu, nang_luc=rng.gauss(6.6, 1.0), don_gia=don_gia,
            ))

    # Đăng ký: theo chương trình đào tạo + học lại môn rớt ở học kỳ kế tiếp
    dang_ky: list[dict] = []
    hoc_lai: dict[str, set[str]] = defaultdict(set)  # học kỳ → {(ma_sv, ma_mon)}
    ky_index = {hk[0]: i for i, hk in enumerate(HOC_KY)}
    diem_tam: dict[tuple, float] = {}
    for ma_hk, nam, ky, bat_dau, _, _ in HOC_KY:
        for sv in sinh_vien:
            if sv["dung_tu"] and ky_index[ma_hk] >= ky_index[sv["dung_tu"]]:
                continue
            thu = hoc_ky_thu(sv["nam"], nam, ky)
            mons = list(chuong_trinh[sv["khoa_id"]].get(thu, [])) if thu >= 1 else []
            mons += sorted(m for (s, m) in hoc_lai[ma_hk] if s == sv["ma_sv"] and m not in mons)
            for ma_mon in mons:
                huy = rng.random() < 0.015
                dk = dict(ma_sv=sv["ma_sv"], ma_mon=ma_mon, hoc_ky=ma_hk, huy=huy,
                          ngay=bat_dau - dt.timedelta(days=rng.randint(3, 20)), sv=sv,
                          lan_hoc_lai=(sv["ma_sv"], ma_mon) in hoc_lai[ma_hk])
                dang_ky.append(dk)
                if huy:
                    continue
                diem = sv["nang_luc"] + DO_KHO[ma_mon] + rng.gauss(0, 1.1) + (0.6 if dk["lan_hoc_lai"] else 0)
                if ma_mon == "GT101" and ma_hk == "2025-2" and sv["khoa_id"] == 1:
                    diem -= 2.4  # câu chuyện 1
                if rng.random() < 0.004:
                    diem = 0.0  # bỏ thi
                diem_tam[(sv["ma_sv"], ma_mon, ma_hk)] = diem
                nxt = ky_index[ma_hk] + 1
                if diem < 3.95 and nxt < len(HOC_KY):
                    hoc_lai[HOC_KY[nxt][0]].add((sv["ma_sv"], ma_mon))

    # Lớp học phần: chia đều sinh viên, tối đa 60 chỗ, giảng viên thuộc khoa phụ trách môn
    theo_mon_ky: dict[tuple, list[dict]] = defaultdict(list)
    for dk in dang_ky:
        theo_mon_ky[(dk["ma_mon"], dk["hoc_ky"])].append(dk)
    lhp_id = 0
    lhp_la: dict[int, str] = {}
    for (ma_mon, ma_hk), dks in sorted(theo_mon_ky.items(), key=lambda x: (x[0][1], x[0][0])):
        rng.shuffle(dks)
        so_lop = math.ceil(len(dks) / SI_SO_LHP)
        for i in range(so_lop):
            lhp_id += 1
            ma_lhp = f"{ma_mon}-{ma_hk}-{i + 1:02d}"
            gv = rng.choice(gv_theo_khoa[mon[ma_mon][3]])
            t["lop_hoc_phan"].append((lhp_id, ma_lhp, ma_mon, ma_hk, gv, SI_SO_LHP))
            lhp_la[lhp_id] = ma_lhp
            for dk in dks[i::so_lop]:
                dk["lhp"] = lhp_id

    # Câu chuyện 3: một lớp Kinh tế vi mô điểm cao bất thường (môn mọi khoa đều học nên có nhiều lớp để so)
    lop_bat_thuong = next(i for i, m in lhp_la.items() if m == "KT101-2025-1-03")

    tc_ky: dict[tuple, int] = defaultdict(int)
    for dk_id, dk in enumerate(sorted(dang_ky, key=lambda x: (x["hoc_ky"], x["ma_sv"], x["ma_mon"])), start=1):
        _, ten_mon, tc, _, _ = mon[dk["ma_mon"]]
        t["dang_ky_hoc_phan"].append((dk_id, dk["ma_sv"], dk["lhp"], dk["ma_mon"], dk["hoc_ky"], dk["ngay"],
                                      "Đã hủy" if dk["huy"] else "Đã đăng ký"))
        if dk["huy"]:
            continue
        diem = diem_tam[(dk["ma_sv"], dk["ma_mon"], dk["hoc_ky"])]
        if dk["lhp"] == lop_bat_thuong and diem >= 3.95:  # người rớt vẫn rớt: việc học lại đã quyết định ở trên
            diem += 2.3
        diem = round(min(10.0, max(0.0, diem)), 1)
        t["ket_qua"].append((dk["ma_sv"], ten_mon, dk["hoc_ky"], tc, diem, dk["ma_mon"], dk_id))
        tc_ky[(dk["ma_sv"], dk["hoc_ky"])] += tc

    # Học phí: số tín chỉ đăng ký × đơn giá của ngành
    sv_theo_ma = {sv["ma_sv"]: sv for sv in sinh_vien}
    hk_theo_ma = {hk[0]: hk for hk in HOC_KY}
    for hp_id, ((ma_sv, ma_hk), tc) in enumerate(sorted(tc_ky.items()), start=1):
        _, _, _, bat_dau, ket_thuc, han = hk_theo_ma[ma_hk]
        phai = tc * sv_theo_ma[ma_sv]["don_gia"]
        moi_nhat = ma_hk == HOC_KY[-1][0]
        r = rng.random()
        dung_han, tre, mot_phan = (0.68, 0.10, 0.12) if moi_nhat else (0.82, 0.11, 0.04)
        if r < dung_han:  # câu chuyện 2: phần lớn nộp dồn trong tuần cuối trước hạn
            ngay = max(bat_dau, han - dt.timedelta(days=min(int(rng.expovariate(1 / 5)), 40)))
            da, ngay_du = phai, ngay
        elif r < dung_han + tre:
            da, ngay_du = phai, min(ket_thuc, han + dt.timedelta(days=rng.randint(1, 45)))
        elif r < dung_han + tre + mot_phan:
            da, ngay_du = int(phai * rng.uniform(0.3, 0.7)) // DON_VI_TIEN * DON_VI_TIEN, None
        else:
            da, ngay_du = 0, None
        t["hoc_phi"].append((hp_id, ma_sv, ma_hk, tc, phai, da, ngay_du))

    # Học bổng khuyến khích: ≥ 6 tín chỉ, không rớt môn nào, điểm TB có trọng số ≥ 8.0 (≥ 9.0 xuất sắc).
    # Hỗ trợ khó khăn: ngẫu nhiên khoảng 1,5% sinh viên có học trong kỳ.
    ket_qua_sv: dict[tuple, list[tuple]] = defaultdict(list)
    for ma_sv, _, ma_hk, tc, diem, _, _ in t["ket_qua"]:
        ket_qua_sv[(ma_sv, ma_hk)].append((tc, diem))
    hb_id = 0
    for (ma_sv, ma_hk), kq in sorted(ket_qua_sv.items()):
        tong_tc = sum(tc for tc, _ in kq)
        dtb = sum(tc * d for tc, d in kq) / tong_tc
        if tong_tc >= 6 and min(d for _, d in kq) >= 4 and dtb >= 8.0:
            hb_id += 1
            xs = dtb >= 9.0
            t["hoc_bong"].append((hb_id, ma_sv, ma_hk, "Khuyến khích học tập",
                                  "Xuất sắc" if xs else "Giỏi", 4_500_000 if xs else 3_000_000))
        if rng.random() < 0.015:
            hb_id += 1
            t["hoc_bong"].append((hb_id, ma_sv, ma_hk, "Hỗ trợ khó khăn", None, 2_000_000))

    # Trạng thái cuối: khóa 2021 đã học hết chương trình → tốt nghiệp nếu không còn nợ môn
    # và không còn học ở học kỳ mới nhất (người đang học lại thì vẫn là "Đang học")
    da_qua: set[tuple] = {(r[0], r[5]) for r in t["ket_qua"] if r[4] >= 4}
    no_mon = {(r[0], r[5]) for r in t["ket_qua"] if r[4] < 4} - da_qua
    con_no = {ma_sv for ma_sv, _ in no_mon} | {r[0] for r in t["ket_qua"] if r[2] == HOC_KY[-1][0]}
    for sv in sinh_vien:
        if sv["nam"] == 2021 and sv["ma_sv"] not in con_no:
            sv["trang_thai"] = "Tốt nghiệp"
        t["sinh_vien"].append((sv["ma_sv"], sv["ho_ten"], sv["khoa_id"], sv["nam"], sv["gioi"], sv["lop_id"],
                               sv["ngay_sinh"], sv["email"], sv["trang_thai"]))
    return d


COLUMNS = {
    "khoa": "id, ten_khoa, ma_khoa",
    "nganh": "id, ma_nganh, ten_nganh, khoa_id, so_tin_chi_tot_nghiep, don_gia_tin_chi",
    "giang_vien": "id, ma_gv, ho_ten, khoa_id, hoc_vi, email",
    "lop": "id, ma_lop, nganh_id, khoa_id, nam_nhap_hoc, co_van_id",
    "sinh_vien": "ma_sv, ho_ten, khoa_id, nam_nhap_hoc, gioi_tinh, lop_id, ngay_sinh, email, trang_thai",
    "mon_hoc": "ma_mon, ten_mon, so_tin_chi, khoa_id, loai",
    "hoc_ky": "ma_hoc_ky, nam, ky, ngay_bat_dau, ngay_ket_thuc, han_nop_hoc_phi",
    "lop_hoc_phan": "id, ma_lhp, ma_mon, hoc_ky, giang_vien_id, si_so_toi_da",
    "dang_ky_hoc_phan": "id, ma_sv, lop_hoc_phan_id, ma_mon, hoc_ky, ngay_dang_ky, trang_thai",
    "ket_qua": "ma_sv, ten_mon, hoc_ky, so_tin_chi, diem_tong_ket, ma_mon, dang_ky_id",
    "hoc_phi": "id, ma_sv, hoc_ky, so_tin_chi, so_tien_phai_nop, so_tien_da_nop, ngay_nop_du",
    "hoc_bong": "id, ma_sv, hoc_ky, loai, xep_loai, so_tien",
}


def load(data: Data, url: str) -> None:
    import psycopg

    with psycopg.connect(url, prepare_threshold=None) as conn, conn.cursor() as cur:
        cur.execute("TRUNCATE " + ", ".join(f"demo.{t}" for t in reversed(COLUMNS)) + " RESTART IDENTITY")
        for table, cols in COLUMNS.items():  # thứ tự này thỏa mọi khóa ngoại
            with cur.copy(f"COPY demo.{table} ({cols}) FROM STDIN") as copy:
                for row in data.tables[table]:
                    copy.write_row(row)
        cur.execute("ANALYZE demo.ket_qua, demo.dang_ky_hoc_phan, demo.hoc_phi, demo.sinh_vien")
    # thoát khối with = COMMIT; lỗi ở bất kỳ bảng nào thì toàn bộ được hoàn tác


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="chỉ sinh dữ liệu và in thống kê")
    parser.add_argument("--database-url", help="mặc định lấy APP_DATABASE_URL trong .env (user postgres)")
    args = parser.parse_args()

    data = generate()
    for table in COLUMNS:
        print(f"{table:18} {len(data.tables[table]):>7,} dòng")
    print("trạng thái sinh viên:", dict(Counter(r[8] for r in data.tables["sinh_vien"])))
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
