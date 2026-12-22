"use client";

import { useSyncExternalStore } from "react";

const KEY = "admin-hieu-ung";
const CHANGE = "motionchange";

export const isFullMotion = () => document.documentElement.dataset.motion !== "calm";

function subscribe(notify: () => void) {
  addEventListener(CHANGE, notify);
  return () => removeEventListener(CHANGE, notify);
}
export const useFullMotion = () => useSyncExternalStore(subscribe, isFullMotion, () => true);

function apply(full: boolean) {
  document.documentElement.dataset.motion = full ? "full" : "calm";
  dispatchEvent(new Event(CHANGE));
}

/** Lựa chọn đã lưu; chưa chọn thì theo cài đặt giảm chuyển động của máy. */
export function initMotion() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {}
  apply(saved ? saved === "full" : !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export function setFullMotion(full: boolean) {
  try {
    localStorage.setItem(KEY, full ? "full" : "calm");
  } catch {} // trình duyệt chặn lưu trữ: lựa chọn chỉ giữ tới khi tải lại trang
  apply(full);
}
