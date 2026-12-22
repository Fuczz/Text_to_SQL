"use client";

// Giỏ hàng nằm trong localStorage của trình duyệt. Giá ở đây chỉ để hiển thị: lúc thanh toán backend tính lại từ CSDL.
import { useSyncExternalStore } from "react";
import type { Product } from "@/lib/shop";

export interface CartItem {
  id: number;
  ten: string;
  anh: string | null;
  gia: number;
  ton_kho: number;
  cua_hang_id: number;
  cua_hang: string;
  so_luong: number;
}

const KEY = "cho-may-gio-hang-2";
const EMPTY: CartItem[] = [];
const listeners = new Set<() => void>();
let cache: CartItem[] | null = null;

function read(): CartItem[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? v : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(next: CartItem[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  listeners.add(l);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export const useCart = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export function addToCart(p: Product, so_luong: number) {
  const items = read();
  const old = items.find((i) => i.id === p.id);
  if (old) return setQuantity(p.id, old.so_luong + so_luong);
  write([
    ...items,
    {
      id: p.id,
      ten: p.ten_san_pham,
      anh: p.anh,
      gia: p.gia_niem_yet,
      ton_kho: p.ton_kho,
      cua_hang_id: p.cua_hang_id,
      cua_hang: p.ten_cua_hang,
      so_luong: Math.min(so_luong, p.ton_kho),
    },
  ]);
}

export function setQuantity(id: number, n: number) {
  write(read().map((i) => (i.id === id ? { ...i, so_luong: Math.max(1, Math.min(n, i.ton_kho)) } : i)));
}

export const removeFromCart = (id: number) => write(read().filter((i) => i.id !== id));

export const clearCart = () => write([]);

export function groupByStore(items: CartItem[]): [number, CartItem[]][] {
  const stores = new Map<number, CartItem[]>();
  for (const i of items) stores.set(i.cua_hang_id, [...(stores.get(i.cua_hang_id) ?? []), i]);
  return [...stores];
}
