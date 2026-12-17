# Báo cáo xác minh bộ câu hỏi đánh giá (NV3.10)

Sinh bởi `eval/verify_questions.py` lúc 2026-12-17 21:34. CSDL: migration 001→003 + `data/seed/seed.py` (SEED=2026), chạy bằng role `readonly_ai` dưới đúng vai trò của từng câu; Guard dùng `data/semantic_layer_v2.yaml`.

**Kết quả: 150/150 câu đạt.**

| Tập | Dễ | Trung bình | Khó | Tổng |
| --- | ---: | ---: | ---: | ---: |
| dev | 30 | 40 | 30 | 100 |
| test | 15 | 20 | 15 | 50 |

Vai trò: admin 116, sinh_vien 13, can_bo_khoa 12, lanh_dao 9.

Tags: `abbreviation` 9, `anomaly` 1, `avg` 5, `compare` 4, `compare_period` 10, `conditional_agg` 10, `count` 17, `count_distinct` 5, `cte` 16, `date` 6, `date_arith` 2, `distinct` 1, `exists` 1, `filter` 32, `group_by` 30, `having` 11, `hoc_bong` 13, `hoc_phi` 30, `join` 51, `lag` 2, `left_join` 2, `max` 3, `metric` 27, `no_diacritics` 8, `order_by` 24, `rank` 2, `ratio` 10, `retake` 7, `rls` 25, `running_total` 1, `self_join` 7, `set_op` 1, `subquery` 6, `sum` 8, `synonym` 12, `threshold` 2, `ties` 2, `top_1` 14, `top_n` 6, `top_per_group` 4, `view` 17, `weighted_avg` 7, `window` 10.

## Từng câu

| id | Tập | Độ khó | Vai trò | Câu hỏi | Số dòng | Dòng đầu của đáp án | Đạt |
| --- | --- | --- | --- | --- | ---: | --- | :---: |
| q001 | dev | easy | admin | Trường có bao nhiêu khoa? | 1 | 6 | ✅ |
| q002 | dev | easy | admin | Mỗi khoa có bao nhiêu sinh viên? | 6 | Công nghệ thông tin, 347 … (+5 dòng) | ✅ |
| q003 | dev | medium | admin | Tỷ lệ rớt môn Giải tích của khoa CNTT theo từng học kỳ là bao nhiêu? | 3 | 2024-2, 0.12121212121212121212 … (+2 dòng) | ✅ |
| q004 | dev | medium | admin | Khoa nào có điểm trung bình môn Lập trình cơ bản cao nhất trong học kỳ 2025-1? | 1 | Quản trị kinh doanh | ✅ |
| q005 | dev | hard | admin | Trong khoa CNTT, môn nào có tỷ lệ rớt ở học kỳ 2025-2 tăng nhiều nhất so với cùng kỳ năm trước (2024-2)? Chỉ xét môn có ít nhất 20 lượt học mỗi kỳ. | 1 | Giải tích | ✅ |
| q006 | test | easy | admin | Hiện có bao nhiêu sinh viên đang học? | 1 | 1585 | ✅ |
| q007 | test | easy | admin | Khoa Kinh tế có những ngành nào? | 2 | Kinh tế quốc tế … (+1 dòng) | ✅ |
| q008 | dev | easy | admin | Trường có bao nhiêu giảng viên có học vị Tiến sĩ? | 1 | 22 | ✅ |
| q009 | test | easy | admin | Môn Cơ sở dữ liệu có bao nhiêu tín chỉ? | 1 | 3 | ✅ |
| q010 | dev | easy | admin | Hạn nộp học phí của học kỳ 2025-2 là ngày nào? | 1 | 2025-10-15 | ✅ |
| q011 | dev | easy | admin | Trường có bao nhiêu môn đại cương? | 1 | 10 | ✅ |
| q012 | test | easy | admin | Trường có bao nhiêu sinh viên nam, bao nhiêu sinh viên nữ? | 2 | Nam, 950 … (+1 dòng) | ✅ |
| q013 | dev | easy | admin | Mỗi khóa nhập học có bao nhiêu sinh viên? | 5 | 2021, 391 … (+4 dòng) | ✅ |
| q014 | dev | easy | admin | Những ngành nào có đơn giá tín chỉ cao nhất? | 2 | Kỹ thuật phần mềm … (+1 dòng) | ✅ |
| q015 | dev | easy | admin | Có bao nhiêu lớp học phần được mở trong học kỳ 2025-1? | 1 | 108 | ✅ |
| q016 | dev | easy | admin | Có bao nhiêu lượt đăng ký học phần đã bị hủy? | 1 | 232 | ✅ |
| q017 | dev | easy | admin | Tổng tiền học bổng đã cấp trong học kỳ 2025-1 là bao nhiêu? | 1 | 473000000 | ✅ |
| q018 | test | easy | admin | Có bao nhiêu suất học bổng xếp loại Xuất sắc? | 1 | 94 | ✅ |
| q019 | dev | easy | admin | Điểm trung bình môn Giải tích của toàn trường trong học kỳ 2025-2 là bao nhiêu? | 1 | 5.5921717171717172 | ✅ |
| q020 | test | easy | admin | Có bao nhiêu sinh viên đã tốt nghiệp? | 1 | 389 | ✅ |
| q021 | test | easy | admin | Mỗi khoa có bao nhiêu giảng viên? | 6 | Kinh tế, 10 … (+5 dòng) | ✅ |
| q022 | dev | easy | admin | Ngành Kỹ thuật phần mềm cần bao nhiêu tín chỉ để tốt nghiệp? | 1 | 140 | ✅ |
| q023 | dev | easy | admin | Khoa Luật phụ trách những môn chuyên ngành nào? | 8 | Luật hiến pháp … (+7 dòng) | ✅ |
| q024 | dev | easy | admin | Có bao nhiêu sinh viên chưa nộp đồng học phí nào trong học kỳ 2025-2? | 1 | 110 | ✅ |
| q025 | dev | easy | admin | Tổng số tiền học phí còn nợ của học kỳ 2025-2 là bao nhiêu? | 1 | 654991000 | ✅ |
| q026 | dev | easy | admin | Sinh viên SV00001 học lớp nào? | 1 | KTPM23A | ✅ |
| q027 | dev | easy | admin | Mỗi học kỳ có bao nhiêu lượt học có điểm? | 4 | 2024-1, 3626 … (+3 dòng) | ✅ |
| q028 | test | easy | admin | Lớp KTPM23A có bao nhiêu sinh viên? | 1 | 37 | ✅ |
| q029 | test | easy | admin | Có bao nhiêu sinh viên đang bảo lưu? | 1 | 21 | ✅ |
| q030 | dev | easy | admin | Cố vấn học tập của lớp KTPM23A là ai? | 1 | Vũ Thị Lan | ✅ |
| q031 | test | easy | admin | Liệt kê các Phó giáo sư của khoa Công nghệ thông tin. | 1 | Phan Hữu Trung | ✅ |
| q032 | dev | easy | admin | Mỗi học kỳ mở bao nhiêu lớp học phần? | 4 | 2024-1, 81 … (+3 dòng) | ✅ |
| q033 | dev | easy | admin | Học phí trung bình mỗi sinh viên phải nộp trong học kỳ 2025-1 là bao nhiêu? | 1 | 3819884.105960264901 | ✅ |
| q034 | dev | easy | admin | Khoa Luật có bao nhiêu sinh viên? | 1 | 344 | ✅ |
| q035 | test | easy | admin | Có bao nhiêu lượt học bị điểm 0? | 1 | 62 | ✅ |
| q036 | dev | easy | admin | Ai dạy lớp học phần KT101-2025-1-03? | 1 | Trần Thành Duy | ✅ |
| q037 | dev | easy | sinh_vien (SV00001) | Điểm các môn của tôi trong học kỳ 2025-2? | 3 | Hệ điều hành, 7.10 … (+2 dòng) | ✅ |
| q038 | dev | easy | sinh_vien (SV00001) | Học kỳ 2025-2 tôi phải nộp bao nhiêu tiền học phí? | 1 | 4680000 | ✅ |
| q039 | test | easy | sinh_vien (SV00080) | Tôi đã nhận những học bổng nào? | 3 | 2024-2, Khuyến khích học tập, Giỏi, 3000000 … (+2 dòng) | ✅ |
| q040 | test | easy | can_bo_khoa (khoa 1) | Khoa mình có bao nhiêu sinh viên đang học? | 1 | 273 | ✅ |
| q041 | dev | easy | can_bo_khoa (khoa 1) | Mỗi ngành trong khoa có bao nhiêu sinh viên? | 2 | Khoa học máy tính, 172 … (+1 dòng) | ✅ |
| q042 | dev | easy | lanh_dao | Tỷ lệ hoàn thành học phí của từng khoa trong học kỳ 2025-2? | 6 | Công nghệ thông tin, 0.8136 … (+5 dòng) | ✅ |
| q043 | test | easy | admin | co bao nhieu sinh vien dang hoc | 1 | 1585 | ✅ |
| q044 | dev | easy | admin | SV mỗi khoa? | 6 | Công nghệ thông tin, 347 … (+5 dòng) | ✅ |
| q045 | dev | easy | admin | Bao nhiêu GV là TS? | 1 | 22 | ✅ |
| q046 | dev | easy | admin | tong tien no hoc phi ky nay | 1 | 654991000 | ✅ |
| q047 | dev | easy | sinh_vien (SV00001) | diem cac mon cua toi ky nay | 3 | Hệ điều hành, 7.10 … (+2 dòng) | ✅ |
| q048 | test | easy | admin | Có bao nhiêu sinh viên sinh năm 2005? | 1 | 407 | ✅ |
| q049 | dev | medium | admin | Những môn nào có tỷ lệ rớt trên 10% trong học kỳ 2025-2, chỉ xét môn có ít nhất 30 lượt học? | 3 | Cơ sở dữ liệu, 0.11428571428571428571 … (+2 dòng) | ✅ |
| q050 | dev | medium | admin | Điểm trung bình tích lũy của từng khoa, tính trên tất cả các học kỳ? | 6 | Công nghệ thông tin, 6.3947519357613995 … (+5 dòng) | ✅ |
| q051 | dev | medium | admin | Khoa nào có tỷ lệ sinh viên trễ hạn nộp học phí cao nhất trong học kỳ 2025-2? | 1 | Quản trị kinh doanh | ✅ |
| q052 | dev | medium | admin | Số sinh viên còn nợ học phí học kỳ 2025-2 theo từng khoa? | 6 | Công nghệ thông tin, 41 … (+5 dòng) | ✅ |
| q053 | test | medium | admin | Giảng viên nào dạy nhiều lớp học phần nhất trong học kỳ 2025-2? | 1 | Lê Thị Vy, 6 | ✅ |
| q054 | dev | medium | admin | Mỗi giảng viên khoa CNTT dạy bao nhiêu lớp học phần trong học kỳ 2025-2? | 10 | Phan Hữu Trung, 2 … (+9 dòng) | ✅ |
| q055 | test | medium | admin | Mỗi lớp học phần môn Giải tích học kỳ 2025-2 có bao nhiêu sinh viên đăng ký (không tính lượt đã hủy)? | 7 | GT101-2025-2-01, 58 … (+6 dòng) | ✅ |
| q056 | test | medium | admin | Số suất học bổng khuyến khích học tập theo khoa trong học kỳ 2025-1? | 6 | Công nghệ thông tin, 19 … (+5 dòng) | ✅ |
| q057 | dev | medium | admin | Tỷ lệ sinh viên nữ của mỗi khoa là bao nhiêu? | 6 | Công nghệ thông tin, 0.47550432276657060519 … (+5 dòng) | ✅ |
| q058 | dev | medium | admin | Mỗi lớp khóa 2024 của khoa Ngoại ngữ có bao nhiêu sinh viên? | 2 | NNA24A, 39 … (+1 dòng) | ✅ |
| q059 | test | medium | admin | Mỗi ngành có bao nhiêu sinh viên đang học? | 12 | Điện tử - Viễn thông, 130 … (+11 dòng) | ✅ |
| q060 | dev | medium | admin | Điểm trung bình môn Lập trình cơ bản của sinh viên nam và nữ khác nhau thế nào? | 2 | Nam, 6.2195928753180662 … (+1 dòng) | ✅ |
| q061 | test | medium | admin | Môn nào có nhiều lượt học nhất trong học kỳ 2025-1? | 1 | Kỹ năng mềm | ✅ |
| q062 | dev | medium | admin | Có bao nhiêu sinh viên rớt ít nhất một môn trong học kỳ 2025-2? | 1 | 175 | ✅ |
| q063 | dev | medium | admin | Học phí trung bình mỗi sinh viên theo ngành trong học kỳ 2025-2? | 12 | Điện tử - Viễn thông, 4004705.882352941176 … (+11 dòng) | ✅ |
| q064 | dev | medium | admin | Có bao nhiêu sinh viên nộp đủ học phí nhưng sau hạn trong học kỳ 2025-1? | 1 | 114 | ✅ |
| q065 | test | medium | admin | Mỗi học kỳ có bao nhiêu suất học bổng khuyến khích loại Giỏi và loại Xuất sắc? | 8 | 2024-1, Giỏi, 129 … (+7 dòng) | ✅ |
| q066 | dev | medium | admin | Điểm trung bình môn Cơ sở dữ liệu của lớp KTPM23A theo từng học kỳ? | 3 | 2024-2, 6.0388888888888889 … (+2 dòng) | ✅ |
| q067 | dev | medium | admin | Mỗi học kỳ có bao nhiêu lượt hủy đăng ký học phần? | 4 | 2024-1, 53 … (+3 dòng) | ✅ |
| q068 | test | medium | admin | 5 môn có tỷ lệ hủy đăng ký cao nhất, chỉ xét môn có ít nhất 100 lượt đăng ký? | 5 | Mạng máy tính, 0.03546099290780141844 … (+4 dòng) | ✅ |
| q069 | dev | medium | admin | Mỗi học kỳ có bao nhiêu lớp học phần do giảng viên có học vị Tiến sĩ dạy? | 4 | 2024-1, 31 … (+3 dòng) | ✅ |
| q070 | test | medium | admin | Khoa nào có điểm trung bình môn Tiếng Anh 1 thấp nhất trong học kỳ 2025-1? | 1 | Kinh tế | ✅ |
| q071 | dev | medium | admin | So sánh điểm trung bình môn Giải tích của sinh viên khoa CNTT ở học kỳ 2024-2 và 2025-2. | 2 | 2024-2, 6.0090909090909091 … (+1 dòng) | ✅ |
| q072 | test | medium | admin | Tổng tiền học phí đã thu được trong từng học kỳ? | 4 | 2024-1, 4279556000 … (+3 dòng) | ✅ |
| q073 | dev | medium | admin | Sinh viên khóa 2021 chưa tốt nghiệp đang ở những trạng thái nào, mỗi trạng thái bao nhiêu người? | 1 | Đang học, 2 | ✅ |
| q074 | dev | medium | admin | Ngành nào có điểm trung bình cao nhất trong học kỳ 2025-2? | 1 | Quản trị kinh doanh | ✅ |
| q075 | dev | medium | admin | Những sinh viên lớp KTPM23A còn nợ học phí học kỳ 2025-2 là ai, nợ bao nhiêu? | 5 | SV00001, Nguyễn Minh Phương, 4680000 … (+4 dòng) | ✅ |
| q076 | dev | medium | admin | Những khoa nào có sinh viên đạt học bổng Xuất sắc trong học kỳ 2025-2, mỗi khoa bao nhiêu suất? | 6 | Công nghệ thông tin, 5 … (+5 dòng) | ✅ |
| q077 | test | medium | admin | Môn đại cương nào có điểm trung bình thấp nhất trong học kỳ 2025-2? | 1 | Tiếng Anh 2 | ✅ |
| q078 | dev | medium | admin | Trung bình mỗi sinh viên đăng ký bao nhiêu tín chỉ trong từng học kỳ? | 4 | 2024-1, 8.2610837438423645 … (+3 dòng) | ✅ |
| q079 | test | medium | admin | Có bao nhiêu sinh viên phải học môn Giải tích từ 2 lần trở lên? | 1 | 40 | ✅ |
| q080 | dev | medium | admin | Tổng số tiền của từng loại học bổng trong cả 4 học kỳ? | 2 | Hỗ trợ khó khăn, 160000000 … (+1 dòng) | ✅ |
| q081 | dev | medium | admin | Tỷ lệ rớt môn Hệ điều hành qua từng học kỳ? | 4 | 2024-1, 0.05000000000000000000 … (+3 dòng) | ✅ |
| q082 | dev | medium | admin | Lớp sinh hoạt nào đông sinh viên nhất? | 3 | KTD22A, 41 … (+2 dòng) | ✅ |
| q083 | dev | medium | admin | Các lớp học phần môn Cơ sở dữ liệu học kỳ 2025-2 do ai dạy? | 2 | IT202-2025-2-01, Nguyễn Thị Hà … (+1 dòng) | ✅ |
| q084 | dev | medium | admin | Khoa nào có tổng tiền nợ học phí lớn nhất trong học kỳ 2025-2? | 1 | Quản trị kinh doanh | ✅ |
| q085 | dev | medium | admin | Có bao nhiêu sinh viên nhận học bổng ở cả hai học kỳ 2025-1 và 2025-2? | 1 | 39 | ✅ |
| q086 | test | medium | sinh_vien (SV00001) | Điểm trung bình tích lũy của tôi là bao nhiêu? | 1 | 5.5717948717948718 | ✅ |
| q087 | dev | medium | sinh_vien (SV00001) | Tôi đã từng rớt những môn nào, ở học kỳ nào? | 2 | Cấu trúc dữ liệu và giải ..., 2024-2 … (+1 dòng) | ✅ |
| q088 | dev | medium | sinh_vien (SV00001) | Tình hình đóng học phí của tôi qua các học kỳ: phải nộp, đã nộp và còn nợ bao nhiêu? | 4 | 2024-1, 5720000, 5720000, 0 … (+3 dòng) | ✅ |
| q089 | dev | medium | sinh_vien (SV00001) | Học kỳ 2025-2 tôi học những lớp học phần nào, giảng viên là ai? | 3 | IT302-2025-2-01, Hệ điều hành, Nguyễn Thị Hà … (+2 dòng) | ✅ |
| q090 | test | medium | sinh_vien (SV00080) | Tổng cộng tôi đã nhận bao nhiêu tiền học bổng? | 1 | 12000000 | ✅ |
| q091 | test | medium | can_bo_khoa (khoa 1) | 10 sinh viên đang học có điểm trung bình tích lũy cao nhất khoa là ai? | 10 | SV00042, Lê Phương Trang, 8.8484848484848485 … (+9 dòng) | ✅ |
| q092 | test | medium | can_bo_khoa (khoa 1) | Số sinh viên còn nợ học phí học kỳ 2025-2 của từng lớp trong khoa? | 8 | KHMT22A, 1 … (+7 dòng) | ✅ |
| q093 | dev | medium | can_bo_khoa (khoa 1) | Tỷ lệ rớt của từng ngành trong khoa ở học kỳ 2025-2? | 2 | Khoa học máy tính, 0.10557184750733137830 … (+1 dòng) | ✅ |
| q094 | dev | medium | can_bo_khoa (khoa 3) | Học kỳ 2025-2 khoa mình có bao nhiêu suất học bổng mỗi loại? | 2 | Hỗ trợ khó khăn, 3 … (+1 dòng) | ✅ |
| q095 | test | medium | can_bo_khoa (khoa 3) | Mỗi lớp của khoa có bao nhiêu sinh viên đang học? | 9 | NNA22A, 26 … (+8 dòng) | ✅ |
| q096 | dev | medium | can_bo_khoa (khoa 1) | Điểm trung bình môn Giải tích của khoa qua từng học kỳ? | 3 | 2024-2, 6.0090909090909091 … (+2 dòng) | ✅ |
| q097 | dev | medium | lanh_dao | So sánh tỷ lệ hoàn thành học phí của từng khoa giữa học kỳ 2025-1 và 2025-2. | 12 | Công nghệ thông tin, 2025-1, 0.8971 … (+11 dòng) | ✅ |
| q098 | dev | medium | lanh_dao | Khoa nào có tổng tiền nợ học phí lớn nhất trong học kỳ 2025-2? | 1 | Quản trị kinh doanh | ✅ |
| q099 | test | medium | lanh_dao | Mỗi học kỳ cấp bao nhiêu suất học bổng của từng loại? | 8 | 2024-1, Hỗ trợ khó khăn, 22 … (+7 dòng) | ✅ |
| q100 | dev | medium | lanh_dao | Tổng tiền học bổng của mỗi khoa trong học kỳ 2025-1? | 6 | Công nghệ thông tin, 61000000 … (+5 dòng) | ✅ |
| q101 | test | medium | lanh_dao | Môn nào có tỷ lệ rớt cao nhất ở khoa CNTT trong học kỳ 2025-2, chỉ xét môn có ít nhất 20 lượt học? | 1 | Giải tích | ✅ |
| q102 | dev | medium | admin | mon nao ty le rot tren 10% hk 2025-2, chi tinh mon tu 30 luot hoc | 3 | Cơ sở dữ liệu, 0.11428571428571428571 … (+2 dòng) | ✅ |
| q103 | dev | medium | admin | SV nợ HP kỳ này theo khoa | 6 | Công nghệ thông tin, 41 … (+5 dòng) | ✅ |
| q104 | test | medium | sinh_vien (SV00001) | GPA cua toi | 1 | 5.5717948717948718 | ✅ |
| q105 | test | medium | admin | khoa nao diem TB tieng anh 1 thap nhat HK1/2025 | 1 | Kinh tế | ✅ |
| q106 | dev | medium | admin | Bao nhiêu SV trượt ít nhất 1 môn kỳ này? | 1 | 175 | ✅ |
| q107 | dev | hard | admin | Lớp học phần nào của môn Kinh tế vi mô học kỳ 2025-1 có điểm trung bình cao nhất, và cao hơn trung bình các lớp còn lại bao nhiêu điểm? | 1 | KT101-2025-1-03, 8.4178571428571429, 1.7002452025586354 | ✅ |
| q108 | dev | hard | admin | Ở mỗi khoa, sinh viên đang học nào có điểm trung bình tích lũy cao nhất? | 6 | Công nghệ thông tin, SV00042, Lê Phương Trang, 8.8484848484848485 … (+5 dòng) | ✅ |
| q109 | dev | hard | admin | Có bao nhiêu sinh viên đã rớt một môn, sau đó học lại và qua được môn đó? | 1 | 309 | ✅ |
| q110 | test | hard | admin | Theo từng khoa, có bao nhiêu sinh viên học lại môn Giải tích sau khi đã rớt? | 6 | Công nghệ thông tin, 8 … (+5 dòng) | ✅ |
| q111 | dev | hard | admin | Trong các lượt học lại sau khi rớt, tỷ lệ qua môn là bao nhiêu? | 1 | 0.87592592592592592593 | ✅ |
| q112 | test | hard | admin | Xếp hạng các khoa theo tỷ lệ sinh viên nộp đủ học phí trong học kỳ 2025-2. | 6 | Công nghệ thông tin, 0.81363636363636363636, 1 … (+5 dòng) | ✅ |
| q113 | dev | hard | admin | Tỷ lệ trễ hạn nộp học phí của từng khoa thay đổi thế nào từ học kỳ 2025-1 sang 2025-2? | 6 | Công nghệ thông tin, 0.18627450980392156863, 0.30454545454545454545, 0.11827094474153297682 … (+5 dòng) | ✅ |
| q114 | test | hard | admin | Mỗi học kỳ có bao nhiêu sinh viên nộp đủ học phí trong 7 ngày cuối trước hạn? | 4 | 2024-1, 828 … (+3 dòng) | ✅ |
| q115 | test | hard | admin | Mỗi học kỳ có bao nhiêu sinh viên nhận học bổng nhưng vẫn còn nợ học phí của chính học kỳ đó? | 4 | 2024-1, 12 … (+3 dòng) | ✅ |
| q116 | dev | hard | admin | 3 giảng viên có tỷ lệ rớt cao nhất trên các lớp mình dạy, chỉ xét giảng viên dạy từ 3 lớp học phần trở lên? | 3 | Hoàng Khánh Yến, 0.10197368421052631579 … (+2 dòng) | ✅ |
| q117 | test | hard | admin | Môn nào có chênh lệch điểm trung bình giữa nam và nữ lớn nhất, chỉ xét môn có ít nhất 50 lượt học mỗi giới? | 1 | Luật hình sự, 0.6790032679738562 | ✅ |
| q118 | dev | hard | admin | Trong mỗi khoa, khóa nhập học nào có điểm trung bình tích lũy cao nhất? | 6 | Công nghệ thông tin, 2022, 6.6209263854425145 … (+5 dòng) | ✅ |
| q119 | dev | hard | admin | Tổng học phí đã thu được cộng dồn qua các học kỳ? | 4 | 2024-1, 4279556000 … (+3 dòng) | ✅ |
| q120 | dev | hard | admin | Tỷ lệ rớt môn Giải tích của khoa CNTT so với toàn trường qua từng học kỳ? | 3 | 2024-2, 0.12121212121212121212, 0.10485933503836317136 … (+2 dòng) | ✅ |
| q121 | dev | hard | admin | Điểm trung bình toàn trường thay đổi bao nhiêu so với học kỳ liền trước, qua từng học kỳ? | 4 | 2024-1, 6.5601489244346387, None … (+3 dòng) | ✅ |
| q122 | dev | hard | admin | Mỗi học kỳ, tỷ lệ sinh viên rớt từ 2 môn trở lên (trong số sinh viên có điểm kỳ đó) là bao nhiêu? | 4 | 2024-1, 0.02545155993431855501 … (+3 dòng) | ✅ |
| q123 | test | hard | admin | Có bao nhiêu lớp học phần trong học kỳ 2025-2 có số sinh viên đăng ký đạt ít nhất 95% sĩ số tối đa? | 1 | 11 | ✅ |
| q124 | test | hard | admin | Có bao nhiêu sinh viên có điểm trung bình học kỳ giảm liên tiếp ở cả học kỳ 2025-1 và 2025-2 (so với học kỳ liền trước)? | 1 | 110 | ✅ |
| q125 | dev | hard | admin | Ở mỗi khoa, môn nào có tỷ lệ rớt cao nhất trong học kỳ 2025-2 (chỉ xét môn có ít nhất 20 lượt học trong khoa)? | 7 | Công nghệ thông tin, Giải tích, 0.63888888888888888889 … (+6 dòng) | ✅ |
| q126 | test | hard | admin | Theo từng khóa nhập học, tỷ lệ sinh viên đang học đã nộp đủ học phí học kỳ 2025-2 đúng hạn là bao nhiêu? | 5 | 2021, 0.50000000000000000000 … (+4 dòng) | ✅ |
| q127 | dev | hard | admin | Khoa nào có tỷ lệ hủy đăng ký học phần giảm nhiều nhất từ học kỳ 2024-2 sang 2025-2? | 1 | Ngoại ngữ | ✅ |
| q128 | test | hard | admin | Ngành nào có tỷ lệ sinh viên còn nợ học phí học kỳ 2025-2 cao nhất? | 1 | Marketing | ✅ |
| q129 | dev | hard | admin | 5 giảng viên cố vấn có lớp sinh hoạt đạt điểm trung bình tích lũy cao nhất? | 5 | Đặng Khánh Lan, TCNH21A, 7.0370967741935484 … (+4 dòng) | ✅ |
| q130 | dev | hard | admin | Học bổng của mỗi khoa chiếm bao nhiêu phần (tỷ lệ từ 0 đến 1) trong tổng tiền học bổng học kỳ 2025-2? | 6 | Công nghệ thông tin, 0.16439909297052154195 … (+5 dòng) | ✅ |
| q131 | dev | hard | admin | Những môn nào có điểm trung bình học kỳ 2025-2 giảm hơn 0,3 điểm so với cùng kỳ năm trước? Chỉ xét môn có ít nhất 30 lượt học mỗi kỳ. | 4 | Công nghệ phần mềm, -0.3414084507042254 … (+3 dòng) | ✅ |
| q132 | dev | hard | admin | Có bao nhiêu sinh viên khóa 2023 chưa tích lũy đủ 30 tín chỉ (mỗi môn đã qua chỉ tính một lần)? | 1 | 36 | ✅ |
| q133 | dev | hard | admin | Tỷ lệ sinh viên nhận học bổng của từng khoa trong học kỳ 2025-2, tính trên số sinh viên có học phí kỳ đó? | 6 | Công nghệ thông tin, 0.10000000000000000000 … (+5 dòng) | ✅ |
| q134 | test | hard | admin | Điểm trung bình của các lớp học phần do Phó giáo sư dạy so với do Thạc sĩ dạy, theo từng học kỳ? | 4 | 2024-1, 6.4302670623145401, 6.6186759956942949 … (+3 dòng) | ✅ |
| q135 | test | hard | admin | Trong số sinh viên nộp đủ học phí đúng hạn, trung bình họ nộp trước hạn bao nhiêu ngày, theo từng học kỳ? | 4 | 2024-1, 4.3434442270058708 … (+3 dòng) | ✅ |
| q136 | test | hard | sinh_vien (SV00001) | Những môn tôi đã rớt rồi học lại, lần học lại được bao nhiêu điểm? | 2 | Cấu trúc dữ liệu và giải ..., 2024-2, 3.20, 2025-1, 5.80 … (+1 dòng) | ✅ |
| q137 | dev | hard | sinh_vien (SV00001) | Điểm trung bình từng học kỳ của tôi, và tăng giảm bao nhiêu so với kỳ trước? | 4 | 2024-1, 6.6181818181818182, None … (+3 dòng) | ✅ |
| q138 | dev | hard | sinh_vien (SV00080) | Tổng tiền học bổng tôi nhận được so với tổng học phí tôi đã nộp là bao nhiêu? | 1 | 12000000, 12364000 | ✅ |
| q139 | test | hard | can_bo_khoa (khoa 1) | Ở mỗi lớp khóa 2023 của khoa, 3 sinh viên có điểm trung bình tích lũy cao nhất là ai? | 6 | KHMT23A, SV00042, Lê Phương Trang, 8.8484848484848485 … (+5 dòng) | ✅ |
| q140 | dev | hard | can_bo_khoa (khoa 1) | Khoa mình có bao nhiêu sinh viên có điểm trung bình học kỳ giảm ở cả 2025-1 và 2025-2 so với kỳ liền trước? | 1 | 26 | ✅ |
| q141 | dev | hard | can_bo_khoa (khoa 1) | Trong khoa, môn nào có điểm trung bình học kỳ 2025-2 giảm nhiều nhất so với cùng kỳ năm trước? Chỉ xét môn có ít nhất 20 lượt học mỗi kỳ. | 1 | Giải tích | ✅ |
| q142 | dev | hard | can_bo_khoa (khoa 3) | Lớp nào trong khoa có tỷ lệ sinh viên còn nợ học phí học kỳ 2025-2 cao nhất? | 1 | NNA22A | ✅ |
| q143 | dev | hard | lanh_dao | 5 môn có điểm trung bình toàn trường thấp nhất trong học kỳ 2025-2, chỉ xét môn có ít nhất 20 lượt học? | 5 | Tiếng Anh 2, 5.4104166666666667 … (+4 dòng) | ✅ |
| q144 | dev | hard | lanh_dao | Khoa nào có tỷ lệ rớt chung tăng nhiều nhất từ học kỳ 2024-2 đến 2025-2? | 1 | Công nghệ thông tin | ✅ |
| q145 | test | hard | lanh_dao | Tỷ lệ hoàn thành học phí của toàn trường qua từng học kỳ? | 4 | 2024-1, 0.94254195402298850575 … (+3 dòng) | ✅ |
| q146 | dev | hard | admin | Trong khoa IT, mon nao co ty le rot hk 2025-2 tang manh nhat so voi cung ky nam truoc? chi xet mon tu 20 luot moi ky | 1 | Giải tích | ✅ |
| q147 | dev | hard | admin | Bao nhiêu SV đã trượt rồi học lại qua môn? | 1 | 309 | ✅ |
| q148 | test | hard | admin | xep hang khoa theo ty le nop du hoc phi ky nay | 6 | Công nghệ thông tin, 0.81363636363636363636, 1 … (+5 dòng) | ✅ |
| q149 | dev | hard | admin | Tỷ lệ trượt GT101 của CNTT so với toàn trường qua từng HK? | 3 | 2024-2, 0.12121212121212121212, 0.10485933503836317136 … (+2 dòng) | ✅ |
| q150 | dev | hard | admin | 3 GV có tỷ lệ SV rớt cao nhất, chỉ tính GV dạy từ 3 LHP | 3 | Hoàng Khánh Yến, 0.10197368421052631579 … (+2 dòng) | ✅ |
