"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import AnswerCard from "@/components/AnswerCard";
import { ask, USE_MOCK } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import type { AskResponse } from "@/lib/types";

interface Message {
  id: number;
  question: string;
  response?: AskResponse;
  error?: string;
}

const SUGGESTIONS = [
  "Mỗi khoa có bao nhiêu sinh viên?",
  "Tỷ lệ rớt môn Giải tích của khoa CNTT theo từng học kỳ",
  "Khoa nào học tốt nhất?",
];

export default function ChatPage() {
  const router = useRouter();
  const [ready, setReady] = useState(USE_MOCK);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const nextId = useRef(1);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Chưa đăng nhập → chuyển sang trang đăng nhập (bỏ qua khi dùng dữ liệu giả)
  useEffect(() => {
    if (USE_MOCK) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getSupabase().auth.getSession();
        if (cancelled) return;
        if (!data.session) router.replace("/login");
        else setReady(true);
      } catch {
        router.replace("/login");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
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
      const error = err instanceof Error ? err.message : "Có lỗi xảy ra";
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, error } : m)));
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    if (!USE_MOCK) await getSupabase().auth.signOut();
    router.replace("/login");
  }

  if (!ready) return <p className="p-6 text-slate-500">Đang kiểm tra đăng nhập...</p>;

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col px-4">
      <header className="flex items-center justify-between py-4">
        <h1 className="text-lg font-semibold">Trợ lý hỏi dữ liệu</h1>
        <div className="flex items-center gap-3 text-sm">
          {USE_MOCK && <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">Dữ liệu giả</span>}
          <button onClick={logout} className="text-slate-500 hover:text-slate-900">
            Đăng xuất
          </button>
        </div>
      </header>

      <section className="flex-1 space-y-6 pb-32">
        {messages.length === 0 && (
          <div className="mt-16 text-center text-slate-500">
            <p className="mb-4">Hỏi bằng tiếng Việt, ví dụ:</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => submit(s)}
                  className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-100"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className="space-y-3">
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl bg-blue-600 px-4 py-2 text-white">{m.question}</p>
            {m.response && <AnswerCard response={m.response} />}
            {m.error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{m.error}</p>}
            {!m.response && !m.error && <p className="text-sm text-slate-500">Đang sinh và kiểm duyệt truy vấn...</p>}
          </div>
        ))}
        <div ref={bottomRef} />
      </section>

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          submit(input);
        }}
        className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/90 p-4 backdrop-blur"
      >
        <div className="mx-auto flex max-w-4xl gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ví dụ: Khoa nào có tỷ lệ rớt cao nhất học kỳ này?"
            className="flex-1 rounded-md border border-slate-300 px-3 py-2"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="rounded-md bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
          >
            Hỏi
          </button>
        </div>
      </form>
    </main>
  );
}
