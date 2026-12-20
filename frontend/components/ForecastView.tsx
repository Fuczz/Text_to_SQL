"use client";

import dynamic from "next/dynamic";
import { show } from "@/components/AnalysisView";
import ResultTable from "@/components/ResultTable";
import { Sql } from "@/components/Page";
import type { Forecast } from "@/lib/types";

const ForecastChart = dynamic(() => import("@/components/ForecastChart"), { ssr: false, loading: () => <div className="h-72" /> });

export default function ForecastView({ forecast, sql }: { forecast: Forecast; sql: string | null }) {
  const [head, ...rest] = forecast.conclusion;
  return (
    <div className="space-y-6">
      <section className="max-w-[68ch] space-y-3 leading-relaxed">
        <p className="text-lg font-semibold text-balance">{head}</p>
        <ul className="list-disc space-y-1.5 pl-5">
          {rest.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {forecast.notes.map((note) => (
          <p key={note} className="text-sm text-warn">
            {note}
          </p>
        ))}
      </section>
      <ForecastChart forecast={forecast} />
      <ResultTable
        columns={["Tháng", "Dự báo", "Thấp", "Cao"].map((name, i) => ({ name, type: i ? "numeric" : "text" }))}
        rows={forecast.points.map((p) => [
          `${Number(p.month.slice(5))}/${p.month.slice(0, 4)}`,
          ...[p.value, p.low, p.high].map((v) => show(Math.round(v), forecast.unit)),
        ])}
      />
      <div className="space-y-3 text-sm text-muted">
        <p className="max-w-[68ch]">
          Dự báo chỉ dựa trên số liệu cũ. Khuyến mãi lớn, thay đổi giá hay sự kiện sắp tới không nằm trong phép tính.
        </p>
        <details>
          <summary className="w-fit cursor-pointer font-medium transition-colors hover:text-ink">Xem cách tính</summary>
          <p className="mt-3">Sai số trung bình của từng cách đoán khi thử lùi {forecast.trials} lần, cách lệch ít nhất được chọn:</p>
          <ul className="mt-2 max-w-md space-y-1">
            {forecast.methods.map((m) => (
              <li key={m.name} className={`flex justify-between gap-4 ${m.name === forecast.method ? "font-semibold text-ink" : ""}`}>
                <span>{m.name}</span>
                <span className="tabular-nums">{show(m.error, "ty_le")}</span>
              </li>
            ))}
          </ul>
          {sql && <Sql>{sql}</Sql>}
        </details>
      </div>
    </div>
  );
}
