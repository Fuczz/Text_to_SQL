// Hợp đồng A: phải khớp với backend/app/schemas.py

export type AskStatus = "ok" | "needs_clarification" | "blocked" | "error";

export interface Column {
  name: string;
  type: "text" | "numeric" | "boolean" | string;
}

export interface ChartHint {
  type: "bar" | "line";
  x: string;
  y: string;
}

export interface AskResponse {
  query_id: string | null;
  status: AskStatus;
  clarification: string | null;
  sql: string | null;
  explanation: string | null;
  columns: Column[];
  rows: unknown[][];
  chart: ChartHint | null;
  warnings: string[];
  meta: Record<string, unknown>;
}

// ----- Các API khác (backend/app/api/routes.py) -----

export type Role = "admin" | "lanh_dao" | "can_bo_khoa" | "sinh_vien";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Quản trị",
  lanh_dao: "Lãnh đạo",
  can_bo_khoa: "Cán bộ khoa",
  sinh_vien: "Sinh viên",
};

/** GET /me */
export interface Me {
  user_id: string;
  role: Role;
  khoa_id: number | null;
  ma_sv: string | null;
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
}

/** GET /semantic-layer — nội dung data/semantic_layer.yaml */
export interface SemanticColumn {
  type?: string;
  description?: string;
  fk?: string;
  pii?: boolean;
}
export interface SemanticLayer {
  tables?: Record<string, { description?: string; columns?: Record<string, SemanticColumn> }>;
  metrics?: Record<string, { description?: string; sql?: string }>;
  synonyms?: Record<string, string>;
  roles?: Record<string, { tables: string[] | "*" }>;
}
