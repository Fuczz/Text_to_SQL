"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import AnswerCard from "@/components/AnswerCard";
import Glass from "@/components/Glass";
import Thinking from "@/components/Thinking";
import { ask, CHAT_PREFILL_KEY } from "@/lib/api";
import { isFullMotion, useBusyBackdrop } from "@/lib/motion";
import { useSession } from "@/lib/session";
import type { AskResponse, Role } from "@/lib/types";

interface Message {
  id: number;
  question: string;
  response?: AskResponse;
  error?: string;
}

/** Câu gợi ý theo vai trò: chỉ gợi ý những gì vai trò đó được phép hỏi. */
const SUGGESTIONS: Record<Role, string[]> = {
  admin: [
    "Mỗi khoa có bao nhiêu sinh viên?",
    "Tỷ lệ rớt môn Giải tích của khoa CNTT theo từng học kỳ",
    "Khoa nào học tốt nhất?",
  ],
  lanh_dao: [
    "Tỷ lệ rớt môn Giải tích theo từng khoa trong học kỳ 2025-2",
    "Khoa nào có điểm trung bình cao nhất học kỳ 2025-2?",
    "Số lượt học của mỗi khoa theo học kỳ",
  ],
  can_bo_khoa: [
    "Khoa mình có bao nhiêu sinh viên theo năm nhập học?",
    "Tỷ lệ rớt môn Giải tích của khoa theo từng học kỳ",
    "10 sinh viên có điểm Giải tích thấp nhất học kỳ 2025-2",
  ],
  sinh_vien: [
    "Điểm các môn của tôi trong học kỳ 2025-2",
    "Điểm trung bình tích lũy của tôi là bao nhiêu?",
    "Tôi đã rớt môn nào chưa?",
  ],
};

export default function ChatPage() {
  const { me, errorText } = useSession();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  useBusyBackdrop(loading);
  const nextId = useRef(1);
  const latestRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prefill = sessionStorage.getItem(CHAT_PREFILL_KEY);
    if (!prefill) return;
    sessionStorage.removeItem(CHAT_PREFILL_KEY);
    setInput(prefill);
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    latestRef.current?.scrollIntoView({ behavior: isFullMotion() ? "smooth" : "auto", block: "start" });
  }, [messages]);

  async function submit(question: string) {
    const q = question.trim();
    if (!q || loading) return;
    const id = nextId.current++;
    setMessages((prev) => [...prev, { id, question: q }]);
    setInput("");
    setLoading(true);
    try {
      const response = await ask(q);
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, response } : m)));
    } catch (err) {
      const error = errorText(err);
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, error } : m)));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-4xl flex-col px-3 sm:px-4">
      <section className="flex-1 space-y-8 pb-36 pt-8">
        {messages.length === 0 && (
          <div className="mt-[10vh] px-2">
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
          </div>
        )}

        {messages.map((m, i) => (
          <div key={m.id} ref={i === messages.length - 1 ? latestRef : undefined} className="scroll-mt-24 space-y-4">
            <p className="bubble send ml-auto w-fit max-w-[85%] rounded-3xl rounded-br-lg px-5 py-3">{m.question}</p>
            {m.response && <AnswerCard response={m.response} />}
            {m.error && <p className="frost rise rounded-3xl px-5 py-4 text-danger">{m.error}</p>}
            {!m.response && !m.error && <Thinking />}
          </div>
        ))}
      </section>

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          submit(input);
        }}
        className="fixed inset-x-0 bottom-0 z-10 px-3 pb-4 sm:px-4 sm:pb-6"
      >
        <Glass className={`arrive mx-auto flex max-w-[54rem] gap-2.5 rounded-full p-2 pb-3 ${loading ? "busy" : ""}`}>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Câu hỏi"
            placeholder="Ví dụ: Khoa nào có tỷ lệ rớt cao nhất học kỳ này?"
            className="well min-w-0 flex-1 rounded-full px-5 py-3"
          />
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
