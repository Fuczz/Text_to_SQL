"use client";

import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { show } from "@/components/AnalysisView";
import { useFullMotion } from "@/lib/motion";
import type { Forecast } from "@/lib/types";

const TICK = { fontSize: 12, fill: "var(--muted)" };
const SHORT = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 2 });
const monthName = (m: string) => `${Number(m.slice(5))}/${m.slice(0, 4)}`;

/** Số thật nối sang đường dự báo, kèm dải dao động. */
export default function ForecastChart({ forecast }: { forecast: Forecast }) {
  const full = useFullMotion();
  const last = forecast.history.at(-1)!;
  const data: { month: string; real?: number; guess?: number; range?: [number, number] }[] = [
    ...forecast.history.map((h) => ({ month: h.month, real: h.value })),
    ...forecast.points.map((p) => ({ month: p.month, guess: p.value, range: [p.low, p.high] as [number, number] })),
  ];
  // Đường dự báo bắt đầu từ tháng thật cuối cùng để hai đoạn liền nhau.
  Object.assign(data[forecast.history.length - 1], { guess: last.value, range: [last.value, last.value] });
  const common = { type: "linear" as const, isAnimationActive: full, animationDuration: 900 };

  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="month" tick={TICK} stroke="var(--line)" tickFormatter={monthName} minTickGap={24} />
          <YAxis tick={TICK} stroke="var(--line)" tickFormatter={(v: number) => SHORT.format(v)} width={64} />
          <Tooltip
            contentStyle={{ background: "var(--solid)", border: "1px solid var(--line)", borderRadius: 14, color: "var(--ink)" }}
            itemStyle={{ color: "var(--ink)" }}
            cursor={{ stroke: "var(--line)" }}
            labelFormatter={(m) => `Tháng ${monthName(String(m))}`}
            formatter={(v: unknown) =>
              Array.isArray(v) ? v.map((x) => show(Number(x), forecast.unit)).join(" đến ") : show(Number(v), forecast.unit)
            }
          />
          <Legend formatter={(name) => <span className="text-sm text-ink">{name}</span>} />
          <Area {...common} dataKey="range" name="Khoảng dao động" legendType="rect" stroke="none" fill="var(--warn)" fillOpacity={0.2} activeDot={false} />
          <Line {...common} dataKey="real" name="Số thật" stroke="var(--chart)" strokeWidth={2.5} dot={false} />
          <Line {...common} dataKey="guess" name="Dự báo" stroke="var(--warn)" strokeWidth={2.5} strokeDasharray="5 4" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
