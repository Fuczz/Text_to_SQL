"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Conversation, { TYPING_LABEL, ago, useThread, type Msg } from "@/components/Conversation";
import Icon from "@/components/Icon";
import { sendTyping, useLive, useLiveConnected } from "@/lib/live";
import { authed, SHOP_URL } from "@/lib/shop";

interface Row {
  id: number;
  ten_khach: string;
  ma_kh: string | null;
  so_don: number;
  chua_doc: number;
  tin_cuoi: { noi_dung: string; nguoi_gui: Msg["nguoi_gui"]; created_at: string } | null;
}
interface Thread {
  id: number;
  ten_khach: string;
  ma_kh: string | null;
  khach_doc_den: number;
  tin_nhan: Msg[];
}

export const getStoreUnread = () => authed<{ so: number }>("/seller/chat/unread");
const getRows = () => authed<Row[]>("/seller/chat/threads");
const getThread = (id: number, after: number) => authed<Thread>(`/seller/chat/threads/${id}?after=${after}`);
const send = (id: number, noi_dung: string) => authed<{ id: number }>(`/seller/chat/threads/${id}/messages`, { method: "POST", body: { noi_dung } });

const QUICK = [
  "Dạ shop chào bạn, bạn cần tư vấn gì ạ?",
  "Sản phẩm còn hàng bạn nhé.",
  "Shop đã gửi hàng, bạn để ý điện thoại giúp shop ạ.",
  "Cảm ơn bạn đã ủng hộ shop!",
];

/** Tin nhắn khách gửi tới cửa hàng. Tin mới đến qua WebSocket; mất kết nối thì danh sách hỏi lại 10 giây, cuộc đang mở 3 giây một lần. */
export default function MessagesTab({ onRead }: { onRead: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const thread = useThread(at, getThread, 3000, "shop");
  const live = useLiveConnected();

  const reload = useCallback(() => {
    getRows().then(
      (r) => {
        setRows(r);
        setError("");
      },
      (e: Error) => setError(e.message),
    );
  }, []);

  useEffect(() => {
    reload();
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), live ? 60000 : 10000);
    return () => clearInterval(timer);
  }, [reload, live]);

  const soon = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLive((e) => {
    if (e.type !== "thread" || soon.current) return;
    soon.current = setTimeout(() => {
      soon.current = null;
      reload();
    }, 400);
  });

  useEffect(() => {
    if (thread.messages.length) onRead();
  }, [thread.messages.length, onRead]);

  if (error && !rows) return <p className="card p-6 text-center text-price">{error}</p>;
  const row = rows?.find((r) => r.id === at);
  return (
    <div className="card flex h-[min(40rem,calc(100dvh-12rem))] overflow-hidden">
      <aside className={`min-h-0 w-full flex-col border-line md:flex md:w-72 md:border-r ${at != null ? "hidden" : "flex"}`}>
        <p className="border-b border-line px-4 py-3 font-semibold">Khách nhắn cho shop</p>
        {!rows ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-14" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">
            Chưa có khách nào nhắn. Khách bấm &quot;Chat với shop&quot; ở trang sản phẩm thì tin sẽ hiện ở đây.
          </p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => setAt(r.id)}
                  aria-current={at === r.id ? "true" : undefined}
                  className={`flex w-full items-center gap-3 px-3 py-3 text-left ${at === r.id ? "bg-brand-soft" : "hover:bg-paper"}`}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">
                    {r.ten_khach.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={`truncate ${r.chua_doc ? "font-bold" : "font-semibold"}`}>{r.ten_khach}</span>
                      {r.tin_cuoi && <span className="shrink-0 text-[0.6875rem] text-muted">{ago(r.tin_cuoi.created_at)}</span>}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-xs ${r.chua_doc ? "font-semibold" : "text-muted"}`}>
                        {r.tin_cuoi && `${r.tin_cuoi.nguoi_gui === "shop" ? "Shop: " : ""}${r.tin_cuoi.noi_dung}`}
                      </span>
                      {r.chua_doc > 0 && (
                        <span className="min-w-4.5 shrink-0 rounded-full bg-brand px-1 text-center text-[0.6875rem] leading-4.5 font-bold text-white">
                          {r.chua_doc}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className={`min-h-0 min-w-0 flex-1 flex-col ${at == null ? "hidden md:flex" : "flex"}`}>
        {at == null ? (
          <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted">
            <div>
              <Icon name="chat" size={40} className="mx-auto mb-2 text-brand" />
              Chọn một khách để xem tin nhắn.
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2.5 border-b border-line px-3 py-2">
              <button onClick={() => setAt(null)} aria-label="Về danh sách" className="grid size-8 place-items-center rounded-full hover:bg-paper md:hidden">
                <Icon name="left" size={18} />
              </button>
              <div className="min-w-0">
                <p className="truncate font-semibold">{thread.meta?.ten_khach ?? row?.ten_khach ?? "…"}</p>
                <p className="text-xs text-muted">
                  {row?.ma_kh && `Mã ${row.ma_kh}, `}
                  {row ? (row.so_don ? `đã đặt ${row.so_don} đơn ở shop` : "chưa đặt đơn nào ở shop") : ""}
                </p>
              </div>
            </div>
            <Conversation
              ours={["shop"]}
              messages={thread.messages}
              seenUpTo={thread.meta?.khach_doc_den}
              typing={thread.typing ? TYPING_LABEL[thread.typing] : false}
              onTyping={() => sendTyping(at)}
              links={{ product: (id) => `${SHOP_URL}/san-pham?id=${id}`, order: () => "/?muc=don-hang", external: true }}
              onSend={async (text) => {
                await send(at, text);
                await thread.refresh();
                reload();
              }}
              suggestions={thread.messages.length < 3 ? QUICK : []}
              placeholder="Trả lời khách…"
            />
          </>
        )}
      </section>
    </div>
  );
}
