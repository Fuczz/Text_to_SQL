"use client";

import { useState } from "react";
import ResultChart from "@/components/ResultChart";
import ResultTable from "@/components/ResultTable";
import { sendFeedback } from "@/lib/api";
import type { AskResponse } from "@/lib/types";

const STATUS_STYLE: Record<AskResponse["status"], string> = {
  ok: "border-slate-200 bg-white",
  needs_clarification: "border-amber-200 bg-amber-50",
  blocked: "border-red-200 bg-red-50",
  error: "border-slate-300 bg-slate-100",
};

export default function AnswerCard({ response }: { response: AskResponse }) {
  const [rated, setRated] = useState<1 | -1 | null>(null);

  async function rate(value: 1 | -1) {
    if (!response.query_id || rated) return;
    setRated(value);
    try {
      await sendFeedback(response.query_id, value);
    } catch {
      setRated(null);
    }
  }

  return (
    <div className={`space-y-3 rounded-xl border p-4 ${STATUS_STYLE[response.status]}`}>
      {response.status === "needs_clarification" && (
        <p className="text-amber-900">
          <span className="font-medium">Mình cần hỏi lại: </span>
          {response.clarification}
        </p>
      )}

      {response.status === "blocked" && (
        <p className="text-red-800">
          <span className="font-medium">Đã chặn: </span>
          {response.explanation}
        </p>
      )}

      {response.status === "error" && <p className="text-slate-700">{response.explanation}</p>}

      {response.status === "ok" && (
        <>
          {response.explanation && <p className="text-slate-700">{response.explanation}</p>}
          {response.warnings.map((w) => (
            <p key={w} className="text-sm text-amber-700">
              ⚠ {w}
            </p>
          ))}
          {response.chart && response.rows.length > 1 && (
            <ResultChart chart={response.chart} columns={response.columns} rows={response.rows} />
          )}
          <ResultTable columns={response.columns} rows={response.rows} />
        </>
      )}

      {response.sql && (
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-500">Xem câu SQL</summary>
          <pre className="mt-2 overflow-x-auto rounded-md bg-slate-900 p-3 text-slate-100">{response.sql}</pre>
        </details>
      )}

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          {typeof response.meta.latency_ms === "number" && `${response.meta.latency_ms} ms`}
          {typeof response.meta.model === "string" && ` · ${response.meta.model}`}
        </span>
        {response.query_id && (
          <span className="flex gap-2">
            <button onClick={() => rate(1)} disabled={rated !== null} className={rated === 1 ? "opacity-100" : "opacity-60"}>
              👍
            </button>
            <button onClick={() => rate(-1)} disabled={rated !== null} className={rated === -1 ? "opacity-100" : "opacity-60"}>
              👎
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
