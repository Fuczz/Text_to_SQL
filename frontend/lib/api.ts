import { getSupabase } from "@/lib/supabase";
import type { AskResponse, HistoryItem, LogItem, Me, Role, SemanticLayer } from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

/** Trang Lịch sử đặt câu hỏi vào sessionStorage khi bấm "Hỏi lại" (không đưa câu hỏi lên URL). */
export const CHAT_PREFILL_KEY = "chat-prefill";

/** Phiên đăng nhập hết hạn hoặc token không hợp lệ (HTTP 401). */
export class AuthError extends Error {}

/** Chế độ dữ liệu giả: chọn vai trò để thử giao diện, lưu trong trình duyệt. */
const MOCK_ROLE_KEY = "mock-role";
export function getMockRole(): Role {
  try {
    return (localStorage.getItem(MOCK_ROLE_KEY) as Role) || "admin";
  } catch {
    return "admin";
  }
}
export function setMockRole(role: Role) {
  localStorage.setItem(MOCK_ROLE_KEY, role);
}

async function authHeaders(): Promise<Record<string, string>> {
  if (USE_MOCK) return { "X-Mock-Role": getMockRole() };
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function readError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return typeof body?.detail === "string" ? body.detail : `Lỗi ${res.status}`;
  } catch {
    return `Lỗi ${res.status}`;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = USE_MOCK ? `/api/mock${path}` : `${API_URL}${path}`;
  const headers = { "Content-Type": "application/json", ...(await authHeaders()), ...init.headers };
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch {
    throw new Error("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
  }
  if (res.status === 401) throw new AuthError(await readError(res));
  if (!res.ok) throw new Error(await readError(res));
  return (await res.json()) as T;
}

export const getMe = () => request<Me>("/me");
export const getHistory = () => request<HistoryItem[]>("/history");
export const getAdminLogs = () => request<LogItem[]>("/admin/logs");
export const getSemanticLayer = () => request<SemanticLayer>("/semantic-layer");

export function ask(question: string): Promise<AskResponse> {
  return request<AskResponse>("/ask", { method: "POST", body: JSON.stringify({ question }) });
}

export async function sendFeedback(queryId: string, rating: 1 | -1, comment?: string): Promise<void> {
  await request("/feedback", {
    method: "POST",
    body: JSON.stringify({ query_id: queryId, rating, comment: comment?.trim() || null }),
  });
}
