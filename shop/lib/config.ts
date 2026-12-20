"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getConfig, type ShopConfig } from "@/lib/shop";

// Phí giao do admin đặt. Trong lúc chờ tải thì dùng mức mặc định của sàn; số tiền thật luôn do backend tính lúc đặt hàng.
let config: ShopConfig = { mien_phi_giao_tu: 300_000, phi_giao_cung_tinh: 15_000, phi_giao_khac_tinh: 30_000 };
const DEFAULT = config;
const listeners = new Set<() => void>();
let asked = false;

export function useConfig(): ShopConfig {
  useEffect(() => {
    if (asked) return;
    asked = true;
    getConfig().then(
      (c) => {
        config = c;
        listeners.forEach((l) => l());
      },
      () => void (asked = false),
    );
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => config,
    () => DEFAULT,
  );
}
