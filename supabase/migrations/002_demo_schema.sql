-- =====================================================================
-- 002_demo_schema.sql — chạy SAU 001_setup.sql
-- Bản khởi đầu: 3 bảng + 2 view + dữ liệu mẫu để cả nhóm chạy thử ngay.
-- Người 3 mở rộng thành đủ 12 bảng (xem tài liệu khởi động, mục CSDL).
-- Dữ liệu có "cài sẵn câu chuyện": môn Giải tích của khoa CNTT rớt nhiều bất thường ở học kỳ 2025-2.
-- =====================================================================

DROP VIEW  IF EXISTS demo.v_ket_qua_theo_khoa;
DROP VIEW  IF EXISTS demo.v_ket_qua_hoc_tap;
DROP TABLE IF EXISTS demo.ket_qua;
DROP TABLE IF EXISTS demo.sinh_vien;
DROP TABLE IF EXISTS demo.khoa;

-- Bảng ---------------------------------------------------------------------
CREATE TABLE demo.khoa (
  id       int  PRIMARY KEY,
  ten_khoa text NOT NULL,
  ma_khoa  text NOT NULL UNIQUE
);

CREATE TABLE demo.sinh_vien (
  ma_sv        text PRIMARY KEY,
  ho_ten       text NOT NULL,
  khoa_id      int  NOT NULL REFERENCES demo.khoa(id),
  nam_nhap_hoc int  NOT NULL,
  gioi_tinh    text NOT NULL CHECK (gioi_tinh IN ('Nam', 'Nữ'))
);

CREATE TABLE demo.ket_qua (
  id            bigserial PRIMARY KEY,
  ma_sv         text NOT NULL REFERENCES demo.sinh_vien(ma_sv),
  ten_mon       text NOT NULL,
  hoc_ky        text NOT NULL,          -- dạng 'YYYY-N', ví dụ '2025-2'
  so_tin_chi    int  NOT NULL,
  diem_tong_ket numeric(4, 2) NOT NULL  -- thang 10, dưới 4 là rớt
);
CREATE INDEX ket_qua_ma_sv_idx ON demo.ket_qua (ma_sv);

-- Dữ liệu mẫu ---------------------------------------------------------------
INSERT INTO demo.khoa (id, ten_khoa, ma_khoa) VALUES
  (1, 'Công nghệ thông tin',  'CNTT'),
  (2, 'Kinh tế',              'KT'),
  (3, 'Ngoại ngữ',            'NN'),
  (4, 'Điện - Điện tử',       'DDT'),
  (5, 'Quản trị kinh doanh',  'QTKD'),
  (6, 'Luật',                 'LUAT');

SELECT setseed(0.42);  -- cố định dữ liệu ngẫu nhiên để cả nhóm có cùng kết quả

INSERT INTO demo.sinh_vien (ma_sv, ho_ten, khoa_id, nam_nhap_hoc, gioi_tinh)
SELECT 'SV' || lpad(g::text, 5, '0'),
       'Sinh viên ' || g,
       1 + (g % 6),
       2022 + (g % 4),
       CASE WHEN g % 2 = 0 THEN 'Nữ' ELSE 'Nam' END
FROM generate_series(1, 600) AS g;

INSERT INTO demo.ket_qua (ma_sv, ten_mon, hoc_ky, so_tin_chi, diem_tong_ket)
SELECT s.ma_sv, m.ten_mon, h.hoc_ky, m.tin_chi,
       round(LEAST(10, GREATEST(0,
         6.5 + (random() - 0.5) * 6
         - CASE WHEN s.khoa_id = 1 AND m.ten_mon = 'Giải tích' AND h.hoc_ky = '2025-2'
                THEN 2.5 ELSE 0 END
       ))::numeric, 2)
FROM demo.sinh_vien s
CROSS JOIN (VALUES ('Giải tích', 3), ('Lập trình cơ bản', 3),
                   ('Tiếng Anh 1', 2), ('Kinh tế vi mô', 3)) AS m(ten_mon, tin_chi)
CROSS JOIN (VALUES ('2025-1'), ('2025-2')) AS h(hoc_ky);

-- View dựng sẵn (security_invoker để RLS của bảng gốc vẫn áp dụng) -----------
CREATE VIEW demo.v_ket_qua_hoc_tap WITH (security_invoker = true) AS
SELECT k.ten_khoa, k.ma_khoa, s.ma_sv, s.ho_ten,
       kq.ten_mon, kq.hoc_ky, kq.so_tin_chi, kq.diem_tong_ket,
       (kq.diem_tong_ket < 4) AS bi_rot
FROM demo.ket_qua kq
JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv
JOIN demo.khoa k      ON k.id = s.khoa_id;

CREATE VIEW demo.v_ket_qua_theo_khoa WITH (security_invoker = true) AS
SELECT k.ten_khoa, k.ma_khoa, kq.ten_mon, kq.hoc_ky,
       count(*)                                           AS so_luot_hoc,
       round(avg(kq.diem_tong_ket), 2)                    AS diem_tb,
       round(avg((kq.diem_tong_ket < 4)::int)::numeric, 4) AS ty_le_rot
FROM demo.ket_qua kq
JOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv
JOIN demo.khoa k      ON k.id = s.khoa_id
GROUP BY k.ten_khoa, k.ma_khoa, kq.ten_mon, kq.hoc_ky;

-- Quyền đọc cho AI (phòng khi default privileges chưa áp dụng) ----------------
GRANT SELECT ON ALL TABLES IN SCHEMA demo TO readonly_ai;

-- Row-Level Security --------------------------------------------------------
-- Backend đặt ngữ cảnh người dùng bằng set_config('app.role' / 'app.khoa_id' / 'app.ma_sv')
-- ngay trong transaction trước khi chạy SQL của AI. Lớp Guard chặn AI tự gọi set_config.
ALTER TABLE demo.khoa      ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.sinh_vien ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo.ket_qua   ENABLE ROW LEVEL SECURITY;

CREATE POLICY khoa_doc_tat_ca ON demo.khoa
  FOR SELECT TO readonly_ai USING (true);

CREATE POLICY sinh_vien_theo_vai_tro ON demo.sinh_vien
  FOR SELECT TO readonly_ai USING (
    current_setting('app.role', true) IN ('admin', 'lanh_dao')
    OR (current_setting('app.role', true) = 'can_bo_khoa'
        AND khoa_id = NULLIF(current_setting('app.khoa_id', true), '')::int)
    OR (current_setting('app.role', true) = 'sinh_vien'
        AND ma_sv = current_setting('app.ma_sv', true))
  );

-- Kết quả học tập chỉ thấy được khi thấy được sinh viên tương ứng.
CREATE POLICY ket_qua_theo_sinh_vien ON demo.ket_qua
  FOR SELECT TO readonly_ai USING (
    EXISTS (SELECT 1 FROM demo.sinh_vien s WHERE s.ma_sv = ket_qua.ma_sv)
  );
