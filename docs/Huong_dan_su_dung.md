# Hướng dẫn sử dụng

Dành cho người dùng web, không cần biết lập trình hay SQL. Muốn cài đặt dự án thì xem [README](../README.md).

## Mở web nào?

| Web | Địa chỉ | Ai dùng |
| --- | --- | --- |
| Chợ Mây | https://cho-may.leminhtriet3105206.workers.dev | Khách mua hàng |
| Trợ lý hỏi dữ liệu | https://tro-ly.leminhtriet3105206.workers.dev | Mọi người có tài khoản |
| Quản trị sàn | https://quan-tri.leminhtriet3105206.workers.dev | Admin; quản lý chỉ xem Tổng quan và Báo cáo |
| Kênh người bán | https://ban-hang.leminhtriet3105206.workers.dev | Người bán |

Một tài khoản dùng chung cho cả bốn web, nhưng phải đăng nhập ở từng web. Máy chủ ngủ khi không ai dùng, nên lần mở đầu tiên có thể chờ khoảng một phút.

**Chưa có tài khoản?** Vào Chợ Mây, bấm **Đăng ký**. Tài khoản mới là khách hàng. Muốn bán hàng thì nộp đơn mở cửa hàng ([xem bên dưới](#mở-cửa-hàng)). Vai trò quản lý và admin do admin cấp.

**Quên mật khẩu?** Bấm **Quên mật khẩu?** ở trang đăng nhập của web bất kỳ, nhập email, rồi mở liên kết trong thư để đặt mật khẩu mới. Mật khẩu mới dùng cho cả bốn web.

Xem nhanh theo việc cần làm:

- [Hỏi dữ liệu bằng tiếng Việt](#hỏi-dữ-liệu)
- [Theo dõi số liệu trên bảng riêng](#bảng-của-tôi)
- [Hỏi qua Telegram](#hỏi-qua-telegram)
- [Mua hàng](#mua-hàng) và [bán hàng](#bán-hàng)
- [Quản trị](#dành-cho-admin)
- [Khi gặp lỗi](#khi-gặp-lỗi)

## Hỏi dữ liệu

Vào web Trợ lý, mục **Hỏi đáp**, gõ câu hỏi rồi bấm Enter. Không cần gõ dấu. Trợ lý trả lời bằng lời nhận xét, biểu đồ và bảng số.

Bạn chỉ nhận được dữ liệu mình được phép xem:

| Vai trò | Hỏi được | Câu thử |
| --- | --- | --- |
| Khách hàng | Đơn và chi tiêu của chính mình | Tổng số tiền tôi đã chi theo từng năm |
| Người bán | Dữ liệu của cửa hàng mình | 10 sản phẩm bán chạy nhất của cửa hàng tôi |
| Quản lý | Số tổng hợp toàn sàn; từng khách, từng đơn phải [xin duyệt](#xin-xem-dữ-liệu-nhạy-cảm) | Tỷ lệ hủy đơn từng tháng của năm 2026 |
| Admin | Toàn bộ; tên, email, số điện thoại của khách vẫn bị che | Top 5 cửa hàng có doanh thu cao nhất năm 2026 |

### Không biết hỏi gì?

- Mục **Hỏi được gì** liệt kê các chủ đề bạn hỏi được với quyền của mình, mỗi chủ đề vài câu ví dụ. Bấm một câu để đưa vào ô hỏi đáp, sửa theo ý rồi hỏi. Cuối trang có cách hệ thống tính các chỉ số (doanh thu, tỷ lệ hủy…) và các từ quen thuộc hệ thống hiểu được ("giao trễ", "năm ngoái", "Sài Gòn"…).
- Gõ từ hai chữ trở lên, ô câu hỏi hiện tối đa 6 gợi ý: câu bạn đã lưu, câu bạn từng hỏi, rồi câu mẫu. Dùng phím lên xuống để chọn, Enter hoặc Tab để đưa câu vào ô, Esc để đóng. Gợi ý không gọi AI nên không tốn lượt hỏi, và không bao giờ hiện câu của người khác.

### Hỏi sao cho đúng ý

- **Nói rõ thời gian và thứ cần xem:** "Doanh thu theo danh mục trong năm 2026" tốt hơn "doanh thu thế nào".
- **Hỏi nối tiếp được:** sau câu trên, gõ tiếp "chỉ lấy 3 tháng gần đây".
- **Đổi chủ đề** thì bấm **Cuộc trò chuyện mới**, để trợ lý không hiểu theo câu cũ.
- Trợ lý hỏi lại thì trả lời ngay vào ô câu hỏi.

### Ba kiểu câu hỏi đặc biệt

| Muốn biết | Gõ | Nhận được |
| --- | --- | --- |
| Vì sao số thay đổi | Vì sao tỷ lệ giao trễ tháng 3/2026 giảm? | Nhóm nào góp nhiều vào thay đổi, so sánh từng ngày |
| Sắp tới ra sao | Dự báo doanh thu 3 tháng tới | Con số dự kiến, khoảng dao động và sai số khi thử trên số cũ |
| Nhiều số cùng lúc | Dùng **Tạo bảng bằng một câu** ở [Bảng của tôi](#bảng-của-tôi) | Nhiều ô số liệu để chọn |

Câu "vì sao" dùng được với doanh thu, số đơn, tỷ lệ hủy, trả hàng và giao trễ. Câu dự báo dùng được với doanh thu và số đơn, tối đa 6 tháng. Hai kiểu này dành cho admin, quản lý và người bán. Phân tích chỉ ra số thay đổi **ở đâu**, không khẳng định lý do thật sự phía sau.

### Làm gì với câu trả lời

| Nút | Tác dụng |
| --- | --- |
| **Tải Excel**, **Tải CSV** | Lưu kết quả về máy, tối đa 5.000 dòng |
| **Ghim lên bảng của tôi** | Theo dõi tiếp ở Bảng của tôi |
| **Lưu câu hỏi** | Câu hiện sẵn khi mở cuộc trò chuyện mới |
| **Kiểm tra chéo** | AI viết lại câu truy vấn từ đầu rồi so hai kết quả. Nên dùng trước khi lấy số đi báo cáo |
| **Xem câu SQL** | Xem cách trợ lý lấy số. Admin và quản lý sửa được rồi chạy lại |
| 👍 👎 | Báo câu trả lời đúng hay sai. Chọn xong bấm **Gửi đánh giá** |

AI có thể hiểu sai câu hỏi. Kiểm tra chéo báo **Khớp** thì đáng tin hơn, nhưng không phải bảo đảm chắc chắn.

### Hỏi bằng giọng nói

Bấm nút micro cạnh ô câu hỏi, cho phép dùng micro rồi nói. Xem lại chữ nhận được trước khi gửi. Nên dùng Chrome hoặc Edge. Trình duyệt gửi âm thanh tới Google hoặc Microsoft để nhận chữ, nên đừng đọc thông tin riêng tư. Nút **Nghe đọc** chỉ hiện khi máy có giọng tiếng Việt.

### Xem lại câu đã hỏi

Bấm **Các cuộc trò chuyện** ở trang Hỏi đáp để mở lại một cuộc cũ rồi hỏi tiếp. Câu trả lời cũ có ghi giờ; bấm **Xem số mới nhất** để lấy số hiện tại và xem đã tăng hay giảm so với lần trước.

Mục **Lịch sử** hiện 50 câu gần nhất. Tìm theo chữ, lọc theo trạng thái, hoặc bấm **Hỏi lại**. Bấm **Xóa** để bỏ một câu, hoặc **Xóa toàn bộ lịch sử**. Đã xóa thì không lấy lại được, nhưng admin vẫn thấy câu hỏi trong nhật ký kiểm tra.

Muốn bỏ một câu ở mục **Bạn hay hỏi** thì bấm dấu × cạnh câu đó.

## Bảng của tôi

Nơi giữ các số liệu bạn hay xem. Mỗi lần mở trang, số được lấy lại mới.

**Thêm ô (tối đa 20):** bấm **Ghim lên bảng của tôi** dưới một câu trả lời. Hoặc gõ điều muốn theo dõi vào **Tạo bảng bằng một câu**, ví dụ "Sản phẩm bán chạy, tồn kho thấp và đánh giá kém", bấm **Dựng bảng**, chọn các ô muốn giữ rồi ghim.

**Sắp xếp:** dùng hai nút mũi tên ở mỗi ô. **Bỏ ghim** để gỡ ô. Ô có số lệch hẳn bình thường sẽ hiện mục **Điểm bất thường**.

**Báo cáo qua email:** ở cuối trang, chọn ngày giờ nhận báo cáo hằng tuần, hoặc bật **Báo khi có số liệu bất thường mới**, rồi bấm **Lưu lịch gửi**. Bấm **Xem trước** để xem nội dung. Email chỉ gửi được khi nhóm đã cấu hình máy chủ gửi thư.

## Hỏi qua Telegram

Nối một lần:

1. Đăng nhập web Trợ lý, vào **Bảng của tôi**, kéo xuống cuối trang.
2. Bấm **Nối với Telegram**, rồi **Mở Telegram rồi bấm Start**.
3. Trong Telegram bấm **Start**. Bot báo "Đã nối với tài khoản của bạn".

Sau đó nhắn câu hỏi như trên web, hoặc dùng lệnh:

| Lệnh | Tác dụng |
| --- | --- |
| `/vidu` | Xem vài câu ví dụ hợp với quyền của bạn, mỗi lần một khác; ba câu đầu thành nút bấm là hỏi ngay |
| `/bang` | Xem nhanh các ô đã ghim |
| `/moi` | Bắt đầu cuộc trò chuyện mới |
| `/trogiup` | Xem cách dùng |
| `/huy` | Ngắt kết nối với tài khoản |

**Đừng gửi liên kết nối cho người khác:** ai bấm vào sẽ hỏi được bằng quyền của bạn. Mỗi người tự nối bằng tài khoản của mình. Liên kết dùng một lần, hết hạn sau 10 phút. Bot không trả lời trong nhóm, và dữ liệu phải xin duyệt chỉ xem được trên web.

## Xin xem dữ liệu nhạy cảm

Dành cho quản lý. Câu hỏi chạm tới từng khách hoặc từng đơn sẽ báo cần admin duyệt.

1. Ghi lý do cần dữ liệu, bấm **Gửi yêu cầu duyệt**.
2. Chờ admin duyệt, rồi mở mục **Phê duyệt** để xem kết quả.

Mỗi lần duyệt chỉ dùng cho đúng câu đó, trong 24 giờ.

## Mua hàng

Trên web Chợ Mây. Đây là sàn mô phỏng: **không thu tiền thật, không giao hàng thật**.

1. **Tìm món:** gõ vào ô tìm kiếm hoặc chọn danh mục, rồi lọc theo giá, đánh giá, hàng Mall, hàng giảm giá. Bấm trái tim để lưu món thích.
2. **Cho vào giỏ** hoặc bấm **Mua ngay**.
3. **Thanh toán:** điền địa chỉ, chọn mã giảm giá và cách trả tiền. Không cần nhập số thẻ.
4. **Theo dõi** ở **Đơn mua**:

| Đơn đang ở | Bạn làm được |
| --- | --- |
| Chờ xác nhận | Hủy đơn |
| Đang giao | Bấm **Đã nhận được hàng** khi nhận được |
| Đã giao | Đánh giá, hoặc yêu cầu trả hàng, hoàn tiền |

### Trang Tài khoản

Bấm tên bạn ở góc trên, chọn **Tài khoản của tôi**. Cột trái có các mục:

- **Tổng quan:** hạng thành viên (Đồng, Bạc, Vàng, Kim cương, tính theo tiền đơn đã giao) và số tiền cần mua thêm để lên hạng, tổng chi tiêu, tiền tiết kiệm nhờ mã, chi tiêu 12 tháng (rê chuột vào cột để xem số), loại hàng, cửa hàng, thương hiệu bạn hay mua, thói quen mua sắm.
- **Mua lại:** món đã nhận mà cửa hàng vẫn bán. Món rẻ hơn lần trước sẽ có ghi chú.
- **Ưu đãi cho bạn:** mã giảm giá còn hạn, mã của cửa hàng bạn hay mua đứng đầu.
- **Hồ sơ và địa chỉ**, **Đổi mật khẩu**. Mật khẩu mới dùng cho cả bốn web.

### Gợi ý sản phẩm

Kệ gợi ý nằm ở cuối trang chủ, trang sản phẩm, giỏ hàng, trang Đã thích và trang Tổng quan. Dưới tên mỗi món có một dòng nói vì sao món đó được gợi ý.

- Gợi ý dựa trên món bạn vừa xem và đã thích (lưu trong trình duyệt), món đã mua (khi đăng nhập), cộng thêm món bán chạy, được chấm cao hoặc đang giảm giá để bạn khám phá.
- Mỗi lần vào trang, thứ tự được xáo lại, nên không lần nào giống lần nào. Món hợp gu hơn có nhiều khả năng đứng đầu hơn, nhưng không chắc chắn đứng đầu.
- Không gợi ý lại món bạn đã mua, đã thích hoặc vừa xem. Một cửa hàng không chiếm quá 3 món trong một lượt.

### Tin nhắn và chăm sóc khách hàng

Đăng nhập rồi bấm nút **Tin nhắn** ở góc dưới bên phải. Các cuộc trò chuyện nằm ở cột trái.

- **Nhắn cửa hàng:** bấm **Chat với shop** ở trang sản phẩm hoặc trang cửa hàng, hoặc **Nhắn shop** ở một đơn trong **Đơn mua**. Món hay đơn đó được gửi kèm tin đầu tiên để shop biết bạn hỏi gì. Người bán trả lời ở web người bán. Shop đã đọc thì dưới tin của bạn hiện **Đã xem**.
- **Chăm sóc khách hàng:** trợ lý AI trả lời trước, dựa trên chính sách của sàn và các đơn gần đây của bạn. AI chỉ hướng dẫn, không tự hủy đơn hay hoàn tiền được.
- **Gặp người thật:** bấm **Gặp nhân viên**, hoặc nhắn những câu như "gặp nhân viên", "khiếu nại", "lừa đảo", "bị trừ tiền". Cuộc trò chuyện chuyển sang nhân viên ngay, không qua AI. AI tự thấy không giúp được, hoặc AI đang lỗi, cũng chuyển cho nhân viên.
- Tin mới hiện ngay, không cần tải lại trang. Bên kia đang gõ thì hiện "đang soạn tin…". Mạng chập chờn hoặc máy chủ vừa thức dậy thì tin hiện chậm vài giây, rồi tự nhanh lại. Mỗi phút gửi được tối đa 12 tin.

## Bán hàng

### Mở cửa hàng

Đăng nhập Chợ Mây, mở menu tên tài khoản ở góc trên, chọn **Mở cửa hàng** (hoặc **Mở cửa hàng** ở chân trang). Điền tên cửa hàng, nơi gửi hàng và mặt hàng, rồi **Gửi đơn**. Admin duyệt xong thì bạn vào được Kênh người bán. Đơn bị từ chối có ghi lý do, sửa rồi gửi lại được.

### Kênh người bán

Kênh người bán là web riêng, mở từ **Kênh người bán** ở góc trên Chợ Mây hoặc vào thẳng địa chỉ ở bảng đầu trang. Lần đầu mở phải đăng nhập lại, vì mỗi web giữ phiên đăng nhập riêng. Người mua đã đăng nhập không thấy lối vào này trên Chợ Mây.

| Mục | Việc làm ở đây |
| --- | --- |
| Tổng quan | Doanh thu tháng này, món bán chạy, món sắp hết |
| Tin nhắn | Trả lời khách nhắn cho shop; số trên menu là tin chưa đọc |
| Đơn hàng | Xác nhận và gửi hàng, báo đã giao, hủy đơn, in phiếu giao |
| Trả hàng | Nhận lại hàng hoặc từ chối yêu cầu |
| Sản phẩm | Thêm, sửa, nhân bản, cập nhật tồn kho, ngừng bán |
| Mã giảm giá | Tạo mã giảm theo phần trăm hoặc số tiền |
| Đánh giá | Đọc và trả lời khách |
| Khách hàng, Báo cáo | Xem ai mua, bán được gì, tải CSV |
| Thiết lập cửa hàng | Sửa thông tin, tạm nghỉ bán |

Việc cần làm trước là **Đơn hàng**: số trên menu là số đơn đang chờ bạn xác nhận. Khung trợ lý ngay trong Kênh người bán giúp hỏi nhanh về cửa hàng của bạn.

## Dành cho admin

### Web Quản trị sàn

Trang **Tổng quan** liệt kê việc đang chờ: đơn quá hạn xác nhận, yêu cầu trả hàng, đơn mở cửa hàng, đánh giá xấu. Bấm vào từng dòng để tới đúng chỗ xử lý.

| Cần làm | Vào mục |
| --- | --- |
| Can thiệp vào đơn, xử lý trả hàng | Đơn hàng, Trả hàng |
| Ẩn đánh giá vi phạm | Đánh giá |
| Quản lý hàng, ngành hàng | Sản phẩm, Danh mục |
| Duyệt người bán mới, sửa cửa hàng | Duyệt mở shop, Cửa hàng |
| Tạo mã giảm giá của sàn | Mã giảm giá |
| Cấp vai trò, khóa hoặc mở khóa tài khoản | Tài khoản |
| Trả lời khách cần người thật | Hỗ trợ khách hàng |
| Xem ai đã sửa gì | Nhật ký thao tác |
| Đổi phí giao, số câu hỏi AI mỗi người mỗi ngày | Cài đặt sàn |

### Hỗ trợ khách hàng

Mục **Hỗ trợ khách hàng** chỉ dành cho admin. Số trên menu là số khách đang chờ nhân viên, tự cập nhật mỗi phút.

- **Chờ nhân viên:** khách bấm Gặp nhân viên, hoặc AI chuyển sang. Mỗi dòng ghi lý do chuyển và khách đã chờ bao lâu. Khách chờ lâu nhất đứng đầu.
- Bấm vào một khách để xem cả cuộc trò chuyện (gồm phần AI đã trả lời) và các đơn gần đây của khách. Gửi tin đầu tiên là nhận cuộc đó, AI thôi trả lời.
- **Trả lại cho AI:** xử lý xong mà khách có thể hỏi tiếp. **Kết thúc:** đóng phiên; khách nhắn lại thì AI tiếp nhận.
- Admin không đọc được tin nhắn riêng giữa khách và cửa hàng.

### Quản lý trợ lý AI (trên web Trợ lý)

| Mục | Việc làm ở đây |
| --- | --- |
| Phê duyệt | Đọc lý do và câu SQL, rồi duyệt hoặc từ chối. Thông tin cá nhân vẫn bị che, trừ khi bạn đánh dấu cho xem |
| Tổng quan | Số câu hỏi, tỷ lệ trả lời được, chi phí AI |
| Nhật ký | Từng câu đã hỏi và SQL đã chạy |
| Semantic Layer | Sửa phần mô tả dữ liệu cho AI. Lưu xong dùng ngay, quay lại bản cũ được |
| Câu mẫu | Nhận các câu người dùng bấm 👍 làm ví dụ cho AI. **Đọc lại SQL trước khi nhận** |

## Khi gặp lỗi

| Bạn thấy | Cách xử lý |
| --- | --- |
| Web mở nhưng chờ lâu | Máy chủ đang thức dậy. Chờ khoảng một phút rồi tải lại trang |
| AI đang quá tải hoặc hết lượt | Chờ rồi hỏi lại. Dự báo và nhiều câu "vì sao" không cần AI nên vẫn dùng được |
| Đã dùng hết số câu trong ngày | Chờ sang ngày mai, hoặc nhờ admin tăng ở Cài đặt sàn |
| Không có quyền xem | Dữ liệu nằm ngoài vai trò của bạn. Hỏi trong phạm vi của mình |
| Tên, email hiện dạng `m***@...` | Thông tin cá nhân được che, không phải lỗi |
| Số có vẻ sai | Bấm **Kiểm tra chéo**, hỏi lại rõ hơn, rồi bấm 👎 để báo |
| Bot Telegram không nhận ra bạn | Nối lại từ **Bảng của tôi** |
| Web quản trị không cho vào | Tài khoản chưa có vai trò admin hoặc quản lý |
