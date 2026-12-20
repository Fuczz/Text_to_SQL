"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { RequireRole } from "@/components/AppShell";
import Benchmark from "@/components/Benchmark";
import StatTile from "@/components/StatTile";
import StatusBadge, { STATUS_LABEL } from "@/components/StatusBadge";
import { getAdminLogs, getAiOverview } from "@/lib/api";
import { useSession } from "@/lib/session";
import { countPerDay, formatPercent, formatSeconds, median, percentile } from "@/lib/stats";
import { ROLE_LABEL, type AiOverview, type AskStatus, type LogItem } from "@/lib/types";

// Thư viện biểu đồ nặng (khoảng 140 KB nén): chỉ tải khi cần vẽ.
const QueriesPerDay = dynamic(() => import("@/components/QueriesPerDay"), { ssr: false, loading: () => <div className="h-56" /> });

const NUM = new Intl.NumberFormat("vi-VN");
const STATUSES: AskStatus[] = ["ok", "needs_clarification", "needs_approval", "blocked", "error"];
const RANGES = [
  { key: "all", label: "Tất cả", days: null },
  { key: "1", label: "24 giờ", days: 1 },
  { key: "7", label: "7 ngày", days: 7 },
  { key: "30", label: "30 ngày", days: 30 },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];
const NO_MODEL = "(không ghi model)";

const latencies = (rows: LogItem[]) => rows.flatMap((l) => (l.latency_ms === null ? [] : [l.latency_ms]));
const tokenSum = (rows: LogItem[]) => rows.reduce((n, l) => n + (l.tokens ?? 0), 0);
const withTokens = (rows: LogItem[]) => rows.filter((l) => l.tokens !== null).length;

function Panel({ title, i, children, aside }: { title: string; i: number; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="frost step mt-4 rounded-3xl p-5" style={{ "--i": i } as CSSProperties}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const usd = (n: number | null) => (n === null ? "chưa có giá" : `$${n.toLocaleString("vi-VN", { maximumFractionDigits: n < 1 ? 4 : 2 })}`);

interface Bar {
  label: string;
  text: string;
  parts: { value: number; color: string }[];
}

/** Các dòng nhãn, thanh, số; mọi thanh tính theo cùng một mức lớn nhất. */
function Bars({ rows }: { rows: Bar[] }) {
  const max = Math.max(...rows.map((r) => r.parts.reduce((n, p) => n + p.value, 0))) || 1;
  return (
    <ul className="space-y-3 text-sm">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex flex-wrap justify-between gap-x-3">
            <span>{r.label}</span>
            <span className="text-muted tabular-nums">{r.text}</span>
          </div>
          <div className="mt-1.5 flex h-2 gap-0.5" aria-hidden>
            {r.parts.map((p, i) => p.value > 0 && <i key={i} className="block rounded-full" style={{ width: `${(100 * p.value) / max}%`, background: p.color }} />)}
          </div>
        </li>
      ))}
    </ul>
  );
}

const None = ({ children }: { children: ReactNode }) => <p className="py-4 text-center text-sm text-muted">{children}</p>;

/** Chi phí, phản hồi và vai trò: backend tính trên toàn bộ nhật ký 30 ngày, không theo bộ lọc phía trên. */
function Overview({ o }: { o: AiOverview }) {
  const rated = o.theo_ngay.filter((d) => d.dung + d.sai > 0).slice(-10);
  return (
    <>
      <Panel
        title="Chi phí AI 30 ngày qua"
        i={13}
        aside={<span className="text-xs text-muted">Ước tính theo bảng giá LiteLLM; dùng gói miễn phí thì không bị tính tiền</span>}
      >
        <p className="text-3xl font-semibold tabular-nums">{usd(o.tong.chi_phi)}</p>
        <p className="mt-1 mb-4 text-sm text-muted">
          {NUM.format(o.tong.so_cau)} câu hỏi, {NUM.format(o.tong.tu_bo_nho)} câu dùng lại SQL đã có nên không tốn tiền.
          {o.tong.chua_co_gia > 0 && ` ${NUM.format(o.tong.chua_co_gia)} câu chưa rõ chi phí (hỏi trước khi hệ thống ghi chi phí, hoặc model chưa có giá).`}
        </p>
        <Bars
          rows={o.theo_model
            .filter((m) => m.tokens > 0)
            .map((m) => ({
              label: m.ten,
              text: `${usd(m.chi_phi)}, ${NUM.format(m.so_cau)} câu, ${NUM.format(m.tokens)} token`,
              parts: [{ value: m.chi_phi ?? 0, color: "var(--chart)" }],
            }))}
        />
      </Panel>
      <div className="grid gap-x-4 md:grid-cols-2">
        <Panel title="Phản hồi Đúng/Sai 30 ngày qua" i={14}>
          {rated.length ? (
            <Bars
              rows={rated.map((d) => ({
                label: `${d.moc.slice(8)}/${d.moc.slice(5, 7)}`,
                text: `${d.dung} đúng, ${d.sai} sai`,
                parts: [
                  { value: d.dung, color: "var(--chart)" },
                  { value: d.sai, color: "var(--danger)" },
                ],
              }))}
            />
          ) : (
            <None>Chưa có ai đánh giá câu trả lời.</None>
          )}
        </Panel>
        <Panel title="Câu hỏi theo vai trò 30 ngày qua" i={15}>
          {o.theo_vai_tro.length ? (
            <Bars
              rows={o.theo_vai_tro.map((r) => ({
                label: ROLE_LABEL[r.ten] ?? r.ten,
                text: `${NUM.format(r.so_cau)} câu`,
                parts: [{ value: r.so_cau, color: "var(--chart)" }],
              }))}
            />
          ) : (
            <None>Chưa có câu hỏi nào.</None>
          )}
        </Panel>
      </div>
    </>
  );
}

function Select<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="well rounded-full px-3 py-2 text-sm text-ink">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Dashboard() {
  const { errorText } = useSession();
  const [logs, setLogs] = useState<LogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [overview, setOverview] = useState<AiOverview | null>(null);
  const [range, setRange] = useState<RangeKey>("all");
  const [model, setModel] = useState("all");
  const [status, setStatus] = useState<AskStatus | "all">("all");

  useEffect(() => {
    let cancelled = false;
    setError(null);
    getAdminLogs()
      .then((data) => !cancelled && setLogs(data))
      .catch((err) => !cancelled && setError(errorText(err)));
    getAiOverview(30)
      .then((data) => !cancelled && setOverview(data))
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [errorText, attempt]);

  const models = useMemo(() => [...new Set((logs ?? []).map((l) => l.model ?? NO_MODEL))].sort(), [logs]);

  const view = useMemo(() => {
    if (!logs) return null;
    const days = RANGES.find((r) => r.key === range)!.days;
    const from = days === null ? undefined : new Date(Date.now() - days * 86_400_000);
    const rows = logs.filter(
      (l) =>
        (!from || new Date(l.created_at) >= from) &&
        (model === "all" || (l.model ?? NO_MODEL) === model) &&
        (status === "all" || l.status === status),
    );
    const count = (s: AskStatus) => rows.filter((l) => l.status === s).length;
    const lat = latencies(rows);

    const byModel = [...new Set(rows.map((l) => l.model ?? NO_MODEL))].sort().map((name) => {
      const r = rows.filter((l) => (l.model ?? NO_MODEL) === name);
      return {
        name,
        total: r.length,
        ok: r.filter((l) => l.status === "ok").length,
        p50: median(latencies(r)),
        tokens: tokenSum(r),
        avgTokens: withTokens(r) ? Math.round(tokenSum(r) / withTokens(r)) : null,
      };
    });

    return {
      rows,
      count,
      p50: median(lat),
      p95: percentile(lat, 95),
      tokens: tokenSum(rows),
      avgTokens: withTokens(rows) ? Math.round(tokenSum(rows) / withTokens(rows)) : null,
      perDay: countPerDay(
        rows.map((l) => l.created_at),
        from && days !== 1 ? from : undefined,
      ),
      byModel,
    };
  }, [logs, range, model, status]);

  const filtered = range !== "all" || model !== "all" || status !== "all";

  return (
    <main className="mx-auto max-w-6xl px-3 pb-16 pt-8 sm:px-4">
      <h1 className="step text-3xl font-semibold tracking-tight">Tổng quan hệ thống</h1>
      <p className="step mt-1 text-muted" style={{ "--i": 2 } as CSSProperties}>
        Tính trên 200 truy vấn gần nhất (giới hạn hiện tại của API <code>/admin/logs</code>). Xem từng truy vấn ở trang{" "}
        <Link href="/admin/logs" className="text-accent underline-offset-4 hover:underline">
          Nhật ký
        </Link>
        .
      </p>

      <div role="group" aria-label="Bộ lọc" className="step mt-5 flex flex-wrap items-center gap-x-4 gap-y-2" style={{ "--i": 3 } as CSSProperties}>
        <div role="group" aria-label="Khoảng thời gian" className="flex flex-wrap gap-1.5">
          {RANGES.map((r) => (
            <button key={r.key} onClick={() => setRange(r.key)} aria-pressed={range === r.key} className="chip rounded-full px-3.5 py-1.5 text-sm font-semibold">
              {r.label}
            </button>
          ))}
        </div>
        <Select label="Model" value={model} onChange={setModel} options={[{ value: "all", label: "Tất cả" }, ...models.map((m) => ({ value: m, label: m }))]} />
        <Select
          label="Trạng thái"
          value={status}
          onChange={setStatus}
          options={[{ value: "all" as const, label: "Tất cả" }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]}
        />
        {filtered && (
          <button
            onClick={() => {
              setRange("all");
              setModel("all");
              setStatus("all");
            }}
            className="text-sm text-muted underline-offset-4 hover:underline"
          >
            Bỏ lọc
          </button>
        )}
      </div>

      {error && (
        <div className="frost rise mt-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-4">
          <p role="alert" className="text-danger">
            Không tải được số liệu: {error}
          </p>
          <button onClick={() => setAttempt((n) => n + 1)} className="btn rounded-full px-4 py-2 text-sm font-semibold">
            Thử lại
          </button>
        </div>
      )}

      {!logs && !error && (
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Đang tải">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="frost space-y-3 rounded-3xl px-5 py-5">
              <div className="skeleton w-2/3" />
              <div className="skeleton h-6! w-1/2" />
            </div>
          ))}
        </div>
      )}

      {logs && view && logs.length === 0 && <p className="frost rise mt-6 rounded-3xl px-5 py-8 text-center text-muted">Chưa có truy vấn nào.</p>}

      {logs && view && logs.length > 0 && view.rows.length === 0 && (
        <p className="frost rise mt-6 rounded-3xl px-5 py-8 text-center text-muted">Không có truy vấn nào khớp bộ lọc.</p>
      )}

      {view && view.rows.length > 0 && (
        <>
          <section aria-label="Chỉ số" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile i={4} label="Tổng truy vấn" value={NUM.format(view.rows.length)} />
            {STATUSES.map((s, k) => (
              <StatTile
                key={s}
                i={5 + k}
                label={<StatusBadge status={s} />}
                value={NUM.format(view.count(s))}
                note={formatPercent(view.count(s), view.rows.length)}
              />
            ))}
            <StatTile i={9} label="Độ trễ trung vị" value={formatSeconds(view.p50)} note={`95% truy vấn dưới ${formatSeconds(view.p95)}`} />
            <StatTile
              wide
              i={10}
              label="Token đã dùng"
              value={NUM.format(view.tokens)}
              note={view.avgTokens === null ? undefined : `TB ${NUM.format(view.avgTokens)} / truy vấn`}
            />
          </section>

          <Panel title="Số truy vấn theo ngày" i={11}>
            <QueriesPerDay data={view.perDay} />
          </Panel>

          <Panel title="Theo model" i={12}>
            <div className="overflow-auto rounded-2xl border border-line">
              <table className="w-full text-sm">
                <thead className="bg-solid text-left">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Model</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Số truy vấn</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Thành công</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Độ trễ trung vị</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Token TB</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Tổng token</th>
                  </tr>
                </thead>
                <tbody>
                  {view.byModel.map((m) => (
                    <tr key={m.name} className="border-t border-line">
                      <td className="px-4 py-2.5">{m.name}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{NUM.format(m.total)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatPercent(m.ok, m.total)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatSeconds(m.p50)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{m.avgTokens === null ? "—" : NUM.format(m.avgTokens)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{NUM.format(m.tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {overview && <Overview o={overview} />}

      <Panel title="Benchmark các model" i={16}>
        <Benchmark />
      </Panel>
    </main>
  );
}

export default function AdminDashboardPage() {
  return (
    <RequireRole roles={["admin"]}>
      <Dashboard />
    </RequireRole>
  );
}
