-- =====================================================================
-- kiem_tra.sql — kiểm tra dữ liệu chợ TMĐT sau khi chạy migration 002, 003 + seed.py
-- Chạy trong Supabase SQL Editor hoặc psql. Chỉ có SELECT, không sửa dữ liệu.
-- =====================================================================

-- PHẦN 1. Tính nhất quán: mọi dòng ở cột so_dong_loi phải bằng 0.
-- (Khóa ngoại và CHECK trong migration đã chặn phần lớn lỗi; đây là các quy tắc không diễn đạt được bằng ràng buộc.)
SELECT 'Tiền hàng của đơn khác tổng chi tiết' AS quy_tac, count(*) AS so_dong_loi
FROM demo.don_hang d
JOIN (SELECT don_hang_id, sum(thanh_tien) AS tong FROM demo.chi_tiet_don_hang GROUP BY don_hang_id) ct
  ON ct.don_hang_id = d.id
WHERE ct.tong <> d.tien_hang
UNION ALL
SELECT 'Đơn không có sản phẩm nào', count(*)
FROM demo.don_hang d WHERE NOT EXISTS (SELECT 1 FROM demo.chi_tiet_don_hang ct WHERE ct.don_hang_id = d.id)
UNION ALL
SELECT 'Sản phẩm trong đơn không thuộc cửa hàng của đơn', count(*)
FROM demo.chi_tiet_don_hang ct
JOIN demo.don_hang d  ON d.id = ct.don_hang_id
JOIN demo.san_pham sp ON sp.id = ct.san_pham_id
WHERE sp.cua_hang_id <> d.cua_hang_id
UNION ALL
SELECT 'Khách đặt đơn trước ngày đăng ký', count(*)
FROM demo.don_hang d JOIN demo.khach_hang k ON k.ma_kh = d.ma_kh
WHERE d.ngay_dat::date < k.ngay_dang_ky
UNION ALL
SELECT 'Voucher dùng ngoài thời gian hiệu lực hoặc sai cửa hàng', count(*)
FROM demo.don_hang d JOIN demo.ma_giam_gia v ON v.id = d.ma_giam_gia_id
WHERE d.ngay_dat::date NOT BETWEEN v.ngay_bat_dau AND v.ngay_ket_thuc
   OR (v.cua_hang_id IS NOT NULL AND v.cua_hang_id <> d.cua_hang_id)
UNION ALL
SELECT 'Đơn đã giao hoặc trả hàng mà chưa có ngày giao', count(*)
FROM demo.don_hang d LEFT JOIN demo.van_chuyen vc ON vc.don_hang_id = d.id
WHERE d.trang_thai IN ('Đã giao', 'Trả hàng') AND vc.ngay_giao_thuc_te IS NULL
UNION ALL
SELECT 'Đơn bị hủy nhưng vẫn có vận chuyển', count(*)
FROM demo.don_hang d JOIN demo.van_chuyen vc ON vc.don_hang_id = d.id
WHERE d.trang_thai = 'Đã hủy'
UNION ALL
SELECT 'Đơn đã giao mà tổng tiền thanh toán khác tong_thanh_toan', count(*)
FROM demo.don_hang d
JOIN (SELECT don_hang_id, sum(so_tien) AS tong FROM demo.thanh_toan GROUP BY don_hang_id) t ON t.don_hang_id = d.id
WHERE d.trang_thai = 'Đã giao' AND t.tong <> d.tong_thanh_toan
UNION ALL
SELECT 'Đánh giá của đơn chưa giao, sai khách hoặc sản phẩm không có trong đơn', count(*)
FROM demo.danh_gia dg
JOIN demo.don_hang d ON d.id = dg.don_hang_id
WHERE d.trang_thai NOT IN ('Đã giao', 'Trả hàng') OR d.ma_kh <> dg.ma_kh
   OR NOT EXISTS (SELECT 1 FROM demo.chi_tiet_don_hang ct WHERE ct.don_hang_id = d.id AND ct.san_pham_id = dg.san_pham_id);

-- PHẦN 2. Xem nhanh dữ liệu và các câu chuyện cài sẵn ------------------------------
-- Số dòng mỗi bảng
SELECT 'danh_muc' AS bang, count(*) FROM demo.danh_muc UNION ALL
SELECT 'cua_hang', count(*) FROM demo.cua_hang UNION ALL
SELECT 'san_pham', count(*) FROM demo.san_pham UNION ALL
SELECT 'khach_hang', count(*) FROM demo.khach_hang UNION ALL
SELECT 'don_hang', count(*) FROM demo.don_hang UNION ALL
SELECT 'chi_tiet_don_hang', count(*) FROM demo.chi_tiet_don_hang UNION ALL
SELECT 'danh_gia', count(*) FROM demo.danh_gia;

-- 1. Ngày hội 11/11 tăng vọt số đơn
SELECT ngay_dat::date AS ngay, count(*) AS so_don FROM demo.don_hang
WHERE ngay_dat::date BETWEEN '2025-11-09' AND '2025-11-13' GROUP BY 1 ORDER BY 1;

-- 2. Cửa hàng 3 hủy đơn bất thường quý 2/2026
SELECT to_char(ngay_dat, 'YYYY-"Q"Q') AS quy, round(avg((trang_thai = 'Đã hủy')::int), 3) AS ty_le_huy
FROM demo.don_hang WHERE cua_hang_id = 3 GROUP BY 1 ORDER BY 1;

-- 3. Sản phẩm SP00001 bị đánh giá thấp
SELECT * FROM demo.v_danh_gia_san_pham WHERE so_danh_gia >= 50 ORDER BY so_sao_tb LIMIT 3;

-- 4. "Tốc Hành 24h" giao trễ trong tháng 1-2/2026
SELECT don_vi_van_chuyen, thang_gui, round(avg(tre_han::int), 2) AS ty_le_tre
FROM demo.v_giao_hang WHERE thang_gui BETWEEN '2025-12' AND '2026-03' AND ngay_giao_thuc_te IS NOT NULL
GROUP BY 1, 2 ORDER BY 1, 2;

-- 5. Xu hướng danh mục và 6. phương thức thanh toán theo năm
SELECT left(thang, 4) AS nam, danh_muc_cap_1, sum(so_luong_ban) AS so_luong
FROM demo.v_doanh_thu_theo_danh_muc GROUP BY 1, 2 ORDER BY 2, 1;
SELECT extract(year FROM ngay_dat) AS nam, phuong_thuc_thanh_toan, count(*) AS so_don
FROM demo.don_hang GROUP BY 1, 2 ORDER BY 1, 2;
