"use client";

import { useEffect, useRef, useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteConversation, getConversations } from "@/lib/api";
import { timeText } from "@/lib/time";
import { useAction, useLoad } from "@/lib/use-load";

interface Props {
  current?: string;
  onOpen: (id: string) => void;
  /** Cuộc vừa bị xóa: nếu đang mở thì trang phải dọn màn hình. */
  onDeleted: (id: string) => void;
  onClose: () => void;
}

/** Ngăn liệt kê các cuộc trò chuyện của tài khoản. Dùng <dialog> của trình duyệt: tự khóa tiêu điểm, Esc để đóng. */
export default function Conversations({ current, onOpen, onDeleted, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { data, error, reload } = useLoad(getConversations);
  const { busy, error: failed, run } = useAction();
  const [query, setQuery] = useState("");
  const shown = data?.filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => ref.current?.showModal(), []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="conversations-title"
      className="m-0 h-dvh max-h-none w-full max-w-md border-r border-line bg-solid text-ink backdrop:bg-black/60"
    >
      <div className="flex h-full flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="conversations-title" className="text-xl font-semibold">
            Các cuộc trò chuyện
          </h2>
          <button onClick={() => ref.current?.close()} className="btn rounded-full px-4 py-2 text-sm font-semibold">
            Đóng
          </button>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm cuộc trò chuyện"
          placeholder="Tìm theo câu hỏi đầu tiên"
          className="well w-full rounded-full px-5 py-2.5"
        />
        {(error ?? failed) && (
          <p role="alert" className="text-sm text-danger">
            {error ?? failed}
          </p>
        )}
        {!data && !error && <div className="skeleton w-2/3" aria-label="Đang tải" />}
        {data?.length === 0 && <p className="text-muted">Chưa có cuộc trò chuyện nào. Hỏi một câu là cuộc trò chuyện được lưu lại.</p>}
        {!!data?.length && shown?.length === 0 && <p className="text-muted">Không có cuộc nào khớp.</p>}
        <ul className="-mx-2 min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-4">
          {shown?.map((c) => (
            <li key={c.id} className="flex items-center gap-2 border-b border-line py-2">
              <button
                onClick={() => {
                  onOpen(c.id);
                  ref.current?.close();
                }}
                aria-current={c.id === current ? "true" : undefined}
                className="nav-link min-w-0 flex-1 rounded-2xl px-3 py-2 text-left"
              >
                <span className="line-clamp-2 font-medium text-ink">{c.title}</span>
                <span className="mt-0.5 block text-xs text-muted">
                  {c.id === current && "Đang mở · "}
                  {timeText(c.updated_at)} · {c.turns} câu hỏi
                </span>
              </button>
              <ConfirmButton
                label="Xóa"
                name={`Xóa cuộc trò chuyện: ${c.title}`}
                disabled={busy}
                onConfirm={() =>
                  void run(() => deleteConversation(c.id)).then((ok) => {
                    if (!ok) return;
                    onDeleted(c.id);
                    void reload();
                  })
                }
              />
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
