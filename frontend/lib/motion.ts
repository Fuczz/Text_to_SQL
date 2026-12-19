"use client";

import { useEffect, useSyncExternalStore } from "react";
import { MOTION_KEY } from "@/lib/motion-script";

const CHANGE = "motionchange";

export const isFullMotion = () => document.documentElement.dataset.motion !== "calm";

function subscribe(notify: () => void) {
  addEventListener(CHANGE, notify);
  return () => removeEventListener(CHANGE, notify);
}

export function useFullMotion(): boolean {
  return useSyncExternalStore(subscribe, isFullMotion, () => true);
}

export function setFullMotion(full: boolean) {
  const value = full ? "full" : "calm";
  document.documentElement.dataset.motion = value;
  try {
    localStorage.setItem(MOTION_KEY, value);
  } catch {
    // Trình duyệt chặn lưu trữ: lựa chọn chỉ có hiệu lực tới khi tải lại trang.
  }
  dispatchEvent(new Event(CHANGE));
}

/** Đang chờ máy chủ: nền tăng tốc các tia sáng chạy dọc đường nét. */
export function useBusyBackdrop(busy: boolean) {
  useEffect(() => {
    if (!busy) return;
    document.documentElement.dataset.busy = "";
    return () => {
      delete document.documentElement.dataset.busy;
    };
  }, [busy]);
}
