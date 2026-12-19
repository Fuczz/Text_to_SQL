"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import Icon from "@/components/Icon";
import ProductCard from "@/components/ProductCard";
import { getProducts, type Product } from "@/lib/shop";
import { useSeen } from "@/lib/saved";
import { useKept, useLoad } from "@/lib/use-load";

export const GRID = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6";

export default function Shelf({ title, href, side, children }: { title: string; href?: string; side?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-3.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <h2 className="text-xl leading-7 font-bold sm:text-[1.375rem]">{title}</h2>
        {side}
        {href && (
          <Link href={href} className="flex shrink-0 items-center gap-1 py-1 font-semibold hover:text-brand">
            Xem tất cả <Icon name="right" size={14} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Tải sản phẩm theo danh sách mã, giữ đúng thứ tự mã. Món đã ngừng bán tự rơi khỏi danh sách. */
export function useProductsById(ids: number[]): Product[] | undefined {
  const { data } = useLoad(`ids${ids}`, async () => (ids.length ? (await getProducts({ ids: ids.join(","), page_size: 48 })).items : []));
  const kept = useKept(data);
  return kept && ids.flatMap((id) => kept.find((p) => p.id === id) ?? []);
}

export function RecentlySeen({ except }: { except?: number }) {
  const ids = useSeen().filter((id) => id !== except).slice(0, 6);
  const items = useProductsById(ids);
  if (!items || items.length < 2) return null;
  return (
    <Shelf title="Bạn vừa xem">
      <div className={GRID}>
        {items.map((p) => (
          <ProductCard key={p.id} p={p} />
        ))}
      </div>
    </Shelf>
  );
}
