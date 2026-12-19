// API của Chợ Mây: xem hàng (backend/app/api/shop.py), mua bán (market.py), quản lý (manage.py).
import { getSupabase } from "@/lib/supabase";

export const ASSISTANT_URL = process.env.NEXT_PUBLIC_ASSISTANT_URL ?? "http://localhost:3000";
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface Category {
  id: number;
  ten_danh_muc: string;
  danh_muc_cha_id: number | null;
  so_san_pham: number;
  con?: Category[];
}

export interface Product {
  id: number;
  ma_sp: string;
  ten_san_pham: string;
  thuong_hieu: string | null;
  gia_niem_yet: number;
  gia_goc: number | null;
  anh: string | null;
  ton_kho: number;
  trang_thai: string;
  ngay_dang: string;
  danh_muc_id: number;
  ten_danh_muc: string;
  danh_muc_cap_1_id: number;
  cua_hang_id: number;
  ten_cua_hang: string;
  loai_cua_hang: "Mall" | "Thường";
  tinh_thanh: string;
  da_ban: number;
  so_danh_gia: number;
  so_sao_tb: number | null;
}

export interface Review {
  id: number;
  so_sao: number;
  noi_dung: string | null;
  co_hinh_anh: boolean;
  ngay_danh_gia: string;
  khach: string;
}

export interface ProductDetail extends Product {
  mo_ta: string | null;
  hinh_anh: string[];
  phan_bo_sao: Record<string, number>;
  danh_gia: Review[];
  lien_quan: Product[];
}

export interface Store {
  id: number;
  ma_cua_hang: string;
  ten_cua_hang: string;
  tinh_thanh: string;
  loai: "Mall" | "Thường";
  ngay_tham_gia: string;
  so_san_pham: number;
  da_ban: number;
  so_danh_gia: number;
  so_sao_tb: number | null;
}

export interface OrderItem {
  san_pham_id: number;
  ten_san_pham: string;
  so_luong: number;
  don_gia: number;
  thanh_tien: number;
  anh: string | null;
  so_sao: number | null;
}

export interface Order {
  id: number;
  ma_don: string;
  ngay_dat: string;
  trang_thai: "Chờ xác nhận" | "Đang giao" | "Đã giao" | "Đã hủy" | "Trả hàng";
  ly_do_huy: string | null;
  phuong_thuc_thanh_toan: string;
  tien_hang: number;
  giam_gia: number;
  phi_van_chuyen: number;
  tong_thanh_toan: number;
  cua_hang_id: number;
  ten_cua_hang: string;
  don_vi_van_chuyen: string | null;
  ngay_giao_du_kien: string | null;
  ngay_giao_thuc_te: string | null;
  san_pham: OrderItem[];
}

export interface Voucher {
  id: number;
  ma_code: string;
  loai: "Phần trăm" | "Số tiền";
  gia_tri: number;
  giam_toi_da: number | null;
  don_toi_thieu: number;
  ngay_ket_thuc: string;
  cua_hang_id: number | null;
  ten_cua_hang: string | null;
}

export interface Mall {
  id: number;
  ten_cua_hang: string;
  tinh_thanh: string;
  so_san_pham: number;
  danh_muc_chinh_id: number | null;
  anh: string[] | null;
}

export type Sort = "ban_chay" | "moi" | "gia_tang" | "gia_giam" | "danh_gia" | "giam_gia";
export const SORT_LABEL: Record<Sort, string> = {
  ban_chay: "Bán chạy",
  moi: "Mới nhất",
  danh_gia: "Đánh giá cao",
  giam_gia: "Giảm nhiều",
  gia_tang: "Giá tăng dần",
  gia_giam: "Giá giảm dần",
};

export interface ProductPage {
  items: Product[];
  total: number;
  page: number;
  page_size: number;
}

export class ShopError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

interface Options {
  method?: "GET" | "POST" | "PUT";
  body?: unknown;
  token?: string;
}

const FIELD_NAME: Record<string, string> = {
  so_dien_thoai: "Số điện thoại",
  nguoi_nhan: "Tên người nhận",
  dia_chi: "Địa chỉ",
  tinh_thanh: "Tỉnh/thành",
  full_name: "Họ tên",
  ten_san_pham: "Tên sản phẩm",
  ten_cua_hang: "Tên cửa hàng",
  gioi_thieu: "Giới thiệu",
  gia_niem_yet: "Giá bán",
  gia_goc: "Giá gốc",
  ton_kho: "Tồn kho",
  hinh_anh: "Ảnh",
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

async function call<T>(path: string, { method = "GET", body, token }: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ShopError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ShopError(errorText(data?.detail, res.status), res.status);
  return data as T;
}

const get = <T,>(path: string) => call<T>(path);

/** Gọi API cần đăng nhập. */
async function authed<T>(path: string, options: Options = {}): Promise<T> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ShopError("Bạn cần đăng nhập để tiếp tục.", 401);
  return call<T>(path, { ...options, token });
}

export const getCategories = () => get<Category[]>("/shop/categories");
export const getVouchers = () => get<Voucher[]>("/shop/vouchers");
export const getMalls = () => get<Mall[]>("/shop/malls");
export const getProduct = (id: number) => get<ProductDetail>(`/shop/products/${id}`);
export const getStore = (id: number) => get<Store>(`/shop/stores/${id}`);

export interface ProductQuery {
  q?: string;
  category?: number;
  store?: number;
  min_price?: number;
  max_price?: number;
  min_rating?: number;
  mall?: boolean;
  sale?: boolean;
  ids?: string;
  sort?: Sort;
  page?: number;
  page_size?: number;
}

export function getProducts(p: ProductQuery) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) s.set(k, String(v));
  return get<ProductPage>(`/shop/products?${s}`);
}

// ---------------------------------------------------------------- tài khoản và mua hàng

export type Role = "admin" | "quan_ly" | "nguoi_ban" | "khach_hang";
export const ROLE_LABEL: Record<Role, string> = {
  khach_hang: "Khách hàng",
  nguoi_ban: "Người bán",
  quan_ly: "Quản lý sàn",
  admin: "Admin",
};

export interface Address {
  nguoi_nhan: string;
  so_dien_thoai: string;
  tinh_thanh: string;
  dia_chi: string;
}

export interface Account {
  full_name: string | null;
  role: Role;
  cua_hang_id: number | null;
  ma_kh: string | null;
  email: string;
  ten_cua_hang: string | null;
  hang_thanh_vien: string | null;
  ngay_dang_ky: string | null;
  dia_chi: Address | null;
  don_mo_cua_hang: {
    ten_cua_hang: string;
    tinh_thanh: string;
    gioi_thieu: string;
    trang_thai: "Chờ duyệt" | "Đã duyệt" | "Từ chối";
    ly_do: string | null;
    created_at: string;
  } | null;
}

export const getAccount = () => authed<Account>("/shop/account");
export const updateAccount = (body: { full_name: string; dia_chi: Address | null }) =>
  authed<Account>("/shop/account", { method: "PUT", body });

export interface CartRequest {
  items: { san_pham_id: number; so_luong: number }[];
  ma_giam_gia: Record<number, string>;
}
export interface QuoteStore {
  cua_hang_id: number;
  ten_cua_hang: string;
  loai_cua_hang: "Mall" | "Thường";
  san_pham: Omit<OrderItem, "so_sao">[];
  tien_hang: number;
  ma_giam_gia: string | null;
  giam_gia: number;
  loi_ma: string | null;
  phi_van_chuyen: number;
  tong_thanh_toan: number;
}
export const PAYMENTS = ["COD", "Ví điện tử", "Thẻ", "Chuyển khoản"] as const;
export type Payment = (typeof PAYMENTS)[number];
export const FREESHIP_FROM = 300_000; // cùng mức với backend/app/api/market.py

export const getQuote = (body: CartRequest & { tinh_thanh?: string }) =>
  authed<{ cua_hang: QuoteStore[]; tong: number }>("/shop/quote", { method: "POST", body });
export const placeOrder = (body: CartRequest & { phuong_thuc: Payment; giao_toi: Address }) =>
  authed<{ don_hang: { id: number; ma_don: string; ten_cua_hang: string; tong_thanh_toan: number }[]; tong: number }>(
    "/shop/orders",
    { method: "POST", body },
  );
export const getMyOrders = () => authed<Order[]>("/shop/my-orders");
export const CANCEL_REASONS = ["Khách đổi ý", "Đặt nhầm sản phẩm", "Giao quá lâu", "Tìm được giá tốt hơn"];
export const cancelOrder = (id: number, ly_do: string) =>
  authed(`/shop/orders/${id}/cancel`, { method: "POST", body: { ly_do } });
export const confirmReceived = (id: number) => authed(`/shop/orders/${id}/received`, { method: "POST" });
export const sendReview = (body: { don_hang_id: number; san_pham_id: number; so_sao: number; noi_dung: string }) =>
  authed("/shop/reviews", { method: "POST", body });
export const applyForStore = (body: { ten_cua_hang: string; tinh_thanh: string; gioi_thieu: string }) =>
  authed("/shop/seller-application", { method: "POST", body });

// ---------------------------------------------------------------- kênh người bán

export interface SellerSummary {
  id: number;
  ten_cua_hang: string;
  loai: string;
  tinh_thanh: string;
  cho_xac_nhan: number;
  dang_giao: number;
  dang_ban: number;
  sap_het: number;
  doanh_thu_thang: number;
  /** cùng số ngày của tháng trước */
  doanh_thu_cung_ky: number;
  theo_ngay: { ngay: string; so_don: number; doanh_thu: number }[];
  ban_chay: { id: number; ten_san_pham: string; anh: string | null; da_ban: number; doanh_thu: number }[];
  can_nhap: { id: number; ten_san_pham: string; anh: string | null; ton_kho: number }[];
  so_sao_tb: number | null;
  theo_thang: { thang: string; so_don: number; doanh_thu: number }[];
}
export interface SellerOrder extends Order {
  tinh_thanh_giao: string;
  nguoi_nhan: string;
  so_dien_thoai: string | null;
  dia_chi: string | null;
}
export interface SellerProductInput {
  ten_san_pham: string;
  danh_muc_id: number;
  gia_niem_yet: number;
  gia_goc: number | null;
  ton_kho: number;
  thuong_hieu: string | null;
  mo_ta: string;
  hinh_anh: string[];
  trang_thai: "Đang bán" | "Ngừng bán";
}
export interface SellerProduct extends SellerProductInput {
  id: number;
  ma_sp: string;
  ten_danh_muc: string;
  ngay_dang: string;
  da_ban: number;
}
interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
export const CARRIERS = ["Giao Nhanh Việt", "Tốc Hành 24h", "Phương Nam Express", "Sao Mai Logistics"];
export const SELLER_CANCEL_REASONS = ["Hết hàng", "Không liên hệ được khách", "Sai giá niêm yết"];

export const getSellerSummary = () => authed<SellerSummary>("/seller/summary");
export const getSellerOrders = (status: string, page: number) =>
  authed<Paged<SellerOrder>>(`/seller/orders?${new URLSearchParams({ page: String(page), ...(status && { trang_thai: status }) })}`);
export const sellerOrderAction = (
  id: number,
  body: { hanh_dong: "xac_nhan" | "da_giao" | "huy"; don_vi_van_chuyen?: string; ly_do?: string },
) => authed(`/seller/orders/${id}`, { method: "POST", body });
export type ProductFilter = "" | "dang_ban" | "sap_het" | "ngung_ban";
export const getSellerProducts = (q: string, loc: ProductFilter, page: number) =>
  authed<Paged<SellerProduct>>(`/seller/products?${new URLSearchParams({ q, loc, page: String(page) })}`);
export const saveSellerProduct = (body: SellerProductInput, id?: number) =>
  authed<{ id: number }>(id ? `/seller/products/${id}` : "/seller/products", { method: id ? "PUT" : "POST", body });

// ---------------------------------------------------------------- quản lý sàn và admin

export interface Overview {
  theo_thang: { thang: string; so_don: number; so_don_huy: number; so_don_tra: number; doanh_thu: number; so_khach_mua: number }[];
  trang_thai: { trang_thai: string; so_don: number }[];
  cua_hang: { cua_hang_id: number; ten_cua_hang: string; loai: string; so_don: number; so_don_huy: number; doanh_thu: number }[];
  danh_muc: { ten: string; so_luong: number; doanh_thu: number }[];
}
export interface StoreApplication {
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
export interface AdminUser {
  user_id: string;
  full_name: string | null;
  email: string;
  role: Role;
  cua_hang_id: number | null;
  ten_cua_hang: string | null;
  ma_kh: string | null;
  created_at: string;
}
export const getOverview = () => authed<Overview>("/manage/overview");
export const getApplications = () => authed<StoreApplication[]>("/admin/applications");
export const decideApplication = (id: string, duyet: boolean, ly_do?: string) =>
  authed(`/admin/applications/${id}`, { method: "POST", body: { duyet, ly_do: ly_do ?? null } });
export const getUsers = (q: string) => authed<AdminUser[]>(`/admin/users?${new URLSearchParams({ q })}`);
export const getStoreNames = () => authed<{ id: number; ten_cua_hang: string }[]>("/admin/stores");
export const setUserRole = (id: string, role: Role, cua_hang_id: number | null) =>
  authed(`/admin/users/${id}/role`, { method: "PUT", body: { role, cua_hang_id } });

const VND = new Intl.NumberFormat("vi-VN");
export const formatVnd = (n: number) => `${VND.format(Math.round(n))}₫`;
export const formatSold = (n: number) =>
  n >= 1000 ? `${(n / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}k` : VND.format(n);
/** Tiền gọn cho biểu đồ và ô số: 4,9 tỷ, 320 tr */
export const shortVnd = (n: number) =>
  n >= 1e9
    ? `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ`
    : n >= 1e6
      ? `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`
      : formatVnd(n);
export const discountPercent = (p: { gia_niem_yet: number; gia_goc: number | null }) =>
  p.gia_goc ? Math.round((1 - p.gia_niem_yet / p.gia_goc) * 100) : 0;

// ---------------------------------------------------------------- trợ lý hỏi số liệu (khớp backend/app/schemas.py)

export interface Answer {
  query_id: string | null;
  status: "ok" | "needs_clarification" | "blocked" | "error";
  clarification: string | null;
  sql: string | null;
  explanation: string | null;
  columns: { name: string; type: string }[];
  rows: unknown[][];
  chart: { type: string; x: string; y: string } | null;
  warnings: string[];
}
export const askAssistant = (question: string, conversation_id?: string) =>
  authed<Answer>("/ask", { method: "POST", body: { question, conversation_id } });
export const sendAnswerFeedback = (query_id: string, rating: 1 | -1, comment?: string) =>
  authed("/feedback", { method: "POST", body: { query_id, rating, comment: comment || null } });
