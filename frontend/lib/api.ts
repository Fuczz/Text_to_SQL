import { getSupabase } from "@/lib/supabase";
import type { AskResponse } from "@/lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

async function authHeaders(): Promise<Record<string, string>> {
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

export async function ask(question: string): Promise<AskResponse> {
  const url = USE_MOCK ? "/api/mock-ask" : `${API_URL}/ask`;
  const headers = { "Content-Type": "application/json", ...(USE_MOCK ? {} : await authHeaders()) };
  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ question }) });
  if (!res.ok) throw new Error(await readError(res));
  return (await res.json()) as AskResponse;
}

export async function sendFeedback(queryId: string, rating: 1 | -1): Promise<void> {
  if (USE_MOCK) return;
  const res = await fetch(`${API_URL}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify({ query_id: queryId, rating }),
  });
  if (!res.ok) throw new Error(await readError(res));
}
