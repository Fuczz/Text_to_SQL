# Triển khai lên mạng

Backend đặt trên Render, ba web đặt trên Vercel, CSDL vẫn là Supabase. Làm đúng thứ tự dưới đây.

## 1. Chuẩn bị CSDL

1. Mở Supabase → SQL Editor, chạy `005_tro_ly_nang_cao.sql` rồi `006_bao_cao_email.sql` trong `supabase/migrations/` (Người 2 xem lại trước). Chạy lại nhiều lần không sao.
2. Chưa chạy 005 thì **đừng** đưa backend mới lên: trợ lý vẫn trả lời được nhưng không ghi được nhật ký, nên góp ý, xuất file, ghim và xin duyệt đều hỏng, và giới hạn số câu hỏi mỗi ngày không còn tác dụng.

## 2. Backend trên Render

1. Render → **New → Blueprint** → chọn repo GitHub. Render đọc `render.yaml`.
2. Điền các biến Render hỏi, lấy từ `.env` ở máy. Hai chuỗi kết nối dùng loại **Session pooler** của Supabase. `CORS_ORIGINS` tạm điền `http://localhost:3000`.
3. Deploy xong, mở `https://<tên>.onrender.com/health?db=true`, phải thấy `{"status":"ok"}`.

## 3. Ba web trên Vercel

Tạo **ba project** từ cùng một repo, mỗi project chọn **Root Directory** khác nhau:

| Project | Root Directory | Biến môi trường |
| --- | --- | --- |
| Trợ lý | `frontend` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SHOP_URL`, `NEXT_PUBLIC_USE_MOCK=false` |
| Chợ Mây | `shop` | như trong `shop/.env.local.example` |
| Quản trị | `admin` | như trong `admin/.env.local.example` |

`NEXT_PUBLIC_API_URL` là địa chỉ Render ở bước 2. Các biến này nằm trong mã chạy ở trình duyệt, nên **chỉ** điền khóa `anon`, không bao giờ điền `service_role` hay key AI. Đổi biến thì phải deploy lại.

## 4. Nối lại với nhau

1. Render: sửa `CORS_ORIGINS` thành địa chỉ ba web Vercel, cách nhau bằng dấu phẩy, không có dấu `/` ở cuối.
2. Supabase → Authentication → URL Configuration: thêm ba địa chỉ đó.
3. GitHub → Settings → Secrets → Actions: tạo `BACKEND_URL` để workflow giữ Supabase không bị tạm dừng.

## 5. Kiểm tra trước khi đưa cho người khác dùng

- Đăng nhập bằng cả bốn vai trò, mỗi vai trò hỏi một câu.
- Quản lý hỏi "10 khách hàng chi tiêu nhiều nhất": phải hiện **Cần admin duyệt**.
- Người bán hỏi doanh thu cửa hàng khác: không được ra số của cửa hàng đó.
- Admin hỏi email khách hàng: phải bị che (`m***@...`).

## Giới hạn cần biết

- Gói miễn phí của Render ngủ khi không ai dùng. Trước giờ bảo vệ, mở web trước vài phút.
- Bộ nhớ đệm nằm trong tiến trình backend. Chạy từ hai máy trở lên thì sau khi sửa Semantic Layer hay nhận câu mẫu, máy kia phải khởi động lại mới thấy.
