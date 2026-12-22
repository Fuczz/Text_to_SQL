"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Pager from "@/components/Pager";
import { Failed } from "@/components/Ui";
import { api, num, type Paged } from "@/lib/api";
import { useKept, useLoad } from "@/lib/use-load";

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  right?: boolean;
  className?: string;
}

export type Filter =
  | { kind: "search"; key: string; label: string }
  | { kind: "select"; key: string; label: string; options: [string, string][] }
  | { kind: "date"; key: string; label: string }
  /** điều kiện mang từ trang khác sang (ví dụ xem đơn của một cửa hàng); hiện thành nhãn bỏ được */
  | { kind: "fixed"; key: string; label: (value: string) => string };

/** Bộ lọc nằm trên URL: tải lại trang, bấm Back hay gửi link cho người khác đều ra đúng danh sách. */
export function useFilters() {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!("page" in changes)) next.delete("page");
    for (const [k, v] of Object.entries(changes)) if (v) next.set(k, v);
      else next.delete(k);
    router.replace(next.size ? `${path}?${next}` : path, { scroll: false });
  };
  return { get: (k: string) => params.get(k) ?? "", set };
}

function Search({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const id = setTimeout(() => set(text.trim()), 400);
    return () => clearTimeout(id);
    // `set` dựng lại mỗi lần render; chỉ chữ vừa gõ mới quyết định khi nào tìm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, value]);
  return <input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label={label} placeholder={label} maxLength={80} className="field sm:w-72" />;
}

export function FilterBar({ filters, children }: { filters: Filter[]; children?: ReactNode }) {
  const { get, set } = useFilters();
  return (
    <div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
      {filters.map((f) => {
        const value = get(f.key);
        if (f.kind === "search") return <Search key={f.key} label={f.label} value={value} set={(v) => set({ [f.key]: v })} />;
        if (f.kind === "fixed")
          return (
            value && (
              <button key={f.key} onClick={() => set({ [f.key]: "" })} aria-label={`Bỏ lọc: ${f.label(value)}`} className="btn bg-brand-soft! text-brand-deep">
                {f.label(value)} <span aria-hidden>✕</span>
              </button>
            )
          );
        if (f.kind === "date")
          return (
            <label key={f.key} className="flex items-center gap-2 text-muted max-sm:w-full">
              <span className="max-sm:w-16">{f.label}</span>
              <input type="date" value={value} onChange={(e) => set({ [f.key]: e.target.value })} className="field text-ink sm:w-36" />
            </label>
          );
        return (
          <select key={f.key} aria-label={f.label} value={value} onChange={(e) => set({ [f.key]: e.target.value })} className="field w-auto! max-sm:flex-1">
            {f.options.map(([v, text]) => (
              <option key={v} value={v}>
                {text}
              </option>
            ))}
          </select>
        );
      })}
      {children}
    </div>
  );
}

/** Danh sách có lọc, phân trang, khung chờ và báo lỗi. `version` đổi thì tải lại. */
export default function List<T>({
  path, filters = [], fixed = {}, columns, rowKey, empty, version = 0, unit,
}: {
  path: string;
  filters?: Filter[];
  fixed?: Record<string, string | boolean>;
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  empty: string;
  version?: number;
  /** tên đơn vị để đếm: "đơn", "sản phẩm" */
  unit: string;
}) {
  const { get, set } = useFilters();
  const page = Math.max(1, Number(get("page")) || 1);
  const params = { ...Object.fromEntries(filters.map((f) => [f.key, get(f.key)])), ...fixed, page };
  const { data, error, retry } = useLoad(`${path}${JSON.stringify(params)}${version}`, () => api.get<Paged<T>>(path, params));
  const kept = useKept(data);
  return (
    <section className="card">
      {filters.length > 0 && <FilterBar filters={filters} />}
      {error ? (
        <div className="p-3">
          <Failed message={error.message} onRetry={retry} />
        </div>
      ) : !kept ? (
        <div aria-label="Đang tải" className="space-y-2 p-3">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton h-9" />
          ))}
        </div>
      ) : kept.items.length === 0 ? (
        <p className="px-4 py-14 text-center text-muted">{empty}</p>
      ) : (
        <div className={`overflow-x-auto ${data ? "" : "opacity-60"}`} aria-busy={!data}>
          <table className="grid-table">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.head} className={c.right ? "num" : undefined}>
                    {c.head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {kept.items.map((row, i) => (
                <tr key={rowKey(row)} className="row" style={{ "--i": Math.min(i, 16) } as CSSProperties}>
                  {columns.map((c) => (
                    <td key={c.head} data-label={c.head} className={`${c.right ? "num" : ""} ${c.className ?? ""}`}>
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {kept && kept.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-muted">
          <span>
            {num(kept.total)} {unit}
          </span>
          <Pager page={page} total={kept.total} size={kept.page_size} go={(p) => set({ page: String(p) })} />
        </div>
      )}
    </section>
  );
}
