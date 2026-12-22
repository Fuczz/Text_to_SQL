# Dữ liệu seed

Schema `demo` chứa dữ liệu một chợ thương mại điện tử nhiều người bán, gồm 10 bảng: danh mục, cửa hàng,
sản phẩm, khách hàng, mã giảm giá, đơn hàng, chi tiết đơn, thanh toán, vận chuyển và đánh giá.
Thiết kế, ERD và phân quyền nằm trong `docs/CSDL_thuong_mai_dien_tu.md`.

Thứ tự chạy:

1. `supabase/migrations/001_setup.sql`, `002_thuong_mai_dien_tu.sql`, rồi `003_san_pham_that_va_mua_ban.sql` (SQL Editor, user postgres).
   File `002` xóa và tạo lại toàn bộ schema `demo`; file `003` chỉ thêm, chạy lại được.
2. `python data/seed/seed.py`: nạp khoảng 59 nghìn đơn hàng từ 01/01/2025 đến 18/12/2026, dùng `APP_DATABASE_URL` trong `.env`.
   Thêm `--dry-run` để chỉ xem thống kê mà không ghi gì. Script **xóa mọi đơn đã đặt trên web** trước khi nạp lại.
3. `data/seed/kiem_tra.sql`: phần 1 phải toàn số 0; phần 2 cho xem các câu chuyện cài sẵn.

`random.seed(2026)` cố định nên cả nhóm luôn có cùng dữ liệu. Sửa `seed.py` thì chạy lại bộ đánh giá.

## Cái gì thật, cái gì mô phỏng

| Thật | Mô phỏng |
|---|---|
| Tên, ảnh, mô tả, thương hiệu của 892 sản phẩm (`san_pham_that.json`) | Cửa hàng, khách hàng, email (miền `.example`), số điện thoại |
| Giá và giá gốc của phần lớn sản phẩm, lấy từ nguồn | Đơn hàng, thanh toán, vận chuyển, đánh giá, tồn kho |
| | Giá của 95 món lấy ảnh từ website hãng: ước lượng theo nhóm hàng |

Nguồn sản phẩm: 665 món từ mẫu dữ liệu Amazon (chọn tay trong `chon_loc.txt`, tên dịch sang tiếng Việt, giá quy đổi), 109 món từ
CSDL `tmdt`, 95 món ảnh website hãng và 23 món từ web HaiHand. Chỉ lấy thông tin sản phẩm, không lấy dữ liệu người dùng nào.
Ảnh được dẫn link tới máy chủ gốc, chỉ dùng cho đồ án; muốn dùng thương mại phải xin phép chủ ảnh.
`lam_sach_san_pham.py` dựng lại file JSON, chỉ cần chạy khi đổi bộ sản phẩm.

Câu chuyện cài sẵn:

- Ngày hội 9/9, 10/10, 11/11, 12/12 tăng vọt số đơn; trước Tết tăng, trong Tết giảm.
- Cửa hàng "Thế Giới Phụ Kiện" (id 3) hủy đơn bất thường trong quý 2/2026 ("Hết hàng").
- "Tai nghe Bluetooth không dây chống ồn TWS cao cấp" (SP00001) bị đánh giá thấp và trả hàng nhiều.
- "Tốc Hành 24h" giao trễ hẳn trong tháng 1–2/2026.
- "Điện thoại & Phụ kiện" tăng mạnh năm 2026, "Thời trang nữ" giảm từ giữa 2026; COD giảm, ví điện tử tăng.
