# Các chức năng nâng cao của trợ lý

Cần chạy `supabase/migrations/005_tro_ly_nang_cao.sql` và `006_bao_cao_email.sql`. Nhớ cuộc trò chuyện cần `008_nho_cuoc_tro_chuyen.sql`, chạy **trước** khi đưa backend mới lên.

## Thay đổi API mà cả nhóm cần biết

- `POST /ask` có thêm trạng thái `needs_approval` và các trường `insight`, `anomalies`, `suggestions`, `approval_tables`. Các trường cũ giữ nguyên.
- `POST /ask` có thêm `comparison`: khác gì so với lần trước chạy cùng câu SQL.
- `POST /ask` có thêm `basis`: câu SQL tính trên bảng nào, lọc điều kiện gì, nói bằng lời; kèm câu hỏi để tính lại cho năm khác.
- `GET /admin/ai/overview` có thêm `theo_buoc`: thời gian từng bước (cần migration 009). `GET /reports` có thêm `telegram` và `bot`.
- `GET /semantic-layer` có thêm `version`; `PUT /semantic-layer` đã hoạt động (trước đây trả 501).
- Vai trò `quan_ly` có thêm `can_duyet` trong `data/semantic_layer.yaml`.

| API | Ai dùng | Việc |
| --- | --- | --- |
| `POST /ask/stream` | mọi người | Như `/ask`, gửi dần từng bước đang làm |
| `POST /sql` | admin, quản lý | Chạy câu SQL đã sửa tay |
| `POST /export` | mọi người | Tải CSV hoặc Excel, tối đa 5.000 dòng |
| `GET/POST/DELETE /favorites` | mọi người | Câu đã lưu và câu hay hỏi |
| `POST /favorites/dismiss` | mọi người | Bỏ một câu khỏi mục "Bạn hay hỏi" |
| `GET /conversations`, `GET/DELETE /conversations/{id}` | mọi người | Các cuộc trò chuyện của chính mình: liệt kê, mở lại, xóa |
| `DELETE /history`, `DELETE /history/{id}` | mọi người | Xóa toàn bộ lịch sử hoặc một câu |
| `POST /history/{id}/refresh` | mọi người | Chạy lại câu SQL cũ để lấy số mới nhất, không gọi AI |
| `GET/POST/DELETE /pins`, `POST /pins/{id}/run`, `PUT /pins/order` | mọi người | Bảng của tôi |
| `POST /analysis` | admin, quản lý, người bán | Phân tích nguyên nhân với chỉ số và hai kỳ chọn sẵn, không gọi AI |
| `POST /check` | mọi người | Kiểm tra chéo một câu đã có kết quả (`query_id`), tính vào hạn mức câu hỏi trong ngày |
| `POST /boards/draft` | mọi người | Dựng bản nháp nhiều ô từ một câu mô tả; ghim từng ô qua `/pins` như cũ |
| `GET /telegram`, `POST/DELETE /telegram/link` | mọi người | Xem, nối, ngắt bot Telegram |
| `GET/PUT /reports`, `GET /reports/preview`, `POST /reports/test` | mọi người | Báo cáo qua email và bot Telegram cho ô đã ghim |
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

## Phân tích nguyên nhân

Câu hỏi dạng "Vì sao doanh thu tháng 2/2026 giảm?" không đi đường viết SQL. `/ask` và `/ask/stream` trả thêm trường `analysis`; các trường cũ vẫn có, nên web nào chưa biết trường này vẫn hiện được kết luận bằng chữ.

1. **Hiểu câu hỏi** (`ai/analyze.py`): chỉ số nào, kỳ nào so với kỳ nào. Câu quen thuộc đọc bằng luật, không gọi AI. Câu có chữ luật không hiểu (tên cửa hàng, tỉnh thành...) thì nhờ AI. AI không viết SQL và không thấy số liệu.
2. **Tính** (`backend/app/services/analysis.py`): 3 đến 7 câu SQL viết sẵn, mỗi câu đều qua Guard và quyền của người hỏi. Quản lý chỉ dùng các view tổng hợp theo tháng.
3. **Kết luận** viết từ kết quả tính, không qua AI.

Năm chỉ số: doanh thu, số đơn, tỷ lệ hủy, tỷ lệ trả hàng, tỷ lệ giao trễ.

Cách tính:

- **Yếu tố** (chỉ doanh thu): số ngày × đơn mỗi ngày × tỷ lệ giao thành công × giá trị mỗi đơn. Tách bằng phương pháp LMDI, các phần cộng lại đúng bằng mức thay đổi.
- **Nhóm "lệch hẳn mức chung"**: lệch khỏi mức thay đổi chung hơn 3 độ lệch chuẩn và ít nhất 10% tổng thay đổi. Nhờ vậy nhóm lớn không bị nêu tên chỉ vì nó lớn.
- **Nhóm "gánh phần lớn, ít đơn"**: chiếm từ 40% thay đổi nhưng chưa đủ chắc về thống kê, nên kết luận có kèm lưu ý.
- **Dao động bình thường**: tổng thay đổi dưới 2 độ lệch chuẩn hoặc dưới 3% thì nói thẳng là chưa đủ căn cứ.
- **Kỳ chưa hết**: so cùng số ngày đầu của hai kỳ. Quản lý chỉ xem được số theo tháng nên phải chọn kỳ đã trọn tháng.

Giới hạn: chỉ ra thay đổi nằm ở đâu, không chứng minh lý do phía sau. Chưa lọc riêng được theo danh mục hay sản phẩm. Độ lệch chuẩn coi các đơn độc lập với nhau; riêng doanh thu của quản lý phải ước lượng vì không đọc được từng đơn, nên hai vai trò có thể đánh dấu nhóm khác nhau.

## Dự báo

Câu "Dự báo doanh thu 3 tháng tới" không gọi AI. `/ask` và `/ask/stream` trả thêm trường `forecast`. Câu được đọc bằng luật (`ai/forecast.py`), số tính ở `backend/app/services/forecast.py`.

1. Lấy tổng theo tháng đúng quyền người hỏi, đổi ra mức mỗi ngày để tháng ngắn không bị coi là sụt giảm. Tháng này chưa hết nên không dùng làm số gốc.
2. Thử năm cách đoán đơn giản (giữ nguyên, trung bình 3 tháng, đường xu hướng, xu hướng yếu dần, cùng kỳ năm ngoái).
3. **Thử lùi:** đứng ở từng tháng cũ, chỉ dùng số liệu tới lúc đó để đoán, so với số thật. Chọn cách lệch ít nhất.
4. Khoảng dao động lấy từ sai số thử lùi, nhắm tới khoảng chứa số thật 8 trên 10 lần.

Giới hạn: chỉ có doanh thu và số đơn, tối đa 6 tháng, cần ít nhất 9 tháng số liệu. Với 23 tháng hiện có chỉ thử lùi được 8 lần, nên khoảng dao động là ước lượng thô, và sai số của cách được chọn hơi lạc quan vì nó được chọn trên chính những lần thử đó.

## Kiểm tra chéo

Nút "Kiểm tra chéo" dưới câu trả lời. AI viết lại câu SQL từ đầu, không được xem câu cũ, không có câu mẫu, và dùng model khác nếu có. Hai kết quả được so bằng `ai/matching.py` (cùng cách so với bộ đánh giá). Khác nhau thì viết thêm lần ba để lấy đa số.

| Kết luận | Nghĩa |
|---|---|
| `khop` | viết lại ra cùng kết quả |
| `da_so` | 2 trong 3 lần trùng với câu trả lời |
| `nguoc` | hai lần viết lại trùng nhau nhưng khác câu trả lời |
| `khac` | viết lại ra kết quả khác, không có đa số |
| `khong_ro` | câu viết lại không chạy được, hoặc AI thấy câu hỏi chưa rõ |

Mỗi lần tốn 1 đến 2 lượt gọi AI nên chỉ chạy khi bấm. Trùng kết quả không phải bằng chứng chắc chắn, vì AI có thể hiểu sai giống nhau. Nhật ký ghi với tiền tố "Kiểm tra chéo:", không hiện trong lịch sử của người dùng.

## Tạo bảng bằng một câu

Ở trang Bảng của tôi. Một lần gọi AI trả về tối đa 6 ô (`ai/board.py`). Mỗi ô qua Guard và quyền như câu hỏi thường, câu lỗi được AI sửa một lần. Chưa ghim gì cho tới khi người dùng chọn.

## Giọng nói

Dùng Web Speech API của trình duyệt, không qua backend. Micro cần `https` hoặc `localhost`, chạy tốt nhất trên Chrome và Edge; trình duyệt gửi âm thanh tới dịch vụ của Google hoặc Microsoft để nhận chữ. Chữ nghe được nằm trong ô câu hỏi để người dùng xem lại rồi mới gửi. Nút "Nghe đọc" chỉ hiện khi máy có giọng tiếng Việt.

## Bot Telegram

Cần migration 007 và `TELEGRAM_BOT_TOKEN`; thiếu token thì bot không chạy, các phần khác không đổi. Code ở `backend/app/api/telegram.py`.

- **Nối tài khoản:** nút ở trang Bảng của tôi tạo liên kết `t.me/<bot>?start=<mã>`. Mã dùng một lần, hết hạn sau 10 phút, CSDL chỉ giữ bản băm. Một cuộc trò chuyện chỉ nối với một tài khoản.
- **Ảnh biểu đồ:** câu có biểu đồ hoặc dự báo thì bot gửi kèm ảnh, vẽ bằng Pillow ngay trên máy chủ (`backend/app/services/chart_image.py`), không gửi số liệu cho dịch vụ bên ngoài. Kết quả một số, bảng chữ hay bảng có nhãn lặp thì chỉ gửi chữ. Ảnh hỏng thì câu trả lời bằng chữ vẫn được gửi.
- **Mỗi câu trả lời** có dòng "Chỉ tính ..." (điều kiện lọc nói bằng lời) và liên kết **Mở trên web** tới đúng cuộc trò chuyện. Lệnh `/sql` gửi câu SQL của câu trả lời vừa rồi.
- **Báo cáo và cảnh báo:** bật ở trang Bảng của tôi thì bot gửi báo cáo tuần (kèm tối đa 3 ảnh biểu đồ) và nhắn khi ô đã ghim có điểm bất thường mới. Không cần cấu hình email.
- **Quyền:** mỗi tin nhắn đọc lại vai trò và trạng thái khóa, tính vào hạn mức trong ngày, qua đủ Guard, RLS và che dữ liệu.
- **Không gửi dữ liệu phải xin duyệt**, kể cả khi đã được duyệt: người dùng mở web để xem.
- Chỉ trả lời trong trò chuyện riêng, không trả lời trong nhóm.
- **Nhận tin:** có `PUBLIC_URL` (Render tự đặt `RENDER_EXTERNAL_URL`) thì dùng webhook có mã bí mật ở header; không có thì backend tự hỏi Telegram.

## Báo cáo qua email và Telegram

Mỗi người tự bật ở cuối trang **Bảng của tôi**. Báo cáo gửi qua email (nếu máy chủ có SMTP và tài khoản có email đã xác nhận) và qua bot Telegram (nếu đã nối); kênh nào có thì gửi kênh đó. Nút **In hoặc lưu PDF** ở đầu trang in các ô đã ghim trên nền trắng, bỏ nút bấm và thanh điều hướng; chọn "Lưu dưới dạng PDF" trong hộp thoại in để có file.

Lịch gửi:: báo cáo hằng tuần, và cảnh báo khi một ô đã ghim có điểm bất thường mới (kiểm tra mỗi ngày một lần, điểm đã báo thì không báo lại).

- Báo cáo hằng tuần, và cảnh báo khi một ô đã ghim có điểm bất thường mới (kiểm tra mỗi ngày một lần, điểm đã báo thì không báo lại).
- Chỉ gửi tới email của chính tài khoản, không nhập được địa chỉ khác.
- Câu truy vấn chạy lại theo quyền hiện tại. Dữ liệu phải xin duyệt **không bao giờ** đưa vào email, kể cả khi đã được duyệt.
- Gửi lỗi thì một giờ sau thử lại, lý do hiện trên trang.
- Muốn gửi thật, điền `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `ASSISTANT_URL` trong `.env`. Với Gmail, dùng [mật khẩu ứng dụng](https://myaccount.google.com/apppasswords). Để trống thì vẫn xem trước được.
- Backend phải đang chạy vào giờ gửi. Gói Render miễn phí ngủ khi không ai dùng, nên báo cáo sẽ đi trễ tới lúc có người mở web trong ngày hôm đó; hôm đó không ai mở thì bỏ lỡ.

## Nhớ cuộc trò chuyện và so với lần trước

Mỗi câu trả lời được lưu vào `app.query_logs.answer` để mở lại cuộc trò chuyện. Code ở `backend/app/services/memory.py` và `backend/app/api/conversations.py`.

- **Số cũ chỉ để xem lại và để so.** Hỏi lại thì vẫn truy vấn CSDL. Mỗi lần hỏi là một mốc riêng, không ghi đè.
- **Chỉ so hai lần chạy cùng một câu SQL**, của cùng một người, cùng vai trò và cửa hàng. Hai câu hỏi gần giống nhau có thể tính khác nhau nên không so. Hệ thống lấy mốc gần nhất có số khác. Kết quả chạm giới hạn 200 dòng và câu phân tích, dự báo thì không so.
- **Không lưu bảng kết quả** khi câu SQL đụng tới cột cá nhân, dùng bảng phải xin duyệt, hoặc kết quả lớn hơn 60 KB. Khi mở lại, quyền được kiểm tra theo hiện tại: đổi vai trò hay bị rút quyền thì không xem được số cũ.
- **Xóa là ẩn khỏi tài khoản** và bỏ câu trả lời đã lưu. Dòng nhật ký vẫn còn vì hạn mức ngày và nhật ký admin đếm từ đó.
- AI chỉ nhớ 3 lượt gần nhất **trong cùng cuộc trò chuyện**, không nhớ sang cuộc khác.

## Học từ phản hồi

Người dùng bấm 👍 → câu vào mục **Câu mẫu** → admin đọc lại SQL rồi nhận → AI dùng ngay. Hệ thống từ chối câu thuộc bộ test (so mã băm trong `data/test_questions.sha256`), câu còn mã của một người cụ thể và SQL không qua được Guard. Đổi bộ test thì tạo lại file mã băm; có test nhắc nếu quên.

## Dựa trên dữ liệu nào

Dưới mỗi câu trả lời có dòng "Dựa trên ... · chỉ tính ...", đọc thẳng từ câu SQL đã chạy (`backend/app/services/basis.py`), không nhờ AI. Ví dụ: "chỉ tính trạng thái là “Đã giao”; ngày đặt từ 01/01/2025". Điều kiện không dịch được ra lời thì đếm thành "n điều kiện khác, xem trong câu SQL", không đoán. Câu SQL chỉ nói tới đúng một năm thì có nút **Xem năm ...** để hỏi tiếp cho năm liền trước, liền sau (lượt này vẫn gọi AI vì là câu hỏi mới).

Tên cột không dấu (`ngay_dat`) được viết có dấu theo một bảng từ trong `insight.py`; tên có chữ nào không có trong bảng thì giữ nguyên, không thêm dấu nửa vời.

## Sửa SQL máy móc

`ai/sql_fix.py` sửa một lỗi AI hay mắc mà tập dev tìm ra: so cột tháng dạng chữ `'YYYY-MM'` với ngày đầy đủ (`thang_gui >= '2025-01-01'` làm mất cả tháng 1). Chỉ đổi khi chắc cùng nghĩa (mốc đầu tháng với `>=`, `<`, `=`; mốc cuối tháng với `<=`, `>`), còn lại để nguyên.

## Tốc độ

- **Máy chủ ngủ:** mở web là gọi đánh thức ngay. Lượt gọi nào chờ quá 6 giây khi máy chủ chưa trả lời lần nào trong 10 phút thì web báo "Máy chủ đang khởi động lại", để người dùng không tưởng web treo.
- **Model lỗi:** mọi model dùng chung 45 giây (`LLM_TOTAL_SECONDS`); model đầu chậm thì model sau chỉ còn phần còn lại. Model báo hết tiền hay hết hạn mức ngày được cho nghỉ 1 giờ thay vì 2 phút.
- **Thời gian từng bước:** mỗi câu ghi thời gian AI viết SQL, kiểm duyệt và chạy, đọc kết quả vào `app.query_logs.steps` (migration 009). Trang quản trị → Trợ lý → Tình hình có bảng thời gian thường gặp và chậm nhất 5% câu của từng bước. Chưa chạy migration thì backend tự bỏ cột này và ghi nhật ký như cũ.

## Chi phí và bộ nhớ đệm

- Mỗi câu hỏi ghi token vào, token ra và số tiền ước lượng theo bảng giá của LiteLLM. Dùng gói miễn phí thì số này là giá trị quy đổi, không phải tiền thật.
- Câu hỏi cùng ý của cùng vai trò, cùng cửa hàng dùng lại câu SQL cũ trong 1 giờ. "Cùng ý" là sau khi bỏ chữ đệm ("cho tôi biết", "là bao nhiêu", "nhé" ở cuối câu) và gộp cách nói chắc chắn cùng nghĩa ("doanh số", "bán được bao nhiêu tiền" → "doanh thu"; "shop" → "cửa hàng"); số, ký hiệu so sánh và từ chỉ thời gian giữ nguyên. Có test bảo đảm không câu nào trong bộ dev, test và câu mẫu bị gộp nhầm với câu có SQL khác. Dữ liệu vẫn truy vấn lại (kết quả giữ tối đa 1 phút). Bấm 👎 hoặc sửa Semantic Layer thì AI làm lại từ đầu. Câu dùng lại không bị trừ vào giới hạn mỗi ngày.
- Model vừa quá tải được cho nghỉ 2 phút, trong lúc đó câu hỏi đi thẳng model dự phòng.
