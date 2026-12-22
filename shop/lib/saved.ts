"use client";

// Danh sách mã sản phẩm nhớ trong trình duyệt: yêu thích và vừa xem. Chỉ lưu mã; giá và tồn kho luôn hỏi lại backend.
import { useSyncExternalStore } from "react";

const EMPTY: number[] = [];
const MAX = 48;

function makeList(key: string) {
  const listeners = new Set<() => void>();
  let cache: number[] | null = null;
  const read = () => {
    if (cache) return cache;
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "[]");
      cache = Array.isArray(v) ? v.filter((n) => Number.isInteger(n)) : EMPTY;
    } catch {
      cache = EMPTY;
    }
    return cache;
  };
  const write = (next: number[]) => {
    cache = next.slice(0, MAX);
    try {
      localStorage.setItem(key, JSON.stringify(cache));
    } catch {}
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };
  return { read, write, use: () => useSyncExternalStore(subscribe, read, () => EMPTY) };
}

const liked = makeList("cho-may-yeu-thich");
const seen = makeList("cho-may-vua-xem");

export const useLiked = liked.use;
export const useSeen = seen.use;
/** Đọc một lần, không theo dõi: gợi ý chụp danh sách lúc mở trang để thích thêm món không làm cả kệ xáo lại. */
export const readSeen = seen.read;
export const readLiked = liked.read;
export const markSeen = (id: number) => seen.write([id, ...seen.read().filter((x) => x !== id)]);
/** Trả về true nếu vừa thêm vào yêu thích. */
export function toggleLiked(id: number): boolean {
  const all = liked.read();
  const add = !all.includes(id);
  liked.write(add ? [id, ...all] : all.filter((x) => x !== id));
  return add;
}
