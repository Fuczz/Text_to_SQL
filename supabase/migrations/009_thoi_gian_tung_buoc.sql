-- =====================================================================
-- 009 — Thời gian từng bước của mỗi câu hỏi (AI viết SQL, chạy truy vấn, đọc kết quả), để admin biết chậm ở đâu.
-- Chỉ thêm một cột trong schema app, không sửa dữ liệu đang có. Chạy SAU 008. Chạy lại nhiều lần được.
-- Backend tự nhận ra khi chưa có cột này và vẫn ghi nhật ký như cũ, nên chạy trước hay sau khi deploy đều được.
-- =====================================================================
BEGIN;

ALTER TABLE app.query_logs ADD COLUMN IF NOT EXISTS steps jsonb;   -- {"ai": ms, "chay": ms, "doc": ms}; NULL = câu cũ hoặc không đo

COMMIT;
