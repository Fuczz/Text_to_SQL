"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import ChatDock from "@/components/ChatDock";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Icon from "@/components/Icon";
import { useAccount } from "@/lib/account";
import { useCart } from "@/lib/cart";
import { SELLER_URL } from "@/lib/shop";

/** Trang có thanh mua riêng ở đáy thì không hiện thanh điều hướng của điện thoại. */
const OWN_BAR = ["/gio-hang", "/thanh-toan", "/san-pham"];
const under = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));

function Tabs({ path }: { path: string }) {
  const count = useCart().reduce((n, i) => n + i.so_luong, 0);
  const seller = useAccount().account?.role === "nguoi_ban";
  const tabs = [
    ["/", "home", "Trang chủ"],
    ["/tim-kiem", "menu", "Danh mục"],
    seller ? ([SELLER_URL, "store", "Bán hàng"] as const) : (["/don-hang", "box", "Đơn mua"] as const),
    ["/gio-hang", "cart", "Giỏ hàng"],
    ["/tai-khoan", "user", "Tôi"],
  ] as const;
  return (
    <nav
      aria-label="Điều hướng nhanh"
      className="sticky bottom-0 z-20 grid grid-cols-5 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] text-xs md:hidden"
    >
      {tabs.map(([href, icon, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          className={`relative flex flex-col items-center gap-0.5 py-2 ${path === href ? "font-semibold text-brand" : "text-muted"}`}
        >
          <Icon name={icon} size={21} />
          {label}
          {icon === "cart" && count > 0 && (
            <span className="absolute top-1 left-1/2 ml-1.5 min-w-4.5 rounded-full bg-brand px-1 text-center text-[0.6875rem] leading-4.5 font-bold text-white">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Trang mua sắm có đầu trang và chân trang. Kênh người bán là web riêng (thư mục seller/). */
export default function Chrome({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <>
      <Header />
      <main className="wrap flex-1 pt-4 pb-14">{children}</main>
      <Footer />
      {!under(path, OWN_BAR) && <Tabs path={path} />}
      <ChatDock />
    </>
  );
}
