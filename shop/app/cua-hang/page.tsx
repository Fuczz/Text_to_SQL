"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Catalog from "@/components/Catalog";
import ChatButton from "@/components/ChatButton";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import { Failed, MallBadge } from "@/components/ProductCard";
import { formatSold, getProducts, getStore } from "@/lib/shop";
import { useLoad, useTitle } from "@/lib/use-load";

const MONTH = new Intl.DateTimeFormat("vi-VN", { month: "numeric", year: "numeric" });
const NUM = new Intl.NumberFormat("vi-VN");

export default function StorePage() {
  const id = Number(useSearchParams().get("id"));
  const { data: s, error, retry } = useLoad(`store${id}`, () => getStore(id));
  const { data: top } = useLoad(`storetop${id}`, () => getProducts({ store: id, page_size: 6 }));
  useTitle(s?.ten_cua_hang);
  if (error) return <Failed message={error.message} onRetry={retry} />;

  const facts: [string, string][] = s
    ? [
        ["Sản phẩm", NUM.format(s.so_san_pham)],
        ["Đã bán", formatSold(s.da_ban)],
        ["Điểm đánh giá", s.so_sao_tb ? `${s.so_sao_tb.toLocaleString("vi-VN")} / 5` : "Chưa có"],
        ["Lượt đánh giá", NUM.format(s.so_danh_gia)],
      ]
    : [];

  return (
    <>
      {s ? (
        <section className="card mb-5 overflow-hidden">
          <div aria-hidden className="grid h-36 grid-cols-4 gap-px bg-line sm:h-44 sm:grid-cols-6">
            {(top?.items ?? []).map((p, i) => (
              <Photo key={p.id} src={p.anh} name="" id={p.id} decorative className={`h-36 w-full p-4 sm:h-44 ${i > 3 ? "max-sm:hidden" : ""}`} />
            ))}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 border-t border-line p-5 sm:px-6">
            <div className="max-w-2xl">
              {s.anh_dai_dien && <Photo src={s.anh_dai_dien} name="" id={id} decorative className="mb-3 size-18 rounded-full border border-line" />}
              <h1 className="flex items-center gap-2.5 text-2xl leading-8 font-bold">
                {s.ten_cua_hang} {s.loai === "Mall" && <MallBadge />}
              </h1>
              <p className="text-muted">
                {s.tinh_thanh}, mở từ {MONTH.format(new Date(s.ngay_tham_gia))}
              </p>
              {s.gioi_thieu && <p className="mt-2 leading-6 break-words">{s.gioi_thieu}</p>}
              {s.trang_thai === "Tạm nghỉ" && <p className="mt-2 font-semibold text-price">Cửa hàng đang tạm nghỉ, chưa nhận đơn mới.</p>}
              <ChatButton target={{ store: id }} className="btn btn-brand mt-3">
                <Icon name="chat" size={18} /> Chat với shop
              </ChatButton>
            </div>
            <dl className="flex flex-wrap gap-x-9 gap-y-3">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="text-lg leading-7 font-bold whitespace-nowrap tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ) : (
        <div className="skeleton mb-5 h-64" />
      )}
      <Suspense>
        <Catalog store={id} />
      </Suspense>
    </>
  );
}
