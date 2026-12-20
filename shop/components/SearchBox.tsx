"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import { Price } from "@/components/ProductCard";
import { getCategories, getProducts, type Product } from "@/lib/shop";
import { useDismiss, useLoad } from "@/lib/use-load";

const POPULAR = ["Tai nghe bluetooth", "Laptop gaming", "Giày chạy bộ", "Robot hút bụi", "Đầm maxi", "Sạc dự phòng"];
const KEY = "cho-may-tim-gan-day";
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

function recent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}
function remember(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 5)));
  } catch {}
}

type Row = { href: string; label: string; icon?: "clock" | "search" | "box"; product?: Product; save?: string };

/** Ô tìm kiếm có gợi ý: chưa gõ thì hiện từ khóa gần đây và hay tìm, đang gõ thì hiện ngành hàng và sản phẩm khớp. */
export default function SearchBox() {
  const router = useRouter();
  const url = useSearchParams().get("q") ?? "";
  const [text, setText] = useState(url);
  const [from, setFrom] = useState(url);
  if (from !== url) {
    setFrom(url);
    setText(url);
  }
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const [past, setPast] = useState<string[]>([]);
  const list = useId();
  const box = useDismiss<HTMLFormElement>(open, () => setOpen(false));

  useEffect(() => {
    const id = setTimeout(() => setTerm(text.trim().length > 1 ? text.trim() : ""), 220);
    return () => clearTimeout(id);
  }, [text]);
  const { data: cats } = useLoad("cats", getCategories);
  const { data } = useLoad(`goiy${open ? term : ""}`, async () => (open && term ? getProducts({ q: term, page_size: 5 }) : null));

  const search = (q: string): Row => ({ href: `/tim-kiem?q=${encodeURIComponent(q)}`, label: q, save: q });
  const typing = text.trim().length > 1;
  const groups: [string, Row[]][] = typing
    ? [
        [
          "",
          (cats ?? [])
            .flatMap((c) => [c, ...(c.con ?? [])])
            .filter((c) => plain(c.ten_danh_muc).includes(plain(text.trim())))
            .slice(0, 3)
            .map((c) => ({ href: `/tim-kiem?category=${c.id}`, label: `Danh mục ${c.ten_danh_muc}`, icon: "box" as const })),
        ],
        ["Sản phẩm", (data?.items ?? []).map((p) => ({ href: `/san-pham?id=${p.id}`, label: p.ten_san_pham, product: p }))],
      ]
    : [
        ["Bạn tìm gần đây", past.map((q) => ({ ...search(q), icon: "clock" as const }))],
        ["Hay được tìm", POPULAR.map((q) => ({ ...search(q), icon: "search" as const }))],
      ];
  const rows = groups.flatMap(([, r]) => r);

  function go(r: Row) {
    if (r.save) remember([r.save, ...recent().filter((x) => x !== r.save)]);
    setOpen(false);
    setAt(-1);
    (document.activeElement as HTMLElement | null)?.blur();
    router.push(r.href);
  }
  function onKey(e: KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!open) return setOpen(true);
    const n = rows.length + 1; // thêm một nấc trống: quay về chữ đang gõ
    setAt(((at + 1 + (e.key === "ArrowDown" ? 1 : -1) + n) % n) - 1);
  }

  let i = -1;
  return (
    <form
      ref={box}
      role="search"
      className="relative flex min-w-0 flex-1 rounded-md bg-white p-1 text-ink"
      onSubmit={(e) => {
        e.preventDefault();
        const q = text.trim();
        go(rows[at] ?? (q ? search(q) : { href: "/tim-kiem", label: "" }));
      }}
    >
      <input
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-activedescendant={at >= 0 ? `${list}-${at}` : undefined}
        aria-label="Tìm sản phẩm"
        autoComplete="off"
        value={text}
        maxLength={100}
        placeholder="Tìm sản phẩm, thương hiệu, danh mục"
        onFocus={() => {
          setPast(recent());
          setOpen(true);
        }}
        onChange={(e) => {
          setText(e.target.value);
          setAt(-1);
          setOpen(true);
        }}
        onKeyDown={onKey}
        className="min-w-0 flex-1 px-3 text-base outline-none! placeholder:text-muted sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button type="button" aria-label="Xóa chữ đã gõ" onClick={() => setText("")} className="grid w-9 place-items-center text-muted hover:text-ink">
          <Icon name="close" size={15} />
        </button>
      )}
      <button aria-label="Tìm" className="grid h-9 w-11 place-items-center rounded bg-brand text-white hover:bg-brand-deep sm:w-14">
        <Icon name="search" size={18} />
      </button>
      {open && (
        <div
          id={list}
          role="listbox"
          aria-label="Gợi ý"
          className="fixed inset-x-2 top-27 z-40 max-h-[70dvh] overflow-y-auto rounded-lg border border-line bg-card py-2 text-sm shadow-xl sm:absolute sm:inset-x-0 sm:top-full sm:mt-1.5"
        >
          {groups.map(([title, items]) => (
            <div key={title} role="group" aria-label={title || "Danh mục"}>
              {title && items.length > 0 && (
                <p className="flex justify-between px-4 pt-2 pb-1 text-xs text-muted">
                  {title}
                  {title === "Bạn tìm gần đây" && (
                    <button
                      type="button"
                      onClick={() => {
                        remember([]);
                        setPast([]);
                      }}
                      className="hover:text-brand"
                    >
                      Xóa
                    </button>
                  )}
                </p>
              )}
              {items.map((r) => {
                i += 1;
                const n = i;
                return (
                  <div
                    key={r.href}
                    id={`${list}-${n}`}
                    role="option"
                    aria-selected={n === at}
                    onMouseEnter={() => setAt(n)}
                    onClick={() => go(r)}
                    className={`flex min-h-10 cursor-pointer items-center gap-3 px-4 py-1.5 ${n === at ? "bg-paper" : ""}`}
                  >
                    {r.product ? (
                      <Photo src={r.product.anh} name={r.label} id={r.product.id} decorative className="size-11 shrink-0 rounded border border-line p-0.5" />
                    ) : (
                      r.icon && <Icon name={r.icon} size={16} className="shrink-0 text-muted" />
                    )}
                    <span className="line-clamp-1 flex-1">{r.label}</span>
                    {r.product && <Price value={r.product.gia_niem_yet} className="shrink-0" />}
                  </div>
                );
              })}
            </div>
          ))}
          {typing && term === text.trim() && data?.items.length === 0 && <p className="px-4 py-3 text-muted">Chưa có món nào khớp “{term}”.</p>}
          {typing && !!data && data.total > 5 && (
            <button className="w-full px-4 py-2.5 text-left font-semibold text-brand hover:bg-paper">Xem tất cả {data.total} kết quả</button>
          )}
        </div>
      )}
    </form>
  );
}
