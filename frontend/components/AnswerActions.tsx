"use client";

import { useState, type FormEvent } from "react";
import { SMALL_BUTTON } from "@/components/Page";
import { addFavorite, addPin, downloadResult, requestApproval, runSql } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { AskResponse } from "@/lib/types";
import { useAction } from "@/lib/use-load";

/** Tải file, ghim, lưu câu hỏi. Backend chạy lại SQL với quyền hiện tại, trình duyệt không gửi dữ liệu lên. */
export function ResultActions({ queryId, question, response }: { queryId: string; question: string; response: AskResponse }) {
  const { busy, error, run } = useAction();
  const [done, setDone] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);

  async function act(action: () => Promise<unknown>, message: string) {
    setDone(null);
    const ok = await run(action);
    if (ok) setDone(message);
    return ok;
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2.5">
        <button disabled={busy} onClick={() => act(() => downloadResult(queryId, "xlsx"), "Đã tải file Excel")} className={SMALL_BUTTON}>
          Tải Excel
        </button>
        <button disabled={busy} onClick={() => act(() => downloadResult(queryId, "csv"), "Đã tải file CSV")} className={SMALL_BUTTON}>
          Tải CSV
        </button>
        <button disabled={busy} onClick={() => setTitle(title === null ? question.slice(0, 120) : null)} aria-expanded={title !== null} className={SMALL_BUTTON}>
          Ghim lên bảng của tôi
        </button>
        <button disabled={busy} onClick={() => act(() => addFavorite(question), "Đã lưu. Câu này hiện sẵn khi mở cuộc trò chuyện mới")} className={SMALL_BUTTON}>
          Lưu câu hỏi
        </button>
      </div>
      {title !== null && (
        <form
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            if (await act(() => addPin(queryId, title.trim(), response.chart), "Đã ghim. Xem ở mục Bảng của tôi")) setTitle(null);
          }}
          className="flex flex-wrap gap-2.5"
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            required
            aria-label="Tên ô ghim"
            className="well min-w-0 flex-1 basis-56 rounded-full px-4 py-2"
          />
          <button disabled={busy || !title.trim()} className={`${SMALL_BUTTON} btn-primary`}>
            Ghim
          </button>
        </form>
      )}
      {done && <p role="status">{done}</p>}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Gửi yêu cầu duyệt cho câu dùng dữ liệu nhạy cảm. */
export function ApprovalForm({ queryId }: { queryId: string }) {
  const { busy, error, run } = useAction();
  const [reason, setReason] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) return <p role="status">Đã gửi yêu cầu. Khi admin duyệt, mở mục Phê duyệt để xem kết quả.</p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => requestApproval(queryId, reason.trim()))) setSent(true);
      }}
      className="space-y-2.5"
    >
      <label className="block text-sm">
        Bạn cần dữ liệu này để làm gì?
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          maxLength={500}
          rows={2}
          placeholder="Ví dụ: tổng hợp khách mua nhiều để làm chương trình tri ân"
          className="well mt-1.5 block w-full resize-y rounded-2xl px-4 py-2.5"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button disabled={busy || !reason.trim()} className={`${SMALL_BUTTON} btn-primary`}>
        Gửi yêu cầu duyệt
      </button>
    </form>
  );
}

/** Xem câu SQL; admin và quản lý sửa rồi chạy lại được. Câu đã sửa vẫn qua đủ các lớp kiểm duyệt ở backend. */
export function SqlPanel({ sql, question, onResult }: { sql: string; question: string; onResult?: (r: AskResponse) => void }) {
  const { me } = useSession();
  const { busy, error, run } = useAction();
  const [draft, setDraft] = useState(sql);
  const [editing, setEditing] = useState(false);
  const canEdit = onResult && (me.role === "admin" || me.role === "quan_ly");
  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer font-medium text-muted transition-colors hover:text-ink">Xem câu SQL</summary>
      {editing ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
          aria-label="Câu SQL"
          rows={Math.max(6, Math.min(18, draft.split("\n").length + 2))}
          className="mt-3 block w-full resize-y rounded-2xl bg-[#071c25] p-4 font-mono leading-relaxed text-[#d9eef5]"
        />
      ) : (
        <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#071c25] p-4 leading-relaxed whitespace-pre-wrap text-[#d9eef5]">{sql}</pre>
      )}
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
      {canEdit && (
        <div className="mt-3 flex gap-2.5 pb-1">
          {editing && (
            <button
              disabled={busy || !draft.trim()}
              onClick={() => void run(async () => onResult(await runSql(draft, question)))}
              className={`${SMALL_BUTTON} btn-primary`}
            >
              Chạy câu đã sửa
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              setDraft(sql);
              setEditing(!editing);
            }}
            className={SMALL_BUTTON}
          >
            {editing ? "Thôi sửa" : "Sửa SQL"}
          </button>
        </div>
      )}
    </details>
  );
}
