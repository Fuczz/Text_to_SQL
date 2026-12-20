# Triển khai lên mạng

Backend đặt trên Render, ba web đặt trên Vercel, CSDL vẫn là Supabase. Làm đúng thứ tự dưới đây.

Chọn một tên ngắn dùng chung, ví dụ `nhom28`. Ba web sẽ có địa chỉ `nhom28-tro-ly`, `nhom28-cho-may`, `nhom28-quan-tri` (đuôi `.vercel.app`).

## 1. Chuẩn bị CSDL

Supabase → SQL Editor, chạy lần lượt các file còn thiếu trong `supabase/migrations/` (tới `007_bot_telegram.sql`; Người 2 xem lại trước). Chạy lại nhiều lần không sao. Đưa backend mới lên **sau** khi chạy xong.

## 2. Bot Telegram (bỏ qua được)

1. Trong Telegram nhắn [@BotFather](https://t.me/BotFather), gõ `/newbot`, đặt tên, nhận token.
2. Điền vào `.env`: `TELEGRAM_BOT_TOKEN=...`. Ai có token là điều khiển được bot: không gửi vào nhóm chat, không đưa lên GitHub.
3. Bản ở máy và bản trên mạng không dùng chung một bot được. Bot đã chạy trên mạng thì bản ở máy tự nhường, không nhận tin.

## 3. Backend trên Render

1. Ở máy: `python scripts/deploy_web.py env --ten nhom28`. Lệnh này tạo `.env.render` từ `.env`.
2. Render → **New → Web Service** → **Public Git Repository**, dán địa chỉ repo. Chọn nhánh, Runtime **Docker**, Region **Singapore**, gói **Free**, Health Check Path `/health`.
3. Phần Environment Variables chọn **Add from .env**, dán nội dung `.env.render`. Xong thì **xóa file đó**.
4. Deploy xong, mở `https://<tên>.onrender.com/health?db=true`, phải thấy `{"status":"ok"}`.

Chủ repo có thể dùng **New → Blueprint** thay cho bước 2 và 3; Render đọc `render.yaml` rồi hỏi từng biến.

## 4. Ba web trên Vercel

```powershell
npx vercel login
```

```powershell
python scripts/deploy_web.py web --ten nhom28 --api https://<tên>.onrender.com
```

Lệnh chỉ gửi lên Vercel địa chỉ Supabase và khóa `anon` (khóa công khai), không gửi gì từ `.env`. Sửa code thì chạy lại lệnh này. Nếu tên đã có người dùng, chọn tên khác rồi sửa `CORS_ORIGINS` và `ASSISTANT_URL` trên Render.

Sau đó:

1. Supabase → Authentication → URL Configuration: thêm ba địa chỉ web vào Redirect URLs.
2. GitHub → Settings → Secrets → Actions: tạo `BACKEND_URL` để workflow giữ Supabase không bị tạm dừng.

## 5. Kiểm tra trước khi đưa cho người khác dùng

- Đăng nhập bằng cả bốn vai trò, mỗi vai trò hỏi một câu.
- Quản lý hỏi "10 khách hàng chi tiêu nhiều nhất": phải hiện **Cần admin duyệt**.
- Người bán hỏi doanh thu cửa hàng khác: không được ra số của cửa hàng đó.
- Admin hỏi email khách hàng: phải bị che (`m***@...`).

## Giới hạn cần biết

- Web trên mạng dùng chung CSDL Supabase với bản ở máy: đặt hàng, sửa giá ở bản nào cũng là dữ liệu thật của cả hai.
- Ai có địa chỉ web cũng tự đăng ký được tài khoản khách hàng và hỏi trợ lý, tốn lượt gọi AI chung của nhóm. Chỉnh hạn mức mỗi ngày trong trang quản trị.
- Tài khoản mẫu có mật khẩu dễ đoán thì phải đổi trước khi đưa lên, nhất là tài khoản admin.
- Gói miễn phí của Render ngủ khi không ai dùng. Trước giờ bảo vệ, mở web trước vài phút. Lúc ngủ, tin nhắn Telegram đầu tiên được trả lời chậm và báo cáo qua email không gửi đúng giờ.
- Bộ nhớ đệm nằm trong tiến trình backend. Chạy từ hai máy trở lên thì sau khi sửa Semantic Layer hay nhận câu mẫu, máy kia phải khởi động lại mới thấy.
