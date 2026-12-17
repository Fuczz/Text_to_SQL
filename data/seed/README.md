# Dữ liệu seed

Schema `demo` có 12 bảng (khoa, ngành, lớp, giảng viên, sinh viên, môn học, học kỳ, lớp học phần,
đăng ký học phần, kết quả, học phí, học bổng). Thiết kế và ERD: `docs/NV3.01_co_so_du_lieu.md`.

Thứ tự chạy:

1. `supabase/migrations/001_setup.sql`, `002_demo_schema.sql`, `003_mo_rong_csdl.sql` (SQL Editor, user postgres).
   `003` xóa và tạo lại toàn bộ schema `demo`.
2. `python data/seed/seed.py` — nạp khoảng 2.000 sinh viên, 4 học kỳ (2024-1 → 2025-2), dùng `APP_DATABASE_URL` trong `.env`.
   Thêm `--dry-run` để chỉ xem thống kê mà không ghi gì.
3. `data/seed/kiem_tra.sql` — phần 1 phải toàn số 0; phần 2 là các truy vấn nghiệp vụ để xem dữ liệu.

`random.seed(2026)` cố định nên cả nhóm luôn có cùng dữ liệu. Sửa `seed.py` thì chạy lại bộ đánh giá.

Câu chuyện cài sẵn:

- Giải tích khoa CNTT rớt bất thường ở học kỳ 2025-2.
- Học phí nộp dồn sát hạn; học kỳ 2025-2 nợ nhiều hơn hẳn.
- Lớp `KT101-2025-1-03` điểm cao bất thường; vài điểm 0 do bỏ thi.
