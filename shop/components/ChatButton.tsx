"use client";

import type { ReactNode } from "react";
import { openChat, type ChatTarget } from "@/lib/chat";

/** Nút mở khung tin nhắn (nhắn shop, hỏi chăm sóc khách hàng). Chưa đăng nhập thì khung chat đưa sang trang đăng nhập. */
export default function ChatButton({ target, className = "", children }: { target: ChatTarget; className?: string; children: ReactNode }) {
  return (
    <button type="button" onClick={() => openChat(target)} className={className}>
      {children}
    </button>
  );
}
