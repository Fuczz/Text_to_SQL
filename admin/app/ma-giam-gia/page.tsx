"use client";

import { useState } from "react";
import Dialog from "@/components/Dialog";
import List from "@/components/List";
import { toast } from "@/components/Toast";
import { Field, Notice, PageHead, Status } from "@/components/Ui";
import { api, day, formatVnd, isoDay, num, shortVnd, type VoucherRow } from "@/lib/api";
import { useAction } from "@/lib/use-load";

const STATE = { dang_chay: "Đang chạy", sap_toi: "Sắp tới", ket_thuc: "Đã dừng" };

function VoucherDialog({ v, onClose, onDone }: { v: VoucherRow | null; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState(v?.loai ?? "Phần trăm");
  const { busy, error, run } = useAction(onDone);
  const used = !!v && v.da_dung > 0;
  const n = (f: FormData, k: string) => (f.get(k) ? Number(f.get(k)) : null);
  return (
    <Dialog title={v ? `Sửa mã ${v.ma_code}` : "Tạo mã của sàn"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const body = used
            ? { ...v, ngay_ket_thuc: f.get("ngay_ket_thuc"), so_luot_toi_da: n(f, "so_luot_toi_da") }
            : {
                ma_code: f.get("ma_code"), loai: kind, gia_tri: n(f, "gia_tri"), giam_toi_da: kind === "Phần trăm" ? n(f, "giam_toi_da") : null,
                don_toi_thieu: n(f, "don_toi_thieu") ?? 0, ngay_bat_dau: f.get("ngay_bat_dau"), ngay_ket_thuc: f.get("ngay_ket_thuc"), so_luot_toi_da: n(f, "so_luot_toi_da"),
              };
          void run(() => (v ? api.put(`/admin/vouchers/${v.id}`, body) : api.post("/admin/vouchers", body)));
        }}
        className="space-y-4"
      >
        {used && <p className="text-muted">Mã đã có {num(v.da_dung)} đơn dùng nên chỉ đổi được ngày kết thúc và số lượt.</p>}
        <fieldset disabled={used} className="grid grid-cols-2 gap-4 disabled:opacity-60">
          <Field label="Mã">
            <input name="ma_code" required pattern="[A-Za-z0-9\-]{4,20}" title="4 đến 20 chữ không dấu, số hoặc gạch nối" defaultValue={v?.ma_code} className="field uppercase" />
          </Field>
          <Field label="Kiểu giảm">
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="field">
              <option>Phần trăm</option>
              <option>Số tiền</option>
            </select>
          </Field>
          <Field label={kind === "Phần trăm" ? "Giảm (%)" : "Giảm (₫)"}>
            <input name="gia_tri" type="number" required min={1} max={kind === "Phần trăm" ? 90 : 999999999} defaultValue={v?.gia_tri} className="field" />
          </Field>
          {kind === "Phần trăm" && (
            <Field label="Tối đa (₫)">
              <input name="giam_toi_da" type="number" min={1000} placeholder="Không giới hạn" defaultValue={v?.giam_toi_da ?? ""} className="field" />
            </Field>
          )}
          <Field label="Đơn từ (₫)">
            <input name="don_toi_thieu" type="number" min={0} defaultValue={v?.don_toi_thieu ?? 0} className="field" />
          </Field>
          <Field label="Bắt đầu">
            <input name="ngay_bat_dau" type="date" required defaultValue={v?.ngay_bat_dau ?? isoDay()} className="field" />
          </Field>
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Kết thúc">
            <input name="ngay_ket_thuc" type="date" required defaultValue={v?.ngay_ket_thuc ?? isoDay(-30)} className="field" />
          </Field>
          <Field label="Số lượt">
            <input name="so_luot_toi_da" type="number" min={1} placeholder="Không giới hạn" defaultValue={v?.so_luot_toi_da ?? ""} className="field" />
          </Field>
        </div>
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            {v ? "Lưu" : "Tạo mã"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Switch({ v, onDone }: { v: VoucherRow; onDone: (text: string) => void }) {
  const { busy, error, run } = useAction(() => onDone(v.dang_bat ? `Đã tắt mã ${v.ma_code}` : `Đã bật mã ${v.ma_code}`));
  return (
    <button disabled={busy} title={error ?? undefined} onClick={() => void run(() => api.post(`/admin/vouchers/${v.id}/switch`, { bat: !v.dang_bat }))} className="act">
      {error ? "Thử lại" : v.dang_bat ? "Tắt" : "Bật"}
    </button>
  );
}

export default function VouchersPage() {
  const [at, setAt] = useState<VoucherRow | "moi" | null>(null);
  const [version, setVersion] = useState(0);
  const done = (text: string) => {
    setAt(null);
    setVersion((n) => n + 1);
    toast(text);
  };
  return (
    <>
      <PageHead title="Mã giảm giá" note="Mã của sàn dùng được ở mọi cửa hàng. Mã của cửa hàng do người bán tự tạo.">
        <button onClick={() => setAt("moi")} className="btn btn-brand">
          Tạo mã của sàn
        </button>
      </PageHead>
      <List<VoucherRow>
        path="/admin/vouchers"
        version={version}
        filters={[
          { kind: "search", key: "q", label: "Mã giảm giá" },
          { kind: "select", key: "tinh_trang", label: "Tình trạng", options: [["", "Mọi tình trạng"], ["dang_chay", "Đang chạy"], ["sap_toi", "Sắp tới"], ["ket_thuc", "Đã dừng"]] },
          { kind: "select", key: "cua_san", label: "Người phát hành", options: [["", "Sàn và cửa hàng"], ["true", "Chỉ mã của sàn"]] },
        ]}
        rowKey={(v) => v.id}
        unit="mã"
        empty="Không có mã nào khớp."
        columns={[
          { head: "Mã", cell: (v) => <span className="font-medium">{v.ma_code}</span> },
          { head: "Phát hành", cell: (v) => v.ten_cua_hang ?? "Sàn" },
          { head: "Mức giảm", cell: (v) => <span>{v.loai === "Phần trăm" ? `${v.gia_tri}%` : formatVnd(v.gia_tri)}{v.giam_toi_da && <span className="block text-muted">tối đa {formatVnd(v.giam_toi_da)}</span>}</span> },
          { head: "Đơn từ", right: true, cell: (v) => formatVnd(v.don_toi_thieu) },
          { head: "Thời gian", cell: (v) => `${day(v.ngay_bat_dau)} đến ${day(v.ngay_ket_thuc)}` },
          { head: "Đã dùng", right: true, cell: (v) => `${num(v.da_dung)}${v.so_luot_toi_da ? ` / ${num(v.so_luot_toi_da)}` : ""}` },
          { head: "Đã giảm", right: true, cell: (v) => shortVnd(v.da_giam) },
          { head: "Tình trạng", cell: (v) => <Status>{STATE[v.tinh_trang]}</Status> },
          { head: "Thao tác", right: true, cell: (v) => <span><button onClick={() => setAt(v)} className="act">Sửa</button><Switch key={String(v.dang_bat)} v={v} onDone={done} /></span> },
        ]}
      />
      {at && <VoucherDialog v={at === "moi" ? null : at} onClose={() => setAt(null)} onDone={() => done(at === "moi" ? "Đã tạo mã" : "Đã lưu mã")} />}
    </>
  );
}
