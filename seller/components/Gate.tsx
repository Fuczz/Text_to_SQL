"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Failed } from "@/components/Basics";
import { refreshAccount, useAccount } from "@/lib/account";
import { ROLE_LABEL, SHOP_URL, type Account, type Role } from "@/lib/shop";

/** Chỉ để giao diện gọn: hiện trang cho đúng vai trò. Quyền thật do backend kiểm tra ở từng API. */
export default function Gate({ roles, what, children }: { roles?: Role[]; what: string; children: (a: Account) => ReactNode }) {
  const { status, account, message } = useAccount();
  const path = usePathname();
  if (status === "error") return <Failed message={`Không tải được tài khoản: ${message}`} onRetry={() => void refreshAccount()} />;
  if (status === "guest")
    return (
      <div className="card px-5 py-16 text-center">
        <p className="text-lg font-semibold">Đăng nhập để {what}</p>
        <div className="mt-4 flex justify-center gap-2.5">
          <Link href={`${SHOP_URL}/dang-ky`} className="btn">
            Đăng ký
          </Link>
          <Link href={`/dang-nhap?next=${path}`} className="btn btn-brand">
            Đăng nhập
          </Link>
        </div>
      </div>
    );
  if (!account) return <div aria-label="Đang tải" className="skeleton h-72" />;
  if (roles && !roles.includes(account.role))
    return (
      <div className="card px-5 py-16 text-center">
        <p className="text-lg font-semibold">Tài khoản này không {what} được</p>
        <p className="mt-1 text-muted">
          Bạn đang dùng tài khoản {ROLE_LABEL[account.role]}. Trang này dành cho {roles.map((r) => ROLE_LABEL[r]).join(", ")}.
        </p>
        <Link href="/" className="btn mt-4">
          Về trang chủ
        </Link>
      </div>
    );
  return children(account);
}
