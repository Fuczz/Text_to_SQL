> **Đã thay thế (19/12/2026):** CSDL đào tạo trong tài liệu này đã được thay bằng CSDL chợ TMĐT, xem `docs/CSDL_thuong_mai_dien_tu.md`. Giữ lại để tham khảo.

# NV3.01 – Mở rộng cơ sở dữ liệu nghiệp vụ

Người thực hiện: Người 3 · Trạng thái: **chờ Người 2 review**, chưa chạy trên Supabase.

| File | Nội dung |
|---|---|
| `supabase/migrations/003_mo_rong_csdl.sql` | 12 bảng, ràng buộc, index, 6 view, quyền và RLS |
| `data/seed/seed.py` | Sinh dữ liệu mẫu nhất quán, cố định (`random.seed(2026)`) |
| `data/seed/kiem_tra.sql` | 13 quy tắc nhất quán + 8 truy vấn nghiệp vụ kiểm chứng |
| `eval/questions_dev.jsonl` | Sửa câu q005 cho hợp với dữ liệu mới (xem mục 6) |

## 1. ERD

Ảnh: [NV3.01_erd.png](NV3.01_erd.png). Mã nguồn sơ đồ (GitHub tự vẽ):

```mermaid
erDiagram
  khoa ||--o{ nganh : "có"
  khoa ||--o{ giang_vien : "có"
  khoa ||--o{ mon_hoc : "phụ trách"
  nganh ||--o{ lop : "mở"
  giang_vien |o--o{ lop : "cố vấn"
  lop ||--o{ sinh_vien : "gồm"
  mon_hoc ||--o{ lop_hoc_phan : "mở lớp"
  hoc_ky ||--o{ lop_hoc_phan : "trong"
  giang_vien ||--o{ lop_hoc_phan : "dạy"
  sinh_vien ||--o{ dang_ky_hoc_phan : "đăng ký"
  lop_hoc_phan ||--o{ dang_ky_hoc_phan : "nhận"
  dang_ky_hoc_phan ||--o| ket_qua : "cho điểm"
  sinh_vien ||--o{ hoc_phi : "nộp"
  hoc_ky ||--o{ hoc_phi : "theo"
  sinh_vien ||--o{ hoc_bong : "nhận"
  hoc_ky ||--o{ hoc_bong : "theo"

  khoa {
    int id PK
    text ten_khoa UK
    text ma_khoa UK
  }
  nganh {
    int id PK
    text ma_nganh UK
    text ten_nganh UK
    int khoa_id FK
    int so_tin_chi_tot_nghiep
    numeric don_gia_tin_chi
  }
  giang_vien {
    int id PK
    text ma_gv UK
    text ho_ten "PII"
    int khoa_id FK
    text hoc_vi
    text email "PII"
  }
  lop {
    int id PK
    text ma_lop UK
    int nganh_id FK
    int khoa_id FK
    int nam_nhap_hoc
    int co_van_id FK
  }
  sinh_vien {
    text ma_sv PK "PII"
    text ho_ten "PII"
    int khoa_id FK
    int nam_nhap_hoc
    text gioi_tinh
    int lop_id FK
    date ngay_sinh "PII"
    text email "PII"
    text trang_thai
  }
  mon_hoc {
    text ma_mon PK
    text ten_mon UK
    int so_tin_chi
    int khoa_id FK
    text loai
  }
  hoc_ky {
    text ma_hoc_ky PK
    int nam
    int ky
    date ngay_bat_dau
    date ngay_ket_thuc
    date han_nop_hoc_phi
  }
  lop_hoc_phan {
    int id PK
    text ma_lhp UK
    text ma_mon FK
    text hoc_ky FK
    int giang_vien_id FK
    int si_so_toi_da
  }
  dang_ky_hoc_phan {
    bigint id PK
    text ma_sv FK
    int lop_hoc_phan_id FK
    text ma_mon
    text hoc_ky
    date ngay_dang_ky
    text trang_thai
  }
  ket_qua {
    bigint id PK
    text ma_sv FK
    text ten_mon
    text hoc_ky FK
    int so_tin_chi
    numeric diem_tong_ket
    text ma_mon FK
    bigint dang_ky_id FK
  }
  hoc_phi {
    bigint id PK
    text ma_sv FK
    text hoc_ky FK
    int so_tin_chi
    numeric so_tien_phai_nop
    numeric so_tien_da_nop
    date ngay_nop_du
  }
  hoc_bong {
    bigint id PK
    text ma_sv FK
    text hoc_ky FK
    text loai
    text xep_loai
    numeric so_tien
  }
```

`PII` = dữ liệu cá nhân, cần đánh dấu `pii: true` trong Semantic Layer (NV3.02).

## 2. Lý do thiết kế

**Tương thích ngược là ưu tiên số một.** Backend (RLS qua `app.khoa_id` / `app.ma_sv`), SQL Guard, các test và bộ đánh giá đều dùng tên bảng/cột cũ. Vì vậy:

- `khoa`, `sinh_vien`, `ket_qua` giữ nguyên mọi cột cũ (tên, kiểu, ý nghĩa), chỉ thêm cột mới.
- Hai view cũ giữ nguyên các cột theo đúng thứ tự; `v_ket_qua_hoc_tap` thêm 3 cột ở cuối.
- `khoa.id` 1–6, mã `SV00001` và định dạng học kỳ `'YYYY-N'` giữ nguyên, nên các tài khoản demo đã gán vai trò vẫn dùng được.

**Database tự chặn dữ liệu vô lý bằng khóa ngoại nhiều cột,** thay vì tin vào script:

| Ràng buộc | Chặn được |
|---|---|
| `sinh_vien (lop_id, khoa_id, nam_nhap_hoc)` → `lop` | Sinh viên thuộc lớp của khoa hoặc khóa khác |
| `lop (nganh_id, khoa_id)` → `nganh`, `lop (co_van_id, khoa_id)` → `giang_vien` | Lớp sai khoa, cố vấn khoa khác |
| `ket_qua (ma_mon, ten_mon, so_tin_chi)` → `mon_hoc` | Tên môn hoặc số tín chỉ trong `ket_qua` lệch với danh mục môn |
| `ket_qua (dang_ky_id, ma_sv, ma_mon, hoc_ky)` → `dang_ky_hoc_phan` | Điểm gắn vào lượt đăng ký của người khác, môn khác, kỳ khác |
| `dang_ky_hoc_phan (lop_hoc_phan_id, ma_mon, hoc_ky)` → `lop_hoc_phan`, `UNIQUE (ma_sv, ma_mon, hoc_ky)` | Một kỳ đăng ký hai lớp của cùng một môn |
| `CHECK` trên `hoc_phi`, `hoc_bong`, `hoc_ky` | Nộp quá số phải nộp, có ngày nộp đủ mà chưa nộp đủ, học bổng khuyến khích thiếu xếp loại… |

**`ket_qua` vẫn lưu `ten_mon`, `so_tin_chi`, `hoc_ky`** (dư thừa so với chuẩn hóa) để AI và các câu hỏi cũ không cần JOIN thêm; khóa ngoại bảo đảm các bản chép này luôn khớp.

**Học kỳ:** `'2025-2'` là học kỳ 2 năm 2025. Sinh viên nhập học tháng 9 năm N nên học kỳ đầu tiên là `N-2`. Dữ liệu có 4 học kỳ: 2024-1, 2024-2, 2025-1, 2025-2.

**RLS:** danh mục (khoa, ngành, lớp, giảng viên, môn, học kỳ, lớp học phần) ai cũng đọc được mọi dòng. Bảng của từng sinh viên (`ket_qua`, `dang_ky_hoc_phan`, `hoc_phi`, `hoc_bong`) chỉ thấy khi thấy được sinh viên đó, cùng cơ chế với `ket_qua` cũ. Mọi view dùng `security_invoker` nên RLS vẫn áp dụng qua view.

## 3. View dựng sẵn

| View | Dùng cho | Có PII? |
|---|---|---|
| `v_ket_qua_hoc_tap` (cũ + `ma_mon`, `ma_lop`, `ten_nganh`) | Điểm từng lượt học kèm khoa, lớp, ngành | Có |
| `v_ket_qua_theo_khoa` (cũ, không đổi) | Điểm TB, tỷ lệ rớt theo khoa, môn, kỳ | Không |
| `v_hoc_phi_sinh_vien` | Học phí từng sinh viên: còn nợ, tình trạng, trễ hạn | Có |
| `v_hoc_phi_theo_khoa` | Tổng nợ, tỷ lệ hoàn thành, tỷ lệ trễ hạn theo khoa và kỳ | Không |
| `v_lop_hoc_phan` | Lớp học phần kèm môn, khoa phụ trách, giảng viên (không có email) | Tên giảng viên |
| `v_hoc_bong_theo_khoa` | Số suất và tổng tiền học bổng theo khoa, kỳ, loại | Không |

## 4. Dữ liệu mẫu

Toàn bộ là dữ liệu giả: tên ghép ngẫu nhiên, email thuộc miền dành riêng `.example`.

| Bảng | Số dòng | Bảng | Số dòng |
|---|---:|---|---:|
| khoa | 6 | hoc_ky | 4 |
| nganh | 12 | lop_hoc_phan | 402 |
| giang_vien | 60 | dang_ky_hoc_phan | 15.046 |
| lop | 60 | ket_qua | 14.814 |
| sinh_vien | 2.020 | hoc_phi | 4.897 |
| mon_hoc | 58 (10 đại cương, 48 chuyên ngành) | hoc_bong | 637 |

Quy tắc sinh: mỗi ngành mỗi khóa (2021–2025) một lớp 27–41 sinh viên; học theo chương trình 6 học kỳ; rớt (dưới 4) thì học lại ở kỳ kế tiếp; 1,5% lượt đăng ký bị hủy; học phí = tín chỉ đăng ký × đơn giá của ngành; học bổng khuyến khích khi ≥ 6 tín chỉ, không rớt môn nào và điểm TB có trọng số ≥ 8 (≥ 9 là xuất sắc). `SV00001` thuộc lớp KTPM23A (khoa CNTT), có dữ liệu ở cả 4 học kỳ.

**Câu chuyện cài sẵn** (để AI và dashboard có điều để phát hiện):

1. Giải tích khoa CNTT học kỳ 2025-2 có tỷ lệ rớt 64%, so với 12% cùng kỳ năm trước.
2. Học phí: 70% lượt nộp đủ dồn vào tuần cuối trước hạn; học kỳ 2025-2 tỷ lệ hoàn thành chỉ 75–81% (các kỳ trước 89–97%).
3. Bất thường: lớp `KT101-2025-1-03` (Kinh tế vi mô) điểm TB 8,42, trong khi các lớp khác cùng môn cùng kỳ là 6,96; khoảng 0,4% điểm 0 do bỏ thi.

## 5. Đã kiểm chứng (trên Postgres 17 cục bộ, chạy 001 → 002 → 003 → seed)

- `kiem_tra.sql`: cả 13 quy tắc nhất quán trả về 0 dòng lỗi.
- Chạy seed 3 lần với `PYTHONHASHSEED` khác nhau: dữ liệu giống hệt nhau.
- RLS bằng role `readonly_ai`: admin và lãnh đạo thấy toàn bộ; cán bộ khoa 1 chỉ thấy 347 sinh viên khoa CNTT cùng điểm, đăng ký, học phí, học bổng của họ; `SV00001` chỉ thấy chính mình; không đặt vai trò thì không thấy dòng nào; `UPDATE` và đọc schema `app` đều bị từ chối.
- `python eval/run_eval.py --self-check`: đạt. `pytest`: 36/36.

## 6. Thay đổi kéo theo

- **q005** trong `eval/questions_dev.jsonl`: câu cũ so 2025-1 với 2025-2. Với dữ liệu mới, mỗi môn chủ yếu chỉ mở một kỳ trong năm, nên phép so đó chỉ còn so mấy nhóm học lại vài người. Ngoài ra câu SQL cũ thiếu `NULLS LAST`, khiến một môn không ai học ở 2025-2 bị chọn. Câu mới: *"Trong khoa CNTT, môn nào có tỷ lệ rớt ở học kỳ 2025-2 tăng nhiều nhất so với cùng kỳ năm trước (2024-2)? Chỉ xét môn có ít nhất 20 lượt học mỗi kỳ."* Đáp án: Giải tích. **Người 1 lưu ý:** kết quả benchmark cũ của q005 không so sánh được với kết quả mới.
- **Semantic Layer chưa cập nhật** (việc của NV3.02). Chỉ thêm 9 bảng mới vào `data/semantic_layer.yaml` **sau khi** migration đã chạy trên Supabase; nếu thêm trước, AI sẽ sinh SQL vào những bảng chưa tồn tại. Cho tới lúc đó, SQL Guard sẽ chặn các bảng mới vì chưa có trong danh sách.

## 7. Cách triển khai (Người 2)

1. Review `003_mo_rong_csdl.sql` (các câu hỏi ở mục 8).
2. Supabase → SQL Editor: dán và chạy `003_mo_rong_csdl.sql`. File nằm trong một transaction nên lỗi ở đâu thì toàn bộ được hoàn tác. **File này xóa sạch dữ liệu trong schema `demo`.**
3. Trên máy: `python data/seed/seed.py` (dùng `APP_DATABASE_URL` trong `.env`, khoảng vài giây).
4. SQL Editor: chạy `data/seed/kiem_tra.sql`; phần 1 phải toàn số 0.
5. Báo Người 3 để cập nhật Semantic Layer (NV3.02), sau đó Người 1 chạy lại bộ đánh giá.

## 8. Cần Người 2 quyết định khi review

1. **Giảng viên đọc được toàn bộ** (`giang_vien_doc_tat_ca`): coi danh sách giảng viên là công khai. Email giảng viên là PII; đề xuất vai trò `sinh_vien` chỉ được hỏi qua `v_lop_hoc_phan` (không có email), không được hỏi trực tiếp bảng `giang_vien`.
2. **Lãnh đạo** hiện chỉ được hỏi view tổng hợp. Đề xuất thêm `v_hoc_phi_theo_khoa`, `v_hoc_bong_theo_khoa` cho vai trò này.
3. **Sinh viên** có nên được hỏi học phí và học bổng của chính mình (`hoc_phi`, `hoc_bong`, `v_hoc_phi_sinh_vien`) không? RLS đã giới hạn đúng người; chỉ cần mở trong `roles`.
4. Định dạng học kỳ `'YYYY-N'` giữ như cũ. Nếu nhóm muốn theo năm học (`2025-2026 HK1`) thì cần đổi cả eval và few-shot: nên quyết định ngay bây giờ.
5. `dang_ky_hoc_phan.id`, `hoc_phi.id`, `hoc_bong.id` không tự tăng (seed tự đánh số), vì schema `demo` chỉ để đọc. Nếu sau này có chức năng ghi thì cần đổi sang `GENERATED BY DEFAULT AS IDENTITY`.
