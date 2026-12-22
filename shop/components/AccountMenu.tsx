"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Icon from "@/components/Icon";
import { signOut } from "@/lib/account";
import { ADMIN_URL, ROLE_LABEL, SELLER_URL, type Account } from "@/lib/shop";
import { useDismiss } from "@/lib/use-load";

function menuFor(a: Account): [string, string][] {
  const items: [string, string][] = [["/tai-khoan", "Tài khoản của tôi"]];
  if (a.role === "khach_hang" || a.role === "nguoi_ban") items.push(["/don-hang", "Đơn mua"]);
  items.push(["/yeu-thich", "Đã thích"]);
  if (a.role === "nguoi_ban") items.push([SELLER_URL, "Kênh người bán"]);
  // Dải trên cùng không còn lối vào bán hàng cho người mua: để lối mở cửa hàng ở đây.
  if (a.role === "khach_hang") items.push(["/mo-cua-hang", "Mở cửa hàng"]);
  if (a.role === "quan_ly" || a.role === "admin") items.push([ADMIN_URL, "Trang quản trị"]);
  return items;
}

export default function AccountMenu({ a }: { a: Account }) {
  const path = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path; // sang trang khác là tự đóng
  const box = useDismiss<HTMLDivElement>(open, () => setOpenAt(null));
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpenAt(open ? null : path)} aria-expanded={open} className="flex min-h-8 items-center gap-1.5 font-semibold">
        <Icon name="user" size={16} />
        <span className="max-w-36 truncate">{a.full_name || a.email}</span>
        <Icon name="down" size={13} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-1 w-60 overflow-hidden rounded-lg border border-line bg-card pb-1 text-sm text-ink shadow-xl">
          <p className="border-b border-line bg-paper px-4 py-3 text-xs text-muted">
            <span className="block truncate">{a.email}</span>
            <span className="font-semibold text-ink">{ROLE_LABEL[a.role]}</span>
          </p>
          {menuFor(a).map(([href, label]) => (
            <Link key={href} href={href} className="block px-4 py-2.5 hover:bg-paper">
              {label}
            </Link>
          ))}
          <button onClick={() => void signOut()} className="mt-1 block w-full border-t border-line px-4 pt-3 pb-2.5 text-left hover:bg-paper">
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}
