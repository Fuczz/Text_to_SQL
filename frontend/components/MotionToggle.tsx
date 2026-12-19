"use client";

import { setFullMotion, useFullMotion } from "@/lib/motion";

export default function MotionToggle({ className = "" }: { className?: string }) {
  const full = useFullMotion();
  return (
    <button
      type="button"
      onClick={() => setFullMotion(!full)}
      aria-pressed={full}
      aria-label="Hiệu ứng chuyển động"
      title={full ? "Tắt hiệu ứng chuyển động" : "Bật hiệu ứng chuyển động"}
      className={`btn grid size-11 shrink-0 place-items-center rounded-full ${full ? "text-accent" : "text-muted"} ${className}`}
    >
      <svg
        aria-hidden
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill={full ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M10 4l1.9 5.1L17 11l-5.1 1.9L10 18l-1.9-5.1L3 11l5.1-1.9z" />
        <path d="M18.5 3.5v4M16.5 5.5h4M18.5 16.5v3M17 18h3" />
      </svg>
    </button>
  );
}
