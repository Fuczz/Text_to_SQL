/**
 * Kênh WebSocket báo tin nhắn mới tức thì (backend: /ws, backend/app/services/live.py).
 *
 * Kênh chỉ báo "cuộc trò chuyện X vừa đổi" hoặc "bên kia đang soạn tin", không mang nội dung tin. Nhận được thì
 * web gọi lại API thường để lấy tin, nên quyền đọc vẫn do API kiểm tra. Mất kết nối (máy chủ ngủ, deploy lại,
 * mạng chập chờn) thì tự nối lại; trong lúc đó các trang vẫn tự hỏi lại vài giây một lần như cũ.
 *
 * Tệp này giống hệt ở shop/, seller/ và admin/.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase";

export type LiveEvent = { type: "thread"; id: number } | { type: "typing"; id: number; tu: "khach" | "shop" | "nhan_vien" };

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const WS_URL = API_URL.replace(/^http/, "ws").replace(/\/$/, "") + "/ws";
const TYPING_GAP = 2000;

const handlers = new Set<(e: LiveEvent) => void>();
const statusListeners = new Set<() => void>();
let socket: WebSocket | null = null;
let connected = false;
let retry = 1000;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastTyping = 0;
let watchingAuth = false;

function setConnected(next: boolean) {
  if (connected === next) return;
  connected = next;
  statusListeners.forEach((l) => l());
}

function later(ms: number) {
  if (timer || !handlers.size) return;
  timer = setTimeout(() => {
    timer = null;
    void open();
  }, ms);
}

async function open() {
  if (socket || !handlers.size || typeof WebSocket === "undefined") return;
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return; // chưa đăng nhập: đợi sự kiện đăng nhập của Supabase
  if (socket || !handlers.size) return;
  const ws = new WebSocket(WS_URL);
  socket = ws;
  // token gửi trong tin đầu tiên, không đặt trên địa chỉ (địa chỉ hay bị ghi vào nhật ký máy chủ)
  ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token }));
  ws.onmessage = (m) => {
    let e: { type?: string };
    try {
      e = JSON.parse(String(m.data));
    } catch {
      return;
    }
    if (e.type === "ready") {
      retry = 1000;
      setConnected(true);
    } else if (e.type === "thread" || e.type === "typing") {
      handlers.forEach((h) => h(e as LiveEvent));
    }
  };
  ws.onclose = (ev) => {
    if (socket === ws) socket = null;
    setConnected(false);
    // 4401: token hết hạn hoặc sai. Lần sau lấy lại phiên (Supabase tự làm mới token) rồi thử, chậm hơn.
    later(ev.code === 4401 ? 15000 : retry);
    retry = Math.min(retry * 2, 30000);
  };
}

function start() {
  if (!watchingAuth) {
    watchingAuth = true;
    getSupabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") socket?.close();
      else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") void open();
    });
    // máy tỉnh dậy, có mạng lại: thử nối ngay thay vì đợi hết lượt chờ
    window.addEventListener("online", () => void open());
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void open());
  }
  void open();
}

function stop() {
  if (handlers.size) return;
  if (timer) clearTimeout(timer);
  timer = null;
  socket?.close();
  socket = null;
  setConnected(false);
}

/** Nghe sự kiện từ máy chủ trong lúc component còn hiện. Kết nối mở khi có người nghe đầu tiên. */
export function useLive(handler: (e: LiveEvent) => void) {
  const ref = useRef(handler);
  useLayoutEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const h = (e: LiveEvent) => ref.current(e);
    handlers.add(h);
    start();
    return () => {
      handlers.delete(h);
      setTimeout(stop, 1000); // chuyển trang thì component mới nghe lại ngay, khỏi đóng rồi mở
    };
  }, []);
}

/** Đang nối được với máy chủ không: được thì các trang hỏi lại thưa hơn. */
export function useLiveConnected(): boolean {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => connected,
    () => false,
  );
}

/** Báo bên kia "đang soạn tin". Tối đa một lần mỗi 2 giây; mất kết nối thì thôi. */
export function sendTyping(threadId: number) {
  const now = Date.now();
  if (!connected || !socket || now - lastTyping < TYPING_GAP) return;
  lastTyping = now;
  socket.send(JSON.stringify({ type: "typing", id: threadId }));
}
