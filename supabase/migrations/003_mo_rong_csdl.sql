-- =====================================================================
-- 003_mo_rong_csdl.sql — NV3.01: mở rộng schema demo từ 3 lên 12 bảng
-- Chạy SAU 001_setup.sql và 002_demo_schema.sql, bằng user postgres.
--
-- CẢNH BÁO: file này XÓA và tạo lại toàn bộ schema demo (chỉ chứa dữ liệu mẫu).
-- Sau khi chạy, nạp dữ liệu:  python data/seed/seed.py
-- Thiết kế, ERD và lý do: docs/NV3.01_co_so_du_lieu.md
--
-- Tương thích ngược: mọi cột cũ của khoa, sinh_vien, ket_qua và hai view
-- v_ket_qua_hoc_tap, v_ket_qua_theo_khoa giữ nguyên tên, kiểu và ý nghĩa
-- (chỉ THÊM cột/bảng), nên backend, SQL Guard, RLS và bộ đánh giá không phải sửa.
-- =====================================================================

BEGIN;

DROP VIEW IF EXISTS demo.v_hoc_bong_theo_khoa, demo.v_lop_hoc_phan, demo.v_hoc_phi_theo_khoa,
  demo.v_hoc_phi_sinh_vien, demo.v_ket_qua_theo_khoa, demo.v_ket_qua_hoc_tap;
DROP TABLE IF EXISTS demo.hoc_bong, demo.hoc_phi, demo.ket_qua, demo.dang_ky_hoc_phan,
  demo.lop_hoc_phan, demo.sinh_vien, demo.lop, demo.giang_vien, demo.nganh,
  demo.mon_hoc, demo.hoc_ky, demo.khoa CASCADE;

-- 1. Tổ chức: khoa → ngành → lớp sinh hoạt; giảng viên thuộc khoa ----------
CREATE TABLE demo.khoa (
  id       int  PRIMARY KEY,
  ten_khoa text NOT NULL UNIQUE,
  ma_khoa  text NOT NULL UNIQUE
);

CREATE TABLE demo.nganh (
  id                    int  PRIMARY KEY,
  ma_nganh              text NOT NULL UNIQUE,
  ten_nganh             text NOT NULL UNIQUE,
  khoa_id               int  NOT NULL REFERENCES demo.khoa (id),
  so_tin_chi_tot_nghiep int  NOT NULL CHECK (so_tin_chi_tot_nghiep BETWEEN 90 AND 200),
  don_gia_tin_chi       numeric(10, 0) NOT NULL CHECK (don_gia_tin_chi > 0),  -- VNĐ / tín chỉ
  UNIQUE (id, khoa_id)
);

CREATE TABLE demo.giang_vien (
  id      int  PRIMARY KEY,
  ma_gv   text NOT NULL UNIQUE,
  ho_ten  text NOT NULL,
  khoa_id int  NOT NULL REFERENCES demo.khoa (id),
  hoc_vi  text NOT NULL CHECK (hoc_vi IN ('Thạc sĩ', 'Tiến sĩ', 'Phó giáo sư', 'Giáo sư')),
  email   text NOT NULL UNIQUE,
  UNIQUE (id, khoa_id)
);

-- Lớp sinh hoạt (lớp chủ nhiệm), ví dụ KTPM23A. Cố vấn học tập phải cùng khoa.
CREATE TABLE demo.lop (
  id           int  PRIMARY KEY,
  ma_lop       text NOT NULL UNIQUE,
  nganh_id     int  NOT NULL,
  khoa_id      int  NOT NULL,
  nam_nhap_hoc int  NOT NULL CHECK (nam_nhap_hoc BETWEEN 2000 AND 2100),
  co_van_id    int,
  FOREIGN KEY (nganh_id, khoa_id)  REFERENCES demo.nganh (id, khoa_id),
  FOREIGN KEY (co_van_id, khoa_id) REFERENCES demo.giang_vien (id, khoa_id),
  UNIQUE (id, khoa_id, nam_nhap_hoc)
);

-- 2. Sinh viên: giữ 5 cột cũ, thêm lớp, ngày sinh, email, trạng thái -------
-- khoa_id và nam_nhap_hoc phải khớp với lớp (khóa ngoại ba cột).
CREATE TABLE demo.sinh_vien (
  ma_sv        text PRIMARY KEY CHECK (ma_sv ~ '^SV[0-9]{5}$'),
  ho_ten       text NOT NULL,
  khoa_id      int  NOT NULL REFERENCES demo.khoa (id),
  nam_nhap_hoc int  NOT NULL,
  gioi_tinh    text NOT NULL CHECK (gioi_tinh IN ('Nam', 'Nữ')),
  lop_id       int  NOT NULL,
  ngay_sinh    date NOT NULL,
  email        text NOT NULL UNIQUE,
  trang_thai   text NOT NULL DEFAULT 'Đang học'
               CHECK (trang_thai IN ('Đang học', 'Bảo lưu', 'Thôi học', 'Tốt nghiệp')),
  FOREIGN KEY (lop_id, khoa_id, nam_nhap_hoc) REFERENCES demo.lop (id, khoa_id, nam_nhap_hoc)
);
CREATE INDEX sinh_vien_khoa_idx ON demo.sinh_vien (khoa_id);
CREATE INDEX sinh_vien_lop_idx  ON demo.sinh_vien (lop_id);

-- 3. Đào tạo: môn học, học kỳ, lớp học phần, đăng ký --------------------
CREATE TABLE demo.mon_hoc (
  ma_mon     text PRIMARY KEY,
  ten_mon    text NOT NULL UNIQUE,
  so_tin_chi int  NOT NULL CHECK (so_tin_chi BETWEEN 1 AND 10),
  khoa_id    int  NOT NULL REFERENCES demo.khoa (id),  -- khoa phụ trách giảng dạy
  loai       text NOT NULL CHECK (loai IN ('Đại cương', 'Chuyên ngành')),
  UNIQUE (ma_mon, ten_mon, so_tin_chi)
);

-- Mã 'YYYY-N' giữ đúng định dạng cũ: '2025-2' là học kỳ 2 năm 2025.
CREATE TABLE demo.hoc_ky (
  ma_hoc_ky       text PRIMARY KEY CHECK (ma_hoc_ky ~ '^[0-9]{4}-[12]$'),
  nam             int  NOT NULL,
  ky              int  NOT NULL CHECK (ky IN (1, 2)),
  ngay_bat_dau    date NOT NULL,
  ngay_ket_thuc   date NOT NULL,
  han_nop_hoc_phi date NOT NULL,
  CHECK (ma_hoc_ky = nam || '-' || ky),
  CHECK (ngay_bat_dau < ngay_ket_thuc),
  CHECK (han_nop_hoc_phi BETWEEN ngay_bat_dau AND ngay_ket_thuc)
);

CREATE TABLE demo.lop_hoc_phan (
  id            int  PRIMARY KEY,
  ma_lhp        text NOT NULL UNIQUE,
  ma_mon        text NOT NULL REFERENCES demo.mon_hoc (ma_mon),
  hoc_ky        text NOT NULL REFERENCES demo.hoc_ky (ma_hoc_ky),
  giang_vien_id int  NOT NULL REFERENCES demo.giang_vien (id),
  si_so_toi_da  int  NOT NULL CHECK (si_so_toi_da BETWEEN 10 AND 200),
  UNIQUE (id, ma_mon, hoc_ky)
);
CREATE INDEX lop_hoc_phan_mon_ky_idx ON demo.lop_hoc_phan (hoc_ky, ma_mon);

-- ma_mon, hoc_ky chép từ lớp học phần (khóa ngoại bảo đảm khớp) để mỗi kỳ
-- sinh viên chỉ đăng ký một lớp của mỗi môn.
CREATE TABLE demo.dang_ky_hoc_phan (
  id              bigint PRIMARY KEY,
  ma_sv           text NOT NULL REFERENCES demo.sinh_vien (ma_sv),
  lop_hoc_phan_id int  NOT NULL,
  ma_mon          text NOT NULL,
  hoc_ky          text NOT NULL,
  ngay_dang_ky    date NOT NULL,
  trang_thai      text NOT NULL DEFAULT 'Đã đăng ký' CHECK (trang_thai IN ('Đã đăng ký', 'Đã hủy')),
  FOREIGN KEY (lop_hoc_phan_id, ma_mon, hoc_ky) REFERENCES demo.lop_hoc_phan (id, ma_mon, hoc_ky),
  UNIQUE (ma_sv, ma_mon, hoc_ky),
  UNIQUE (id, ma_sv, ma_mon, hoc_ky)
);
CREATE INDEX dang_ky_lhp_idx ON demo.dang_ky_hoc_phan (lop_hoc_phan_id);

-- 4. Kết quả: giữ 6 cột cũ (mỗi dòng là một lượt học), thêm ma_mon, dang_ky_id.
-- Hai khóa ngoại nhiều cột bảo đảm ten_mon/so_tin_chi khớp môn học và
-- ma_sv/ma_mon/hoc_ky khớp đúng lượt đăng ký.
CREATE TABLE demo.ket_qua (
  id            bigserial PRIMARY KEY,
  ma_sv         text NOT NULL REFERENCES demo.sinh_vien (ma_sv),
  ten_mon       text NOT NULL,
  hoc_ky        text NOT NULL REFERENCES demo.hoc_ky (ma_hoc_ky),
  so_tin_chi    int  NOT NULL,
  diem_tong_ket numeric(4, 2) NOT NULL CHECK (diem_tong_ket BETWEEN 0 AND 10),  -- dưới 4 là rớt
  ma_mon        text   NOT NULL,
  dang_ky_id    bigint NOT NULL UNIQUE,
  FOREIGN KEY (ma_mon, ten_mon, so_tin_chi) REFERENCES demo.mon_hoc (ma_mon, ten_mon, so_tin_chi),
  FOREIGN KEY (dang_ky_id, ma_sv, ma_mon, hoc_ky)
    REFERENCES demo.dang_ky_hoc_phan (id, ma_sv, ma_mon, hoc_ky)
);
CREATE INDEX ket_qua_ma_sv_idx  ON demo.ket_qua (ma_sv);
CREATE INDEX ket_qua_ky_mon_idx ON demo.ket_qua (hoc_ky, ten_mon);

-- 5. Tài chính: học phí và học bổng theo học kỳ ---------------------------
CREATE TABLE demo.hoc_phi (
  id               bigint PRIMARY KEY,
  ma_sv            text NOT NULL REFERENCES demo.sinh_vien (ma_sv),
  hoc_ky           text NOT NULL REFERENCES demo.hoc_ky (ma_hoc_ky),
  so_tin_chi       int  NOT NULL CHECK (so_tin_chi > 0),         -- tín chỉ đã đăng ký (không tính lượt hủy)
  so_tien_phai_nop numeric(12, 0) NOT NULL CHECK (so_tien_phai_nop > 0),
  so_tien_da_nop   numeric(12, 0) NOT NULL DEFAULT 0,
  ngay_nop_du      date,                                          -- NULL khi chưa nộp đủ
  UNIQUE (ma_sv, hoc_ky),
  CHECK (so_tien_da_nop BETWEEN 0 AND so_tien_phai_nop),
  CHECK ((ngay_nop_du IS NOT NULL) = (so_tien_da_nop = so_tien_phai_nop))
);
CREATE INDEX hoc_phi_hoc_ky_idx ON demo.hoc_phi (hoc_ky);

CREATE TABLE demo.hoc_bong (
  id       bigint PRIMARY KEY,
  ma_sv    text NOT NULL REFERENCES demo.sinh_vien (ma_sv),
  hoc_ky   text NOT NULL REFERENCES demo.hoc_ky (ma_hoc_ky),
  loai     text NOT NULL CHECK (loai IN ('Khuyến khích học tập', 'Hỗ trợ khó khăn')),
  xep_loai text CHECK (xep_loai IN ('Giỏi', 'Xuất sắc')),       -- chỉ có ở học bổng khuyến khích
  so_tien  numeric(12, 0) NOT NULL CHECK (so_tien > 0),
  UNIQUE (ma_sv, hoc_ky, loai),
  CHECK ((loai = 'Khuyến khích học tập') = (xep_loai IS NOT NULL))
);
CREATE INDEX hoc_bong_ma_sv_idx ON demo.hoc_bong (ma_sv);

-- 6. View dựng sẵn (security_invoker để RLS của bảng gốc vẫn áp dụng) -----
-- Hai view cũ: giữ nguyên các cột cũ theo đúng thứ tự, chỉ thêm cột ở cuối.
CREATE VIEW demo.v_ket_qua_hoc_tap WITH (security_invoker = true) AS
SELECT k.ten_khoa, k.ma_khoa, s.ma_sv, s.ho_ten,
       kq.ten_mon, kq.hoc_ky, kq.so_tin_chi, kq.diem_tong_ket,
       (kq.diem_tong_ket < 4) AS bi_rot,
       kq.ma_mon, l.ma_lop, n.ten_nganh
FROM demo.ket_qua kq
JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv
JOIN demo.khoa k      ON k.id = s.khoa_id
JOIN demo.lop l       ON l.id = s.lop_id
JOIN demo.nganh n     ON n.id = l.nganh_id;

CREATE VIEW demo.v_ket_qua_theo_khoa WITH (security_invoker = true) AS
SELECT k.ten_khoa, k.ma_khoa, kq.ten_mon, kq.hoc_ky,
       count(*)                                            AS so_luot_hoc,
       round(avg(kq.diem_tong_ket), 2)                     AS diem_tb,
       round(avg((kq.diem_tong_ket < 4)::int)::numeric, 4) AS ty_le_rot
FROM demo.ket_qua kq
JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv
JOIN demo.khoa k      ON k.id = s.khoa_id
GROUP BY k.ten_khoa, k.ma_khoa, kq.ten_mon, kq.hoc_ky;

CREATE VIEW demo.v_hoc_phi_sinh_vien WITH (security_invoker = true) AS
SELECT k.ten_khoa, k.ma_khoa, l.ma_lop, s.ma_sv, s.ho_ten, hp.hoc_ky, hp.so_tin_chi,
       hp.so_tien_phai_nop, hp.so_tien_da_nop,
       hp.so_tien_phai_nop - hp.so_tien_da_nop AS so_tien_con_no,
       CASE WHEN hp.so_tien_da_nop = hp.so_tien_phai_nop THEN 'Đã nộp đủ'
            WHEN hp.so_tien_da_nop > 0 THEN 'Nộp một phần'
            ELSE 'Chưa nộp' END AS tinh_trang,
       hp.ngay_nop_du,
       (hp.ngay_nop_du IS NULL OR hp.ngay_nop_du > hk.han_nop_hoc_phi) AS tre_han
FROM demo.hoc_phi hp
JOIN demo.hoc_ky hk   ON hk.ma_hoc_ky = hp.hoc_ky
JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv
JOIN demo.khoa k      ON k.id = s.khoa_id
JOIN demo.lop l       ON l.id = s.lop_id;

-- Tổng hợp theo khoa, không có thông tin cá nhân.
CREATE VIEW demo.v_hoc_phi_theo_khoa WITH (security_invoker = true) AS
SELECT k.ten_khoa, k.ma_khoa, hp.hoc_ky,
       count(*)                                                        AS so_sinh_vien,
       sum(hp.so_tien_phai_nop)                                        AS tong_phai_nop,
       sum(hp.so_tien_da_nop)                                          AS tong_da_nop,
       sum(hp.so_tien_phai_nop - hp.so_tien_da_nop)                    AS tong_con_no,
       round(avg((hp.so_tien_da_nop = hp.so_tien_phai_nop)::int)::numeric, 4) AS ty_le_hoan_thanh,
       round(avg((hp.ngay_nop_du IS NULL OR hp.ngay_nop_du > hk.han_nop_hoc_phi)::int)::numeric, 4)
                                                                       AS ty_le_tre_han
FROM demo.hoc_phi hp
JOIN demo.hoc_ky hk   ON hk.ma_hoc_ky = hp.hoc_ky
JOIN demo.sinh_vien s ON s.ma_sv = hp.ma_sv
JOIN demo.khoa k      ON k.id = s.khoa_id
GROUP BY k.ten_khoa, k.ma_khoa, hp.hoc_ky;

-- Thông tin lớp học phần, không có email giảng viên.
CREATE VIEW demo.v_lop_hoc_phan WITH (security_invoker = true) AS
SELECT lhp.ma_lhp, lhp.hoc_ky, mh.ma_mon, mh.ten_mon, mh.so_tin_chi, mh.loai AS loai_mon,
       k.ten_khoa AS khoa_phu_trach, gv.ho_ten AS giang_vien, gv.hoc_vi, lhp.si_so_toi_da
FROM demo.lop_hoc_phan lhp
JOIN demo.mon_hoc mh    ON mh.ma_mon = lhp.ma_mon
JOIN demo.khoa k        ON k.id = mh.khoa_id
JOIN demo.giang_vien gv ON gv.id = lhp.giang_vien_id;

CREATE VIEW demo.v_hoc_bong_theo_khoa WITH (security_invoker = true) AS
SELECT k.ten_khoa, k.ma_khoa, hb.hoc_ky, hb.loai,
       count(*)        AS so_suat,
       sum(hb.so_tien) AS tong_tien
FROM demo.hoc_bong hb
JOIN demo.sinh_vien s ON s.ma_sv = hb.ma_sv
JOIN demo.khoa k      ON k.id = s.khoa_id
GROUP BY k.ten_khoa, k.ma_khoa, hb.hoc_ky, hb.loai;

-- 7. Quyền đọc cho AI --------------------------------------------------------
GRANT USAGE  ON SCHEMA demo TO readonly_ai;
GRANT SELECT ON ALL TABLES IN SCHEMA demo TO readonly_ai;

-- 8. Row-Level Security --------------------------------------------------------
-- Backend đặt app.role / app.khoa_id / app.ma_sv trong transaction trước khi chạy SQL của AI.
-- Danh mục (khoa, ngành, lớp, giảng viên, môn, học kỳ, lớp học phần): ai cũng đọc được mọi dòng;
-- quyền theo bảng do "roles" trong data/semantic_layer.yaml quyết định.
-- Dữ liệu của từng sinh viên: chỉ thấy khi thấy được sinh viên đó (theo sinh_vien_theo_vai_tro).
ALTER TABLE demo.khoa             ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.nganh            ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.giang_vien       ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.lop              ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.sinh_vien        ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.mon_hoc          ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.hoc_ky           ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.lop_hoc_phan     ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.dang_ky_hoc_phan ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.ket_qua          ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.hoc_phi          ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.hoc_bong         ENABLE ROW LEVEL SECURITY;

CREATE POLICY khoa_doc_tat_ca         ON demo.khoa         FOR SELECT TO readonly_ai USING (true);
CREATE POLICY nganh_doc_tat_ca        ON demo.nganh        FOR SELECT TO readonly_ai USING (true);
CREATE POLICY giang_vien_doc_tat_ca   ON demo.giang_vien   FOR SELECT TO readonly_ai USING (true);
CREATE POLICY lop_doc_tat_ca          ON demo.lop          FOR SELECT TO readonly_ai USING (true);
CREATE POLICY mon_hoc_doc_tat_ca      ON demo.mon_hoc      FOR SELECT TO readonly_ai USING (true);
CREATE POLICY hoc_ky_doc_tat_ca       ON demo.hoc_ky       FOR SELECT TO readonly_ai USING (true);
CREATE POLICY lop_hoc_phan_doc_tat_ca ON demo.lop_hoc_phan FOR SELECT TO readonly_ai USING (true);

CREATE POLICY sinh_vien_theo_vai_tro ON demo.sinh_vien
  FOR SELECT TO readonly_ai USING (
    current_setting('app.role', true) IN ('admin', 'lanh_dao')
    OR (current_setting('app.role', true) = 'can_bo_khoa'
        AND khoa_id = NULLIF(current_setting('app.khoa_id', true), '')::int)
    OR (current_setting('app.role', true) = 'sinh_vien'
        AND ma_sv = current_setting('app.ma_sv', true))
  );

CREATE POLICY ket_qua_theo_sinh_vien ON demo.ket_qua
  FOR SELECT TO readonly_ai USING (
    EXISTS (SELECT 1 FROM demo.sinh_vien s WHERE s.ma_sv = ket_qua.ma_sv));
CREATE POLICY dang_ky_theo_sinh_vien ON demo.dang_ky_hoc_phan
  FOR SELECT TO readonly_ai USING (
    EXISTS (SELECT 1 FROM demo.sinh_vien s WHERE s.ma_sv = dang_ky_hoc_phan.ma_sv));
CREATE POLICY hoc_phi_theo_sinh_vien ON demo.hoc_phi
  FOR SELECT TO readonly_ai USING (
    EXISTS (SELECT 1 FROM demo.sinh_vien s WHERE s.ma_sv = hoc_phi.ma_sv));
CREATE POLICY hoc_bong_theo_sinh_vien ON demo.hoc_bong
  FOR SELECT TO readonly_ai USING (
    EXISTS (SELECT 1 FROM demo.sinh_vien s WHERE s.ma_sv = hoc_bong.ma_sv));

COMMIT;
