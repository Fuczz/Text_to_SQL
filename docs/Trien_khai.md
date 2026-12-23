# Triển khai lên mạng

Backend đặt trên Render, bốn web đặt trên Cloudflare Workers (web tĩnh, miễn phí), CSDL vẫn là Supabase. Làm đúng thứ tự dưới đây.

Backend không đặt trên Cloudflare vì gói miễn phí của Cloudflare không chạy được container Python (Containers cần gói Workers Paid).

Tên miền: mỗi tài khoản Cloudflare có một tên miền `<tên>.workers.dev`, đặt ở dashboard → **Workers & Pages**. Ví dụ chọn `nhom28` thì bốn web là `tro-ly.nhom28.workers.dev`, `cho-may.nhom28.workers.dev`, `quan-tri.nhom28.workers.dev`, `ban-hang.nhom28.workers.dev`. Các lệnh dưới dùng tên đó ở `--ten`. Làm bước này trước, vì backend cần biết địa chỉ web.

## 1. Chuẩn bị CSDL

Supabase → SQL Editor, chạy lần lượt các file còn thiếu trong `supabase/migrations/` (tới `010_tin_nhan.sql`; Người 2 xem lại trước). Chạy lại nhiều lần không sao. Đưa backend mới lên **sau** khi chạy xong.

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

## 4. Ba web trên Cloudflare

```powershell
npx wrangler login
```

```powershell
python scripts/deploy_web.py web --ten nhom28 --api https://<tên>.onrender.com
```

Lệnh build cả bốn web thành file tĩnh rồi đưa lên. Nó chỉ nhúng địa chỉ Supabase và khóa `anon` (khóa công khai), không dùng gì từ `.env`. Sửa code thì chạy lại lệnh này. Muốn xem thử trước: thay `web` bằng `build`, rồi chạy `npx wrangler dev` trong thư mục của từng web.

Web tĩnh nên trang chi tiết lấy mã từ `?id=` (`/san-pham?id=12`). Địa chỉ kiểu cũ `/san-pham/12` tự chuyển sang địa chỉ mới; `cho-may.../kenh-nguoi-ban` chuyển sang web người bán.

Sau đó:

1. Supabase → Authentication → URL Configuration: thêm bốn địa chỉ web vào Redirect URLs.
2. GitHub → Settings → Secrets → Actions: tạo `BACKEND_URL` để workflow giữ Supabase không bị tạm dừng.
3. Backend tạo trước khi có web người bán: Render → Environment, thêm `,https://ban-hang.<tên>.workers.dev` vào cuối `CORS_ORIGINS`. Thiếu bước này thì web người bán mở được nhưng không tải được dữ liệu.

### Thư quên mật khẩu và xác nhận email

Trang quên mật khẩu nằm ở web Chợ Mây (`/quen-mat-khau`), ba web kia dẫn tới đó.

1. Supabase → Authentication → URL Configuration → Redirect URLs phải có `https://cho-may.<tên>.workers.dev/**` và `http://localhost:3001/**`. Thiếu thì liên kết trong thư mở sai web.
2. Supabase → Authentication → Emails → SMTP Settings: điền máy chủ thư riêng. Máy chủ thư mặc định của Supabase chỉ gửi cho thành viên của project và giới hạn vài thư mỗi giờ.

### Đăng nhập bằng Google (không bắt buộc)

Nút **Tiếp tục với Google** tự hiện ở cả bốn web khi Supabase đã bật Google, không cần build lại.

1. Google Cloud Console → Google Auth Platform: tạo OAuth client loại **Web application**, Authorized redirect URI là `https://<project-ref>.supabase.co/auth/v1/callback`.
2. Supabase → Authentication → URL Configuration → Redirect URLs: thêm từng web kèm `/**`, ví dụ `http://localhost:3001/**`.
3. Supabase → Authentication → Sign In / Providers → Email: bật **Confirm email**. Tắt thì người khác đăng ký trước bằng email của bạn được, và Google sẽ nối vào đúng tài khoản họ biết mật khẩu.
4. Cũng ở Providers → Google: bật lên, dán Client ID và Client Secret. Client Secret chỉ nằm ở đây, không đưa vào `.env` hay code.

Tài khoản mới tạo qua Google là khách hàng. Email trùng tài khoản đã có thì vào đúng tài khoản cũ, giữ nguyên vai trò.

## 5. Kiểm tra trước khi đưa cho người khác dùng

- Đăng nhập bằng cả bốn vai trò, mỗi vai trò hỏi một câu.
- Quản lý hỏi "10 khách hàng chi tiêu nhiều nhất": phải hiện **Cần admin duyệt**.
- Người bán hỏi doanh thu cửa hàng khác: không được ra số của cửa hàng đó.
- Admin hỏi email khách hàng: phải bị che (`m***@...`).

**Sáng hôm bảo vệ**, chạy kịch bản demo để chắc từng câu trình bày vẫn ra đúng (tốn khoảng 10 lượt gọi AI):

```
python scripts/kiem_tra_demo.py --mang https://<tên>.onrender.com https://tro-ly.<tên>.workers.dev https://cho-may.<tên>.workers.dev https://quan-tri.<tên>.workers.dev https://ban-hang.<tên>.workers.dev
```

Script kiểm tra backend và bốn web còn trả lời, rồi chạy 8 câu trong `data/demo_questions.json` theo đúng đường như trên web: AI viết SQL, Guard kiểm tra theo vai trò, CSDL chạy với RLS của vai trò đó. Các câu gồm biểu đồ theo tháng, top N, so sánh hai kỳ, người bán và khách hàng chỉ thấy số của mình, quản lý hỏi dữ liệu khách hàng phải chờ duyệt, câu đòi xóa dữ liệu bị từ chối. Câu nào báo HỎNG thì chạy lại riêng câu đó (`--cau d3`), vẫn hỏng thì đổi câu khác trong file. Chỉ muốn xem các dịch vụ còn sống thì dùng `--chi-mang`, không tốn lượt AI.

## Giới hạn cần biết

- Web trên mạng dùng chung CSDL Supabase với bản ở máy: đặt hàng, sửa giá ở bản nào cũng là dữ liệu thật của cả hai.
- Ai có địa chỉ web cũng tự đăng ký được tài khoản khách hàng và hỏi trợ lý, tốn lượt gọi AI chung của nhóm. Chỉnh hạn mức mỗi ngày trong trang quản trị.
- Tài khoản mẫu có mật khẩu dễ đoán thì phải đổi trước khi đưa lên, nhất là tài khoản admin.
- Gói miễn phí của Render ngủ sau 15 phút không ai dùng. Hôm bảo vệ, tạo một lịch miễn phí ở [cron-job.org](https://cron-job.org) gọi `https://<tên>.onrender.com/health` mỗi 10 phút trong khung giờ bảo vệ, xong thì tắt. Một máy chủ chạy suốt tháng vẫn nằm trong 750 giờ miễn phí của Render, nhưng chỉ nên bật khi cần. Workflow `keepalive.yml` chỉ chạy 3 ngày một lần để giữ Supabase, không đủ giữ Render thức. Lúc ngủ, tin nhắn Telegram đầu tiên được trả lời chậm và báo cáo qua email không gửi đúng giờ.
- Bộ nhớ đệm nằm trong tiến trình backend. Chạy từ hai máy trở lên thì sau khi sửa Semantic Layer hay nhận câu mẫu, máy kia phải khởi động lại mới thấy.
