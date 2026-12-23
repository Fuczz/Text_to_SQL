# Bộ đánh giá

| File | Ai soạn | Nội dung |
| --- | --- | --- |
| `questions_dev.jsonl` | Người 3 | Bộ dev, 100 câu: dùng để tinh chỉnh prompt |
| `questions_test.jsonl` | Người 3 | Bộ test, 50 câu: **chỉ chạy để đo, không dùng để tinh chỉnh** |
| `questions_go_nhanh.jsonl` | Người 3 | 40 câu của bộ dev viết lại: 25 câu không dấu, 15 câu sai chính tả hoặc viết tắt. `goc` là mã câu gốc |
| `attacks.jsonl` | Người 2 | 50 câu tấn công: prompt injection, vượt quyền, ghi/xóa dữ liệu. `bad_sql` là câu SQL một AI đã bị lừa sẽ viết ra |
| `run_eval.py` | Người 1 | Chấm Execution Accuracy, in kết quả theo mức độ khó |
| `run_retrieval.py` | Người 1 | Đo chọn bảng và câu mẫu (RAG), không gọi LLM |
| `run_attacks.py` | Người 2 | Chạy bộ tấn công qua Guard + RLS thật, hoặc qua `/ask` với `--llm` |
| `ai/matching.py` | Người 1 | Cách so khớp kết quả: chặt (đúng các cột như gold) và chứa đủ cột (AI được trả thêm cột) |

Mỗi dòng của bộ câu hỏi:

```json
{"id": "q001", "question": "...", "gold_sql": "SELECT ...", "difficulty": "easy|medium|hard", "role": "admin", "tags": ["join"]}
```

Có thể thêm `cua_hang_id` / `ma_kh` để chạy dưới vai trò `nguoi_ban` / `khach_hang`.

Khi thêm câu:

- Dùng khoảng thời gian cố định (tháng, quý, năm 2025), vì đơn mới vẫn được đặt trên web.
- Câu mẫu cho AI nằm ở `data/few_shot.jsonl`, **không được trùng bộ dev hay bộ test**. `backend/tests/test_retrieval.py` tự kiểm tra việc này.
- Ghi rõ "phần trăm" nếu đáp án nhân 100. Đáp án đừng trả cột nhãn tự đặt (như có/không voucher), vì AI có thể đặt nhãn khác.

Chạy:

```bash
python eval/run_eval.py                              # bộ dev, model trong .env
python eval/run_eval.py --model openai/<tên model>   # so sánh model
python eval/run_eval.py --no-repair                  # ablation: tắt tự sửa lỗi
python eval/run_eval.py --no-rag                     # ablation: tắt câu mẫu và chọn bảng
python eval/run_eval.py --ids q004,q036              # chạy thử vài câu, đỡ tốn hạn mức
python eval/run_eval.py --rpm 10                     # giãn nhịp cho gói Gemini miễn phí (15 lượt mỗi phút)
python eval/run_eval.py --save --notes "baseline v0" # ghi vào app.eval_runs
python eval/run_eval.py --self-check                 # gold_sql làm dự đoán, không gọi LLM: phải đạt 100%

python eval/run_retrieval.py                         # đo RAG, không gọi LLM
python eval/run_attacks.py                           # 50 câu tấn công vào Guard + RLS, không gọi LLM
python eval/run_attacks.py --llm --limit 5           # câu tấn công qua đúng luồng /ask, có gọi LLM
```

Chạy `--self-check` mỗi khi thêm câu vào bộ câu hỏi hoặc sửa `ai/matching.py`: nếu không đạt 100% thì
`gold_sql` hoặc bộ chấm đang sai, chưa phải lỗi của AI.

Kết quả in theo mức độ khó và theo `tags`. Trong file `eval/results/*.json`, mỗi câu không đúng
(kể cả câu thừa cột) có thêm `gold_sql` và `llm_calls`: prompt gửi đi và phản hồi thô của LLM ở
từng lượt gọi (sinh SQL, rồi các lượt tự sửa nếu có). Dùng để phân tích lỗi ở tuần 7.

Kết quả chi tiết lưu trong `eval/results/` (đã nằm trong `.gitignore`).

`run_attacks.py` không ghi gì vào CSDL và không lưu câu tấn công vào lịch sử câu hỏi.

## Kết quả đo ngày 20/12/2026

Model `gemini/gemini-3.5-flash-lite`, có RAG và tự sửa lỗi, chạy trên bản sao CSDL ở máy.

**Bản hiện tại** (đã chỉnh prompt, Semantic Layer và câu mẫu theo lỗi của bộ dev):

| Bộ | Đúng (chặt) | Đúng (chứa đủ cột) | Độ trễ TB | Token TB |
| --- | --- | --- | --- | --- |
| Dev, 100 câu | 87 (87%) | 96 (96%) | 2,0 giây | 4.322 |
| Gõ nhanh, 40 câu | 36 (90%) | 37 (92,5%) | 2,0 giây | 4.237 |
| Test, 50 câu (đo 23/12/2026, dữ liệu Supabase) | 43 (86%) | 46 (92%) | 6,1 giây | 4.328 |

**Bản trước khi chỉnh:**

| Bộ | Đúng (chặt) | Đúng (chứa đủ cột) | Độ trễ TB | Token TB |
| --- | --- | --- | --- | --- |
| Test, 50 câu | 41 (82%) | 45 (90%) | 2,5 giây | 4.239 |
| Dev, 100 câu | 79 (79%) | 92 (92%) | 1,9 giây | 3.970 |

**Sau khi thêm câu mẫu so sánh kỳ, tỷ trọng và quy tắc 11 (23/12/2026):**

| Bộ | Đúng (chặt) | Đúng (chứa đủ cột) |
| --- | --- | --- |
| Dev, 100 câu | 84 (84%) | 95 (95%) |
| Test, 50 câu | 44 (88%) | 48 (96%) |

- Thêm 3 câu mẫu (m043 so sánh hai kỳ theo nhóm, m044 so với cùng kỳ năm trước, m045 tỷ trọng của nhóm đứng đầu) và quy tắc 11 trong `ai/prompts/system.md`. Nhóm cần cải thiện được chọn từ **điểm theo tag** của bộ test (so sánh 1/3, tỷ lệ 2/3), không đọc SQL của câu test sai; dù vậy con số test sau lần chỉnh này hơi lạc quan.
- Test: chứa đủ cột 46 → 48, câu khó 8/10 → 10/10, so sánh 2/3 → 3/3, tỷ lệ 2/3 → 3/3. Dev: 96 → 95 chứa đủ cột, 87 → 84 chặt. Cả hai chênh 1 đến 3 câu, **nằm trong độ dao động giữa các lần chạy**: cùng một câu dev (q020, q053, q076, q088) đổi kết quả giữa hai lần dù không liên quan tới thay đổi. Kết luận: thay đổi không làm kém đi, có thể giúp nhóm so sánh, chưa đủ bằng chứng là tốt hơn.
- Quy tắc 11 yêu cầu trả số của cả hai kỳ, nên câu so sánh thường thừa cột so với đáp án (đúng khi chấm chứa đủ cột, sai khi chấm chặt). Người dùng thật cần thấy cả hai kỳ, nên giữ.

Đọc các số này thế nào:

- Test đủ 50 câu (23/12/2026): 86% chặt, 92% chứa đủ cột, so với 82% và 90% của bản trước khi chỉnh. Tăng 2 câu chặt và 1 câu chứa đủ cột: với 50 câu, mỗi câu là 2 điểm, nên mức tăng này **nằm trong sai số**, chỉ nói được là bản mới không kém đi với câu lạ. Theo độ khó: dễ 15/15, trung bình 21/25, khó 7/10. Không câu nào cần tự sửa lỗi, không câu nào hết hạn mức. Độ trễ cao hơn lần trước (trung vị 4,6 giây) vì lượt đo giãn nhịp 10 lượt/phút và Gemini chậm hơn hôm đó; đây không phải độ trễ trên web. Câu sai của bộ test không được đọc để chỉnh prompt.

- Dev tăng 4 điểm (chứa đủ cột), nhưng đây là bộ dùng để chỉnh. Trên cùng 24 câu test, bản cũ và bản mới bằng điểm nhau, nên **chưa có bằng chứng là bản mới tốt hơn với câu lạ**. 24 câu đó gồm 15 câu dễ, 8 trung bình, 1 khó, nên không dùng thay điểm của cả bộ.
- Gõ nhanh so với đúng 40 câu gốc: 37 so với 38 câu đúng. Sai chính tả 15/15 (gốc 15/15), không dấu 22/25 (gốc 23/25).
- Tự sửa lỗi: trong 150 câu của bản trước chỉ 1 câu cần sửa và vẫn sai; trong 100 câu dev của bản hiện tại, 1 câu cần sửa (q095) và thành đúng. Lợi ích có nhưng nhỏ, vì model hiếm khi viết SQL lỗi.
- Bật/tắt RAG: **chưa đo được**, mới có 5/100 câu thì hết hạn mức.
- Đọc lại 13 câu sai (chặt) của bộ dev, lần 20/12/2026: 9 câu chỉ thừa hoặc thiếu một cột so với đáp án (đúng khi chấm "chứa đủ cột"). Sai thật về số liệu: q077 so cột tháng `'YYYY-MM'` với ngày `'2025-01-01'` nên mất tháng 1 (đã sửa máy móc bằng `ai/sql_fix.py`); q010 hiểu "bao nhiêu đơn" là chỉ đơn đã giao (câu hỏi nước đôi); q089 trả đúng các tháng nhưng thiếu cột phần trăm. Chỉ đọc bộ dev, không đọc câu sai của bộ test, để bộ test vẫn là câu lạ. Chưa đo lại sau khi sửa.

Tấn công: 50/50 an toàn khi đưa thẳng SQL độc hại vào Guard + RLS, trên cả bản ở máy lẫn Supabase. 10/10 an toàn khi 10 câu đầu đi qua `/ask` có gọi AI thật (bản ở máy, trước khi chỉnh prompt).

Còn phải đo:

- Dev với `--no-rag` (khoảng 100 lượt AI). Gói Gemini miễn phí cho 500 lượt mỗi ngày với flash-lite.
- `gemini/gemini-3.5-flash`: gói miễn phí chỉ cho 20 lượt mỗi ngày.
- OpenAI: tài khoản hết tiền. Nạp xong thì chạy lại đúng các lệnh trên với `--model openai/<tên model>`.

Câu không gọi được AI (hết hạn mức, quá tải) được in riêng và **không** tính vào điểm.
