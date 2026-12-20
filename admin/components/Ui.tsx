"use client";

import { useState, type ReactNode } from "react";
import Dialog from "@/components/Dialog";
import Icon from "@/components/Icon";
import { useAction } from "@/lib/use-load";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block font-medium">
      <span className="mb-1 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

export function Notice({ kind, children }: { kind: "ok" | "bad"; children: ReactNode }) {
  return (
    <p role={kind === "bad" ? "alert" : "status"} className={`rounded-xl px-3 py-2 ${kind === "bad" ? "bg-price-soft text-price" : "bg-fresh-soft text-fresh"}`}>
      {children}
    </p>
  );
}

export function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="card px-4 py-12 text-center">
      <p>{message}</p>
      <button onClick={onRetry} className="btn mt-3">
        Tải lại
      </button>
    </div>
  );
}

export function PageHead({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl leading-8 font-semibold">{title}</h1>
        {note && <p className="text-ink/85">{note}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

const TONE: Record<string, string> = {
  "Chờ xác nhận": "bg-warn-soft text-warn", "Chờ xử lý": "bg-warn-soft text-warn", "Chờ duyệt": "bg-warn-soft text-warn", "Tạm nghỉ": "bg-warn-soft text-warn",
  "Cần hỏi lại": "bg-warn-soft text-warn", "Sắp tới": "bg-warn-soft text-warn",
  "Đang giao": "bg-brand-soft text-brand-deep",
  "Đã giao": "bg-fresh-soft text-fresh", "Đang bán": "bg-fresh-soft text-fresh", "Hoạt động": "bg-fresh-soft text-fresh", "Đã duyệt": "bg-fresh-soft text-fresh",
  "Chấp nhận": "bg-fresh-soft text-fresh", "Đang chạy": "bg-fresh-soft text-fresh", "Trả lời được": "bg-fresh-soft text-fresh",
  "Bị khóa": "bg-price-soft text-price", "Lỗi": "bg-price-soft text-price", "Bị chặn": "bg-price-soft text-price",
};
export function Status({ children }: { children: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs leading-5 font-medium whitespace-nowrap ${TONE[children] ?? "bg-paper text-muted"}`}>{children}</span>;
}

/** Khung nhỏ thì xin ảnh thu gọn thay vì ảnh gốc, ở máy chủ nào cho phép chọn cỡ (Cloudinary, Amazon, Unsplash). */
function smallPhoto(src: string, width: number): string {
  if (src.startsWith("https://res.cloudinary.com/")) return src.replace(/\/image\/upload\/(?=v\d+\/)/, `/image/upload/c_limit,w_${width},q_auto,f_auto/`);
  if (src.includes("images-amazon.com/") || src.includes("media-amazon.com/")) return src.replace(/_AC_SL\d+_/, `_AC_SL${width}_`);
  if (src.startsWith("https://images.unsplash.com/")) return src.replace(/([?&]w)=\d+/, `$1=${width}`);
  return src;
}

export function Thumb({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={smallPhoto(src, 160)}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={(e) => {
        if (e.currentTarget.src !== src) e.currentTarget.src = src; // bản thu gọn hỏng: lấy ảnh gốc
      }}
      className="size-10 shrink-0 rounded-xl border border-line bg-white object-contain"
    />
  ) : (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-paper text-muted">
      <Icon name="box" size={18} />
    </span>
  );
}

export function Stars({ n }: { n: number }) {
  return (
    <span aria-label={`${n} sao`} className="whitespace-nowrap">
      <span aria-hidden className="text-warn">{"★".repeat(n)}</span>
      <span aria-hidden className="text-white/25">{"★".repeat(5 - n)}</span>
    </span>
  );
}

/** Hỏi lại trước khi làm, kèm ô lý do khi cần. Lý do được ghi vào nhật ký quản trị. */
export function ConfirmDialog({
  title, note, reason, button, bad = false, run: job, onClose, onDone,
}: {
  title: string;
  note?: string;
  /** nhãn và gợi ý của ô lý do; bỏ trống thì không hỏi lý do */
  reason?: { label: string; hint?: string; optional?: boolean; choices?: string[] };
  button: string;
  bad?: boolean;
  run: (reason: string) => Promise<unknown>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [text, setText] = useState("");
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => job(text.trim()));
        }}
        className="space-y-4"
      >
        {note && <p className="leading-6">{note}</p>}
        {reason && (
          <Field label={reason.label} hint={reason.hint}>
            <textarea value={text} onChange={(e) => setText(e.target.value)} required={!reason.optional} minLength={3} maxLength={300} rows={3} className="field" />
          </Field>
        )}
        {reason?.choices && (
          <div className="-mt-2 flex flex-wrap gap-x-4">
            {reason.choices.map((c) => (
              <button key={c} type="button" onClick={() => setText(c)} className="act px-0!">
                {c}
              </button>
            ))}
          </div>
        )}
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className={`btn ${bad ? "btn-bad" : "btn-brand"}`}>
            {button}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
