-- =====================================================================
-- 010 — Tin nhắn: người mua nhắn với cửa hàng, và chăm sóc khách hàng (AI trả lời trước, cần người thì chuyển admin).
-- Chỉ THÊM hai bảng trong schema app, không sửa dữ liệu đang có. Chạy SAU 009. Chạy lại nhiều lần được.
-- Chỉ backend (user postgres) đọc ghi hai bảng này; trình duyệt và role readonly_ai của AI không có quyền gì.
-- Bản backend cũ không dùng tới nên vẫn chạy bình thường. Chạy file này TRƯỚC khi deploy backend mới.
-- =====================================================================
BEGIN;

-- Một cuộc trò chuyện: giữa một khách với một cửa hàng (loai = 'shop'), hoặc giữa khách với CSKH của sàn (loai = 'cskh').
CREATE TABLE IF NOT EXISTS app.hoi_thoai (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  loai          text NOT NULL CHECK (loai IN ('shop', 'cskh')),
  khach_id      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  cua_hang_id   int REFERENCES demo.cua_hang (id) ON DELETE CASCADE,
  -- shop: luôn 'mo'. cskh: 'ai' (AI đang trả lời) → 'cho_nguoi' (chờ nhân viên) → 'nguoi' (nhân viên đang trả lời) → 'dong'.
  trang_thai    text NOT NULL DEFAULT 'mo' CHECK (trang_thai IN ('mo', 'ai', 'cho_nguoi', 'nguoi', 'dong')),
  ly_do_chuyen  text,                                                   -- vì sao chuyển sang người
  chuyen_luc    timestamptz,                                            -- lúc bắt đầu chờ người
  nhan_vien_id  uuid REFERENCES auth.users (id) ON DELETE SET NULL,     -- admin đang nhận cuộc này
  ai_dang_viet  boolean NOT NULL DEFAULT false,                         -- để trình duyệt hiện "đang trả lời…"
  khach_doc_den bigint NOT NULL DEFAULT 0,                              -- id tin cuối khách đã xem
  ben_kia_doc_den bigint NOT NULL DEFAULT 0,                            -- id tin cuối cửa hàng / nhân viên đã xem
  tin_cuoi_luc  timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((loai = 'shop') = (cua_hang_id IS NOT NULL)),
  CHECK ((loai = 'shop') = (trang_thai = 'mo'))
);
CREATE UNIQUE INDEX IF NOT EXISTS hoi_thoai_shop_idx ON app.hoi_thoai (khach_id, cua_hang_id) WHERE loai = 'shop';
CREATE UNIQUE INDEX IF NOT EXISTS hoi_thoai_cskh_idx ON app.hoi_thoai (khach_id) WHERE loai = 'cskh';
CREATE INDEX IF NOT EXISTS hoi_thoai_cua_hang_idx ON app.hoi_thoai (cua_hang_id, tin_cuoi_luc DESC) WHERE loai = 'shop';
CREATE INDEX IF NOT EXISTS hoi_thoai_cskh_trang_thai_idx ON app.hoi_thoai (trang_thai, tin_cuoi_luc DESC) WHERE loai = 'cskh';

CREATE TABLE IF NOT EXISTS app.tin_nhan (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  hoi_thoai_id  bigint NOT NULL REFERENCES app.hoi_thoai (id) ON DELETE CASCADE,
  nguoi_gui     text NOT NULL CHECK (nguoi_gui IN ('khach', 'shop', 'ai', 'nhan_vien', 'he_thong')),
  tac_gia_id    uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  noi_dung      text NOT NULL CHECK (char_length(noi_dung) BETWEEN 1 AND 2000),
  san_pham_id   int REFERENCES demo.san_pham (id) ON DELETE SET NULL,   -- đính kèm món đang hỏi
  don_hang_id   bigint REFERENCES demo.don_hang (id) ON DELETE SET NULL,  -- đính kèm đơn đang hỏi
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tin_nhan_hoi_thoai_idx ON app.tin_nhan (hoi_thoai_id, id);

ALTER TABLE app.hoi_thoai ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tin_nhan  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.hoi_thoai, app.tin_nhan FROM PUBLIC, anon, authenticated, readonly_ai;

COMMIT;
