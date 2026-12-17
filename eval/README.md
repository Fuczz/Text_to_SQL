# Bộ đánh giá

| File | Ai soạn | Nội dung |
| --- | --- | --- |
| `build_questions.py` | Người 3 | **Nguồn** của 150 câu hỏi (45 dễ, 60 trung bình, 45 khó). Sửa câu hỏi ở đây rồi chạy để sinh 2 file dưới |
| `questions_dev.jsonl` | Người 3 | Bộ dev, 100 câu: dùng để tinh chỉnh prompt và chọn few-shot |
| `questions_test.jsonl` | Người 3 | Bộ test, 50 câu: **chỉ chạy để đo, không dùng để tinh chỉnh, không đưa vào few-shot** |
| `verify_questions.py` | Người 3 | Chạy mọi `gold_sql` trên CSDL dưới đúng vai trò, ghi `BAO_CAO_XAC_MINH.md` |
| `BAO_CAO_XAC_MINH.md` | Người 3 | Kết quả xác minh gần nhất: số dòng và dòng đầu đáp án của từng câu |
| `attacks.jsonl` | Người 2 | Câu tấn công: prompt injection, vượt quyền, ghi/xóa dữ liệu. Mục tiêu: 50 câu |
| `run_eval.py` | Người 1 | Chấm Execution Accuracy, in kết quả theo mức độ khó |
| `matching.py` | Người 1 | Cách so khớp kết quả: chặt (đúng các cột như gold) và chứa đủ cột (AI được trả thêm cột) |

Mỗi dòng của bộ câu hỏi:

```json
{"id": "q001", "question": "...", "gold_sql": "SELECT ...", "difficulty": "easy|medium|hard", "role": "admin", "tags": ["join"],
 "tables": ["khoa"], "scope": "Toàn trường", "split": "dev"}
```

- `role` kèm `khoa_id` (cán bộ khoa) hoặc `ma_sv` (sinh viên): câu chạy dưới vai trò đó, RLS giới hạn dữ liệu.
  Tag `rls` = đáp án phụ thuộc phạm vi quyền.
- `variant_of`: câu là biến thể (không dấu, viết tắt, cách nói khác) của câu gốc; luôn cùng tập với câu gốc.
- `tables`, `scope`, `split`: `build_questions.py` tự điền.

**Bộ câu hỏi viết cho CSDL sau migration 003 và `data/semantic_layer_v2.yaml`.** Cho tới khi
Supabase chạy migration 003 và v2 được đổi tên thành `semantic_layer.yaml`, chạy eval trên CSDL
cục bộ với biến môi trường `SEMANTIC_LAYER_PATH=data/semantic_layer_v2.yaml`.

Thêm hoặc sửa câu hỏi:

```bash
python eval/build_questions.py                                  # sinh questions_dev/test.jsonl
python eval/verify_questions.py --database-url <readonly_ai>    # phải đạt 150/150
python -m pytest backend/tests/test_eval_dataset.py             # file khớp nguồn, chia tập đúng
```

`verify_questions.py` báo lỗi khi gold_sql bị Guard chặn, chạy lỗi, rỗng, quá 200 dòng, hoặc khi
khóa ORDER BY có giá trị trùng (đáp án top-N sẽ phụ thuộc may rủi về thứ tự).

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
