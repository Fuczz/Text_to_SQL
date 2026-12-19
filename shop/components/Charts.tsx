"use client";

import { useState } from "react";
import { formatVnd, shortVnd } from "@/lib/shop";

const NUM = new Intl.NumberFormat("vi-VN");
/** "2026-12" thành 12/26, "2026-12-05" thành 5/12 */
const markLabel = (m: string) => (m.length > 7 ? `${Number(m.slice(8))}/${Number(m.slice(5, 7))}` : `${Number(m.slice(5))}/${m.slice(2, 4)}`);

/** Mốc trục tròn số: 1, 2, 2.5 hoặc 5 nhân lũy thừa 10. */
function niceTop(max: number) {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
  return { step, top: Math.max(step, Math.ceil(max / step) * step) };
}

/** Doanh thu theo mốc tháng hoặc ngày. */
export function RevenueBars({ data, partial }: { data: { moc: string; doanh_thu: number; so_don: number }[]; partial?: string }) {
  const [at, setAt] = useState<number | null>(null);
  if (data.every((d) => d.doanh_thu === 0)) return <p className="py-16 text-center text-muted">Chưa có doanh thu trong khoảng này.</p>;
  const every = Math.ceil(data.length / 10);
  const { step, top } = niceTop(Math.max(...data.map((d) => d.doanh_thu)));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const on = at === null ? null : data[at];
  return (
    <figure>
      <div className="relative h-56 pl-14" onMouseLeave={() => setAt(null)}>
        {ticks.map((t) => (
          <div key={t} aria-hidden className="absolute right-0 left-14 border-t border-line" style={{ bottom: `${(t / top) * 100}%` }}>
            <span className="absolute -top-2 right-full pr-2 text-xs whitespace-nowrap text-muted tabular-nums">{t ? shortVnd(t) : "0"}</span>
          </div>
        ))}
        <div className="relative flex h-full gap-0.5">
          {data.map((d, i) => (
            <button
              key={d.moc}
              onMouseEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              onBlur={() => setAt(null)}
              aria-label={`${d.moc.length > 7 ? "Ngày" : "Tháng"} ${markLabel(d.moc)}: ${formatVnd(d.doanh_thu)}, ${NUM.format(d.so_don)} đơn`}
              className="flex h-full flex-1 cursor-default! items-end justify-center"
            >
              <span
                className={`w-full max-w-7 rounded-t-sm ${d.moc === partial ? "bg-brand/45" : "bg-brand"} ${at !== null && at !== i ? "opacity-40" : ""}`}
                style={{ height: `${(d.doanh_thu / top) * 100}%` }}
              />
            </button>
          ))}
        </div>
        {on && at !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-sm bg-ink px-3 py-2 text-xs whitespace-nowrap text-white"
            style={at < data.length / 2 ? { left: `calc(3.5rem + (100% - 3.5rem) * ${(at + 1) / data.length})` } : { right: `calc((100% - 3.5rem) * ${1 - at / data.length})` }}
          >
            <span className="block font-semibold">{on.moc.length > 7 ? "Ngày" : "Tháng"} {markLabel(on.moc)}</span>
            {formatVnd(on.doanh_thu)}
            <span className="block">{NUM.format(on.so_don)} đơn</span>
          </div>
        )}
      </div>
      <div aria-hidden className="mt-1.5 flex gap-0.5 pl-14 text-center text-xs text-muted tabular-nums">
        {data.map((d, i) => (
          <span key={d.moc} className={`min-w-0 flex-1 whitespace-nowrap ${i % every ? "invisible w-0" : i % (every * 3) && every > 1 ? "max-sm:invisible" : every === 1 && i % 2 ? "max-sm:invisible" : ""}`}>
            {markLabel(d.moc)}
          </span>
        ))}
      </div>
      {data.some((d) => d.moc === partial) && <figcaption className="mt-2 text-xs text-muted">Cột nhạt là tháng này, chưa hết tháng.</figcaption>}
    </figure>
  );
}

export function RankBars({ data }: { data: { label: string; value: number; note: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-3">
      {data.map((d) => (
        <li key={d.label}>
          <span className="flex justify-between gap-3">
            <span className="truncate">{d.label}</span>
            <span className="shrink-0 tabular-nums">{d.note}</span>
          </span>
          <span aria-hidden className="mt-1 block h-2 rounded-r-sm bg-brand" style={{ width: `${Math.max(0.5, (d.value / max) * 100)}%` }} />
        </li>
      ))}
    </ul>
  );
}

export function Stat({ label, value, alert = false, onClick }: { label: string; value: string; alert?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className={`block text-2xl leading-8 font-semibold ${alert ? "text-brand" : ""}`}>{value}</span>
      <span className="text-muted">{label}</span>
    </>
  );
  const cls = "card block w-full p-4 text-left";
  return onClick ? (
    <button onClick={onClick} className={`${cls} hover:shadow-md`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
