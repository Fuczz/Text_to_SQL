"use client";

import { useId } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFullMotion } from "@/lib/motion";
import type { ChartHint, Column } from "@/lib/types";

const TICK = { fontSize: 12, fill: "var(--muted)" };
const SHORT = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 2 });
const FULL = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 });
const TOOLTIP = {
  cursor: { fill: "var(--line)", stroke: "var(--line)" },
  contentStyle: { background: "var(--solid)", border: "1px solid var(--line)", borderRadius: 14, color: "var(--ink)" },
  formatter: (v: unknown) => (typeof v === "number" ? FULL.format(v) : String(v)),
  itemStyle: { color: "var(--ink)" },
};

interface Props {
  chart: ChartHint;
  columns: Column[];
  rows: unknown[][];
}

export default function ResultChart({ chart, columns, rows }: Props) {
  const full = useFullMotion();
  const fill = `fill-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const xi = columns.findIndex((c) => c.name === chart.x);
  const yi = columns.findIndex((c) => c.name === chart.y);
  if (xi < 0 || yi < 0) return null;

  const data = rows.map((r) => ({ [chart.x]: String(r[xi]), [chart.y]: Number(r[yi]) }));

  const isLine = chart.type === "line";
  const gradient = (
    <defs>
      <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor={isLine ? "var(--chart)" : "#9be6fa"} stopOpacity={isLine ? 0.45 : 1} />
        <stop offset="1" stopColor={isLine ? "var(--chart)" : "#2f93b1"} stopOpacity={isLine ? 0 : 1} />
      </linearGradient>
    </defs>
  );
  const animation = { isAnimationActive: full, animationDuration: 1000, animationEasing: "ease-out" as const };

  return (
    // Nhiều cột trên màn hình hẹp: cho cuộn ngang thay vì để nhãn đè lên nhau.
    <div className="overflow-x-auto">
      <div className="h-72" style={isLine ? undefined : { minWidth: data.length * 124 }}>
        <ResponsiveContainer width="100%" height="100%">
          {isLine ? (
            <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
              {gradient}
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey={chart.x} tick={TICK} stroke="var(--line)" />
              <YAxis tick={TICK} stroke="var(--line)" tickFormatter={(v: number) => SHORT.format(v)} width={72} />
              <Tooltip {...TOOLTIP} />
              <Area
                type="monotone"
                dataKey={chart.y}
                stroke="var(--chart)"
                strokeWidth={2.5}
                fill={`url(#${fill})`}
                activeDot={{ r: 6, stroke: "var(--ink)", strokeWidth: 2 }}
                {...animation}
              />
            </AreaChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
              {gradient}
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey={chart.x} tick={TICK} stroke="var(--line)" interval={0} />
              <YAxis tick={TICK} stroke="var(--line)" tickFormatter={(v: number) => SHORT.format(v)} width={72} />
              <Tooltip {...TOOLTIP} />
              <Bar
                dataKey={chart.y}
                fill={`url(#${fill})`}
                activeBar={{ fill: "#c9f3ff" }}
                radius={[10, 10, 0, 0]}
                maxBarSize={72}
                {...animation}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
