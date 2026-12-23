"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Glass from "@/components/Glass";
import MotionToggle from "@/components/MotionToggle";
import { getMockRole, setMockRole, USE_MOCK } from "@/lib/api";
import { MOCK_ROLE_CHANGE, useSession } from "@/lib/session";
import { ROLE_LABEL, type Me, type Role } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  roles?: Role[]; // bỏ trống = mọi vai trò
}

/** Menu theo vai trò. Ẩn menu chỉ để gọn giao diện; backend vẫn kiểm tra quyền ở từng API. */
export const NAV: NavItem[] = [
  { href: "/chat", label: "Hỏi đáp" },
  { href: "/guide", label: "Hỏi được gì" },
  { href: "/board", label: "Bảng của tôi" },
  { href: "/history", label: "Lịch sử" },
  { href: "/approvals", label: "Phê duyệt", roles: ["admin", "quan_ly"] },
  { href: "/admin/dashboard", label: "Tổng quan", roles: ["admin"] },
  { href: "/admin/logs", label: "Nhật ký", roles: ["admin"] },
  { href: "/admin/semantic", label: "Semantic Layer", roles: ["admin"] },
  { href: "/admin/examples", label: "Câu mẫu", roles: ["admin"] },
];

/** Web cửa hàng Chợ Mây là ứng dụng riêng (thư mục shop/), mở ở tab mới. */
const SHOP_URL = process.env.NEXT_PUBLIC_SHOP_URL ?? "http://localhost:3001";

function roleText(me: Me) {
  if (me.role === "nguoi_ban" && me.cua_hang_id !== null) return `${ROLE_LABEL[me.role]} · cửa hàng ${me.cua_hang_id}`;
  if (me.role === "khach_hang" && me.ma_kh) return `${ROLE_LABEL[me.role]} · ${me.ma_kh}`;
  return ROLE_LABEL[me.role];
}

function NavLinks({ items, className = "" }: { items: NavItem[]; className?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Chức năng" className={className}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={pathname.startsWith(item.href) ? "page" : undefined}
          className="nav-link shrink-0 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap"
        >
          {item.label}
        </Link>
      ))}
      <a
        href={SHOP_URL}
        target="_blank"
        rel="noreferrer"
        className="nav-link shrink-0 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap"
      >
        Chợ Mây ↗
      </a>
    </nav>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const { me, logout } = useSession();
  const items = NAV.filter((item) => !item.roles || item.roles.includes(me.role));
  const oneRow = items.length <= 4; // admin có nhiều mục: để menu thành hàng riêng

  return (
    <>
      <header className="sticky top-3 z-20 mx-auto mt-3 max-w-6xl px-3 sm:px-4">
        <Glass className="drop flex items-center gap-2 rounded-full py-2 pl-4 pr-2 sm:pl-5">
          <Link href="/chat" className="mr-1 font-semibold tracking-tight whitespace-nowrap sm:mr-2">
            Trợ lý<span className="hidden sm:inline"> hỏi dữ liệu</span>
          </Link>
          {oneRow && <NavLinks items={items} className="hidden items-center gap-1 xl:flex" />}
          <div className="ml-auto flex min-w-0 items-center gap-1.5 text-sm sm:gap-2">
            <span className="hidden text-muted sm:inline" title="Vai trò của bạn">
              {roleText(me)}
            </span>
            {USE_MOCK && (
              <span className="hidden text-xs text-warn md:inline">Dữ liệu giả:</span>
            )}
            {USE_MOCK && (
              <select
                aria-label="Vai trò thử (dữ liệu giả)"
                title="Dữ liệu giả: chọn vai trò để thử giao diện"
                defaultValue={getMockRole()}
                onChange={(e) => {
                  setMockRole(e.target.value as Role);
                  dispatchEvent(new Event(MOCK_ROLE_CHANGE));
                }}
                className="well w-24 min-w-0 rounded-full px-2.5 py-2 text-xs text-warn sm:w-auto sm:px-3"
              >
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            )}
            <MotionToggle />
            <button onClick={logout} className="btn rounded-full px-4 py-2.5 font-semibold whitespace-nowrap sm:px-5">
              Đăng xuất
            </button>
          </div>
        </Glass>
        <NavLinks items={items} className={`no-scrollbar mt-2 flex gap-1 overflow-x-auto px-1 py-1 ${oneRow ? "xl:hidden" : ""} rounded-full border border-line bg-solid/95`} />
      </header>
      {children}
    </>
  );
}

/** Trang chỉ dành cho một số vai trò: người khác thấy thông báo thay vì nội dung. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me } = useSession();
  if (roles.includes(me.role)) return children;
  return (
    <main className="mx-auto max-w-md px-4 pt-[12vh]">
      <Glass className="arrive space-y-4 rounded-[2rem] p-7">
        <h1 className="text-xl font-semibold">Bạn không có quyền xem trang này</h1>
        <p className="text-muted">
          Trang này dành cho vai trò {roles.map((r) => ROLE_LABEL[r]).join(", ")}. Vai trò của bạn: {roleText(me)}.
        </p>
        <Link href="/chat" className="btn btn-primary inline-block rounded-full px-5 py-2.5 font-semibold">
          Về trang hỏi đáp
        </Link>
      </Glass>
    </main>
  );
}
