/** Tin nhắn của người mua: với cửa hàng và với chăm sóc khách hàng (AI trả lời trước). */
import { useSyncExternalStore } from "react";
import type { Attach, Msg } from "@/components/Conversation";
import { authed } from "@/lib/shop";

export type ThreadState = "mo" | "ai" | "cho_nguoi" | "nguoi" | "dong";

export interface ThreadRow {
  id: number;
  loai: "shop" | "cskh";
  trang_thai: ThreadState;
  cua_hang_id: number | null;
  ten: string;
  loai_cua_hang: string | null;
  ai_dang_viet: boolean;
  chua_doc: number;
  tin_cuoi: { noi_dung: string; nguoi_gui: Msg["nguoi_gui"]; created_at: string } | null;
}

export interface Thread {
  id: number;
  loai: "shop" | "cskh";
  trang_thai: ThreadState;
  cua_hang_id: number | null;
  ten: string;
  ai_dang_viet: boolean;
  ben_kia_doc_den: number;
  tin_nhan: Msg[];
}

export const getThreads = () => authed<ThreadRow[]>("/chat/threads");
export const getUnread = () => authed<{ so: number }>("/chat/unread");
export const getThread = (id: number, after: number) => authed<Thread>(`/chat/threads/${id}?after=${after}`);
export const startThread = (body: { loai: "shop"; cua_hang_id: number } | { loai: "cskh" }) =>
  authed<Omit<Thread, "tin_nhan">>("/chat/threads", { method: "POST", body });
export const sendMessage = (id: number, noi_dung: string, attach?: Attach | null) =>
  authed<{ id: number; ai_dang_viet?: boolean }>(`/chat/threads/${id}/messages`, {
    method: "POST",
    body: { noi_dung, san_pham_id: attach?.san_pham?.id, don_hang_id: attach?.don_hang?.id },
  });
export const askHuman = (id: number) => authed<Omit<Thread, "tin_nhan">>(`/chat/threads/${id}/human`, { method: "POST" });

// ---------------------------------------------------------------- mở khung chat từ bất kỳ trang nào

export interface ChatTarget {
  /** nhắn cửa hàng này; bỏ trống và cskh = false thì chỉ mở danh sách */
  store?: number;
  cskh?: boolean;
  attach?: Attach;
}

interface Dock {
  open: boolean;
  target: ChatTarget | null;
  /** tăng mỗi lần có yêu cầu mở mới, để khung chat biết mà xử lý */
  ask: number;
}

let dock: Dock = { open: false, target: null, ask: 0 };
const listeners = new Set<() => void>();
const emit = (next: Dock) => {
  dock = next;
  listeners.forEach((l) => l());
};

export function openChat(target: ChatTarget = {}) {
  emit({ open: true, target, ask: dock.ask + 1 });
}
/** Khung chat đã xử lý yêu cầu mở: xóa đi để lần dựng lại sau không đính kèm lại món cũ. */
export function takeTarget() {
  dock = { ...dock, target: null };
}
export function closeChat() {
  emit({ ...dock, open: false });
}
export function useDock(): Dock {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => dock,
    () => dock,
  );
}
