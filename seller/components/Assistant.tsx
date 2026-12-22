"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { RankBars } from "@/components/Charts";
import Icon from "@/components/Icon";
import { askAssistant, sendAnswerFeedback, shortVnd, type Answer } from "@/lib/shop";
import { useAction } from "@/lib/use-load";

interface Turn {
  id: number;
  question: string;
  answer?: Answer;
  error?: string;
}

const NUM = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
/** AI đặt tên cột không dấu; những tên hay gặp hiện lại cho có dấu. */
const LABEL: Record<string, string> = {
  thang: "Tháng", nam: "Năm", ngay: "Ngày", so_don: "Số đơn", so_don_huy: "Đơn hủy", so_luong: "Số lượng", so_luong_ban: "Đã bán",
  tong_so_luong: "Tổng số lượng", doanh_thu: "Doanh thu", tong_doanh_thu: "Tổng doanh thu", ty_le_huy: "Tỷ lệ hủy", ten_san_pham: "Sản phẩm",
  ten_cua_hang: "Cửa hàng", ten_danh_muc: "Danh mục", danh_muc: "Danh mục", danh_muc_cap_1: "Ngành hàng", cua_hang: "Cửa hàng", san_pham: "Sản phẩm",
  ton_kho: "Tồn kho", so_khach: "Số khách", so_khach_mua: "Khách mua", so_sao_tb: "Điểm trung bình", diem_trung_binh: "Điểm trung bình",
  so_danh_gia: "Số đánh giá", trang_thai: "Trạng thái", gia_niem_yet: "Giá bán", thuong_hieu: "Thương hiệu", tinh_thanh: "Tỉnh/thành",
  ma_don: "Mã đơn", ma_sp: "Mã sản phẩm", ly_do_huy: "Lý do hủy", gia_tri_don_trung_binh: "Giá trị đơn trung bình",
};
const label = (name: string) => LABEL[name] ?? (name.charAt(0).toUpperCase() + name.slice(1)).replaceAll("_", " ");

const isMoney = (col: string) => /doanh_thu|tien|^gia_|_gia$|chi_tieu|giam_gia|thanh_toan|phi_/.test(col) && !/^(so|ty_le|phan_tram)_/.test(col);
function show(value: unknown, col: string): string {
  if (value === null || value === undefined) return "Không có";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number") {
    if (/^(nam|thang|quy|id)$|_id$/.test(col)) return String(value);
    return isMoney(col) ? shortVnd(value) : NUM.format(value);
  }
  const text = String(value);
  const month = /^(\d{4})-(\d{2})(-01(T00:00:00)?)?$/.exec(text);
  if (month && /thang/.test(col)) return `${month[2]}/${month[1]}`;
  const day = /^(\d{4})-(\d{2})-(\d{2})(T|$)/.exec(text);
  return day ? `${day[3]}/${day[2]}/${day[1]}` : text;
}

function Result({ a }: { a: Answer }) {
  const { columns, rows, chart } = a;
  if (rows.length === 0) return null;
  if (rows.length === 1 && columns.length <= 3)
    return (
      <dl className="flex flex-wrap gap-x-6 gap-y-2">
        {columns.map((c, i) => (
          <div key={c.name}>
            <dt className="text-xs text-muted">{label(c.name)}</dt>
            <dd className="text-xl font-semibold">{show(rows[0][i], c.name)}</dd>
          </div>
        ))}
      </dl>
    );
  const xi = columns.findIndex((c) => c.name === chart?.x);
  const yi = columns.findIndex((c) => c.name === chart?.y);
  const bars =
    xi >= 0 && yi >= 0 && xi !== yi && rows.length <= 12 && rows.every((r) => typeof r[yi] === "number" && r[yi] >= 0) && new Set(rows.map((r) => r[xi])).size === rows.length;
  return (
    <>
      {bars && (
        <div>
          <p className="mb-2 text-xs text-muted">{label(columns[yi].name)}</p>
          <RankBars data={rows.map((r) => ({ label: show(r[xi], columns[xi].name), value: r[yi] as number, note: show(r[yi], columns[yi].name) }))} />
        </div>
      )}
      {(!bars || columns.length > 2) && (
        <div tabIndex={0} role="region" aria-label="Bảng kết quả" className="max-h-72 overflow-auto border border-line">
          <table className="w-full text-[0.8125rem] [&_td]:border-t [&_td]:border-line [&_td]:px-2.5 [&_td]:py-2 [&_th]:px-2.5 [&_th]:py-2">
            <thead className="sticky top-0 bg-paper">
              <tr>
                {columns.map((c) => (
                  <th key={c.name} className={`font-semibold whitespace-nowrap ${c.type === "numeric" ? "text-right" : "text-left"}`}>
                    {label(c.name)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j} className={columns[j].type === "numeric" ? "text-right whitespace-nowrap tabular-nums" : "min-w-28"}>
                      {show(v, columns[j].name)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Rate({ id }: { id: string }) {
  const [state, setState] = useState<"ask" | "why" | "sent">("ask");
  const { busy, error, run } = useAction(() => setState("sent"));
  if (state === "sent") return <p role="status">Đã ghi nhận, cảm ơn bạn.</p>;
  if (state === "why")
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const why = String(new FormData(e.currentTarget).get("why")).trim();
          void run(() => sendAnswerFeedback(id, -1, why));
        }}
        className="w-full space-y-2"
      >
        <input name="why" autoFocus maxLength={2000} aria-label="Sai ở đâu (không bắt buộc)" placeholder="Sai ở đâu? (không bắt buộc)" className="field" />
        {error && <p role="alert" className="text-price">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setState("ask")} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            Gửi
          </button>
        </div>
      </form>
    );
  return (
    <div className="flex flex-wrap items-center gap-x-1">
      <span>Số liệu đúng không?</span>
      <button disabled={busy} onClick={() => void run(() => sendAnswerFeedback(id, 1))} className="min-h-9 px-2 font-semibold hover:text-brand">
        Đúng
      </button>
      <button disabled={busy} onClick={() => setState("why")} className="min-h-9 px-2 font-semibold hover:text-brand">
        Sai
      </button>
      {error && <p role="alert" className="text-price">{error}</p>}
    </div>
  );
}

function Reply({ t, retry, ask }: { t: Turn; retry: () => void; ask: (q: string) => void }) {
  const a = t.answer;
  if (t.error)
    return (
      <div role="alert">
        <p>{t.error}</p>
        <button onClick={retry} className="mt-1 min-h-9 font-semibold text-brand hover:underline">
          Hỏi lại
        </button>
      </div>
    );
  if (!a) return <Waiting />;
  return (
    <div className="space-y-3">
      {a.status === "needs_clarification" ? (
        <p>{a.clarification ?? "Bạn hỏi rõ hơn giúp mình nhé."}</p>
      ) : a.status === "needs_approval" ? (
        <p>Câu này cần dữ liệu khách hàng hoặc từng đơn hàng nên phải được admin duyệt. Hãy hỏi ở trang Trợ lý hỏi dữ liệu để gửi yêu cầu duyệt.</p>
      ) : a.status === "blocked" ? (
        <p>Câu này không trả lời được vì vượt quá quyền xem dữ liệu của bạn hoặc không phải câu hỏi tra số liệu.</p>
      ) : a.status === "error" ? (
        <>
          <p>Mình chưa tìm được số liệu cho câu này. Bạn thử hỏi lại, nêu rõ chỉ số và khoảng thời gian nhé.</p>
          <button onClick={retry} className="min-h-9 font-semibold text-brand hover:underline">
            Hỏi lại
          </button>
        </>
      ) : (
        <>
          <Result a={a} />
          {a.insight && <p className="leading-6 font-semibold">{a.insight}</p>}
          {a.anomalies?.map((x) => (
            <p key={x.text} className="leading-6">
              Bất thường: {x.text}
            </p>
          ))}
          {a.explanation && <p className="leading-6">{a.explanation}</p>}
          {a.warnings.map((w) => (
            <p key={w} className="text-muted">
              {w}
            </p>
          ))}
        </>
      )}
      {a.sql && (
        <details className="text-xs text-muted">
          <summary className="w-fit cursor-pointer py-1 hover:text-brand">Xem câu SQL</summary>
          <pre className="mt-1 max-h-60 overflow-auto rounded-sm bg-ink p-3 leading-5 text-white">{a.sql}</pre>
        </details>
      )}
      {!!a.suggestions?.length && (
        <ul className="space-y-1 text-[0.8125rem]">
          {a.suggestions.map((q) => (
            <li key={q}>
              <button onClick={() => ask(q)} className="py-1 text-left font-semibold text-brand hover:underline">
                {q}
              </button>
            </li>
          ))}
        </ul>
      )}
      {a.query_id && a.status === "ok" && <div className="border-t border-line pt-1 text-xs text-muted"><Rate id={a.query_id} /></div>}
    </div>
  );
}

function Waiting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 12_000);
    return () => clearTimeout(id);
  }, []);
  return <p className="animate-pulse text-muted">{slow ? "Câu này hơi lâu, bạn chờ thêm chút nhé…" : "Đang tìm số liệu…"}</p>;
}

/** Ô hỏi nhanh đặt trong trang; gửi xong câu trả lời hiện ở khung chat. */
export function AskBar({ ask, placeholder, suggestions }: { ask: (q: string) => void; placeholder: string; suggestions: string[] }) {
  return (
    <section aria-label="Hỏi trợ lý số liệu" className="card p-5">
      <h2 className="font-bold">Hỏi trợ lý số liệu</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const q = String(new FormData(e.currentTarget).get("q")).trim();
          if (!q) return;
          e.currentTarget.reset();
          ask(q);
        }}
        className="mt-3 flex gap-2"
      >
        <input name="q" maxLength={1000} autoComplete="off" aria-label="Câu hỏi" placeholder={placeholder} className="field min-w-0 text-ellipsis" />
        <button className="btn btn-brand">Hỏi</button>
      </form>
      <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-0.5">
        {suggestions.map((s) => (
          <li key={s}>
            <button onClick={() => ask(s)} className="py-1.5 text-left text-muted underline decoration-line underline-offset-4 hover:text-brand">
              {s}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Khung chat nổi ở góc trang làm việc. Giữ nguyên cuộc trò chuyện khi đổi mục hoặc đóng khung. */
export default function Assistant({
  open,
  setOpen,
  question,
  scope,
  suggestions,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  /** câu hỏi gửi từ ô hỏi nhanh ngoài trang; mỗi lần hỏi là một đối tượng mới */
  question: { text: string } | null;
  scope: string;
  suggestions: string[];
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const talk = useRef<string | undefined>(undefined);
  const next = useRef(1);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    // Đưa câu hỏi mới nhất lên đầu khung để đọc câu trả lời từ trên xuống.
    log.current?.querySelector("[data-turn]:last-child")?.scrollIntoView({ block: "start" });
  }, [turns, open]);

  function close() {
    setOpen(false);
    setTimeout(() => opener.current?.focus(), 0);
  }

  async function ask(question: string, replace?: number) {
    const q = question.trim();
    if (!q) return;
    if (busy) return setText(q); // câu trước chưa xong: để sẵn trong ô nhập
    // randomUUID chỉ có trên localhost hoặc https; thiếu thì vẫn hỏi được, chỉ không nối tiếp câu trước.
    talk.current ??= crypto.randomUUID?.();
    const id = next.current++;
    setTurns((all) => [...all.filter((t) => t.id !== replace), { id, question: q }]);
    setText("");
    setBusy(true);
    let done: Partial<Turn>;
    try {
      done = { answer: await askAssistant(q, talk.current) };
    } catch (e) {
      done = { error: e instanceof Error ? e.message : "Có lỗi, thử lại nhé." };
    }
    setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...done } : t)));
    setBusy(false);
  }

  const asked = useRef<typeof question>(null);
  useEffect(() => {
    if (!question || asked.current === question) return;
    asked.current = question;
    void ask(question.text);
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    void ask(text);
  }

  if (!open)
    return (
      <button
        ref={opener}
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-4 z-20 inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-5 font-semibold text-white shadow-lg hover:bg-brand-deep"
      >
        <Icon name="chat" /> Hỏi số liệu
      </button>
    );

  return (
    <section
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={(e) => e.key === "Escape" && close()}
      className="fixed inset-0 z-40 flex flex-col bg-card shadow-2xl sm:inset-auto sm:right-4 sm:bottom-4 sm:h-[min(40rem,calc(100dvh-2rem))] sm:w-104 sm:overflow-hidden sm:rounded-md sm:border sm:border-line"
    >
      <header className="flex items-center gap-2 bg-brand py-2 pr-2 pl-4 text-white">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="font-semibold">
            Trợ lý số liệu
          </h2>
          <p className="truncate text-xs">{scope}</p>
        </div>
        {turns.length > 0 && (
          <button
            disabled={busy}
            onClick={() => {
              talk.current = undefined;
              setTurns([]);
              input.current?.focus();
            }}
            className="min-h-11 px-2 text-xs font-semibold hover:underline disabled:opacity-60"
          >
            Bắt đầu lại
          </button>
        )}
        <button onClick={close} aria-label="Đóng khung chat" className="grid size-11 place-items-center">
          <Icon name="close" />
        </button>
      </header>

      <div ref={log} role="log" aria-label="Cuộc trò chuyện" aria-busy={busy} className="flex-1 overflow-y-auto overscroll-contain bg-paper">
        {turns.length === 0 ? (
          <div className="p-4">
            <p className="mb-3 leading-6">Hỏi bằng tiếng Việt như hỏi đồng nghiệp. Trợ lý tìm số liệu và cho bạn xem cả câu SQL đã chạy.</p>
            <ul className="space-y-2">
              {suggestions.map((s) => (
                <li key={s}>
                  <button onClick={() => void ask(s)} className="card min-h-11 w-full px-3.5 py-2.5 text-left hover:text-brand">
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          turns.map((t) => (
            <div key={t.id} data-turn className="space-y-2.5 px-4 pt-4 last:pb-4">
              <p className="ml-auto w-fit max-w-[85%] rounded-md bg-brand px-3.5 py-2.5 break-words whitespace-pre-wrap text-white">{t.question}</p>
              <div className="card min-w-0 p-3.5 break-words">
                <Reply t={t} retry={() => void ask(t.question, t.id)} ask={(q) => void ask(q)} />
              </div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="flex items-end gap-2 border-t border-line p-3">
        <textarea
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // isComposing: bộ gõ tiếng Việt đang ghép dấu thì Enter chưa phải là gửi.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
          }}
          rows={1}
          maxLength={1000}
          aria-label="Câu hỏi của bạn"
          placeholder="Nhập câu hỏi"
          className="field field-sizing-content max-h-32 resize-none"
        />
        <button disabled={busy || !text.trim()} className="btn btn-brand min-h-11!">
          Gửi
        </button>
      </form>
    </section>
  );
}
