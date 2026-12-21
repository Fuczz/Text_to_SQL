"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import StatusBadge, { STATUS_LABEL } from "@/components/StatusBadge";
import { CHAT_PREFILL_KEY, deleteHistory, deleteQuestion, getHistory } from "@/lib/api";
import { useSession } from "@/lib/session";
import { timeText } from "@/lib/time";
import type { AskStatus, HistoryItem } from "@/lib/types";
import { useAction } from "@/lib/use-load";

/** Bỏ dấu để tìm "giai tich" vẫn ra "Giải tích". */
const plain = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export default function HistoryPage() {
  const router = useRouter();
  const { errorText } = useSession();
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<AskStatus | "all">("all");
  const [attempt, setAttempt] = useState(0);
  const { busy, error: failed, run } = useAction();

  useEffect(() => {
    let cancelled = false;
    setError(null);
    getHistory()
      .then((data) => !cancelled && setItems(data))
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [errorText, attempt]);

  const counts = useMemo(() => {
    const c: Partial<Record<AskStatus, number>> = {};
    for (const it of items ?? []) c[it.status] = (c[it.status] ?? 0) + 1;
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const q = plain(query.trim());
    return (items ?? []).filter((it) => (status === "all" || it.status === status) && (!q || plain(it.question).includes(q)));
  }, [items, query, status]);

  function askAgain(question: string) {
    sessionStorage.setItem(CHAT_PREFILL_KEY, question);
    router.push("/chat");
  }

  const filters: (AskStatus | "all")[] = ["all", "ok", "needs_clarification", "blocked", "error"];

  return (
    <main className="mx-auto max-w-4xl px-3 pb-16 pt-8 sm:px-4">
      <h1 className="step text-3xl font-semibold tracking-tight">Lịch sử câu hỏi</h1>
      <p className="step mt-1 text-muted" style={{ "--i": 2 } as CSSProperties}>
        50 câu hỏi gần nhất của bạn. Bấm &ldquo;Hỏi lại&rdquo; để đưa câu hỏi vào ô hỏi đáp.
      </p>
      {!!items?.length && (
        <div className="step mt-4 flex flex-wrap items-center gap-3 text-sm" style={{ "--i": 3 } as CSSProperties}>
          <ConfirmButton
            label="Xóa toàn bộ lịch sử"
            name="Xóa toàn bộ lịch sử và mọi cuộc trò chuyện"
            disabled={busy}
            onConfirm={() => void run(deleteHistory).then((ok) => ok && setItems([]))}
          />
          <p className="text-muted">
            Xóa cả các cuộc trò chuyện đã lưu, không lấy lại được. Admin vẫn thấy câu hỏi trong nhật ký kiểm tra.
          </p>
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-3 text-danger">
          {failed}
        </p>
      )}

      <div className="step mt-6 flex flex-col gap-3 sm:flex-row sm:items-center" style={{ "--i": 3 } as CSSProperties}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm câu hỏi"
          placeholder="Tìm câu hỏi, gõ có dấu hoặc không dấu"
          className="well w-full rounded-full px-5 py-2.5 sm:max-w-xs"
        />
        <div role="group" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f}
              onClick={() => setStatus(f)}
              aria-pressed={status === f}
              className="chip rounded-full px-3.5 py-1.5 text-sm font-semibold"
            >
              {f === "all" ? "Tất cả" : STATUS_LABEL[f]}
              {items && <span className="ml-1.5 text-muted tabular-nums">{f === "all" ? items.length : (counts[f] ?? 0)}</span>}
            </button>
          ))}
        </div>
      </div>

      <section className="mt-6 space-y-3" aria-live="polite">
        {error && (
          <div className="frost rise flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-4">
            <p role="alert" className="text-danger">
              Không tải được lịch sử: {error}
            </p>
            <button onClick={() => setAttempt((n) => n + 1)} className="btn rounded-full px-4 py-2 text-sm font-semibold">
              Thử lại
            </button>
          </div>
        )}

        {!items && !error && (
          <div className="space-y-3" aria-label="Đang tải">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="frost space-y-3 rounded-3xl px-5 py-4">
                <div className="skeleton w-3/5" />
                <div className="skeleton w-1/4" />
              </div>
            ))}
          </div>
        )}

        {items && items.length === 0 && (
          <div className="frost rise rounded-3xl px-5 py-8 text-center">
            <p className="text-lg font-semibold">Bạn chưa hỏi câu nào</p>
            <Link href="/chat" className="btn btn-primary mt-4 inline-block rounded-full px-5 py-2.5 font-semibold">
              Đặt câu hỏi đầu tiên
            </Link>
          </div>
        )}

        {items && items.length > 0 && shown.length === 0 && (
          <p className="frost rise rounded-3xl px-5 py-6 text-center text-muted">Không có câu hỏi nào khớp bộ lọc.</p>
        )}

        {shown.map((it, i) => (
          <article
            key={it.id}
            className="frost row space-y-2 rounded-3xl px-5 py-4"
            style={{ "--i": Math.min(i, 12) } as CSSProperties}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <StatusBadge status={it.status} />
              <time dateTime={it.created_at}>{timeText(it.created_at)}</time>
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="min-w-0 flex-1 basis-60 font-medium">{it.question}</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => askAgain(it.question)} className="btn rounded-full px-4 py-2 text-sm font-semibold">
                  Hỏi lại
                </button>
                <ConfirmButton
                  label="Xóa"
                  name={`Xóa câu: ${it.question}`}
                  disabled={busy}
                  onConfirm={() => void run(() => deleteQuestion(it.id)).then((ok) => ok && setItems((prev) => prev?.filter((x) => x.id !== it.id) ?? null))}
                />
              </div>
            </div>
            {it.sql && (
              <details className="text-sm">
                <summary className="w-fit cursor-pointer font-medium text-muted transition-colors hover:text-ink">Xem câu SQL</summary>
                <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#071c25] p-4 leading-relaxed text-[#d9eef5]">{it.sql}</pre>
              </details>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}
