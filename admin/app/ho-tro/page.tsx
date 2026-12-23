"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Conversation, { TYPING_LABEL, ago, useThread, type Msg } from "@/components/Conversation";
import Icon from "@/components/Icon";
import { useWork } from "@/components/Shell";
import { toast } from "@/components/Toast";
import { PageHead } from "@/components/Ui";
import { api, formatVnd, SHOP_URL } from "@/lib/api";
import { sendTyping, useLive, useLiveConnected } from "@/lib/live";

type State = "cho_nguoi" | "nguoi" | "ai" | "dong";

interface Row {
  id: number;
  trang_thai: State;
  ly_do_chuyen: string | null;
  chuyen_luc: string | null;
  tin_cuoi_luc: string;
  ai_dang_viet: boolean;
  ten_khach: string;
  ma_kh: string | null;
  nhan_vien: string | null;
  chua_doc: number;
  tin_cuoi: { noi_dung: string; nguoi_gui: Msg["nguoi_gui"]; created_at: string } | null;
}

interface Facts {
  ten: string | null;
  ma_kh: string | null;
  don_gan_day: {
    id: number;
    ma_don: string;
    ngay_dat: string;
    trang_thai: string;
    tong_thanh_toan: number;
    ten_cua_hang: string;
    tra_hang: string | null;
    mon: string | null;
  }[];
}

interface Thread {
  id: number;
  trang_thai: State;
  ly_do_chuyen: string | null;
  chuyen_luc: string | null;
  ai_dang_viet: boolean;
  khach_doc_den: number;
  khach?: Facts;
  tin_nhan: Msg[];
}

const TABS: [State, string][] = [
  ["cho_nguoi", "Chờ nhân viên"],
  ["nguoi", "Đang xử lý"],
  ["ai", "AI đang trả lời"],
  ["dong", "Đã kết thúc"],
];
const STATE_TEXT: Record<State, string> = {
  cho_nguoi: "Đang chờ nhân viên",
  nguoi: "Nhân viên đang trả lời",
  ai: "Trợ lý AI đang trả lời",
  dong: "Đã kết thúc",
};
const QUICK = [
  "Chào bạn, mình là nhân viên chăm sóc khách hàng Chợ Mây. Mình xem giúp bạn ngay nhé.",
  "Bạn cho mình xin mã đơn hàng để kiểm tra nhé.",
  "Mình đã ghi nhận và chuyển cho bộ phận liên quan, sẽ báo lại bạn sớm nhất.",
];

const getThread = (id: number, after: number) => api.get<Thread>(`/admin/support/threads/${id}`, { after });

function Customer({ k }: { k: Facts }) {
  return (
    <details className="border-b border-line px-3 py-2 text-sm" open>
      <summary className="cursor-pointer font-medium">
        {k.ten ?? "Khách"} {k.ma_kh && <span className="text-muted">· {k.ma_kh}</span>}
        <span className="text-muted">, {k.don_gan_day.length ? `${k.don_gan_day.length} đơn gần đây` : "chưa có đơn"}</span>
      </summary>
      {k.don_gan_day.length > 0 && (
        <ul className="mt-2 max-h-24 space-y-1.5 overflow-y-auto">
          {k.don_gan_day.map((o) => (
            <li key={o.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
              <Link href={`/don-hang/chi-tiet?id=${o.id}`} className="font-medium text-brand hover:underline">
                {o.ma_don}
              </Link>
              <span>{o.trang_thai}</span>
              {o.tra_hang && <span className="text-warn">trả hàng: {o.tra_hang}</span>}
              <span className="text-muted">
                {o.ten_cua_hang} · {formatVnd(o.tong_thanh_toan)} · {o.ngay_dat}
              </span>
              {o.mon && <span className="w-full truncate text-muted">{o.mon}</span>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

export default function SupportPage() {
  const { recount } = useWork();
  const [tab, setTab] = useState<State>("cho_nguoi");
  const [data, setData] = useState<{ items: Row[]; dem: Partial<Record<State, number>> } | null>(null);
  const [error, setError] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const [facts, setFacts] = useState<Facts | null>(null);
  const thread = useThread(at, getThread, 3000, "nhan_vien");
  const t = thread.meta;
  const live = useLiveConnected();

  const reload = useCallback(() => {
    api.get<{ items: Row[]; dem: Partial<Record<State, number>> }>("/admin/support/threads", { trang_thai: tab }).then(
      (d) => {
        setData(d);
        setError("");
      },
      (e: Error) => setError(e.message),
    );
  }, [tab]);

  useEffect(() => {
    reload();
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), live ? 60000 : 8000);
    return () => clearInterval(timer);
  }, [reload, live]);

  // Khách mới chờ, AI vừa trả lời, khách nhắn thêm: danh sách đổi ngay. Gom các tín hiệu sát nhau.
  const soon = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLive((e) => {
    if (e.type !== "thread" || soon.current) return;
    soon.current = setTimeout(() => {
      soon.current = null;
      reload();
    }, 400);
  });

  // Thông tin khách chỉ đi kèm lần tải đầu (after = 0): giữ lại khi đang hỏi tin mới.
  useEffect(() => {
    if (t?.khach) setFacts(t.khach);
  }, [t?.khach]);

  function open(id: number) {
    setFacts(null);
    setAt(id);
  }

  async function setState(next: "ai" | "dong") {
    if (at == null) return;
    try {
      await api.post(`/admin/support/threads/${at}/state`, { trang_thai: next });
      toast(next === "ai" ? "Đã trả cuộc trò chuyện cho trợ lý AI" : "Đã kết thúc phiên hỗ trợ");
      await thread.refresh();
      reload();
      recount();
    } catch (e) {
      toast((e as Error).message);
    }
  }

  const row = data?.items.find((r) => r.id === at);
  const waiting = t?.chuyen_luc && (t.trang_thai === "cho_nguoi" || t.trang_thai === "nguoi") ? ago(t.chuyen_luc) : null;

  return (
    <>
      <PageHead title="Hỗ trợ khách hàng" note="Trợ lý AI trả lời khách trước. Câu nào cần người, hoặc khách bấm Gặp nhân viên, sẽ vào mục Chờ nhân viên." />
      <div role="tablist" aria-label="Trạng thái" className="mb-3 flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key);
              setAt(null);
            }}
            className={`btn min-h-9! ${tab === key ? "btn-brand" : ""}`}
          >
            {label}
            {data?.dem[key] ? <span className="tabular-nums opacity-80">({data.dem[key]})</span> : null}
          </button>
        ))}
      </div>

      {error && !data ? (
        <p className="card p-6 text-center text-price">{error}</p>
      ) : (
        <div className="card flex h-[min(42rem,calc(100dvh-14rem))] overflow-hidden">
          <aside className={`min-h-0 w-full flex-col border-line md:flex md:w-80 md:border-r ${at != null ? "hidden" : "flex"}`}>
            {!data ? (
              <div className="space-y-2 p-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="skeleton h-16" />
                ))}
              </div>
            ) : data.items.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted">
                {tab === "cho_nguoi" ? "Không có khách nào đang chờ. Tốt lắm!" : "Không có cuộc trò chuyện nào."}
              </p>
            ) : (
              <ul className="min-h-0 flex-1 overflow-y-auto">
                {data.items.map((r) => (
                  <li key={r.id}>
                    <button
                      onClick={() => open(r.id)}
                      aria-current={at === r.id ? "true" : undefined}
                      className={`block w-full px-3 py-3 text-left ${at === r.id ? "bg-brand-soft" : "hover:bg-paper"}`}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate ${r.chua_doc ? "font-bold" : "font-semibold"}`}>{r.ten_khach}</span>
                        <span className="shrink-0 text-[0.6875rem] text-muted">
                          {r.trang_thai === "cho_nguoi" && r.chuyen_luc ? `chờ ${ago(r.chuyen_luc)}` : ago(r.tin_cuoi_luc)}
                        </span>
                      </span>
                      {r.ly_do_chuyen && r.trang_thai === "cho_nguoi" && <span className="block truncate text-xs text-warn">{r.ly_do_chuyen}</span>}
                      {r.nhan_vien && r.trang_thai === "nguoi" && <span className="block truncate text-xs text-muted">{r.nhan_vien} đang trả lời</span>}
                      <span className="flex items-center justify-between gap-2">
                        <span className={`truncate text-xs ${r.chua_doc ? "font-semibold" : "text-muted"}`}>
                          {r.tin_cuoi && `${r.tin_cuoi.nguoi_gui === "khach" ? "" : r.tin_cuoi.nguoi_gui === "ai" ? "AI: " : "CSKH: "}${r.tin_cuoi.noi_dung}`}
                        </span>
                        {r.chua_doc > 0 && (
                          <span className="min-w-4.5 shrink-0 rounded-full bg-brand px-1 text-center text-[0.6875rem] leading-4.5 font-bold text-[var(--on-brand)]">
                            {r.chua_doc}
                          </span>
                        )}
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
                  Chọn một khách để xem và trả lời.
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
                  <button
                    onClick={() => setAt(null)}
                    aria-label="Về danh sách"
                    className="grid size-8 place-items-center rounded-full hover:bg-paper md:hidden"
                  >
                    <Icon name="left" size={18} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{row?.ten_khach ?? facts?.ten ?? "…"}</p>
                    {t && (
                      <p className={`text-xs ${t.trang_thai === "cho_nguoi" ? "text-warn" : "text-muted"}`}>
                        {STATE_TEXT[t.trang_thai]}
                        {waiting && `, từ ${waiting} trước`}
                        {t.ly_do_chuyen && ` · ${t.ly_do_chuyen}`}
                      </p>
                    )}
                  </div>
                  {t && t.trang_thai !== "ai" && (
                    <button onClick={() => void setState("ai")} className="btn min-h-8! px-3! text-xs">
                      <Icon name="spark" size={14} /> Trả lại cho AI
                    </button>
                  )}
                  {t && t.trang_thai !== "dong" && (
                    <button onClick={() => void setState("dong")} className="btn min-h-8! px-3! text-xs">
                      <Icon name="check" size={14} /> Kết thúc
                    </button>
                  )}
                </div>
                {facts && <Customer k={facts} />}
                {thread.error && !thread.messages.length ? (
                  <p className="p-6 text-center text-sm text-price">{thread.error}</p>
                ) : (
                  <Conversation
                    ours={["nhan_vien", "ai"]}
                    messages={thread.messages}
                    seenUpTo={t?.khach_doc_den}
                    typing={t?.ai_dang_viet ? "Trợ lý AI đang trả lời…" : thread.typing ? TYPING_LABEL[thread.typing] : false}
                    onTyping={() => at != null && sendTyping(at)}
                    links={{ product: (id) => `${SHOP_URL}/san-pham?id=${id}`, order: (id) => `/don-hang/chi-tiet?id=${id}` }}
                    onSend={async (text) => {
                      await api.post(`/admin/support/threads/${at}/messages`, { noi_dung: text });
                      await thread.refresh();
                      reload();
                      recount();
                    }}
                    suggestions={t?.trang_thai === "cho_nguoi" ? QUICK : []}
                    placeholder={t?.trang_thai === "ai" ? "Trả lời để nhận cuộc này từ AI…" : "Trả lời khách…"}
                  />
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
