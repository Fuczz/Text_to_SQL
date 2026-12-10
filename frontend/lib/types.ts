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
