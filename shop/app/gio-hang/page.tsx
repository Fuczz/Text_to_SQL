"use client";

import Link from "next/link";
import ForYou from "@/components/ForYou";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import { Price } from "@/components/ProductCard";
import Quantity from "@/components/Quantity";
import { groupByStore, removeFromCart, setQuantity, useCart } from "@/lib/cart";
import { useConfig } from "@/lib/config";
import { formatVnd } from "@/lib/shop";

const COLS = "md:grid md:grid-cols-[1fr_8rem_9rem_8rem_3rem] md:items-center md:gap-3";

export default function CartPage() {
  const freeFrom = useConfig().mien_phi_giao_tu;
  const items = useCart();
  const total = items.reduce((s, i) => s + i.gia * i.so_luong, 0);
  const count = items.reduce((s, i) => s + i.so_luong, 0);

  if (items.length === 0)
    return (
      <>
        <div className="card px-5 py-20 text-center">
          <h1 className="sr-only">Giỏ hàng</h1>
          <Icon name="cart" size={60} className="mx-auto text-brand" />
          <p className="mt-3 text-lg font-semibold">Giỏ hàng đang trống</p>
          <Link href="/" className="btn btn-brand mt-4 min-w-44">
            Mua sắm ngay
          </Link>
        </div>
        <ForYou title="Gợi ý cho bạn" size={12} />
      </>
    );

  return (
    <>
      <h1 className="mb-3 text-xl font-semibold">Giỏ hàng</h1>
      <div className={`card hidden px-5 py-3.5 text-muted ${COLS}`}>
        <span>Sản phẩm</span>
        <span className="text-right">Đơn giá</span>
        <span className="text-center">Số lượng</span>
        <span className="text-right">Số tiền</span>
        <span />
      </div>
      {groupByStore(items).map(([id, list]) => {
        const sum = list.reduce((s, i) => s + i.gia * i.so_luong, 0);
        return (
          <section key={id} className="card mt-3">
            <Link href={`/cua-hang?id=${id}`} className="flex items-center gap-2 border-b border-line px-4 py-3 font-semibold hover:text-brand md:px-5">
              <Icon name="store" size={17} /> {list[0].cua_hang}
            </Link>
            <ul className="divide-y divide-line">
              {list.map((i) => (
                <li key={i.id} className={`p-4 md:px-5 ${COLS}`}>
                  <div className="flex min-w-0 gap-3">
                    <Photo src={i.anh} name={i.ten} id={i.id} decorative className="size-20 shrink-0 border border-line p-1" />
                    <div className="min-w-0">
                      <Link href={`/san-pham?id=${i.id}`} className="line-clamp-2 hover:text-brand">
                        {i.ten}
                      </Link>
                      <Price value={i.gia} className="mt-1 block md:hidden" />
                    </div>
                  </div>
                  <span className="hidden text-right tabular-nums md:block">{formatVnd(i.gia)}</span>
                  <div className="mt-2 flex items-center justify-between pl-23 md:contents">
                    <div className="md:text-center">
                      <Quantity value={i.so_luong} max={Math.min(99, i.ton_kho)} onChange={(n) => setQuantity(i.id, n)} />
                    </div>
                    <Price value={i.gia * i.so_luong} className="hidden text-right md:block" />
                    <button
                      onClick={() => removeFromCart(i.id)}
                      aria-label={`Xóa ${i.ten}`}
                      className="grid size-10 place-items-center rounded-sm text-muted hover:bg-price-soft hover:text-price"
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="flex items-center gap-2 border-t border-line px-4 py-3 text-fresh md:px-5">
              <Icon name="truck" size={18} />
              {sum >= freeFrom ? "Cửa hàng này đã được miễn phí giao" : `Mua thêm ${formatVnd(freeFrom - sum)} để được miễn phí giao`}
            </p>
          </section>
        );
      })}
      <div className="card sticky bottom-0 z-10 mt-3 flex items-center justify-end gap-4 border-t border-line p-4 shadow-[0_-4px_12px_rgb(0_0_0/0.06)] md:px-5">
        <p className="text-right">
          <span className="max-sm:block">Tổng tiền hàng ({count} món): </span>
          <Price value={total} className="text-xl" />
        </p>
        <Link href="/thanh-toan" className="btn btn-brand min-w-32 sm:min-w-44">
          Mua hàng
        </Link>
      </div>
      <ForYou title="Mua kèm cho đủ đơn" size={12} more={false} />
    </>
  );
}
