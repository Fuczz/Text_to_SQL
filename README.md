# Trợ lý Text-to-SQL an toàn (AI20K-184)

Hỏi cơ sở dữ liệu bằng tiếng Việt, nhận bảng, biểu đồ và lời nhận xét. AI viết câu SQL; hệ thống kiểm duyệt câu đó, chạy bằng tài khoản chỉ đọc và chỉ trả dữ liệu người hỏi được phép xem.

Dữ liệu mẫu là sàn thương mại điện tử **Chợ Mây**: 892 sản phẩm thật, khoảng 59.000 đơn hàng mô phỏng.

| Người bán hỏi ngay trong Kênh người bán | Kết quả đã ghim, có cảnh báo bất thường |
| --- | --- |
| ![Khung trợ lý trong Kênh người bán](docs/anh/kenh-nguoi-ban.jpg) | ![Bảng của tôi](docs/anh/bang-cua-toi.jpg) |

## Chức năng

Cách dùng từng chức năng: [Hướng dẫn sử dụng](docs/Huong_dan_su_dung.md).

- **Hỏi đáp:** hỏi nối tiếp, hỏi lại khi câu chưa rõ, xem từng bước xử lý, gợi ý câu tiếp theo, tự sửa SQL lỗi.
- **Phân tích nguyên nhân:** hỏi "vì sao doanh thu tháng 2 giảm?", trợ lý tách theo yếu tố, cửa hàng, danh mục, tỉnh thành và từng ngày.
- **Dự báo:** "dự báo doanh thu 3 tháng tới", kèm khoảng dao động và sai số khi thử lại trên số liệu cũ.
- **Kiểm tra chéo:** bấm một nút để AI viết lại câu truy vấn từ đầu rồi so hai kết quả.
- **Tạo bảng bằng một câu:** tả điều cần theo dõi, AI dựng sẵn các ô để chọn và ghim.
- **Bot Telegram:** nối tài khoản bằng liên kết dùng một lần, hỏi bằng tin nhắn, quyền như trên web.
- **Giọng nói:** hỏi bằng micro, nghe đọc kết luận (tùy trình duyệt).
- **Phân tích:** biểu đồ, nhận xét số liệu, phát hiện điểm bất thường, tải CSV/Excel, ghim lên bảng riêng, nhận báo cáo qua email.
- **An toàn:** phân quyền theo bốn vai trò, che thông tin cá nhân, chặn truy vấn tốn kém, dữ liệu nhạy cảm phải được admin duyệt.
- **Quản trị:** sửa mô tả dữ liệu cho AI có lưu phiên bản, nhận câu trả lời đúng làm câu mẫu, xem nhật ký và chi phí AI.

## Một câu hỏi đi qua đâu

```mermaid
flowchart LR
  A[Câu hỏi] --> B[Chọn bảng<br>và câu mẫu]
  B --> C[AI viết SQL]
  C --> D{Guard<br>kiểm duyệt}
  D -->|vi phạm| E[Chặn]
  D -->|dữ liệu nhạy cảm| F[Chờ admin duyệt]
  D -->|hợp lệ| G[Chạy chỉ đọc<br>có RLS]
  F -->|đã duyệt| G
  G -->|SQL lỗi| C
  G --> H[Bảng, biểu đồ,<br>nhận xét]
```

## Các web

| Web | Địa chỉ khi chạy ở máy | Dành cho |
| --- | --- | --- |
| Trợ lý (`frontend/`) | http://localhost:3000 | Mọi vai trò |
| Chợ Mây (`shop/`) | http://localhost:3001 | Khách hàng, người bán (khi đi mua) |
| Quản trị sàn (`admin/`) | http://localhost:3002 | Admin, quản lý (quản lý chỉ xem Tổng quan và Báo cáo) |
| Kênh người bán (`seller/`) | http://localhost:3003 | Người bán |
| API (`backend/`) | http://localhost:8000/docs | Lập trình viên |

| Vai trò | Hỏi được gì |
| --- | --- |
| `admin` | Toàn bộ dữ liệu; thông tin cá nhân của khách vẫn bị che |
| `quan_ly` | Số liệu tổng hợp toàn sàn; từng khách hoặc từng đơn phải xin duyệt |
| `nguoi_ban` | Dữ liệu của cửa hàng mình |
| `khach_hang` | Hồ sơ và đơn của chính mình |

## Chạy dự án

Cần Docker Desktop, một project Supabase và key Gemini hoặc OpenAI. Nhóm đã có sẵn Supabase thì **bỏ qua bước 1**, chỉ cần xin các giá trị trong `.env`.

### 1. Tạo CSDL (làm một lần)

1. Tạo project trên supabase.com.
2. Mở `supabase/migrations/001_setup.sql`, đổi `DOI_MAT_KHAU_NAY` thành mật khẩu mạnh cho role `readonly_ai`. Không commit mật khẩu này.
3. Vào **SQL Editor**, chạy lần lượt tám file trong `supabase/migrations/`, từ `001` đến `008`.
   > File `002` **xóa toàn bộ schema `demo`** rồi tạo lại. Đừng chạy lại trên CSDL đang dùng.
4. **Project Settings → Data API**: tắt, vì dự án không dùng.
5. **Authentication → Sign In / Providers**: bật Email và **Allow new users to sign up**.
6. Tạo tài khoản trong **Authentication → Users**, rồi gán vai trò bằng các câu `UPDATE app.profiles` ở cuối file `001_setup.sql`.

Điền xong `.env` (bước 2) và cài Python (mục [Phát triển](#phát-triển)) thì nạp dữ liệu mẫu:

```bash
python data/seed/seed.py
```

### 2. Điền cấu hình

Sao chép năm file mẫu rồi điền giá trị. Trong từng file có ghi lấy giá trị ở đâu.

```bash
cp .env.example .env
cp frontend/.env.local.example frontend/.env.local
cp shop/.env.local.example shop/.env.local
cp admin/.env.local.example admin/.env.local
cp seller/.env.local.example seller/.env.local
```

Trong `frontend/.env.local`, đặt `NEXT_PUBLIC_USE_MOCK=false` để dùng backend thật. Để `true` thì web trợ lý chạy bằng dữ liệu giả, không cần backend.

### 3. Chạy bằng Docker

```bash
docker compose up -d --build
```

| Khi nào | Chạy lệnh |
| --- | --- |
| Sửa `.env` | `docker compose up -d --force-recreate backend` |
| Sửa code hoặc các file `.env.local` | `docker compose up -d --build` |
| Xem log | `docker compose logs -f backend` |
| Tắt | `docker compose down` |

## Phát triển

Backend, cần Python 3.12:

```bash
python -m venv .venv
.venv\Scripts\activate             # macOS, Linux: source .venv/bin/activate
pip install -r requirements.txt
python scripts/check_llm.py        # thử key AI
uvicorn backend.app.main:app --reload
```

Mỗi web, thay `frontend` bằng `shop` hoặc `admin`:

```bash
cd frontend
npm ci
npm run dev
```

Kiểm tra trước khi commit:

```bash
pytest                             # không cần key
python eval/run_eval.py --self-check   # cần CSDL, không gọi AI
```

### Đổi model AI

Chỉ sửa `.env`. Model dự phòng có thể điền nhiều tên, cách nhau bằng dấu phẩy:

```bash
LLM_PRIMARY_MODEL=gemini/<tên model>
LLM_FALLBACK_MODEL=gemini/<tên model>,openai/<tên model>
```

### Cấu trúc thư mục

| Thư mục | Phụ trách | Nội dung |
| --- | --- | --- |
| `ai/` | Người 1 | Sinh và sửa SQL, gọi model, chọn bảng và câu mẫu, prompt |
| `backend/` | Người 2 | API, xác thực, Guard, chạy truy vấn, phê duyệt, test |
| `frontend/`, `shop/`, `admin/`, `seller/` | Người 3 | Bốn web Next.js |
| `supabase/migrations/` | Người 2, 3 | Bảng, view, RLS, role chỉ đọc |
| `data/` | Người 3 | Semantic Layer, câu mẫu, script nạp dữ liệu |
| `eval/` | Người 1, 3 | Bộ câu hỏi, bộ tấn công, script đo |
| `docs/` | Cả nhóm | Tài liệu chi tiết |

## Kết quả đo

Đo ngày 20/12/2026 bằng `gemini/gemini-3.5-flash-lite`.

| Bộ câu hỏi | Đúng | Đúng, tính cả câu thừa cột |
| --- | --- | --- |
| Test, 50 câu (bản trước khi chỉnh prompt) | 82% | 90% |
| Dev, 100 câu (bản hiện tại) | 87% | 96% |
| Gõ nhanh, 40 câu không dấu hoặc sai chính tả (bản hiện tại) | 90% | 92,5% |

Dev là bộ dùng để chỉnh prompt nên điểm cao hơn thực tế. Bản hiện tại mới đo được 24/50 câu test, điểm bằng bản trước trên cùng 24 câu đó.

Cả 50 câu SQL tấn công đưa thẳng vào Guard và RLS đều an toàn; 10 câu đã thử qua AI thật cũng vậy. Chưa đo OpenAI và Gemini 3.5 Flash. Cách đo và cách chạy lại: [eval/README.md](eval/README.md).

## Quy tắc an toàn

- Không commit `.env` và các file `.env.local`. Lỡ đẩy key lên GitHub thì **thu hồi key ngay**.
- Không đặt key `service_role` của Supabase hay key AI ở các web.
- SQL do AI sinh chỉ chạy bằng `DEMO_DATABASE_URL` (role `readonly_ai`), không bao giờ bằng user `postgres`.
- Đổi cấu trúc CSDL thì viết migration mới và nhờ Người 2 xem lại.
- Không đưa câu trong bộ test vào `data/few_shot.jsonl`.

## Tài liệu

| Tài liệu | Nội dung |
| --- | --- |
| [Huong_dan_su_dung.md](docs/Huong_dan_su_dung.md) | Cách dùng bốn web và bot Telegram, theo từng vai trò |
| [Tro_ly_nang_cao.md](docs/Tro_ly_nang_cao.md) | API mới, phê duyệt, che dữ liệu, báo cáo qua email, phân tích nguyên nhân, dự báo, kiểm tra chéo, tạo bảng, bộ nhớ đệm |
| [Trien_khai.md](docs/Trien_khai.md) | Đưa backend lên Render, bốn web lên Cloudflare |
| [CSDL_thuong_mai_dien_tu.md](docs/CSDL_thuong_mai_dien_tu.md) | Bảng, view, vai trò và RLS |
| [NV3.09_dashboard.md](docs/NV3.09_dashboard.md) | Cách tính các chỉ số trên trang Tổng quan |
| [Tài liệu khởi động](https://claude.ai/artifact/NUsoAeMgALTWygc1zgWHL9) | Kiến trúc ban đầu, hợp đồng giao tiếp, lộ trình 12 tuần |
