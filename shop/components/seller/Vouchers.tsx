"use client";

import { useState } from "react";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Form";
import Icon from "@/components/Icon";
import Pager from "@/components/Pager";
import { Failed } from "@/components/ProductCard";
import { day, isoDay, NUM } from "@/components/seller/common";
import { Empty, Table, Tabs } from "@/components/seller/Parts";
import { toast } from "@/components/Toast";
import { formatVnd, getSellerVouchers, saveSellerVoucher, shortVnd, switchSellerVoucher, type SellerVoucher } from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

const STATE = { dang_chay: "Đang chạy", sap_toi: "Sắp tới", ket_thuc: "Đã dừng" };

function VoucherDialog({ v, onClose, onDone }: { v: SellerVoucher | null; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState(v?.loai ?? "Phần trăm");
  const { busy, error, run } = useAction(onDone);
  const used = !!v && v.da_dung > 0;
  return (
    <Dialog title={v ? `Sửa mã ${v.ma_code}` : "Tạo mã giảm giá"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const s = (k: string) => String(f.get(k) ?? "");
          const n = (k: string) => (s(k) ? Number(s(k)) : null);
          const open = { ngay_ket_thuc: s("ngay_ket_thuc"), so_luot_toi_da: n("so_luot_toi_da") };
          const body = used
            ? { ...v, ...open }
            : {
                ma_code: s("ma_code"), loai: kind, gia_tri: n("gia_tri") ?? 0, giam_toi_da: kind === "Phần trăm" ? n("giam_toi_da") : null,
                don_toi_thieu: n("don_toi_thieu") ?? 0, ngay_bat_dau: s("ngay_bat_dau"), ...open,
              };
          void run(() => saveSellerVoucher(body, v?.id));
        }}
        className="space-y-4"
      >
        {used && <p className="text-muted">Mã đã có {NUM.format(v.da_dung)} đơn dùng nên chỉ đổi được ngày kết thúc và số lượt.</p>}
        <fieldset disabled={used} className="grid grid-cols-2 gap-4 disabled:opacity-60">
          <Field label="Mã khách nhập">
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
          <Field label="Cho đơn từ (₫)">
            <input name="don_toi_thieu" type="number" min={0} defaultValue={v?.don_toi_thieu ?? 0} className="field" />
          </Field>
          <Field label="Bắt đầu">
            <input name="ngay_bat_dau" type="date" required defaultValue={v?.ngay_bat_dau ?? isoDay()} className="field" />
          </Field>
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Kết thúc">
            <input name="ngay_ket_thuc" type="date" required defaultValue={v?.ngay_ket_thuc ?? isoDay(-14)} className="field" />
          </Field>
          <Field label="Số lượt">
            <input name="so_luot_toi_da" type="number" min={1} placeholder="Không giới hạn" defaultValue={v?.so_luot_toi_da ?? ""} className="field" />
          </Field>
        </div>
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2.5">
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

export default function VouchersTab() {
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [at, setAt] = useState<SellerVoucher | "moi" | null>(null);
  const { data, error, retry } = useLoad(`ma${state}${page}`, () => getSellerVouchers(state, page));
  const shown = useKept(data);
  const toggle = useAction(retry);
  return (
    <section className="card">
      <Tabs
        label="Tình trạng mã"
        options={[["", "Tất cả"], ["dang_chay", "Đang chạy"], ["sap_toi", "Sắp tới"], ["ket_thuc", "Đã dừng"]]}
        value={state}
        onPick={(s) => {
          setState(s);
          setPage(1);
        }}
      >
        <button onClick={() => setAt("moi")} className="btn btn-brand my-2 min-h-10!">
          <Icon name="plus" size={17} /> Tạo mã
        </button>
      </Tabs>
      {toggle.error && <div className="p-4"><Notice kind="bad">{toggle.error}</Notice></div>}
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !shown ? (
        <div className="skeleton m-4 h-60" />
      ) : shown.items.length === 0 ? (
        <Empty>{state ? "Không có mã nào ở mục này." : "Cửa hàng chưa có mã giảm giá. Tạo mã đầu tiên để khách nhập lúc thanh toán."}</Empty>
      ) : (
        <Table busy={!data} head={[["Mã", "left"], ["Mức giảm", "left"], ["Thời gian", "left"], ["Đã dùng", "right"], ["Đã giảm cho khách", "right"], ["Tình trạng", "left"], ["Thao tác", "right"]]}>
          {shown.items.map((v) => (
            <tr key={v.id}>
              <td className="font-semibold">{v.ma_code}</td>
              <td>
                {v.loai === "Phần trăm" ? `${v.gia_tri}%` : formatVnd(v.gia_tri)}
                {v.giam_toi_da && `, tối đa ${formatVnd(v.giam_toi_da)}`}
                <span className="block text-xs text-muted">{v.don_toi_thieu ? `Đơn từ ${formatVnd(v.don_toi_thieu)}` : "Mọi đơn"}</span>
              </td>
              <td className="whitespace-nowrap">{day(v.ngay_bat_dau)} đến {day(v.ngay_ket_thuc)}</td>
              <td className="text-right">{NUM.format(v.da_dung)}{v.so_luot_toi_da && ` / ${NUM.format(v.so_luot_toi_da)}`}</td>
              <td className="text-right">{shortVnd(v.da_giam)}</td>
              <td className={v.tinh_trang === "dang_chay" ? "font-semibold text-fresh" : "text-muted"}>{STATE[v.tinh_trang]}</td>
              <td className="text-right whitespace-nowrap">
                <button
                  disabled={toggle.busy}
                  onClick={() => void toggle.run(() => switchSellerVoucher(v.id, !v.dang_bat).then(() => toast(v.dang_bat ? `Đã tắt mã ${v.ma_code}` : `Đã bật mã ${v.ma_code}`)))}
                  className="min-h-10 px-2 hover:text-brand hover:underline"
                >
                  {v.dang_bat ? "Tắt" : "Bật"}
                </button>
                <button onClick={() => setAt(v)} className="min-h-10 px-2 font-semibold text-brand hover:underline">
                  Sửa
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {shown && <div className="pb-4"><Pager page={page} total={shown.total} size={shown.page_size} go={setPage} /></div>}
      {at && (
        <VoucherDialog
          v={at === "moi" ? null : at}
          onClose={() => setAt(null)}
          onDone={() => {
            toast(at === "moi" ? "Đã tạo mã giảm giá" : "Đã lưu mã");
            setAt(null);
            retry();
          }}
        />
      )}
    </section>
  );
}
