-- =====================================================================
-- 008 — Nhớ cuộc trò chuyện: lưu câu trả lời để mở lại và so với lần hỏi sau, ẩn câu đã xóa khỏi tài khoản.
-- Chỉ thêm cột và một chỉ mục trong schema app, không sửa dữ liệu đang có. Chạy SAU 007. Chạy lại nhiều lần được.
-- Bản backend cũ vẫn chạy bình thường sau khi thêm. Bản mới CẦN các cột này: chạy file này TRƯỚC khi deploy backend.
-- =====================================================================
BEGIN;

ALTER TABLE app.query_logs
  ADD COLUMN IF NOT EXISTS answer    jsonb,                            -- câu trả lời lúc đó; NULL = không lưu hoặc người dùng đã xóa
  ADD COLUMN IF NOT EXISTS hidden    boolean NOT NULL DEFAULT false,   -- người dùng đã xóa: chỉ ẩn, vì hạn mức ngày và nhật ký admin đếm từ bảng này
  ADD COLUMN IF NOT EXISTS dismissed boolean NOT NULL DEFAULT false;   -- không tính vào mục "Bạn hay hỏi" nữa

CREATE INDEX IF NOT EXISTS query_logs_conversation_idx ON app.query_logs (conversation_id, created_at);

COMMIT;
