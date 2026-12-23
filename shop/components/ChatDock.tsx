"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Conversation, { TYPING_LABEL, ago, useThread, type Attach } from "@/components/Conversation";
import Icon from "@/components/Icon";
import { useAccount } from "@/lib/account";
import { askHuman, closeChat, getThread, getThreads, getUnread, openChat, sendMessage, startThread, takeTarget, useDock, type ThreadRow } from "@/lib/chat";
import { sendTyping, useLive, useLiveConnected } from "@/lib/live";
import { ShopError } from "@/lib/shop";

const CSKH_ASK = ["Đơn của tôi đang ở đâu?", "Phí giao hàng tính thế nào?", "Cách trả hàng, hoàn tiền", "Làm sao dùng mã giảm giá?"];
const STATE_TEXT = {
  ai: "Trợ lý AI đang hỗ trợ",
  cho_nguoi: "Đang chờ nhân viên",
  nguoi: "Nhân viên đang hỗ trợ",
  dong: "Đã kết thúc, nhắn để mở lại",
  mo: "",
} as const;

function Avatar({ t }: { t: Pick<ThreadRow, "loai" | "ten"> }) {
  return t.loai === "cskh" ? (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white">
      <Icon name="spark" size={19} />
    </span>
  ) : (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand">{t.ten.trim().charAt(0).toUpperCase()}</span>
  );
}

function List({ items, at, pick }: { items: ThreadRow[] | null; at: number | null; pick: (t: ThreadRow | "cskh") => void }) {
  if (!items)
    return (
      <div className="space-y-2 p-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-14" />
        ))}
      </div>
    );
  const hasCskh = items.some((t) => t.loai === "cskh");
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto">
      {!hasCskh && (
        <li>
          <button onClick={() => pick("cskh")} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-paper">
            <Avatar t={{ loai: "cskh", ten: "C" }} />
            <span className="min-w-0">
              <span className="block truncate font-semibold">Chăm sóc khách hàng</span>
              <span className="block truncate text-xs text-muted">Hỏi về đơn hàng, giao hàng, trả hàng</span>
            </span>
          </button>
        </li>
      )}
      {items.map((t) => (
        <li key={t.id}>
          <button
            onClick={() => pick(t)}
            aria-current={at === t.id ? "true" : undefined}
            className={`flex w-full items-center gap-3 px-3 py-3 text-left ${at === t.id ? "bg-brand-soft" : "hover:bg-paper"}`}
          >
            <Avatar t={t} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className={`truncate ${t.chua_doc ? "font-bold" : "font-semibold"}`}>{t.ten}</span>
                {t.tin_cuoi && <span className="shrink-0 text-[0.6875rem] text-muted">{ago(t.tin_cuoi.created_at)}</span>}
              </span>
              <span className="flex items-center justify-between gap-2">
                <span className={`truncate text-xs ${t.chua_doc ? "font-semibold text-ink" : "text-muted"}`}>
                  {t.tin_cuoi ? `${t.tin_cuoi.nguoi_gui === "khach" ? "Bạn: " : ""}${t.tin_cuoi.noi_dung}` : "Chưa có tin nhắn"}
                </span>
                {t.chua_doc > 0 && (
                  <span className="min-w-4.5 shrink-0 rounded-full bg-brand px-1 text-center text-[0.6875rem] leading-4.5 font-bold text-white">
                    {t.chua_doc}
                  </span>
                )}
              </span>
            </span>
          </button>
        </li>
      ))}
      {items.length === 0 && hasCskh === false && (
        <li className="px-4 py-6 text-center text-xs text-muted">Muốn hỏi cửa hàng, bấm &quot;Chat với shop&quot; ở trang sản phẩm.</li>
      )}
    </ul>
  );
}

function Panel() {
  const { target, ask } = useDock();
  const [items, setItems] = useState<ThreadRow[] | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [attach, setAttach] = useState<Attach | null>(null);
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const thread = useThread(at, getThread, 3000, "khach");
  const t = thread.meta;
  const live = useLiveConnected();

  const reload = useCallback(() => {
    getThreads().then(
      (r) => {
        setItems(r);
        setProblem((p) => (p.startsWith("Không kết nối") ? "" : p)); // mạng có lại thì bỏ dòng báo lỗi mạng
      },
      (e: Error) => setProblem(e.message),
    );
  }, []);

  useEffect(() => {
    reload();
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), live ? 60000 : 10000);
    return () => clearInterval(timer);
  }, [reload, live]);

  // Cuộc nào đổi thì tải lại danh sách (số chưa đọc, tin cuối). Gom các tín hiệu sát nhau thành một lần tải.
  const soon = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLive((e) => {
    if (e.type !== "thread" || soon.current) return;
    soon.current = setTimeout(() => {
      soon.current = null;
      reload();
    }, 400);
  });

  // Mở từ nút "Chat với shop", "Hỏi CSKH": tạo (hoặc tìm lại) cuộc trò chuyện rồi mở luôn.
  useEffect(() => {
    if (!target || (!target.store && !target.cskh)) return;
    takeTarget();
    setAttach(target.attach ?? null);
    startThread(target.store ? { loai: "shop", cua_hang_id: target.store } : { loai: "cskh" }).then(
      (made) => {
        setAt(made.id);
        reload();
      },
      (e: Error) => setProblem(e.message),
    );
  }, [ask, target, reload]);

  async function pick(x: ThreadRow | "cskh") {
    setAttach(null);
    if (x === "cskh") {
      try {
        const made = await startThread({ loai: "cskh" });
        setAt(made.id);
        reload();
      } catch (e) {
        setProblem((e as Error).message);
      }
    } else setAt(x.id);
  }

  async function send(text: string) {
    if (at == null) return;
    setSending(true);
    try {
      await sendMessage(at, text, attach);
      setAttach(null);
      await thread.refresh();
      reload();
    } finally {
      setSending(false);
    }
  }

  async function human() {
    if (at == null) return;
    await askHuman(at).catch((e: Error) => setProblem(e.message));
    await thread.refresh();
  }

  const row = items?.find((x) => x.id === at);
  const typing =
    t?.loai === "cskh" && (t.ai_dang_viet || (sending && t.trang_thai === "ai"))
      ? "Trợ lý AI đang trả lời…"
      : thread.typing
        ? TYPING_LABEL[thread.typing]
        : false;

  return (
    <div
      role="dialog"
      aria-label="Tin nhắn"
      className="card fixed inset-0 z-50 flex flex-col overflow-hidden rounded-none! shadow-2xl md:inset-auto md:right-5 md:bottom-5 md:h-[34rem] md:w-[46rem] md:rounded-xl!"
      onKeyDown={(e) => e.key === "Escape" && closeChat()}
    >
      <header className="flex items-center gap-2 border-b border-line bg-brand px-3 py-2.5 text-white">
        {at != null && (
          <button onClick={() => setAt(null)} aria-label="Về danh sách" className="grid size-8 place-items-center rounded-full hover:bg-white/15 md:hidden">
            <Icon name="left" size={18} />
          </button>
        )}
        <Icon name="chat" size={19} />
        <h2 className="flex-1 font-semibold">Tin nhắn</h2>
        <button onClick={closeChat} aria-label="Đóng tin nhắn" className="grid size-8 place-items-center rounded-full hover:bg-white/15">
          <Icon name="close" size={18} />
        </button>
      </header>
      {problem && (
        <p role="alert" className="flex items-center justify-between gap-2 bg-price/10 px-3 py-2 text-xs text-price">
          {problem}
          <button onClick={() => setProblem("")} className="underline">
            Ẩn
          </button>
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        <aside className={`min-h-0 w-full flex-col border-line md:flex md:w-64 md:border-r ${at != null ? "hidden" : "flex"}`}>
          <List items={items} at={at} pick={(x) => void pick(x)} />
        </aside>
        <section className={`min-h-0 min-w-0 flex-1 flex-col ${at == null ? "hidden md:flex" : "flex"}`}>
          {at == null ? (
            <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted">
              <div>
                <Icon name="chat" size={40} className="mx-auto mb-2 text-brand" />
                Chọn một cuộc trò chuyện, hoặc hỏi Chăm sóc khách hàng.
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2.5 border-b border-line px-3 py-2">
                {(t || row) && <Avatar t={{ loai: (t ?? row)!.loai, ten: (t ?? row)!.ten }} />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{t?.ten ?? row?.ten ?? "…"}</p>
                  {t?.loai === "cskh" ? (
                    <p className={`text-xs ${t.trang_thai === "cho_nguoi" ? "text-warn" : "text-muted"}`}>{STATE_TEXT[t.trang_thai]}</p>
                  ) : (
                    t?.cua_hang_id != null && (
                      <Link href={`/cua-hang?id=${t.cua_hang_id}`} onClick={closeChat} className="text-xs text-brand hover:underline">
                        Xem cửa hàng
                      </Link>
                    )
                  )}
                </div>
                {t?.loai === "cskh" && (t.trang_thai === "ai" || t.trang_thai === "dong") && (
                  <button onClick={() => void human()} className="btn min-h-8! px-3! text-xs">
                    <Icon name="user" size={14} /> Gặp nhân viên
                  </button>
                )}
              </div>
              {thread.error && !thread.messages.length ? (
                <p className="p-6 text-center text-sm text-price">{thread.error}</p>
              ) : (
                <Conversation
                  ours={["khach"]}
                  messages={thread.messages}
                  seenUpTo={t?.loai === "shop" ? t.ben_kia_doc_den : undefined}
                  typing={typing}
                  links={{ product: (id) => `/san-pham?id=${id}`, order: () => "/don-hang" }}
                  onSend={send}
                  attach={attach}
                  onClearAttach={() => setAttach(null)}
                  suggestions={t?.loai === "cskh" && thread.messages.length <= 2 ? CSKH_ASK : []}
                  placeholder={t?.loai === "cskh" ? "Hỏi trợ lý Chợ Mây…" : "Nhắn cho cửa hàng…"}
                  onTyping={() => at != null && sendTyping(at)}
                />
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** Nút tin nhắn nổi ở góc và khung chat. Chỉ hiện cho tài khoản mua hàng (khách, người bán). */
export default function ChatDock() {
  const { status, account } = useAccount();
  // Tải lại tài khoản (đổi tab, mạng chập chờn) không được làm khung chat đang mở biến mất rồi dựng lại từ đầu.
  const sticky = useRef(false);
  if (status === "ready") sticky.current = account?.role === "khach_hang" || account?.role === "nguoi_ban";
  else if (status === "guest") sticky.current = false;
  const buyer = sticky.current;
  const { open, ask } = useDock();
  const router = useRouter();
  const path = usePathname();
  const [unread, setUnread] = useState(0);
  const [off, setOff] = useState(false);
  const [nudge, setNudge] = useState(0);
  const handled = useRef(0);

  // Khách chưa đăng nhập bấm "Chat với shop": đưa sang đăng nhập rồi quay lại đúng trang.
  useEffect(() => {
    if (!open || handled.current === ask || status === "loading") return;
    handled.current = ask;
    if (!buyer) {
      closeChat();
      if (status === "guest") router.push(`/dang-nhap?next=${encodeURIComponent(path + location.search)}`);
    }
  }, [open, ask, status, buyer, router, path]);

  useEffect(() => {
    if (!buyer || open) return;
    let stop = false;
    const check = () =>
      document.visibilityState === "visible" &&
      getUnread().then(
        (r) => !stop && setUnread(r.so),
        (e) => e instanceof ShopError && e.status === 503 && setOff(true), // máy chủ chưa có tin nhắn: ẩn nút
      );
    void check();
    const timer = setInterval(check, 30000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [buyer, open, nudge]);

  if (!buyer || off) return null;
  if (open) return <Panel />;
  return (
    <>
      <Nudge onThread={() => setNudge((n) => n + 1)} />
      <button
        onClick={() => openChat()}
        className="btn btn-brand fixed right-4 bottom-20 z-40 gap-2 rounded-full! shadow-lg md:right-6 md:bottom-6"
        aria-label={unread ? `Tin nhắn, ${unread} tin chưa đọc` : "Tin nhắn"}
      >
        <Icon name="chat" size={19} />
        <span className="max-sm:hidden">Tin nhắn</span>
        {unread > 0 && (
          <span className="min-w-5 rounded-full bg-white px-1 text-center text-xs leading-5 font-bold text-brand">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>
    </>
  );
}

/** Chỉ dựng khi là người mua: nghe WebSocket để cập nhật số tin chưa đọc ngay. */
function Nudge({ onThread }: { onThread: () => void }) {
  useLive((e) => e.type === "thread" && onThread());
  return null;
}
