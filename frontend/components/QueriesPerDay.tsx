"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFullMotion } from "@/lib/motion";

const TICK = { fontSize: 12, fill: "var(--muted)" };

/** Số truy vấn theo ngày: một chuỗi số liệu, một màu, có tooltip khi trỏ vào cột. */
export default function QueriesPerDay({ data }: { data: { ngay: string; so_truy_van: number }[] }) {
  const full = useFullMotion();
  return (
    <div className="h-56" role="img" aria-label={`Số truy vấn theo ngày, ${data.length} ngày`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barCategoryGap={2}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="ngay" tick={TICK} stroke="var(--line)" tickLine={false} minTickGap={12} />
          <YAxis tick={TICK} stroke="var(--line)" allowDecimals={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: "rgb(255 255 255 / 0.06)" }}
            formatter={(v) => [v, "Số truy vấn"]}
            contentStyle={{ background: "var(--solid)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--ink)" }}
            itemStyle={{ color: "var(--ink)" }}
            labelStyle={{ color: "var(--muted)" }}
          />
          <Bar dataKey="so_truy_van" fill="var(--chart)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={full} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
