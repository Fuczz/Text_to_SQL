"use client";

import { useEffect } from "react";
import { initMotion, isFullMotion } from "@/lib/motion";

/**
 * Ba dải sáng cong xếp lớp: mép trên sắc nét, tan dần xuống dưới. Mép sắc là chỗ để mặt kính bẻ cong.
 * `from`/`to`: hướng tan của ánh sáng (vuông góc với mép); `slide`: quãng trượt theo chuột (px).
 */
const SHEETS = [
  { d: "M-200 520C260 500 640 90 1800 -60V1100H-200Z", from: [640, 235], to: [800, 640], light: 0.2, slide: 6, seconds: 46 },
  { d: "M-200 790C380 780 760 380 1800 190V1100H-200Z", from: [740, 500], to: [880, 860], light: 0.26, slide: 14, seconds: 38 },
  { d: "M-200 1010C460 1000 940 690 1800 520V1100H-200Z", from: [880, 745], to: [980, 1010], light: 0.16, slide: 24, seconds: 54 },
];

/**
 * Theo dõi chuột cho toàn trang, chỉ ghi biến CSS nên React không render lại:
 * --mx/--my (-1..1) trên <html> cho nền; --sx/--sy (px) trên khung kính; --bx/--by/--gx/--gy trên nút; --tx/--ty trên ô nghiêng.
 */
function usePointerLight() {
  useEffect(() => {
    initMotion();
    const root = document.documentElement.style;
    const now = { x: 0, y: 0 };
    let goal = { x: 0, y: 0 };
    let frame = 0;
    const hot: Record<string, HTMLElement | null> = {};

    function tick() {
      now.x += (goal.x - now.x) * 0.08;
      now.y += (goal.y - now.y) * 0.08;
      root.setProperty("--mx", now.x.toFixed(4));
      root.setProperty("--my", now.y.toFixed(4));
      frame = Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.002 ? requestAnimationFrame(tick) : 0;
    }
    const run = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    /** Ghi biến lên phần tử đang trỏ vào, xóa khỏi phần tử vừa rời. */
    function light(e: PointerEvent, pick: string, write: (el: HTMLElement, box: DOMRect) => Record<string, string>, clear: string[]) {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>(pick) : null;
      const old = hot[pick];
      if (old && old !== el) clear.forEach((n) => old.style.removeProperty(n));
      hot[pick] = el;
      if (el) for (const [k, v] of Object.entries(write(el, el.getBoundingClientRect()))) el.style.setProperty(k, v);
    }
    const share = (e: PointerEvent, b: DOMRect) => ({ x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height });

    function move(e: PointerEvent) {
      if (e.pointerType === "touch") return;
      light(e, ".card, .pane", (_, b) => ({ "--sx": `${e.clientX - b.left}px`, "--sy": `${e.clientY - b.top}px` }), []);
      if (!isFullMotion()) return;
      goal = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 };
      run();
      light(e, ".btn:not(:disabled)", (_, b) => {
        const { x, y } = share(e, b);
        return { "--bx": (x * 2 - 1).toFixed(3), "--by": (y * 2 - 1).toFixed(3), "--gx": `${(x * 100).toFixed(1)}%`, "--gy": `${(y * 100).toFixed(1)}%` };
      }, ["--bx", "--by", "--gx", "--gy"]);
      light(e, ".tilt", (_, b) => {
        const { x, y } = share(e, b);
        return { "--tx": (x * 2 - 1).toFixed(3), "--ty": (y * 2 - 1).toFixed(3) };
      }, ["--tx", "--ty"]);
    }
    // Gợn nước lan từ điểm bấm, vẽ trên ::after của nút.
    function press(e: PointerEvent) {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>(".btn:not(:disabled)") : null;
      if (!el || !isFullMotion()) return;
      const b = el.getBoundingClientRect();
      const at = `${e.clientX - b.left}px ${e.clientY - b.top}px`;
      el.animate(
        { clipPath: [`circle(0px at ${at})`, `circle(${b.width + b.height}px at ${at})`], opacity: [0.5, 0] },
        { duration: 600, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", pseudoElement: "::after" },
      );
    }
    function leave() {
      goal = { x: 0, y: 0 };
      run();
    }
    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", press, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerdown", press);
      document.documentElement.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
    };
  }, []);
}

/** Nền chung: than chì, vài dải sáng mềm trôi rất chậm. Cố ý ít chi tiết để không tranh với số liệu. */
export default function Backdrop() {
  usePointerLight();
  return (
    <div className="backdrop no-print" aria-hidden>
      {SHEETS.map(({ d, from, to, light, slide, seconds }) => (
        <div key={slide} className="layer" style={{ "--slide": `${slide}px` } as React.CSSProperties}>
          <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="sheet-light" style={{ animationDuration: `${seconds}s` }}>
            <linearGradient id={`light-${slide}`} gradientUnits="userSpaceOnUse" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}>
              <stop offset="0" stopColor="#a9b8d6" stopOpacity={light} />
              <stop offset="0.35" stopColor="#7f90b4" stopOpacity={light * 0.45} />
              <stop offset="1" stopColor="#5d6c8e" stopOpacity="0" />
            </linearGradient>
            <path d={d} fill={`url(#light-${slide})`} />
          </svg>
        </div>
      ))}
      <div className="grain" />
    </div>
  );
}
