"use client";

import dynamic from "next/dynamic";
import ResultTable from "@/components/ResultTable";
import type { ResultData } from "@/lib/types";

// Thư viện biểu đồ nặng (khoảng 140 KB nén): chỉ tải khi cần vẽ.
const ResultChart = dynamic(() => import("@/components/ResultChart"), { ssr: false, loading: () => <div className="h-72" /> });

/** Kết quả một câu truy vấn: nhận xét, điểm bất thường, cảnh báo, biểu đồ rồi đến bảng. */
export default function ResultView({ data }: { data: ResultData }) {
  return (
    <>
      {data.insight && <p className="max-w-[68ch] leading-relaxed font-medium">{data.insight}</p>}
      {!!data.anomalies?.length && (
        <div className="rounded-2xl border border-warn/40 px-4 py-3 text-sm">
          <p className="font-semibold text-warn">Điểm bất thường</p>
          <ul className="mt-1 space-y-1">
            {data.anomalies.map((a) => (
              <li key={a.text}>{a.text}</li>
            ))}
          </ul>
        </div>
      )}
      {data.warnings.map((w) => (
        <p key={w} className="text-sm font-medium text-warn">
          ⚠ {w}
        </p>
      ))}
      {data.chart && data.rows.length > 1 && <ResultChart chart={data.chart} columns={data.columns} rows={data.rows} />}
      <ResultTable columns={data.columns} rows={data.rows} />
    </>
  );
}
