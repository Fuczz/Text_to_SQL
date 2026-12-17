"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface Size {
  w: number;
  h: number;
  r: number;
}

/** Bề rộng phần mép kính bị bẻ cong. */
const rimWidth = ({ w, h }: Pick<Size, "w" | "h">) => Math.min(w, h) * 0.12;

/** Bản đồ dịch chuyển: giữa phẳng (xám), mép lệch dần vào trong như thấu kính. */
function lensMap({ w, h, r }: Size): string {
  const edge = rimWidth({ w, h });
  const rect = `width="${w}" height="${h}" rx="${r}"`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="x" x1="1" x2="0"><stop stop-color="#000"/><stop offset="1" stop-color="red"/></linearGradient>` +
    `<linearGradient id="y" x1="0" x2="0" y1="1" y2="0"><stop stop-color="#000"/><stop offset="1" stop-color="blue"/></linearGradient></defs>` +
    `<rect width="${w}" height="${h}" fill="rgb(128,0,128)"/><rect ${rect} fill="url(#x)"/>` +
    `<rect ${rect} fill="url(#y)" style="mix-blend-mode:screen"/>` +
    `<rect x="${edge}" y="${edge}" width="${w - edge * 2}" height="${h - edge * 2}" rx="${Math.max(r - edge, 0)}"` +
    ` fill="rgb(128,0,128)" style="filter:blur(${edge * 0.7}px)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Tấm kính lỏng: mép kính bẻ cong hình phía sau.
 * Chỉ Chromium hỗ trợ bộ lọc SVG trong backdrop-filter; trình duyệt khác dùng kính mờ trong globals.css.
 */
export default function Glass({ className = "", children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = `lens-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [size, setSize] = useState<Size | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !/Chrome\//.test(navigator.userAgent)) return;
    const observer = new ResizeObserver(() => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
      if (w && h) setSize({ w, h, r });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`glass ${className}`}
      style={size ? { backdropFilter: `url(#${id}) blur(1.5px) saturate(1.4) brightness(0.7)` } : undefined}
    >
      {size && (
        <svg aria-hidden className="pointer-events-none absolute size-0">
          <filter
            id={id}
            x="0"
            y="0"
            width={size.w}
            height={size.h}
            filterUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage href={lensMap(size)} x="0" y="0" width={size.w} height={size.h} result="map" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={rimWidth(size) * 1.2}
              xChannelSelector="R"
              yChannelSelector="B"
            />
          </filter>
        </svg>
      )}
      {children}
    </div>
  );
}
