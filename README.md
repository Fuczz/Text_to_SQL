# Trợ lý Text-to-SQL an toàn (AI20K-184)

Người dùng hỏi bằng tiếng Việt → AI sinh SQL → lớp Guard kiểm duyệt → chạy trên CSDL với quyền chỉ đọc + Row-Level Security → trả bảng, biểu đồ và lời giải thích.

Tài liệu khởi động (kiến trúc, hợp đồng giao tiếp, lộ trình 12 tuần): https://claude.ai/artifact/NUsoAeMgALTWygc1zgWHL9

## Cấu trúc

| Thư mục | Người phụ trách | Nội dung |
| --- | --- | --- |
| `ai/` | Người 1 | `pipeline.py` (generate_sql, repair_sql), `llm_gateway.py` (OpenAI + Gemini qua LiteLLM), `prompts/`, `retrieval/` |
| `backend/` | Người 2 | FastAPI: `auth.py` (token Supabase), `guard/` (sqlglot), `services/ask_service.py` (điều phối), `db.py` |
| `frontend/` | Người 3 | Next.js: đăng nhập Supabase, trang chat, bảng + biểu đồ, chế độ mock |
| `shop/` | Người 3 | Next.js riêng ở port 3001: sàn TMĐT Chợ Mây: mua hàng và kênh người bán |
| `admin/` | Người 3 | Next.js riêng ở port 3002: web quản trị sàn cho admin và quản lý |
| `supabase/migrations/` | Người 2 + 3 | SQL tạo schema `demo` / `app`, role `readonly_ai`, RLS, dữ liệu mẫu |
| `data/` | Người 3 | `semantic_layer.yaml` (mô tả dữ liệu cho AI), script seed |
| `eval/` | Người 1 + 3 | Bộ câu hỏi, câu tấn công, `run_eval.py` |

## Cài đặt lần đầu

### 1. Supabase (Người 2 làm một lần cho cả nhóm)

1. Tạo project mới trên supabase.com, ghi lại mật khẩu database.
2. Mở **SQL Editor**:
   - Mở `supabase/migrations/001_setup.sql`, **đổi `DOI_MAT_KHAU_NAY`** thành mật khẩu mạnh cho role `readonly_ai`, rồi chạy.
   - Chạy `supabase/migrations/002_thuong_mai_dien_tu.sql` (chợ TMĐT: 10 bảng + 6 view + RLS) `003_san_pham_that_va_mua_ban.sql` (ảnh, giá gốc, mua bán) và `004_van_hanh_san.sql` (trả hàng, khóa, nhật ký, cài đặt), rồi `python data/seed/seed.py` để nạp 892 sản phẩm thật và khoảng 59 nghìn đơn hàng mô phỏng. Chi tiết: `docs/CSDL_thuong_mai_dien_tu.md`.
3. **Project Settings → Data API**: tắt Data API (dự án không dùng; để bật là mở thêm một cửa vào dữ liệu).
4. **Authentication → Sign In / Providers**: bật Email và **Allow new users to sign up** để khách tự đăng ký trên Chợ Mây (tài khoản mới luôn là khách hàng). Tạo vài tài khoản demo trong **Authentication → Users**, rồi gán vai trò bằng các câu `UPDATE app.profiles ...` ở cuối file `001_setup.sql`.

### 2. Điền key

```bash
cp .env.example .env
```

Điền `OPENAI_API_KEY`, `GEMINI_API_KEY`, `SUPABASE_URL`, `APP_DATABASE_URL`, `DEMO_DATABASE_URL`. Hướng dẫn chi tiết từng biến nằm ngay trong `.env.example`.

### 3. Backend + AI (Python 3.12)

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt

python scripts/check_llm.py        # kiểm tra key OpenAI và Gemini
pytest                             # test lớp Guard (không cần key)
uvicorn backend.app.main:app --reload
```

Mở http://localhost:8000/docs để thử API. `/ask`, `/me` cần header `Authorization: Bearer <access_token>`: lấy token bằng cách đăng nhập ở frontend, hoặc gọi API đăng nhập của Supabase.

### 4. Frontend

```bash
cd frontend
cp .env.local.example .env.local
npm install
npm run dev                        # http://localhost:3000
```

Mặc định `NEXT_PUBLIC_USE_MOCK=true`: chạy được ngay với dữ liệu giả, không cần backend. Điền key Supabase và đặt `false` để nối vào backend thật.

### Web cửa hàng Chợ Mây

```bash
cd shop
cp .env.local.example .env.local   # dùng chung URL và key anon với frontend/.env.local
npm install
npm run dev                        # http://localhost:3001
```

Web này cần backend đang chạy. `CORS_ORIGINS` trong `.env` phải có `http://localhost:3001`.

### Web quản trị

```bash
cd admin
cp .env.local.example .env.local   # dùng chung URL và key anon với shop/.env.local
npm install
npm run dev                        # http://localhost:3002
```

Chỉ tài khoản `admin` và `quan_ly` vào được; `quan_ly` chỉ xem Tổng quan và Báo cáo. `CORS_ORIGINS` phải có `http://localhost:3002`.

### Chạy bằng Docker (thay cho mục 3 và 4)

Cần Docker Desktop đang mở, đã có `.env`, `frontend/.env.local`, `shop/.env.local` và `admin/.env.local`:

```bash
docker compose up -d --build    # trợ lý :3000, Chợ Mây :3001, quản trị :3002, API :8000/docs
docker compose logs -f backend  # xem log
docker compose down             # tắt
```

Sửa `.env`: chạy `docker compose up -d --force-recreate backend`. Sửa code hoặc `frontend/.env.local`: chạy lại lệnh đầu tiên, vì các biến `NEXT_PUBLIC_*` được nhúng lúc build.

### 5. Đánh giá

```bash
python eval/run_eval.py                              # bộ dev, model trong .env
python eval/run_eval.py --model openai/<tên model>   # chạy cùng bộ câu với model khác để so sánh
python eval/run_eval.py --save --notes "baseline v0"
```

## Đổi model / nhà cung cấp

Chỉ sửa `.env`, không sửa code:

```bash
LLM_PRIMARY_MODEL=gemini/<tên model>    # model chính
LLM_FALLBACK_MODEL=openai/<tên model>   # tự chuyển sang khi model chính lỗi
```

## Deploy

- **Backend**: Render hoặc Railway, dùng `Dockerfile` ở thư mục gốc, khai báo biến môi trường giống `.env`. Đặt `CORS_ORIGINS` bằng URL frontend.
- **Frontend**: Vercel, thư mục gốc là `frontend/`, khai báo các biến `NEXT_PUBLIC_*`.
- **Giữ Supabase không bị tạm dừng**: tạo secret `BACKEND_URL` trong GitHub; workflow `.github/workflows/keepalive.yml` sẽ gọi `/health?db=true` mỗi 3 ngày.

## Quy tắc an toàn

- Không commit `.env`, `frontend/.env.local`, `shop/.env.local`, `admin/.env.local`. Lỡ đẩy key lên GitHub → **thu hồi key ngay**.
- Không bao giờ đặt key `service_role` của Supabase ở frontend.
- SQL do AI sinh chỉ chạy bằng `DEMO_DATABASE_URL` (role `readonly_ai`), không bao giờ bằng user `postgres`.

## Trạng thái khung

| Phần | Có sẵn | Việc tiếp theo |
| --- | --- | --- |
| AI | Pipeline v0 (toàn bộ lược đồ trong prompt), gateway có dự phòng, tự sửa lỗi | RAG chọn bảng, few-shot động bằng pgvector |
| Guard | Chỉ SELECT, chặn hàm nguy hiểm, chặn schema khác, quyền theo vai trò, LIMIT; 20+ test | Thêm test từ bộ tấn công, kiểm tra chi phí bằng EXPLAIN |
| CSDL | Chợ TMĐT: 10 bảng, 6 view, RLS theo 4 vai trò, 892 sản phẩm thật, seed khoảng 59 nghìn đơn; đã nạp lên Supabase | |
| Backend | `/health`, `/me`, `/ask`, `/history`, `/feedback`, `/admin/logs`, giới hạn câu hỏi/ngày; mua bán và phân quyền cho Chợ Mây | Lịch sử hội thoại, `PUT /semantic-layer` |
| Frontend | Đăng nhập, chat, bảng, biểu đồ, góp ý 👍/👎, mock; web cửa hàng riêng ở `shop/`, có khung hỏi trợ lý cho người bán; web quản trị ở `admin/` | Trang lịch sử, quản lý semantic layer |
| Đánh giá | `run_eval.py`, 10 câu dev TMĐT, 8 câu tấn công mẫu | 150 câu hỏi, 50 câu tấn công, `run_attacks.py` |
