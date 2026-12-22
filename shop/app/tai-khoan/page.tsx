"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent, type ReactNode } from "react";
import ForYou from "@/components/ForYou";
import { AddressFields, Field, Notice, readAddress } from "@/components/Form";
import Gate from "@/components/Gate";
import Icon from "@/components/Icon";
import ProductCard, { Failed } from "@/components/ProductCard";
import { useProductsById } from "@/components/Shelf";
import VoucherTicket from "@/components/VoucherTicket";
import { refreshAccount } from "@/lib/account";
import { useLiked, useSeen } from "@/lib/saved";
import { formatVnd, getMySummary, getVouchers, ROLE_LABEL, SELLER_URL, shortVnd, updateAccount, type Account, type MySummary } from "@/lib/shop";
import { getSupabase } from "@/lib/supabase";
import { useLoad } from "@/lib/use-load";

const DAY = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const day = (s: string | null) => (s ? DAY.format(new Date(s)) : "—");
const NARROW = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4";
const TIER_COLOR: Record<string, string> = { Đồng: "#a2643a", Bạc: "#7d8790", Vàng: "#c68a00", "Kim cương": "#2f6fd1" };

type Section = "tong-quan" | "mua-lai" | "uu-dai" | "ho-so" | "bao-mat";
const BUYER: [Section, string, Parameters<typeof Icon>[0]["name"]][] = [
  ["tong-quan", "Tổng quan", "chart"],
  ["mua-lai", "Mua lại", "undo"],
  ["uu-dai", "Ưu đãi cho bạn", "ticket"],
  ["ho-so", "Hồ sơ và địa chỉ", "user"],
  ["bao-mat", "Đổi mật khẩu", "shield"],
];

function useSection(list: Section[]): [Section, (s: Section) => void] {
  const router = useRouter();
  const path = usePathname();
  const raw = useSearchParams().get("muc") as Section;
  return [list.includes(raw) ? raw : list[0], (s) => router.push(`${path}?muc=${s}`, { scroll: false })];
}

function Panel({ title, side, children, className = "" }: { title?: string; side?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      {(title || side) && (
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {side}
        </div>
      )}
      {children}
    </section>
  );
}

function Stat({ label, value, hint, href }: { label: string; value: ReactNode; hint?: ReactNode; href?: string }) {
  const body = (
    <>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card block p-4 hover:shadow-md">
      {body}
    </Link>
  ) : (
    <div className="card p-4">{body}</div>
  );
}

function Tier({ s }: { s: MySummary }) {
  const color = TIER_COLOR[s.hang] ?? "var(--brand)";
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-4 p-5" style={{ background: `linear-gradient(110deg, ${color}1f, transparent 70%)` }}>
        <span className="grid size-14 shrink-0 place-items-center rounded-full text-white" style={{ background: color }}>
          <Icon name="shield" size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">Hạng thành viên</p>
          <p className="text-xl font-bold" style={{ color }}>
            {s.hang}
          </p>
          {s.hang_sau ? (
            <>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-line"
                role="progressbar"
                aria-valuenow={Math.round(s.tien_do * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Tiến tới hạng ${s.hang_sau}`}
              >
                <div className="h-full rounded-full" style={{ width: `${Math.max(s.tien_do * 100, 2)}%`, background: color }} />
              </div>
              <p className="mt-1.5 text-xs text-muted">
                Mua thêm <b className="text-ink">{formatVnd(s.con_thieu ?? 0)}</b> (đơn đã giao) để lên hạng <b className="text-ink">{s.hang_sau}</b>
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-muted">Bạn đang ở hạng cao nhất của Chợ Mây.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Chi tiêu 12 tháng: một chuỗi số nên không cần chú thích; rê chuột vào cột để xem số. */
function Months({ s }: { s: MySummary }) {
  const top = Math.max(...s.theo_thang.map((m) => m.chi), 1);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? s.theo_thang.length - 1;
  const m = s.theo_thang[shown];
  return (
    <Panel
      title="Chi tiêu 12 tháng gần đây"
      side={
        m && (
          <p className="text-sm text-muted tabular-nums">
            Tháng {m.thang.slice(5)}/{m.thang.slice(0, 4)}: <b className="text-ink">{formatVnd(m.chi)}</b>, {m.so_don} đơn
          </p>
        )
      }
    >
      <div className="flex h-36 items-end gap-1.5" onMouseLeave={() => setHover(null)}>
        {s.theo_thang.map((x, i) => (
          <button
            key={x.thang}
            type="button"
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            aria-label={`Tháng ${x.thang.slice(5)}/${x.thang.slice(0, 4)}: ${formatVnd(x.chi)}`}
            className="group flex h-full flex-1 items-end"
          >
            <span
              className={`block w-full rounded-t ${i === shown ? "bg-brand" : "bg-brand/35 group-hover:bg-brand/60"}`}
              style={{ height: x.chi ? `${Math.max((x.chi / top) * 100, 3)}%` : "2px" }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5 text-center text-[0.6875rem] text-muted tabular-nums">
        {s.theo_thang.map((x) => (
          <span key={x.thang} className="flex-1">
            {Number(x.thang.slice(5))}
          </span>
        ))}
      </div>
    </Panel>
  );
}

function Categories({ s }: { s: MySummary }) {
  const total = s.danh_muc.reduce((n, c) => n + c.chi, 0) || 1;
  return (
    <Panel title="Bạn hay mua gì">
      {s.danh_muc.length === 0 ? (
        <p className="text-muted">Chưa có đơn nào giao xong.</p>
      ) : (
        <ul className="space-y-3">
          {s.danh_muc.map((c) => (
            <li key={c.id}>
              <Link href={`/tim-kiem?category=${c.id}`} className="group block">
                <span className="flex justify-between gap-3 text-sm">
                  <span className="truncate group-hover:text-brand">{c.ten_danh_muc}</span>
                  <span className="shrink-0 text-muted tabular-nums">
                    {shortVnd(c.chi)} · {Math.round((c.chi / total) * 100)}%
                  </span>
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line">
                  <span className="block h-full rounded-full bg-brand" style={{ width: `${(c.chi / total) * 100}%` }} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Overview({ a, s }: { a: Account; s: MySummary }) {
  const seen = useSeen().length;
  const liked = useLiked().length;
  return (
    <div className="space-y-4">
      <Tier s={s} />
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Tổng chi tiêu" value={shortVnd(s.tong_chi)} hint="đơn đã giao" />
        <Stat label="Đơn đã nhận" value={s.da_giao} hint={`trên ${s.so_don} đơn đã đặt`} href="/don-hang" />
        <Stat label="Đang xử lý" value={s.dang_xu_ly} hint="chờ xác nhận, đang giao" href="/don-hang" />
        <Stat label="Tiết kiệm nhờ mã" value={shortVnd(s.tiet_kiem)} hint="tiền được giảm" />
        <Stat label="Giá trị đơn trung bình" value={s.gia_tri_tb ? shortVnd(s.gia_tri_tb) : "—"} />
        <Stat
          label="Món chờ đánh giá"
          value={s.cho_danh_gia}
          hint={s.da_danh_gia ? `đã đánh giá ${s.da_danh_gia} món` : "chưa đánh giá món nào"}
          href="/don-hang"
        />
      </div>
      <Months s={s} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Categories s={s} />
        <Panel title="Cửa hàng bạn hay ghé">
          {s.cua_hang.length === 0 ? (
            <p className="text-muted">Chưa có.</p>
          ) : (
            <ul className="divide-y divide-line">
              {s.cua_hang.map((c) => (
                <li key={c.id}>
                  <Link href={`/cua-hang?id=${c.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-brand">
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon name="store" size={16} className="text-muted" />
                      <span className="truncate">{c.ten_cua_hang}</span>
                      {c.loai === "Mall" && <span className="rounded bg-brand px-1.5 py-0.5 text-[0.625rem] leading-none font-bold text-white">Mall</span>}
                    </span>
                    <span className="shrink-0 text-sm text-muted tabular-nums">
                      {c.so_don} đơn · {shortVnd(c.chi)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Thương hiệu bạn chọn nhiều">
          {s.thuong_hieu.length === 0 ? (
            <p className="text-muted">Chưa có.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {s.thuong_hieu.map((b) => (
                <Link key={b.thuong_hieu} href={`/tim-kiem?q=${encodeURIComponent(b.thuong_hieu)}`} className="btn min-h-9! px-3!">
                  {b.thuong_hieu} <span className="text-muted">· {b.so_mon} món</span>
                </Link>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Thói quen mua sắm">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm [&_dd]:font-semibold [&_dt]:text-muted">
            <div>
              <dt>Thành viên từ</dt>
              <dd>{day(a.ngay_dang_ky)}</dd>
            </div>
            <div>
              <dt>Đơn gần nhất</dt>
              <dd>{day(s.don_gan_nhat)}</dd>
            </div>
            <div>
              <dt>Thanh toán hay dùng</dt>
              <dd>{s.thanh_toan_hay_dung ?? "—"}</dd>
            </div>
            <div>
              <dt>Sao bạn hay cho</dt>
              <dd>{s.sao_tb_da_cho != null ? `${s.sao_tb_da_cho.toLocaleString("vi-VN")} / 5` : "—"}</dd>
            </div>
            <div>
              <dt>Đã mua ở</dt>
              <dd>{s.so_cua_hang} cửa hàng</dd>
            </div>
            <div>
              <dt>Phí giao đã trả</dt>
              <dd>{formatVnd(s.phi_van_chuyen)}</dd>
            </div>
            <div>
              <dt>Đơn đã hủy, trả</dt>
              <dd>
                {s.da_huy} hủy, {s.tra_hang} trả
              </dd>
            </div>
            <div>
              <dt>Lưu trên máy này</dt>
              <dd>
                <Link href="/yeu-thich" className="text-brand hover:underline">
                  {liked} đã thích, {seen} vừa xem
                </Link>
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
      <ForYou title="Dành riêng cho bạn" size={12} more={false} grid={NARROW} />
    </div>
  );
}

function BuyAgain({ s }: { s: MySummary }) {
  const items = useProductsById(s.mua_lai.map((m) => m.id));
  const info = new Map(s.mua_lai.map((m) => [m.id, m]));
  if (s.mua_lai.length === 0)
    return (
      <Panel>
        <p className="py-10 text-center text-muted">Món bạn đã nhận sẽ hiện ở đây để mua lại nhanh.</p>
      </Panel>
    );
  return (
    <div>
      <h2 className="mb-3 text-lg font-semibold">Mua lại món đã nhận</h2>
      <div className={NARROW}>
        {(items ?? []).map((p) => {
          const m = info.get(p.id)!;
          const cheaper = m.gia_lan_truoc > p.gia_niem_yet ? Math.round((1 - p.gia_niem_yet / m.gia_lan_truoc) * 100) : 0;
          return (
            <ProductCard
              key={p.id}
              p={p}
              note={cheaper >= 3 ? `Rẻ hơn lần trước ${cheaper}%` : `Đã mua ${m.da_mua} cái, lần cuối ${DAY.format(new Date(m.lan_cuoi)).slice(0, 5)}`}
            />
          );
        })}
      </div>
    </div>
  );
}

function Deals({ s }: { s: MySummary }) {
  const { data, error, retry } = useLoad("vouchers", getVouchers);
  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!data) return <div className="skeleton h-64" />;
  const mine = new Set(s.cua_hang.map((c) => c.id));
  const fromMine = data.filter((v) => v.cua_hang_id && mine.has(v.cua_hang_id));
  const everywhere = data.filter((v) => !v.cua_hang_id);
  const others = data.filter((v) => v.cua_hang_id && !mine.has(v.cua_hang_id)).slice(0, 12);
  const group = (title: string, list: typeof data, hint?: string) =>
    list.length > 0 && (
      <Panel title={title} side={hint && <span className="text-xs text-muted">{hint}</span>}>
        <div className="flex flex-wrap gap-2.5">
          {list.map((v) => (
            <VoucherTicket key={v.id} v={v} />
          ))}
        </div>
      </Panel>
    );
  return (
    <div className="space-y-4">
      {group("Từ cửa hàng bạn hay mua", fromMine, "Dùng được ngay ở những nơi bạn quen")}
      {group("Dùng ở mọi cửa hàng", everywhere)}
      {group("Có thể bạn quan tâm", others)}
      {data.length === 0 && (
        <Panel>
          <p className="py-10 text-center text-muted">Hôm nay chưa có mã giảm giá nào còn hạn.</p>
        </Panel>
      )}
    </div>
  );
}

function Profile({ a }: { a: Account }) {
  const buyer = a.role === "khach_hang" || a.role === "nguoi_ban";
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setNote(null);
    try {
      await updateAccount({ full_name: String(f.get("full_name")).trim(), dia_chi: buyer ? readAddress(f) : null });
      setNote({ ok: true, text: "Đã lưu." });
      void refreshAccount();
    } catch (err) {
      setNote({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="card space-y-5 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Hồ sơ của tôi</h2>
      <div className="sm:w-1/2 sm:pr-2">
        <Field label="Họ tên">
          <input name="full_name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={a.full_name ?? ""} className="field" />
        </Field>
      </div>
      {buyer && (
        <fieldset className="border-t border-line pt-5">
          <legend className="float-left mb-3 w-full font-semibold">Địa chỉ nhận hàng</legend>
          <div className="clear-both">
            <AddressFields a={a.dia_chi} name={a.full_name} />
          </div>
        </fieldset>
      )}
      {note && <Notice kind={note.ok ? "ok" : "bad"}>{note.text}</Notice>}
      <button disabled={busy} className="btn btn-brand min-w-32">
        {busy ? "Đang lưu…" : "Lưu"}
      </button>
    </form>
  );
}

function Password() {
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const next = String(f.get("moi"));
    setNote(null);
    if (next !== String(f.get("nhap_lai"))) return setNote({ ok: false, text: "Hai lần nhập mật khẩu mới chưa giống nhau." });
    setBusy(true);
    const { error } = await getSupabase().auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setNote({ ok: false, text: `Chưa đổi được: ${error.message}` });
    form.reset();
    setNote({ ok: true, text: "Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới, ở cả bốn web." });
  }
  return (
    <form onSubmit={submit} className="card max-w-xl space-y-4 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Đổi mật khẩu</h2>
      <Field label="Mật khẩu mới" hint="Ít nhất 8 ký tự">
        <input name="moi" type="password" required minLength={8} autoComplete="new-password" className="field" />
      </Field>
      <Field label="Nhập lại mật khẩu mới">
        <input name="nhap_lai" type="password" required minLength={8} autoComplete="new-password" className="field" />
      </Field>
      {note && <Notice kind={note.ok ? "ok" : "bad"}>{note.text}</Notice>}
      <button disabled={busy} className="btn btn-brand min-w-40">
        {busy ? "Đang đổi…" : "Đổi mật khẩu"}
      </button>
    </form>
  );
}

function Side({ a, at, go, list }: { a: Account; at: Section; go: (s: Section) => void; list: typeof BUYER }) {
  return (
    <aside className="card self-start p-5 lg:sticky lg:top-28">
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-soft text-lg font-bold text-brand">
          {(a.full_name || a.email).trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{a.full_name ?? "Chưa đặt tên"}</p>
          <p className="truncate text-xs text-muted">{a.email}</p>
        </div>
      </div>
      <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:text-muted">
        <div>
          <dt>Vai trò</dt>
          <dd>{ROLE_LABEL[a.role]}</dd>
        </div>
        {a.ma_kh && (
          <div>
            <dt>Mã khách hàng</dt>
            <dd>{a.ma_kh}</dd>
          </div>
        )}
        {a.ten_cua_hang && (
          <div>
            <dt>Cửa hàng</dt>
            <dd>
              <a href={SELLER_URL} className="text-brand hover:underline">
                {a.ten_cua_hang}
              </a>
            </dd>
          </div>
        )}
      </dl>
      <nav aria-label="Mục tài khoản" className="-mx-2 mt-4 border-t border-line pt-3">
        {list.map(([key, label, icon]) => (
          <button
            key={key}
            onClick={() => go(key)}
            aria-current={at === key ? "page" : undefined}
            className={`flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left ${at === key ? "bg-brand-soft font-semibold text-brand" : "hover:bg-paper"}`}
          >
            <Icon name={icon} size={17} /> {label}
          </button>
        ))}
        <Link href="/don-hang" className="flex items-center gap-2.5 rounded-md px-2 py-2 hover:bg-paper">
          <Icon name="box" size={17} /> Đơn mua
        </Link>
        <Link href="/yeu-thich" className="flex items-center gap-2.5 rounded-md px-2 py-2 hover:bg-paper">
          <Icon name="heart" size={17} /> Đã thích và vừa xem
        </Link>
      </nav>
      {a.role === "khach_hang" && (
        <Link href="/mo-cua-hang" className="btn mt-4 w-full">
          {a.don_mo_cua_hang?.trang_thai === "Chờ duyệt" ? "Xem đơn mở cửa hàng" : "Mở cửa hàng"}
        </Link>
      )}
    </aside>
  );
}

function AccountView({ a }: { a: Account }) {
  const buyer = a.role === "khach_hang" || a.role === "nguoi_ban";
  const list = buyer ? BUYER : BUYER.filter(([k]) => k === "ho-so" || k === "bao-mat");
  const [at, go] = useSection(list.map(([k]) => k));
  const needs = at === "tong-quan" || at === "mua-lai" || at === "uu-dai";
  const { data, error, retry } = useLoad(needs ? "my-summary" : "", () => (needs ? getMySummary() : Promise.resolve(null)));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[17rem_1fr]">
      <Side a={a} at={at} go={go} list={list} />
      <div className="min-w-0">
        {needs &&
          (error ? (
            <Failed message={error.message} onRetry={retry} />
          ) : !data ? (
            <div aria-label="Đang tải" className="space-y-4">
              <div className="skeleton h-28" />
              <div className="skeleton h-24" />
              <div className="skeleton h-56" />
            </div>
          ) : at === "tong-quan" ? (
            <Overview a={a} s={data} />
          ) : at === "mua-lai" ? (
            <BuyAgain s={data} />
          ) : (
            <Deals s={data} />
          ))}
        {at === "ho-so" && <Profile a={a} />}
        {at === "bao-mat" && <Password />}
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense>
      <Gate what="xem tài khoản">{(a) => <AccountView key={a.email} a={a} />}</Gate>
    </Suspense>
  );
}
