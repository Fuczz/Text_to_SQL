"use client";

import Link from "next/link";
import { useState } from "react";
import { AskBar } from "@/components/Assistant";
import { RevenueBars } from "@/components/Charts";
import Photo from "@/components/Photo";
import { NUM, QUESTIONS, type Section } from "@/components/seller/common";
import { formatVnd, shortVnd, type SellerSummary, SHOP_URL } from "@/lib/shop";

const thisMonth = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date());

export type Go = (s: Section, extra?: string) => void;

function Sales({ s }: { s: SellerSummary }) {
  const [by, setBy] = useState<"ngay" | "thang">("ngay");
  const change = s.doanh_thu_cung_ky ? (s.doanh_thu_thang / s.doanh_thu_cung_ky - 1) * 100 : null;
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-muted">Doanh thu tháng này</h2>
          <p className="text-[2rem] leading-10 font-bold tabular-nums">{formatVnd(s.doanh_thu_thang)}</p>
          {change !== null && (
            <p className="text-muted">
              <b className={change >= 0 ? "text-fresh" : "text-price"}>
                {change >= 0 ? "Tăng" : "Giảm"} {Math.abs(change).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
              </b>{" "}
              so với cùng số ngày của tháng trước
            </p>
          )}
        </div>
        <div role="group" aria-label="Khoảng thời gian" className="flex rounded-md bg-paper p-1">
          {(
            [
              ["ngay", "30 ngày"],
              ["thang", "12 tháng"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              aria-pressed={by === k}
              onClick={() => setBy(k)}
              className={`min-h-9 rounded px-3.5 ${by === k ? "bg-card font-semibold shadow-sm" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-6">
        {by === "thang" ? (
          <RevenueBars data={s.theo_thang.map((x) => ({ ...x, moc: x.thang }))} partial={thisMonth()} />
        ) : (
          <RevenueBars data={s.theo_ngay.map((x) => ({ ...x, moc: x.ngay }))} />
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        Tính đơn đã giao, sau giảm giá, theo ngày khách đặt.{by === "ngay" && " Đơn mới đặt chưa giao xong nên mấy ngày cuối thường thấp."}
      </p>
    </section>
  );
}

export default function Dashboard({ s, go, ask }: { s: SellerSummary; go: Go; ask: (q: string) => void }) {
  const todo: [string, number, boolean, () => void][] = [
    ["Đơn chờ xác nhận", s.cho_xac_nhan, s.cho_xac_nhan > 0, () => go("don-hang")],
    ["Đơn đang giao", s.dang_giao, false, () => go("don-hang", `&tt=${encodeURIComponent("Đang giao")}`)],
    ["Sản phẩm sắp hết", s.sap_het, s.sap_het > 0, () => go("san-pham", "&loc=sap_het")],
    ["Yêu cầu trả hàng", s.tra_hang_cho, s.tra_hang_cho > 0, () => go("tra-hang")],
    ["Đánh giá chưa trả lời", s.cho_tra_loi, false, () => go("danh-gia")],
    ["Sản phẩm đang bán", s.dang_ban, false, () => go("san-pham", "&loc=dang_ban")],
  ];
  return (
    <div className="space-y-4">
      {s.trang_thai === "Bị khóa" && (
        <p role="alert" className="rounded-md bg-price-soft px-4 py-3 text-brand-deep">
          <b>Cửa hàng đang bị sàn khóa.</b> Lý do: {s.ly_do_khoa}. Sản phẩm không hiện trên sàn, nhưng bạn vẫn cần xử lý các đơn đang chạy.
        </p>
      )}
      {s.trang_thai === "Tạm nghỉ" && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#fff6d8] px-4 py-3">
          Cửa hàng đang tạm nghỉ nên khách không thấy sản phẩm của bạn.
          <button onClick={() => go("cua-hang")} className="font-semibold text-brand hover:underline">
            Mở bán lại
          </button>
        </p>
      )}
      <section aria-label="Việc cần làm" className="card grid grid-cols-2 gap-px overflow-hidden bg-line! md:grid-cols-3 xl:grid-cols-6">
        {todo.map(([label, n, hot, open]) => (
          <button key={label} onClick={open} className="bg-card px-5 py-4 text-left hover:bg-[#fafafa]">
            <span className={`block text-[1.75rem] leading-9 font-bold tabular-nums ${hot ? "text-brand" : ""}`}>{NUM.format(n)}</span>
            <span className="text-muted">{label}</span>
          </button>
        ))}
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-4">
          <Sales s={s} />
          <AskBar ask={ask} placeholder="Hỏi về cửa hàng của bạn, ví dụ: tháng trước món nào bán chạy?" suggestions={QUESTIONS.slice(0, 3)} />
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
          <section className="card p-5">
            <h2 className="font-bold">Bán chạy 30 ngày qua</h2>
            {s.ban_chay.length === 0 && <p className="mt-2 text-muted">Chưa có đơn nào giao xong trong 30 ngày.</p>}
            <ol className="mt-3 space-y-3">
              {s.ban_chay.map((p) => (
                <li key={p.id}>
                  <Link href={`${SHOP_URL}/san-pham?id=${p.id}`} className="group flex items-center gap-3">
                    <Photo src={p.anh} name={p.ten_san_pham} id={p.id} decorative className="size-11 shrink-0 rounded border border-line p-0.5" />
                    <span className="line-clamp-2 min-w-0 flex-1 leading-5 group-hover:text-brand">{p.ten_san_pham}</span>
                    <span className="shrink-0 text-right">
                      <b className="block tabular-nums">{NUM.format(p.da_ban)} món</b>
                      <span className="text-xs text-muted">{shortVnd(p.doanh_thu)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          <section className="card p-5">
            <h2 className="font-bold">Cần nhập thêm</h2>
            {s.can_nhap.length === 0 ? (
              <p className="mt-2 text-muted">Mọi sản phẩm đều còn từ 10 món trở lên.</p>
            ) : (
              <>
                <ul className="mt-3 space-y-3">
                  {s.can_nhap.map((p) => (
                    <li key={p.id} className="flex items-center gap-3">
                      <Photo src={p.anh} name={p.ten_san_pham} id={p.id} decorative className="size-11 shrink-0 rounded border border-line p-0.5" />
                      <span className="line-clamp-2 min-w-0 flex-1 leading-5">{p.ten_san_pham}</span>
                      <b className="shrink-0 text-brand">{p.ton_kho ? `Còn ${p.ton_kho}` : "Hết hàng"}</b>
                    </li>
                  ))}
                </ul>
                <button onClick={() => go("san-pham", "&loc=sap_het")} className="btn mt-4 w-full">
                  Cập nhật tồn kho
                </button>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
