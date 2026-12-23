"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import AnswerCard from "@/components/AnswerCard";
import Conversations from "@/components/Conversations";
import Glass from "@/components/Glass";
import { SMALL_BUTTON } from "@/components/Page";
import { SuggestList, useQuestionSuggest } from "@/components/QuestionSuggest";
import Thinking from "@/components/Thinking";
import { ask, CHAT_PREFILL_KEY, dismissFrequent, getFavorites, openConversation, removeFavorite, type AskStep } from "@/lib/api";
import { isFullMotion, useBusyBackdrop } from "@/lib/motion";
import { useSession } from "@/lib/session";
import { timeText } from "@/lib/time";
import type { AskResponse, Favorites, Role } from "@/lib/types";
import { useDictation } from "@/lib/voice";

interface Message {
  id: number;
  question: string;
  step?: AskStep;
  response?: AskResponse;
  error?: string;
  /** Có khi lượt này được mở lại từ cuộc trò chuyện đã lưu. */
  savedAt?: string;
}

/** Cuộc đang mở nằm trên địa chỉ trang, để tải lại trang không mất. Máy chủ chỉ cho chủ của cuộc đó xem. */
const inAddress = () => new URLSearchParams(location.search).get("c") ?? undefined;
const setAddress = (id?: string) => history.replaceState(null, "", id ? `?c=${id}` : location.pathname);

/** Câu gợi ý theo vai trò: chỉ gợi ý những gì vai trò đó được phép hỏi. */
const SUGGESTIONS: Record<Role, string[]> = {
  admin: [
    "Doanh thu từng tháng năm 2026",
    "Top 5 cửa hàng có doanh thu cao nhất năm 2026",
    "Vì sao tỷ lệ giao trễ tháng 3/2026 giảm?",
    "Dự báo doanh thu 3 tháng tới",
  ],
  quan_ly: [
    "Doanh thu theo danh mục cấp 1 trong năm 2026",
    "Tỷ lệ hủy đơn từng tháng của năm 2026",
    "Vì sao doanh thu tháng 2/2026 giảm?",
    "Dự báo số đơn 3 tháng tới",
  ],
  nguoi_ban: [
    "Doanh thu cửa hàng tôi theo từng tháng năm 2026",
    "10 sản phẩm bán chạy nhất của cửa hàng tôi",
    "Vì sao doanh thu tháng 11/2026 tăng so với cùng kỳ năm ngoái?",
    "Dự báo doanh thu 3 tháng tới",
  ],
  khach_hang: [
    "Tôi đã đặt bao nhiêu đơn hàng?",
    "Tổng số tiền tôi đã chi theo từng năm",
    "Đơn hàng nào của tôi đang được giao?",
  ],
};

export default function ChatPage() {
  const { me, errorText } = useSession();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [favorites, setFavorites] = useState<Favorites | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const conversation = useRef<string | undefined>(undefined);
  const empty = messages.length === 0 && !opening;
  useBusyBackdrop(loading);
  const nextId = useRef(1);
  const latestRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mic = useDictation(setInput);
  const suggest = useQuestionSuggest(input, setInput, !loading && !opening && !mic.listening);

  const startNew = useCallback(() => {
    conversation.current = undefined;
    setAddress();
    setMessages([]);
    setOpenError(null);
    inputRef.current?.focus();
  }, []);

  const open = useCallback(
    async (id: string) => {
      setOpening(true);
      setOpenError(null);
      setMessages([]);
      try {
        const turns = await openConversation(id);
        conversation.current = id;
        setAddress(id);
        setMessages(
          turns.map((t) => ({ id: nextId.current++, question: t.question, response: t.response ?? undefined, savedAt: t.created_at })),
        );
      } catch (err) {
        conversation.current = undefined;
        setAddress();
        setOpenError(errorText(err));
      } finally {
        setOpening(false);
      }
    },
    [errorText],
  );

  useEffect(() => {
    const prefill = sessionStorage.getItem(CHAT_PREFILL_KEY);
    if (!prefill) {
      const id = inAddress();
      if (id) void open(id);
      return;
    }
    sessionStorage.removeItem(CHAT_PREFILL_KEY);
    setInput(prefill);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!empty) return;
    getFavorites()
      .then(setFavorites)
      .catch(() => undefined); // chỉ là lối tắt: không tải được thì vẫn còn câu gợi ý
  }, [empty]);

  const latest = messages.at(-1);
  const settled = Boolean(latest?.response ?? latest?.error ?? latest?.savedAt);
  useEffect(() => {
    latestRef.current?.scrollIntoView({ behavior: isFullMotion() ? "smooth" : "auto", block: "start" });
  }, [latest?.id, settled]); // không cuộn lại mỗi khi chỉ đổi bước đang làm

  const update = (id: number, change: Partial<Message>) => setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...change } : m)));

  async function submit(question: string) {
    const q = question.trim();
    if (!q || loading || opening) return;
    // randomUUID chỉ có trên localhost hoặc https; thiếu thì vẫn hỏi được, chỉ không nối tiếp câu trước.
    conversation.current ??= crypto.randomUUID?.();
    const id = nextId.current++;
    setMessages((prev) => [...prev, { id, question: q }]);
    setInput("");
    setLoading(true);
    try {
      const response = await ask(q, conversation.current, (step) => update(id, { step }));
      update(id, { response });
      if (conversation.current) setAddress(conversation.current);
    } catch (err) {
      update(id, { error: errorText(err) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-4xl flex-col px-3 sm:px-4">
      <section className="flex-1 space-y-8 pb-36 pt-8">
        {empty && (
          <button onClick={() => setListOpen(true)} className={SMALL_BUTTON}>
            Các cuộc trò chuyện
          </button>
        )}
        {listOpen && (
          <Conversations
            current={conversation.current}
            onOpen={open}
            onDeleted={(id) => id === conversation.current && startNew()}
            onClose={() => setListOpen(false)}
          />
        )}
        {opening && (
          <div className="frost space-y-3 rounded-3xl p-5" aria-label="Đang mở cuộc trò chuyện">
            <div className="skeleton w-1/3" />
            <div className="skeleton w-2/3" />
          </div>
        )}
        {openError && (
          <p role="alert" className="frost rise rounded-3xl px-5 py-4 text-danger">
            Không mở được cuộc trò chuyện: {openError}
          </p>
        )}
        {empty && (
          <div className="mt-[8vh] px-2">
            <p className="step mb-6 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Hỏi bằng tiếng Việt, ví dụ:
            </p>
            <div className="flex flex-col items-start gap-5">
              {SUGGESTIONS[me.role].map((s, i) => (
                <button
                  key={s}
                  onClick={() => submit(s)}
                  style={{ "--i": i + 2 } as CSSProperties}
                  className="btn step rounded-3xl px-6 py-3.5 text-left font-semibold"
                >
                  {s}
                </button>
              ))}
            </div>
            {!!favorites?.saved.length && (
              <div className="rise mt-10">
                <h2 className="font-semibold">Câu đã lưu</h2>
                <ul className="mt-3 flex flex-wrap gap-2 text-sm">
                  {favorites.saved.map((f) => (
                    <li key={f.id} className="flex items-center">
                      <button onClick={() => submit(f.question)} className="chip rounded-full px-3.5 py-1.5 text-left font-semibold">
                        {f.question}
                      </button>
                      <button
                        aria-label={`Bỏ lưu: ${f.question}`}
                        onClick={() =>
                          removeFavorite(f.id)
                            .then(getFavorites)
                            .then(setFavorites)
                            .catch(() => undefined)
                        }
                        className="grid size-8 place-items-center rounded-full text-muted hover:text-ink"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!!favorites?.frequent.length && (
              <div className="rise mt-8">
                <h2 className="font-semibold">Bạn hay hỏi</h2>
                <ul className="mt-3 flex flex-wrap gap-2 text-sm">
                  {favorites.frequent.map((f) => (
                    <li key={f.question} className="flex items-center">
                      <button onClick={() => submit(f.question)} className="chip rounded-full px-3.5 py-1.5 text-left font-semibold">
                        {f.question}
                      </button>
                      <button
                        aria-label={`Bỏ khỏi gợi ý: ${f.question}`}
                        title="Bỏ khỏi gợi ý"
                        onClick={() =>
                          dismissFrequent(f.question)
                            .then(getFavorites)
                            .then(setFavorites)
                            .catch(() => undefined)
                        }
                        className="grid size-8 place-items-center rounded-full text-muted hover:text-ink"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {messages.map((m, i) => (
          <div key={m.id} ref={i === messages.length - 1 ? latestRef : undefined} className="scroll-mt-24 space-y-4">
            <p className="bubble send ml-auto w-fit max-w-[85%] rounded-3xl rounded-br-lg px-5 py-3">{m.question}</p>
            {m.response && (
              <AnswerCard
                key={m.response.query_id}
                question={m.question}
                response={m.response}
                savedAt={m.savedAt}
                onRefreshed={(response) => update(m.id, { response, savedAt: undefined })}
                onAsk={submit}
                onResult={(response) =>
                  setMessages((prev) => [
                    ...prev,
                    {
                      id: nextId.current++,
                      question: response.analysis
                        ? `${response.analysis.metric_label}: ${response.analysis.current.name} so với ${response.analysis.baseline.name}`
                        : m.question,
                      response,
                    },
                  ])
                }
              />
            )}
            {m.error && <p className="frost rise rounded-3xl px-5 py-4 text-danger">{m.error}</p>}
            {!m.response && !m.error && !m.savedAt && <Thinking step={m.step} />}
            {!m.response && m.savedAt && (
              <div className="frost flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-4">
                <p className="text-muted">Hỏi lúc {timeText(m.savedAt)}. Câu trả lời lần này không xem lại được.</p>
                <button onClick={() => submit(m.question)} disabled={loading} className={SMALL_BUTTON}>
                  Hỏi lại
                </button>
              </div>
            )}
          </div>
        ))}

        {!empty && !loading && !opening && (
          <div className="flex flex-wrap justify-center gap-2.5">
            <button onClick={() => setListOpen(true)} className={SMALL_BUTTON}>
              Các cuộc trò chuyện
            </button>
            <button onClick={startNew} className={SMALL_BUTTON}>
              Cuộc trò chuyện mới
            </button>
          </div>
        )}
      </section>

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          submit(input);
        }}
        className="fixed inset-x-0 bottom-0 z-10 px-3 pb-4 sm:px-4 sm:pb-6"
      >
        {suggest.shown && (
          <SuggestList
            items={suggest.items}
            active={suggest.active}
            onPick={(q) => {
              suggest.pick(q);
              inputRef.current?.focus();
            }}
          />
        )}
        {mic.error && (
          <p role="alert" className="frost mx-auto mb-2 w-fit rounded-full px-4 py-2 text-sm text-danger">
            {mic.error}
          </p>
        )}
        <Glass className={`arrive mx-auto flex max-w-[54rem] gap-2.5 rounded-full p-2 pb-3 ${loading ? "busy" : ""}`}>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onBlur={suggest.close}
            {...suggest.inputProps}
            autoComplete="off"
            aria-label="Câu hỏi"
            placeholder={mic.listening ? "Đang nghe, mời bạn nói..." : "Ví dụ: Danh mục nào có doanh thu cao nhất tháng này?"}
            className="well min-w-0 flex-1 rounded-full px-5 py-3"
          />
          {mic.supported && (
            <button
              type="button"
              onClick={() => {
                mic.toggle();
                inputRef.current?.focus();
              }}
              disabled={loading}
              aria-pressed={mic.listening}
              aria-label={mic.listening ? "Dừng nghe" : "Hỏi bằng giọng nói"}
              title="Trình duyệt gửi âm thanh tới dịch vụ nhận giọng nói của nó (Google hoặc Microsoft)"
              className={`btn grid size-12 shrink-0 place-items-center rounded-full disabled:opacity-50 ${mic.listening ? "pop outline-2 outline-accent" : ""}`}
            >
              <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </button>
          )}
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="btn btn-primary launch grid size-12 shrink-0 place-items-center rounded-full disabled:opacity-50"
            aria-label="Hỏi"
          >
            {loading ? (
              <span className="spinner" aria-hidden />
            ) : (
              <svg
                aria-hidden
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            )}
          </button>
        </Glass>
      </form>
    </main>
  );
}
