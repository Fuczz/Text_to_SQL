"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import Assistant from "@/components/Assistant";
import Icon from "@/components/Icon";
import { refreshAccount, signOut, useAccount } from "@/lib/account";
import { api, ROLE_LABEL, SHOP_URL, type Account, type Todo } from "@/lib/api";
import { useDismiss, useLoad } from "@/lib/use-load";

interface Item {
  href: string;
  label: string;
  icon: ComponentProps<typeof Icon>["name"];
  count?: keyof Todo;
  /** quản lý sàn chỉ xem được số liệu tổng hợp */
  manager?: boolean;
}
const NAV: { name: string; items: Item[] }[] = [
  {
    name: "Vận hành",
    items: [
      { href: "/", label: "Tổng quan", icon: "home", manager: true },
      { href: "/don-hang", label: "Đơn hàng", icon: "truck", count: "qua_han" },
      { href: "/tra-hang", label: "Trả hàng", icon: "undo", count: "tra_hang_cho" },
      { href: "/danh-gia", label: "Đánh giá", icon: "star" },
    ],
  },
  {
    name: "Hàng và người bán",
    items: [
      { href: "/san-pham", label: "Sản phẩm", icon: "box" },
      { href: "/danh-muc", label: "Danh mục", icon: "menu" },
      { href: "/cua-hang", label: "Cửa hàng", icon: "store" },
      { href: "/duyet-cua-hang", label: "Duyệt mở shop", icon: "check", count: "cho_duyet" },
    ],
  },
  {
    name: "Khách và số liệu",
    items: [
      { href: "/khach-hang", label: "Khách hàng", icon: "users" },
      { href: "/ma-giam-gia", label: "Mã giảm giá", icon: "ticket" },
      { href: "/bao-cao", label: "Báo cáo", icon: "chart", manager: true },
      { href: "/tro-ly", label: "Trợ lý AI", icon: "spark" },
    ],
  },
  {
    name: "Hệ thống",
    items: [
      { href: "/tai-khoan", label: "Tài khoản", icon: "shield" },
      { href: "/nhat-ky", label: "Nhật ký thao tác", icon: "clock" },
      { href: "/cai-dat", label: "Cài đặt sàn", icon: "filter" },
    ],
  },
];
const QUESTIONS = [
  "Doanh thu toàn sàn 6 tháng gần nhất",
  "5 cửa hàng có doanh thu cao nhất tháng này",
  "Danh mục nào có doanh thu cao nhất năm nay?",
  "Tháng này cửa hàng nào có tỷ lệ hủy đơn cao nhất?",
];

interface Work {
  me: Account;
  todo?: Todo;
  /** gọi sau mỗi thao tác để các số đếm ở menu đúng lại */
  recount: () => void;
}
const WorkContext = createContext<Work | null>(null);
export const useWork = () => useContext(WorkContext)!;

const at = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

function Menu({ me, todo, onPick }: { me: Account; todo?: Todo; onPick?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Quản trị" className="space-y-4 px-2 pb-6">
      {NAV.map((g) => ({ ...g, items: g.items.filter((i) => me.role === "admin" || i.manager) }))
        .filter((g) => g.items.length)
        .map((g) => (
          <div key={g.name}>
            <p className="px-3 pb-1 text-xs text-[#9fb1b8]">{g.name}</p>
            <ul>
              {g.items.map((i) => {
                const n = i.count && todo?.[i.count];
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      onClick={onPick}
                      aria-current={at(path, i.href) ? "page" : undefined}
                      className={`flex min-h-9 items-center gap-2.5 rounded-sm px-3 pointer-coarse:min-h-11 ${at(path, i.href) ? "bg-rail-on font-medium text-white" : "text-[#d3dde0] hover:bg-rail-on/60"}`}
                    >
                      <Icon name={i.icon} size={17} className="shrink-0" />
                      {i.label}
                      {!!n && <span className="ml-auto rounded-sm bg-[#f0b23e] px-1.5 text-xs leading-5 font-semibold text-[#2b1d00] tabular-nums">{n}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
    </nav>
  );
}

function UserMenu({ me }: { me: Account }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-10 items-center gap-2 rounded-sm px-2 hover:bg-paper">
        <span className="max-w-40 truncate font-medium max-sm:hidden">{me.full_name || me.email}</span>
        <Icon name="user" size={18} className="sm:hidden" />
        <Icon name="down" size={14} />
        <span className="sr-only">Tài khoản</span>
      </button>
      {open && (
        <div className="absolute top-full right-0 z-40 mt-1 w-64 rounded-sm border border-line bg-card py-2 shadow-lg">
          <p className="truncate px-4 font-medium">{me.full_name || me.email}</p>
          <p className="truncate px-4 pb-2 text-muted">{ROLE_LABEL[me.role]}, {me.email}</p>
          <a href={SHOP_URL} target="_blank" rel="noreferrer" className="block border-t border-line px-4 py-2.5 hover:bg-paper">
            Mở trang mua sắm
          </a>
          <button onClick={() => void signOut()} className="block w-full px-4 py-2.5 text-left hover:bg-paper">
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center p-4 text-center">{children}</main>;
}

function Console({ me, children }: { me: Account; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const admin = me.role === "admin";
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const { data: todo, retry } = useLoad(`todo${path}`, async () => (admin ? api.get<Todo>("/admin/todo") : undefined));
  const [kept, setKept] = useState<Todo>();
  if (todo && todo !== kept) setKept(todo);

  const here = NAV.flatMap((g) => g.items).find((i) => at(path, i.href));
  useEffect(() => {
    document.title = here && here.href !== "/" ? `${here.label} | Quản trị Chợ Mây` : "Quản trị Chợ Mây";
  }, [here]);

  return (
    <WorkContext value={{ me, todo: kept, recount: retry }}>
      <div className="flex min-h-dvh">
        <aside className="no-print sticky top-0 h-dvh w-56 shrink-0 overflow-y-auto bg-rail max-lg:hidden">
          <Link href="/" className="block px-5 py-4 text-base font-semibold text-white">
            Chợ Mây <span className="font-normal text-[#9fb1b8]">Quản trị</span>
          </Link>
          <Menu me={me} todo={kept} />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-30 flex h-13 items-center gap-2 border-b border-line bg-card px-3 lg:px-6">
            <button onClick={() => setMenu(true)} aria-label="Mở menu" className="grid size-11 place-items-center lg:hidden">
              <Icon name="menu" />
            </button>
            {admin && (
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = String(new FormData(e.currentTarget).get("q")).trim();
                  if (q) router.push(`/don-hang?q=${encodeURIComponent(q)}`);
                }}
                className="max-w-80 min-w-0 flex-1 max-sm:hidden"
              >
                <input name="q" type="search" aria-label="Tìm đơn hàng" placeholder="Tìm mã đơn, tên hoặc mã khách" className="field" />
              </form>
            )}
            <span className="flex-1" />
            <button onClick={() => setAsking(true)} className="btn">
              <Icon name="chat" size={16} /> <span className="max-sm:sr-only">Hỏi số liệu</span>
            </button>
            <UserMenu me={me} />
          </header>
          <main className="mx-auto w-full max-w-360 flex-1 p-3 pb-10 sm:p-4 lg:p-6">
            {admin || here?.manager ? (
              children
            ) : (
              <p className="card px-4 py-14 text-center">Mục này chỉ dành cho admin. Vai trò Quản lý sàn xem được Tổng quan và Báo cáo.</p>
            )}
          </main>
        </div>
      </div>
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu quản trị" onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
          <button aria-label="Đóng menu" onClick={() => setMenu(false)} className="absolute inset-0 bg-black/50" />
          <div className="relative h-full w-68 max-w-[85vw] overflow-y-auto bg-rail">
            <div className="flex items-center justify-between py-2 pr-2 pl-5 text-white">
              <span className="text-base font-semibold">Quản trị</span>
              <button autoFocus onClick={() => setMenu(false)} aria-label="Đóng" className="grid size-11 place-items-center">
                <Icon name="close" />
              </button>
            </div>
            <Menu me={me} todo={kept} onPick={() => setMenu(false)} />
          </div>
        </div>
      )}
      <Assistant open={asking} setOpen={setAsking} scope="Dữ liệu toàn sàn" suggestions={QUESTIONS} />
    </WorkContext>
  );
}

/** Chỉ để giao diện gọn: hiện trang cho đúng vai trò. Quyền thật do backend kiểm tra ở từng API. */
export default function Shell({ children }: { children: ReactNode }) {
  const { status, account, message } = useAccount();
  const path = usePathname();
  const router = useRouter();
  const login = path === "/dang-nhap";
  useEffect(() => {
    if (status === "guest" && !login) router.replace(`/dang-nhap?next=${encodeURIComponent(path + window.location.search)}`);
  }, [status, login, path, router]);

  if (login) return children;
  if (status === "error")
    return (
      <Center>
        <div>
          <p>{message}</p>
          <div className="mt-3 flex justify-center gap-2">
            <button onClick={() => void signOut()} className="btn">
              Đăng xuất
            </button>
            <button onClick={() => void refreshAccount()} className="btn btn-brand">
              Thử lại
            </button>
          </div>
        </div>
      </Center>
    );
  if (!account) return <Center><p className="text-muted">Đang tải…</p></Center>;
  if (account.role !== "admin" && account.role !== "quan_ly")
    return (
      <Center>
        <div>
          <p className="text-base font-semibold">Tài khoản này không vào được trang quản trị</p>
          <p className="mt-1 text-muted">
            {account.email} đang có vai trò {ROLE_LABEL[account.role]}.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <a href={SHOP_URL} className="btn">
              Về trang mua sắm
            </a>
            <button onClick={() => void signOut()} className="btn btn-brand">
              Đăng nhập tài khoản khác
            </button>
          </div>
        </div>
      </Center>
    );
  return <Console me={account}>{children}</Console>;
}
