"use client";

import { useState } from "react";
import { RequireRole } from "@/components/AppShell";
import Page, { SMALL_BUTTON, Sql } from "@/components/Page";
import { acceptExample, dropExample, getExamples } from "@/lib/api";
import { ROLE_LABEL, type WaitingExample } from "@/lib/types";
import { useAction, useLoad } from "@/lib/use-load";

function Waiting({ item, reload }: { item: WaitingExample; reload: () => void }) {
  const { busy, error, run } = useAction();
  const [question, setQuestion] = useState(item.question);
  const [sql, setSql] = useState(item.sql);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => acceptExample({ query_id: item.id, question: question.trim(), sql }))) reload();
      }}
      className="frost space-y-3 rounded-3xl p-5"
    >
      <p className="text-sm text-muted">
        {item.role ? ROLE_LABEL[item.role] : "Người dùng"} xác nhận câu trả lời đúng{item.comment ? `: “${item.comment}”` : "."}
      </p>
      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        required
        maxLength={1000}
        aria-label="Câu hỏi"
        className="well w-full rounded-full px-5 py-2.5"
      />
      <textarea
        value={sql}
        onChange={(e) => setSql(e.target.value)}
        required
        spellCheck={false}
        rows={Math.max(5, Math.min(14, sql.split("\n").length + 2))}
        aria-label="Câu SQL mẫu"
        className="block w-full resize-y rounded-2xl bg-[#071c25] p-4 font-mono text-sm leading-relaxed text-[#d9eef5]"
      />
      {(error ?? item.problem) && (
        <p role={error ? "alert" : undefined} className="text-sm text-warn">
          {error ?? item.problem}
        </p>
      )}
      <button disabled={busy} className={`${SMALL_BUTTON} btn-primary`}>
        Nhận làm câu mẫu
      </button>
    </form>
  );
}

function Examples() {
  const { data, error, reload } = useLoad(getExamples);
  const action = useAction();
  return (
    <Page
      title="Câu mẫu cho AI"
      lead="Câu trả lời được người dùng bấm Đúng sẽ chờ ở đây. Admin đọc lại SQL rồi nhận, từ đó AI dùng làm ví dụ cho các câu hỏi giống vậy."
      error={error ?? action.error}
      retry={reload}
      loading={!data}
    >
      {data && (
        <>
          <h2 className="text-lg font-semibold">Chờ duyệt ({data.waiting.length})</h2>
          {data.waiting.length === 0 && <p className="text-muted">Chưa có câu nào mới được bấm Đúng.</p>}
          {data.waiting.map((w) => (
            <Waiting key={w.id} item={w} reload={reload} />
          ))}
          <h2 className="pt-4 text-lg font-semibold">Đã nhận từ phản hồi ({data.learned.length})</h2>
          {data.learned.length === 0 && <p className="text-muted">Chưa nhận câu nào. AI đang dùng bộ câu mẫu có sẵn của dự án.</p>}
          {data.learned.map((l) => (
            <article key={l.id} className="frost rounded-3xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">{l.question}</h3>
                <button
                  disabled={action.busy}
                  onClick={async () => {
                    if (await action.run(() => dropExample(l.id))) void reload();
                  }}
                  className={SMALL_BUTTON}
                >
                  Bỏ câu mẫu
                </button>
              </div>
              <Sql>{l.sql}</Sql>
            </article>
          ))}
        </>
      )}
    </Page>
  );
}

export default function ExamplesPage() {
  return (
    <RequireRole roles={["admin"]}>
      <Examples />
    </RequireRole>
  );
}
