export const SECTIONS = ["tong-quan", "tin-nhan", "don-hang", "tra-hang", "san-pham", "ma-giam-gia", "danh-gia", "khach-hang", "bao-cao", "cua-hang"] as const;
export type Section = (typeof SECTIONS)[number];

export const QUESTIONS = [
  "Tháng này 5 sản phẩm nào của tôi bán chạy nhất?",
  "Doanh thu của tôi 6 tháng gần nhất",
  "Khách hủy đơn của tôi vì lý do gì nhiều nhất?",
  "Sản phẩm nào của tôi còn dưới 20 món trong kho?",
];

export const NUM = new Intl.NumberFormat("vi-VN");
const ZONE = "Asia/Ho_Chi_Minh";
const DAY = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: ZONE });
const MOMENT = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: ZONE });
// Ngày trong bảng demo là giờ Việt Nam và không kèm múi giờ, nên gắn +07:00 trước khi đổi.
const parse = (s: string) => new Date(/Z$|[+-]\d\d:\d\d$/.test(s) ? s : `${s.length === 10 ? `${s}T00:00:00` : s}+07:00`);
export const day = (s: string | null) => (s ? DAY.format(parse(s)) : "");
export const moment = (s: string | null) => (s ? MOMENT.format(parse(s)) : "");
/** Hôm nay ở Việt Nam, dạng 2026-12-05; lùi n ngày nếu cần. */
export const isoDay = (back = 0) => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE }).format(Date.now() - back * 864e5);
