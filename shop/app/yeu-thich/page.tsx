"use client";

import Link from "next/link";
import ForYou from "@/components/ForYou";
import ProductCard, { ProductCardSkeleton } from "@/components/ProductCard";
import { GRID, RecentlySeen, useProductsById } from "@/components/Shelf";
import { useLiked } from "@/lib/saved";

export default function LikedPage() {
  const ids = useLiked();
  const items = useProductsById(ids);
  return (
    <>
      <h1 className="mb-4 text-[1.375rem] font-bold">Đã thích</h1>
      {ids.length === 0 ? (
        <div className="card px-5 py-16 text-center">
          <p className="text-lg font-semibold">Bạn chưa lưu món nào</p>
          <p className="mt-1 text-muted">Bấm hình trái tim ở sản phẩm để lưu lại xem sau.</p>
          <Link href="/tim-kiem" className="btn btn-brand mt-5">
            Xem sản phẩm
          </Link>
        </div>
      ) : (
        <div className={GRID}>{items ? items.map((p) => <ProductCard key={p.id} p={p} />) : ids.slice(0, 12).map((id) => <ProductCardSkeleton key={id} />)}</div>
      )}
      <RecentlySeen />
      <ForYou title="Giống gu của bạn" size={12} />
    </>
  );
}
