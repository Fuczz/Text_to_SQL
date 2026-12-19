"""Làm sạch danh mục sản phẩm thật (xuất từ web HaiHand và CSDL tmdt) thành data/seed/san_pham_that.json.

Chỉ cần chạy lại khi muốn đổi bộ sản phẩm; cả nhóm dùng chung file JSON đã commit:

    python data/seed/lam_sach_san_pham.py            # cần backups/haihand và backups/tmdt
    python data/seed/lam_sach_san_pham.py --bo-qua-kiem-tra-anh

Giữ: tên, giá, mô tả, thương hiệu, link ảnh. Không có dữ liệu người bán/người mua nào trong file này.
Bỏ: ảnh do AI tạo, tin đăng thử, tin rao vặt cá nhân, món không có ảnh hoặc link ảnh hỏng.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

GOC = Path(__file__).resolve().parents[2]
RA = Path(__file__).with_name("san_pham_that.json")
TMDT = {"Smartphone": 101, "Laptops": 1001, "Desktop Computer": 1002, "Headphones": 102, "Cameras": 1005,
        "Television": 1006, "Smartwatches": 1007, "Chargers": 103, "Power Banks": 105,
        "Printers and Scanners": 1008, "Audio Devices": 1004}
# Ảnh lấy từ website hãng: web gốc ghi rõ giá là "dữ liệu demo" và lệch xa thực tế (cáp sạc 12 triệu),
# nên đặt lại giá trong khoảng hợp lý của từng nhóm. Tỉ lệ giảm giá giữ như web gốc.
HANG = [("Cáp sạc", 103, 159_000, 690_000), ("Củ sạc", 103, 390_000, 2_490_000),
        ("Sạc dự phòng", 105, 690_000, 3_490_000), ("Chuột", 1003, 890_000, 2_790_000),
        ("Micro", 1004, 690_000, 2_690_000), ("Gimbal", 1005, 1_990_000, 2_490_000)]
TU_KHOA = [  # tin có ảnh Unsplash: chỉ giữ món mà ảnh đúng là sản phẩm đó (đã xem tay từng ảnh)
    (r"royal canin", 1201), (r"galaxy s23", 101), (r"tai nghe", 102), (r"củ sạc", 103), (r"apple watch", 1007),
    (r"macbook", 1001), (r"logitech mx", 1003), (r"giày chạy", 902), (r"lều", 903), (r"bình nước", 903),
    (r"tạ tay|yoga", 901), (r"cầu lông|bóng bàn", 904), (r"lego", 602), (r"robot", 704), (r"bàn làm việc", 404),
    (r"áo khoác", 301), (r"sneaker", 303), (r"đồng hồ nam", 304), (r"balo", 204),
]


def doc(duong_dan: str):
    return json.loads((GOC / "backups" / duong_dan).read_text(encoding="utf-8"))


def anh_lon(url: str) -> str:
    if "amazon.com/images/" in url:   # bỏ hậu tố cỡ ảnh, xin bản 600 px
        return re.sub(r"\._[^/]*_\.(\w+)$", r"._AC_SL600_.\1", url)
    if "images.unsplash.com" in url:
        return url.split("?")[0] + "?w=700&q=80"
    return url.replace("http://", "https://")


def gon(s: str | None, n: int) -> str:
    s = re.sub(r"[ \t]+", " ", s or "").strip()
    if len(s) <= n:
        return s
    return s[:n].rsplit(" ", 1)[0].rstrip(" ,.;:-") + "…"


def gom() -> list[dict]:
    chon = {}
    for dong in Path(__file__).with_name("chon_loc.txt").read_text(encoding="utf-8").splitlines():
        if dong and not dong.startswith("#"):
            sku, dm, ten = dong.split("|")
            chon[sku] = (int(dm), ten)
    ra, da_co = [], set()

    def them(nguon, ten, dm, gia, goc, anh, mo_ta, hang):
        khoa = ten.lower()
        if khoa in da_co or not anh:
            return
        da_co.add(khoa)
        gia = max(int(round(gia / 1000)) * 1000, 1000)
        goc = int(round(goc / 1000)) * 1000 if goc and goc > gia else None
        ra.append({"ten": ten, "danh_muc_id": dm, "gia": gia, "gia_goc": goc, "thuong_hieu": hang or None,
                   "mo_ta": mo_ta, "hinh_anh": list(dict.fromkeys(anh_lon(u) for u in anh))[:5], "nguon": nguon})

    ten_dm = {c["_id"]: c["name"] for c in doc("tmdt/category.json")}
    for p in doc("tmdt/products.json"):
        hang = (p.get("brand") or "").strip()
        them("tmdt", gon(p["name"], 110), TMDT[ten_dm[p["category"]]], p["price"], None, p["images"],
             gon(p.get("description"), 1500), hang.title() if hang.isupper() and len(hang) > 3 else hang)

    for p in doc("haihand/products.json"):
        mo_ta, ten, anh = p.get("description") or "", (p.get("title") or "").strip(), p.get("images") or []
        sku = str(p.get("sku") or "")
        if "tạo bằng AI" in mo_ta or "minh họa AI" in mo_ta:
            continue
        if sku.startswith("AMAZON-"):
            if sku[-5:] in chon:
                dm, ten_vi = chon[sku[-5:]]
                mo_ta = mo_ta.split("Dữ liệu demo từ Amazon")[0]
                hang = str((p.get("details") or {}).get("brand") or "").replace("Visit the ", "").replace(" Store", "")
                them("amazon", ten_vi, dm, p["price"], None, anh, gon(mo_ta, 1200), gon(hang.replace("Brand: ", ""), 40))
        elif "website hãng" in mo_ta:
            for dau, dm, lo, hi in HANG:
                if ten.startswith(dau):
                    x = (zlib.crc32(ten.encode()) % 1000) / 1000
                    gia = round((lo * (hi / lo) ** x) / 10_000) * 10_000
                    goc = gia * p["originalPrice"] / p["price"] if p.get("originalPrice") else None
                    hang = next((h for h in ("Anker", "Baseus", "Keychron", "FIFINE", "DJI") if h in ten), "Anker")
                    them("website hãng", gon(ten, 100), dm, gia, goc, anh,
                         f"{ten}. Ảnh sản phẩm từ website hãng {hang}.", hang)
        elif anh and "images.unsplash.com" in anh[0]:
            dm = next((d for mau, d in TU_KHOA if re.search(mau, ten.lower())), None)
            if dm is not None:
                them("haihand", gon(ten, 110), dm, p["price"], p.get("originalPrice"), anh, gon(mo_ta, 1200), None)
    return ra


def con_song(url: str) -> bool:
    for _ in range(2):
        try:
            yc = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(yc, timeout=25) as r:
                return r.headers.get_content_type().startswith("image/") and len(r.read(4000)) > 1500
        except Exception:  # noqa: BLE001 - link hỏng kiểu gì cũng coi như hỏng
            continue
    return False


def main() -> None:
    sp = gom()
    if "--bo-qua-kiem-tra-anh" not in sys.argv:
        urls = sorted({u for p in sp for u in p["hinh_anh"]})
        with ThreadPoolExecutor(16) as ex:
            tot = {u for u, ok in zip(urls, ex.map(con_song, urls)) if ok}
        print(f"ảnh tải được: {len(tot)}/{len(urls)}")
        for p in sp:
            p["hinh_anh"] = [u for u in p["hinh_anh"] if u in tot]
        sp = [p for p in sp if p["hinh_anh"]]
    RA.write_text("[\n" + ",\n".join(json.dumps(p, ensure_ascii=False) for p in sp) + "\n]\n", encoding="utf-8")
    print(f"{len(sp)} sản phẩm → {RA.name} ({RA.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
