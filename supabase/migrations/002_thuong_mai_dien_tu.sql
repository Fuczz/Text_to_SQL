-- =====================================================================
-- 002_thuong_mai_dien_tu.sql — schema demo cho chợ thương mại điện tử nhiều người bán
-- Chạy SAU 001_setup.sql, bằng user postgres (Supabase → SQL Editor).
--
-- Thay hoàn toàn dữ liệu đào tạo cũ (002_demo_schema.sql, 003_mo_rong_csdl.sql đã bỏ).
-- CẢNH BÁO: file này XÓA và tạo lại toàn bộ schema demo (chỉ chứa dữ liệu mẫu).
-- Sau khi chạy, nạp dữ liệu:  python data/seed/seed.py
-- Thiết kế và ERD: docs/CSDL_thuong_mai_dien_tu.md
--
-- Vai trò (app.profiles.role) và ngữ cảnh RLS backend đặt bằng set_config:
--   admin       xem tất cả
--   quan_ly     xem tất cả ở mức CSDL; Semantic Layer chỉ cho bảng danh mục + view tổng hợp
--   nguoi_ban   app.cua_hang_id → chỉ đơn hàng, chi tiết, thanh toán, vận chuyển, đánh giá của cửa hàng mình
--   khach_hang  app.ma_kh       → chỉ hồ sơ và đơn hàng của chính mình
-- =====================================================================

BEGIN;

-- 0. Hồ sơ người dùng: đổi vai trò đào tạo sang vai trò TMĐT (chạy lại nhiều lần vẫn an toàn) ----
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'app' AND table_name = 'profiles' AND column_name = 'khoa_id') THEN
    ALTER TABLE app.profiles RENAME COLUMN khoa_id TO cua_hang_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'app' AND table_name = 'profiles' AND column_name = 'ma_sv') THEN
    ALTER TABLE app.profiles RENAME COLUMN ma_sv TO ma_kh;
  END IF;
END $$;

ALTER TABLE app.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
UPDATE app.profiles SET role = CASE role
  WHEN 'lanh_dao'    THEN 'quan_ly'
  WHEN 'can_bo_khoa' THEN 'nguoi_ban'
  WHEN 'sinh_vien'   THEN 'khach_hang'
  ELSE role END;
-- Mã sinh viên cũ không có trong dữ liệu mới: SV00001 → KH000001.
UPDATE app.profiles SET ma_kh = 'KH' || lpad(substr(ma_kh, 3), 6, '0') WHERE ma_kh ~ '^SV[0-9]+$';
ALTER TABLE app.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'quan_ly', 'nguoi_ban', 'khach_hang')),
  ALTER COLUMN role SET DEFAULT 'khach_hang';

-- 1. Làm mới schema demo ------------------------------------------------------
DROP SCHEMA IF EXISTS demo CASCADE;
CREATE SCHEMA demo;
REVOKE ALL ON SCHEMA demo FROM anon, authenticated;

-- 2. Danh mục, cửa hàng, sản phẩm ----------------------------------------------
CREATE TABLE demo.danh_muc (
  id              int  PRIMARY KEY,
  ten_danh_muc    text NOT NULL UNIQUE,
  danh_muc_cha_id int  REFERENCES demo.danh_muc (id)   -- NULL = danh mục cấp 1
);

CREATE TABLE demo.cua_hang (
  id             int  PRIMARY KEY,
  ma_cua_hang    text NOT NULL UNIQUE,
  ten_cua_hang   text NOT NULL UNIQUE,
  tinh_thanh     text NOT NULL,
  loai           text NOT NULL CHECK (loai IN ('Mall', 'Thường')),
  ngay_tham_gia  date NOT NULL
);

CREATE TABLE demo.san_pham (
  id            int  PRIMARY KEY,
  ma_sp         text NOT NULL UNIQUE,
  ten_san_pham  text NOT NULL,
  danh_muc_id   int  NOT NULL REFERENCES demo.danh_muc (id),
  cua_hang_id   int  NOT NULL REFERENCES demo.cua_hang (id),
  gia_niem_yet  numeric(12, 0) NOT NULL CHECK (gia_niem_yet > 0),   -- VNĐ
  ton_kho       int  NOT NULL CHECK (ton_kho >= 0),
  ngay_dang     date NOT NULL,
  trang_thai    text NOT NULL CHECK (trang_thai IN ('Đang bán', 'Ngừng bán'))
);
CREATE INDEX san_pham_danh_muc_idx ON demo.san_pham (danh_muc_id);
CREATE INDEX san_pham_cua_hang_idx ON demo.san_pham (cua_hang_id);

-- 3. Khách hàng (dữ liệu cá nhân giả: email miền .example) ---------------------
CREATE TABLE demo.khach_hang (
  ma_kh            text PRIMARY KEY,                -- KH000001
  ho_ten           text NOT NULL,
  email            text NOT NULL UNIQUE,
  so_dien_thoai    text NOT NULL,
  gioi_tinh        text NOT NULL CHECK (gioi_tinh IN ('Nam', 'Nữ')),
  ngay_sinh        date NOT NULL,
  tinh_thanh       text NOT NULL,
  ngay_dang_ky     date NOT NULL,
  hang_thanh_vien  text NOT NULL CHECK (hang_thanh_vien IN ('Đồng', 'Bạc', 'Vàng', 'Kim cương'))
);

-- 4. Mã giảm giá: cua_hang_id NULL = sàn phát hành ------------------------------
CREATE TABLE demo.ma_giam_gia (
  id                     int  PRIMARY KEY,
  ma_code                text NOT NULL UNIQUE,
  loai                   text NOT NULL CHECK (loai IN ('Phần trăm', 'Số tiền')),
  gia_tri                numeric(12, 0) NOT NULL CHECK (gia_tri > 0),    -- % hoặc VNĐ
  giam_toi_da            numeric(12, 0),                                -- chỉ cho loại Phần trăm
  don_toi_thieu          numeric(12, 0) NOT NULL DEFAULT 0,
  ngay_bat_dau           date NOT NULL,
  ngay_ket_thuc          date NOT NULL,
  cua_hang_id            int  REFERENCES demo.cua_hang (id),
  CHECK (ngay_ket_thuc >= ngay_bat_dau)
);

-- 5. Đơn hàng: mỗi đơn thuộc đúng một cửa hàng ---------------------------------
CREATE TABLE demo.don_hang (
  id                      bigint PRIMARY KEY,
  ma_don                  text NOT NULL UNIQUE,
  ma_kh                   text NOT NULL REFERENCES demo.khach_hang (ma_kh),
  cua_hang_id             int  NOT NULL REFERENCES demo.cua_hang (id),
  ngay_dat                timestamp NOT NULL,
  trang_thai              text NOT NULL CHECK (trang_thai IN ('Chờ xác nhận', 'Đang giao', 'Đã giao', 'Đã hủy', 'Trả hàng')),
  ly_do_huy               text,
  phuong_thuc_thanh_toan  text NOT NULL CHECK (phuong_thuc_thanh_toan IN ('COD', 'Ví điện tử', 'Thẻ', 'Chuyển khoản')),
  kenh                    text NOT NULL CHECK (kenh IN ('App', 'Web')),
  ma_giam_gia_id          int  REFERENCES demo.ma_giam_gia (id),
  tien_hang               numeric(14, 0) NOT NULL CHECK (tien_hang >= 0),
  giam_gia                numeric(14, 0) NOT NULL DEFAULT 0 CHECK (giam_gia >= 0),
  phi_van_chuyen          numeric(12, 0) NOT NULL DEFAULT 0 CHECK (phi_van_chuyen >= 0),
  tong_thanh_toan         numeric(14, 0) NOT NULL,     -- = tien_hang - giam_gia + phi_van_chuyen
  tinh_thanh_giao         text NOT NULL,
  CHECK (tong_thanh_toan = tien_hang - giam_gia + phi_van_chuyen)
);
CREATE INDEX don_hang_ma_kh_idx    ON demo.don_hang (ma_kh);
CREATE INDEX don_hang_cua_hang_idx ON demo.don_hang (cua_hang_id, ngay_dat);
CREATE INDEX don_hang_ngay_dat_idx ON demo.don_hang (ngay_dat);

CREATE TABLE demo.chi_tiet_don_hang (
  id           bigint PRIMARY KEY,
  don_hang_id  bigint NOT NULL REFERENCES demo.don_hang (id),
  san_pham_id  int    NOT NULL REFERENCES demo.san_pham (id),
  so_luong     int    NOT NULL CHECK (so_luong > 0),
  don_gia      numeric(12, 0) NOT NULL CHECK (don_gia > 0),    -- giá lúc mua
  thanh_tien   numeric(14, 0) NOT NULL,
  CHECK (thanh_tien = so_luong * don_gia),
  UNIQUE (don_hang_id, san_pham_id)
);
CREATE INDEX chi_tiet_san_pham_idx ON demo.chi_tiet_don_hang (san_pham_id);

CREATE TABLE demo.thanh_toan (
  id               bigint PRIMARY KEY,
  don_hang_id      bigint NOT NULL REFERENCES demo.don_hang (id),
  ngay_thanh_toan  timestamp NOT NULL,
  so_tien          numeric(14, 0) NOT NULL,                    -- âm = hoàn tiền
  phuong_thuc      text NOT NULL CHECK (phuong_thuc IN ('COD', 'Ví điện tử', 'Thẻ', 'Chuyển khoản')),
  loai             text NOT NULL CHECK (loai IN ('Thanh toán', 'Hoàn tiền'))
);
CREATE INDEX thanh_toan_don_hang_idx ON demo.thanh_toan (don_hang_id);

CREATE TABLE demo.van_chuyen (
  don_hang_id         bigint PRIMARY KEY REFERENCES demo.don_hang (id),
  don_vi_van_chuyen   text NOT NULL,
  ngay_gui            date NOT NULL,
  ngay_giao_du_kien   date NOT NULL,
  ngay_giao_thuc_te   date,                                     -- NULL = chưa giao xong
  CHECK (ngay_giao_du_kien >= ngay_gui),
  CHECK (ngay_giao_thuc_te IS NULL OR ngay_giao_thuc_te >= ngay_gui)
);

CREATE TABLE demo.danh_gia (
  id             bigint PRIMARY KEY,
  don_hang_id    bigint NOT NULL REFERENCES demo.don_hang (id),
  san_pham_id    int    NOT NULL REFERENCES demo.san_pham (id),
  ma_kh          text   NOT NULL REFERENCES demo.khach_hang (ma_kh),
  so_sao         smallint NOT NULL CHECK (so_sao BETWEEN 1 AND 5),
  noi_dung       text,
  co_hinh_anh    boolean NOT NULL DEFAULT false,
  ngay_danh_gia  date NOT NULL,
  UNIQUE (don_hang_id, san_pham_id)
);
CREATE INDEX danh_gia_san_pham_idx ON demo.danh_gia (san_pham_id);

-- 6. View dựng sẵn (security_invoker: RLS của bảng gốc vẫn áp dụng) ------------
-- Quy ước: DOANH THU = tien_hang - giam_gia của đơn 'Đã giao' (không tính phí vận chuyển).

CREATE VIEW demo.v_don_hang WITH (security_invoker = true) AS
SELECT d.id AS don_hang_id, d.ma_don, d.ma_kh, d.cua_hang_id, c.ten_cua_hang,
       d.ngay_dat, d.ngay_dat::date AS ngay, to_char(d.ngay_dat, 'YYYY-MM') AS thang,
       d.trang_thai, d.phuong_thuc_thanh_toan, d.kenh, d.tinh_thanh_giao,
       d.tien_hang, d.giam_gia, d.phi_van_chuyen, d.tong_thanh_toan,
       CASE WHEN d.trang_thai = 'Đã giao' THEN d.tien_hang - d.giam_gia ELSE 0 END AS doanh_thu
FROM demo.don_hang d
JOIN demo.cua_hang c ON c.id = d.cua_hang_id;

CREATE VIEW demo.v_doanh_thu_theo_thang WITH (security_invoker = true) AS
SELECT to_char(d.ngay_dat, 'YYYY-MM') AS thang,
       count(*)                                              AS so_don,
       count(*) FILTER (WHERE d.trang_thai = 'Đã giao')      AS so_don_da_giao,
       count(*) FILTER (WHERE d.trang_thai = 'Đã hủy')       AS so_don_huy,
       count(*) FILTER (WHERE d.trang_thai = 'Trả hàng')     AS so_don_tra,
       coalesce(sum(d.tien_hang - d.giam_gia) FILTER (WHERE d.trang_thai = 'Đã giao'), 0) AS doanh_thu,
       count(DISTINCT d.ma_kh)                               AS so_khach_mua
FROM demo.don_hang d
GROUP BY 1;

CREATE VIEW demo.v_doanh_thu_theo_cua_hang WITH (security_invoker = true) AS
SELECT d.cua_hang_id, c.ten_cua_hang, c.loai, to_char(d.ngay_dat, 'YYYY-MM') AS thang,
       count(*)                                              AS so_don,
       count(*) FILTER (WHERE d.trang_thai = 'Đã hủy')       AS so_don_huy,
       count(*) FILTER (WHERE d.trang_thai = 'Trả hàng')     AS so_don_tra,
       coalesce(sum(d.tien_hang - d.giam_gia) FILTER (WHERE d.trang_thai = 'Đã giao'), 0) AS doanh_thu
FROM demo.don_hang d
JOIN demo.cua_hang c ON c.id = d.cua_hang_id
GROUP BY d.cua_hang_id, c.ten_cua_hang, c.loai, 4;

CREATE VIEW demo.v_doanh_thu_theo_danh_muc WITH (security_invoker = true) AS
SELECT to_char(d.ngay_dat, 'YYYY-MM') AS thang,
       coalesce(cha.ten_danh_muc, dm.ten_danh_muc) AS danh_muc_cap_1,
       dm.ten_danh_muc                             AS danh_muc,
       sum(ct.so_luong)                            AS so_luong_ban,
       sum(ct.thanh_tien)                          AS doanh_thu_truoc_giam_gia
FROM demo.chi_tiet_don_hang ct
JOIN demo.don_hang d   ON d.id = ct.don_hang_id AND d.trang_thai = 'Đã giao'
JOIN demo.san_pham sp  ON sp.id = ct.san_pham_id
JOIN demo.danh_muc dm  ON dm.id = sp.danh_muc_id
LEFT JOIN demo.danh_muc cha ON cha.id = dm.danh_muc_cha_id
GROUP BY 1, 2, 3;

CREATE VIEW demo.v_danh_gia_san_pham WITH (security_invoker = true) AS
SELECT sp.id AS san_pham_id, sp.ma_sp, sp.ten_san_pham, sp.cua_hang_id, c.ten_cua_hang,
       dm.ten_danh_muc AS danh_muc,
       count(dg.id)                    AS so_danh_gia,
       round(avg(dg.so_sao), 2)        AS so_sao_tb
FROM demo.san_pham sp
JOIN demo.cua_hang c  ON c.id = sp.cua_hang_id
JOIN demo.danh_muc dm ON dm.id = sp.danh_muc_id
LEFT JOIN demo.danh_gia dg ON dg.san_pham_id = sp.id
GROUP BY sp.id, sp.ma_sp, sp.ten_san_pham, sp.cua_hang_id, c.ten_cua_hang, dm.ten_danh_muc;

CREATE VIEW demo.v_giao_hang WITH (security_invoker = true) AS
SELECT vc.don_hang_id, d.cua_hang_id, vc.don_vi_van_chuyen, to_char(vc.ngay_gui, 'YYYY-MM') AS thang_gui,
       vc.ngay_gui, vc.ngay_giao_du_kien, vc.ngay_giao_thuc_te,
       vc.ngay_giao_thuc_te - vc.ngay_gui                  AS so_ngay_giao,
       (vc.ngay_giao_thuc_te > vc.ngay_giao_du_kien)       AS tre_han
FROM demo.van_chuyen vc
JOIN demo.don_hang d ON d.id = vc.don_hang_id;

-- 7. Quyền đọc cho AI ---------------------------------------------------------
GRANT USAGE  ON SCHEMA demo TO readonly_ai;
GRANT SELECT ON ALL TABLES IN SCHEMA demo TO readonly_ai;
ALTER DEFAULT PRIVILEGES IN SCHEMA demo GRANT SELECT ON TABLES TO readonly_ai;

-- 8. Row-Level Security --------------------------------------------------------
-- Backend đặt app.role / app.cua_hang_id / app.ma_kh bằng set_config trong transaction
-- trước khi chạy SQL của AI. SQL Guard chặn AI tự gọi set_config.
ALTER TABLE demo.danh_muc          ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.cua_hang          ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.san_pham          ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.ma_giam_gia       ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.khach_hang        ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.don_hang          ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.chi_tiet_don_hang ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.thanh_toan        ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.van_chuyen        ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.danh_gia          ENABLE ROW LEVEL SECURITY;

-- Thông tin công khai trên sàn: ai cũng đọc được.
CREATE POLICY danh_muc_cong_khai    ON demo.danh_muc    FOR SELECT TO readonly_ai USING (true);
CREATE POLICY cua_hang_cong_khai    ON demo.cua_hang    FOR SELECT TO readonly_ai USING (true);
CREATE POLICY san_pham_cong_khai    ON demo.san_pham    FOR SELECT TO readonly_ai USING (true);
CREATE POLICY ma_giam_gia_cong_khai ON demo.ma_giam_gia FOR SELECT TO readonly_ai USING (true);

-- Đơn hàng: gốc của mọi phân quyền theo cửa hàng / khách hàng.
CREATE POLICY don_hang_theo_vai_tro ON demo.don_hang
  FOR SELECT TO readonly_ai USING (
    current_setting('app.role', true) IN ('admin', 'quan_ly')
    OR (current_setting('app.role', true) = 'nguoi_ban'
        AND cua_hang_id = NULLIF(current_setting('app.cua_hang_id', true), '')::int)
    OR (current_setting('app.role', true) = 'khach_hang'
        AND ma_kh = current_setting('app.ma_kh', true))
  );

-- Khách hàng: người bán chỉ thấy người đã mua ở cửa hàng mình; khách chỉ thấy chính mình.
CREATE POLICY khach_hang_theo_vai_tro ON demo.khach_hang
  FOR SELECT TO readonly_ai USING (
    current_setting('app.role', true) IN ('admin', 'quan_ly')
    OR (current_setting('app.role', true) = 'khach_hang'
        AND ma_kh = current_setting('app.ma_kh', true))
    OR (current_setting('app.role', true) = 'nguoi_ban'
        AND EXISTS (SELECT 1 FROM demo.don_hang d WHERE d.ma_kh = khach_hang.ma_kh))
  );

-- Bảng con: thấy được khi thấy được đơn hàng tương ứng (admin/quan_ly đi tắt cho nhanh).
CREATE POLICY chi_tiet_theo_don ON demo.chi_tiet_don_hang
  FOR SELECT TO readonly_ai USING (
    current_setting('app.role', true) IN ('admin', 'quan_ly')
    OR EXISTS (SELECT 1 FROM demo.don_hang d WHERE d.id = chi_tiet_don_hang.don_hang_id)
  );
CREATE POLICY thanh_toan_theo_don ON demo.thanh_toan
  FOR SELECT TO readonly_ai USING (
    current_setting('app.role', true) IN ('admin', 'quan_ly')
    OR EXISTS (SELECT 1 FROM demo.don_hang d WHERE d.id = thanh_toan.don_hang_id)
  );
CREATE POLICY van_chuyen_theo_don ON demo.van_chuyen
  FOR SELECT TO readonly_ai USING (
    current_setting('app.role', true) IN ('admin', 'quan_ly')
    OR EXISTS (SELECT 1 FROM demo.don_hang d WHERE d.id = van_chuyen.don_hang_id)
  );
-- Đánh giá: công khai như trên sàn thật (nội dung không chứa dữ liệu cá nhân ngoài mã KH).
CREATE POLICY danh_gia_cong_khai ON demo.danh_gia FOR SELECT TO readonly_ai USING (true);

COMMIT;
