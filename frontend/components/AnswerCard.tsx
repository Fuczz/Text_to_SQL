"use client";

import { useState, type CSSProperties } from "react";
import ResultChart from "@/components/ResultChart";
import ResultTable from "@/components/ResultTable";
import { sendFeedback } from "@/lib/api";
import type { AskResponse } from "@/lib/types";

const STATUS_STYLE: Record<AskResponse["status"], string> = {
  ok: "",
  needs_clarification: "text-warn",
  blocked: "text-danger",
  error: "",
};

const rateStyle = (active: boolean) =>
  `btn grid size-11 place-items-center rounded-full text-base ${active ? "pop outline-2 outline-accent" : "disabled:opacity-40"}`;

/** Lời giải thích hiện dần từng chữ. */
function Reveal({ text }: { text: string }) {
  return text.split(/(\s+)/).map((part, i) =>
    part.trim() ? (
      <span key={i} className="word" style={{ "--i": Math.min(i / 2, 45) } as CSSProperties}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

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
    <div className={`frost rise tilt space-y-4 rounded-[1.75rem] p-5 sm:p-6 ${STATUS_STYLE[response.status]}`}>
      {response.status === "needs_clarification" && (
        <p>
          <span className="font-medium">Mình cần hỏi lại: </span>
          {response.clarification}
        </p>
      )}

      {response.status === "blocked" && (
        <p>
          <span className="font-medium">Đã chặn: </span>
          {response.explanation}
        </p>
      )}

      {response.status === "error" && <p>{response.explanation}</p>}

      {response.status === "ok" && (
        <>
          {response.explanation && (
            <p className="max-w-[68ch] leading-relaxed">
              <Reveal text={response.explanation} />
            </p>
          )}
          {response.warnings.map((w) => (
            <p key={w} className="text-sm font-medium text-warn">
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
          <summary className="w-fit cursor-pointer font-medium text-muted transition-colors hover:text-ink">
            Xem câu SQL
          </summary>
          <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#071c25] p-4 leading-relaxed text-[#d9eef5]">
            {response.sql}
          </pre>
        </details>
      )}

      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span>
          {typeof response.meta.latency_ms === "number" && `${response.meta.latency_ms} ms`}
          {typeof response.meta.model === "string" && ` · ${response.meta.model}`}
        </span>
        {response.query_id && (
          <span className="flex gap-3 pb-1">
            <span className="relative">
              <button
                onClick={() => rate(1)}
                disabled={rated !== null}
                aria-label="Câu trả lời tốt"
                aria-pressed={rated === 1}
                className={rateStyle(rated === 1)}
              >
                👍
              </button>
              {rated === 1 && (
                <span className="burst" aria-hidden>
                  {Array.from({ length: 12 }, (_, i) => (
                    <i key={i} style={{ "--a": `${i * 30}deg` } as CSSProperties} />
                  ))}
                </span>
              )}
            </span>
            <button
              onClick={() => rate(-1)}
              disabled={rated !== null}
              aria-label="Câu trả lời chưa tốt"
              aria-pressed={rated === -1}
              className={rateStyle(rated === -1)}
            >
              👎
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
