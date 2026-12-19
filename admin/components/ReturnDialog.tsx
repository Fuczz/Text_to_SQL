"use client";

import { useState } from "react";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/use-load";

/** Sàn đứng ra xử lý thay cửa hàng. */
export default function ReturnDialog({ id, order, onClose, onDone }: { id: string; order: string; onClose: () => void; onDone: () => void }) {
  const [accept, setAccept] = useState(true);
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title={`Trả hàng đơn ${order}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const reply = String(new FormData(e.currentTarget).get("phan_hoi")).trim();
          void run(() => api.post(`/admin/returns/${id}`, { chap_nhan: accept, phan_hoi: reply || null }));
        }}
        className="space-y-4"
      >
        <fieldset className="space-y-2">
          <legend className="sr-only">Quyết định</legend>
          {[
            { v: true, t: "Chấp nhận", d: "Hàng về kho cửa hàng, khách được hoàn toàn bộ tiền đã trả." },
            { v: false, t: "Từ chối", d: "Đơn giữ nguyên trạng thái Đã giao." },
          ].map((x) => (
            <label key={x.t} className={`flex gap-3 rounded-sm border p-3 ${accept === x.v ? "border-brand bg-brand-soft" : "border-line"}`}>
              <input type="radio" name="quyet_dinh" checked={accept === x.v} onChange={() => setAccept(x.v)} className="mt-1 accent-brand" />
              <span>
                <span className="block font-medium">{x.t}</span>
                <span className="text-muted">{x.d}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Field label={accept ? "Lời nhắn cho khách (không bắt buộc)" : "Lý do từ chối"}>
          <textarea name="phan_hoi" required={!accept} minLength={accept ? undefined : 3} maxLength={300} rows={3} className="field" />
        </Field>
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className={`btn ${accept ? "btn-brand" : "btn-bad"}`}>
            {accept ? "Chấp nhận trả hàng" : "Từ chối yêu cầu"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
