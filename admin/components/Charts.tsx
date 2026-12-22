"use client";

import { useState, type CSSProperties } from "react";
import Lens from "@/components/Lens";

const nth = (i: number) => ({ "--i": i }) as CSSProperties;

/** "2026-12" thành 12/26, "2026-12-05" thành 5/12 */
const markLabel = (m: string) => (m.length > 7 ? `${Number(m.slice(8))}/${Number(m.slice(5, 7))}` : `${Number(m.slice(5))}/${m.slice(2, 4)}`);

/** Mốc trục tròn số: 1, 2, 2.5 hoặc 5 nhân lũy thừa 10. */
function niceTop(max: number) {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
  return { step, top: Math.max(step, Math.ceil(max / step) * step) };
}

export interface Mark {
  moc: string;
  value: number;
  /** dòng phụ trong ô chú thích */
  note?: string;
}

/** Một chỉ số theo ngày hoặc tháng. */
export function Columns({ data, format, empty, partial }: { data: Mark[]; format: (n: number) => string; empty: string; partial?: string }) {
  const [at, setAt] = useState<number | null>(null);
  if (data.every((d) => d.value === 0)) return <p className="py-14 text-center text-muted">{empty}</p>;
  const every = Math.ceil(data.length / 10);
  const { step, top } = niceTop(Math.max(...data.map((d) => d.value)));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).filter((t) => step >= 1 || Number.isInteger(t));
  const on = at === null ? null : data[at];
  return (
    <figure>
      <div className="relative h-56 pl-14" onMouseLeave={() => setAt(null)}>
        {ticks.map((t) => (
          <div key={t} aria-hidden className="absolute right-0 left-14 border-t border-line" style={{ bottom: `${(t / top) * 100}%` }}>
            <span className="absolute -top-2 right-full pr-2 text-xs whitespace-nowrap text-muted tabular-nums">{t ? format(t) : "0"}</span>
          </div>
        ))}
        <div className="relative flex h-full gap-0.5">
          {data.map((d, i) => (
            <button
              key={d.moc}
              onMouseEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              onBlur={() => setAt(null)}
              aria-label={`${d.moc.length > 7 ? "Ngày" : "Tháng"} ${markLabel(d.moc)}: ${format(d.value)}${d.note ? `, ${d.note}` : ""}`}
              className="flex h-full min-w-0 flex-1 cursor-default! items-end justify-center"
            >
              <span
                className={`bar grow-up w-full max-w-7 rounded-t-md ${at !== null ? (at === i ? "brightness-115" : "opacity-40") : d.moc === partial ? "opacity-55" : ""}`}
                style={{ ...nth(i), height: `${(d.value / top) * 100}%` }}
              />
            </button>
          ))}
        </div>
        {on && at !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-xl border border-line bg-solid px-3 py-2 text-xs whitespace-nowrap shadow-xl"
            style={at < data.length / 2 ? { left: `calc(3.5rem + (100% - 3.5rem) * ${(at + 1) / data.length})` } : { right: `calc((100% - 3.5rem) * ${1 - at / data.length})` }}
          >
            <span className="block font-semibold">
              {on.moc.length > 7 ? "Ngày" : "Tháng"} {markLabel(on.moc)}
            </span>
            {format(on.value)}
            {on.note && <span className="block">{on.note}</span>}
          </div>
        )}
      </div>
      <div aria-hidden className="mt-1.5 flex gap-0.5 pl-14 text-center text-xs text-muted tabular-nums">
        {data.map((d, i) => (
          <span key={d.moc} className="relative h-4 min-w-0 flex-1">
            {i % every === 0 && (
              <span className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap ${(i / every) % 2 ? "max-sm:hidden" : ""}`}>{markLabel(d.moc)}</span>
            )}
          </span>
        ))}
      </div>
      {data.some((d) => d.moc === partial) && <figcaption className="mt-2 text-xs text-muted">Cột nhạt là tháng này, chưa hết tháng.</figcaption>}
    </figure>
  );
}

export function RankBars({ data }: { data: { label: string; value: number; note: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0) return <p className="py-8 text-center text-muted">Chưa có dữ liệu.</p>;
  return (
    <ul className="space-y-2.5">
      {data.map((d, i) => (
        <li key={d.label}>
          <span className="flex justify-between gap-3">
            <span className="truncate">{d.label}</span>
            <span className="shrink-0 tabular-nums">{d.note}</span>
          </span>
          <span aria-hidden className="bar-flat grow-right mt-1.5 block h-1.5 rounded-full" style={{ ...nth(i), width: `${Math.max(0.5, (d.value / max) * 100)}%` }} />
        </li>
      ))}
    </ul>
  );
}

/** Ô số: giá trị, và mức thay đổi so với kỳ trước nếu có. `goodDown` cho chỉ số càng thấp càng tốt. */
export function Stat({ label, value, now, before, goodDown = false }: { label: string; value: string; now?: number; before?: number; goodDown?: boolean }) {
  const change = now !== undefined && before ? (now - before) / before : null;
  return (
    <div className="lens tilt relative rounded-3xl p-4 sm:px-5">
      <Lens />
      <p className="text-muted">{label}</p>
      <p className="mt-1 text-2xl leading-9 font-semibold sm:text-3xl">
        <span className="sr-only">{value}</span>
        <span key={value} aria-hidden>
          {[...value].map((c, i) => (
            <span key={i} className="roll" style={nth(i)}>
              {c}
            </span>
          ))}
        </span>
      </p>
      {change !== null && (
        <p className={`text-xs ${Math.abs(change) < 0.0005 ? "text-muted" : change > 0 !== goodDown ? "text-fresh" : "text-price"}`}>
          {change >= 0 ? "Tăng" : "Giảm"} {Math.abs(change * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% so với kỳ trước
        </p>
      )}
    </div>
  );
}
