"use client";

import dynamic from "next/dynamic";
import { useId, useState, type CSSProperties, type FormEvent } from "react";
import ResultTable from "@/components/ResultTable";
import { sendFeedback } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { AskResponse } from "@/lib/types";

// Thư viện biểu đồ nặng (khoảng 140 KB nén): chỉ tải khi cần vẽ.
const ResultChart = dynamic(() => import("@/components/ResultChart"), { ssr: false, loading: () => <div className="h-72" /> });

const STATUS_STYLE: Record<AskResponse["status"], string> = {
  ok: "",
  needs_clarification: "text-warn",
  blocked: "text-danger",
  error: "",
};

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

const rateStyle = (active: boolean) =>
  `btn grid size-11 place-items-center rounded-full text-base ${active ? "pop outline-2 outline-accent" : "disabled:opacity-40"}`;

/**
 * Đánh giá Đúng/Sai kèm lý do (không bắt buộc). Bấm 👍/👎 để chọn, ghi lý do rồi gửi;
 * gửi xong thì khóa lại. Chống gửi lặp thật sự do backend đảm nhận.
 */
function Feedback({ queryId }: { queryId: string }) {
  const { errorText } = useSession();
  const [choice, setChoice] = useState<1 | -1 | null>(null);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const formId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!choice || state !== "idle") return;
    setState("sending");
    setError(null);
    try {
      await sendFeedback(queryId, choice, comment);
      setState("sent");
    } catch (err) {
      setError(errorText(err));
      setState("idle");
    }
  }

  const locked = state !== "idle";
  const button = (value: 1 | -1, label: string, emoji: string) => (
    <button
      type="button"
      onClick={() => setChoice(choice === value ? null : value)}
      disabled={locked}
      aria-label={label}
      aria-pressed={choice === value}
      aria-controls={formId}
      className={rateStyle(choice === value)}
    >
      {emoji}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-3 pb-1">
        {state === "sent" && <span role="status">Đã gửi đánh giá, cảm ơn bạn!</span>}
        <span className="relative">
          {button(1, "Câu trả lời đúng", "👍")}
          {state === "sent" && choice === 1 && (
            <span className="burst" aria-hidden>
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} style={{ "--a": `${i * 30}deg` } as CSSProperties} />
              ))}
            </span>
          )}
        </span>
        {button(-1, "Câu trả lời sai", "👎")}
      </div>
      {choice && state !== "sent" && (
        <form id={formId} onSubmit={submit} className="rise space-y-2.5">
          <label className="block text-sm text-ink">
            {choice === 1 ? "Điều gì tốt? (không bắt buộc)" : "Sai ở đâu? (không bắt buộc)"}
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={2000}
              rows={2}
              placeholder={choice === 1 ? "Ví dụ: đúng số liệu, biểu đồ dễ hiểu" : "Ví dụ: thiếu đơn đã hủy, sai tháng"}
              className="well mt-1.5 block w-full resize-y rounded-2xl px-4 py-2.5 text-sm"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setChoice(null)} disabled={locked} className="btn rounded-full px-4 py-2 text-sm font-semibold">
              Hủy
            </button>
            <button type="submit" disabled={locked} className="btn btn-primary flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-70">
              {state === "sending" && <span className="spinner size-4!" aria-hidden />}
              Gửi đánh giá
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function AnswerCard({ response }: { response: AskResponse }) {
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

      <div className="flex flex-wrap items-start justify-between gap-3 text-xs text-muted">
        <span className="pt-3">
          {typeof response.meta.latency_ms === "number" && `${response.meta.latency_ms} ms`}
          {typeof response.meta.model === "string" && ` · ${response.meta.model}`}
        </span>
        {response.query_id && (
          <div className="min-w-0 flex-1 basis-64">
            <Feedback queryId={response.query_id} />
          </div>
        )}
      </div>
    </div>
  );
}
