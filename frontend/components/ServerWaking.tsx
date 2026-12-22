"use client";

import { useEffect, useState } from "react";
import { SLOW_EVENT, wakeServer } from "@/lib/api";

/**
 * Máy chủ miễn phí ngủ khi lâu không ai dùng, lượt đầu chờ khoảng một phút. Mở trang là gọi đánh thức ngay, và khi một
 * lượt gọi chờ quá lâu thì báo cho người dùng biết đang chờ gì, thay vì để họ tưởng web treo.
 */
export default function ServerWaking() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    wakeServer();
    const onSlow = (e: Event) => setSlow((e as CustomEvent<boolean>).detail);
    window.addEventListener(SLOW_EVENT, onSlow);
    return () => window.removeEventListener(SLOW_EVENT, onSlow);
  }, []);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3">
      {slow && (
        <p className="max-w-md rounded-2xl border border-line bg-solid/95 px-4 py-2.5 text-center text-sm text-ink shadow-lg">
          Máy chủ đang khởi động lại sau lúc nghỉ, thường mất 30 đến 60 giây. Bạn cứ chờ, không cần bấm lại.
        </p>
      )}
    </div>
  );
}
