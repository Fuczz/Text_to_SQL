// Hợp đồng A: phải khớp với backend/app/schemas.py

export type AskStatus = "ok" | "needs_clarification" | "needs_approval" | "blocked" | "error";

export interface Column {
  name: string;
  type: "text" | "numeric" | "boolean" | string;
}

export interface ChartHint {
  type: "bar" | "line";
  x: string;
  y: string;
}

export interface Anomaly {
  label: string;
  column: string;
  value: number;
  direction: "cao" | "thấp";
  text: string;
}

/** Phần kết quả, dùng chung cho câu trả lời, ô đã ghim và truy vấn đã duyệt. */
export interface ResultData {
  sql: string | null;
  columns: Column[];
  rows: unknown[][];
  chart: ChartHint | null;
  warnings: string[];
  insight?: string | null;
  anomalies?: Anomaly[];
}

export type Metric = "doanh_thu" | "so_don" | "ty_le_huy" | "ty_le_tra_hang" | "ty_le_tre_han";
export interface AnalysisPeriod {
  from: string; // YYYY-MM
  to: string;
  name: string;
  days: number;
}
export interface AnalysisFactor {
  name: string;
  unit: string;
  before: number;
  after: number;
  contribution: number;
}
export interface AnalysisGroup {
  name: string;
  before: number;
  after: number;
  contribution: number;
  excess: number;
  standout: boolean;
  dominant: boolean;
}
/** Phân tích nguyên nhân (backend/app/services/analysis.py). */
export interface Analysis {
  metric: Metric;
  metric_label: string;
  unit: string;
  scope: string[];
  shop: string | null;
  province: string | null;
  channel: string | null;
  current: AnalysisPeriod;
  baseline: AnalysisPeriod;
  total: { before: number; after: number; change: number; ordinary: boolean };
  factors: AnalysisFactor[];
  dimensions: { name: string; note: string | null; change: number; more: number; groups: AnalysisGroup[] }[];
  days: { period: "now" | "then"; day: number; value: number }[];
  notes: string[];
  queries: string[];
  conclusion: string[];
}

/** Dự báo theo tháng (backend/app/services/forecast.py). */
export interface Forecast {
  metric: Metric;
  metric_label: string;
  unit: string;
  history: { month: string; value: number }[];
  points: { month: string; value: number; low: number; high: number }[];
  method: string;
  error: number;
  trials: number;
  methods: { name: string; error: number }[];
  notes: string[];
  conclusion: string[];
}

/** POST /check */
export interface CheckResult {
  verdict: "khop" | "da_so" | "nguoc" | "khac" | "khong_ro";
  text: string;
  other: (ResultData & { explanation: string | null }) | null;
}

/** POST /boards/draft */
export interface BoardTile {
  title: string;
  question: string;
  query_id: string | null;
  data: ResultData | null;
  message: string | null;
}

/** Khác gì so với lần trước chạy cùng câu truy vấn. */
export interface Comparison {
  same: boolean;
  asked_at: string;
  changes: { label: string; column: string; before: string; after: string; up: boolean; percent: number | null }[];
  changed: number | null; // null = có dòng trùng tên nên không ghép được
  added: string[];
  removed: string[];
}

/** GET /conversations */
export interface Conversation {
  id: string;
  title: string;
  turns: number;
  updated_at: string;
}

/** GET /conversations/{id}. response = null: câu trả lời cũ không còn xem lại được. */
export interface SavedTurn {
  id: string;
  question: string;
  created_at: string;
  response: AskResponse | null;
}

export interface AskResponse extends ResultData {
  query_id: string | null;
  status: AskStatus;
  clarification: string | null;
  explanation: string | null;
  suggestions?: string[];
  analysis?: Analysis | null;
  forecast?: Forecast | null;
  approval_tables?: string[];
  comparison?: Comparison | null;
  basis?: Basis | null;
  meta: Record<string, unknown>;
}

/** Câu SQL tính trên dữ liệu nào, nói bằng lời (backend/app/services/basis.py). */
export interface Basis {
  tables: string[];
  filters: string[];
  /** Số điều kiện không dịch được ra lời: xem trong câu SQL. */
  other: number;
  /** Câu hỏi tiếp để tính lại cho năm khác. */
  periods: string[];
}

// ----- Các API khác (backend/app/api/routes.py) -----

export type Role = "admin" | "quan_ly" | "nguoi_ban" | "khach_hang";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Quản trị",
  quan_ly: "Quản lý",
  nguoi_ban: "Người bán",
  khach_hang: "Khách hàng",
};

/** GET /me */
export interface Me {
  user_id: string;
  role: Role;
  cua_hang_id: number | null;
  ma_kh: string | null;
  allowed_tables: string[] | null; // null = mọi bảng
}

/** GET /history — 50 câu gần nhất của chính người dùng */
export interface HistoryItem {
  id: string;
  question: string;
  sql: string | null;
  status: AskStatus;
  created_at: string;
}

/** GET /admin/logs — 200 truy vấn gần nhất của mọi người */
export interface LogItem extends HistoryItem {
  user_id: string | null;
  blocked_reason: string | null;
  attempts: number;
  latency_ms: number | null;
  model: string | null;
  tokens: number | null;
  cost_usd?: number | null;
  from_cache?: boolean;
}

/** GET /semantic-layer — nội dung data/semantic_layer.yaml */
export interface SemanticColumn {
  type?: string;
  description?: string;
  fk?: string;
  pii?: boolean;
}
export interface SemanticTable {
  description?: string;
  tu_khoa?: string[];
  columns?: Record<string, SemanticColumn>;
}
export interface SemanticLayer {
  version?: number; // 0 = bản gốc trong file
  tables?: Record<string, SemanticTable>;
  metrics?: Record<string, { description?: string; sql?: string }>;
  synonyms?: Record<string, string>;
  roles?: Record<string, { tables: string[] | "*"; can_duyet?: string[] }>;
}

// ----- backend/app/api/assistant.py -----

export interface Guide {
  role: Role;
  topics: { id: string; title: string; about: string; approval: boolean; examples: { question: string; approval: boolean }[] }[];
  metrics: { name: string; about: string }[];
  glossary: { word: string; meaning: string | null }[];
}

export interface Suggestion {
  question: string;
  source: "saved" | "history" | "example";
}

export interface Favorites {
  saved: { id: string; question: string }[];
  frequent: { question: string; times: number }[];
}

export interface Pin {
  id: string;
  title: string;
  question: string;
  sql: string;
  chart: ChartHint | null;
  created_at: string;
}

export interface Approval {
  id: string;
  question: string;
  sql: string;
  tables: string[];
  reason: string;
  status: "cho_duyet" | "da_duyet" | "tu_choi" | "het_han";
  show_pii: boolean;
  note: string | null;
  created_at: string;
  decided_at: string | null;
  expires_at: string | null;
  requester: string | null;
  role: Role | null;
  mine: boolean;
}

export interface WaitingExample {
  id: string;
  question: string;
  sql: string;
  role: Role | null;
  comment: string | null;
  problem: string | null;
}

/** GET /admin/ai/overview */
export interface AiOverview {
  tong: { so_cau: number; tokens: number; chi_phi: number; tu_bo_nho: number; chua_co_gia: number; dung: number; sai: number };
  theo_ngay: { moc: string; so_cau: number; dung: number; sai: number; chi_phi: number }[];
  theo_vai_tro: { ten: Role; so_cau: number }[];
  theo_model: { ten: string; so_cau: number; ok: number; tokens: number; chi_phi: number | null }[];
}
