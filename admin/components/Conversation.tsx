"use client";

/**
 * Khung một cuộc trò chuyện: danh sách tin, đính kèm món hoặc đơn, ô soạn tin.
 * Dùng chung ở Chợ Mây (người mua), web người bán và web admin: ba web chép cùng tệp này, chỉ khác `ours`.
 * Tin mới đến qua WebSocket (`lib/live.ts`): máy chủ báo cuộc nào vừa đổi, `useThread` tải phần mới (`after`).
 * Mất kết nối thì `useThread` tự hỏi lại vài giây một lần như cũ.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Icon from "@/components/Icon";
import { useLive, useLiveConnected } from "@/lib/live";

export type Sender = "khach" | "shop" | "ai" | "nhan_vien" | "he_thong";

export interface Msg {
  id: number;
  nguoi_gui: Sender;
  noi_dung: string;
  created_at: string;
  san_pham: { id: number; ten: string; gia: number; anh: string | null } | null;
  don_hang: { id: number; ma_don: string; trang_thai: string; tong: number } | null;
}

/** Món hoặc đơn sắp gửi kèm tin nhắn. */
export interface Attach {
  san_pham?: { id: number; ten: string; gia: number; anh: string | null } | null;
  don_hang?: { id: number; ma_don: string; trang_thai: string; tong: number } | null;
}

const VND = new Intl.NumberFormat("vi-VN");
const money = (n: number) => `${VND.format(n)}đ`;
const CLOCK = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" });

/** "5 phút", "2 giờ", "3 ngày" trước. */
export function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "vừa xong";
  if (s < 3600) return `${Math.floor(s / 60)} phút`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ`;
  return `${Math.floor(s / 86400)} ngày`;
}

const LABEL: Partial<Record<Sender, string>> = { ai: "Trợ lý AI", nhan_vien: "Nhân viên CSKH", shop: "Cửa hàng", khach: "Khách" };

/** Bên đang gõ, như máy chủ báo. */
export type Typist = "khach" | "shop" | "nhan_vien";
export const TYPING_LABEL: Record<Typist, string> = {
  khach: "Khách đang soạn tin…",
  shop: "Cửa hàng đang soạn tin…",
  nhan_vien: "Nhân viên đang soạn tin…",
};
const TYPING_SHOWN = 5000;
/** Còn nối WebSocket thì chỉ hỏi lại thưa để phòng sót tín hiệu. */
const LIVE_EVERY = 30000;

/**
 * Tải một cuộc trò chuyện, rồi tải phần mới mỗi khi máy chủ báo cuộc này đổi. Mất kết nối thì hỏi lại mỗi
 * `every` ms khi trang đang hiện. Trả tin đã gộp, phần thông tin mới nhất của cuộc (trạng thái, AI đang viết…)
 * và bên kia có đang gõ không (`mine` là phía mình, để khỏi hiện chính mình đang gõ).
 */
export function useThread<T extends { tin_nhan: Msg[] }>(id: number | null, load: (id: number, after: number) => Promise<T>, every = 3000, mine?: Typist) {
  const [state, setState] = useState<{ id: number | null; meta?: Omit<T, "tin_nhan">; messages: Msg[]; error?: string }>({ id: null, messages: [] });
  const [peer, setPeer] = useState<{ id: number; tu: Typist; n: number } | null>(null);
  const live = useLiveConnected();
  const last = useRef(0);
  const busy = useRef(false);
  const loader = useRef(load);
  useLayoutEffect(() => {
    loader.current = load;
  });

  const poll = useCallback(async () => {
    if (id == null || busy.current) return;
    busy.current = true;
    try {
      const { tin_nhan, ...meta } = await loader.current(id, last.current);
      setState((s) => {
        const known = s.id === id ? s.messages : [];
        const fresh = tin_nhan.filter((m) => !known.some((k) => k.id === m.id));
        const messages = fresh.length ? [...known, ...fresh] : known;
        if (messages.length) last.current = messages[messages.length - 1].id;
        return { id, meta: meta as Omit<T, "tin_nhan">, messages };
      });
    } catch (e) {
      setState((s) => ({ ...s, id, error: (e as Error).message }));
    }
    busy.current = false;
  }, [id]);

  useEffect(() => {
    last.current = 0;
    busy.current = false;
    void poll();
  }, [poll]);

  useEffect(() => {
    const visible = () => document.visibilityState === "visible";
    const timer = setInterval(() => visible() && void poll(), live ? LIVE_EVERY : every);
    // Tab ẩn thì không tải (tải là đánh dấu đã xem); hiện lại thì tải phần bỏ lỡ.
    const back = () => visible() && void poll();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [poll, every, live]);

  useLive((e) => {
    if (id == null || e.id !== id) return;
    if (e.type === "thread") {
      if (document.visibilityState === "visible") void poll();
    } else if (e.tu !== mine) {
      setPeer((p) => ({ id, tu: e.tu, n: (p?.n ?? 0) + 1 }));
    }
  });

  useEffect(() => {
    if (!peer) return;
    const t = setTimeout(() => setPeer(null), TYPING_SHOWN);
    return () => clearTimeout(t);
  }, [peer]);

  const current = state.id === id ? state : { id, messages: [] as Msg[], meta: undefined, error: undefined };
  // Tin của bên kia vừa tới thì thôi hiện "đang soạn".
  const lastMsg = current.messages[current.messages.length - 1];
  const typing =
    peer && peer.id === id && !(lastMsg && lastMsg.nguoi_gui === peer.tu && Date.now() - new Date(lastMsg.created_at).getTime() < TYPING_SHOWN)
      ? peer.tu
      : null;
  return { ...current, refresh: poll, typing };
}

function Attachment({ m, links }: { m: Attach; links: Links }) {
  if (m.san_pham)
    return (
      <a
        href={links.product(m.san_pham.id)}
        target={links.external ? "_blank" : undefined}
        rel="noreferrer"
        className="mb-1.5 flex items-center gap-2.5 rounded-lg border border-line bg-[var(--card,#fff)] p-2 text-[var(--ink)] hover:border-brand"
      >
        {m.san_pham.anh ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.san_pham.anh} alt="" className="size-11 shrink-0 rounded object-cover" />
        ) : (
          <span className="grid size-11 shrink-0 place-items-center rounded bg-paper">
            <Icon name="box" size={18} />
          </span>
        )}
        <span className="min-w-0 text-xs">
          <span className="line-clamp-2 font-medium">{m.san_pham.ten}</span>
          <span className="font-semibold text-price">{money(m.san_pham.gia)}</span>
        </span>
      </a>
    );
  if (m.don_hang)
    return (
      <a
        href={links.order(m.don_hang.id)}
        target={links.external ? "_blank" : undefined}
        rel="noreferrer"
        className="mb-1.5 flex items-center gap-2.5 rounded-lg border border-line bg-[var(--card,#fff)] p-2 text-xs text-[var(--ink)] hover:border-brand"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded bg-paper">
          <Icon name="truck" size={18} />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold">Đơn {m.don_hang.ma_don}</span>
          <span className="text-muted">
            {m.don_hang.trang_thai} · {money(m.don_hang.tong)}
          </span>
        </span>
      </a>
    );
  return null;
}

export interface Links {
  product: (id: number) => string;
  order: (id: number) => string;
  /** link sang web khác thì mở tab mới */
  external?: boolean;
}

export default function Conversation({
  ours,
  messages,
  seenUpTo,
  typing,
  links,
  onSend,
  attach,
  onClearAttach,
  suggestions = [],
  closed,
  placeholder = "Nhập tin nhắn…",
  onTyping,
}: {
  /** người gửi nằm bên phải (phía mình) */
  ours: Sender[];
  messages: Msg[];
  /** bên kia đã xem tới tin nào: hiện "Đã xem" dưới tin cuối của mình */
  seenUpTo?: number;
  typing?: string | false;
  links: Links;
  onSend: (text: string) => Promise<void>;
  attach?: Attach | null;
  onClearAttach?: () => void;
  suggestions?: string[];
  /** lý do không gửi được (ví dụ chưa chạy migration) */
  closed?: string;
  placeholder?: string;
  /** gọi khi đang gõ, để báo bên kia (tự giãn cách ở lib/live) */
  onTyping?: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);

  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, typing]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    el.style.overflowY = el.scrollHeight > 120 ? "auto" : "hidden";
  }, [draft]);

  async function send(text: string) {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    stick.current = true;
    try {
      await onSend(body);
      setDraft("");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
    box.current?.focus();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void send(draft);
  }

  function key(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(draft);
    }
  }

  const mineLast = [...messages].reverse().find((m) => ours.includes(m.nguoi_gui) && m.nguoi_gui !== "ai");
  let lastDay = "";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        role="log"
        aria-live="polite"
        aria-label="Tin nhắn"
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4 sm:px-4"
      >
        {messages.map((m, i) => {
          const day = DAY.format(new Date(m.created_at));
          const showDay = day !== lastDay;
          lastDay = day;
          const prev = messages[i - 1];
          const label = !ours.includes(m.nguoi_gui) || m.nguoi_gui === "ai" ? LABEL[m.nguoi_gui] : undefined;
          const showLabel = label && prev?.nguoi_gui !== m.nguoi_gui;
          return (
            <div key={m.id}>
              {showDay && <p className="my-3 text-center text-[0.6875rem] text-muted first-letter:uppercase">{day}</p>}
              {m.nguoi_gui === "he_thong" ? (
                <p className="mx-auto my-2 max-w-[85%] rounded-full bg-paper px-3 py-1 text-center text-xs text-muted">{m.noi_dung}</p>
              ) : (
                <div className={`flex flex-col ${ours.includes(m.nguoi_gui) ? "items-end" : "items-start"}`}>
                  {showLabel && (
                    <span className="mb-0.5 flex items-center gap-1 px-1 text-[0.6875rem] font-medium text-muted">
                      {m.nguoi_gui === "ai" && <Icon name="spark" size={12} />} {label}
                    </span>
                  )}
                  <div
                    title={new Date(m.created_at).toLocaleString("vi-VN")}
                    className={`max-w-[82%] rounded-2xl px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap ${
                      ours.includes(m.nguoi_gui) && m.nguoi_gui !== "ai" ? "rounded-br-md" : "rounded-bl-md border border-line bg-paper"
                    }`}
                    style={ours.includes(m.nguoi_gui) && m.nguoi_gui !== "ai" ? { background: "var(--brand)", color: "var(--on-brand, #fff)" } : undefined}
                  >
                    {(m.san_pham || m.don_hang) && <Attachment m={m} links={links} />}
                    {m.noi_dung}
                    <span className="mt-0.5 block text-right text-[0.625rem] opacity-70">{CLOCK.format(new Date(m.created_at))}</span>
                  </div>
                  {m === mineLast && seenUpTo != null && seenUpTo >= m.id && <span className="mt-0.5 px-1 text-[0.6875rem] text-muted">Đã xem</span>}
                </div>
              )}
            </div>
          );
        })}
        {typing && (
          <div className="flex items-center gap-2 px-1 text-xs text-muted" aria-label={typing}>
            <span className="flex gap-1 rounded-2xl rounded-bl-md border border-line bg-paper px-3 py-2.5">
              {[0, 1, 2].map((d) => (
                <span key={d} className="size-1.5 animate-bounce rounded-full bg-current" style={{ animationDelay: `${d * 0.15}s` }} />
              ))}
            </span>
            {typing}
          </div>
        )}
      </div>

      {suggestions.length > 0 && !closed && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-line px-3 py-2 [scrollbar-width:none]">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => void send(s)}
              className="shrink-0 rounded-full border border-line px-3 py-1 text-xs hover:border-brand hover:text-brand"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="border-t border-line p-2.5">
        {attach && (attach.san_pham || attach.don_hang) && (
          <div className="mb-2 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="mb-1 text-[0.6875rem] text-muted">Gửi kèm:</p>
              <Attachment m={attach} links={links} />
            </div>
            <button type="button" onClick={onClearAttach} aria-label="Bỏ đính kèm" className="grid size-8 place-items-center rounded-full hover:bg-paper">
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="mb-1.5 text-xs text-price">
            {error}
          </p>
        )}
        {closed ? (
          <p className="py-2 text-center text-sm text-muted">{closed}</p>
        ) : (
          <div className="flex items-end gap-2">
            <textarea
              ref={box}
              rows={1}
              value={draft}
              maxLength={1000}
              onChange={(e) => {
                setDraft(e.target.value);
                if (e.target.value.trim()) onTyping?.();
              }}
              onKeyDown={key}
              placeholder={placeholder}
              aria-label="Nội dung tin nhắn"
              className="field max-h-30 min-h-10 flex-1 resize-none py-2!"
            />
            <button disabled={busy || !draft.trim()} className="btn btn-brand min-h-10! px-4!" aria-label="Gửi">
              Gửi
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
