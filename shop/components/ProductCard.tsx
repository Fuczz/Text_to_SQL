"use client";

import Link from "next/link";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import { toast } from "@/components/Toast";
import { addToCart } from "@/lib/cart";
import { toggleLiked, useLiked } from "@/lib/saved";
import { useConfig } from "@/lib/config";
import { discountPercent, formatSold, formatVnd, type Product } from "@/lib/shop";

export function Stars({ value, size = 13 }: { value: number; size?: number }) {
  const row = (fill: string) => (
    <span className="flex">
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" fill={fill} aria-hidden className="shrink-0">
          <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
        </svg>
      ))}
    </span>
  );
  return (
    <span className="relative inline-flex shrink-0" role="img" aria-label={`${value.toLocaleString("vi-VN")} trên 5 sao`}>
      {row("#d8ddd8")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(value / 5) * 100}%` }}>
        {row("var(--star)")}
      </span>
    </span>
  );
}

export function MallBadge() {
  return <span className="rounded bg-brand px-1.5 py-0.5 text-[0.6875rem] leading-none font-bold text-white">Mall</span>;
}

export function Price({ value, className = "" }: { value: number; className?: string }) {
  return <span className={`font-bold tabular-nums ${className}`}>{formatVnd(value)}</span>;
}

export function DiscountTag({ percent }: { percent: number }) {
  return <span className="rounded bg-sun px-1.5 py-1 text-xs leading-none font-bold text-ink">-{percent}%</span>;
}

export function LikeButton({ id, name, className = "" }: { id: number; name: string; className?: string }) {
  const on = useLiked().includes(id);
  return (
    <button
      aria-pressed={on}
      aria-label={`Thích ${name}`}
      onClick={() => (toggleLiked(id) ? toast("Đã lưu vào mục Đã thích", ["/yeu-thich", "Xem"]) : toast("Đã bỏ khỏi mục Đã thích"))}
      className={`grid place-items-center ${on ? "text-brand" : "text-muted hover:text-brand"} ${className}`}
    >
      <Icon name="heart" size={19} className={on ? "fill-brand" : ""} />
    </button>
  );
}

/** `note`: một dòng nhỏ nói vì sao món này hiện ở đây (gợi ý, mua lại). */
export default function ProductCard({ p, rank, note }: { p: Product; rank?: number; note?: string }) {
  const freeFrom = useConfig().mien_phi_giao_tu;
  const off = discountPercent(p);
  return (
    <article className="card group relative flex min-w-0 flex-col overflow-hidden transition-shadow hover:shadow-lg focus-within:shadow-lg">
      <div className="photo-tile relative">
        <Photo src={p.anh} name={p.ten_san_pham} id={p.id} decorative className={`aspect-square w-full p-3 ${p.ton_kho ? "" : "opacity-45"}`} />
        {p.ton_kho === 0 && <span className="absolute inset-x-0 bottom-0 bg-ink/75 py-1.5 text-center text-xs font-semibold text-white">Tạm hết hàng</span>}
        {rank && <span className="absolute top-0 left-3 rounded-b bg-brand px-2 pt-1.5 pb-1 text-sm leading-none font-bold text-white tabular-nums">{rank}</span>}
      </div>
      <div className="flex flex-1 flex-col px-3 pt-2 pb-3">
        {note && (
          <p className="mb-1 flex min-w-0 items-center gap-1 text-xs leading-4 text-brand">
            <Icon name="spark" size={12} className="shrink-0" />
            <span className="truncate" title={note}>
              {note}
            </span>
          </p>
        )}
        <h3 className="line-clamp-2 min-h-10 leading-5">
          <Link href={`/san-pham?id=${p.id}`} className="after:absolute after:inset-0">
            {p.loai_cua_hang === "Mall" && (
              <span className="mr-1.5 align-[1px]">
                <MallBadge />
              </span>
            )}
            {p.ten_san_pham}
          </Link>
        </h3>
        <p className="mt-2 flex min-h-6 flex-wrap items-center gap-x-2">
          <Price value={p.gia_niem_yet} className={`text-base ${off ? "text-price" : ""}`} />
          {off > 0 && <DiscountTag percent={off} />}
        </p>
        <p className="min-h-5 text-xs leading-5 text-muted tabular-nums">{p.gia_goc && <s>{formatVnd(p.gia_goc)}</s>}</p>
        <div className="mt-auto flex items-end justify-between gap-1">
          <div className="min-w-0 text-xs leading-5 text-muted">
            <p className="flex items-center gap-1 whitespace-nowrap tabular-nums">
              {p.so_sao_tb !== null && (
                <span className="flex items-center gap-0.5 font-semibold text-ink" aria-label={`${p.so_sao_tb} sao`}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="var(--star)" aria-hidden>
                    <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
                  </svg>
                  {p.so_sao_tb.toLocaleString("vi-VN", { minimumFractionDigits: 1 })}
                </span>
              )}
              <span>Đã bán {formatSold(p.da_ban)}</span>
            </p>
            <p className={`truncate ${p.gia_niem_yet >= freeFrom ? "text-fresh" : ""}`}>{p.gia_niem_yet >= freeFrom ? "Miễn phí giao" : p.tinh_thanh}</p>
          </div>
          {p.ton_kho > 0 && (
            <button
              onClick={() => {
                addToCart(p, 1);
                toast("Đã thêm vào giỏ hàng", ["/gio-hang", "Xem giỏ"]);
              }}
              aria-label={`Thêm ${p.ten_san_pham} vào giỏ`}
              className="relative z-10 -mr-1 -mb-1 grid size-10 shrink-0 place-items-center rounded-md text-brand hover:bg-brand hover:text-white"
            >
              <Icon name="cart" size={19} />
            </button>
          )}
        </div>
      </div>
      <LikeButton
        id={p.id}
        name={p.ten_san_pham}
        className="absolute top-1.5 right-1.5 z-10 size-9 rounded-full bg-white/90 transition-opacity aria-[pressed=false]:opacity-0 group-focus-within:opacity-100! group-hover:opacity-100! [@media(hover:none)]:opacity-100!"
      />
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="card overflow-hidden">
      <div className="skeleton aspect-square rounded-none!" />
      <div className="space-y-2.5 p-3 pb-12">
        <div className="skeleton h-4" />
        <div className="skeleton h-4 w-2/3" />
        <div className="skeleton h-5 w-1/2" />
      </div>
    </div>
  );
}

export function Failed({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
      <p role="alert" className="text-price">
        {message}
      </p>
      {onRetry && (
        <button onClick={onRetry} className="btn">
          Thử lại
        </button>
      )}
    </div>
  );
}
