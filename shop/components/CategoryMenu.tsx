"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import { Price } from "@/components/ProductCard";
import { getCategories, getProducts } from "@/lib/shop";
import { useKept, useLoad } from "@/lib/use-load";

function Flyout({ id, name }: { id: number; name: string }) {
  const { data } = useLoad(`menu${id}`, () => getProducts({ category: id, page_size: 4 }));
  const best = useKept(data);
  return (
    <div className="min-w-0 flex-1">
      <p className="mb-3 font-semibold">Bán chạy ở {name}</p>
      <ul className="grid grid-cols-4 gap-4" aria-busy={!data}>
        {(best?.items ?? []).map((p) => (
          <li key={p.id}>
            <Link href={`/san-pham?id=${p.id}`} className="group block text-[0.8125rem] leading-4.5">
              <span className="photo-tile block rounded-md border border-line">
                <Photo src={p.anh} name={p.ten_san_pham} id={p.id} decorative className="aspect-square w-full p-2" />
              </span>
              <span className="mt-2 line-clamp-2 group-hover:text-brand">{p.ten_san_pham}</span>
              <Price value={p.gia_niem_yet} className="mt-0.5 block" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Danh mục kiểu bảng xổ: rê chuột hoặc Tab vào một ngành hàng để xem danh mục con và món bán chạy. */
export default function CategoryMenu({ className = "" }: { className?: string }) {
  const { data: cats } = useLoad("cats", getCategories);
  const [at, setAt] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const on = cats?.find((c) => c.id === at);
  // Chờ một nhịp ngắn để đưa chuột chéo sang bảng bên phải không làm nhảy sang ngành khác.
  const aim = (id: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAt(id), at === null ? 60 : 160);
  };
  return (
    <div
      className={`relative ${className}`}
      onMouseLeave={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setAt(null), 120);
      }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setAt(null)}
      onKeyDown={(e) => e.key === "Escape" && setAt(null)}
    >
      <nav aria-label="Ngành hàng" className="h-full rounded-lg bg-card py-2">
        {(cats ?? []).map((c) => (
          <Link
            key={c.id}
            href={`/tim-kiem?category=${c.id}`}
            onMouseEnter={() => aim(c.id)}
            onFocus={() => setAt(c.id)}
            className={`flex min-h-8.5 items-center justify-between gap-2 px-4 ${at === c.id ? "bg-brand-soft font-semibold text-brand-deep" : ""}`}
          >
            {c.ten_danh_muc}
            <Icon name="right" size={13} className={at === c.id ? "" : "text-[#b5afac]"} />
          </Link>
        ))}
        {!cats && Array.from({ length: 12 }, (_, i) => <div key={i} className="skeleton mx-4 my-2.5 h-4" />)}
      </nav>
      {on && (
        <div
          onMouseEnter={() => clearTimeout(timer.current)}
          className="absolute top-0 left-full z-30 ml-1 flex min-h-full w-[min(54rem,calc(100vw-18rem))] gap-8 rounded-lg bg-card p-6 shadow-xl"
        >
          <ul className="w-44 shrink-0 space-y-0.5">
            <li className="mb-2 font-semibold">{on.ten_danh_muc}</li>
            {on.con?.map((x) => (
              <li key={x.id}>
                <Link href={`/tim-kiem?category=${x.id}`} className="block py-1.5 hover:text-brand">
                  {x.ten_danh_muc}
                </Link>
              </li>
            ))}
          </ul>
          <Flyout id={on.id} name={on.ten_danh_muc} />
        </div>
      )}
    </div>
  );
}
