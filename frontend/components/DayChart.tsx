"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFullMotion } from "@/lib/motion";
import type { Analysis } from "@/lib/types";

const TICK = { fontSize: 12, fill: "var(--muted)" };
const SHORT = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 2 });
const FULL = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

/** Hai kỳ chồng lên nhau theo ngày thứ mấy trong kỳ. */
export default function DayChart({ analysis }: { analysis: Analysis }) {
  const full = useFullMotion();
  const count = Math.max(...analysis.days.map((d) => d.day));
  // Ngày không có đơn thì không có dòng trong kết quả: giá trị là 0, trừ phần nằm ngoài kỳ ngắn hơn.
  const value = (period: "now" | "then", day: number, length: number) =>
    analysis.days.find((d) => d.period === period && d.day === day)?.value ?? (day <= length ? 0 : null);
  const data = Array.from({ length: count }, (_, i) => ({
    day: i + 1,
    now: value("now", i + 1, analysis.current.days),
    then: value("then", i + 1, analysis.baseline.days),
  }));
  const line = { type: "monotone" as const, dot: false, isAnimationActive: full, animationDuration: 900 };
  return (
    <div className="mt-3 h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="day" tick={TICK} stroke="var(--line)" interval="preserveStartEnd" minTickGap={24} />
          <YAxis tick={TICK} stroke="var(--line)" tickFormatter={(v: number) => SHORT.format(v)} width={64} />
          <Tooltip
            contentStyle={{ background: "var(--solid)", border: "1px solid var(--line)", borderRadius: 14, color: "var(--ink)" }}
            itemStyle={{ color: "var(--ink)" }}
            cursor={{ stroke: "var(--line)" }}
            labelFormatter={(day) => `Ngày thứ ${day}`}
            formatter={(v: unknown) => (typeof v === "number" ? FULL.format(v) : String(v))}
          />
          <Legend formatter={(name) => <span className="text-sm text-ink">{name}</span>} />
          <Line {...line} dataKey="then" name={analysis.baseline.name} stroke="var(--warn)" strokeWidth={2} strokeDasharray="5 4" />
          <Line {...line} dataKey="now" name={analysis.current.name} stroke="var(--chart)" strokeWidth={2.5} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
