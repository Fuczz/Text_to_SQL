"use client";

import { useState } from "react";
import { RankBars, RevenueBars } from "@/components/Charts";
import { Failed } from "@/components/ProductCard";
import { day, isoDay, NUM } from "@/components/seller/common";
import { Table } from "@/components/seller/Parts";
import { downloadCsv } from "@/lib/csv";
import { getSellerReport, shortVnd, type SellerReport } from "@/lib/shop";
import { useKept, useLoad } from "@/lib/use-load";

const RANGES: [string, () => [string, string]][] = [
  ["7 ngày", () => [isoDay(6), isoDay()]],
  ["30 ngày", () => [isoDay(29), isoDay()]],
  ["Tháng này", () => [`${isoDay().slice(0, 7)}-01`, isoDay()]],
  ["90 ngày", () => [isoDay(89), isoDay()]],
  ["Năm nay", () => [`${isoDay().slice(0, 4)}-01-01`, isoDay()]],
];
const percent = (a: number, b: number) => `${(b ? (a / b) * 100 : 0).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

function exportAll(r: SellerReport) {
  const t = r.tong;
  downloadCsv(`bao-cao-${r.tu}-den-${r.den}`, [
    ["Báo cáo cửa hàng", `${day(r.tu)} đến ${day(r.den)}`],
    ["Doanh thu", t.doanh_thu], ["Số đơn", t.so_don], ["Đã giao", t.da_giao], ["Đã hủy", t.da_huy], ["Trả hàng", t.tra_hang], ["Giảm giá", t.giam_gia], ["Khách mua", t.so_khach],
    [],
    [r.don_vi === "ngay" ? "Ngày" : "Tháng", "Số đơn", "Doanh thu"], ...r.theo_moc.map((x) => [x.moc, x.so_don, x.doanh_thu]),
    [],
    ["Mã sản phẩm", "Sản phẩm", "Số lượng", "Doanh thu trước giảm giá"], ...r.san_pham.map((x) => [x.ma_sp, x.ten, x.so_luong, x.doanh_thu]),
    [],
    ["Tỉnh, thành", "Số đơn", "Doanh thu"], ...r.tinh_thanh.map((x) => [x.ten, x.so_don, x.doanh_thu]),
  ]);
}

function Change({ now, before, goodDown = false }: { now: number; before: number; goodDown?: boolean }) {
  if (!before) return null;
  const c = (now - before) / before;
  return (
    <span className={`block text-xs ${Math.abs(c) < 0.0005 ? "text-muted" : c > 0 !== goodDown ? "text-fresh" : "text-price"}`}>
      {c >= 0 ? "Tăng" : "Giảm"} {Math.abs(c * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% so với kỳ trước
    </span>
  );
}

function Body({ r }: { r: SellerReport }) {
  const { tong: t, ky_truoc: p } = r;
  const avg = (x: typeof t) => (x.da_giao ? x.doanh_thu / x.da_giao : 0);
  const cancel = (x: typeof t) => (x.so_don ? x.da_huy / x.so_don : 0);
  const stats: [string, string, number, number, boolean?][] = [
    ["Doanh thu", shortVnd(t.doanh_thu), t.doanh_thu, p.doanh_thu],
    ["Đơn đặt", NUM.format(t.so_don), t.so_don, p.so_don],
    ["Giá trị đơn trung bình", shortVnd(avg(t)), avg(t), avg(p)],
    ["Khách mua", NUM.format(t.so_khach), t.so_khach, p.so_khach],
    ["Tỷ lệ hủy", percent(t.da_huy, t.so_don), cancel(t), cancel(p), true],
  ];
  return (
    <div className="space-y-4">
      <section aria-label="Số liệu chính" className="card grid grid-cols-2 gap-px overflow-hidden bg-line! lg:grid-cols-5">
        {stats.map(([label, value, now, before, down]) => (
          <div key={label} className="bg-card px-5 py-4 max-lg:last:col-span-2">
            <span className="text-muted">{label}</span>
            <span className="block text-2xl leading-9 font-bold tabular-nums">{value}</span>
            <Change now={now} before={before} goodDown={down} />
          </div>
        ))}
      </section>
      <section className="card p-5">
        <h2 className="mb-5 font-bold">Doanh thu theo {r.don_vi === "ngay" ? "ngày" : "tháng"}</h2>
        <RevenueBars data={r.theo_moc} />
      </section>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 font-bold">Khách ở đâu</h2>
          <RankBars data={r.tinh_thanh.map((x) => ({ label: x.ten, value: x.doanh_thu, note: shortVnd(x.doanh_thu) }))} />
        </section>
        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-4 font-bold">Cách thanh toán</h2>
            <RankBars data={r.thanh_toan.toSorted((a, b) => b.so_don - a.so_don).map((x) => ({ label: x.ten, value: x.so_don, note: `${NUM.format(x.so_don)} đơn` }))} />
          </section>
          {r.ly_do_huy.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-4 font-bold">Vì sao đơn bị hủy</h2>
              <RankBars data={r.ly_do_huy.map((x) => ({ label: x.ten, value: x.so_don, note: `${NUM.format(x.so_don)} đơn` }))} />
            </section>
          )}
        </div>
      </div>
      <section className="card">
        <h2 className="px-5 pt-5 font-bold">Sản phẩm bán được</h2>
        <Table head={[["Sản phẩm", "left"], ["Đã bán", "right"], ["Doanh thu trước giảm giá", "right"]]}>
          {r.san_pham.map((x) => (
            <tr key={x.id}>
              <td>
                {x.ten} <span className="text-xs text-muted">{x.ma_sp}</span>
              </td>
              <td className="text-right">{NUM.format(x.so_luong)}</td>
              <td className="text-right">{shortVnd(x.doanh_thu)}</td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}

export default function ReportTab() {
  const [[tu, den], setSpan] = useState<[string, string]>(() => [isoDay(29), isoDay()]);
  const { data, error, retry } = useLoad(`bc${tu}${den}`, () => getSellerReport(tu, den));
  const kept = useKept(data);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {RANGES.map(([name, span]) => {
          const [a, b] = span();
          const on = a === tu && b === den;
          return (
            <button key={name} aria-pressed={on} onClick={() => setSpan([a, b])} className={`btn min-h-10! px-3.5! ${on ? "btn-soft" : ""}`}>
              {name}
            </button>
          );
        })}
        <span className="flex items-center gap-2 max-sm:w-full">
          <input type="date" aria-label="Từ ngày" value={tu} max={den} onChange={(e) => e.target.value && setSpan([e.target.value, den])} className="field min-h-10! min-w-0 px-2! sm:w-40" />
          đến
          <input type="date" aria-label="Đến ngày" value={den} min={tu} onChange={(e) => e.target.value && setSpan([tu, e.target.value])} className="field min-h-10! min-w-0 px-2! sm:w-40" />
        </span>
        <button disabled={!data} onClick={() => data && exportAll(data)} className="btn min-h-10! sm:ml-auto">
          Tải CSV
        </button>
      </div>
      {error ? <Failed message={error.message} onRetry={retry} /> : !kept ? <div className="skeleton h-96" /> : <div className={data ? "" : "opacity-60"}><Body r={kept} /></div>}
    </>
  );
}
