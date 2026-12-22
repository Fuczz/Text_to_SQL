"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import AccountMenu from "@/components/AccountMenu";
import Icon from "@/components/Icon";
import Logo from "@/components/Logo";
import { useAccount } from "@/lib/account";
import { SHOP_URL } from "@/lib/shop";

/** Mục đang mở nằm trên URL (?muc=) nên bấm Back hay tải lại trang đều đúng chỗ. */
export function useSection<T extends string>(all: readonly T[]): [T, (s: T, extra?: string) => void] {
  const router = useRouter();
  const raw = useSearchParams().get("muc") as T;
  return [all.includes(raw) ? raw : all[0], (s, extra = "") => router.push(`?muc=${s}${extra}`, { scroll: false })];
}

/** Thanh trên cùng của khu làm việc, dùng cả khi chưa đăng nhập. */
export function WorkBar({ name }: { name: string }) {
  const { account, status } = useAccount();
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-card">
      <div className="flex h-15 items-center gap-3 px-4 lg:px-6">
        <Link href={SHOP_URL} aria-label="Chợ Mây, trang mua sắm" className="flex items-center gap-2 font-logo text-xl font-bold text-brand">
          <Logo size={30} tone="brand" />
          <span className="pt-0.5 max-sm:hidden">Chợ Mây</span>
        </Link>
        <span className="border-l border-line pl-3 text-base font-semibold">{name}</span>
        <span className="flex-1" />
        <Link href={SHOP_URL} className="px-2 py-2 hover:text-brand max-sm:hidden">
          Về trang mua sắm
        </Link>
        {account ? (
          <AccountMenu a={account} />
        ) : (
          status === "guest" &&
          path !== "/dang-nhap" && (
            <Link href={`/dang-nhap?next=${path}`} className="btn">
              Đăng nhập
            </Link>
          )
        )}
      </div>
    </header>
  );
}

export interface WorkItem<T> {
  key: T;
  label: string;
  icon: ComponentProps<typeof Icon>["name"];
  count?: number;
}

export default function Workspace<T extends string>({
  name,
  owner,
  items,
  at,
  go,
  action,
  children,
}: {
  name: string;
  owner?: ReactNode;
  items: WorkItem<T>[];
  at: T;
  go: (s: T) => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    // Điện thoại: menu cuộn ngang, đưa mục đang mở vào tầm nhìn.
    const on = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (on) nav.current?.scrollTo({ left: on.offsetLeft - 48 });
  }, [at]);
  return (
    <>
      <WorkBar name={name} />
      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="border-line bg-card max-lg:sticky max-lg:top-15 max-lg:z-20 max-lg:border-b lg:w-58 lg:shrink-0 lg:border-r">
          <div className="lg:sticky lg:top-15 lg:p-3">
            {owner && <div className="px-3 pt-2 pb-4 max-lg:hidden">{owner}</div>}
            <nav ref={nav} aria-label={name} className="no-scrollbar relative flex overflow-x-auto lg:flex-col lg:gap-1">
              {items.map((i) => (
                <button
                  key={i.key}
                  onClick={() => go(i.key)}
                  aria-current={at === i.key ? "page" : undefined}
                  className={`flex min-h-12 items-center gap-2.5 px-4 text-left whitespace-nowrap max-lg:flex-1 max-lg:justify-center max-lg:border-b-2 lg:min-h-11 lg:rounded-md lg:px-3 ${
                    at === i.key ? "border-brand font-semibold text-brand lg:bg-brand-soft" : "border-transparent hover:bg-paper"
                  }`}
                >
                  <Icon name={i.icon} size={19} className="max-sm:hidden" />
                  {i.label}
                  {!!i.count && (
                    <span className="ml-auto min-w-5.5 rounded-full bg-brand px-1.5 text-center text-xs leading-5.5 font-bold text-white tabular-nums">
                      {i.count}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>
        </aside>
        <div className="mx-auto w-full max-w-300 min-w-0 flex-1 p-4 pb-24 lg:p-7 lg:pb-24">
          <div className="mb-5 flex min-h-10.5 flex-wrap items-center justify-between gap-3">
            <h1 className="text-[1.375rem] leading-8 font-bold">{items.find((i) => i.key === at)?.label}</h1>
            {action}
          </div>
          {children}
        </div>
      </div>
    </>
  );
}
