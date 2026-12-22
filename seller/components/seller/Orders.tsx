"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Form";
import Pager from "@/components/Pager";
import Photo from "@/components/Photo";
import { Failed, Price } from "@/components/Basics";
import { moment } from "@/components/seller/common";
import OrderActions from "@/components/seller/OrderActions";
import { Empty, SearchForm, Tabs } from "@/components/seller/Parts";
import { toast } from "@/components/Toast";
import { CARRIERS, confirmOrders, formatVnd, getSellerOrder, getSellerOrders } from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

const STATUSES = ["Chờ xác nhận", "Đang giao", "Đã giao", "Đã hủy", "Trả hàng", ""] as const;
export const slipUrl = (ids: number[]) => `/phieu?don=${ids.join(",")}`;

function DetailDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { data: o, error, retry } = useLoad(`sod${id}`, () => getSellerOrder(id));
  const steps: [string, string | null][] = o
    ? [
        ["Khách đặt", moment(o.ngay_dat)],
        ["Gửi hàng", moment(o.ngay_gui)],
        ["Dự kiến giao", o.ngay_giao_thuc_te ? null : moment(o.ngay_giao_du_kien)],
        ["Đã giao", moment(o.ngay_giao_thuc_te)],
      ]
    : [];
  return (
    <Dialog wide title={o ? `Đơn ${o.ma_don}` : "Chi tiết đơn"} onClose={onClose}>
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !o ? (
        <div className="skeleton h-72" />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <section>
              <h3 className="mb-1 font-semibold">Giao tới</h3>
              <p>{o.nguoi_nhan}</p>
              {o.so_dien_thoai && <p>{o.so_dien_thoai}</p>}
              <p>{o.dia_chi ?? o.tinh_thanh_giao}</p>
            </section>
            <section>
              <h3 className="mb-1 font-semibold">
                {o.trang_thai}
                {o.ly_do_huy && <span className="font-normal text-muted">, lý do: {o.ly_do_huy}</span>}
              </h3>
              {steps.map(
                ([k, v]) =>
                  v && (
                    <p key={k}>
                      {k}: {v}
                    </p>
                  ),
              )}
              {o.don_vi_van_chuyen && <p>Đơn vị giao: {o.don_vi_van_chuyen}</p>}
            </section>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {o.san_pham.map((i) => (
              <li key={i.san_pham_id} className="flex items-center gap-3 py-2.5">
                <Photo src={i.anh} name={i.ten_san_pham} id={i.san_pham_id} decorative className="size-12 shrink-0 border border-line p-0.5" />
                <span className="min-w-0 flex-1">
                  {i.ten_san_pham}
                  <span className="block text-muted">
                    {formatVnd(i.don_gia)} x {i.so_luong}
                  </span>
                </span>
                <span className="tabular-nums">{formatVnd(i.thanh_tien)}</span>
              </li>
            ))}
          </ul>
          <dl className="ml-auto max-w-72 space-y-1 tabular-nums">
            {[
              ["Tiền hàng", formatVnd(o.tien_hang)],
              [o.ma_giam_gia ? `Giảm giá (${o.ma_giam_gia})` : "Giảm giá", formatVnd(-o.giam_gia)],
              ["Phí giao", formatVnd(o.phi_van_chuyen)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between">
                <dt className="text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-line pt-1.5 font-semibold">
              <dt>{o.phuong_thuc_thanh_toan === "COD" ? "Thu khi giao" : `Đã trả qua ${o.phuong_thuc_thanh_toan}`}</dt>
              <dd>{formatVnd(o.tong_thanh_toan)}</dd>
            </div>
          </dl>
          {o.tra_hang && (
            <p className="rounded-md bg-paper px-4 py-3">
              Khách yêu cầu trả hàng: {o.tra_hang.ly_do}. <b>{o.tra_hang.trang_thai}</b>
              {o.tra_hang.phan_hoi && `, ${o.tra_hang.phan_hoi}`}
            </p>
          )}
          <div className="flex justify-end gap-2.5">
            <button onClick={onClose} className="btn">
              Đóng
            </button>
            <Link href={slipUrl([o.id])} target="_blank" className="btn btn-brand">
              In phiếu giao
            </Link>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function BulkDialog({ ids, onClose, onDone }: { ids: number[]; onClose: () => void; onDone: () => void }) {
  const [carrier, setCarrier] = useState(CARRIERS[0]);
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title={`Gửi ${ids.length} đơn`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Đơn vị vận chuyển">
          <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="field">
            {CARRIERS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2.5">
          <button onClick={onClose} className="btn">
            Quay lại
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const r = await confirmOrders(ids, carrier);
                toast(r.loi.length ? `Đã gửi ${r.xong} đơn, ${r.loi.length} đơn không gửi được` : `Đã gửi ${r.xong} đơn`);
              })
            }
            className="btn btn-brand"
          >
            {busy ? "Đang gửi…" : "Xác nhận, gửi hàng"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export default function OrdersTab({ onChange }: { onChange: () => void }) {
  const first = useSearchParams().get("tt") ?? "";
  const [status, setStatus] = useState<string>(first && (STATUSES as readonly string[]).includes(first) ? first : STATUSES[0]);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [open, setOpen] = useState<number | "gui" | null>(null);
  const { data, error, retry } = useLoad(`so${status}|${q}|${page}`, () => getSellerOrders(status, q, page));
  const shown = useKept(data);
  const here = shown?.items.map((o) => o.id) ?? [];
  const chosen = picked.filter((id) => here.includes(id));
  const toShip = chosen.filter((id) => shown?.items.find((o) => o.id === id)?.trang_thai === "Chờ xác nhận");
  const reload = () => {
    retry();
    onChange();
  };
  return (
    <>
      <div className="card mb-3">
        <Tabs
          label="Trạng thái đơn"
          options={STATUSES.map((s) => [s, s || "Tất cả"] as const)}
          value={status}
          onPick={(s) => {
            setStatus(s);
            setPage(1);
          }}
        >
          <SearchForm
            label="Mã đơn hoặc tên người nhận"
            onSearch={(v) => {
              setQ(v);
              setPage(1);
            }}
          />
        </Tabs>
        {here.length > 0 && (
          <div className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-1.5 sm:px-5">
            <label className="flex min-h-9 items-center gap-2.5">
              <input
                type="checkbox"
                checked={chosen.length === here.length}
                onChange={(e) => setPicked(e.target.checked ? here : [])}
                className="size-4.5 accent-brand"
              />
              {chosen.length ? `Đã chọn ${chosen.length} đơn` : "Chọn cả trang"}
            </label>
            {chosen.length > 0 && (
              <span className="ml-auto flex gap-2">
                <Link href={slipUrl(chosen)} target="_blank" className="btn min-h-9!">
                  In phiếu giao
                </Link>
                {toShip.length > 0 && (
                  <button onClick={() => setOpen("gui")} className="btn btn-brand min-h-9!">
                    Gửi {toShip.length} đơn
                  </button>
                )}
              </span>
            )}
          </div>
        )}
      </div>
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !shown ? (
        <div className="skeleton h-72" />
      ) : shown.items.length === 0 ? (
        <div className="card">
          <Empty>{q ? `Không tìm thấy đơn nào khớp “${q}” ở mục này.` : "Không có đơn nào ở mục này."}</Empty>
        </div>
      ) : (
        <div className="space-y-3" aria-busy={!data}>
          {shown.items.map((o) => (
            <article key={o.id} className="card p-4 sm:px-5">
              <header className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line pb-2.5">
                <span className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Chọn đơn ${o.ma_don}`}
                    checked={chosen.includes(o.id)}
                    onChange={(e) => setPicked(e.target.checked ? [...chosen, o.id] : chosen.filter((x) => x !== o.id))}
                    className="size-4.5 accent-brand"
                  />
                  <button onClick={() => setOpen(o.id)} className="min-h-8 font-semibold hover:text-brand hover:underline">
                    {o.ma_don}
                  </button>
                  <span className="text-muted">{moment(o.ngay_dat)}</span>
                </span>
                <span className="font-semibold text-brand">{o.trang_thai}</span>
              </header>
              <div className="grid gap-x-6 gap-y-3 pt-3 md:grid-cols-[1fr_15rem_auto]">
                <ul className="space-y-2">
                  {o.san_pham.map((i) => (
                    <li key={i.san_pham_id} className="flex items-center gap-2.5">
                      <Photo src={i.anh} name={i.ten_san_pham} id={i.san_pham_id} decorative className="size-12 shrink-0 border border-line p-0.5" />
                      <span className="line-clamp-2">{i.ten_san_pham}</span>
                      <span className="ml-auto shrink-0 tabular-nums">x{i.so_luong}</span>
                    </li>
                  ))}
                </ul>
                <div className="text-muted">
                  <p className="font-semibold text-ink">{o.nguoi_nhan}</p>
                  {o.so_dien_thoai && <p>{o.so_dien_thoai}</p>}
                  <p>{o.dia_chi ?? o.tinh_thanh_giao}</p>
                  {o.ly_do_huy && <p>Lý do hủy: {o.ly_do_huy}</p>}
                  {o.don_vi_van_chuyen && <p>{o.don_vi_van_chuyen}</p>}
                </div>
                <div className="text-right">
                  <Price value={o.tong_thanh_toan} className="text-lg" />
                  <p className="text-muted">{o.phuong_thuc_thanh_toan === "COD" ? "Thu khi giao" : `Đã trả qua ${o.phuong_thuc_thanh_toan}`}</p>
                  <OrderActions o={o} reload={reload} />
                </div>
              </div>
            </article>
          ))}
          <Pager page={page} total={shown.total} size={shown.page_size} go={setPage} />
        </div>
      )}
      {open === "gui" && (
        <BulkDialog
          ids={toShip}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            setPicked([]);
            reload();
          }}
        />
      )}
      {typeof open === "number" && <DetailDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
