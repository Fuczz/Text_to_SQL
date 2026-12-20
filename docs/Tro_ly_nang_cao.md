# Các chức năng nâng cao của trợ lý

Cần chạy `supabase/migrations/005_tro_ly_nang_cao.sql` và `006_bao_cao_email.sql`.

## Thay đổi API mà cả nhóm cần biết

- `POST /ask` có thêm trạng thái `needs_approval` và các trường `insight`, `anomalies`, `suggestions`, `approval_tables`. Các trường cũ giữ nguyên.
- `GET /semantic-layer` có thêm `version`; `PUT /semantic-layer` đã hoạt động (trước đây trả 501).
- Vai trò `quan_ly` có thêm `can_duyet` trong `data/semantic_layer.yaml`.

| API | Ai dùng | Việc |
| --- | --- | --- |
| `POST /ask/stream` | mọi người | Như `/ask`, gửi dần từng bước đang làm |
| `POST /sql` | admin, quản lý | Chạy câu SQL đã sửa tay |
| `POST /export` | mọi người | Tải CSV hoặc Excel, tối đa 5.000 dòng |
| `GET/POST/DELETE /favorites` | mọi người | Câu đã lưu và câu hay hỏi |
| `GET/POST/DELETE /pins`, `POST /pins/{id}/run`, `PUT /pins/order` | mọi người | Bảng của tôi |
| `GET/PUT /reports`, `GET /reports/preview`, `POST /reports/test` | mọi người | Báo cáo qua email cho ô đã ghim |
| `GET/POST /approvals`, `/{id}/decide`, `/{id}/run` | quản lý xin, admin duyệt | Truy vấn dữ liệu nhạy cảm |
| `PUT /semantic-layer`, `/versions`, `/versions/{id}/restore`, `/suggest` | admin | Sửa, quay lại bản cũ, nhờ AI viết mô tả |
| `GET/POST/DELETE /admin/examples` | admin | Nhận câu trả lời đúng làm câu mẫu |

## An toàn

Mọi câu SQL, dù do AI viết, sửa tay, đã ghim, xuất file hay đã được duyệt, đều chạy qua một cửa là `backend/app/services/runner.py`. Cửa này kiểm tra lại theo quyền **hiện tại** của người chạy.

- **Che dữ liệu cá nhân.** Tên, email, số điện thoại, ngày sinh bị che trước khi ra khỏi CSDL. Guard thay bảng `khach_hang` trong câu SQL bằng một bảng con đã che, nên đổi tên cột hay nối chuỗi không lách được. Hệ quả: lọc hoặc tìm theo tên, email thật cũng không ra kết quả; ngày sinh chỉ còn năm. Khách hàng xem đầy đủ thông tin của chính mình. Cột nào bị che do cờ `pii` trong `semantic_layer.yaml` quyết định.
- **Chặn câu tốn kém.** CSDL ước lượng chi phí (`EXPLAIN`) trước khi chạy, vượt `MAX_QUERY_COST` thì không chạy. Guard chặn thêm việc ghép hai bảng thiếu điều kiện nối. Giới hạn 5 giây vẫn còn vì ước lượng có thể sai.
- **Phê duyệt.** Quản lý hỏi câu cần bảng `khach_hang` hoặc `don_hang` thì phải ghi lý do và chờ admin. Admin duyệt **đúng một câu SQL** cho **đúng một người** trong 24 giờ, và chọn có cho xem thông tin cá nhân hay không (mặc định là không).

## Nhận xét và bất thường

Tính bằng công thức trong `backend/app/services/insight.py`, không gọi AI, nên con số luôn khớp bảng và dữ liệu không bị gửi ra ngoài. Điểm bất thường là điểm lệch hẳn trung vị của cả cột (z hiệu chỉnh trên 3,5 và lệch ít nhất 25%, cần từ 6 điểm). Tháng này và hôm nay không đem so sánh vì chưa hết kỳ.

## Báo cáo qua email

Mỗi người tự bật ở cuối trang **Bảng của tôi**: báo cáo hằng tuần, và cảnh báo khi một ô đã ghim có điểm bất thường mới (kiểm tra mỗi ngày một lần, điểm đã báo thì không báo lại).

- Chỉ gửi tới email của chính tài khoản, không nhập được địa chỉ khác.
- Câu truy vấn chạy lại theo quyền hiện tại. Dữ liệu phải xin duyệt **không bao giờ** đưa vào email, kể cả khi đã được duyệt.
- Gửi lỗi thì một giờ sau thử lại, lý do hiện trên trang.
- Muốn gửi thật, điền `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `ASSISTANT_URL` trong `.env`. Với Gmail, dùng [mật khẩu ứng dụng](https://myaccount.google.com/apppasswords). Để trống thì vẫn xem trước được.
- Backend phải đang chạy vào giờ gửi. Gói Render miễn phí ngủ khi không ai dùng, nên email sẽ đi trễ tới lúc có người mở web trong ngày hôm đó; hôm đó không ai mở thì bỏ lỡ.

## Học từ phản hồi

Người dùng bấm 👍 → câu vào mục **Câu mẫu** → admin đọc lại SQL rồi nhận → AI dùng ngay. Hệ thống từ chối câu thuộc bộ test (so mã băm trong `data/test_questions.sha256`), câu còn mã của một người cụ thể và SQL không qua được Guard. Đổi bộ test thì tạo lại file mã băm; có test nhắc nếu quên.

## Chi phí và bộ nhớ đệm

- Mỗi câu hỏi ghi token vào, token ra và số tiền ước lượng theo bảng giá của LiteLLM. Dùng gói miễn phí thì số này là giá trị quy đổi, không phải tiền thật.
- Câu hỏi giống hệt của cùng vai trò, cùng cửa hàng dùng lại câu SQL cũ trong 1 giờ, dữ liệu vẫn truy vấn lại (kết quả giữ tối đa 1 phút). Bấm 👎 hoặc sửa Semantic Layer thì AI làm lại từ đầu. Câu dùng lại không bị trừ vào giới hạn mỗi ngày.
- Model vừa quá tải được cho nghỉ 2 phút, trong lúc đó câu hỏi đi thẳng model dự phòng.
