-- =====================================================================
-- 006 — Báo cáo qua email: mỗi người tự bật báo cáo hằng tuần và cảnh báo bất thường cho các ô đã ghim.
-- Chỉ thêm một bảng trong schema app. Chạy SAU 005. Chạy lại nhiều lần được.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS app.report_settings (
  user_id     uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  weekly_day  smallint CHECK (weekly_day BETWEEN 1 AND 7),        -- 1 = Thứ Hai ... 7 = Chủ nhật; NULL = tắt
  alerts      boolean NOT NULL DEFAULT false,                     -- mỗi ngày kiểm tra một lần, có điểm lạ mới thì gửi
  hour        smallint NOT NULL DEFAULT 7 CHECK (hour BETWEEN 0 AND 23),   -- giờ Việt Nam
  last_weekly date,
  last_check  date,
  seen        jsonb NOT NULL DEFAULT '[]',                        -- điểm bất thường đã báo, để không báo lại
  retry_after timestamptz,                                        -- gửi lỗi thì chờ đến lúc này mới thử lại
  last_error  text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Chỉ backend (user postgres) đụng tới
ALTER TABLE app.report_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.report_settings FROM PUBLIC, anon, authenticated, readonly_ai;

COMMIT;
