"use client";

import type { ReactNode } from "react";

/** Hàng nút lọc kiểu thẻ, dùng ở mọi mục của Kênh người bán. */
export function Tabs({ label, options, value, onPick, children }: { label: string; options: readonly (readonly [string, string])[]; value: string; onPick: (v: string) => void; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line px-2 sm:px-4">
      <div role="group" aria-label={label} className="no-scrollbar flex overflow-x-auto">
        {options.map(([key, text]) => (
          <button
            key={key}
            aria-pressed={value === key}
            onClick={() => onPick(key)}
            className={`min-h-13 border-b-2 px-3 whitespace-nowrap ${value === key ? "border-brand font-semibold text-brand" : "border-transparent hover:text-brand"}`}
          >
            {text}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

export function SearchForm({ label, onSearch }: { label: string; onSearch: (q: string) => void }) {
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(String(new FormData(e.currentTarget).get("q")).trim());
      }}
      className="flex min-w-60 flex-1 gap-2 py-2 sm:max-w-80"
    >
      <input name="q" type="search" aria-label={label} placeholder={label} onChange={(e) => e.target.value === "" && onSearch("")} className="field min-h-10! text-sm!" />
      <button className="btn min-h-10! px-3!">Tìm</button>
    </form>
  );
}

/** Bảng dùng chung; `min` là bề rộng tối thiểu, màn hình hẹp hơn thì cuộn ngang trong khung. */
export function Table({ head, children, busy = false }: { head: [string, "left" | "right"][]; children: ReactNode; busy?: boolean }) {
  return (
    <div className={`overflow-x-auto ${busy ? "opacity-50" : ""}`} aria-busy={busy}>
      <table className="w-full min-w-170 tabular-nums [&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3 [&_th]:font-normal [&_th]:whitespace-nowrap [&_th]:text-muted">
        <thead>
          <tr>
            {head.map(([text, side]) => (
              <th key={text} className={side === "right" ? "text-right" : "text-left"}>
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="px-4 py-16 text-center text-muted">{children}</p>;
