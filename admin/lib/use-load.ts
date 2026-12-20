"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchOnce, recall } from "@/lib/keep";

/** Đặt tiêu đề tab theo dữ liệu vừa tải (trang chạy ở trình duyệt nên không dùng metadata được). */
export function useTitle(name?: string) {
  useEffect(() => {
    if (name) document.title = `${name} | Quản trị Chợ Mây`;
  }, [name]);
}

/**
 * Gọi API khi `key` đổi; bỏ qua kết quả về muộn của lần gọi trước. Đã tải gần đây thì trả ngay bản cũ rồi cập nhật ngầm.
 * `fresh`: luôn chờ bản mới, dùng cho số tiền sắp trả và form sửa.
 */
export function useLoad<T>(key: string, load: () => Promise<T>, { fresh = false } = {}) {
  const [state, setState] = useState<{ key: string; data?: T; error?: Error }>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  const full = `${key}#${attempt}`;

  useEffect(() => {
    let stale = false;
    (fresh ? load() : fetchOnce(key, load, attempt > 0)).then(
      (data) => !stale && setState({ key: full, data }),
      (error: Error) => !stale && setState({ key: full, error }),
    );
    return () => {
      stale = true;
    };
    // `load` được dựng lại mỗi lần render; `key` mới là thứ quyết định khi nào gọi lại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  const current = state.key === full ? state : undefined;
  const data = current ? current.data : fresh || attempt > 0 ? undefined : recall<T>(key);
  return { data, error: current?.error, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Giữ dữ liệu cũ trong lúc tải lại để danh sách không nhảy về khung chờ. */
export function useKept<T>(data: T | undefined): T | undefined {
  const [kept, setKept] = useState(data);
  if (data !== undefined && data !== kept) setKept(() => data);
  return data ?? kept;
}

/** Chạy một thao tác ghi: báo lỗi tại chỗ, thành công thì gọi `done`. */
export function useAction(done: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await job();
      done();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi, thử lại nhé.");
    }
    setBusy(false);
  }
  return { busy, error, run };
}

/** Đóng bảng nổi khi bấm ra ngoài hoặc nhấn Esc. Gắn ref trả về vào khung chứa cả nút lẫn bảng. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const box = useRef<T>(null);
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const on = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) latest.current();
    };
    document.addEventListener("pointerdown", on);
    document.addEventListener("keydown", on);
    return () => {
      document.removeEventListener("pointerdown", on);
      document.removeEventListener("keydown", on);
    };
  }, [open]);
  return box;
}
