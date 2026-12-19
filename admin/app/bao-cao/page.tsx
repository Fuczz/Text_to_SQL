"use client";

import { Columns, RankBars, Stat } from "@/components/Charts";
import { useFilters } from "@/components/List";
import { Failed, PageHead } from "@/components/Ui";
import { api, day, isoDay, num, percent, shortVnd, type Report } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { useKept, useLoad } from "@/lib/use-load";

const RANGES: [string, () => [string, string]][] = [
  ["7 ngày", () => [isoDay(6), isoDay()]],
  ["30 ngày", () => [isoDay(29), isoDay()]],
  ["Tháng này", () => [`${isoDay().slice(0, 7)}-01`, isoDay()]],
  ["90 ngày", () => [isoDay(89), isoDay()]],
  ["Năm nay", () => [`${isoDay().slice(0, 4)}-01-01`, isoDay()]],
];

function exportAll(r: Report) {
  const t = r.tong;
  downloadCsv(`bao-cao-san-${r.tu}-den-${r.den}`, [
    ["Báo cáo toàn sàn", `${day(r.tu)} đến ${day(r.den)}`],
    ["Doanh thu", t.doanh_thu], ["Số đơn", t.so_don], ["Đã giao", t.da_giao], ["Đã hủy", t.da_huy], ["Trả hàng", t.tra_hang], ["Giảm giá", t.giam_gia], ["Khách mua", t.so_khach],
    [],
    [r.don_vi === "ngay" ? "Ngày" : "Tháng", "Số đơn", "Doanh thu"], ...r.theo_moc.map((x) => [x.moc, x.so_don, x.doanh_thu]),
    [],
    ["Cửa hàng", "Số đơn", "Đơn hủy", "Doanh thu"], ...r.cua_hang.map((x) => [x.ten, x.so_don, x.da_huy, x.doanh_thu]),
    [],
    ["Ngành hàng", "Số lượng", "Doanh thu trước giảm giá"], ...r.danh_muc.map((x) => [x.ten, x.so_luong, x.doanh_thu]),
    [],
    ["Mã sản phẩm", "Sản phẩm", "Số lượng", "Doanh thu trước giảm giá"], ...r.san_pham.map((x) => [x.ma_sp, x.ten, x.so_luong, x.doanh_thu]),
  ]);
}

function Body({ r }: { r: Report }) {
  const { tong: t, ky_truoc: p } = r;
  const rank = (rows: { ten: string; doanh_thu: number }[]) => rows.map((x) => ({ label: x.ten, value: x.doanh_thu, note: shortVnd(x.doanh_thu) }));
  return (
    <div className="space-y-4">
      <div className="card grid grid-cols-2 gap-px overflow-hidden bg-line! lg:grid-cols-5 max-lg:[&>*:last-child]:col-span-2">
        <Stat label="Doanh thu" value={shortVnd(t.doanh_thu)} now={t.doanh_thu} before={p.doanh_thu} />
        <Stat label="Đơn đặt" value={num(t.so_don)} now={t.so_don} before={p.so_don} />
        <Stat label="Giá trị đơn trung bình" value={shortVnd(t.da_giao ? t.doanh_thu / t.da_giao : 0)} now={t.da_giao ? t.doanh_thu / t.da_giao : 0} before={p.da_giao ? p.doanh_thu / p.da_giao : 0} />
        <Stat label="Khách mua" value={num(t.so_khach)} now={t.so_khach} before={p.so_khach} />
        <Stat label="Tỷ lệ hủy" value={percent(t.da_huy, t.so_don)} now={t.so_don ? t.da_huy / t.so_don : 0} before={p.so_don ? p.da_huy / p.so_don : 0} goodDown />
      </div>
      <section className="card p-4">
        <h2 className="mb-5 font-semibold">Doanh thu theo {r.don_vi === "ngay" ? "ngày" : "tháng"}</h2>
        <Columns data={r.theo_moc.map((x) => ({ moc: x.moc, value: x.doanh_thu, note: `${num(x.so_don)} đơn` }))} format={shortVnd} empty="Không có doanh thu trong khoảng này." />
      </section>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Ngành hàng</h2>
          <RankBars data={rank(r.danh_muc)} />
        </section>
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Tỉnh, thành nhận hàng nhiều nhất</h2>
          <RankBars data={rank(r.tinh_thanh)} />
        </section>
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Cách thanh toán</h2>
          <RankBars data={rank(r.thanh_toan)} />
        </section>
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Lý do hủy</h2>
          <RankBars data={r.ly_do_huy.map((x) => ({ label: x.ten, value: x.so_don, note: `${num(x.so_don)} đơn` }))} />
        </section>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <section className="card overflow-hidden">
          <h2 className="p-4 pb-2 font-semibold">Cửa hàng</h2>
          <div className="max-h-120 overflow-auto">
            <table className="grid-table">
              <thead className="sticky top-0 bg-card">
                <tr><th>Cửa hàng</th><th className="num">Đơn</th><th className="num">Tỷ lệ hủy</th><th className="num">Doanh thu</th></tr>
              </thead>
              <tbody>
                {r.cua_hang.map((c) => (
                  <tr key={c.id}>
                    <td>{c.ten}</td>
                    <td data-label="Đơn" className="num">{num(c.so_don)}</td>
                    <td data-label="Tỷ lệ hủy" className="num">{percent(c.da_huy, c.so_don)}</td>
                    <td data-label="Doanh thu" className="num">{shortVnd(c.doanh_thu)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card overflow-hidden">
          <h2 className="p-4 pb-2 font-semibold">Sản phẩm bán chạy</h2>
          <div className="max-h-120 overflow-auto">
            <table className="grid-table">
              <thead className="sticky top-0 bg-card">
                <tr><th>Sản phẩm</th><th className="num">Đã bán</th><th className="num">Doanh thu</th></tr>
              </thead>
              <tbody>
                {r.san_pham.map((x) => (
                  <tr key={x.id}>
                    <td>{x.ten}</td>
                    <td data-label="Đã bán" className="num">{num(x.so_luong)}</td>
                    <td data-label="Doanh thu" className="num">{shortVnd(x.doanh_thu)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function ReportPage() {
  const { get, set } = useFilters();
  const tu = get("tu") || isoDay(29);
  const den = get("den") || isoDay();
  const { data, error, retry } = useLoad(`${tu}${den}`, () => api.get<Report>("/admin/report", { tu, den }));
  const kept = useKept(data);
  return (
    <>
      <PageHead title="Báo cáo" note="Doanh thu là tiền hàng trừ giảm giá của đơn đã giao, tính theo ngày đặt.">
        <button onClick={() => window.print()} className="btn">
          In
        </button>
        <button disabled={!data} onClick={() => data && exportAll(data)} className="btn">
          Tải CSV
        </button>
      </PageHead>
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        {RANGES.map(([name, span]) => {
          const [a, b] = span();
          const on = a === tu && b === den;
          return (
            <button key={name} aria-pressed={on} onClick={() => set({ tu: a, den: b })} className={`btn ${on ? "btn-brand" : ""}`}>
              {name}
            </button>
          );
        })}
        <span className="flex items-center gap-2 max-sm:w-full">
          <input type="date" aria-label="Từ ngày" value={tu} max={den} onChange={(e) => e.target.value && set({ tu: e.target.value, den })} className="field sm:w-36" />
          đến
          <input type="date" aria-label="Đến ngày" value={den} min={tu} onChange={(e) => e.target.value && set({ tu, den: e.target.value })} className="field sm:w-36" />
        </span>
      </div>
      {error ? <Failed message={error.message} onRetry={retry} /> : !kept ? <div className="skeleton h-120" /> : <div className={data ? "" : "opacity-60"}><Body r={kept} /></div>}
    </>
  );
}
