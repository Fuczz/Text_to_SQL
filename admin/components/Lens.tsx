"use client";

import { useEffect, useId, useRef, useState } from "react";

const BEZEL = 22;
const BEND = 70;

/** Bản đồ khúc xạ: giữa tấm kính ánh sáng đi thẳng, càng sát mép cong càng bị bẻ vào trong. */
function bendMap(w: number, h: number, radius: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  const r = Math.min(radius, w / 2, h / 2);
  const bezel = Math.min(BEZEL, h / 2);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const px = x + 0.5 - w / 2;
      const py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r);
      const qy = Math.abs(py) - (h / 2 - r);
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const deep = r - out - Math.min(Math.max(qx, qy), 0);
      const pull = deep < bezel ? (1 - Math.max(deep, 0) / bezel) ** 2 : 0;
      // Hướng ra mép gần nhất: ở góc là theo bán kính, ở cạnh là vuông góc với cạnh.
      const nx = out > 0 ? Math.max(qx, 0) / out : qx > qy ? 1 : 0;
      const ny = out > 0 ? Math.max(qy, 0) / out : qx > qy ? 0 : 1;
      img.data[i] = 128 - Math.sign(px) * nx * pull * 127;
      img.data[i + 1] = 128 - Math.sign(py) * ny * pull * 127;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

/**
 * Mặt kính có khúc xạ, đặt làm con đầu tiên của khung có class `lens`.
 * Khung lớn thì đặt bend={false}: khúc xạ tính lại mỗi khung hình theo diện tích, mảng lớn sẽ giật.
 * Chỉ Chromium hỗ trợ bộ lọc SVG trong backdrop-filter; trình duyệt khác và điện thoại dùng kính mờ trong globals.css.
 */
export default function Lens({ bend = true }: { bend?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = `lens${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [map, setMap] = useState<{ w: number; h: number; url: string } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!bend || !el || !/Chrome\//.test(navigator.userAgent) || !matchMedia("(pointer: fine)").matches) return;
    let timer: ReturnType<typeof setTimeout>;
    const draw = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const url = w && h ? bendMap(w, h, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) : null;
      setMap(url ? { w, h, url } : null);
    };
    const watch = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(draw, 80);
    });
    watch.observe(el);
    return () => {
      clearTimeout(timer);
      watch.disconnect();
    };
  }, [bend]);
  return (
    <div ref={ref} aria-hidden className="lens-face" style={map ? { backdropFilter: `blur(5px) url(#${id}) saturate(1.5)` } : undefined}>
      {map && (
        <svg width="0" height="0" className="absolute">
          <filter id={id} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={BEND} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
    </div>
  );
}
