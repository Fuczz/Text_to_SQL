# Dữ liệu seed

`supabase/migrations/002_demo_schema.sql` đã có sẵn dữ liệu mẫu (6 khoa, 600 sinh viên, 4 môn, 2 học kỳ) để cả nhóm chạy thử ngay.

Việc của Người 3 (tuần 1):

1. Mở rộng `002_demo_schema.sql` thành đủ 12 bảng (xem tài liệu khởi động, mục "Cơ sở dữ liệu").
2. Viết `seed.py` trong thư mục này để sinh dữ liệu lớn hơn (khoảng 2.000 sinh viên, 4 học kỳ), **cài sẵn câu chuyện** để AI có điều thú vị để "phát hiện":
   - một môn của một khoa có tỷ lệ rớt tăng vọt ở một học kỳ,
   - nợ học phí dồn vào cuối kỳ,
   - một vài giá trị bất thường.
3. Dùng `random.seed(...)` cố định để cả nhóm có cùng dữ liệu, và mỗi lần sửa dữ liệu thì chạy lại bộ đánh giá.
4. Thêm bảng mới vào `data/semantic_layer.yaml` (mô tả + quyền trong `roles`).
