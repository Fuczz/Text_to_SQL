"use client";

import Link from "next/link";
import { Columns, RankBars, Stat } from "@/components/Charts";
import { useWork } from "@/components/Shell";
import { Failed, PageHead } from "@/components/Ui";
import { api, isoDay, num, percent, shortVnd, type Overview, type Todo } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

const JOBS: { key: keyof Todo; label: string; href: string }[] = [
  { key: "cskh_cho", label: "Khách đang chờ nhân viên chăm sóc", href: "/ho-tro" },
  { key: "qua_han", label: "Đơn chờ cửa hàng xác nhận quá 2 ngày", href: "/don-hang?qua_han=true" },
  { key: "tra_hang_cho", label: "Yêu cầu trả hàng chưa xử lý", href: "/tra-hang?trang_thai=Chờ xử lý" },
  { key: "cho_duyet", label: "Đơn mở cửa hàng chờ duyệt", href: "/duyet-cua-hang" },
  { key: "danh_gia_xau", label: "Đánh giá 1 và 2 sao trong 7 ngày", href: "/danh-gia?so_sao=1" },
  { key: "cau_loi_24h", label: "Câu hỏi trợ lý AI bị lỗi trong 24 giờ", href: "/tro-ly?muc=nhat-ky&trang_thai=error" },
];

function Jobs() {
  const { todo } = useWork();
  return (
    <section className="card">
      <h2 className="border-b border-line px-4 py-3 font-semibold">Việc cần xử lý</h2>
      {!todo ? (
        <div className="p-4">
          <div className="skeleton h-40" />
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {JOBS.map((j) => (
            <li key={j.key}>
              <Link href={j.href} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 hover:bg-paper">
                <span>{j.label}</span>
                <span className={`min-w-8 text-right text-base font-semibold tabular-nums ${todo[j.key] ? "text-warn" : "text-muted"}`}>
                  {num(todo[j.key] ?? 0)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Home() {
  const { me } = useWork();
  const admin = me.role === "admin";
  const { data, error, retry } = useLoad("overview", () => api.get<Overview>("/manage/overview"));
  if (error) return <Failed message={error.message} onRetry={retry} />;
  const month = isoDay().slice(0, 7);
  const m = data?.theo_thang.find((x) => x.thang === month);
  const orders30 = data?.trang_thai.reduce((s, t) => s + t.so_don, 0) ?? 0;
  return (
    <>
      <PageHead title="Tổng quan" />
      {!data ? (
        <div aria-label="Đang tải" className="skeleton h-120" />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Doanh thu tháng này" value={shortVnd(m?.doanh_thu ?? 0)} />
            <Stat label="Đơn tháng này" value={num(m?.so_don ?? 0)} />
            <Stat label="Khách mua tháng này" value={num(m?.so_khach_mua ?? 0)} />
            <Stat label="Tỷ lệ hủy tháng này" value={percent(m?.so_don_huy ?? 0, m?.so_don ?? 0)} />
          </div>
          <div className={`grid items-start gap-4 ${admin ? "xl:grid-cols-[1fr_24rem]" : ""}`}>
            <section className="card p-4 xl:order-first">
              <h2 className="mb-5 font-semibold">Doanh thu theo tháng</h2>
              <Columns
                data={data.theo_thang.map((x) => ({ moc: x.thang, value: x.doanh_thu, note: `${num(x.so_don)} đơn` }))}
                format={shortVnd}
                empty="Chưa có doanh thu."
                partial={month}
              />
            </section>
            {admin && (
              <div className="max-xl:order-first">
                <Jobs />
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <section className="card p-4">
              <h2 className="font-semibold">Doanh thu theo ngành hàng</h2>
              <p className="mb-4 text-xs text-muted">Ba tháng gần nhất, trước giảm giá</p>
              <RankBars data={data.danh_muc.map((d) => ({ label: d.ten, value: d.doanh_thu, note: shortVnd(d.doanh_thu) }))} />
            </section>
            <div className="space-y-4">
              <section className="card p-4">
                <h2 className="font-semibold">Đơn 30 ngày qua</h2>
                <p className="mb-4 text-xs text-muted">{num(orders30)} đơn, chia theo trạng thái</p>
                <RankBars data={data.trang_thai.map((t) => ({ label: t.trang_thai, value: t.so_don, note: num(t.so_don) }))} />
              </section>
              <section className="card overflow-hidden">
                <h2 className="px-4 pt-4 font-semibold">Cửa hàng dẫn đầu</h2>
                <p className="mb-2 px-4 text-xs text-muted">Ba tháng gần nhất</p>
                <table className="grid-table">
                  <thead>
                    <tr>
                      <th>Cửa hàng</th>
                      <th className="num">Đơn</th>
                      <th className="num">Tỷ lệ hủy</th>
                      <th className="num">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.cua_hang.map((c) => (
                      <tr key={c.cua_hang_id}>
                        <td>
                          {admin ? (
                            <Link href={`/cua-hang?q=${encodeURIComponent(c.ten_cua_hang)}`} className="text-brand hover:underline">
                              {c.ten_cua_hang}
                            </Link>
                          ) : (
                            c.ten_cua_hang
                          )}
                        </td>
                        <td data-label="Đơn" className="num">
                          {num(c.so_don)}
                        </td>
                        <td data-label="Tỷ lệ hủy" className="num">
                          {percent(c.so_don_huy, c.so_don)}
                        </td>
                        <td data-label="Doanh thu" className="num font-medium">
                          {shortVnd(c.doanh_thu)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
