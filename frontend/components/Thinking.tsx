"use client";

import { useEffect, useState } from "react";

/** Thẻ chờ: khung xương của câu trả lời và số giây đã chờ thật. */
export default function Thinking() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="frost rise max-w-lg space-y-4 rounded-[1.75rem] p-5 sm:p-6">
      <div className="flex items-center gap-3 text-sm">
        <span className="waiting flex items-end gap-1" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <p role="status">Đang sinh và kiểm duyệt truy vấn...</p>
        <span className="ml-auto tabular-nums text-muted" aria-hidden>
          {seconds}s
        </span>
      </div>
      <div className="space-y-2.5" aria-hidden>
        <div className="skeleton w-full" />
        <div className="skeleton w-4/5" />
        <div className="skeleton w-3/5" />
      </div>
    </div>
  );
}
