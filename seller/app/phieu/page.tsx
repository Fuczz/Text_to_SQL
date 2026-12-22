"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Gate from "@/components/Gate";
import { Failed } from "@/components/Basics";
import { moment } from "@/components/seller/common";
import { formatVnd, getSellerOrder, getStoreSettings } from "@/lib/shop";
import { useLoad, useTitle } from "@/lib/use-load";

/** Phiếu giao hàng, mỗi đơn một trang giấy. Mở từ nút In phiếu giao ở mục Đơn hàng. */
function Slips() {
  const ids = [...new Set((useSearchParams().get("don") ?? "").split(",").map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
  useTitle("Phiếu giao hàng");
  const { data, error, retry } = useLoad(`phieu${ids}`, () => Promise.all([getStoreSettings(), Promise.all(ids.map(getSellerOrder))]));
  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!data) return <div className="skeleton h-96" />;
  const [store, orders] = data;
  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-4 print:hidden">
        <h1 className="text-xl font-bold">{orders.length} phiếu giao hàng</h1>
        <button onClick={() => window.print()} disabled={orders.length === 0} className="btn btn-brand">
          In
        </button>
      </div>
      <div className="space-y-5">
        {orders.map((o) => (
          <article key={o.id} className="border border-ink bg-white p-5 text-black print:break-after-page print:border-0 print:p-0">
            <header className="flex justify-between gap-4 border-b-2 border-black pb-3">
              <div>
                <p className="text-lg font-bold">{store.ten_cua_hang}</p>
                <p>Gửi từ {store.tinh_thanh}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold">{o.ma_don}</p>
                <p>Đặt lúc {moment(o.ngay_dat)}</p>
                {o.don_vi_van_chuyen && <p>{o.don_vi_van_chuyen}</p>}
              </div>
            </header>
            <section className="border-b border-black py-3">
              <p className="text-base font-bold">
                {o.nguoi_nhan}
                {o.so_dien_thoai && `, ${o.so_dien_thoai}`}
              </p>
              <p className="text-base">{o.dia_chi ?? o.tinh_thanh_giao}</p>
            </section>
            <table className="my-3 w-full [&_td]:py-1 [&_th]:py-1">
              <thead>
                <tr className="text-left">
                  <th>Sản phẩm</th>
                  <th className="text-right">Số lượng</th>
                </tr>
              </thead>
              <tbody>
                {o.san_pham.map((i) => (
                  <tr key={i.san_pham_id}>
                    <td>
                      {i.ma_sp} {i.ten_san_pham}
                    </td>
                    <td className="text-right">{i.so_luong}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="flex justify-between border-t-2 border-black pt-3 text-lg font-bold">
              <span>Thu của người nhận</span>
              <span>{formatVnd(o.phuong_thuc_thanh_toan === "COD" && o.trang_thai !== "Đã giao" ? o.tong_thanh_toan : 0)}</span>
            </p>
          </article>
        ))}
      </div>
    </>
  );
}

export default function SlipPage() {
  return (
    <div className="mx-auto w-full max-w-160 p-5 print:max-w-none print:p-0">
      <Suspense>
        <Gate roles={["nguoi_ban"]} what="in phiếu giao hàng">
          {() => <Slips />}
        </Gate>
      </Suspense>
    </div>
  );
}
