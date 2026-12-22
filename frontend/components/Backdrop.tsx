"use client";

import { useEffect } from "react";
import { isFullMotion } from "@/lib/motion";

type Point = [x: number, y: number];

/** Đường cong trơn đi qua các điểm (Catmull-Rom đổi sang Bézier). */
function curve(points: Point[]): string {
  let d = `M${points[0].map(Math.round).join(" ")}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${[...c1, ...c2, ...p2].map(Math.round).join(" ")}`;
  }
  return d;
}

/** Dải gồm `count` đường chuyển dần từ đường a sang đường b. */
function ribbon(a: Point[], b: Point[], count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return curve(a.map(([x, y], k): Point => [x + (b[k][0] - x) * t, y + (b[k][1] - y) * t]));
  });
}

const draw = (lines: string[]) => lines.map((d) => <path key={d} d={d} />);

const FAR = ribbon(
  [
    [-80, 180],
    [220, 120],
    [520, 260],
    [820, 130],
    [1100, 60],
    [1360, 150],
  ],
  [
    [-80, 420],
    [220, 300],
    [520, 290],
    [820, 330],
    [1100, 240],
    [1360, 60],
  ],
  16,
);
const MAIN = ribbon(
  [
    [-80, 690],
    [200, 560],
    [470, 640],
    [760, 420],
    [1040, 470],
    [1360, 210],
  ],
  [
    [-80, 560],
    [200, 720],
    [470, 700],
    [760, 640],
    [1040, 400],
    [1360, 520],
  ],
  26,
);
const NEAR = ribbon(
  [
    [-80, 830],
    [260, 760],
    [600, 800],
    [930, 640],
    [1360, 740],
  ],
  [
    [-80, 760],
    [260, 830],
    [600, 740],
    [930, 760],
    [1360, 620],
  ],
  7,
);

/** Tia sáng chạy dọc đường nét; `rush` là nhóm chỉ hiện khi đang chờ câu trả lời. */
const PULSES: { d: string; seconds: number; delay: number; rush?: boolean }[] = [
  { d: MAIN[3], seconds: 9, delay: -2 },
  { d: MAIN[12], seconds: 12, delay: -8 },
  { d: MAIN[21], seconds: 10, delay: -5 },
  { d: FAR[7], seconds: 15, delay: -11 },
  { d: MAIN[0], seconds: 2.6, delay: -0.4, rush: true },
  { d: MAIN[7], seconds: 2.1, delay: -1.5, rush: true },
  { d: MAIN[16], seconds: 2.4, delay: -0.9, rush: true },
  { d: MAIN[25], seconds: 2.9, delay: -2.2, rush: true },
];

const SVG = { viewBox: "0 0 1280 800", preserveAspectRatio: "xMidYMid slice", fill: "none" };

function Gradient({ id, stops }: { id: string; stops: [offset: number, color: string, opacity: number][] }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-40" y1="0" x2="1320" y2="0">
      {stops.map(([offset, color, opacity]) => (
        <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
      ))}
    </linearGradient>
  );
}

/**
 * Theo dõi chuột cho toàn trang, chỉ ghi biến CSS (không render lại React):
 * Khi tắt hiệu ứng: nền và khung đứng yên, chỉ còn nút phản hồi theo chuột.
 * --mx/--my (-1..1) trên <html>; --bx/--by/--gx/--gy trên nút .btn đang trỏ vào.
 */
function usePointerDepth() {
  useEffect(() => {
    const root = document.documentElement.style;
    const now = { x: 0, y: 0 };
    let goal = { x: 0, y: 0 };
    let frame = 0;
    let hot: HTMLElement | null = null;

    function tick() {
      now.x += (goal.x - now.x) * 0.09;
      now.y += (goal.y - now.y) * 0.09;
      const slide = isFullMotion() ? 1 : 0;
      root.setProperty("--mx", (now.x * slide).toFixed(4));
      root.setProperty("--my", (now.y * slide).toFixed(4));
      frame = Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.002 ? requestAnimationFrame(tick) : 0;
    }
    function run() {
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function release() {
      for (const name of ["--bx", "--by", "--gx", "--gy"]) hot?.style.removeProperty(name);
      hot = null;
    }
    function move(e: PointerEvent) {
      if (e.pointerType === "touch") return;
      goal = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 };
      run();

      const button = e.target instanceof Element ? e.target.closest<HTMLElement>(".btn:not(:disabled)") : null;
      if (button !== hot) release();
      if (!button) return;
      hot = button;
      const box = button.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width;
      const y = (e.clientY - box.top) / box.height;
      button.style.setProperty("--bx", (x * 2 - 1).toFixed(3));
      button.style.setProperty("--by", (y * 2 - 1).toFixed(3));
      button.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
      button.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
    }
    // Gợn sáng lan từ điểm bấm, vẽ trên ::after của nút.
    function press(e: PointerEvent) {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>(".btn:not(:disabled)") : null;
      if (!button || !isFullMotion()) return;
      const box = button.getBoundingClientRect();
      const at = `${e.clientX - box.left}px ${e.clientY - box.top}px`;
      button.animate(
        { clipPath: [`circle(0px at ${at})`, `circle(${box.width + box.height}px at ${at})`], opacity: [0.55, 0] },
        { duration: 650, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", pseudoElement: "::after" },
      );
    }
    function leave() {
      goal = { x: 0, y: 0 };
      release();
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

/** Nền chung: ba lớp đường nét xa gần, trượt theo chuột, có một vùng sáng cố định. */
export default function Backdrop() {
  usePointerDepth();

  return (
    <div className="backdrop" aria-hidden>
      <div className="lines lines-far">
        <svg {...SVG} stroke="url(#line-far)" strokeWidth="1">
          <defs>
            <Gradient
              id="line-far"
              stops={[
                [0, "#3d8ba3", 0],
                [0.35, "#3d8ba3", 0.34],
                [0.75, "#5aa9c2", 0.42],
                [1, "#3d8ba3", 0],
              ]}
            />
          </defs>
          {draw(FAR)}
        </svg>
      </div>
      <div className="lines lines-main">
        <svg {...SVG} stroke="url(#line-main)" strokeWidth="1.2">
          <defs>
            <Gradient
              id="line-main"
              stops={[
                [0, "#2b7d97", 0.1],
                [0.3, "#4fb4cf", 0.6],
                [0.62, "#8fe0f5", 0.8],
                [1, "#2b7d97", 0.15],
              ]}
            />
            <g id="main-lines">{draw(MAIN)}</g>
          </defs>
          <use href="#main-lines" />
        </svg>
        <div className="glow">
          <svg {...SVG} stroke="#d6f6ff" strokeWidth="1.6">
            <use href="#main-lines" />
          </svg>
        </div>
        {/* Phần tử nhỏ trượt theo offset-path: nhẹ hơn nhiều so với vẽ lại nét đứt trên cả đường cong. */}
        <div className="pulses">
          {PULSES.map(({ d, seconds, delay, rush }) => (
            <i
              key={d}
              className={rush ? "pulse rush" : "pulse"}
              style={{ offsetPath: `path("${d}")`, animationDuration: `${seconds}s`, animationDelay: `${delay}s` }}
            />
          ))}
        </div>
      </div>
      <div className="lines lines-near">
        <svg {...SVG} stroke="url(#line-near)" strokeWidth="1.6">
          <defs>
            <Gradient
              id="line-near"
              stops={[
                [0, "#e08a5a", 0],
                [0.3, "#e08a5a", 0.65],
                [0.6, "#f2b08a", 0.85],
                [1, "#e08a5a", 0.05],
              ]}
            />
          </defs>
          {draw(NEAR)}
        </svg>
      </div>
    </div>
  );
}
