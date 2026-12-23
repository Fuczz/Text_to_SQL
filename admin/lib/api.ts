// API của web quản trị: backend/app/api/admin.py (chỉ admin) và manage.py (số liệu tổng hợp cho cả quản lý).
import { forget } from "@/lib/keep";
import { getSupabase } from "@/lib/supabase";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const SHOP_URL = process.env.NEXT_PUBLIC_SHOP_URL ?? "http://localhost:3001";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const FIELD_NAME: Record<string, string> = {
  ly_do: "Lý do",
  ma_code: "Mã (4 đến 20 chữ in hoa không dấu, số hoặc gạch nối)",
  gia_tri: "Mức giảm",
  giam_toi_da: "Giảm tối đa",
  don_toi_thieu: "Đơn tối thiểu",
  ngay_bat_dau: "Ngày bắt đầu",
  ngay_ket_thuc: "Ngày kết thúc",
  so_luot_toi_da: "Số lượt",
  ten_danh_muc: "Tên danh mục",
  ten_cua_hang: "Tên cửa hàng",
  tinh_thanh: "Tỉnh, thành",
  mien_phi_giao_tu: "Mức miễn phí giao",
  phi_giao_cung_tinh: "Phí cùng tỉnh",
  phi_giao_khac_tinh: "Phí khác tỉnh",
  cau_hoi_moi_ngay: "Số câu hỏi",
  tu: "Từ ngày",
  den: "Đến ngày",
};

/** FastAPI trả lỗi dạng chuỗi (do mình viết) hoặc danh sách lỗi từng trường (422). */
function errorText(detail: unknown, status: number): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]) {
    const { msg = "", loc = [] } = detail[0] as { msg?: string; loc?: (string | number)[] };
    if (msg.startsWith("Value error, ")) return msg.slice(13);
    const field = [...loc].reverse().find((l) => typeof l === "string" && l in FIELD_NAME);
    if (field) return `${FIELD_NAME[field]} chưa hợp lệ`;
  }
  return status >= 500 ? "Máy chủ đang gặp lỗi, thử lại sau ít phút." : `Yêu cầu chưa hợp lệ (lỗi ${status})`;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError("Phiên đăng nhập đã hết, hãy đăng nhập lại.", 401);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.", 0);
  }
  const json = await res.json().catch(() => null);
  if (method !== "GET") forget();
  if (!res.ok) throw new ApiError(errorText(json?.detail, res.status), res.status);
  return json as T;
}

type Params = Record<string, string | number | boolean | null | undefined>;
export function query(params: Params): string {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== "" && v !== null && v !== undefined && v !== false) s.set(k, String(v));
  return s.size ? `?${s}` : "";
}

export const api = {
  get: <T>(path: string, params: Params = {}) => call<T>("GET", path + query(params)),
  post: <T = unknown>(path: string, body: unknown) => call<T>("POST", path, body),
  put: <T = unknown>(path: string, body: unknown) => call<T>("PUT", path, body),
  del: (path: string) => call("DELETE", path),
};

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

// ---------------------------------------------------------------- tài khoản

export type Role = "admin" | "quan_ly" | "nguoi_ban" | "khach_hang";
export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", quan_ly: "Quản lý sàn", nguoi_ban: "Người bán", khach_hang: "Khách hàng" };

export interface Account {
  full_name: string | null;
  role: Role;
  email: string;
}
export const getAccount = () => api.get<Account>("/shop/account");

export interface User {
  user_id: string;
  full_name: string | null;
  email: string;
  role: Role;
  cua_hang_id: number | null;
  ten_cua_hang: string | null;
  ma_kh: string | null;
  created_at: string;
  bi_khoa: boolean;
  ly_do_khoa: string | null;
}

// ---------------------------------------------------------------- dữ liệu từng trang

export interface Todo {
  cho_duyet: number;
  tra_hang_cho: number;
  cho_xac_nhan: number;
  qua_han: number;
  san_pham_khoa: number;
  cua_hang_khoa: number;
  danh_gia_xau: number;
  cau_hoi_24h: number;
  cau_loi_24h: number;
  /** cuộc chăm sóc khách hàng đang chờ nhân viên; backend cũ không có */
  cskh_cho?: number;
}

export interface Overview {
  theo_thang: { thang: string; so_don: number; so_don_huy: number; so_don_tra: number; doanh_thu: number; so_khach_mua: number }[];
  trang_thai: { trang_thai: string; so_don: number }[];
  cua_hang: { cua_hang_id: number; ten_cua_hang: string; loai: string; so_don: number; so_don_huy: number; doanh_thu: number }[];
  danh_muc: { ten: string; so_luong: number; doanh_thu: number }[];
}

export interface Application {
  id: string;
  ten_cua_hang: string;
  tinh_thanh: string;
  gioi_thieu: string;
  trang_thai: "Chờ duyệt" | "Đã duyệt" | "Từ chối";
  ly_do: string | null;
  created_at: string;
  full_name: string | null;
  email: string;
}

export const ORDER_STATUS = ["Chờ xác nhận", "Đang giao", "Đã giao", "Đã hủy", "Trả hàng"];
export interface OrderRow {
  id: number;
  ma_don: string;
  ngay_dat: string;
  trang_thai: string;
  phuong_thuc_thanh_toan: string;
  tong_thanh_toan: number;
  ma_kh: string;
  khach: string;
  cua_hang_id: number;
  ten_cua_hang: string;
  tinh_thanh_giao: string;
}
export interface ReturnRequest {
  id: string;
  ly_do: string;
  mo_ta: string | null;
  trang_thai: "Chờ xử lý" | "Chấp nhận" | "Từ chối";
  phan_hoi: string | null;
  created_at: string;
  xu_ly_luc: string | null;
}
export interface ReturnRow extends ReturnRequest {
  don_hang_id: number;
  ma_don: string;
  tong_thanh_toan: number;
  ten_cua_hang: string;
  nguoi_nhan: string;
  san_pham: string;
}
export interface OrderDetail extends Omit<OrderRow, "khach"> {
  ly_do_huy: string | null;
  kenh: string;
  tien_hang: number;
  giam_gia: number;
  phi_van_chuyen: number;
  tinh_thanh_gui: string;
  ma_giam_gia: string | null;
  don_vi_van_chuyen: string | null;
  ngay_gui: string | null;
  ngay_giao_du_kien: string | null;
  ngay_giao_thuc_te: string | null;
  nguoi_nhan: string;
  so_dien_thoai: string | null;
  dia_chi: string | null;
  san_pham: { san_pham_id: number; ma_sp: string; ten_san_pham: string; anh: string | null; so_luong: number; don_gia: number; thanh_tien: number }[];
  thanh_toan: { ngay_thanh_toan: string; so_tien: number; phuong_thuc: string; loai: string }[];
  tra_hang: ReturnRequest | null;
}

export interface ProductRow {
  id: number;
  ma_sp: string;
  ten_san_pham: string;
  anh: string | null;
  gia_niem_yet: number;
  gia_goc: number | null;
  ton_kho: number;
  trang_thai: string;
  ly_do_khoa: string | null;
  ten_danh_muc: string;
  cua_hang_id: number;
  ten_cua_hang: string;
  da_ban: number;
  so_sao_tb: number | null;
}

export interface StoreRow {
  id: number;
  ma_cua_hang: string;
  ten_cua_hang: string;
  tinh_thanh: string;
  loai: "Mall" | "Thường";
  trang_thai: string;
  ly_do_khoa: string | null;
  ngay_tham_gia: string;
  dang_ban: number;
  so_sao_tb: number | null;
  so_don: number;
  da_huy: number;
  doanh_thu: number;
  chu_cua_hang: string | null;
}

export interface CustomerRow {
  ma_kh: string;
  ho_ten: string;
  tinh_thanh: string;
  hang_thanh_vien: string;
  ngay_dang_ky: string;
  so_don: number;
  chi_tieu: number;
  don_gan_nhat: string | null;
}

export interface CategoryRow {
  id: number;
  ten_danh_muc: string;
  danh_muc_cha_id: number | null;
  so_san_pham: number;
}

export interface VoucherRow {
  id: number;
  ma_code: string;
  loai: "Phần trăm" | "Số tiền";
  gia_tri: number;
  giam_toi_da: number | null;
  don_toi_thieu: number;
  ngay_bat_dau: string;
  ngay_ket_thuc: string;
  cua_hang_id: number | null;
  ten_cua_hang: string | null;
  dang_bat: boolean;
  so_luot_toi_da: number | null;
  tinh_trang: "dang_chay" | "sap_toi" | "ket_thuc";
  da_dung: number;
  da_giam: number;
}

export interface ReviewRow {
  id: number;
  so_sao: number;
  noi_dung: string | null;
  ngay_danh_gia: string;
  phan_hoi: string | null;
  an: boolean;
  ma_kh: string;
  san_pham_id: number;
  ten_san_pham: string;
  ten_cua_hang: string;
}

export interface AuditRow {
  id: number;
  hanh_dong: string;
  doi_tuong: string;
  ghi_chu: string | null;
  created_at: string;
  nguoi: string;
}

interface Total {
  so_don: number;
  da_giao: number;
  da_huy: number;
  tra_hang: number;
  doanh_thu: number;
  giam_gia: number;
  so_khach: number;
}
export interface Report {
  tu: string;
  den: string;
  don_vi: "ngay" | "thang";
  tong: Total;
  ky_truoc: Total;
  theo_moc: { moc: string; so_don: number; doanh_thu: number }[];
  thanh_toan: { ten: string; so_don: number; doanh_thu: number }[];
  tinh_thanh: { ten: string; so_don: number; doanh_thu: number }[];
  ly_do_huy: { ten: string; so_don: number }[];
  san_pham: { id: number; ma_sp: string; ten: string; so_luong: number; doanh_thu: number }[];
  cua_hang: { id: number; ten: string; so_don: number; da_huy: number; doanh_thu: number }[];
  danh_muc: { ten: string; so_luong: number; doanh_thu: number }[];
}

export interface Settings {
  mien_phi_giao_tu: number;
  phi_giao_cung_tinh: number;
  phi_giao_khac_tinh: number;
  cau_hoi_moi_ngay: number;
}

export interface AiOverview {
  tong: {
    so_cau: number;
    ok: number;
    loi: number;
    chan: number;
    hoi_lai: number;
    tre_giua: number | null;
    tre_95: number | null;
    tokens: number;
    chi_phi: number;
    tu_bo_nho: number;
    chua_co_gia: number;
    dung: number;
    sai: number;
    so_nguoi: number;
  };
  theo_ngay: { moc: string; so_cau: number; loi: number }[];
  theo_vai_tro: { ten: Role; so_cau: number }[];
  theo_model: { ten: string; so_cau: number; ok: number; tre_giua: number | null; tokens: number; chi_phi: number | null }[];
  /** Thời gian từng bước (ms). Rỗng khi chưa chạy migration 009 hoặc chưa có câu nào được đo. */
  theo_buoc?: { buoc: string; ten: string; so_cau: number; giua: number; cham: number }[];
}
export interface AiLog {
  id: string;
  question: string;
  sql: string | null;
  status: "ok" | "needs_clarification" | "needs_approval" | "blocked" | "error";
  blocked_reason: string | null;
  attempts: number | null;
  latency_ms: number | null;
  model: string | null;
  tokens: number | null;
  created_at: string;
  role: Role | null;
  email: string | null;
  rating: 1 | -1 | null;
  comment: string | null;
}
export interface SemanticLayer {
  tables: Record<string, { description: string; columns: Record<string, { type: string; description: string }> }>;
  metrics: Record<string, { description: string; sql: string }>;
  synonyms: Record<string, string>;
  roles: Record<Role, { tables: string | string[] }>;
}

// ---------------------------------------------------------------- trợ lý hỏi số liệu (khớp backend/app/schemas.py)

export interface Answer {
  query_id: string | null;
  status: "ok" | "needs_clarification" | "needs_approval" | "blocked" | "error";
  clarification: string | null;
  sql: string | null;
  explanation: string | null;
  columns: { name: string; type: string }[];
  rows: unknown[][];
  chart: { type: string; x: string; y: string } | null;
  warnings: string[];
  insight?: string | null;
  anomalies?: { text: string }[];
  suggestions?: string[];
}
export const askAssistant = (question: string, conversation_id?: string) => api.post<Answer>("/ask", { question, conversation_id });
export const sendAnswerFeedback = (query_id: string, rating: 1 | -1, comment?: string) => api.post("/feedback", { query_id, rating, comment: comment || null });

// ---------------------------------------------------------------- định dạng

const NUM = new Intl.NumberFormat("vi-VN");
export const num = (n: number) => NUM.format(n);
export const formatVnd = (n: number) => `${NUM.format(Math.round(n))}₫`;
/** Tiền gọn cho biểu đồ và ô số: 4,9 tỷ, 320 tr */
export const shortVnd = (n: number) =>
  n >= 1e9
    ? `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ`
    : n >= 1e6
      ? `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`
      : formatVnd(n);
export const percent = (part: number, whole: number) => `${(whole ? (part / whole) * 100 : 0).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

const ZONE = "Asia/Ho_Chi_Minh";
const DAY = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: ZONE });
const MOMENT = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: ZONE });
// Ngày trong bảng demo là giờ Việt Nam và không kèm múi giờ, nên gắn +07:00 trước khi đổi.
const parse = (s: string) => new Date(/Z$|[+-]\d\d:\d\d$/.test(s) ? s : `${s.length === 10 ? `${s}T00:00:00` : s}+07:00`);
export const day = (s: string | null) => (s ? DAY.format(parse(s)) : "");
export const moment = (s: string | null) => (s ? MOMENT.format(parse(s)) : "");
/** Hôm nay ở Việt Nam, dạng 2026-12-05; lùi n ngày nếu cần. */
export const isoDay = (back = 0) => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE }).format(Date.now() - back * 864e5);
