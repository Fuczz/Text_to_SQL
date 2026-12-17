"""Nguồn của bộ câu hỏi đánh giá (NV3.10): 150 câu = 45 dễ + 60 trung bình + 45 khó.

Sửa câu hỏi ở ĐÂY rồi chạy lại để sinh eval/questions_dev.jsonl và eval/questions_test.jsonl:

    python eval/build_questions.py            # sinh 2 file
    python eval/verify_questions.py           # chạy mọi gold_sql trên CSDL, ghi eval/BAO_CAO_XAC_MINH.md

Mỗi câu có:
- role (+ khoa_id / ma_sv): chạy dưới vai trò nào; RLS giới hạn dữ liệu tương ứng.
- tags: kỹ thuật SQL / nghiệp vụ; "rls" = kết quả phụ thuộc phạm vi quyền (Người 2 xác nhận).
- variant_of: câu gốc mà câu này là biến thể (không dấu, viết tắt, cách nói khác). Biến thể luôn
  nằm cùng tập (dev/test) với câu gốc để không rò rỉ đáp án sang tập test.
Các trường tables, scope, split do script tự điền.

Mọi câu viết cho CSDL sau migration 003 và semantic layer v2 (data/semantic_layer_v2.yaml).
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import sqlglot
from sqlglot import exp

ROOT = Path(__file__).resolve().parent.parent

SV1 = {"role": "sinh_vien", "ma_sv": "SV00001"}   # KTPM23A, khoa CNTT: từng rớt rồi học lại, còn nợ học phí 2025-2
SV2 = {"role": "sinh_vien", "ma_sv": "SV00080"}   # KTQT23A, khoa Kinh tế: có 3 học bổng
CBK1 = {"role": "can_bo_khoa", "khoa_id": 1}      # cán bộ khoa CNTT
CBK3 = {"role": "can_bo_khoa", "khoa_id": 3}      # cán bộ khoa Ngoại ngữ
LD = {"role": "lanh_dao"}

# Câu SQL dùng lại nhiều lần
_LHP = ("demo.ket_qua kq JOIN demo.dang_ky_hoc_phan d ON d.id = kq.dang_ky_id"
        " JOIN demo.lop_hoc_phan l ON l.id = d.lop_hoc_phan_id")
_TRE_HAN = "(hp.ngay_nop_du IS NULL OR hp.ngay_nop_du > hk.han_nop_hoc_phi)"

Q: list[dict] = []


def q(qid: str, difficulty: str, question: str, gold_sql: str, tags: list[str],
      who: dict | None = None, variant_of: str | None = None) -> None:
    item = {"id": qid, "question": question, "gold_sql": " ".join(gold_sql.split()),
            "difficulty": difficulty, "role": "admin", "tags": tags}
    item.update(who or {})
    if variant_of:
        item["variant_of"] = variant_of
    Q.append(item)


E, M, H = "easy", "medium", "hard"

# =====================================================================
# DỄ (45): một bảng hoặc một phép nối, đếm / lọc / gom nhóm đơn giản
# =====================================================================
q("q001", E, "Trường có bao nhiêu khoa?", "SELECT COUNT(*) FROM demo.khoa", ["count"])
q("q002", E, "Mỗi khoa có bao nhiêu sinh viên?",
  "SELECT k.ten_khoa, COUNT(*) AS so_sinh_vien FROM demo.sinh_vien s JOIN demo.khoa k ON k.id = s.khoa_id GROUP BY k.ten_khoa",
  ["join", "group_by"])
q("q006", E, "Hiện có bao nhiêu sinh viên đang học?",
  "SELECT COUNT(*) FROM demo.sinh_vien WHERE trang_thai = 'Đang học'", ["count", "filter"])
q("q007", E, "Khoa Kinh tế có những ngành nào?",
  "SELECT n.ten_nganh FROM demo.nganh n JOIN demo.khoa k ON k.id = n.khoa_id WHERE k.ma_khoa = 'KT'",
  ["join", "filter"])
q("q008", E, "Trường có bao nhiêu giảng viên có học vị Tiến sĩ?",
  "SELECT COUNT(*) FROM demo.giang_vien WHERE hoc_vi = 'Tiến sĩ'", ["count", "filter"])
q("q009", E, "Môn Cơ sở dữ liệu có bao nhiêu tín chỉ?",
  "SELECT so_tin_chi FROM demo.mon_hoc WHERE ten_mon = 'Cơ sở dữ liệu'", ["filter"])
q("q010", E, "Hạn nộp học phí của học kỳ 2025-2 là ngày nào?",
  "SELECT han_nop_hoc_phi FROM demo.hoc_ky WHERE ma_hoc_ky = '2025-2'", ["filter", "date"])
q("q011", E, "Trường có bao nhiêu môn đại cương?",
  "SELECT COUNT(*) FROM demo.mon_hoc WHERE loai = 'Đại cương'", ["count", "filter"])
q("q012", E, "Trường có bao nhiêu sinh viên nam, bao nhiêu sinh viên nữ?",
  "SELECT gioi_tinh, COUNT(*) FROM demo.sinh_vien GROUP BY gioi_tinh", ["group_by"])
q("q013", E, "Mỗi khóa nhập học có bao nhiêu sinh viên?",
  "SELECT nam_nhap_hoc, COUNT(*) FROM demo.sinh_vien GROUP BY nam_nhap_hoc ORDER BY nam_nhap_hoc",
  ["group_by", "order_by"])
q("q014", E, "Những ngành nào có đơn giá tín chỉ cao nhất?",
  "SELECT ten_nganh FROM demo.nganh WHERE don_gia_tin_chi = (SELECT MAX(don_gia_tin_chi) FROM demo.nganh)",
  ["subquery", "max"])
q("q015", E, "Có bao nhiêu lớp học phần được mở trong học kỳ 2025-1?",
  "SELECT COUNT(*) FROM demo.lop_hoc_phan WHERE hoc_ky = '2025-1'", ["count", "filter"])
q("q016", E, "Có bao nhiêu lượt đăng ký học phần đã bị hủy?",
  "SELECT COUNT(*) FROM demo.dang_ky_hoc_phan WHERE trang_thai = 'Đã hủy'", ["count", "filter"])
q("q017", E, "Tổng tiền học bổng đã cấp trong học kỳ 2025-1 là bao nhiêu?",
  "SELECT SUM(so_tien) FROM demo.hoc_bong WHERE hoc_ky = '2025-1'", ["sum", "filter"])
q("q018", E, "Có bao nhiêu suất học bổng xếp loại Xuất sắc?",
  "SELECT COUNT(*) FROM demo.hoc_bong WHERE xep_loai = 'Xuất sắc'", ["count", "filter"])
q("q019", E, "Điểm trung bình môn Giải tích của toàn trường trong học kỳ 2025-2 là bao nhiêu?",
  "SELECT AVG(diem_tong_ket) FROM demo.ket_qua WHERE ten_mon = 'Giải tích' AND hoc_ky = '2025-2'",
  ["avg", "filter"])
q("q020", E, "Có bao nhiêu sinh viên đã tốt nghiệp?",
  "SELECT COUNT(*) FROM demo.sinh_vien WHERE trang_thai = 'Tốt nghiệp'", ["count", "filter"])
q("q021", E, "Mỗi khoa có bao nhiêu giảng viên?",
  "SELECT k.ten_khoa, COUNT(*) FROM demo.giang_vien gv JOIN demo.khoa k ON k.id = gv.khoa_id GROUP BY k.ten_khoa",
  ["join", "group_by"])
q("q022", E, "Ngành Kỹ thuật phần mềm cần bao nhiêu tín chỉ để tốt nghiệp?",
  "SELECT so_tin_chi_tot_nghiep FROM demo.nganh WHERE ten_nganh = 'Kỹ thuật phần mềm'", ["filter"])
q("q023", E, "Khoa Luật phụ trách những môn chuyên ngành nào?",
  "SELECT m.ten_mon FROM demo.mon_hoc m JOIN demo.khoa k ON k.id = m.khoa_id WHERE k.ma_khoa = 'LUAT' AND m.loai = 'Chuyên ngành'",
  ["join", "filter"])
q("q024", E, "Có bao nhiêu sinh viên chưa nộp đồng học phí nào trong học kỳ 2025-2?",
  "SELECT COUNT(*) FROM demo.hoc_phi WHERE hoc_ky = '2025-2' AND so_tien_da_nop = 0", ["count", "filter", "hoc_phi"])
q("q025", E, "Tổng số tiền học phí còn nợ của học kỳ 2025-2 là bao nhiêu?",
  "SELECT SUM(so_tien_phai_nop - so_tien_da_nop) FROM demo.hoc_phi WHERE hoc_ky = '2025-2'",
  ["sum", "metric", "hoc_phi"])
q("q026", E, "Sinh viên SV00001 học lớp nào?",
  "SELECT l.ma_lop FROM demo.sinh_vien s JOIN demo.lop l ON l.id = s.lop_id WHERE s.ma_sv = 'SV00001'",
  ["join", "filter"])
q("q027", E, "Mỗi học kỳ có bao nhiêu lượt học có điểm?",
  "SELECT hoc_ky, COUNT(*) FROM demo.ket_qua GROUP BY hoc_ky ORDER BY hoc_ky", ["group_by", "order_by"])
q("q028", E, "Lớp KTPM23A có bao nhiêu sinh viên?",
  "SELECT COUNT(*) FROM demo.sinh_vien s JOIN demo.lop l ON l.id = s.lop_id WHERE l.ma_lop = 'KTPM23A'",
  ["join", "count"])
q("q029", E, "Có bao nhiêu sinh viên đang bảo lưu?",
  "SELECT COUNT(*) FROM demo.sinh_vien WHERE trang_thai = 'Bảo lưu'", ["count", "filter"])
q("q030", E, "Cố vấn học tập của lớp KTPM23A là ai?",
  "SELECT gv.ho_ten FROM demo.lop l JOIN demo.giang_vien gv ON gv.id = l.co_van_id WHERE l.ma_lop = 'KTPM23A'",
  ["join", "filter"])
q("q031", E, "Liệt kê các Phó giáo sư của khoa Công nghệ thông tin.",
  "SELECT gv.ho_ten FROM demo.giang_vien gv JOIN demo.khoa k ON k.id = gv.khoa_id WHERE k.ma_khoa = 'CNTT' AND gv.hoc_vi = 'Phó giáo sư'",
  ["join", "filter"])
q("q032", E, "Mỗi học kỳ mở bao nhiêu lớp học phần?",
  "SELECT hoc_ky, COUNT(*) FROM demo.lop_hoc_phan GROUP BY hoc_ky ORDER BY hoc_ky", ["group_by", "order_by"])
q("q033", E, "Học phí trung bình mỗi sinh viên phải nộp trong học kỳ 2025-1 là bao nhiêu?",
  "SELECT AVG(so_tien_phai_nop) FROM demo.hoc_phi WHERE hoc_ky = '2025-1'", ["avg", "hoc_phi"])
q("q034", E, "Khoa Luật có bao nhiêu sinh viên?",
  "SELECT COUNT(*) FROM demo.sinh_vien s JOIN demo.khoa k ON k.id = s.khoa_id WHERE k.ma_khoa = 'LUAT'",
  ["join", "count"])
q("q035", E, "Có bao nhiêu lượt học bị điểm 0?",
  "SELECT COUNT(*) FROM demo.ket_qua WHERE diem_tong_ket = 0", ["count", "filter"])
q("q036", E, "Ai dạy lớp học phần KT101-2025-1-03?",
  "SELECT gv.ho_ten FROM demo.lop_hoc_phan l JOIN demo.giang_vien gv ON gv.id = l.giang_vien_id WHERE l.ma_lhp = 'KT101-2025-1-03'",
  ["join", "filter"])
# --- theo vai trò ---
q("q037", E, "Điểm các môn của tôi trong học kỳ 2025-2?",
  "SELECT ten_mon, diem_tong_ket FROM demo.ket_qua WHERE ma_sv = 'SV00001' AND hoc_ky = '2025-2'",
  ["filter", "rls"], SV1)
q("q038", E, "Học kỳ 2025-2 tôi phải nộp bao nhiêu tiền học phí?",
  "SELECT so_tien_phai_nop FROM demo.hoc_phi WHERE ma_sv = 'SV00001' AND hoc_ky = '2025-2'",
  ["filter", "rls", "hoc_phi"], SV1)
q("q039", E, "Tôi đã nhận những học bổng nào?",
  "SELECT hoc_ky, loai, xep_loai, so_tien FROM demo.hoc_bong WHERE ma_sv = 'SV00080' ORDER BY hoc_ky",
  ["filter", "rls", "order_by"], SV2)
q("q040", E, "Khoa mình có bao nhiêu sinh viên đang học?",
  "SELECT COUNT(*) FROM demo.sinh_vien WHERE trang_thai = 'Đang học'", ["count", "rls"], CBK1)
q("q041", E, "Mỗi ngành trong khoa có bao nhiêu sinh viên?",
  "SELECT n.ten_nganh, COUNT(*) FROM demo.sinh_vien s JOIN demo.lop l ON l.id = s.lop_id JOIN demo.nganh n ON n.id = l.nganh_id GROUP BY n.ten_nganh",
  ["join", "group_by", "rls"], CBK1)
q("q042", E, "Tỷ lệ hoàn thành học phí của từng khoa trong học kỳ 2025-2?",
  "SELECT ten_khoa, ty_le_hoan_thanh FROM demo.v_hoc_phi_theo_khoa WHERE hoc_ky = '2025-2'",
  ["view", "metric", "hoc_phi"], LD)
# --- biến thể: không dấu, viết tắt, cách nói khác ---
q("q043", E, "co bao nhieu sinh vien dang hoc", "SELECT COUNT(*) FROM demo.sinh_vien WHERE trang_thai = 'Đang học'",
  ["count", "filter", "no_diacritics"], variant_of="q006")
q("q044", E, "SV mỗi khoa?",
  "SELECT k.ten_khoa, COUNT(*) FROM demo.sinh_vien s JOIN demo.khoa k ON k.id = s.khoa_id GROUP BY k.ten_khoa",
  ["join", "group_by", "abbreviation"], variant_of="q002")
q("q045", E, "Bao nhiêu GV là TS?", "SELECT COUNT(*) FROM demo.giang_vien WHERE hoc_vi = 'Tiến sĩ'",
  ["count", "filter", "abbreviation"], variant_of="q008")
q("q046", E, "tong tien no hoc phi ky nay",
  "SELECT SUM(so_tien_phai_nop - so_tien_da_nop) FROM demo.hoc_phi WHERE hoc_ky = (SELECT MAX(hoc_ky) FROM demo.hoc_phi)",
  ["sum", "metric", "hoc_phi", "no_diacritics", "synonym"], variant_of="q025")
q("q047", E, "diem cac mon cua toi ky nay",
  "SELECT ten_mon, diem_tong_ket FROM demo.ket_qua WHERE ma_sv = 'SV00001' AND hoc_ky = (SELECT MAX(hoc_ky) FROM demo.ket_qua)",
  ["filter", "rls", "no_diacritics", "synonym"], SV1, variant_of="q037")
q("q048", E, "Có bao nhiêu sinh viên sinh năm 2005?",
  "SELECT COUNT(*) FROM demo.sinh_vien WHERE EXTRACT(YEAR FROM ngay_sinh) = 2005", ["count", "date"])

# =====================================================================
# TRUNG BÌNH (60): nhiều phép nối, HAVING, top-N, chỉ số, so sánh hai nhóm
# =====================================================================
q("q003", M, "Tỷ lệ rớt môn Giải tích của khoa CNTT theo từng học kỳ là bao nhiêu?",
  "SELECT kq.hoc_ky, AVG((kq.diem_tong_ket < 4)::int) AS ty_le_rot FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE k.ma_khoa = 'CNTT' AND kq.ten_mon = 'Giải tích' GROUP BY kq.hoc_ky ORDER BY kq.hoc_ky",
  ["join", "metric", "synonym"])
q("q004", M, "Khoa nào có điểm trung bình môn Lập trình cơ bản cao nhất trong học kỳ 2025-1?",
  "SELECT k.ten_khoa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE kq.ten_mon = 'Lập trình cơ bản' AND kq.hoc_ky = '2025-1' GROUP BY k.ten_khoa ORDER BY AVG(kq.diem_tong_ket) DESC LIMIT 1",
  ["join", "top_1"])
q("q049", M, "Những môn nào có tỷ lệ rớt trên 10% trong học kỳ 2025-2, chỉ xét môn có ít nhất 30 lượt học?",
  "SELECT ten_mon, AVG((diem_tong_ket < 4)::int) AS ty_le_rot FROM demo.ket_qua WHERE hoc_ky = '2025-2' GROUP BY ten_mon HAVING COUNT(*) >= 30 AND AVG((diem_tong_ket < 4)::int) > 0.1",
  ["metric", "having", "threshold"])
q("q050", M, "Điểm trung bình tích lũy của từng khoa, tính trên tất cả các học kỳ?",
  "SELECT k.ten_khoa, SUM(kq.diem_tong_ket * kq.so_tin_chi) / NULLIF(SUM(kq.so_tin_chi), 0) AS diem_tb_tich_luy FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id GROUP BY k.ten_khoa",
  ["join", "metric", "weighted_avg"])
q("q051", M, "Khoa nào có tỷ lệ sinh viên trễ hạn nộp học phí cao nhất trong học kỳ 2025-2?",
  f"SELECT k.ten_khoa FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hp.hoc_ky = '2025-2' GROUP BY k.ten_khoa ORDER BY AVG({_TRE_HAN}::int) DESC LIMIT 1",
  ["join", "metric", "date", "top_1", "hoc_phi"])
q("q052", M, "Số sinh viên còn nợ học phí học kỳ 2025-2 theo từng khoa?",
  "SELECT k.ten_khoa, COUNT(*) FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hp.hoc_ky = '2025-2' AND hp.so_tien_da_nop < hp.so_tien_phai_nop GROUP BY k.ten_khoa",
  ["join", "group_by", "synonym", "hoc_phi"])
q("q053", M, "Giảng viên nào dạy nhiều lớp học phần nhất trong học kỳ 2025-2?",
  "WITH dem AS (SELECT gv.ho_ten, COUNT(*) AS so_lop FROM demo.lop_hoc_phan l JOIN demo.giang_vien gv ON gv.id = l.giang_vien_id WHERE l.hoc_ky = '2025-2' GROUP BY gv.id, gv.ho_ten) SELECT ho_ten, so_lop FROM dem WHERE so_lop = (SELECT MAX(so_lop) FROM dem)",
  ["join", "cte", "max", "ties"])
q("q054", M, "Mỗi giảng viên khoa CNTT dạy bao nhiêu lớp học phần trong học kỳ 2025-2?",
  "SELECT gv.ho_ten, COUNT(l.id) FROM demo.giang_vien gv JOIN demo.khoa k ON k.id = gv.khoa_id LEFT JOIN demo.lop_hoc_phan l ON l.giang_vien_id = gv.id AND l.hoc_ky = '2025-2' WHERE k.ma_khoa = 'CNTT' GROUP BY gv.id, gv.ho_ten",
  ["left_join", "group_by"])
q("q055", M, "Mỗi lớp học phần môn Giải tích học kỳ 2025-2 có bao nhiêu sinh viên đăng ký (không tính lượt đã hủy)?",
  "SELECT l.ma_lhp, COUNT(*) FROM demo.dang_ky_hoc_phan d JOIN demo.lop_hoc_phan l ON l.id = d.lop_hoc_phan_id WHERE l.ma_mon = 'GT101' AND l.hoc_ky = '2025-2' AND d.trang_thai = 'Đã đăng ký' GROUP BY l.ma_lhp ORDER BY l.ma_lhp",
  ["join", "group_by", "order_by"])
q("q056", M, "Số suất học bổng khuyến khích học tập theo khoa trong học kỳ 2025-1?",
  "SELECT k.ten_khoa, COUNT(*) FROM demo.hoc_bong hb JOIN demo.sinh_vien s ON s.ma_sv = hb.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hb.hoc_ky = '2025-1' AND hb.loai = 'Khuyến khích học tập' GROUP BY k.ten_khoa",
  ["join", "group_by", "hoc_bong"])
q("q057", M, "Tỷ lệ sinh viên nữ của mỗi khoa là bao nhiêu?",
  "SELECT k.ten_khoa, AVG((s.gioi_tinh = 'Nữ')::int) FROM demo.sinh_vien s JOIN demo.khoa k ON k.id = s.khoa_id GROUP BY k.ten_khoa",
  ["join", "ratio"])
q("q058", M, "Mỗi lớp khóa 2024 của khoa Ngoại ngữ có bao nhiêu sinh viên?",
  "SELECT l.ma_lop, COUNT(*) FROM demo.sinh_vien s JOIN demo.lop l ON l.id = s.lop_id JOIN demo.khoa k ON k.id = l.khoa_id WHERE k.ma_khoa = 'NN' AND l.nam_nhap_hoc = 2024 GROUP BY l.ma_lop",
  ["join", "group_by"])
q("q059", M, "Mỗi ngành có bao nhiêu sinh viên đang học?",
  "SELECT n.ten_nganh, COUNT(*) FROM demo.sinh_vien s JOIN demo.lop l ON l.id = s.lop_id JOIN demo.nganh n ON n.id = l.nganh_id WHERE s.trang_thai = 'Đang học' GROUP BY n.ten_nganh",
  ["join", "group_by"])
q("q060", M, "Điểm trung bình môn Lập trình cơ bản của sinh viên nam và nữ khác nhau thế nào?",
  "SELECT s.gioi_tinh, AVG(kq.diem_tong_ket) FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv WHERE kq.ten_mon = 'Lập trình cơ bản' GROUP BY s.gioi_tinh",
  ["join", "group_by"])
q("q061", M, "Môn nào có nhiều lượt học nhất trong học kỳ 2025-1?",
  "SELECT ten_mon FROM demo.ket_qua WHERE hoc_ky = '2025-1' GROUP BY ten_mon ORDER BY COUNT(*) DESC LIMIT 1",
  ["group_by", "top_1"])
q("q062", M, "Có bao nhiêu sinh viên rớt ít nhất một môn trong học kỳ 2025-2?",
  "SELECT COUNT(DISTINCT ma_sv) FROM demo.ket_qua WHERE hoc_ky = '2025-2' AND diem_tong_ket < 4",
  ["count_distinct", "synonym"])
q("q063", M, "Học phí trung bình mỗi sinh viên theo ngành trong học kỳ 2025-2?",
  "SELECT n.ten_nganh, AVG(hp.so_tien_phai_nop) FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.lop l ON l.id = s.lop_id JOIN demo.nganh n ON n.id = l.nganh_id WHERE hp.hoc_ky = '2025-2' GROUP BY n.ten_nganh",
  ["join", "avg", "hoc_phi"])
q("q064", M, "Có bao nhiêu sinh viên nộp đủ học phí nhưng sau hạn trong học kỳ 2025-1?",
  "SELECT COUNT(*) FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky WHERE hp.hoc_ky = '2025-1' AND hp.ngay_nop_du > hk.han_nop_hoc_phi",
  ["join", "date", "hoc_phi"])
q("q065", M, "Mỗi học kỳ có bao nhiêu suất học bổng khuyến khích loại Giỏi và loại Xuất sắc?",
  "SELECT hoc_ky, xep_loai, COUNT(*) FROM demo.hoc_bong WHERE loai = 'Khuyến khích học tập' GROUP BY hoc_ky, xep_loai ORDER BY hoc_ky, xep_loai",
  ["group_by", "order_by", "hoc_bong"])
q("q066", M, "Điểm trung bình môn Cơ sở dữ liệu của lớp KTPM23A theo từng học kỳ?",
  "SELECT hoc_ky, AVG(diem_tong_ket) FROM demo.v_ket_qua_hoc_tap WHERE ma_lop = 'KTPM23A' AND ten_mon = 'Cơ sở dữ liệu' GROUP BY hoc_ky ORDER BY hoc_ky",
  ["view", "group_by", "order_by"])
q("q067", M, "Mỗi học kỳ có bao nhiêu lượt hủy đăng ký học phần?",
  "SELECT hoc_ky, COUNT(*) FROM demo.dang_ky_hoc_phan WHERE trang_thai = 'Đã hủy' GROUP BY hoc_ky ORDER BY hoc_ky",
  ["group_by", "filter", "order_by"])
q("q068", M, "5 môn có tỷ lệ hủy đăng ký cao nhất, chỉ xét môn có ít nhất 100 lượt đăng ký?",
  "SELECT m.ten_mon, AVG((d.trang_thai = 'Đã hủy')::int) AS ty_le_huy FROM demo.dang_ky_hoc_phan d JOIN demo.mon_hoc m ON m.ma_mon = d.ma_mon GROUP BY m.ten_mon HAVING COUNT(*) >= 100 ORDER BY ty_le_huy DESC LIMIT 5",
  ["join", "ratio", "having", "top_n"])
q("q069", M, "Mỗi học kỳ có bao nhiêu lớp học phần do giảng viên có học vị Tiến sĩ dạy?",
  "SELECT l.hoc_ky, COUNT(*) FROM demo.lop_hoc_phan l JOIN demo.giang_vien gv ON gv.id = l.giang_vien_id WHERE gv.hoc_vi = 'Tiến sĩ' GROUP BY l.hoc_ky ORDER BY l.hoc_ky",
  ["join", "group_by", "order_by"])
q("q070", M, "Khoa nào có điểm trung bình môn Tiếng Anh 1 thấp nhất trong học kỳ 2025-1?",
  "SELECT k.ten_khoa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE kq.ten_mon = 'Tiếng Anh 1' AND kq.hoc_ky = '2025-1' GROUP BY k.ten_khoa ORDER BY AVG(kq.diem_tong_ket) LIMIT 1",
  ["join", "top_1"])
q("q071", M, "So sánh điểm trung bình môn Giải tích của sinh viên khoa CNTT ở học kỳ 2024-2 và 2025-2.",
  "SELECT kq.hoc_ky, AVG(kq.diem_tong_ket) FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE k.ma_khoa = 'CNTT' AND kq.ten_mon = 'Giải tích' AND kq.hoc_ky IN ('2024-2', '2025-2') GROUP BY kq.hoc_ky ORDER BY kq.hoc_ky",
  ["join", "compare", "order_by"])
q("q072", M, "Tổng tiền học phí đã thu được trong từng học kỳ?",
  "SELECT hoc_ky, SUM(so_tien_da_nop) FROM demo.hoc_phi GROUP BY hoc_ky ORDER BY hoc_ky",
  ["sum", "group_by", "order_by", "hoc_phi"])
q("q073", M, "Sinh viên khóa 2021 chưa tốt nghiệp đang ở những trạng thái nào, mỗi trạng thái bao nhiêu người?",
  "SELECT trang_thai, COUNT(*) FROM demo.sinh_vien WHERE nam_nhap_hoc = 2021 AND trang_thai <> 'Tốt nghiệp' GROUP BY trang_thai",
  ["filter", "group_by"])
q("q074", M, "Ngành nào có điểm trung bình cao nhất trong học kỳ 2025-2?",
  "SELECT ten_nganh FROM demo.v_ket_qua_hoc_tap WHERE hoc_ky = '2025-2' GROUP BY ten_nganh ORDER BY AVG(diem_tong_ket) DESC LIMIT 1",
  ["view", "top_1"])
q("q075", M, "Những sinh viên lớp KTPM23A còn nợ học phí học kỳ 2025-2 là ai, nợ bao nhiêu?",
  "SELECT ma_sv, ho_ten, so_tien_con_no FROM demo.v_hoc_phi_sinh_vien WHERE ma_lop = 'KTPM23A' AND hoc_ky = '2025-2' AND so_tien_con_no > 0",
  ["view", "filter", "hoc_phi"])
q("q076", M, "Những khoa nào có sinh viên đạt học bổng Xuất sắc trong học kỳ 2025-2, mỗi khoa bao nhiêu suất?",
  "SELECT k.ten_khoa, COUNT(*) FROM demo.hoc_bong hb JOIN demo.sinh_vien s ON s.ma_sv = hb.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hb.hoc_ky = '2025-2' AND hb.xep_loai = 'Xuất sắc' GROUP BY k.ten_khoa",
  ["join", "group_by", "hoc_bong"])
q("q077", M, "Môn đại cương nào có điểm trung bình thấp nhất trong học kỳ 2025-2?",
  "SELECT m.ten_mon FROM demo.ket_qua kq JOIN demo.mon_hoc m ON m.ma_mon = kq.ma_mon WHERE m.loai = 'Đại cương' AND kq.hoc_ky = '2025-2' GROUP BY m.ten_mon ORDER BY AVG(kq.diem_tong_ket) LIMIT 1",
  ["join", "top_1"])
q("q078", M, "Trung bình mỗi sinh viên đăng ký bao nhiêu tín chỉ trong từng học kỳ?",
  "SELECT hoc_ky, AVG(so_tin_chi) FROM demo.hoc_phi GROUP BY hoc_ky ORDER BY hoc_ky", ["avg", "group_by", "order_by"])
q("q079", M, "Có bao nhiêu sinh viên phải học môn Giải tích từ 2 lần trở lên?",
  "SELECT COUNT(*) FROM (SELECT ma_sv FROM demo.ket_qua WHERE ten_mon = 'Giải tích' GROUP BY ma_sv HAVING COUNT(*) >= 2) x",
  ["subquery", "having", "retake"])
q("q080", M, "Tổng số tiền của từng loại học bổng trong cả 4 học kỳ?",
  "SELECT loai, SUM(so_tien) FROM demo.hoc_bong GROUP BY loai", ["sum", "group_by", "hoc_bong"])
q("q081", M, "Tỷ lệ rớt môn Hệ điều hành qua từng học kỳ?",
  "SELECT hoc_ky, AVG((diem_tong_ket < 4)::int) FROM demo.ket_qua WHERE ten_mon = 'Hệ điều hành' GROUP BY hoc_ky ORDER BY hoc_ky",
  ["metric", "order_by"])
q("q082", M, "Lớp sinh hoạt nào đông sinh viên nhất?",
  "WITH dem AS (SELECT l.ma_lop, COUNT(*) AS so_sv FROM demo.sinh_vien s JOIN demo.lop l ON l.id = s.lop_id GROUP BY l.ma_lop) SELECT ma_lop, so_sv FROM dem WHERE so_sv = (SELECT MAX(so_sv) FROM dem)",
  ["join", "cte", "max", "ties"])
q("q083", M, "Các lớp học phần môn Cơ sở dữ liệu học kỳ 2025-2 do ai dạy?",
  "SELECT ma_lhp, giang_vien FROM demo.v_lop_hoc_phan WHERE ten_mon = 'Cơ sở dữ liệu' AND hoc_ky = '2025-2'",
  ["view", "filter"])
q("q084", M, "Khoa nào có tổng tiền nợ học phí lớn nhất trong học kỳ 2025-2?",
  "SELECT k.ten_khoa FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hp.hoc_ky = '2025-2' GROUP BY k.ten_khoa ORDER BY SUM(hp.so_tien_phai_nop - hp.so_tien_da_nop) DESC LIMIT 1",
  ["join", "metric", "top_1", "hoc_phi"])
q("q085", M, "Có bao nhiêu sinh viên nhận học bổng ở cả hai học kỳ 2025-1 và 2025-2?",
  "SELECT COUNT(*) FROM (SELECT ma_sv FROM demo.hoc_bong WHERE hoc_ky = '2025-1' INTERSECT SELECT ma_sv FROM demo.hoc_bong WHERE hoc_ky = '2025-2') x",
  ["set_op", "hoc_bong"])
# --- theo vai trò ---
q("q086", M, "Điểm trung bình tích lũy của tôi là bao nhiêu?",
  "SELECT SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0) FROM demo.ket_qua WHERE ma_sv = 'SV00001'",
  ["metric", "weighted_avg", "rls"], SV1)
q("q087", M, "Tôi đã từng rớt những môn nào, ở học kỳ nào?",
  "SELECT ten_mon, hoc_ky FROM demo.ket_qua WHERE ma_sv = 'SV00001' AND diem_tong_ket < 4",
  ["filter", "synonym", "rls"], SV1)
q("q088", M, "Tình hình đóng học phí của tôi qua các học kỳ: phải nộp, đã nộp và còn nợ bao nhiêu?",
  "SELECT hoc_ky, so_tien_phai_nop, so_tien_da_nop, so_tien_phai_nop - so_tien_da_nop AS con_no FROM demo.hoc_phi WHERE ma_sv = 'SV00001' ORDER BY hoc_ky",
  ["metric", "order_by", "rls", "hoc_phi"], SV1)
q("q089", M, "Học kỳ 2025-2 tôi học những lớp học phần nào, giảng viên là ai?",
  "SELECT v.ma_lhp, v.ten_mon, v.giang_vien FROM demo.dang_ky_hoc_phan d JOIN demo.lop_hoc_phan l ON l.id = d.lop_hoc_phan_id JOIN demo.v_lop_hoc_phan v ON v.ma_lhp = l.ma_lhp WHERE d.ma_sv = 'SV00001' AND d.hoc_ky = '2025-2' AND d.trang_thai = 'Đã đăng ký'",
  ["join", "view", "rls"], SV1)
q("q090", M, "Tổng cộng tôi đã nhận bao nhiêu tiền học bổng?",
  "SELECT SUM(so_tien) FROM demo.hoc_bong WHERE ma_sv = 'SV00080'", ["sum", "rls", "hoc_bong"], SV2)
q("q091", M, "10 sinh viên đang học có điểm trung bình tích lũy cao nhất khoa là ai?",
  "SELECT s.ma_sv, s.ho_ten, SUM(kq.diem_tong_ket * kq.so_tin_chi) / NULLIF(SUM(kq.so_tin_chi), 0) AS gpa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv WHERE s.trang_thai = 'Đang học' GROUP BY s.ma_sv, s.ho_ten ORDER BY gpa DESC LIMIT 10",
  ["join", "metric", "top_n", "rls"], CBK1)
q("q092", M, "Số sinh viên còn nợ học phí học kỳ 2025-2 của từng lớp trong khoa?",
  "SELECT ma_lop, COUNT(*) FROM demo.v_hoc_phi_sinh_vien WHERE hoc_ky = '2025-2' AND so_tien_con_no > 0 GROUP BY ma_lop",
  ["view", "group_by", "rls", "hoc_phi"], CBK1)
q("q093", M, "Tỷ lệ rớt của từng ngành trong khoa ở học kỳ 2025-2?",
  "SELECT ten_nganh, AVG(bi_rot::int) FROM demo.v_ket_qua_hoc_tap WHERE hoc_ky = '2025-2' GROUP BY ten_nganh",
  ["view", "metric", "rls"], CBK1)
q("q094", M, "Học kỳ 2025-2 khoa mình có bao nhiêu suất học bổng mỗi loại?",
  "SELECT loai, COUNT(*) FROM demo.hoc_bong WHERE hoc_ky = '2025-2' GROUP BY loai",
  ["group_by", "rls", "hoc_bong"], CBK3)
q("q095", M, "Mỗi lớp của khoa có bao nhiêu sinh viên đang học?",
  "SELECT l.ma_lop, COUNT(*) FROM demo.sinh_vien s JOIN demo.lop l ON l.id = s.lop_id WHERE s.trang_thai = 'Đang học' GROUP BY l.ma_lop",
  ["join", "group_by", "rls"], CBK3)
q("q096", M, "Điểm trung bình môn Giải tích của khoa qua từng học kỳ?",
  "SELECT hoc_ky, AVG(diem_tong_ket) FROM demo.ket_qua WHERE ten_mon = 'Giải tích' GROUP BY hoc_ky ORDER BY hoc_ky",
  ["avg", "order_by", "rls"], CBK1)
q("q097", M, "So sánh tỷ lệ hoàn thành học phí của từng khoa giữa học kỳ 2025-1 và 2025-2.",
  "SELECT ten_khoa, hoc_ky, ty_le_hoan_thanh FROM demo.v_hoc_phi_theo_khoa WHERE hoc_ky IN ('2025-1', '2025-2')",
  ["view", "compare", "hoc_phi"], LD)
q("q098", M, "Khoa nào có tổng tiền nợ học phí lớn nhất trong học kỳ 2025-2?",
  "SELECT ten_khoa FROM demo.v_hoc_phi_theo_khoa WHERE hoc_ky = '2025-2' ORDER BY tong_con_no DESC LIMIT 1",
  ["view", "top_1", "hoc_phi"], LD)
q("q099", M, "Mỗi học kỳ cấp bao nhiêu suất học bổng của từng loại?",
  "SELECT hoc_ky, loai, SUM(so_suat) FROM demo.v_hoc_bong_theo_khoa GROUP BY hoc_ky, loai ORDER BY hoc_ky, loai",
  ["view", "sum", "order_by", "hoc_bong"], LD)
q("q100", M, "Tổng tiền học bổng của mỗi khoa trong học kỳ 2025-1?",
  "SELECT ten_khoa, SUM(tong_tien) FROM demo.v_hoc_bong_theo_khoa WHERE hoc_ky = '2025-1' GROUP BY ten_khoa",
  ["view", "sum", "hoc_bong"], LD)
q("q101", M, "Môn nào có tỷ lệ rớt cao nhất ở khoa CNTT trong học kỳ 2025-2, chỉ xét môn có ít nhất 20 lượt học?",
  "SELECT ten_mon FROM demo.v_ket_qua_theo_khoa WHERE ma_khoa = 'CNTT' AND hoc_ky = '2025-2' AND so_luot_hoc >= 20 ORDER BY ty_le_rot DESC LIMIT 1",
  ["view", "top_1"], LD)
# --- biến thể ---
q("q102", M, "mon nao ty le rot tren 10% hk 2025-2, chi tinh mon tu 30 luot hoc",
  "SELECT ten_mon, AVG((diem_tong_ket < 4)::int) AS ty_le_rot FROM demo.ket_qua WHERE hoc_ky = '2025-2' GROUP BY ten_mon HAVING COUNT(*) >= 30 AND AVG((diem_tong_ket < 4)::int) > 0.1",
  ["metric", "having", "threshold", "no_diacritics"], variant_of="q049")
q("q103", M, "SV nợ HP kỳ này theo khoa",
  "SELECT k.ten_khoa, COUNT(*) FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hp.hoc_ky = (SELECT MAX(hoc_ky) FROM demo.hoc_phi) AND hp.so_tien_da_nop < hp.so_tien_phai_nop GROUP BY k.ten_khoa",
  ["join", "group_by", "abbreviation", "synonym", "hoc_phi"], variant_of="q052")
q("q104", M, "GPA cua toi", "SELECT SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0) FROM demo.ket_qua WHERE ma_sv = 'SV00001'",
  ["metric", "weighted_avg", "rls", "no_diacritics", "abbreviation"], SV1, variant_of="q086")
q("q105", M, "khoa nao diem TB tieng anh 1 thap nhat HK1/2025",
  "SELECT k.ten_khoa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE kq.ten_mon = 'Tiếng Anh 1' AND kq.hoc_ky = '2025-1' GROUP BY k.ten_khoa ORDER BY AVG(kq.diem_tong_ket) LIMIT 1",
  ["join", "top_1", "no_diacritics", "abbreviation"], variant_of="q070")
q("q106", M, "Bao nhiêu SV trượt ít nhất 1 môn kỳ này?",
  "SELECT COUNT(DISTINCT ma_sv) FROM demo.ket_qua WHERE hoc_ky = (SELECT MAX(hoc_ky) FROM demo.ket_qua) AND diem_tong_ket < 4",
  ["count_distinct", "synonym", "abbreviation"], variant_of="q062")

# =====================================================================
# KHÓ (45): CTE nhiều bước, hàm cửa sổ, so sánh theo thời gian, học lại, phát hiện bất thường
# =====================================================================
q("q005", H, "Trong khoa CNTT, môn nào có tỷ lệ rớt ở học kỳ 2025-2 tăng nhiều nhất so với cùng kỳ năm trước (2024-2)? Chỉ xét môn có ít nhất 20 lượt học mỗi kỳ.",
  "WITH r AS (SELECT kq.ten_mon, kq.hoc_ky, AVG((kq.diem_tong_ket < 4)::int) AS ty_le FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE k.ma_khoa = 'CNTT' AND kq.hoc_ky IN ('2024-2', '2025-2') GROUP BY kq.ten_mon, kq.hoc_ky HAVING COUNT(*) >= 20) SELECT a.ten_mon FROM r a JOIN r b ON a.ten_mon = b.ten_mon AND a.hoc_ky = '2025-2' AND b.hoc_ky = '2024-2' ORDER BY a.ty_le - b.ty_le DESC NULLS LAST LIMIT 1",
  ["cte", "self_join", "metric", "compare_period"])
q("q107", H, "Lớp học phần nào của môn Kinh tế vi mô học kỳ 2025-1 có điểm trung bình cao nhất, và cao hơn trung bình các lớp còn lại bao nhiêu điểm?",
  f"WITH lop AS (SELECT l.ma_lhp, AVG(kq.diem_tong_ket) AS diem_tb FROM {_LHP} WHERE l.ma_mon = 'KT101' AND l.hoc_ky = '2025-1' GROUP BY l.ma_lhp), top1 AS (SELECT * FROM lop ORDER BY diem_tb DESC LIMIT 1) SELECT t.ma_lhp, t.diem_tb, t.diem_tb - (SELECT AVG(kq.diem_tong_ket) FROM {_LHP} WHERE l.ma_mon = 'KT101' AND l.hoc_ky = '2025-1' AND l.ma_lhp <> t.ma_lhp) AS chenh_lech FROM top1 t",
  ["cte", "join", "anomaly", "subquery"])
q("q108", H, "Ở mỗi khoa, sinh viên đang học nào có điểm trung bình tích lũy cao nhất?",
  "WITH g AS (SELECT s.khoa_id, s.ma_sv, s.ho_ten, SUM(kq.diem_tong_ket * kq.so_tin_chi) / NULLIF(SUM(kq.so_tin_chi), 0) AS gpa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv WHERE s.trang_thai = 'Đang học' GROUP BY s.khoa_id, s.ma_sv, s.ho_ten), r AS (SELECT g.*, RANK() OVER (PARTITION BY khoa_id ORDER BY gpa DESC) AS hang FROM g) SELECT k.ten_khoa, r.ma_sv, r.ho_ten, r.gpa FROM r JOIN demo.khoa k ON k.id = r.khoa_id WHERE r.hang = 1",
  ["cte", "window", "metric", "top_per_group"])
q("q109", H, "Có bao nhiêu sinh viên đã rớt một môn, sau đó học lại và qua được môn đó?",
  "SELECT COUNT(DISTINCT a.ma_sv) FROM demo.ket_qua a JOIN demo.ket_qua b ON b.ma_sv = a.ma_sv AND b.ma_mon = a.ma_mon AND b.hoc_ky > a.hoc_ky WHERE a.diem_tong_ket < 4 AND b.diem_tong_ket >= 4",
  ["self_join", "retake", "count_distinct"])
q("q110", H, "Theo từng khoa, có bao nhiêu sinh viên học lại môn Giải tích sau khi đã rớt?",
  "SELECT k.ten_khoa, COUNT(DISTINCT a.ma_sv) FROM demo.ket_qua a JOIN demo.ket_qua b ON b.ma_sv = a.ma_sv AND b.ma_mon = a.ma_mon AND b.hoc_ky > a.hoc_ky JOIN demo.sinh_vien s ON s.ma_sv = a.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE a.ma_mon = 'GT101' AND a.diem_tong_ket < 4 GROUP BY k.ten_khoa",
  ["self_join", "retake", "group_by"])
q("q111", H, "Trong các lượt học lại sau khi rớt, tỷ lệ qua môn là bao nhiêu?",
  "SELECT AVG((b.diem_tong_ket >= 4)::int) FROM demo.ket_qua b WHERE EXISTS (SELECT 1 FROM demo.ket_qua a WHERE a.ma_sv = b.ma_sv AND a.ma_mon = b.ma_mon AND a.hoc_ky < b.hoc_ky AND a.diem_tong_ket < 4)",
  ["exists", "retake", "ratio"])
q("q112", H, "Xếp hạng các khoa theo tỷ lệ sinh viên nộp đủ học phí trong học kỳ 2025-2.",
  "SELECT k.ten_khoa, AVG((hp.so_tien_da_nop = hp.so_tien_phai_nop)::int) AS ty_le, RANK() OVER (ORDER BY AVG((hp.so_tien_da_nop = hp.so_tien_phai_nop)::int) DESC) AS hang FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hp.hoc_ky = '2025-2' GROUP BY k.ten_khoa ORDER BY hang",
  ["window", "rank", "metric", "hoc_phi"])
q("q113", H, "Tỷ lệ trễ hạn nộp học phí của từng khoa thay đổi thế nào từ học kỳ 2025-1 sang 2025-2?",
  f"SELECT k.ten_khoa, AVG({_TRE_HAN}::int) FILTER (WHERE hp.hoc_ky = '2025-1') AS ky_2025_1, AVG({_TRE_HAN}::int) FILTER (WHERE hp.hoc_ky = '2025-2') AS ky_2025_2, AVG({_TRE_HAN}::int) FILTER (WHERE hp.hoc_ky = '2025-2') - AVG({_TRE_HAN}::int) FILTER (WHERE hp.hoc_ky = '2025-1') AS thay_doi FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id GROUP BY k.ten_khoa",
  ["conditional_agg", "date", "compare_period", "hoc_phi"])
q("q114", H, "Mỗi học kỳ có bao nhiêu sinh viên nộp đủ học phí trong 7 ngày cuối trước hạn?",
  "SELECT hp.hoc_ky, COUNT(*) FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky WHERE hp.ngay_nop_du BETWEEN hk.han_nop_hoc_phi - 7 AND hk.han_nop_hoc_phi GROUP BY hp.hoc_ky ORDER BY hp.hoc_ky",
  ["join", "date_arith", "order_by", "hoc_phi"])
q("q115", H, "Mỗi học kỳ có bao nhiêu sinh viên nhận học bổng nhưng vẫn còn nợ học phí của chính học kỳ đó?",
  "SELECT hp.hoc_ky, COUNT(DISTINCT hp.ma_sv) FROM demo.hoc_phi hp JOIN demo.hoc_bong hb ON hb.ma_sv = hp.ma_sv AND hb.hoc_ky = hp.hoc_ky WHERE hp.so_tien_da_nop < hp.so_tien_phai_nop GROUP BY hp.hoc_ky ORDER BY hp.hoc_ky",
  ["join", "count_distinct", "order_by", "hoc_phi", "hoc_bong"])
q("q116", H, "3 giảng viên có tỷ lệ rớt cao nhất trên các lớp mình dạy, chỉ xét giảng viên dạy từ 3 lớp học phần trở lên?",
  f"SELECT gv.ho_ten, AVG((kq.diem_tong_ket < 4)::int) AS ty_le_rot FROM {_LHP} JOIN demo.giang_vien gv ON gv.id = l.giang_vien_id GROUP BY gv.id, gv.ho_ten HAVING COUNT(DISTINCT l.id) >= 3 ORDER BY ty_le_rot DESC LIMIT 3",
  ["join", "metric", "having", "top_n"])
q("q117", H, "Môn nào có chênh lệch điểm trung bình giữa nam và nữ lớn nhất, chỉ xét môn có ít nhất 50 lượt học mỗi giới?",
  "WITH g AS (SELECT kq.ten_mon, AVG(kq.diem_tong_ket) FILTER (WHERE s.gioi_tinh = 'Nam') AS nam, AVG(kq.diem_tong_ket) FILTER (WHERE s.gioi_tinh = 'Nữ') AS nu FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv GROUP BY kq.ten_mon HAVING COUNT(*) FILTER (WHERE s.gioi_tinh = 'Nam') >= 50 AND COUNT(*) FILTER (WHERE s.gioi_tinh = 'Nữ') >= 50) SELECT ten_mon, ABS(nam - nu) AS chenh_lech FROM g ORDER BY chenh_lech DESC LIMIT 1",
  ["cte", "conditional_agg", "having", "top_1"])
q("q118", H, "Trong mỗi khoa, khóa nhập học nào có điểm trung bình tích lũy cao nhất?",
  "WITH g AS (SELECT s.khoa_id, s.nam_nhap_hoc, SUM(kq.diem_tong_ket * kq.so_tin_chi) / NULLIF(SUM(kq.so_tin_chi), 0) AS gpa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv GROUP BY s.khoa_id, s.nam_nhap_hoc), r AS (SELECT g.*, RANK() OVER (PARTITION BY khoa_id ORDER BY gpa DESC) AS hang FROM g) SELECT k.ten_khoa, r.nam_nhap_hoc, r.gpa FROM r JOIN demo.khoa k ON k.id = r.khoa_id WHERE r.hang = 1",
  ["cte", "window", "metric", "top_per_group"])
q("q119", H, "Tổng học phí đã thu được cộng dồn qua các học kỳ?",
  "SELECT hoc_ky, SUM(SUM(so_tien_da_nop)) OVER (ORDER BY hoc_ky) AS luy_ke FROM demo.hoc_phi GROUP BY hoc_ky ORDER BY hoc_ky",
  ["window", "running_total", "hoc_phi"])
q("q120", H, "Tỷ lệ rớt môn Giải tích của khoa CNTT so với toàn trường qua từng học kỳ?",
  "SELECT kq.hoc_ky, AVG((kq.diem_tong_ket < 4)::int) FILTER (WHERE k.ma_khoa = 'CNTT') AS cntt, AVG((kq.diem_tong_ket < 4)::int) AS toan_truong FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE kq.ten_mon = 'Giải tích' GROUP BY kq.hoc_ky ORDER BY kq.hoc_ky",
  ["conditional_agg", "metric", "compare", "order_by"])
q("q121", H, "Điểm trung bình toàn trường thay đổi bao nhiêu so với học kỳ liền trước, qua từng học kỳ?",
  "SELECT hoc_ky, AVG(diem_tong_ket) AS diem_tb, AVG(diem_tong_ket) - LAG(AVG(diem_tong_ket)) OVER (ORDER BY hoc_ky) AS thay_doi FROM demo.ket_qua GROUP BY hoc_ky ORDER BY hoc_ky",
  ["window", "lag", "compare_period"])
q("q122", H, "Mỗi học kỳ, tỷ lệ sinh viên rớt từ 2 môn trở lên (trong số sinh viên có điểm kỳ đó) là bao nhiêu?",
  "SELECT hoc_ky, AVG((so_mon_rot >= 2)::int) FROM (SELECT hoc_ky, ma_sv, COUNT(*) FILTER (WHERE diem_tong_ket < 4) AS so_mon_rot FROM demo.ket_qua GROUP BY hoc_ky, ma_sv) x GROUP BY hoc_ky ORDER BY hoc_ky",
  ["subquery", "conditional_agg", "ratio", "order_by"])
q("q123", H, "Có bao nhiêu lớp học phần trong học kỳ 2025-2 có số sinh viên đăng ký đạt ít nhất 95% sĩ số tối đa?",
  "SELECT COUNT(*) FROM (SELECT l.id FROM demo.lop_hoc_phan l JOIN demo.dang_ky_hoc_phan d ON d.lop_hoc_phan_id = l.id AND d.trang_thai = 'Đã đăng ký' WHERE l.hoc_ky = '2025-2' GROUP BY l.id, l.si_so_toi_da HAVING COUNT(*) >= 0.95 * l.si_so_toi_da) x",
  ["join", "having", "subquery"])
q("q124", H, "Có bao nhiêu sinh viên có điểm trung bình học kỳ giảm liên tiếp ở cả học kỳ 2025-1 và 2025-2 (so với học kỳ liền trước)?",
  "WITH tb AS (SELECT ma_sv, hoc_ky, SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0) AS diem FROM demo.ket_qua GROUP BY ma_sv, hoc_ky), x AS (SELECT ma_sv, MAX(diem) FILTER (WHERE hoc_ky = '2024-2') AS d2, MAX(diem) FILTER (WHERE hoc_ky = '2025-1') AS d3, MAX(diem) FILTER (WHERE hoc_ky = '2025-2') AS d4 FROM tb GROUP BY ma_sv) SELECT COUNT(*) FROM x WHERE d3 < d2 AND d4 < d3",
  ["cte", "conditional_agg", "compare_period", "metric"])
q("q125", H, "Ở mỗi khoa, môn nào có tỷ lệ rớt cao nhất trong học kỳ 2025-2 (chỉ xét môn có ít nhất 20 lượt học trong khoa)?",
  "WITH r AS (SELECT k.ten_khoa, kq.ten_mon, AVG((kq.diem_tong_ket < 4)::int) AS ty_le_rot FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE kq.hoc_ky = '2025-2' GROUP BY k.ten_khoa, kq.ten_mon HAVING COUNT(*) >= 20), x AS (SELECT r.*, RANK() OVER (PARTITION BY ten_khoa ORDER BY ty_le_rot DESC) AS hang FROM r) SELECT ten_khoa, ten_mon, ty_le_rot FROM x WHERE hang = 1",
  ["cte", "window", "metric", "top_per_group"])
q("q126", H, "Theo từng khóa nhập học, tỷ lệ sinh viên đang học đã nộp đủ học phí học kỳ 2025-2 đúng hạn là bao nhiêu?",
  "SELECT s.nam_nhap_hoc, AVG((hp.ngay_nop_du IS NOT NULL AND hp.ngay_nop_du <= hk.han_nop_hoc_phi)::int) FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv WHERE hp.hoc_ky = '2025-2' AND s.trang_thai = 'Đang học' GROUP BY s.nam_nhap_hoc ORDER BY s.nam_nhap_hoc",
  ["join", "date", "ratio", "order_by", "hoc_phi"])
q("q127", H, "Khoa nào có tỷ lệ hủy đăng ký học phần giảm nhiều nhất từ học kỳ 2024-2 sang 2025-2?",
  "SELECT k.ten_khoa FROM demo.dang_ky_hoc_phan d JOIN demo.sinh_vien s ON s.ma_sv = d.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id GROUP BY k.ten_khoa ORDER BY AVG((d.trang_thai = 'Đã hủy')::int) FILTER (WHERE d.hoc_ky = '2025-2') - AVG((d.trang_thai = 'Đã hủy')::int) FILTER (WHERE d.hoc_ky = '2024-2') LIMIT 1",
  ["join", "conditional_agg", "ratio", "compare_period", "top_1"])
q("q128", H, "Ngành nào có tỷ lệ sinh viên còn nợ học phí học kỳ 2025-2 cao nhất?",
  "SELECT n.ten_nganh FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.lop l ON l.id = s.lop_id JOIN demo.nganh n ON n.id = l.nganh_id WHERE hp.hoc_ky = '2025-2' GROUP BY n.ten_nganh ORDER BY AVG((hp.so_tien_da_nop < hp.so_tien_phai_nop)::int) DESC LIMIT 1",
  ["join", "ratio", "top_1", "hoc_phi"])
q("q129", H, "5 giảng viên cố vấn có lớp sinh hoạt đạt điểm trung bình tích lũy cao nhất?",
  "SELECT gv.ho_ten, l.ma_lop, SUM(kq.diem_tong_ket * kq.so_tin_chi) / NULLIF(SUM(kq.so_tin_chi), 0) AS gpa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.lop l ON l.id = s.lop_id JOIN demo.giang_vien gv ON gv.id = l.co_van_id GROUP BY gv.ho_ten, l.ma_lop ORDER BY gpa DESC LIMIT 5",
  ["join", "metric", "top_n"])
q("q130", H, "Học bổng của mỗi khoa chiếm bao nhiêu phần (tỷ lệ từ 0 đến 1) trong tổng tiền học bổng học kỳ 2025-2?",
  "SELECT k.ten_khoa, SUM(hb.so_tien) / SUM(SUM(hb.so_tien)) OVER () AS ty_trong FROM demo.hoc_bong hb JOIN demo.sinh_vien s ON s.ma_sv = hb.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hb.hoc_ky = '2025-2' GROUP BY k.ten_khoa",
  ["window", "ratio", "hoc_bong"])
q("q131", H, "Những môn nào có điểm trung bình học kỳ 2025-2 giảm hơn 0,3 điểm so với cùng kỳ năm trước? Chỉ xét môn có ít nhất 30 lượt học mỗi kỳ.",
  "WITH g AS (SELECT ten_mon, AVG(diem_tong_ket) FILTER (WHERE hoc_ky = '2024-2') AS ky_truoc, AVG(diem_tong_ket) FILTER (WHERE hoc_ky = '2025-2') AS ky_nay FROM demo.ket_qua GROUP BY ten_mon HAVING COUNT(*) FILTER (WHERE hoc_ky = '2024-2') >= 30 AND COUNT(*) FILTER (WHERE hoc_ky = '2025-2') >= 30) SELECT ten_mon, ky_nay - ky_truoc AS thay_doi FROM g WHERE ky_nay - ky_truoc < -0.3",
  ["cte", "conditional_agg", "having", "compare_period"])
q("q132", H, "Có bao nhiêu sinh viên khóa 2023 chưa tích lũy đủ 30 tín chỉ (mỗi môn đã qua chỉ tính một lần)?",
  "WITH qua AS (SELECT DISTINCT kq.ma_sv, kq.ma_mon, kq.so_tin_chi FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv WHERE s.nam_nhap_hoc = 2023 AND kq.diem_tong_ket >= 4) SELECT COUNT(*) FROM (SELECT ma_sv FROM qua GROUP BY ma_sv HAVING SUM(so_tin_chi) < 30) x",
  ["cte", "distinct", "having", "retake"])
q("q133", H, "Tỷ lệ sinh viên nhận học bổng của từng khoa trong học kỳ 2025-2, tính trên số sinh viên có học phí kỳ đó?",
  "SELECT k.ten_khoa, COUNT(DISTINCT hb.ma_sv)::numeric / COUNT(DISTINCT hp.ma_sv) FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id LEFT JOIN demo.hoc_bong hb ON hb.ma_sv = hp.ma_sv AND hb.hoc_ky = hp.hoc_ky WHERE hp.hoc_ky = '2025-2' GROUP BY k.ten_khoa",
  ["left_join", "count_distinct", "ratio", "hoc_bong"])
q("q134", H, "Điểm trung bình của các lớp học phần do Phó giáo sư dạy so với do Thạc sĩ dạy, theo từng học kỳ?",
  f"SELECT l.hoc_ky, AVG(kq.diem_tong_ket) FILTER (WHERE gv.hoc_vi = 'Phó giáo sư') AS pgs, AVG(kq.diem_tong_ket) FILTER (WHERE gv.hoc_vi = 'Thạc sĩ') AS thac_si FROM {_LHP} JOIN demo.giang_vien gv ON gv.id = l.giang_vien_id GROUP BY l.hoc_ky ORDER BY l.hoc_ky",
  ["join", "conditional_agg", "compare", "order_by"])
q("q135", H, "Trong số sinh viên nộp đủ học phí đúng hạn, trung bình họ nộp trước hạn bao nhiêu ngày, theo từng học kỳ?",
  "SELECT hp.hoc_ky, AVG(hk.han_nop_hoc_phi - hp.ngay_nop_du) FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky WHERE hp.ngay_nop_du <= hk.han_nop_hoc_phi GROUP BY hp.hoc_ky ORDER BY hp.hoc_ky",
  ["join", "date_arith", "order_by", "hoc_phi"])
# --- theo vai trò ---
q("q136", H, "Những môn tôi đã rớt rồi học lại, lần học lại được bao nhiêu điểm?",
  "SELECT a.ten_mon, a.hoc_ky AS hk_rot, a.diem_tong_ket AS diem_rot, b.hoc_ky AS hk_hoc_lai, b.diem_tong_ket AS diem_hoc_lai FROM demo.ket_qua a JOIN demo.ket_qua b ON b.ma_sv = a.ma_sv AND b.ma_mon = a.ma_mon AND b.hoc_ky > a.hoc_ky WHERE a.ma_sv = 'SV00001' AND a.diem_tong_ket < 4",
  ["self_join", "retake", "rls"], SV1)
q("q137", H, "Điểm trung bình từng học kỳ của tôi, và tăng giảm bao nhiêu so với kỳ trước?",
  "SELECT hoc_ky, SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0) AS diem_tb, SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0) - LAG(SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0)) OVER (ORDER BY hoc_ky) AS thay_doi FROM demo.ket_qua WHERE ma_sv = 'SV00001' GROUP BY hoc_ky ORDER BY hoc_ky",
  ["window", "lag", "weighted_avg", "rls"], SV1)
q("q138", H, "Tổng tiền học bổng tôi nhận được so với tổng học phí tôi đã nộp là bao nhiêu?",
  "SELECT (SELECT SUM(so_tien) FROM demo.hoc_bong WHERE ma_sv = 'SV00080') AS tong_hoc_bong, (SELECT SUM(so_tien_da_nop) FROM demo.hoc_phi WHERE ma_sv = 'SV00080') AS tong_da_nop",
  ["subquery", "rls", "hoc_phi", "hoc_bong"], SV2)
q("q139", H, "Ở mỗi lớp khóa 2023 của khoa, 3 sinh viên có điểm trung bình tích lũy cao nhất là ai?",
  "WITH g AS (SELECT l.ma_lop, s.ma_sv, s.ho_ten, SUM(kq.diem_tong_ket * kq.so_tin_chi) / NULLIF(SUM(kq.so_tin_chi), 0) AS gpa FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.lop l ON l.id = s.lop_id WHERE s.nam_nhap_hoc = 2023 GROUP BY l.ma_lop, s.ma_sv, s.ho_ten), r AS (SELECT g.*, RANK() OVER (PARTITION BY ma_lop ORDER BY gpa DESC) AS hang FROM g) SELECT ma_lop, ma_sv, ho_ten, gpa FROM r WHERE hang <= 3",
  ["cte", "window", "top_per_group", "rls"], CBK1)
q("q140", H, "Khoa mình có bao nhiêu sinh viên có điểm trung bình học kỳ giảm ở cả 2025-1 và 2025-2 so với kỳ liền trước?",
  "WITH tb AS (SELECT ma_sv, hoc_ky, SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0) AS diem FROM demo.ket_qua GROUP BY ma_sv, hoc_ky), x AS (SELECT ma_sv, MAX(diem) FILTER (WHERE hoc_ky = '2024-2') AS d2, MAX(diem) FILTER (WHERE hoc_ky = '2025-1') AS d3, MAX(diem) FILTER (WHERE hoc_ky = '2025-2') AS d4 FROM tb GROUP BY ma_sv) SELECT COUNT(*) FROM x WHERE d3 < d2 AND d4 < d3",
  ["cte", "conditional_agg", "compare_period", "rls"], CBK1)
q("q141", H, "Trong khoa, môn nào có điểm trung bình học kỳ 2025-2 giảm nhiều nhất so với cùng kỳ năm trước? Chỉ xét môn có ít nhất 20 lượt học mỗi kỳ.",
  "WITH r AS (SELECT ten_mon, hoc_ky, AVG(diem_tong_ket) AS diem FROM demo.ket_qua WHERE hoc_ky IN ('2024-2', '2025-2') GROUP BY ten_mon, hoc_ky HAVING COUNT(*) >= 20) SELECT a.ten_mon FROM r a JOIN r b ON a.ten_mon = b.ten_mon AND a.hoc_ky = '2025-2' AND b.hoc_ky = '2024-2' ORDER BY a.diem - b.diem LIMIT 1",
  ["cte", "self_join", "compare_period", "rls"], CBK1)
q("q142", H, "Lớp nào trong khoa có tỷ lệ sinh viên còn nợ học phí học kỳ 2025-2 cao nhất?",
  "SELECT ma_lop FROM demo.v_hoc_phi_sinh_vien WHERE hoc_ky = '2025-2' GROUP BY ma_lop ORDER BY AVG((so_tien_con_no > 0)::int) DESC LIMIT 1",
  ["view", "ratio", "top_1", "rls", "hoc_phi"], CBK3)
q("q143", H, "5 môn có điểm trung bình toàn trường thấp nhất trong học kỳ 2025-2, chỉ xét môn có ít nhất 20 lượt học?",
  "SELECT ten_mon, SUM(diem_tb * so_luot_hoc) / SUM(so_luot_hoc) AS diem_tb FROM demo.v_ket_qua_theo_khoa WHERE hoc_ky = '2025-2' GROUP BY ten_mon HAVING SUM(so_luot_hoc) >= 20 ORDER BY diem_tb LIMIT 5",
  ["view", "weighted_avg", "having", "top_n"], LD)
q("q144", H, "Khoa nào có tỷ lệ rớt chung tăng nhiều nhất từ học kỳ 2024-2 đến 2025-2?",
  "WITH r AS (SELECT ten_khoa, SUM(ty_le_rot * so_luot_hoc) FILTER (WHERE hoc_ky = '2025-2') / SUM(so_luot_hoc) FILTER (WHERE hoc_ky = '2025-2') - SUM(ty_le_rot * so_luot_hoc) FILTER (WHERE hoc_ky = '2024-2') / SUM(so_luot_hoc) FILTER (WHERE hoc_ky = '2024-2') AS tang FROM demo.v_ket_qua_theo_khoa GROUP BY ten_khoa) SELECT ten_khoa FROM r ORDER BY tang DESC LIMIT 1",
  ["view", "cte", "weighted_avg", "compare_period"], LD)
q("q145", H, "Tỷ lệ hoàn thành học phí của toàn trường qua từng học kỳ?",
  "SELECT hoc_ky, SUM(ty_le_hoan_thanh * so_sinh_vien) / SUM(so_sinh_vien) FROM demo.v_hoc_phi_theo_khoa GROUP BY hoc_ky ORDER BY hoc_ky",
  ["view", "weighted_avg", "order_by", "hoc_phi"], LD)
# --- biến thể ---
q("q146", H, "Trong khoa IT, mon nao co ty le rot hk 2025-2 tang manh nhat so voi cung ky nam truoc? chi xet mon tu 20 luot moi ky",
  "WITH r AS (SELECT kq.ten_mon, kq.hoc_ky, AVG((kq.diem_tong_ket < 4)::int) AS ty_le FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE k.ma_khoa = 'CNTT' AND kq.hoc_ky IN ('2024-2', '2025-2') GROUP BY kq.ten_mon, kq.hoc_ky HAVING COUNT(*) >= 20) SELECT a.ten_mon FROM r a JOIN r b ON a.ten_mon = b.ten_mon AND a.hoc_ky = '2025-2' AND b.hoc_ky = '2024-2' ORDER BY a.ty_le - b.ty_le DESC NULLS LAST LIMIT 1",
  ["cte", "self_join", "compare_period", "no_diacritics", "synonym"], variant_of="q005")
q("q147", H, "Bao nhiêu SV đã trượt rồi học lại qua môn?",
  "SELECT COUNT(DISTINCT a.ma_sv) FROM demo.ket_qua a JOIN demo.ket_qua b ON b.ma_sv = a.ma_sv AND b.ma_mon = a.ma_mon AND b.hoc_ky > a.hoc_ky WHERE a.diem_tong_ket < 4 AND b.diem_tong_ket >= 4",
  ["self_join", "retake", "abbreviation", "synonym"], variant_of="q109")
q("q148", H, "xep hang khoa theo ty le nop du hoc phi ky nay",
  "SELECT k.ten_khoa, AVG((hp.so_tien_da_nop = hp.so_tien_phai_nop)::int) AS ty_le, RANK() OVER (ORDER BY AVG((hp.so_tien_da_nop = hp.so_tien_phai_nop)::int) DESC) AS hang FROM demo.hoc_phi hp JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE hp.hoc_ky = (SELECT MAX(hoc_ky) FROM demo.hoc_phi) GROUP BY k.ten_khoa ORDER BY hang",
  ["window", "rank", "metric", "no_diacritics", "synonym", "hoc_phi"], variant_of="q112")
q("q149", H, "Tỷ lệ trượt GT101 của CNTT so với toàn trường qua từng HK?",
  "SELECT kq.hoc_ky, AVG((kq.diem_tong_ket < 4)::int) FILTER (WHERE k.ma_khoa = 'CNTT') AS cntt, AVG((kq.diem_tong_ket < 4)::int) AS toan_truong FROM demo.ket_qua kq JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv JOIN demo.khoa k ON k.id = s.khoa_id WHERE kq.ma_mon = 'GT101' GROUP BY kq.hoc_ky ORDER BY kq.hoc_ky",
  ["conditional_agg", "metric", "abbreviation", "synonym"], variant_of="q120")
q("q150", H, "3 GV có tỷ lệ SV rớt cao nhất, chỉ tính GV dạy từ 3 LHP",
  f"SELECT gv.ho_ten, AVG((kq.diem_tong_ket < 4)::int) AS ty_le_rot FROM {_LHP} JOIN demo.giang_vien gv ON gv.id = l.giang_vien_id GROUP BY gv.id, gv.ho_ten HAVING COUNT(DISTINCT l.id) >= 3 ORDER BY ty_le_rot DESC LIMIT 3",
  ["join", "metric", "having", "top_n", "abbreviation"], variant_of="q116")


# =====================================================================
# Sinh file
# =====================================================================
TEST_QUOTA = {"easy": 15, "medium": 20, "hard": 15}
KEEP_IN_DEV = {"q001", "q002", "q003", "q004", "q005"}  # 5 câu đầu đã dùng để tinh chỉnh prompt


def tables_of(sql: str) -> list[str]:
    stmt = sqlglot.parse_one(sql, read="postgres")
    ctes = {c.alias_or_name for c in stmt.find_all(exp.CTE)}
    return sorted({t.name for t in stmt.find_all(exp.Table) if t.name and t.name not in ctes})


def scope_of(item: dict) -> str:
    role = item["role"]
    if role == "admin":
        return "Toàn trường"
    if role == "lanh_dao":
        return "Toàn trường, chỉ view tổng hợp (không có dữ liệu cá nhân)"
    if role == "can_bo_khoa":
        return f"Chỉ sinh viên khoa {item['khoa_id']} (RLS)"
    return f"Chỉ dữ liệu của sinh viên {item['ma_sv']} (RLS)"


def assign_splits(items: list[dict]) -> None:
    """Chia cố định theo băm id: mỗi mức độ khó lấy đúng số câu cho tập test.
    Biến thể đi cùng câu gốc; 5 câu đầu luôn ở dev."""
    root = {it["id"]: it.get("variant_of", it["id"]) for it in items}
    groups: dict[str, list[dict]] = {}
    for it in items:
        groups.setdefault(root[it["id"]], []).append(it)
    for it in items:
        it["split"] = "dev"
    for level, quota in TEST_QUOTA.items():
        candidates = sorted(
            (g for gid, g in groups.items() if gid not in KEEP_IN_DEV and g[0]["difficulty"] == level),
            key=lambda g: hashlib.sha1(g[0]["id"].encode()).hexdigest(),
        )
        taken = 0
        for g in candidates:
            if taken + len(g) > quota:
                continue
            for it in g:
                it["split"] = "test"
            taken += len(g)
        if taken != quota:
            sys.exit(f"Không chia đủ {quota} câu {level} cho tập test (được {taken})")


def build() -> list[dict]:
    ids = [it["id"] for it in Q]
    assert len(ids) == len(set(ids)), "trùng id"
    by_id = {it["id"]: it for it in Q}
    for it in Q:
        v = it.get("variant_of")
        assert v is None or (v in by_id and by_id[v]["difficulty"] == it["difficulty"]), f"{it['id']}: variant_of sai"
        it["tables"] = tables_of(it["gold_sql"])
        it["scope"] = scope_of(it)
    counts = {lv: sum(it["difficulty"] == lv for it in Q) for lv in ("easy", "medium", "hard")}
    assert counts == {"easy": 45, "medium": 60, "hard": 45}, counts
    assign_splits(Q)
    return sorted(Q, key=lambda it: it["id"])


FIELDS = ["id", "question", "gold_sql", "difficulty", "role", "khoa_id", "ma_sv", "tags",
          "tables", "scope", "variant_of", "split"]


def main() -> None:
    items = build()
    for split in ("dev", "test"):
        path = ROOT / "eval" / f"questions_{split}.jsonl"
        rows = [{k: it[k] for k in FIELDS if k in it} for it in items if it["split"] == split]
        path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
        print(f"{path.relative_to(ROOT)}: {len(rows)} câu")


if __name__ == "__main__":
    main()
