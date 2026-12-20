-- =====================================================================
-- 005 — Trợ lý nâng cao: phê duyệt truy vấn, phiên bản Semantic Layer, ghim, câu thường dùng, chi phí AI,
--       câu mẫu lấy từ phản hồi. Chỉ thêm bảng/cột trong schema app, không đụng dữ liệu demo.
-- Chạy SAU 004. Chạy lại nhiều lần được.
-- =====================================================================
BEGIN;

-- 1. Chi phí: tách token vào/ra và số tiền ước lượng lúc gọi (theo bảng giá của LiteLLM) ---------
ALTER TABLE app.query_logs
  ADD COLUMN IF NOT EXISTS prompt_tokens     int,
  ADD COLUMN IF NOT EXISTS completion_tokens int,
  ADD COLUMN IF NOT EXISTS cost_usd          numeric(12, 6),          -- NULL = model chưa có giá
  ADD COLUMN IF NOT EXISTS from_cache        boolean NOT NULL DEFAULT false;

-- 2. Phê duyệt truy vấn dữ liệu nhạy cảm ------------------------------------------------------
CREATE TABLE IF NOT EXISTS app.approval_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  query_id    uuid REFERENCES app.query_logs (id) ON DELETE SET NULL,
  question    text NOT NULL,
  sql         text NOT NULL,                       -- duyệt đúng câu này, sửa một chữ là phải xin lại
  tables      text[] NOT NULL,
  reason      text NOT NULL,
  status      text NOT NULL DEFAULT 'cho_duyet' CHECK (status IN ('cho_duyet', 'da_duyet', 'tu_choi')),
  show_pii    boolean NOT NULL DEFAULT false,      -- người duyệt cho xem thông tin cá nhân không che
  decided_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  decided_at  timestamptz,
  note        text,
  expires_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS approval_requests_user_idx   ON app.approval_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS approval_requests_status_idx ON app.approval_requests (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS approval_requests_mot_lan_cho_idx
  ON app.approval_requests (user_id, md5(sql)) WHERE status = 'cho_duyet';

-- 3. Phiên bản Semantic Layer: phần admin sửa, chồng lên data/semantic_layer.yaml ----------------
CREATE TABLE IF NOT EXISTS app.semantic_versions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  content     jsonb NOT NULL,
  note        text,
  created_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 4. Dashboard cá nhân -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app.pins (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title       text NOT NULL,
  question    text NOT NULL,
  sql         text NOT NULL,
  chart       jsonb,
  position    int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pins_user_idx ON app.pins (user_id, position);

-- 5. Câu hỏi thường dùng -----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app.favorite_questions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  question    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, question)
);

-- 6. Câu mẫu lấy từ câu trả lời được người dùng xác nhận đúng ------------------------------------
ALTER TABLE app.few_shot_examples
  ADD COLUMN IF NOT EXISTS query_id uuid UNIQUE REFERENCES app.query_logs (id) ON DELETE SET NULL;

-- 7. Chỉ backend (user postgres) đụng tới các bảng app -------------------------------------------
ALTER TABLE app.approval_requests  ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.semantic_versions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.pins               ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.favorite_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.approval_requests, app.semantic_versions, app.pins, app.favorite_questions
  FROM PUBLIC, anon, authenticated, readonly_ai;

COMMIT;
