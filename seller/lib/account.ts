"use client";

// Tài khoản đang đăng nhập, dùng chung cho cả trang. Vai trò lấy từ backend (/shop/account) và chỉ để
// quyết định HIỆN nút nào; quyền thật do backend kiểm tra ở từng API.
import { useEffect, useSyncExternalStore } from "react";
import { getAccount, type Account } from "@/lib/shop";
import { forget } from "@/lib/keep";
import { getSupabase } from "@/lib/supabase";

type State = { status: "loading" | "guest" | "ready" | "error"; account?: Account; message?: string };

const LOADING: State = { status: "loading" };
const listeners = new Set<() => void>();
let state: State = LOADING;
let userId: string | null | undefined;

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

export async function refreshAccount() {
  const asked = userId;
  try {
    const account = await getAccount();
    if (asked === userId) set({ status: "ready", account });
  } catch (e) {
    if (asked === userId) set({ status: "error", message: e instanceof Error ? e.message : "Không tải được tài khoản" });
  }
}

let started = false;
function start() {
  if (started) return;
  started = true;
  try {
    getSupabase().auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null;
      if (next === userId) return; // chỉ là làm mới token
      if (userId !== undefined) forget();
      userId = next;
      if (!next) return set({ status: "guest" });
      set(LOADING);
      // Supabase giữ khóa phiên trong lúc gọi hàm này; gọi getSession() ngay sẽ bị treo.
      setTimeout(refreshAccount, 0);
    });
  } catch {
    set({ status: "guest" }); // chưa điền key Supabase: vẫn xem hàng được
  }
}

export function useAccount(): State {
  useEffect(start, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => LOADING,
  );
}

export const signOut = () => getSupabase().auth.signOut({ scope: "local" });

/** Chỉ nhận đường dẫn trong trang này, tránh bị dẫn sang web khác sau khi đăng nhập. */
export function safeNext(next: string | null): string {
  return next && /^\/(?![/\\])/.test(next) ? next : "/";
}
