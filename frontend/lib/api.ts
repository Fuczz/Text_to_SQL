import { getSupabase } from "@/lib/supabase";
import type {
  AiOverview,
  Approval,
  AskResponse,
  BoardTile,
  CheckResult,
  ChartHint,
  Conversation,
  Favorites,
  Guide,
  HistoryItem,
  LogItem,
  Me,
  Metric,
  Pin,
  ResultData,
  Role,
  SavedTurn,
  SemanticLayer,
  Suggestion,
  WaitingExample,
} from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";
export const SHOP_URL = process.env.NEXT_PUBLIC_SHOP_URL ?? "http://localhost:3001";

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

/** Sự kiện trên window: detail true khi một lượt gọi chờ quá lâu (máy chủ đang thức dậy), false khi đã có phản hồi. */
export const SLOW_EVENT = "may-chu-cham";
const SLOW_MS = 6000;
const NAP_MS = 10 * 60 * 1000; // Render cho máy chủ miễn phí ngủ sau 15 phút không ai gọi
let waiting = 0;
let alive = 0; // lần cuối máy chủ trả lời: vừa trả lời xong thì lượt chậm là do câu hỏi khó, không phải đang ngủ

function slow(on: boolean) {
  waiting += on ? 1 : -1;
  window.dispatchEvent(new CustomEvent(SLOW_EVENT, { detail: waiting > 0 }));
}

let woken = false;
/** Gọi đánh thức máy chủ ngay khi mở trang, để lúc người dùng gõ xong câu hỏi thì máy chủ đã sẵn sàng. */
export function wakeServer() {
  if (USE_MOCK || woken) return;
  woken = true;
  void fetch(`${API_URL}/health`, { cache: "no-store" })
    .then(() => (alive = Date.now()))
    .catch(() => undefined);
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const url = USE_MOCK ? `/api/mock${path}` : `${API_URL}${path}`;
  const headers = { "Content-Type": "application/json", ...(await authHeaders()), ...init.headers };
  let res: Response;
  let late = false;
  // Chỉ đo tới lúc máy chủ bắt đầu trả lời; câu hỏi dài vẫn báo tiến trình riêng.
  const timer = setTimeout(() => {
    if (Date.now() - alive < NAP_MS) return;
    late = true;
    slow(true);
  }, SLOW_MS);
  try {
    res = await fetch(url, { ...init, headers });
  } catch {
    throw new Error("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
  } finally {
    clearTimeout(timer);
    if (late) slow(false);
  }
  alive = Date.now();
  if (res.status === 401) throw new AuthError(await readError(res));
  if (!res.ok) throw new Error(await readError(res));
  return res;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return (await (await send(path, init)).json()) as T;
}

const write = <T = unknown>(method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) =>
  request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const getMe = () => request<Me>("/me");
export const getHistory = () => request<HistoryItem[]>("/history");
export const deleteQuestion = (id: string) => write("DELETE", `/history/${id}`);
export const deleteHistory = () => write("DELETE", "/history");
/** Chạy lại câu truy vấn đã lưu để lấy số mới nhất. Không gọi AI. */
export const refreshAnswer = (id: string) => write<AskResponse>("POST", `/history/${id}/refresh`);

export const getConversations = () => request<Conversation[]>("/conversations");
export const openConversation = (id: string) => request<SavedTurn[]>(`/conversations/${encodeURIComponent(id)}`);
export const deleteConversation = (id: string) => write("DELETE", `/conversations/${id}`);

export const getAdminLogs = () => request<LogItem[]>("/admin/logs");
export const getSemanticLayer = () => request<SemanticLayer>("/semantic-layer");

/** Các bước backend báo về trong lúc trả lời (ask_service.ask). */
export type AskStep = "du_bao" | "lap_ke_hoach" | "phan_tich" | "viet_sql" | "kiem_duyet" | "chay" | "sua_loi" | "doc_ket_qua";

/** Hỏi và nhận tiến trình từng bước. Cùng conversationId thì câu sau hiểu được câu trước. */
export async function ask(question: string, conversationId: string | undefined, onStep: (s: AskStep) => void): Promise<AskResponse> {
  const body = { question, conversation_id: conversationId };
  if (USE_MOCK) return write<AskResponse>("POST", "/ask", body);
  const res = await send("/ask/stream", { method: "POST", body: JSON.stringify(body) });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    let chunk;
    try {
      chunk = await reader.read();
    } catch {
      throw new Error("Mất kết nối khi đang chờ trả lời. Hãy hỏi lại.");
    }
    if (chunk.done) throw new Error("Máy chủ ngắt giữa chừng. Hãy hỏi lại.");
    buffer += decoder.decode(chunk.value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop()!;
    for (const e of events) {
      const data = JSON.parse(e.slice("data: ".length)) as { step?: AskStep; result?: AskResponse; error?: string };
      if (data.step) onStep(data.step);
      if (data.error) throw new Error(data.error);
      if (data.result) return data.result;
    }
  }
}

export const analyse = (body: {
  metric: Metric;
  current: [string, string];
  baseline: [string, string];
  shop: string | null;
  province: string | null;
  channel: string | null;
}) => write<AskResponse>("POST", "/analysis", body);

export const checkAnswer = (query_id: string) => write<CheckResult>("POST", "/check", { query_id });
export const draftBoard = (request: string) => write<{ tiles: BoardTile[]; message: string | null }>("POST", "/boards/draft", { request });

export const runSql = (sql: string, question: string) => write<AskResponse>("POST", "/sql", { sql, question });

export async function downloadResult(queryId: string, format: "csv" | "xlsx"): Promise<void> {
  const res = await send("/export", { method: "POST", body: JSON.stringify({ query_id: queryId, format }) });
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `ket-qua.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const getFavorites = () => request<Favorites>("/favorites");
export const getGuide = () => request<Guide>("/guide");
/** POST để chữ đang gõ không nằm trên địa chỉ. signal: hủy lượt cũ khi người dùng gõ tiếp. */
export const getSuggestions = (q: string, signal?: AbortSignal) =>
  request<Suggestion[]>("/suggest", { method: "POST", body: JSON.stringify({ q }), signal });
export const addFavorite = (question: string) => write("POST", "/favorites", { question });
export const removeFavorite = (id: string) => write("DELETE", `/favorites/${id}`);

export const dismissFrequent = (question: string) => write("POST", "/favorites/dismiss", { question });

export const getPins = () => request<Pin[]>("/pins");
export const addPin = (query_id: string, title: string, chart: ChartHint | null) => write("POST", "/pins", { query_id, title, chart });
export const runPin = (id: string) => write<ResultData>("POST", `/pins/${id}/run`);
export const orderPins = (ids: string[]) => write("PUT", "/pins/order", { ids });
export const removePin = (id: string) => write("DELETE", `/pins/${id}`);

export interface ReportSettings {
  weekly_day: number | null;
  alerts: boolean;
  hour: number;
  last_error: string | null;
  email: string | null;
  /** Máy chủ đã cấu hình gửi email. */
  ready: boolean;
  /** Tài khoản đã nối bot Telegram: báo cáo cũng gửi qua bot. */
  telegram?: boolean;
  /** Máy chủ có bot Telegram. */
  bot?: boolean;
}
export const getReports = () => request<ReportSettings>("/reports");
export const saveReports = (body: Pick<ReportSettings, "weekly_day" | "alerts" | "hour">) => write("PUT", "/reports", body);
export const previewReport = () => request<{ subject: string; html: string }>("/reports/preview");
export const sendTestReport = () => write("POST", "/reports/test");

export const getTelegram = () => request<{ ready: boolean; linked: boolean }>("/telegram");
export const linkTelegram = () => write<{ url: string; minutes: number }>("POST", "/telegram/link");
export const unlinkTelegram = () => write("DELETE", "/telegram/link");

export const getApprovals = () => request<Approval[]>("/approvals");
export const requestApproval = (query_id: string, reason: string) => write("POST", "/approvals", { query_id, reason });
export const decideApproval = (id: string, body: { approve: boolean; show_pii: boolean; note: string }) =>
  write("POST", `/approvals/${id}/decide`, body);
export const runApproved = (id: string) => write<ResultData>("POST", `/approvals/${id}/run`);

export const saveSemanticLayer = (body: object) => write<{ version: number }>("PUT", "/semantic-layer", body);
export const getLayerVersions = () =>
  request<{ current: number; versions: { id: number; note: string | null; author: string | null; created_at: string }[] }>("/semantic-layer/versions");
export const restoreLayer = (id: number) => write("POST", `/semantic-layer/versions/${id}/restore`);
export const suggestDescriptions = (table: string) =>
  write<{ suggestion: { description: string; tu_khoa: string[]; columns: Record<string, string> }; model: string }>("POST", "/semantic-layer/suggest", {
    table,
  });

export const getExamples = () => request<{ waiting: WaitingExample[]; learned: { id: string; question: string; sql: string }[] }>("/admin/examples");
export const acceptExample = (body: { query_id: string; question: string; sql: string }) => write("POST", "/admin/examples", body);
export const dropExample = (id: string) => write("DELETE", `/admin/examples/${id}`);

export const getAiOverview = (days: number) => request<AiOverview>(`/admin/ai/overview?ngay=${days}`);

export async function sendFeedback(queryId: string, rating: 1 | -1, comment?: string): Promise<void> {
  await request("/feedback", {
    method: "POST",
    body: JSON.stringify({ query_id: queryId, rating, comment: comment?.trim() || null }),
  });
}
