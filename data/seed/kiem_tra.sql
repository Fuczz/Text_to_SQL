-- =====================================================================
-- kiem_tra.sql — kiểm tra dữ liệu schema demo sau khi chạy 003 + seed.py (NV3.01)
-- Chạy trong Supabase SQL Editor hoặc psql. Chỉ có SELECT, không sửa dữ liệu.
-- =====================================================================

-- PHẦN 1. Tính nhất quán: mọi dòng ở cột so_dong_loi phải bằng 0.
-- (Khóa ngoại và CHECK trong migration đã chặn phần lớn lỗi; đây là các quy tắc khóa ngoại không diễn đạt được.)
SELECT 'Kết quả gắn với lượt đăng ký đã hủy' AS quy_tac, count(*) AS so_dong_loi
FROM demo.ket_qua kq JOIN demo.dang_ky_hoc_phan dk ON dk.id = kq.dang_ky_id
WHERE dk.trang_thai = 'Đã hủy'
UNION ALL
SELECT 'Đăng ký còn hiệu lực nhưng thiếu kết quả (mọi học kỳ đã kết thúc)', count(*)
FROM demo.dang_ky_hoc_phan dk
WHERE dk.trang_thai = 'Đã đăng ký' AND NOT EXISTS (SELECT 1 FROM demo.ket_qua kq WHERE kq.dang_ky_id = dk.id)
UNION ALL
SELECT 'Giảng viên dạy môn không thuộc khoa mình', count(*)
FROM demo.lop_hoc_phan lhp
JOIN demo.mon_hoc mh ON mh.ma_mon = lhp.ma_mon
JOIN demo.giang_vien gv ON gv.id = lhp.giang_vien_id
WHERE gv.khoa_id <> mh.khoa_id
UNION ALL
SELECT 'Lớp học phần vượt sĩ số tối đa', count(*)
FROM (SELECT lhp.id FROM demo.lop_hoc_phan lhp JOIN demo.dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = lhp.id
      GROUP BY lhp.id, lhp.si_so_toi_da HAVING count(*) > lhp.si_so_toi_da) t
UNION ALL
SELECT 'Đăng ký trước khi nhập học (học kỳ 2 năm nhập học là kỳ đầu tiên)', count(*)
FROM demo.dang_ky_hoc_phan dk
JOIN demo.sinh_vien s ON s.ma_sv = dk.ma_sv
JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = dk.hoc_ky
WHERE (hk.nam, hk.ky) < (s.nam_nhap_hoc, 2)
UNION ALL
SELECT 'Học lại môn đã đậu ở học kỳ trước', count(*)
FROM demo.ket_qua a JOIN demo.ket_qua b
  ON b.ma_sv = a.ma_sv AND b.ma_mon = a.ma_mon AND b.hoc_ky > a.hoc_ky
WHERE a.diem_tong_ket >= 4
UNION ALL
SELECT 'Học phí: số tín chỉ khác tổng tín chỉ đăng ký còn hiệu lực', count(*)
FROM demo.hoc_phi hp
WHERE hp.so_tin_chi <> (SELECT coalesce(sum(mh.so_tin_chi), 0)
                        FROM demo.dang_ky_hoc_phan dk JOIN demo.mon_hoc mh ON mh.ma_mon = dk.ma_mon
                        WHERE dk.ma_sv = hp.ma_sv AND dk.hoc_ky = hp.hoc_ky AND dk.trang_thai = 'Đã đăng ký')
UNION ALL
SELECT 'Học phí: số tiền khác tín chỉ × đơn giá của ngành', count(*)
FROM demo.hoc_phi hp
JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv
JOIN demo.lop l ON l.id = s.lop_id
JOIN demo.nganh n ON n.id = l.nganh_id
WHERE hp.so_tien_phai_nop <> hp.so_tin_chi * n.don_gia_tin_chi
UNION ALL
SELECT 'Có đăng ký trong kỳ nhưng thiếu dòng học phí', count(*)
FROM (SELECT DISTINCT ma_sv, hoc_ky FROM demo.dang_ky_hoc_phan WHERE trang_thai = 'Đã đăng ký') dk
WHERE NOT EXISTS (SELECT 1 FROM demo.hoc_phi hp WHERE hp.ma_sv = dk.ma_sv AND hp.hoc_ky = dk.hoc_ky)
UNION ALL
SELECT 'Ngày nộp đủ học phí nằm ngoài học kỳ', count(*)
FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky
WHERE hp.ngay_nop_du NOT BETWEEN hk.ngay_bat_dau AND hk.ngay_ket_thuc
UNION ALL
SELECT 'Học bổng khuyến khích không đạt tiêu chí (≥ 6 TC, không rớt, ĐTB ≥ 8)', count(*)
FROM demo.hoc_bong hb
JOIN LATERAL (SELECT sum(so_tin_chi) AS tc, min(diem_tong_ket) AS thap_nhat,
                     sum(diem_tong_ket * so_tin_chi) / sum(so_tin_chi) AS dtb
              FROM demo.ket_qua WHERE ma_sv = hb.ma_sv AND hoc_ky = hb.hoc_ky) k ON true
WHERE hb.loai = 'Khuyến khích học tập'
  AND (k.tc IS NULL OR k.tc < 6 OR k.thap_nhat < 4 OR k.dtb < 8
       OR (hb.xep_loai = 'Xuất sắc') <> (k.dtb >= 9))
UNION ALL
SELECT 'Tốt nghiệp nhưng vẫn còn môn chưa đậu', count(*)
FROM demo.sinh_vien s
WHERE s.trang_thai = 'Tốt nghiệp'
  AND EXISTS (SELECT 1 FROM demo.ket_qua kq WHERE kq.ma_sv = s.ma_sv GROUP BY kq.ma_mon
              HAVING max(kq.diem_tong_ket) < 4)
UNION ALL
SELECT 'Tốt nghiệp / bảo lưu / thôi học mà vẫn học ở học kỳ mới nhất', count(*)
FROM demo.sinh_vien s
WHERE s.trang_thai <> 'Đang học'
  AND EXISTS (SELECT 1 FROM demo.dang_ky_hoc_phan dk
              WHERE dk.ma_sv = s.ma_sv AND dk.hoc_ky = (SELECT max(ma_hoc_ky) FROM demo.hoc_ky));

-- PHẦN 2. Truy vấn nghiệp vụ kiểm chứng (đọc kết quả để xem dữ liệu có hợp lý không)

-- 2.1 Số sinh viên theo khoa và trạng thái
SELECT k.ten_khoa, s.trang_thai, count(*) AS so_sinh_vien
FROM demo.sinh_vien s JOIN demo.khoa k ON k.id = s.khoa_id
GROUP BY k.ten_khoa, s.trang_thai ORDER BY k.ten_khoa, s.trang_thai;

-- 2.2 Điểm trung bình có trọng số tín chỉ theo khoa, học kỳ 2025-2
SELECT k.ten_khoa,
       round(sum(kq.diem_tong_ket * kq.so_tin_chi) / sum(kq.so_tin_chi), 2) AS diem_tb_trong_so
FROM demo.ket_qua kq
JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv
JOIN demo.khoa k ON k.id = s.khoa_id
WHERE kq.hoc_ky = '2025-2'
GROUP BY k.ten_khoa ORDER BY diem_tb_trong_so DESC;

-- 2.3 Câu chuyện 1: tỷ lệ rớt Giải tích theo khoa và học kỳ (CNTT 2025-2 phải nổi bật)
SELECT ten_khoa, hoc_ky, so_luot_hoc, ty_le_rot
FROM demo.v_ket_qua_theo_khoa
WHERE ten_mon = 'Giải tích' ORDER BY hoc_ky, ty_le_rot DESC;

-- 2.4 Số lượt đăng ký học phần và lượt hủy theo học kỳ
SELECT hoc_ky,
       count(*) FILTER (WHERE trang_thai = 'Đã đăng ký') AS so_dang_ky,
       count(*) FILTER (WHERE trang_thai = 'Đã hủy')     AS so_huy,
       count(DISTINCT lop_hoc_phan_id)                    AS so_lop_hoc_phan
FROM demo.dang_ky_hoc_phan GROUP BY hoc_ky ORDER BY hoc_ky;

-- 2.5 Câu chuyện 2: học phí theo khoa (2025-2 phải có tỷ lệ hoàn thành thấp hơn)
SELECT hoc_ky, ten_khoa, so_sinh_vien, tong_con_no, ty_le_hoan_thanh, ty_le_tre_han
FROM demo.v_hoc_phi_theo_khoa ORDER BY hoc_ky, ten_khoa;

-- 2.6 Câu chuyện 2: số sinh viên nộp đủ theo số ngày trước hạn (dồn vào tuần cuối)
SELECT CASE WHEN hp.ngay_nop_du > hk.han_nop_hoc_phi THEN 'Trễ hạn'
            WHEN hk.han_nop_hoc_phi - hp.ngay_nop_du <= 7 THEN 'Tuần cuối trước hạn'
            ELSE 'Sớm hơn' END AS thoi_diem_nop,
       count(*) AS so_luot
FROM demo.hoc_phi hp JOIN demo.hoc_ky hk ON hk.ma_hoc_ky = hp.hoc_ky
WHERE hp.ngay_nop_du IS NOT NULL
GROUP BY 1 ORDER BY 2 DESC;

-- 2.7 Câu chuyện 3: lớp học phần có điểm trung bình lệch xa nhất so với các lớp cùng môn cùng kỳ
SELECT lhp.ma_lhp, round(avg(kq.diem_tong_ket), 2) AS diem_tb_lop,
       round(avg(avg(kq.diem_tong_ket)) OVER (PARTITION BY lhp.ma_mon, lhp.hoc_ky), 2) AS diem_tb_cac_lop
FROM demo.ket_qua kq
JOIN demo.dang_ky_hoc_phan dk ON dk.id = kq.dang_ky_id
JOIN demo.lop_hoc_phan lhp ON lhp.id = dk.lop_hoc_phan_id
GROUP BY lhp.ma_lhp, lhp.ma_mon, lhp.hoc_ky
ORDER BY abs(avg(kq.diem_tong_ket) - avg(avg(kq.diem_tong_ket)) OVER (PARTITION BY lhp.ma_mon, lhp.hoc_ky)) DESC
LIMIT 5;

-- 2.8 Học bổng theo khoa và học kỳ
SELECT hoc_ky, ten_khoa, loai, so_suat, tong_tien
FROM demo.v_hoc_bong_theo_khoa ORDER BY hoc_ky, ten_khoa, loai;
