# CSDL chợ thương mại điện tử (thay cho CSDL đào tạo)

Đề tài chuyển từ dữ liệu quản lý đào tạo (khoa, sinh viên, điểm, học phí) sang **chợ TMĐT nhiều người bán**,
vẫn chạy trên Postgres/Supabase. Cơ chế an toàn giữ nguyên: role `readonly_ai`, SQL Guard, RLS đặt bằng
`set_config`. Chỉ đối tượng dữ liệu và tên vai trò thay đổi.

> **Cần cả nhóm xác nhận.** Việc này đổi tên vai trò, cột hồ sơ người dùng và trường của API `/me`
> (mục "Thay đổi hợp đồng" bên dưới), nên Người 1 và Người 2 phải review trước khi merge.

## Cách chạy

1. `supabase/migrations/001_setup.sql` (nếu chưa chạy), `002_thuong_mai_dien_tu.sql`, `003_san_pham_that_va_mua_ban.sql`, rồi `004_van_hanh_san.sql`.
   File 002 **xóa toàn bộ schema `demo` cũ**, đổi vai trò trong `app.profiles` và có thể chạy lại nhiều lần.
2. `python data/seed/seed.py`: nạp dữ liệu, dùng `APP_DATABASE_URL` (user postgres).
3. `data/seed/kiem_tra.sql`: phần 1 phải toàn số 0.
4. Gán vai trò cho tài khoản demo (mẫu ở cuối `001_setup.sql`), ví dụ
   `nguoi_ban` với `cua_hang_id = 3`, `khach_hang` với `ma_kh = 'KH000001'`.

Hai file cũ `002_demo_schema.sql` và `003_mo_rong_csdl.sql` đã bị xóa khỏi repo, vẫn còn trong lịch sử git.

## Bảng và view (schema `demo`)

```mermaid
erDiagram
  danh_muc ||--o{ danh_muc : "cha"
  danh_muc ||--o{ san_pham : ""
  cua_hang ||--o{ san_pham : ""
  cua_hang ||--o{ don_hang : ""
  cua_hang ||--o{ ma_giam_gia : "phát hành"
  khach_hang ||--o{ don_hang : ""
  ma_giam_gia ||--o{ don_hang : ""
  don_hang ||--|{ chi_tiet_don_hang : ""
  san_pham ||--o{ chi_tiet_don_hang : ""
  don_hang ||--o{ thanh_toan : ""
  don_hang ||--o| van_chuyen : ""
  don_hang ||--o{ danh_gia : ""
  san_pham ||--o{ danh_gia : ""
```

| Bảng | Số dòng | Ghi chú |
|---|---:|---|
| `danh_muc` | 69 | 12 danh mục cấp 1, 57 cấp 2 |
| `cua_hang` | 44 | 9 cửa hàng Mall; 14 cửa hàng tham gia trong kỳ |
| `san_pham` | 892 | Sản phẩm thật có ảnh; 118 món có giá gốc, 868 món có thương hiệu |
| `khach_hang` | 6.000 | Họ tên, email, số điện thoại là dữ liệu giả, đánh dấu `pii` |
| `ma_giam_gia` | 124 | Mã của sàn (ngày hội, hằng tháng) và mã của cửa hàng |
| `don_hang` | 59.059 | 01/01/2025 → 18/12/2026; mỗi đơn thuộc đúng 1 cửa hàng |
| `chi_tiet_don_hang` | 90.791 | Giá thực bán lúc mua |
| `thanh_toan` | 60.992 | Thanh toán (dương) và hoàn tiền (âm) |
| `van_chuyen` | 55.317 | 4 đơn vị vận chuyển (tên tự đặt) |
| `danh_gia` | 28.171 | 1–5 sao, nhận xét ngắn |

View (`security_invoker`, nên RLS của bảng gốc vẫn áp dụng): `v_don_hang`, `v_doanh_thu_theo_thang`,
`v_doanh_thu_theo_cua_hang`, `v_doanh_thu_theo_danh_muc`, `v_danh_gia_san_pham`, `v_giao_hang`.

**Quy ước doanh thu:** `tien_hang - giam_gia` của đơn `'Đã giao'`, không tính phí vận chuyển.
Quy ước này được ghi trong `metrics` của `data/semantic_layer.yaml`.

## Vai trò và RLS

| Vai trò | Thay cho | Ngữ cảnh RLS | Bảng được hỏi (Semantic Layer) |
|---|---|---|---|
| `admin` | `admin` | không | tất cả |
| `quan_ly` | `lanh_dao` | không | danh mục, cửa hàng, sản phẩm, voucher và 5 view tổng hợp; không có bảng khách hàng hay đơn lẻ |
| `nguoi_ban` | `can_bo_khoa` | `app.cua_hang_id` | đơn, chi tiết, thanh toán, vận chuyển, đánh giá của cửa hàng mình, kèm các view; không có `khach_hang` |
| `khach_hang` | `sinh_vien` | `app.ma_kh` | hồ sơ và đơn của chính mình, danh mục, sản phẩm, đánh giá |

- Danh mục, cửa hàng, sản phẩm, voucher, đánh giá: công khai như trên sàn thật.
- `don_hang` lọc theo cửa hàng hoặc khách. Các bảng con lọc theo đơn mà người dùng thấy được.
- Thiếu ngữ cảnh (ví dụ `nguoi_ban` mà `cua_hang_id` trống) thì không thấy đơn nào.

Đã kiểm tra trên Postgres cục bộ:
- admin và quản lý thấy 59.059 đơn;
- người bán cửa hàng 3 thấy 1.717 đơn, chỉ của 1 cửa hàng;
- KH000001 thấy 3 đơn;
- không có vai trò thấy 0 đơn.

## Câu chuyện cài sẵn (để AI có điều để phát hiện)

1. Ngày 9/9, 10/10, 11/11, 12/12 số đơn tăng vọt; 11/11/2025 có 403 đơn, gấp khoảng 5 lần ngày thường.
2. "Thế Giới Phụ Kiện" (cửa hàng 3) bị hủy khoảng 38% số đơn trong quý 2/2026, lý do chủ yếu "Hết hàng".
3. "Tai nghe Bluetooth không dây chống ồn TWS cao cấp" (SP00001) chỉ được 2,4 sao và bị trả hàng nhiều.
4. "Tốc Hành 24h" giao trễ khoảng 50% số đơn trong tháng 1–2/2026 (mùa Tết), các tháng khác dưới 15%.
5. "Điện thoại & Phụ kiện" tăng mạnh trong năm 2026; "Thời trang nữ" giảm từ tháng 6/2026.
6. COD giảm dần, ví điện tử tăng dần.

## Thay đổi hợp đồng (Người 1, Người 2 cần review)

| Chỗ | Cũ | Mới |
|---|---|---|
| `app.profiles` | `khoa_id`, `ma_sv`; vai trò `lanh_dao`, `can_bo_khoa`, `sinh_vien` | `cua_hang_id`, `ma_kh`; `quan_ly`, `nguoi_ban`, `khach_hang` |
| `ai/types.py` `UserContext` | `khoa_id`, `ma_sv` | `cua_hang_id`, `ma_kh` |
| `set_config` (backend, `run_eval.py`) | `app.khoa_id`, `app.ma_sv` | `app.cua_hang_id`, `app.ma_kh` |
| `GET /me` | `khoa_id`, `ma_sv` | `cua_hang_id`, `ma_kh` |
| Bộ đánh giá | 5 câu đào tạo (+150 câu ở nhánh `feature/eval-dataset`) | 10 câu TMĐT khởi đầu; bộ 150 câu cần làm lại |
| `attacks.jsonl` | 8 câu đào tạo | 8 câu TMĐT tương ứng |

## Mua bán thật trong CSDL (migration 003)

Ngoài 10 bảng `demo`, migration 003 thêm 3 bảng trong schema `app`. AI và trình duyệt không đọc được các bảng này
(bật RLS, thu hồi quyền của `anon`, `authenticated`, `readonly_ai`):

| Bảng | Nội dung |
|---|---|
| `app.dia_chi` | Địa chỉ nhận hàng của tài khoản |
| `app.giao_hang` | Người nhận, số điện thoại, địa chỉ của từng đơn đặt trên web |
| `app.don_mo_cua_hang` | Đơn xin mở cửa hàng: chờ duyệt, đã duyệt, từ chối |

Đường ghi và đường AI tách hẳn nhau: SQL ghi do backend viết sẵn, có tham số, chạy bằng `app_engine`.
SQL do AI sinh vẫn chỉ chạy bằng `readonly_ai` trong transaction chỉ đọc.

### Vận hành sàn (migration 004)

Chỉ thêm bảng và cột, không xóa hay đổi tên gì. Chạy lại nhiều lần không sao. **Phải chạy trước khi bật backend mới.**

| Nơi | Thêm |
|---|---|
| `demo.cua_hang` | `trang_thai` (Hoạt động, Tạm nghỉ, Bị khóa), `gioi_thieu`, `anh_dai_dien`, `ly_do_khoa` |
| `demo.san_pham` | trạng thái `Bị khóa`, cột `ly_do_khoa` |
| `demo.danh_gia` | `phan_hoi`, `ngay_phan_hoi`, `an` (đánh giá bị ẩn thì AI cũng không đọc được) |
| `demo.ma_giam_gia` | `dang_bat`, `so_luot_toi_da` |
| `app.profiles` | `bi_khoa`, `ly_do_khoa`: tài khoản bị khóa nhận 403 ở mọi API |
| `app.yeu_cau_tra_hang` | Yêu cầu trả hàng: chờ xử lý, chấp nhận, từ chối |
| `app.nhat_ky_quan_tri` | Ai đã làm gì ở trang quản trị |
| `app.cai_dat` | Phí giao, mức miễn phí giao, số câu hỏi AI mỗi ngày |

### Ai làm được gì

| | Khách vãng lai | Khách hàng | Người bán | Quản lý | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Xem hàng, giỏ hàng | ✓ | ✓ | ✓ | ✓ | ✓ |
| Đặt, hủy, trả hàng, xác nhận nhận hàng, đánh giá | | ✓ | ✓ (trừ hàng của mình) | | |
| Xin mở cửa hàng | | ✓ | | | |
| Sản phẩm, đơn, trả hàng, mã giảm giá, đánh giá, khách của cửa hàng mình | | | ✓ | | |
| Số liệu tổng hợp toàn sàn | | | | ✓ | ✓ |
| Đơn, sản phẩm, cửa hàng, khách, mã, đánh giá, tài khoản, cài đặt toàn sàn | | | | | ✓ |

- Ai đăng ký cũng thành `khach_hang` (trigger `app.handle_new_user`). Trình duyệt không tự chọn vai trò được.
- Giá, phí giao, voucher luôn tính lại từ CSDL. Sản phẩm bị khóa dòng khi đặt, nên không bán quá tồn kho.
- Hủy được khi đơn còn "Chờ xác nhận"; hủy thì trả hàng về kho và ghi hoàn tiền nếu đã thanh toán.
- Trả hàng được trong 7 ngày sau khi nhận. Cửa hàng hoặc admin chấp nhận thì hàng về kho và ghi hoàn tiền.
- Phí giao mặc định: miễn phí từ 300.000đ mỗi cửa hàng, dưới mức đó 15.000đ cùng tỉnh, 30.000đ khác tỉnh. Admin đổi được ở trang Cài đặt.
- **Thanh toán chỉ mô phỏng**: ghi một dòng `thanh_toan`, không có cổng thanh toán, không hỏi số thẻ.

### API

| Nhóm | File | Đường dẫn |
|---|---|---|
| Xem hàng | `backend/app/api/shop.py` | `GET /shop/categories`, `/shop/products`, `/shop/products/{id}`, `/shop/stores/{id}`, `/shop/vouchers`, `/shop/malls`, `/shop/my-orders` |
| Mua hàng | `backend/app/api/market.py` | `GET, PUT /shop/account`; `POST /shop/quote`, `/shop/orders`, `/shop/orders/{id}/cancel`, `/shop/orders/{id}/received`, `/shop/orders/{id}/return`, `/shop/reviews`, `/shop/seller-application`; `GET /shop/returns`, `/shop/config` |
| Người mua | `backend/app/api/buyer.py` | `GET /shop/my-summary` (hạng, chi tiêu, thói quen, món mua lại); `GET /shop/recommendations` (khách, nhận `seen`, `liked`, `about`), `/shop/for-you` (đăng nhập, cộng thêm món đã mua). Cả hai nhận `seed`, `page`, `page_size` |
| Tin nhắn | `backend/app/api/chat.py` | Khách: `GET, POST /chat/threads`, `GET /chat/threads/{id}?after=`, `POST /chat/threads/{id}/messages`, `/chat/threads/{id}/human`, `GET /chat/unread`. Người bán: `/seller/chat/threads`, `/seller/chat/threads/{id}`, `.../messages`, `/seller/chat/unread`. Admin: `GET /admin/support/threads?trang_thai=`, `/admin/support/threads/{id}`, `POST .../messages`, `.../state` |
| Người bán | `backend/app/api/manage.py` | `GET /seller/summary`, `/seller/orders`, `/seller/products`; `POST /seller/orders/{id}`, `/seller/products`; `PUT /seller/products/{id}` |
| Người bán, vận hành | `seller.py` | `/seller/orders/{id}`, `/seller/orders-confirm`, `/seller/returns`, `/seller/products-status`, `/seller/vouchers`, `/seller/reviews`, `/seller/customers`, `/seller/report`, `/seller/store` |
| Quản lý | `manage.py`, `admin.py` | `GET /manage/overview`, `/admin/report` |
| Admin | `manage.py` | `GET /admin/applications`, `/admin/users`, `/admin/stores`; `POST /admin/applications/{id}`; `PUT /admin/users/{id}/role` |
| Admin, vận hành | `admin.py` | `/admin/todo`, `/admin/orders`, `/admin/returns`, `/admin/products`, `/admin/store-list`, `/admin/stores/{id}`, `/admin/customers`, `/admin/categories`, `/admin/vouchers`, `/admin/reviews`, `/admin/users/{id}/lock`, `/admin/audit`, `/admin/settings`, `/admin/ai/overview`, `/admin/ai/logs` |

Phần dùng chung của người bán và admin (phân trang, mã giảm giá, trả hàng, báo cáo, nhật ký) nằm ở `ops.py`. Xem đủ tham số ở `/docs` của backend.

`GET /shop/products` nhận thêm `ids` (tối đa 48 mã). `GET /seller/products` nhận thêm `loc`: `dang_ban`, `sap_het`, `ngung_ban`.
`GET /seller/summary` trả thêm `theo_ngay`, `ban_chay`, `can_nhap`, `doanh_thu_cung_ky`.

Gợi ý không xếp theo mới nhất: mỗi món được chấm điểm theo độ hợp gu (loại hàng, thương hiệu, giá quen mua), độ bán chạy, số sao và mức giảm, rồi xếp ngẫu nhiên có trọng số theo `seed`. Web tạo `seed` mới mỗi lần mở trang nên thứ tự đổi, còn "Xem thêm" giữ `seed` để không lặp món. Bảng đánh giá ai cũng đọc được, nên các truy vấn về đánh giá của mình đều lọc theo `ma_kh`. Test: `backend/tests/test_buyer.py`.

Tin nhắn (migration 010) nằm ở `app.hoi_thoai` và `app.tin_nhan`, chỉ backend đọc ghi. Cuộc CSKH đi qua các trạng thái `ai` → `cho_nguoi` → `nguoi` → `dong`. AI chăm sóc khách (`backend/app/services/support_ai.py`) chạy nền sau khi khách gửi tin, chỉ nhận chính sách sàn và tối đa 8 đơn gần nhất của chính khách đó (không có email, số điện thoại, địa chỉ), không có công cụ nào. Mỗi khách được AI trả lời tối đa 30 lần trong 24 giờ, quá thì chuyển nhân viên. Tin mới đến tức thì qua WebSocket `/ws` (`backend/app/services/live.py`, phía web `lib/live.ts`): trình duyệt gửi token Supabase trong tin đầu tiên (không đặt trên địa chỉ), máy chủ tự chọn phòng theo tài khoản (`user:<id>`, `store:<id>`, `support` cho admin) và chỉ báo "cuộc X vừa đổi" hoặc "bên kia đang soạn tin", không gửi nội dung tin. Web nhận tín hiệu rồi gọi lại API thường để lấy tin, nên quyền vẫn do API kiểm tra. Mất kết nối (Render ngủ, deploy lại) thì web tự nối lại, trong lúc đó hỏi lại vài giây một lần như trước. Kênh giữ danh sách trong bộ nhớ nên chỉ đúng khi backend chạy một tiến trình (như Dockerfile hiện tại). Test: `backend/tests/test_chat.py`.

Dữ liệu công khai được nhớ tạm 5 phút trong backend và được xóa ngay khi có thao tác ghi. Quá 5 phút thì trả bản cũ và tải bản mới ở nền. Chạy lại `seed.py` thì khởi động lại backend.

Test phân quyền và mua bán: `backend/tests/test_market.py`, `test_operations.py`. Test ghi dữ liệu nên chỉ chạy với CSDL thử ở máy mình
(đặt `TEST_DATABASE_URL`), không có biến này thì bỏ qua.

## Web cửa hàng Chợ Mây (`shop/`, port 3001)

Ứng dụng Next.js riêng, không dùng chung giao diện với web trợ lý (`frontend/`, port 3000).

| Trang | Dành cho |
|---|---|
| `/`, `/tim-kiem`, `/san-pham/[id]`, `/cua-hang/[id]`, `/gio-hang` | mọi người |
| `/dang-ky`, `/dang-nhap` | mọi tài khoản |
| `/tai-khoan?muc=tong-quan\|mua-lai\|uu-dai\|ho-so\|bao-mat` | khách hàng, người bán (quản lý, admin chỉ có hồ sơ và mật khẩu) |
| `/thanh-toan`, `/don-hang` | khách hàng, người bán |
| `/mo-cua-hang` | khách hàng |
| `/yeu-thich` | mọi người (lưu trong trình duyệt) |
| `/kenh-nguoi-ban` | chuyển sang web người bán (`seller/`, cổng 3003) |

Web người bán (`seller/`) là web riêng: `/` là Kênh người bán (người khác thấy trang giới thiệu và nút mở cửa hàng, nút này dẫn về `/mo-cua-hang` của Chợ Mây), `/phieu?don=1,2` in phiếu giao hàng, `/dang-nhap` đăng nhập. `seller/lib/shop.ts` là bản chép của `shop/lib/shop.ts`.

Ảnh hỏng thì `shop/components/ProductArt.tsx` vẽ hình thay theo loại hàng. Giỏ hàng nằm trong trình duyệt cho tới khi đặt.

## Web quản trị (`admin/`, port 3002)

Ứng dụng Next.js riêng. Đăng nhập bằng tài khoản có sẵn, không có trang đăng ký. `/quan-ly` ở port 3001 cũ chuyển hướng sang đây.

| Nhóm | Trang |
|---|---|
| Vận hành | `/` tổng quan, `/don-hang`, `/tra-hang`, `/danh-gia` |
| Hàng hóa, cửa hàng | `/san-pham`, `/danh-muc`, `/cua-hang`, `/duyet-cua-hang`, `/ma-giam-gia` |
| Khách và số liệu | `/khach-hang`, `/bao-cao`, `/tro-ly` (lượt hỏi AI) |
| Hệ thống | `/tai-khoan`, `/nhat-ky`, `/cai-dat` |

Vai trò `quan_ly` chỉ mở được `/` và `/bao-cao`; API cũng chặn các phần còn lại.

Giao diện kính lỏng: nền ở `admin/components/Backdrop.tsx`, khúc xạ ở `Lens.tsx`, hiệu ứng trong `globals.css`. Hiệu ứng theo cài đặt giảm chuyển động của máy; bật tắt ở menu tài khoản.

## Tốc độ

Mỗi lượt đi về Supabase (Tokyo) mất khoảng 110 ms, còn truy vấn thường chỉ vài chục ms. Vì vậy khi viết API mới:

- Đường chỉ đọc dùng `quick(app_engine)`, nhiều câu SELECT thì gộp bằng `many(...)` (`backend/app/db.py`) để đi một lượt. Nhiều câu ghi vẫn dùng `app_engine.begin()`.
- Hồ sơ người dùng được nhớ 15 giây cho lượt GET; lượt ghi luôn đọc mới. API nào sửa `role`, `cua_hang_id` hoặc khóa tài khoản phải gọi `forget_profiles()`.
- Web giữ kết quả `useLoad` trong bộ nhớ của tab (`lib/keep.ts`) và xóa sau mỗi thao tác ghi. Số tiền sắp trả và form sửa dùng `{ fresh: true }`.

### Trợ lý số liệu

Nút "Hỏi số liệu" có ở Kênh người bán (`seller/components/Assistant.tsx`) và web quản trị (`admin/components/Assistant.tsx`), gọi cùng `POST /ask` với web trợ lý.

- Prompt sinh SQL có thêm phần người hỏi (vai trò, cửa hàng), nên người bán hỏi "của tôi" là hiểu đúng cửa hàng. Phần này chỉ giúp AI hiểu câu hỏi; chặn dữ liệu vẫn do guard và RLS.
- `AskRequest.conversation_id` (UUID, không bắt buộc) do trình duyệt tạo. Backend lấy 3 lượt gần nhất để hiểu câu hỏi nối tiếp; dùng mã của người khác thì nhận 404.

**Cần bật đăng ký trên Supabase** (Authentication → Sign In / Providers → Allow new users to sign up). Nếu bật xác nhận email thì
thêm `http://localhost:3001/dang-nhap` vào Authentication → URL Configuration → Redirect URLs.
