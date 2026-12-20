-- =====================================================================
-- 007 — Bot Telegram: tài khoản nào nối với cuộc trò chuyện Telegram nào.
-- Chỉ thêm một bảng trong schema app. Chạy SAU 006. Chạy lại nhiều lần được.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS app.telegram_links (
  user_id         uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  chat_id         bigint UNIQUE,                  -- NULL = đã tạo mã nhưng chưa bấm mở bot
  code_hash       text UNIQUE,                    -- SHA-256 của mã nối; mã gốc chỉ hiện một lần cho người dùng
  code_expires    timestamptz,
  conversation_id uuid,                           -- để hỏi nối tiếp; NULL = bắt đầu cuộc mới
  linked_at       timestamptz
);

-- Chỉ backend (user postgres) đụng tới
ALTER TABLE app.telegram_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.telegram_links FROM PUBLIC, anon, authenticated, readonly_ai;

COMMIT;
