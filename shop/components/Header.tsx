"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import AccountMenu from "@/components/AccountMenu";
import CategoryMenu from "@/components/CategoryMenu";
import Icon from "@/components/Icon";
import Logo from "@/components/Logo";
import Photo from "@/components/Photo";
import { Price } from "@/components/ProductCard";
import SearchBox from "@/components/SearchBox";
import { signOut, useAccount } from "@/lib/account";
import { useCart } from "@/lib/cart";
import { useLiked } from "@/lib/saved";
import { ADMIN_URL, ASSISTANT_URL, SELLER_URL } from "@/lib/shop";
import { useDismiss } from "@/lib/use-load";

const LINKS: [string, string][] = [
  ["/tim-kiem?sale=1&sort=giam_gia", "Đang giảm giá"],
  ["/tim-kiem?mall=1", "Chợ Mây Mall"],
  ["/tim-kiem?sort=moi", "Hàng mới về"],
  ["/tim-kiem?category=10", "Máy tính"],
  ["/tim-kiem?category=2", "Thời trang nữ"],
  ["/tim-kiem?category=4", "Nhà cửa"],
  ["/tim-kiem?category=9", "Thể thao"],
];

const badge = "absolute -top-0.5 -right-1 min-w-5 rounded-full bg-sun px-1 text-center text-xs leading-5 font-bold text-ink tabular-nums";

function CartButton() {
  const items = useCart();
  const count = items.reduce((n, i) => n + i.so_luong, 0);
  return (
    <div className="group relative">
      <Link href="/gio-hang" aria-label={`Giỏ hàng, ${count} sản phẩm`} className="relative grid size-11 place-items-center">
        <Icon name="cart" size={26} />
        {count > 0 && <span className={badge}>{count > 99 ? "99+" : count}</span>}
      </Link>
      <div className="invisible absolute top-full right-0 z-40 w-90 rounded-lg border border-line bg-card text-sm text-ink opacity-0 shadow-xl transition-opacity group-hover:visible group-hover:opacity-100 max-lg:hidden">
        {items.length === 0 ? (
          <p className="px-5 py-8 text-center text-muted">Giỏ hàng đang trống</p>
        ) : (
          <>
            <ul className="p-2">
              {items.slice(-4).reverse().map((i) => (
                <li key={i.id}>
                  <Link href={`/san-pham?id=${i.id}`} className="flex items-center gap-3 rounded-md p-2 hover:bg-paper">
                    <Photo src={i.anh} name={i.ten} id={i.id} decorative className="size-12 shrink-0 rounded border border-line p-0.5" />
                    <span className="line-clamp-2 flex-1 leading-5">{i.ten}</span>
                    <span className="shrink-0 text-right">
                      <Price value={i.gia} className="block" />
                      <span className="text-xs text-muted">x{i.so_luong}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-line p-3 pl-4">
              <span className="text-muted">{items.length > 4 ? `Còn ${items.length - 4} món khác` : `${count} món trong giỏ`}</span>
              <Link href="/gio-hang" className="btn btn-brand">
                Xem giỏ hàng
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Header() {
  const { status, account } = useAccount();
  const liked = useLiked().length;
  const path = usePathname();
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const menu = menuAt === path;
  const box = useDismiss<HTMLDivElement>(menu, () => setMenuAt(null));
  const staff = account?.role === "admin" || account?.role === "quan_ly";
  // Người mua đã đăng nhập chỉ cần mua sắm: dải trên cùng không hiện lối vào bán hàng và trợ lý dữ liệu.
  const buyer = account?.role === "khach_hang";

  return (
    // Hàng trên cùng trôi đi khi cuộn, ô tìm kiếm và giỏ hàng ở lại.
    <header className="sticky -top-8 z-30">
      <div className="bg-brand text-white [&_:focus-visible]:outline-white">
        <div className="wrap flex h-8 items-center gap-5 text-[0.8125rem]">
          {staff ? (
            <a href={ADMIN_URL} className="font-semibold hover:underline">
              Trang quản trị
            </a>
          ) : buyer ? null : (
            <Link href={SELLER_URL} className="flex items-center gap-1.5 font-semibold hover:underline">
              <Icon name="store" size={15} /> Kênh người bán
            </Link>
          )}
          {!buyer && (
            <a href={ASSISTANT_URL} className="hover:underline max-sm:hidden">
              Trợ lý hỏi dữ liệu
            </a>
          )}
          <span className="flex-1" />
          {account ? (
            <AccountMenu a={account} />
          ) : status === "guest" ? (
            <span className="flex items-center gap-4 font-semibold">
              <Link href="/dang-ky" className="hover:underline">
                Đăng ký
              </Link>
              <Link href="/dang-nhap" className="hover:underline">
                Đăng nhập
              </Link>
            </span>
          ) : status === "error" ? (
            <button onClick={() => void signOut()} className="font-semibold">
              Đăng xuất
            </button>
          ) : null}
        </div>
        <div className="wrap flex items-center gap-3 py-2.5 sm:gap-8">
          <Link href="/" className="flex shrink-0 items-center gap-2 font-logo text-[1.75rem] leading-none font-bold" aria-label="Chợ Mây, trang chủ">
            <Logo />
            <span className="pt-1 max-sm:hidden">Chợ Mây</span>
          </Link>
          <SearchBox />
          <div className="flex shrink-0 sm:gap-2">
            <Link href="/yeu-thich" aria-label={`Đã thích, ${liked} sản phẩm`} className="relative grid size-11 place-items-center max-sm:hidden">
              <Icon name="heart" size={25} />
              {liked > 0 && <span className={badge}>{liked}</span>}
            </Link>
            <CartButton />
          </div>
        </div>
      </div>
      <div className="border-b border-line bg-card max-lg:hidden">
        <div ref={box} className="wrap relative flex h-11 items-center gap-7">
          <button
            onClick={() => setMenuAt(menu ? null : path)}
            aria-expanded={menu}
            className="flex h-full w-58 shrink-0 items-center gap-2.5 pl-4 font-semibold hover:text-brand"
          >
            <Icon name={menu ? "close" : "menu"} size={18} /> Danh mục sản phẩm
          </button>
          {LINKS.map(([href, label], i) => (
            <Link key={href} href={href} className={`whitespace-nowrap hover:text-brand ${i === 0 ? "font-semibold text-brand" : ""}`}>
              {label}
            </Link>
          ))}
          {menu && (
            <div onClick={(e) => (e.target as HTMLElement).closest("a") && setMenuAt(null)} className="absolute top-full z-40">
              <CategoryMenu className="w-58 rounded-lg shadow-xl" />
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
