"use client";

import { useId, useState, type CSSProperties, type FormEvent } from "react";
import { ApprovalForm, ResultActions, SqlPanel } from "@/components/AnswerActions";
import AnalysisView from "@/components/AnalysisView";
import BasisNote from "@/components/BasisNote";
import ComparisonNote from "@/components/ComparisonNote";
import CrossCheck from "@/components/CrossCheck";
import ForecastView from "@/components/ForecastView";
import ResultView from "@/components/ResultView";
import { SMALL_BUTTON } from "@/components/Page";
import { refreshAnswer, sendFeedback } from "@/lib/api";
import { useSession } from "@/lib/session";
import { timeText } from "@/lib/time";
import { useAction } from "@/lib/use-load";
import { forSpeech, useSpeaker } from "@/lib/voice";
import type { AskResponse } from "@/lib/types";

const STATUS_STYLE: Record<AskResponse["status"], string> = {
  ok: "",
  needs_clarification: "text-warn",
  needs_approval: "",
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

interface Props {
  question: string;
  response: AskResponse;
  onAsk?: (question: string) => void;
  /** Nhận kết quả của câu SQL đã sửa tay. */
  onResult?: (response: AskResponse) => void;
  /** Có khi đây là câu trả lời cũ mở lại từ cuộc trò chuyện đã lưu. */
  savedAt?: string;
  /** Nhận kết quả mới nhất của câu trả lời cũ. */
  onRefreshed?: (response: AskResponse) => void;
}

/** Nhắc rằng đang xem số cũ, kèm nút lấy số mới nhất. */
function SavedNote({ response, savedAt, onRefreshed, onAskAgain }: { response: AskResponse; savedAt: string; onRefreshed?: Props["onRefreshed"]; onAskAgain?: () => void }) {
  const { busy, error, run } = useAction();
  const computed = Boolean(response.analysis ?? response.forecast);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">
          Câu trả lời lúc {timeText(savedAt)}
          {!computed && !response.columns.length && ". Bảng kết quả không được lưu vì có thông tin nhạy cảm hoặc quá lớn"}
        </p>
        <button
          disabled={busy}
          onClick={() => (computed ? onAskAgain?.() : void run(async () => onRefreshed?.(await refreshAnswer(response.query_id!))))}
          className={SMALL_BUTTON}
        >
          {computed ? "Hỏi lại với số mới" : busy ? "Đang lấy số mới..." : "Xem số mới nhất"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Câu đáng đọc thành tiếng: kết luận, không phải cả bảng số. */
function spoken(r: AskResponse): string | null {
  const computed = r.analysis ?? r.forecast;
  if (computed) return computed.conclusion.slice(0, 3).join(" ");
  if (r.status === "needs_clarification") return r.clarification;
  return r.status === "ok" ? [r.explanation, r.insight].filter(Boolean).join(" ") : r.explanation;
}

export default function AnswerCard({ question, response, onAsk, onResult, savedAt, onRefreshed }: Props) {
  const speaker = useSpeaker();
  const text = spoken(response);
  const computed = response.analysis ?? response.forecast;
  // Câu SQL sửa tay không có câu hỏi gốc tương ứng để AI viết lại.
  const checkable = response.status === "ok" && !computed && response.query_id && response.meta.edited !== true;
  return (
    <div className={`frost rise tilt space-y-4 rounded-[1.75rem] p-5 sm:p-6 ${STATUS_STYLE[response.status]}`}>
      {savedAt && response.status === "ok" && response.query_id && (
        <SavedNote response={response} savedAt={savedAt} onRefreshed={onRefreshed} onAskAgain={() => onAsk?.(question)} />
      )}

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

      {response.status === "needs_approval" && (
        <>
          <p>
            <span className="font-medium text-warn">Cần admin duyệt: </span>
            câu này dùng dữ liệu nhạy cảm ({response.approval_tables?.join(", ")}) nên chưa được chạy.
          </p>
          {response.query_id && <ApprovalForm queryId={response.query_id} />}
        </>
      )}

      {response.status === "error" && <p>{response.explanation}</p>}

      {response.analysis && <AnalysisView analysis={response.analysis} onResult={onResult} />}

      {response.forecast && <ForecastView forecast={response.forecast} sql={response.sql} />}

      {response.status === "ok" && !computed && (
        <>
          {response.explanation && (
            <p className="max-w-[68ch] leading-relaxed">
              <Reveal text={response.explanation} />
            </p>
          )}
          {response.basis && <BasisNote basis={response.basis} onAsk={onAsk} />}
          {response.comparison && <ComparisonNote comparison={response.comparison} />}
          {(!savedAt || response.columns.length > 0) && <ResultView data={response} />}
          {response.query_id && <ResultActions queryId={response.query_id} question={question} response={response} />}
        </>
      )}

      {checkable && <CrossCheck queryId={response.query_id!} />}

      {response.sql && !computed && <SqlPanel sql={response.sql} question={question} onResult={onResult} />}

      {onAsk && !!response.suggestions?.length && (
        <div className="text-sm">
          <p className="text-muted">Hỏi tiếp</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {response.suggestions.map((q) => (
              <button key={q} onClick={() => onAsk(q)} className="chip rounded-full px-3.5 py-1.5 text-left font-semibold">
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3 text-xs text-muted">
        <span className="pt-3">
          {typeof response.meta.latency_ms === "number" && `${response.meta.latency_ms} ms`}
          {typeof response.meta.model === "string" && ` · ${response.meta.model}`}
          {response.analysis && ` · ${response.analysis.queries.length} truy vấn`}
          {response.meta.answer_from_cache === true && " · dùng lại câu SQL đã có"}
        </span>
        {speaker.supported && text && (
          <button onClick={() => (speaker.speaking ? speaker.stop() : speaker.speak(forSpeech(text)))} className="btn rounded-full px-4 py-2 font-semibold">
            {speaker.speaking ? "Dừng đọc" : "Nghe đọc"}
          </button>
        )}
        {response.query_id && response.status !== "needs_approval" && (
          <div className="min-w-0 flex-1 basis-64">
            <Feedback queryId={response.query_id} />
          </div>
        )}
      </div>
    </div>
  );
}
