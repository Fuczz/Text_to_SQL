"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type CSSProperties } from "react";
import Page from "@/components/Page";
import { CHAT_PREFILL_KEY, getGuide } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

/** Bỏ dấu để tìm "giao tre" vẫn ra "giao trễ". */
const plain = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** Trang "Hỏi được gì": chủ đề người này hỏi được, câu ví dụ bấm vào là đưa sang ô hỏi đáp, và các từ hệ thống hiểu. */
export default function GuidePage() {
  const router = useRouter();
  const { data, error, reload } = useLoad(getGuide);
  const [query, setQuery] = useState("");

  const glossary = useMemo(() => {
    const q = plain(query.trim());
    return (data?.glossary ?? []).filter((g) => !q || plain(`${g.word} ${g.meaning ?? ""}`).includes(q));
  }, [data, query]);

  function ask(question: string) {
    sessionStorage.setItem(CHAT_PREFILL_KEY, question);
    router.push("/chat");
  }

  return (
    <Page
      title="Hỏi được gì"
      lead="Những chủ đề bạn hỏi được với quyền hiện tại. Bấm một câu ví dụ để đưa vào ô hỏi đáp, sửa lại theo ý rồi hỏi."
      error={error}
      retry={reload}
      loading={!data && !error}
    >
      {data && (
        <>
          <section aria-labelledby="chu-de" className="step" style={{ "--i": 3 } as CSSProperties}>
            <h2 id="chu-de" className="sr-only">
              Chủ đề
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.topics.map((t, i) => (
                <li key={t.id} className="frost rise rounded-3xl p-5" style={{ "--i": i } as CSSProperties}>
                  <h3 className="text-lg font-semibold">{t.title}</h3>
                  <p className="mt-1 text-sm text-muted">{t.about}</p>
                  {t.approval && <p className="mt-2 text-sm text-warn">Cần admin duyệt từng câu trước khi xem kết quả.</p>}
                  <ul className="mt-3 space-y-2">
                    {t.examples.map((e) => (
                      <li key={e.question}>
                        <button
                          onClick={() => ask(e.question)}
                          className="btn w-full rounded-2xl px-3.5 py-2 text-left text-sm leading-snug"
                        >
                          {e.question}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>

          {!!data.metrics.length && (
            <section aria-labelledby="chi-so" className="frost rounded-3xl p-5">
              <h2 id="chi-so" className="text-lg font-semibold">
                Hệ thống tính các chỉ số thế nào
              </h2>
              <p className="mt-1 text-sm text-muted">Khi bạn hỏi các chỉ số này, câu trả lời luôn tính theo cùng một cách.</p>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
                {data.metrics.map((m) => (
                  <div key={m.name} className="contents">
                    <dt className="font-semibold">{m.name}</dt>
                    <dd className="text-muted">{m.about}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <section aria-labelledby="tu-ngu" className="frost rounded-3xl p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="tu-ngu" className="text-lg font-semibold">
                  Từ ngữ hệ thống hiểu
                </h2>
                <p className="mt-1 text-sm text-muted">Bạn cứ hỏi bằng những từ quen thuộc này, hệ thống tự đổi sang điều kiện tương ứng.</p>
              </div>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Tìm từ"
                placeholder="Tìm từ, ví dụ: giao trễ"
                className="well min-w-0 rounded-full px-4 py-2 text-sm sm:w-64"
              />
            </div>
            {glossary.length ? (
              <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
                {glossary.map((g) => (
                  <div key={g.word} className="contents">
                    <dt className="font-semibold">&ldquo;{g.word}&rdquo;</dt>
                    <dd className="text-muted">{g.meaning ?? "Hệ thống hiểu từ này khi bạn hỏi"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-4 text-sm text-muted">Không có từ nào khớp.</p>
            )}
          </section>
        </>
      )}
    </Page>
  );
}
