-- =====================================================================
-- 001_setup.sql — chạy ĐẦU TIÊN trong Supabase → SQL Editor
-- Tạo 2 schema (demo, app), bật pgvector, role chỉ đọc cho AI và các bảng của ứng dụng.
-- TRƯỚC KHI CHẠY: đổi mật khẩu 'DOI_MAT_KHAU_NAY' ở bước 3.
-- =====================================================================

-- 1. Hai schema tách biệt (demo: dữ liệu chợ TMĐT, xem 002_thuong_mai_dien_tu.sql) -------------------------------------------------
CREATE SCHEMA IF NOT EXISTS demo;   -- dữ liệu được hỏi (AI chỉ được đọc)
CREATE SCHEMA IF NOT EXISTS app;    -- dữ liệu của ứng dụng (log, hồ sơ, góp ý)

-- Không cho Data API tự sinh của Supabase chạm vào hai schema này.
-- (Nên tắt luôn Data API trong Project Settings → Data API.)
REVOKE ALL ON SCHEMA demo FROM anon, authenticated;
REVOKE ALL ON SCHEMA app  FROM anon, authenticated;

-- 2. pgvector (dùng cho RAG câu mẫu ở các tuần sau) ------------------------
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- 3. Role chỉ đọc mà backend dùng để chạy SQL do AI sinh ra -----------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_ai') THEN
    CREATE ROLE readonly_ai LOGIN PASSWORD 'DOI_MAT_KHAU_NAY';
  END IF;
END $$;

ALTER ROLE readonly_ai SET statement_timeout = '5s';
ALTER ROLE readonly_ai SET default_transaction_read_only = on;
ALTER ROLE readonly_ai SET search_path = demo;

GRANT USAGE ON SCHEMA demo TO readonly_ai;
GRANT SELECT ON ALL TABLES IN SCHEMA demo TO readonly_ai;
-- Bảng/view tạo SAU này trong schema demo cũng tự được cấp quyền SELECT.
ALTER DEFAULT PRIVILEGES IN SCHEMA demo GRANT SELECT ON TABLES TO readonly_ai;

-- 4. Bảng của ứng dụng (schema app) ---------------------------------------
CREATE TABLE IF NOT EXISTS app.profiles (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name  text,
  role       text NOT NULL DEFAULT 'khach_hang'
             CHECK (role IN ('admin', 'quan_ly', 'nguoi_ban', 'khach_hang')),
  cua_hang_id int,     -- dùng cho vai trò nguoi_ban
  ma_kh      text,     -- dùng cho vai trò khach_hang
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.conversations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.query_logs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES app.conversations(id) ON DELETE SET NULL,
  question        text NOT NULL,
  sql             text,
  status          text NOT NULL,          -- ok | needs_clarification | blocked | error
  blocked_reason  text,
  attempts        int  NOT NULL DEFAULT 1,
  latency_ms      int,
  model           text,
  tokens          int,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS query_logs_user_created_idx ON app.query_logs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app.feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query_id   uuid NOT NULL REFERENCES app.query_logs(id) ON DELETE CASCADE,
  user_id    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  rating     smallint NOT NULL CHECK (rating IN (-1, 1)),
  comment    text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.eval_runs (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_at   timestamptz NOT NULL DEFAULT now(),
  model    text NOT NULL,
  config   jsonb NOT NULL DEFAULT '{}'::jsonb,
  total    int NOT NULL,
  correct  int NOT NULL,
  accuracy numeric(5, 4) NOT NULL,
  notes    text
);

-- Câu hỏi mẫu cho few-shot động (Người 1 dùng từ tuần 3).
-- Cột embedding để không cố định số chiều vì mỗi model embedding một khác.
CREATE TABLE IF NOT EXISTS app.few_shot_examples (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question   text NOT NULL,
  sql        text NOT NULL,
  tags       text[] NOT NULL DEFAULT '{}',
  embedding  extensions.vector,
  verified   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Bảng tạo bằng SQL KHÔNG tự bật RLS: bật thủ công.
-- Không tạo policy nào → chỉ backend (kết nối bằng user postgres) đọc/ghi được.
ALTER TABLE app.profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.conversations     ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.query_logs        ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.feedback          ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eval_runs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.few_shot_examples ENABLE ROW LEVEL SECURITY;

-- 5. Tự tạo hồ sơ (vai trò mặc định khach_hang) khi có người đăng ký ---------
CREATE OR REPLACE FUNCTION app.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO app.profiles (user_id, full_name)
  VALUES (NEW.id, NEW.raw_user_meta_data ->> 'full_name')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION app.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION app.handle_new_user();

-- 6. Gán vai trò cho tài khoản demo (chạy sau khi đã tạo user trong Authentication)
-- UPDATE app.profiles SET role = 'admin'
--   WHERE user_id = (SELECT id FROM auth.users WHERE email = 'admin@example.com');
-- UPDATE app.profiles SET role = 'quan_ly'
--   WHERE user_id = (SELECT id FROM auth.users WHERE email = 'quanly@example.com');
-- UPDATE app.profiles SET role = 'nguoi_ban', cua_hang_id = 1
--   WHERE user_id = (SELECT id FROM auth.users WHERE email = 'shop1@example.com');
-- UPDATE app.profiles SET role = 'khach_hang', ma_kh = 'KH000001'
--   WHERE user_id = (SELECT id FROM auth.users WHERE email = 'kh1@example.com');
