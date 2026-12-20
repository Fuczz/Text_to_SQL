"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CategoryMenu from "@/components/CategoryMenu";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import ProductCard, { DiscountTag, Failed, MallBadge, Price, ProductCardSkeleton } from "@/components/ProductCard";
import Shelf, { GRID, RecentlySeen } from "@/components/Shelf";
import VoucherTicket from "@/components/VoucherTicket";
import { discountPercent, formatVnd, getCategories, getMalls, getProducts, getVouchers, type Product } from "@/lib/shop";
import { useKept, useLoad } from "@/lib/use-load";

// Ảnh bìa lấy từ chính ảnh của sản phẩm đang bán (Unsplash), màu nền chọn theo ảnh.
const shot = (id: string, w: number) => `https://images.unsplash.com/photo-${id}?w=${w}&q=80&auto=format&fit=crop`;
const SLIDES = [
  { title: "Đôi giày cho buổi chạy sáng mai", sub: "Nike, Saucony, ASICS và New Balance", cta: "Xem giày thể thao", href: "/tim-kiem?category=902", photo: "1542291026-7eec264c27ff", bg: "#c9051b", at: "center" },
  { title: "Dọn lại góc làm việc", sub: "Bàn, đèn, màn hình và chuột phím", cta: "Xem nội thất", href: "/tim-kiem?category=404", photo: "1518455027359-f3f8164ba6bd", bg: "#3b4a54", at: "center" },
  { title: "Cuối tuần ngủ ngoài trời", sub: "Lều tự bung, bình giữ nhiệt, đồ dã ngoại", cta: "Xem đồ dã ngoại", href: "/tim-kiem?category=903", photo: "1504280390367-361c6d9f38f4", bg: "#17343b", at: "center 60%" },
];

function Hero() {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const step = (n: number) => setAt((i) => (i + n + SLIDES.length) % SLIDES.length);
  useEffect(() => {
    if (paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => step(1), 6500);
    return () => clearInterval(t);
  }, [paused, at]);
  const arrow = "absolute top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink opacity-0 transition-opacity group-hover/hero:opacity-100 focus-visible:opacity-100 max-md:hidden";
  return (
    <div
      role="group"
      aria-roledescription="băng chuyền"
      aria-label="Nổi bật"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="group/hero relative min-h-80 min-w-0 overflow-hidden rounded-lg md:min-h-100"
    >
      {SLIDES.map((s, i) => (
        <Link
          key={s.title}
          href={s.href}
          inert={i !== at}
          style={{ background: s.bg }}
          className={`absolute inset-0 grid text-white transition-opacity duration-500 max-sm:grid-rows-[1fr_auto] sm:grid-cols-[42%_58%] ${i === at ? "opacity-100" : "opacity-0"}`}
        >
          <div className="flex flex-col items-start justify-center p-5 max-sm:order-2 max-sm:pb-9 sm:pr-4 sm:pl-8 lg:pl-11">
            <p className="text-2xl leading-[1.15] font-extrabold text-balance lg:text-[2.5rem]">{s.title}</p>
            <p className="mt-2 text-white/90 sm:mt-3 sm:text-base">{s.sub}</p>
            <span className="mt-6 rounded-md bg-white px-5 py-2.5 font-semibold whitespace-nowrap text-ink max-sm:hidden">{s.cta}</span>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={shot(s.photo, 1100)}
            alt=""
            loading={i === 0 ? "eager" : "lazy"}
            referrerPolicy="no-referrer"
            style={{ objectPosition: s.at }}
            className="h-full min-h-0 w-full object-cover max-sm:order-1"
          />
        </Link>
      ))}
      <button aria-label="Tấm trước" onClick={() => step(-1)} className={`${arrow} left-3`}>
        <Icon name="left" />
      </button>
      <button aria-label="Tấm sau" onClick={() => step(1)} className={`${arrow} right-3`}>
        <Icon name="right" />
      </button>
      <div className="absolute bottom-2 left-3 z-10 flex sm:bottom-4 sm:left-6 lg:left-9">
        {SLIDES.map((s, i) => (
          <button key={s.title} aria-label={`Tấm ${i + 1}: ${s.title}`} aria-current={i === at} onClick={() => setAt(i)} className="grid h-6 w-9 place-items-center">
            <span className={`h-0.75 w-7 rounded-full ${i === at ? "bg-white" : "bg-white/40"}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

// Danh mục con làm ảnh đại diện, để nhìn hình là đoán được danh mục.
const FACE: Record<number, number> = { 1: 101, 2: 201, 3: 303, 4: 404, 6: 605, 7: 704, 8: 802, 10: 1001 };

/** Trên màn hình nhỏ không có bảng danh mục bên trái, nên hiện hàng ảnh vuốt ngang. */
function CategoryStrip() {
  const [small, setSmall] = useState(false);
  useEffect(() => setSmall(!matchMedia("(min-width: 64rem)").matches), []);
  const { data } = useLoad(`cats+anh${small}`, async () => {
    if (!small) return [];
    const cats = await getCategories();
    const best = await Promise.all(cats.map((c) => getProducts({ category: FACE[c.id] ?? c.id, page_size: 1 }).then((r) => r.items[0])));
    return cats.map((c, i) => ({ ...c, p: best[i] as Product | undefined }));
  });
  return (
    <nav aria-label="Danh mục" className="no-scrollbar -mx-3 mt-4 grid auto-cols-[5.5rem] grid-flow-col grid-rows-2 gap-x-1 gap-y-4 overflow-x-auto px-3 lg:hidden">
      {(data ?? []).map((c) => (
        <Link key={c.id} href={`/tim-kiem?category=${c.id}`} className="flex flex-col items-center gap-1.5 text-center text-xs leading-4">
          <span className="overflow-hidden rounded-lg">
            <Photo src={c.p?.anh} name={c.ten_danh_muc} id={c.id} decorative className="size-16 p-1.5" />
          </span>
          {c.ten_danh_muc}
        </Link>
      ))}
    </nav>
  );
}

function Vouchers() {
  const { data } = useLoad("vouchers", getVouchers);
  if (!data?.length) return null;
  return (
    <section id="ma-giam-gia" aria-label="Mã giảm giá" className="no-scrollbar mt-4 flex scroll-mt-36 snap-x gap-2.5 overflow-x-auto">
      {data.map((v) => (
        <VoucherTicket key={v.id} v={v} />
      ))}
    </section>
  );
}

function Deals() {
  const { data } = useLoad("deals", () => getProducts({ sale: true, sort: "giam_gia", page_size: 9 }));
  if (data?.items.length === 0) return null;
  // Ô lớn dành cho hàng Mall giảm được nhiều tiền nhất.
  const saving = (p: Product) => (p.gia_goc ?? 0) - p.gia_niem_yet + (p.loai_cua_hang === "Mall" ? 1e9 : 0);
  const top = data && [...data.items].sort((a, b) => saving(b) - saving(a))[0];
  const rest = data?.items.filter((p) => p !== top) ?? [];
  return (
    <Shelf title="Đang giảm mạnh" href="/tim-kiem?sale=1&sort=giam_gia">
      <div className={GRID}>
        {top ? (
          <Link href={`/san-pham?id=${top.id}`} className="card group relative col-span-2 flex flex-col overflow-hidden hover:shadow-lg lg:row-span-2">
            <span className="photo-tile block min-h-56 flex-1 lg:min-h-0">
              <Photo src={top.anh} name={top.ten_san_pham} id={top.id} decorative className="absolute inset-x-0 top-0 h-[calc(100%-9.5rem)] w-full p-6" />
            </span>
            <span className="relative flex h-38 flex-col justify-end bg-card p-4">
              <span className="line-clamp-2 text-base leading-6">{top.ten_san_pham}</span>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-3">
                <Price value={top.gia_niem_yet} className="text-[1.75rem] leading-9 text-price" />
                <DiscountTag percent={discountPercent(top)} />
              </span>
              <span className="text-muted">
                <s className="tabular-nums">{formatVnd(top.gia_goc!)}</s>, còn {top.ton_kho.toLocaleString("vi-VN")} món
              </span>
            </span>
          </Link>
        ) : (
          <div className="skeleton col-span-2 min-h-96 lg:row-span-2" />
        )}
        {data ? rest.map((p) => <ProductCard key={p.id} p={p} />) : Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}
      </div>
    </Shelf>
  );
}

function Malls() {
  const { data } = useLoad("malls", getMalls);
  if (!data?.length) return null;
  return (
    <Shelf title="Cửa hàng chính hãng" href="/tim-kiem?mall=1">
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {data.slice(0, 8).map((m) => (
          <Link key={m.id} href={`/cua-hang?id=${m.id}`} className="card group overflow-hidden hover:shadow-lg">
            <span className="photo-tile grid h-40 grid-cols-[2fr_1fr] grid-rows-2 gap-px bg-line!">
              {(m.anh ?? []).slice(0, 3).map((src, i) => (
                <span key={src} className={`overflow-hidden bg-white ${i ? "" : "row-span-2"}`}>
                  <Photo src={src} name="" id={m.id + i} decorative className={`size-full ${i ? "p-2" : "p-4"}`} />
                </span>
              ))}
            </span>
            <span className="block p-3.5">
              <span className="flex items-center gap-2">
                <span className="truncate text-base font-semibold group-hover:text-brand">{m.ten_cua_hang}</span>
                <MallBadge />
              </span>
              <span className="text-muted">
                {m.so_san_pham} sản phẩm, gửi từ {m.tinh_thanh}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </Shelf>
  );
}

const STORIES = [
  { title: "Tập ở nhà, không cần phòng gym", cta: "Xem dụng cụ tập", href: "/tim-kiem?category=901", photo: "1601925260368-ae2f83cf8b7f" },
  { title: "Chăm bạn nhỏ bốn chân", cta: "Xem đồ thú cưng", href: "/tim-kiem?category=12", photo: "1589924691995-400dc9ecc119" },
];
function Stories() {
  return (
    <div className="mt-10 grid gap-2.5 md:grid-cols-2">
      {STORIES.map((s) => (
        <Link key={s.href} href={s.href} className="group relative flex h-60 items-end overflow-hidden rounded-lg bg-ink p-6 text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shot(s.photo, 1000)} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover transition-[scale] duration-500 group-hover:scale-103" />
          <span className="absolute inset-0 bg-linear-to-t from-black/75 to-black/0 to-75%" />
          <span className="relative">
            <span className="block max-w-72 text-2xl leading-8 font-bold text-balance">{s.title}</span>
            <span className="mt-1.5 flex items-center gap-1 font-semibold">
              {s.cta} <Icon name="right" size={15} />
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
}

const TABS: [number, string][] = [[0, "Toàn sàn"], [10, "Máy tính"], [1, "Phụ kiện điện thoại"], [2, "Thời trang nữ"], [4, "Nhà cửa"], [9, "Thể thao"], [5, "Làm đẹp"]];
function Best() {
  const [cat, setCat] = useState(0);
  const { data, error, retry } = useLoad(`best${cat}`, () => getProducts({ category: cat, sort: "ban_chay", page_size: 6 }));
  const shown = useKept(data);
  return (
    <Shelf
      title="Bán chạy"
      side={
        <div role="group" aria-label="Chọn ngành hàng" className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto max-sm:w-full max-sm:flex-none">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              aria-pressed={cat === id}
              onClick={() => setCat(id)}
              className={`min-h-9 rounded-md px-3.5 whitespace-nowrap ${cat === id ? "bg-ink font-semibold text-white" : "hover:bg-line"}`}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {error ? (
        <Failed message={`Không tải được sản phẩm: ${error.message}`} onRetry={retry} />
      ) : (
        <div className={`${GRID} transition-opacity ${shown && !data ? "opacity-50" : ""}`} aria-busy={!data}>
          {shown ? shown.items.map((p, i) => <ProductCard key={p.id} p={p} rank={i + 1} />) : Array.from({ length: 6 }, (_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      )}
    </Shelf>
  );
}

const MORE = 24;
function TopRated() {
  const [pages, setPages] = useState<Product[][]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { data: first } = useLoad("goi-y", () => getProducts({ sort: "danh_gia", page_size: MORE }));
  const items = [...(first?.items ?? []), ...pages.flat()];

  async function more() {
    setBusy(true);
    setFailed(false);
    try {
      const next = await getProducts({ sort: "danh_gia", page: pages.length + 2, page_size: MORE });
      setPages((p) => [...p, next.items]);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <Shelf title="Được người mua chấm điểm cao">
      <div className={GRID}>{first ? items.map((p) => <ProductCard key={p.id} p={p} />) : Array.from({ length: 12 }, (_, i) => <ProductCardSkeleton key={i} />)}</div>
      {first && items.length < first.total && (
        <div className="mt-6 text-center">
          {failed && <p className="mb-2 text-price">Chưa tải thêm được, thử lại nhé.</p>}
          <button onClick={() => void more()} disabled={busy} className="btn min-w-72">
            {busy ? "Đang tải…" : "Xem thêm sản phẩm"}
          </button>
        </div>
      )}
    </Shelf>
  );
}

export default function HomePage() {
  return (
    <>
      <h1 className="sr-only">Chợ Mây, sàn mua sắm trực tuyến</h1>
      <div className="grid gap-2.5 lg:grid-cols-[14.5rem_1fr]">
        <CategoryMenu className="max-lg:hidden" />
        <Hero />
      </div>
      <CategoryStrip />
      <Vouchers />
      <Deals />
      <Malls />
      <RecentlySeen />
      <Best />
      <Stories />
      <TopRated />
    </>
  );
}
