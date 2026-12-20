"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { SMALL_BUTTON } from "@/components/Page";
import { analyse } from "@/lib/api";
import type { Analysis, AskResponse, Metric } from "@/lib/types";
import { useAction } from "@/lib/use-load";

const DayChart = dynamic(() => import("@/components/DayChart"), { ssr: false, loading: () => <div className="h-64" /> });

const number = (digits: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits });

export function show(value: number, unit: string): string {
  const size = Math.abs(value);
  if (unit === "ty_le") return `${number(1).format(value * 100)}%`;
  if (unit !== "doanh_thu") return number(size >= 1000 ? 0 : 1).format(value);
  if (size >= 1e9) return `${number(2).format(value / 1e9)} tỷ đ`;
  return size >= 1e6 ? `${number(1).format(value / 1e6)} triệu đ` : `${number(0).format(value)} đ`;
}

/** Mức chênh lệch, luôn kèm dấu. Chênh lệch giữa hai tỷ lệ đọc là điểm phần trăm. */
function gap(value: number, unit: string): string {
  const text = unit === "ty_le" ? `${number(2).format(Math.abs(value) * 100)} điểm %` : show(Math.abs(value), unit);
  return `${value < 0 ? "−" : "+"}${text}`;
}

const barColor = (value: number) => (value < 0 ? "bg-warn" : "bg-[var(--chart)]");

export default function AnalysisView({ analysis, onResult }: { analysis: Analysis; onResult?: (r: AskResponse) => void }) {
  const [head, ...rest] = analysis.conclusion;
  return (
    <div className="space-y-7">
      <section className="max-w-[68ch] space-y-3 leading-relaxed">
        {!!analysis.scope.length && <p className="text-sm text-muted">Phạm vi: {analysis.scope.join(", ")}</p>}
        <p className="text-lg font-semibold text-balance">{head}</p>
        {!!rest.length && (
          <ul className="list-disc space-y-1.5 pl-5">
            {rest.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {analysis.notes.map((note) => (
          <p key={note} className="text-sm text-warn">
            {note}
          </p>
        ))}
      </section>

      {!!analysis.factors.length && <Waterfall analysis={analysis} />}
      {!!analysis.dimensions.length && <Dimensions analysis={analysis} />}
      {!!analysis.days.length && (
        <section>
          <h3 className="font-semibold">Từng ngày trong kỳ</h3>
          <DayChart analysis={analysis} />
        </section>
      )}
      {onResult && <Adjust analysis={analysis} onResult={onResult} />}

      <div className="space-y-3 text-sm text-muted">
        <p className="max-w-[68ch]">
          Phân tích này cho biết thay đổi nằm ở đâu. Lý do phía sau (khuyến mãi, thời tiết, đối thủ…) không có trong dữ liệu nên cần bạn kiểm chứng thêm.
        </p>
        <details>
          <summary className="w-fit cursor-pointer font-medium transition-colors hover:text-ink">Xem {analysis.queries.length} câu SQL đã chạy</summary>
          {analysis.queries.map((sql) => (
            <pre key={sql} className="mt-3 overflow-x-auto rounded-2xl bg-[#071c25] p-4 leading-relaxed whitespace-pre-wrap text-[#d9eef5]">
              {sql}
            </pre>
          ))}
        </details>
      </div>
    </div>
  );
}

/** Đi từ kỳ trước tới kỳ này, mỗi yếu tố đẩy lên hay kéo xuống bao nhiêu. */
function Waterfall({ analysis }: { analysis: Analysis }) {
  const { total, factors, unit, baseline, current } = analysis;
  const steps = factors.map((f, i) => {
    const from = total.before + factors.slice(0, i).reduce((sum, x) => sum + x.contribution, 0);
    return { ...f, from, to: from + f.contribution };
  });
  const top = Math.max(total.before, total.after, ...steps.map((s) => Math.max(s.from, s.to)));
  const x = (value: number) => `${(100 * Math.max(0, value)) / top}%`;
  const whole = (label: string, value: number) => (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[13rem_1fr_8rem]">
      <span className="font-semibold first-letter:uppercase">{label}</span>
      <span className="order-last col-span-2 h-5 sm:order-none sm:col-span-1">
        <span className="block h-full rounded-md bg-ink/45" style={{ width: x(value) }} />
      </span>
      <span className="text-right font-semibold tabular-nums">{show(value, unit)}</span>
    </li>
  );
  return (
    <section>
      <h3 className="font-semibold">Yếu tố nào làm thay đổi</h3>
      <ul className="mt-3 space-y-3 text-sm">
        {whole(baseline.name, total.before)}
        {steps.map((s) => (
          <li key={s.name} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[13rem_1fr_8rem]">
            <span>
              {s.name}
              <span className="block text-muted">
                {show(s.before, s.unit)} → {show(s.after, s.unit)}
              </span>
            </span>
            <span className="relative order-last col-span-2 h-5 sm:order-none sm:col-span-1">
              <span
                className={`absolute inset-y-0 min-w-0.5 rounded-md ${barColor(s.contribution)}`}
                style={{ left: x(Math.min(s.from, s.to)), width: x(Math.abs(s.contribution)) }}
              />
            </span>
            <span className="text-right tabular-nums">{gap(s.contribution, unit)}</span>
          </li>
        ))}
        {whole(current.name, total.after)}
      </ul>
    </section>
  );
}

/** Nhóm nào góp vào thay đổi, xem lần lượt theo từng cách chia. */
function Dimensions({ analysis }: { analysis: Analysis }) {
  const [chosen, setChosen] = useState(0);
  const { dimensions, unit } = analysis;
  const dim = dimensions[chosen];
  const widest = Math.max(...dim.groups.map((g) => Math.abs(g.contribution))) || 1;
  return (
    <section>
      <h3 className="font-semibold">Nhóm nào góp vào thay đổi</h3>
      <div className="mt-3 flex flex-wrap gap-2 text-sm" role="group" aria-label="Chia theo">
        {dimensions.map((d, i) => (
          <button
            key={d.name}
            aria-pressed={i === chosen}
            onClick={() => setChosen(i)}
            className={`chip rounded-full px-3.5 py-1.5 font-semibold ${i === chosen ? "outline-2 outline-accent" : ""}`}
          >
            {d.name}
          </button>
        ))}
      </div>
      <ul className="mt-4 space-y-3 text-sm">
        {dim.groups.map((g) => (
          <li key={g.name} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[16rem_1fr_8rem]">
            <span className="min-w-0">
              <span className={`block truncate ${g.standout || g.dominant ? "font-semibold" : ""}`} title={g.name}>
                {g.name}
              </span>
              <span className="block text-muted">
                {show(g.before, unit)} → {show(g.after, unit)}
                {g.standout && <span className="text-ink"> · lệch hẳn mức chung</span>}
                {g.dominant && <span className="text-ink"> · gánh phần lớn, ít đơn</span>}
              </span>
            </span>
            {/* Vạch giữa là 0: giảm về bên trái, tăng về bên phải. */}
            <span className="relative order-last col-span-2 h-4 sm:order-none sm:col-span-1">
              <span className="absolute inset-y-[-3px] left-1/2 w-px bg-line" />
              <span
                className={`absolute inset-y-0 min-w-0.5 rounded-sm ${barColor(g.contribution)}`}
                style={{
                  width: `${(50 * Math.abs(g.contribution)) / widest}%`,
                  ...(g.contribution < 0 ? { right: "50%" } : { left: "50%" }),
                }}
              />
            </span>
            <span className="text-right tabular-nums">{gap(g.contribution, unit)}</span>
          </li>
        ))}
      </ul>
      {(dim.note || dim.more > 0) && (
        <p className="mt-3 text-sm text-muted">
          {dim.more > 0 && `Còn ${dim.more} nhóm nữa có mức góp nhỏ hơn. `}
          {dim.note}
        </p>
      )}
    </section>
  );
}

const METRICS: [Metric, string][] = [
  ["doanh_thu", "Doanh thu"],
  ["so_don", "Số đơn"],
  ["ty_le_huy", "Tỷ lệ hủy đơn"],
  ["ty_le_tra_hang", "Tỷ lệ trả hàng"],
  ["ty_le_tre_han", "Tỷ lệ giao trễ"],
];
const SELECT = "well rounded-full px-3 py-2 text-sm text-ink";

const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
const month = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

/** Đổi chỉ số hay kỳ so sánh. Không gọi AI. */
function Adjust({ analysis, onResult }: { analysis: Analysis; onResult: (r: AskResponse) => void }) {
  const { busy, error, run } = useAction();
  const [metric, setMetric] = useState(analysis.metric);
  const [start, setStart] = useState(index(analysis.current.from));
  const [length, setLength] = useState(index(analysis.current.to) - index(analysis.current.from) + 1);
  const [back, setBack] = useState(index(analysis.current.from) - index(analysis.baseline.from));
  const now = new Date();
  const latest = now.getFullYear() * 12 + now.getMonth();
  const starts = Array.from({ length: 24 }, (_, i) => latest - i);
  if (!starts.includes(start)) starts.push(start);
  const lengths = [...new Set([1, 3, 6, 12, length])].sort((a, b) => a - b);
  const backs = [...new Set([length, 12, back])].filter((b) => b >= length);
  const span = (from: number) => {
    const name = (i: number) => `${(i % 12) + 1}/${Math.floor(i / 12)}`;
    return length === 1 ? name(from) : `${name(from)} đến ${name(from + length - 1)}`;
  };
  const effectiveBack = backs.includes(back) ? back : length;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const { shop, province, channel } = analysis;
          const base = start - effectiveBack;
          onResult(
            await analyse({
              metric,
              current: [month(start), month(start + length - 1)],
              baseline: [month(base), month(base + length - 1)],
              shop,
              province,
              channel,
            }),
          );
        });
      }}
      className="space-y-3"
    >
      <h3 className="font-semibold">Phân tích kỳ khác</h3>
      <div className="flex flex-wrap items-center gap-2.5 text-sm">
        <select aria-label="Chỉ số" value={metric} onChange={(e) => setMetric(e.target.value as Metric)} className={SELECT}>
          {METRICS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select aria-label="Độ dài mỗi kỳ" value={length} onChange={(e) => setLength(Number(e.target.value))} className={SELECT}>
          {lengths.map((n) => (
            <option key={n} value={n}>
              {n} tháng
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2">
          từ
          <select value={start} onChange={(e) => setStart(Number(e.target.value))} className={SELECT}>
            {starts.map((i) => (
              <option key={i} value={i}>
                tháng {(i % 12) + 1}/{Math.floor(i / 12)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          so với
          <select value={effectiveBack} onChange={(e) => setBack(Number(e.target.value))} className={SELECT}>
            {backs.map((b) => (
              <option key={b} value={b}>
                {b === 12 ? "cùng kỳ năm trước" : b === length ? "kỳ liền trước" : "kỳ đã chọn"} ({span(start - b)})
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={busy} className={`${SMALL_BUTTON} btn-primary`}>
          {busy ? "Đang phân tích..." : "Phân tích"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
