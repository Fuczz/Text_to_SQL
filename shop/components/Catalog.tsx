"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import ProductCard, { Failed, ProductCardSkeleton } from "@/components/ProductCard";
import { getCategories, getProducts, SORT_LABEL, type Sort } from "@/lib/shop";
import { useLoad } from "@/lib/use-load";

const PAGE_SIZE = 40;
const NUM = new Intl.NumberFormat("vi-VN");
const PRICES: [string, number, number][] = [
  ["Dưới 100.000₫", 0, 100_000],
  ["100.000₫ – 300.000₫", 100_000, 300_000],
  ["300.000₫ – 1 triệu", 300_000, 1_000_000],
  ["Trên 1 triệu", 1_000_000, 0],
];

function Option({ on, onClick, children, indent = false }: { on: boolean; onClick: () => void; children: ReactNode; indent?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`block w-full rounded py-1.5 text-left text-sm hover:text-brand ${indent ? "pl-6" : "pl-2"} ${on ? "bg-brand-soft font-semibold text-brand-deep" : ""}`}
    >
      {children}
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="border-t border-line py-3 first:border-0 first:pt-0">
      <p className="mb-1.5 font-semibold">{title}</p>
      {children}
    </div>
  );
}

/** Trang số rút gọn: 1 … 4 5 6 … 40 */
function pageList(page: number, pages: number): (number | null)[] {
  const keep = [1, page - 1, page, page + 1, pages].filter((n, i, a) => n >= 1 && n <= pages && a.indexOf(n) === i);
  return keep.flatMap((n, i) => (i && n - keep[i - 1] > 1 ? [null, n] : [n]));
}

/** Danh sách sản phẩm có bộ lọc; mọi lựa chọn nằm trên URL nên bấm Back hay chia sẻ link đều đúng. */
export default function Catalog({ store }: { store?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);

  const q = params.get("q") ?? "";
  const num = (k: string) => Number(params.get(k)) || undefined;
  const category = num("category");
  const min = num("min");
  const max = num("max");
  const rating = num("rating");
  const mall = params.get("mall") === "1";
  const sale = params.get("sale") === "1";
  const rawSort = params.get("sort") ?? "";
  const sort: Sort = rawSort in SORT_LABEL ? (rawSort as Sort) : "ban_chay";
  const page = Math.max(1, num("page") ?? 1);

  const query = { q, category, store, min_price: min, max_price: max, min_rating: rating, mall, sale, sort, page, page_size: PAGE_SIZE };
  const { data, error, retry } = useLoad(JSON.stringify(query), () => getProducts(query));
  const { data: cats } = useLoad("cats", getCategories);

  function go(change: Record<string, string | number | null | undefined>) {
    const next = new URLSearchParams(params);
    if (!("page" in change)) next.delete("page");
    for (const [k, v] of Object.entries(change)) {
      if (v) next.set(k, String(v));
      else next.delete(k);
    }
    router.push(`${pathname}?${next}`, { scroll: "page" in change });
  }

  const parent = cats?.find((c) => c.id === category || c.con?.some((x) => x.id === category));
  const child = parent?.con?.find((x) => x.id === category);
  const filters = [category, min || max, rating, mall, sale].filter(Boolean).length;
  const money = (n: number) => `${NUM.format(n)}₫`;
  const chips: [string, Record<string, null>][] = [];
  if (category) chips.push([child?.ten_danh_muc ?? parent?.ten_danh_muc ?? "Danh mục", { category: null }]);
  if (min || max) chips.push([min && max ? `${money(min)} đến ${money(max)}` : min ? `Từ ${money(min)}` : `Dưới ${money(max!)}`, { min: null, max: null }]);
  if (rating) chips.push([`Từ ${rating.toLocaleString("vi-VN")} sao`, { rating: null }]);
  if (sale) chips.push(["Đang giảm giá", { sale: null }]);
  if (mall) chips.push(["Hàng Mall", { mall: null }]);
  const pages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;
  const Title = store ? "h2" : "h1";

  return (
    <div className="mt-2 grid items-start gap-4 lg:grid-cols-[14rem_1fr]">
      <aside id="bo-loc" aria-label="Bộ lọc" className={`card p-4 ${open ? "" : "max-lg:hidden"}`}>
        <Group title="Danh mục">
          <Option on={!category} onClick={() => go({ category: null })}>
            Tất cả
          </Option>
          {cats?.map((c) => (
            <div key={c.id}>
              <Option on={category === c.id} onClick={() => go({ category: c.id })}>
                {c.ten_danh_muc}
              </Option>
              {parent?.id === c.id &&
                c.con?.map((x) => (
                  <Option key={x.id} indent on={category === x.id} onClick={() => go({ category: x.id })}>
                    {x.ten_danh_muc}
                  </Option>
                ))}
            </div>
          ))}
        </Group>
        <Group title="Khoảng giá">
          {PRICES.map(([label, lo, hi]) => {
            const on = (min ?? 0) === lo && (max ?? 0) === hi;
            return (
              <Option key={label} on={on} onClick={() => go(on ? { min: null, max: null } : { min: lo, max: hi })}>
                {label}
              </Option>
            );
          })}
        </Group>
        <form
          key={`${min}-${max}`}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const [lo, hi] = [Number(f.get("lo")), Number(f.get("hi"))].map((n) => Math.round(Math.max(0, n)) * 1000);
            go(hi && lo > hi ? { min: hi, max: lo } : { min: lo, max: hi });
          }}
          className="-mt-1 pb-3"
        >
          <p className="mb-1.5 text-xs text-muted">Hoặc tự nhập (nghìn đồng)</p>
          <div className="flex items-center gap-1.5">
            <input name="lo" type="number" min={0} max={999999} aria-label="Giá từ, nghìn đồng" placeholder="Từ" defaultValue={min ? min / 1000 : ""} className="field min-h-9! min-w-0 px-2! text-sm!" />
            <input name="hi" type="number" min={0} max={999999} aria-label="Giá đến, nghìn đồng" placeholder="Đến" defaultValue={max ? max / 1000 : ""} className="field min-h-9! min-w-0 px-2! text-sm!" />
          </div>
          <button className="btn mt-2 min-h-9! w-full">Áp dụng</button>
        </form>
        <Group title="Đánh giá">
          {[4.5, 4].map((r) => (
            <Option key={r} on={rating === r} onClick={() => go({ rating: rating === r ? null : r })}>
              Từ {r.toLocaleString("vi-VN")} sao
            </Option>
          ))}
        </Group>
        <Group title="Ưu đãi">
          <Option on={sale} onClick={() => go({ sale: sale ? null : 1 })}>
            Đang giảm giá
          </Option>
          {!store && (
            <Option on={mall} onClick={() => go({ mall: mall ? null : 1 })}>
              Chỉ hàng Mall
            </Option>
          )}
        </Group>
        {filters > 0 && (
          <button onClick={() => go({ category: null, min: null, max: null, rating: null, mall: null, sale: null })} className="btn mt-1 w-full">
            Xóa bộ lọc
          </button>
        )}
      </aside>

      <section className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 px-1">
          <Title className="text-[1.375rem] leading-8 font-bold">
            {q ? `Kết quả cho “${q}”` : (child?.ten_danh_muc ?? parent?.ten_danh_muc ?? (sale ? "Đang giảm giá" : mall ? "Chợ Mây Mall" : "Tất cả sản phẩm"))}
          </Title>
          <p aria-live="polite" className="text-sm text-muted">
            {data ? `${NUM.format(data.total)} sản phẩm` : error ? "" : "Đang tải…"}
          </p>
        </div>

        <div className="card mt-2 flex items-center gap-2 p-2">
          <button onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="bo-loc" className="btn min-h-10! px-3! text-sm lg:hidden">
            <Icon name="filter" size={17} /> Lọc{filters > 0 && ` (${filters})`}
          </button>
          <label htmlFor="sort" className="ml-auto text-sm text-muted md:hidden">
            Sắp xếp
          </label>
          <select id="sort" value={sort} onChange={(e) => go({ sort: e.target.value })} className="min-h-10 rounded border border-line bg-card px-2 text-sm font-semibold md:hidden">
            {Object.entries(SORT_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <div role="group" aria-label="Sắp xếp" className="hidden gap-1.5 md:flex">
            {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
              <button
                key={s}
                onClick={() => go({ sort: s })}
                aria-pressed={sort === s}
                className={`min-h-9 rounded px-3.5 text-sm ${sort === s ? "bg-ink font-semibold text-white" : "hover:bg-paper"}`}
              >
                {SORT_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        {chips.length > 0 && (
          <ul aria-label="Đang lọc" className="mt-2.5 flex flex-wrap gap-2">
            {chips.map(([label, off]) => (
              <li key={label}>
                <button onClick={() => go(off)} aria-label={`Bỏ lọc ${label}`} className="flex min-h-9 items-center gap-2 rounded-md bg-card pr-2.5 pl-3.5 hover:text-brand">
                  {label} <Icon name="close" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3">
          {error ? (
            <Failed message={`Không tải được sản phẩm: ${error.message}`} onRetry={retry} />
          ) : data?.items.length === 0 ? (
            <div className="card px-5 py-14 text-center">
              <p className="text-lg font-semibold">Chưa tìm thấy món nào</p>
              <p className="mt-1 text-muted">Thử từ khóa ngắn hơn hoặc xóa bớt bộ lọc.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
              {data ? data.items.map((p) => <ProductCard key={p.id} p={p} />) : Array.from({ length: 10 }, (_, i) => <ProductCardSkeleton key={i} />)}
            </div>
          )}
        </div>

        {pages > 1 && (
          <nav aria-label="Trang" className="mt-6 flex flex-wrap items-center justify-center gap-1">
            <button aria-label="Trang trước" disabled={page <= 1} onClick={() => go({ page: page - 1 })} className="btn size-10 min-h-0! p-0!">
              <Icon name="left" size={17} />
            </button>
            {pageList(page, pages).map((n, i) =>
              n === null ? (
                <span key={`gap${i}`} className="px-1 text-muted">
                  …
                </span>
              ) : (
                <button
                  key={n}
                  onClick={() => go({ page: n })}
                  aria-current={n === page ? "page" : undefined}
                  className={`btn size-10 min-h-0! p-0! tabular-nums ${n === page ? "btn-brand" : ""}`}
                >
                  {n}
                </button>
              ),
            )}
            <button aria-label="Trang sau" disabled={page >= pages} onClick={() => go({ page: page + 1 })} className="btn size-10 min-h-0! p-0!">
              <Icon name="right" size={17} />
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}
