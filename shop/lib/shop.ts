// API của Chợ Mây: xem hàng (backend/app/api/shop.py), mua bán (market.py), kênh người bán (manage.py, seller.py).
// Web người bán (seller/) giữ một bản chép của file này: sửa kiểu dữ liệu chung thì sửa cả hai.
import { forget } from "@/lib/keep";
import { getSupabase } from "@/lib/supabase";

export const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3002";
export const ASSISTANT_URL = process.env.NEXT_PUBLIC_ASSISTANT_URL ?? "http://localhost:3000";
export const SHOP_URL = process.env.NEXT_PUBLIC_SHOP_URL ?? "http://localhost:3001";
export const SELLER_URL = process.env.NEXT_PUBLIC_SELLER_URL ?? "http://localhost:3003";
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
  phan_hoi: string | null;
}

export interface ProductDetail extends Product {
  trang_thai_cua_hang: string;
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
  trang_thai: string;
  gioi_thieu: string | null;
  anh_dai_dien: string | null;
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
  anh_dai_dien: "Ảnh cửa hàng",
  ma_code: "Mã (4 đến 20 chữ không dấu, số hoặc gạch nối)",
  gia_tri: "Mức giảm",
  giam_toi_da: "Giảm tối đa",
  don_toi_thieu: "Đơn tối thiểu",
  so_luot_toi_da: "Số lượt",
  noi_dung: "Nội dung",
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
  if (method !== "GET" && path !== "/shop/quote" && !path.startsWith("/chat")) forget(); // hỏi giá, nhắn tin không làm đổi dữ liệu hàng
  if (!res.ok) throw new ShopError(errorText(data?.detail, res.status), res.status);
  return data as T;
}

const get = <T>(path: string) => call<T>(path);

/** Gọi API cần đăng nhập. */
export async function authed<T>(path: string, options: Options = {}): Promise<T> {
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

export interface ShopConfig {
  mien_phi_giao_tu: number;
  phi_giao_cung_tinh: number;
  phi_giao_khac_tinh: number;
}
export const getConfig = () => get<ShopConfig>("/shop/config");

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
export const updateAccount = (body: { full_name: string; dia_chi: Address | null }) => authed<Account>("/shop/account", { method: "PUT", body });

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

export const getQuote = (body: CartRequest & { tinh_thanh?: string }) =>
  authed<{ cua_hang: QuoteStore[]; tong: number }>("/shop/quote", { method: "POST", body });
export const placeOrder = (body: CartRequest & { phuong_thuc: Payment; giao_toi: Address }) =>
  authed<{ don_hang: { id: number; ma_don: string; ten_cua_hang: string; tong_thanh_toan: number }[]; tong: number }>("/shop/orders", { method: "POST", body });
export const getMyOrders = () => authed<Order[]>("/shop/my-orders");

/** Số liệu mua sắm của chính mình (backend/app/api/buyer.py). Tiền là đơn đã giao, sau giảm giá. */
export interface MySummary {
  so_don: number;
  da_giao: number;
  dang_xu_ly: number;
  da_huy: number;
  tra_hang: number;
  tong_chi: number;
  tiet_kiem: number;
  phi_van_chuyen: number;
  so_mon: number;
  so_cua_hang: number;
  don_dau_tien: string | null;
  don_gan_nhat: string | null;
  gia_tri_tb: number | null;
  thanh_toan_hay_dung: string | null;
  theo_thang: { thang: string; chi: number; so_don: number }[];
  danh_muc: { id: number; ten_danh_muc: string; chi: number; so_mon: number }[];
  cua_hang: { id: number; ten_cua_hang: string; loai: string; so_don: number; chi: number }[];
  thuong_hieu: { thuong_hieu: string; so_mon: number }[];
  mua_lai: {
    id: number;
    ten_san_pham: string;
    anh: string | null;
    gia_niem_yet: number;
    ton_kho: number;
    da_mua: number;
    lan_cuoi: string;
    gia_lan_truoc: number;
  }[];
  da_danh_gia: number;
  sao_tb_da_cho: number | null;
  cho_danh_gia: number;
  hang: string;
  hang_sau: string | null;
  moc_sau: number | null;
  con_thieu: number | null;
  tien_do: number;
}
export const getMySummary = () => authed<MySummary>("/shop/my-summary");

/** Món gợi ý kèm một câu lý do ngắn. */
export type Suggested = Product & { ly_do: string };
export interface SuggestQuery {
  seed: number;
  seen: number[];
  liked: number[];
  about?: number;
  page?: number;
  page_size?: number;
}
/** Đăng nhập thì backend tính cả món đã mua; cùng `seed` thì cùng thứ tự, đổi `seed` là xáo lại. */
export function getSuggestions(q: SuggestQuery, signedIn: boolean) {
  const s = new URLSearchParams({ seed: String(q.seed), page: String(q.page ?? 1), page_size: String(q.page_size ?? 24) });
  if (q.seen.length) s.set("seen", q.seen.slice(0, 24).join(","));
  if (q.liked.length) s.set("liked", q.liked.slice(0, 24).join(","));
  if (q.about) s.set("about", String(q.about));
  const path = `${signedIn ? "/shop/for-you" : "/shop/recommendations"}?${s}`;
  return signedIn ? authed<Paged<Suggested>>(path) : get<Paged<Suggested>>(path);
}
export const CANCEL_REASONS = ["Khách đổi ý", "Đặt nhầm sản phẩm", "Giao quá lâu", "Tìm được giá tốt hơn"];
export const cancelOrder = (id: number, ly_do: string) => authed(`/shop/orders/${id}/cancel`, { method: "POST", body: { ly_do } });
export const RETURN_REASONS = ["Hàng lỗi, hư hỏng", "Giao sai sản phẩm", "Thiếu hàng", "Không đúng mô tả"];
export const RETURN_DAYS = 7; // cùng mức với backend/app/api/market.py
export const askReturn = (id: number, ly_do: string, mo_ta: string) => authed(`/shop/orders/${id}/return`, { method: "POST", body: { ly_do, mo_ta } });
export const getMyReturns = () => authed<(Omit<ReturnRequest, "id"> & { don_hang_id: number })[]>("/shop/returns");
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
  trang_thai: StoreSettings["trang_thai"];
  ly_do_khoa: string | null;
  tra_hang_cho: number;
  cho_tra_loi: number;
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
export interface SellerProduct extends Omit<SellerProductInput, "trang_thai"> {
  trang_thai: "Đang bán" | "Ngừng bán" | "Bị khóa";
  ly_do_khoa: string | null;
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
export const getSellerOrders = (status: string, q: string, page: number) =>
  authed<Paged<SellerOrder>>(`/seller/orders?${new URLSearchParams({ page: String(page), q, ...(status && { trang_thai: status }) })}`);
export const sellerOrderAction = (id: number, body: { hanh_dong: "xac_nhan" | "da_giao" | "huy"; don_vi_van_chuyen?: string; ly_do?: string }) =>
  authed(`/seller/orders/${id}`, { method: "POST", body });
export type ProductFilter = "" | "dang_ban" | "sap_het" | "ngung_ban";
export const getSellerProducts = (q: string, loc: ProductFilter, page: number) =>
  authed<Paged<SellerProduct>>(`/seller/products?${new URLSearchParams({ q, loc, page: String(page) })}`);
export const saveSellerProduct = (body: SellerProductInput, id?: number) =>
  authed<{ id: number }>(id ? `/seller/products/${id}` : "/seller/products", { method: id ? "PUT" : "POST", body });

export interface ReturnRequest {
  id: string;
  ly_do: string;
  mo_ta: string | null;
  trang_thai: "Chờ xử lý" | "Chấp nhận" | "Từ chối";
  phan_hoi: string | null;
  created_at: string;
}
export interface SellerReturn extends ReturnRequest {
  don_hang_id: number;
  ma_don: string;
  tong_thanh_toan: number;
  nguoi_nhan: string;
  san_pham: string;
}
export interface OrderDetail extends Omit<SellerOrder, "san_pham"> {
  kenh: string;
  ma_kh: string;
  tinh_thanh_gui: string;
  ma_giam_gia: string | null;
  ngay_gui: string | null;
  san_pham: (Omit<OrderItem, "so_sao"> & { ma_sp: string })[];
  thanh_toan: { ngay_thanh_toan: string; so_tien: number; phuong_thuc: string; loai: string }[];
  tra_hang: ReturnRequest | null;
}
export interface VoucherInput {
  ma_code: string;
  loai: "Phần trăm" | "Số tiền";
  gia_tri: number;
  giam_toi_da: number | null;
  don_toi_thieu: number;
  ngay_bat_dau: string;
  ngay_ket_thuc: string;
  so_luot_toi_da: number | null;
}
export interface SellerVoucher extends VoucherInput {
  id: number;
  dang_bat: boolean;
  tinh_trang: "dang_chay" | "sap_toi" | "ket_thuc";
  da_dung: number;
  da_giam: number;
}
export interface SellerReview {
  id: number;
  so_sao: number;
  noi_dung: string | null;
  ngay_danh_gia: string;
  phan_hoi: string | null;
  san_pham_id: number;
  ten_san_pham: string;
  anh: string | null;
  ma_don: string;
  khach: string;
}
export interface SellerCustomer {
  ma_kh: string;
  ho_ten: string;
  tinh_thanh: string;
  so_don: number;
  da_huy: number;
  chi_tieu: number;
  don_gan_nhat: string;
}
interface ReportTotal {
  so_don: number;
  da_giao: number;
  da_huy: number;
  tra_hang: number;
  doanh_thu: number;
  giam_gia: number;
  so_khach: number;
}
export interface SellerReport {
  tu: string;
  den: string;
  don_vi: "ngay" | "thang";
  tong: ReportTotal;
  ky_truoc: ReportTotal;
  theo_moc: { moc: string; so_don: number; doanh_thu: number }[];
  thanh_toan: { ten: string; so_don: number; doanh_thu: number }[];
  tinh_thanh: { ten: string; so_don: number; doanh_thu: number }[];
  ly_do_huy: { ten: string; so_don: number }[];
  san_pham: { id: number; ma_sp: string; ten: string; so_luong: number; doanh_thu: number }[];
}
export interface StoreSettings {
  id: number;
  ma_cua_hang: string;
  ten_cua_hang: string;
  tinh_thanh: string;
  loai: string;
  trang_thai: "Hoạt động" | "Tạm nghỉ" | "Bị khóa";
  gioi_thieu: string | null;
  anh_dai_dien: string | null;
  ly_do_khoa: string | null;
}
const qs = (p: Record<string, string | number | boolean>) =>
  new URLSearchParams(
    Object.entries(p)
      .filter(([, v]) => v !== "" && v !== false)
      .map(([k, v]): [string, string] => [k, String(v)]),
  );

export const getSellerOrder = (id: number) => authed<OrderDetail>(`/seller/orders/${id}`);
export const confirmOrders = (ids: number[], don_vi_van_chuyen: string) =>
  authed<{ xong: number; loi: { id: number; loi: string }[] }>("/seller/orders-confirm", { method: "POST", body: { ids, don_vi_van_chuyen } });
export const setProductsStatus = (ids: number[], trang_thai: SellerProductInput["trang_thai"]) =>
  authed<{ xong: number }>("/seller/products-status", { method: "POST", body: { ids, trang_thai } });
export const getSellerReturns = (trang_thai: string, page: number) => authed<Paged<SellerReturn>>(`/seller/returns?${qs({ trang_thai, page })}`);
export const answerReturn = (id: string, chap_nhan: boolean, phan_hoi: string) =>
  authed(`/seller/returns/${id}`, { method: "POST", body: { chap_nhan, phan_hoi: phan_hoi || null } });
export const getSellerVouchers = (tinh_trang: string, page: number) => authed<Paged<SellerVoucher>>(`/seller/vouchers?${qs({ tinh_trang, page })}`);
export const saveSellerVoucher = (body: VoucherInput, id?: number) =>
  authed(id ? `/seller/vouchers/${id}` : "/seller/vouchers", { method: id ? "PUT" : "POST", body });
export const switchSellerVoucher = (id: number, bat: boolean) => authed(`/seller/vouchers/${id}/switch`, { method: "POST", body: { bat } });
export const getSellerReviews = (so_sao: string, chua_tra_loi: boolean, page: number) =>
  authed<Paged<SellerReview> & { phan_bo_sao: Record<string, number> }>(`/seller/reviews?${qs({ so_sao, chua_tra_loi, page })}`);
export const replyReview = (id: number, noi_dung: string) => authed(`/seller/reviews/${id}/reply`, { method: "POST", body: { noi_dung } });
export const getSellerCustomers = (q: string, sap_xep: string, page: number) => authed<Paged<SellerCustomer>>(`/seller/customers?${qs({ q, sap_xep, page })}`);
export const getSellerReport = (tu: string, den: string) => authed<SellerReport>(`/seller/report?${qs({ tu, den })}`);
export const getStoreSettings = () => authed<StoreSettings>("/seller/store");
export const saveStoreSettings = (body: { ten_cua_hang: string; tinh_thanh: string; gioi_thieu: string; anh_dai_dien: string; tam_nghi: boolean }) =>
  authed<StoreSettings>("/seller/store", { method: "PUT", body });

const VND = new Intl.NumberFormat("vi-VN");
export const formatVnd = (n: number) => `${VND.format(Math.round(n))}₫`;
export const formatSold = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}k` : VND.format(n));
/** Tiền gọn cho biểu đồ và ô số: 4,9 tỷ, 320 tr */
export const shortVnd = (n: number) =>
  n >= 1e9
    ? `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ`
    : n >= 1e6
      ? `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`
      : formatVnd(n);
export const discountPercent = (p: { gia_niem_yet: number; gia_goc: number | null }) => (p.gia_goc ? Math.round((1 - p.gia_niem_yet / p.gia_goc) * 100) : 0);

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
export const askAssistant = (question: string, conversation_id?: string) => authed<Answer>("/ask", { method: "POST", body: { question, conversation_id } });
export const sendAnswerFeedback = (query_id: string, rating: 1 | -1, comment?: string) =>
  authed("/feedback", { method: "POST", body: { query_id, rating, comment: comment || null } });
