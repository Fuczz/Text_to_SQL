"use client";

// Mấy mảnh giao diện nhỏ dùng chung trong Kênh người bán (chép từ shop/components/ProductCard.tsx).
import { formatVnd } from "@/lib/shop";

export function Stars({ value, size = 13 }: { value: number; size?: number }) {
  const row = (fill: string) => (
    <span className="flex">
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" fill={fill} aria-hidden className="shrink-0">
          <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
        </svg>
      ))}
    </span>
  );
  return (
    <span className="relative inline-flex shrink-0" role="img" aria-label={`${value.toLocaleString("vi-VN")} trên 5 sao`}>
      {row("#d8ddd8")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(value / 5) * 100}%` }}>
        {row("var(--star)")}
      </span>
    </span>
  );
}

export function Price({ value, className = "" }: { value: number; className?: string }) {
  return <span className={`font-bold tabular-nums ${className}`}>{formatVnd(value)}</span>;
}

export function Failed({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
      <p role="alert" className="text-price">
        {message}
      </p>
      {onRetry && (
        <button onClick={onRetry} className="btn">
          Thử lại
        </button>
      )}
    </div>
  );
}
