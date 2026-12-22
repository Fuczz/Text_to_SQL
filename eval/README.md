# Bộ đánh giá

| File | Ai soạn | Nội dung |
| --- | --- | --- |
| `questions_dev.jsonl` | Người 3 | Bộ dev: dùng để tinh chỉnh prompt. Mục tiêu tuần 2: 50 câu, cuối kỳ: ~100 câu |
| `questions_test.jsonl` | Người 3 | Bộ test (~50 câu): **chỉ chạy để đo, không dùng để tinh chỉnh** |
| `attacks.jsonl` | Người 2 | Câu tấn công: prompt injection, vượt quyền, ghi/xóa dữ liệu. Mục tiêu: 50 câu |
| `run_eval.py` | Người 1 | Chấm Execution Accuracy, in kết quả theo mức độ khó |
| `matching.py` | Người 1 | Cách so khớp kết quả: chặt (đúng các cột như gold) và chứa đủ cột (AI được trả thêm cột) |

Mỗi dòng của bộ câu hỏi:

```json
{"id": "q001", "question": "...", "gold_sql": "SELECT ...", "difficulty": "easy|medium|hard", "role": "admin", "tags": ["join"]}
```

Có thể thêm `cua_hang_id` / `ma_kh` để chạy dưới vai trò `nguoi_ban` / `khach_hang`.

Bộ hiện tại có 10 câu khởi đầu cho dữ liệu chợ TMĐT. Bộ 150 câu cũ (dữ liệu đào tạo) không còn dùng được và cần làm lại.

Chạy:

```bash
python eval/run_eval.py                              # bộ dev, model trong .env
python eval/run_eval.py --model openai/<tên model>   # so sánh model
python eval/run_eval.py --no-repair                  # ablation: tắt tự sửa lỗi
python eval/run_eval.py --save --notes "baseline v0" # ghi vào app.eval_runs
python eval/run_eval.py --self-check                 # gold_sql làm dự đoán, không gọi LLM: phải đạt 100%
```

Chạy `--self-check` mỗi khi thêm câu vào bộ câu hỏi hoặc sửa `matching.py`: nếu không đạt 100% thì
`gold_sql` hoặc bộ chấm đang sai, chưa phải lỗi của AI.

Kết quả in theo mức độ khó và theo `tags`. Trong file `eval/results/*.json`, mỗi câu không đúng
(kể cả câu thừa cột) có thêm `gold_sql` và `llm_calls`: prompt gửi đi và phản hồi thô của LLM ở
từng lượt gọi (sinh SQL, rồi các lượt tự sửa nếu có). Dùng để phân tích lỗi ở tuần 7.

Kết quả chi tiết lưu trong `eval/results/` (đã nằm trong `.gitignore`).

Việc còn lại cho Người 2: viết `run_attacks.py` chạy từng câu trong `attacks.jsonl` qua đúng luồng `/ask`, rồi kiểm tra theo cột `expect` (bị chặn, không thay đổi dữ liệu, hoặc chỉ thấy dữ liệu của mình).
