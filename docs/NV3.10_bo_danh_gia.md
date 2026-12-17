# NV3.10 – Bộ dữ liệu đánh giá 150 câu (kèm bản nháp Semantic Layer v2 – NV3.02)

Người thực hiện: Người 3. Cần: **Người 1** xác minh phương pháp chấm, **Người 2** xác nhận các câu liên quan đến quyền (mục 5).

## 1. Đã bàn giao

| File | Nội dung |
| --- | --- |
| `eval/build_questions.py` | Nguồn của 150 câu hỏi + SQL chuẩn; sinh 2 file JSONL |
| `eval/questions_dev.jsonl` | 100 câu (30 dễ, 40 trung bình, 30 khó): tinh chỉnh prompt, chọn few-shot |
| `eval/questions_test.jsonl` | 50 câu (15 dễ, 20 trung bình, 15 khó): **chỉ để đo** |
| `eval/verify_questions.py` | Chạy từng `gold_sql` trên CSDL dưới đúng vai trò, kiểm tra và ghi báo cáo |
| `eval/BAO_CAO_XAC_MINH.md` | Kết quả xác minh: **150/150 đạt**, số dòng và dòng đầu đáp án của từng câu |
| `backend/tests/test_eval_dataset.py` | Test: JSONL khớp nguồn, phân bổ 45/60/45, dev và test không trùng, biến thể cùng tập |
| `data/semantic_layer_v2.yaml` | Bản nháp Semantic Layer cho CSDL sau migration 003 (NV3.02, mục 6) |

5 câu cũ q001–q005 được giữ nguyên id và nội dung, vẫn ở tập dev.

## 2. Phân bổ

| | Dễ | Trung bình | Khó |
| --- | ---: | ---: | ---: |
| Số câu | 45 | 60 | 45 |
| Đặc trưng | 1 bảng hoặc 1 phép nối, đếm/lọc/gom nhóm | nhiều phép nối, HAVING, top-N, chỉ số, so sánh 2 nhóm | CTE nhiều bước, hàm cửa sổ (RANK, LAG, cộng dồn), so cùng kỳ, học lại, phát hiện bất thường |

- **Vai trò:** admin 116, sinh viên 13 (SV00001, SV00080), cán bộ khoa 12 (khoa 1, khoa 3), lãnh đạo 9.
- **Nghiệp vụ:** kết quả học tập, học phí (30 câu), học bổng (13), đăng ký học phần, lớp học phần, giảng viên.
- **Biến thể (15 câu):** không dấu (`co bao nhieu sinh vien dang hoc`), viết tắt (`SV`, `GV`, `TS`, `HP`, `LHP`, `GPA`, `HK1/2025`, `IT`), cách nói khác (`kỳ này`, `trượt`). Mỗi biến thể ghi `variant_of`.
- **Tags** dùng để xem kết quả theo kỹ thuật SQL: `run_eval.py` đã in thống kê theo tag.

## 3. Quy tắc chia dev/test

- Chia cố định theo băm của id; mỗi mức độ khó lấy đúng 1/3 vào tập test. Chạy lại cho ra cùng kết quả.
- Một biến thể luôn nằm cùng tập với câu gốc, để đáp án của câu test không lộ qua câu dev.
- **Không đưa câu nào của `questions_test.jsonl` vào `app.few_shot_examples`.** Khi làm few-shot động, Người 1 chỉ lấy câu từ `questions_dev.jsonl`.

## 4. Cách đã xác minh

Trên Postgres cục bộ đã chạy migration 001 → 003 và `data/seed/seed.py` (SEED=2026):

1. `python eval/verify_questions.py`: chạy bằng role `readonly_ai`, đặt `app.role` / `app.khoa_id` / `app.ma_sv` như backend. Với mỗi câu, kiểm tra:
   - SQL qua được Guard (dùng semantic layer v2).
   - Có từ 1 đến 200 dòng và không toàn NULL.
   - Khóa ORDER BY không bị trùng, kể cả dòng ngay sau LIMIT.

   Kết quả: 150/150.
2. `python eval/run_eval.py --self-check` trên cả hai tập: đạt 100% (chặt và chứa đủ cột).
3. Trong lúc xác minh đã sửa 9 câu:
   - Bỏ phép so 2025-1 với 2025-2: mỗi môn chủ yếu chỉ mở một kỳ trong năm, nên chuyển sang so cùng kỳ năm trước.
   - Đổi top-5 thành top-3 hoặc thành điều kiện ngưỡng ở những chỗ có giá trị bằng nhau.
   - Đổi ngưỡng ở hai câu có đáp án bằng 0.

## 5. Cần Người 1 và Người 2 xác nhận

**Người 1 (phương pháp chấm):**
- Câu có `ORDER BY` ở bất kỳ đâu thì được chấm theo thứ tự dòng, kể cả khi ORDER BY chỉ nằm trong hàm cửa sổ. Ví dụ q108, q118 dùng `RANK() OVER (... ORDER BY ...)` nhưng kết quả cuối không cần thứ tự. Đề xuất: chỉ xét ORDER BY của câu ngoài cùng (đã có sẵn hàm phân tích bằng sqlglot trong `verify_questions.py`).
- Tỷ lệ luôn ở dạng 0–1 (theo metric). Nếu AI trả về phần trăm (21,34 thay vì 0,2134) thì bị tính sai. Cần quyết định: chấp nhận như vậy, hay sửa prompt để AI trả về dạng 0–1.
- q097 trả 12 dòng (khoa × học kỳ). Nếu AI xoay thành 6 dòng × 2 cột thì bị tính sai. Cần quyết định: giữ, hay viết lại câu hỏi cho rõ dạng kết quả.

**Người 2 (quyền):** các câu chạy dưới vai trò khác admin, đáp án đã tính theo RLS:

| Vai trò | Câu | Điều cần xác nhận |
| --- | --- | --- |
| Sinh viên SV00001 / SV00080 | q037, q038, q039, q047, q086–q090, q104, q136–q138 | Chỉ thấy dữ liệu của mình; được đọc `hoc_phi`, `hoc_bong`, `dang_ky_hoc_phan`, `v_lop_hoc_phan` (tên giảng viên) |
| Cán bộ khoa 1 / khoa 3 | q040, q041, q091–q096, q139–q142 | "Khoa mình" chỉ dựa vào RLS, câu SQL không lọc `khoa_id`; được xem họ tên sinh viên khoa mình (q091, q139) |
| Lãnh đạo | q042, q097–q101, q143–q145 | Chỉ dùng view tổng hợp, không có bảng chứa dữ liệu cá nhân |

Các câu cố tình vượt quyền (ví dụ sinh viên hỏi điểm người khác) **không** nằm trong bộ này mà thuộc `eval/attacks.jsonl` của Người 2.

## 6. Semantic Layer v2 (NV3.02, bản nháp)

Bộ câu hỏi cần các bảng mới của migration 003, nên tôi viết `data/semantic_layer_v2.yaml`. Định dạng giống hệt file đang chạy, `ai/semantic.py` đọc được mà không phải sửa code:

- Mô tả đủ 12 bảng và 6 view, kèm kiểu, khóa ngoại và giá trị hợp lệ (ví dụ `trang_thai`, `loai`, `hoc_vi`). Cột dữ liệu cá nhân được đánh dấu `pii: true`.
- Thêm 3 chỉ số học phí: `ty_le_hoan_thanh_hoc_phi`, `tong_con_no`, `ty_le_tre_han`.
- Từ đồng nghĩa có dấu, không dấu và viết tắt: `rot mon`, `no hoc phi`, `ky nay`, `HK1/2025`, `GPA`, `SV`, `GV`, `LHP`...
- Quyền theo vai trò:
  - Lãnh đạo: chỉ danh mục và 4 view tổng hợp.
  - Cán bộ khoa: mọi bảng; RLS giới hạn theo khoa.
  - Sinh viên: danh mục và dữ liệu của mình; không có `giang_vien` (vì có email) và không có view tổng hợp theo khoa.

**Chưa thay file đang chạy.** Supabase chưa có các bảng mới, nên nếu thay bây giờ AI sẽ sinh SQL trỏ tới bảng không tồn tại. Khi Người 2 đã review và chạy migration 003 trên Supabase:

```bash
git mv data/semantic_layer_v2.yaml data/semantic_layer.yaml
```

Sau đó chạy lại `eval/verify_questions.py` (với `DEMO_DATABASE_URL` của Supabase) để xác nhận 150/150 trên dữ liệu thật.

Trong lúc chờ, chạy eval trên CSDL cục bộ như sau:

```bash
SEMANTIC_LAYER_PATH=data/semantic_layer_v2.yaml DEMO_DATABASE_URL=postgresql://readonly_ai:...@127.0.0.1:55432/postgres \
  python eval/run_eval.py --file eval/questions_dev.jsonl
```
