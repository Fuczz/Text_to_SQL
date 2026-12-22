# NV3.09 – Dashboard quản trị

Trang `/admin/dashboard` ("Tổng quan"), chỉ vai trò **admin** thấy trong menu. Backend vẫn phải tự kiểm tra quyền:
`/admin/logs` đã dùng `require_admin`.

## Đã làm (dùng API có sẵn `GET /admin/logs`)

| Phần | Nội dung |
|---|---|
| Bộ lọc | Khoảng thời gian (tất cả, 24 giờ, 7 ngày, 30 ngày), model, trạng thái, nút "Bỏ lọc" |
| Thẻ số liệu | Tổng truy vấn; số và tỷ lệ Thành công / Cần làm rõ / Bị chặn / Lỗi; độ trễ trung vị và p95; tổng token và token trung bình |
| Biểu đồ | Số truy vấn theo ngày (đủ cả ngày không có truy vấn) |
| Theo model | Bảng: số truy vấn, tỷ lệ thành công, độ trễ trung vị, token trung bình, tổng token |
| Benchmark | Chọn một hoặc nhiều file JSON do `eval/run_eval.py` sinh ra để so sánh model: đúng (chặt), đúng (đủ cột), theo mức độ khó, độ trễ và token trung bình. File được đọc ngay trên trình duyệt, không gửi lên đâu. Mỗi dòng ghi "Thực nghiệm" và tên file; lần chạy dưới 150 câu được ghi "chạy thử, chưa đủ bộ". Trang không có số liệu minh họa. |
| Trạng thái | Đang tải (khung xương), lỗi tải kèm "Thử lại", chưa có truy vấn, không khớp bộ lọc, ô "Chưa có dữ liệu" cho phần chờ API |

Hàm thống kê dùng chung nằm ở `frontend/lib/stats.ts`. Trang Nhật ký cũng dùng các hàm này.

## Định nghĩa chỉ số (cần Người 1 và Người 2 thống nhất)

- **Tỷ lệ thành công** = số dòng `status = 'ok'` / tổng số dòng trong phạm vi lọc. `needs_clarification` không được tính là thành công.
- **Độ trễ**: `latency_ms` của mỗi lần gọi `/ask`, đã bao gồm các lần sửa SQL. Dòng không có `latency_ms` bị bỏ qua. p95 tính theo hạng gần nhất.
- **Token**: tổng `tokens`, gồm cả token vào và token ra. Token trung bình chỉ tính trên các dòng có `tokens`.
- **Ngày** tính theo giờ trên máy người xem.
- **Phạm vi**: chỉ 200 truy vấn mới nhất, vì `/admin/logs` đang giới hạn `LIMIT 200`. Khi chọn 30 ngày, số liệu có thể thiếu nếu trong khoảng đó có hơn 200 truy vấn.

## Còn chờ Backend (Người 2)

Trên trang, các phần này hiện ô "Chưa có dữ liệu", không dùng số giả.

1. **Phản hồi Đúng/Sai theo thời gian**: cần thống kê từ `app.feedback` nối với `app.query_logs`.
2. **Truy vấn theo vai trò**: nhật ký mới chỉ có `user_id`.
3. **Chi phí ước lượng theo model**: cần tách token vào/ra và bảng giá của từng model.
4. **Bỏ giới hạn 200 dòng**: nên tính tổng hợp ở phía server.

Đề xuất một endpoint duy nhất (chỉ admin):

```
GET /admin/stats?from=2026-12-01&to=2026-12-18&model=...&status=...
{
  "totals":   {"all": 0, "ok": 0, "needs_clarification": 0, "blocked": 0, "error": 0},
  "latency_ms": {"p50": 0, "p95": 0},
  "tokens":   {"input": 0, "output": 0, "est_cost_usd": 0.0},
  "per_day":  [{"day": "2026-12-18", "all": 0, "ok": 0, "blocked": 0, "error": 0}],
  "per_model":[{"model": "...", "all": 0, "ok": 0, "p50_ms": 0, "tokens": 0}],
  "per_role": [{"role": "sinh_vien", "all": 0}],
  "feedback_per_day": [{"day": "2026-12-18", "up": 0, "down": 0}]
}
```

Khi có endpoint này, frontend chỉ cần đổi nguồn dữ liệu. Phần giao diện giữ nguyên.

## Benchmark (cần Người 1)

Chạy cùng một bộ câu hỏi cho từng model, rồi chọn các file trong `eval/results/` trên trang:

```
python eval/run_eval.py --file eval/questions_test.jsonl --model gemini/<model>
python eval/run_eval.py --file eval/questions_test.jsonl --model openai/<model>
```

Hiện máy mới có một lần chạy thử 5 câu (gemini-3.5-flash-lite). Lần chạy này **không** dùng được làm kết quả nghiệm thu.
