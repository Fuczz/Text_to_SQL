# Frontend — Người 3

```bash
cd frontend
cp .env.local.example .env.local   # mặc định NEXT_PUBLIC_USE_MOCK=true
npm install
npm run dev                        # http://localhost:3000
```

- `NEXT_PUBLIC_USE_MOCK=true`: không cần đăng nhập hay backend, câu trả lời lấy từ `app/api/mock-ask/route.ts`. Thử gõ câu có chữ "tốt nhất" (AI hỏi lại) hoặc "xóa" (bị chặn) để xem các trạng thái.
- `NEXT_PUBLIC_USE_MOCK=false`: đăng nhập bằng tài khoản Supabase thật, gọi backend tại `NEXT_PUBLIC_API_URL`.

| File | Việc |
| --- | --- |
| `app/login/page.tsx` | Đăng nhập email + mật khẩu qua Supabase Auth |
| `app/chat/page.tsx` | Trang chat chính |
| `components/AnswerCard.tsx` | Hiển thị một câu trả lời theo 4 trạng thái: ok, hỏi lại, bị chặn, lỗi |
| `components/ResultTable.tsx`, `ResultChart.tsx` | Bảng kết quả và biểu đồ (Recharts) |
| `lib/types.ts` | Kiểu `AskResponse` — phải khớp `backend/app/schemas.py` |

Việc tiếp theo: trang lịch sử (`GET /history`), trang quản lý semantic layer và dashboard admin (`GET /admin/logs`).

`package.json` đang để phiên bản `latest`. Sau lần `npm install` đầu tiên, commit `package-lock.json` để cả nhóm dùng cùng phiên bản.
