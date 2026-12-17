"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { RequireRole } from "@/components/AppShell";
import QueriesPerDay from "@/components/QueriesPerDay";
import StatusBadge, { STATUS_LABEL } from "@/components/StatusBadge";
import { getAdminLogs } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { AskStatus, LogItem } from "@/lib/types";

const TIME = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const DAY = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit" });
const NUM = new Intl.NumberFormat("vi-VN");
const STATUSES: AskStatus[] = ["ok", "needs_clarification", "blocked", "error"];

function median(values: number[]) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Ngày theo giờ máy người xem, dạng yyyy-mm-dd để sắp xếp. */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Stat({ label, value, note, i }: { label: React.ReactNode; value: string; note?: string; i: number }) {
  return (
    <div className="frost step rounded-3xl px-5 py-4" style={{ "--i": i } as CSSProperties}>
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted">{note}</div>}
    </div>
  );
}

function Logs() {
  const { errorText } = useSession();
  const [logs, setLogs] = useState<LogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<AskStatus | "all">("all");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    getAdminLogs()
      .then((data) => !cancelled && setLogs(data))
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [errorText, attempt]);

  const stats = useMemo(() => {
    if (!logs) return null;
    const count = (s: AskStatus) => logs.filter((l) => l.status === s).length;
    const share = (n: number) => (logs.length ? `${Math.round((n / logs.length) * 100)}%` : "0%");
    const lat = median(logs.flatMap((l) => (l.latency_ms === null ? [] : [l.latency_ms])));

    // Đủ mọi ngày từ cũ nhất tới mới nhất, kể cả ngày không có truy vấn
    const perDay = new Map<string, number>();
    for (const l of logs) perDay.set(dayKey(new Date(l.created_at)), (perDay.get(dayKey(new Date(l.created_at))) ?? 0) + 1);
    const days: { ngay: string; so_truy_van: number }[] = [];
    if (logs.length) {
      const times = logs.map((l) => new Date(l.created_at).getTime());
      const d = new Date(Math.min(...times));
      d.setHours(0, 0, 0, 0);
      const end = new Date(Math.max(...times));
      for (; d <= end; d.setDate(d.getDate() + 1)) days.push({ ngay: DAY.format(d), so_truy_van: perDay.get(dayKey(d)) ?? 0 });
    }
    return { count, share, lat, days };
  }, [logs]);

  const shown = (logs ?? []).filter((l) => status === "all" || l.status === status);

  return (
    <main className="mx-auto max-w-6xl px-3 pb-16 pt-8 sm:px-4">
      <h1 className="step text-3xl font-semibold tracking-tight">Nhật ký truy vấn</h1>
      <p className="step mt-1 text-muted" style={{ "--i": 2 } as CSSProperties}>
        Số liệu tính trên 200 truy vấn gần nhất của mọi người dùng (giới hạn hiện tại của API <code>/admin/logs</code>).
      </p>

      {error && (
        <div className="frost rise mt-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-4">
          <p role="alert" className="text-danger">
            Không tải được nhật ký: {error}
          </p>
          <button onClick={() => setAttempt((n) => n + 1)} className="btn rounded-full px-4 py-2 text-sm font-semibold">
            Thử lại
          </button>
        </div>
      )}

      {!logs && !error && (
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6" aria-label="Đang tải">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="frost space-y-3 rounded-3xl px-5 py-5">
              <div className="skeleton w-2/3" />
              <div className="skeleton h-6! w-1/2" />
            </div>
          ))}
        </div>
      )}

      {logs && stats && logs.length === 0 && (
        <p className="frost rise mt-6 rounded-3xl px-5 py-8 text-center text-muted">Chưa có truy vấn nào.</p>
      )}

      {logs && stats && logs.length > 0 && (
        <>
          <section aria-label="Chỉ số" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Stat i={3} label="Tổng truy vấn" value={NUM.format(logs.length)} />
            {STATUSES.map((s, k) => (
              <Stat key={s} i={4 + k} label={<StatusBadge status={s} />} value={NUM.format(stats.count(s))} note={stats.share(stats.count(s))} />
            ))}
            <Stat
              i={8}
              label="Độ trễ trung vị"
              value={stats.lat === null ? "—" : `${(stats.lat / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} s`}
            />
          </section>

          <section className="frost step mt-4 rounded-3xl p-5" style={{ "--i": 9 } as CSSProperties}>
            <h2 className="mb-3 font-semibold">Số truy vấn theo ngày</h2>
            <QueriesPerDay data={stats.days} />
          </section>

          <section className="frost step mt-4 rounded-3xl p-5" style={{ "--i": 10 } as CSSProperties}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">Chi tiết</h2>
              <div role="group" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-1.5">
                {(["all", ...STATUSES] as const).map((f) => (
                  <button key={f} onClick={() => setStatus(f)} aria-pressed={status === f} className="chip rounded-full px-3.5 py-1.5 text-sm font-semibold">
                    {f === "all" ? "Tất cả" : STATUS_LABEL[f]}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[32rem] overflow-auto rounded-2xl border border-line">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-[1] bg-solid text-left">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Thời gian</th>
                    <th className="px-4 py-2.5 font-semibold">Câu hỏi</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Trạng thái</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Model</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Độ trễ</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Số lần thử</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Token</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((l) => (
                    <tr key={l.id} className="border-t border-line align-top transition-colors hover:bg-accent/10">
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted tabular-nums">
                        <time dateTime={l.created_at}>{TIME.format(new Date(l.created_at))}</time>
                      </td>
                      <td className="min-w-64 px-4 py-2.5">
                        {l.question}
                        {l.blocked_reason && <div className="mt-0.5 text-xs text-danger">{l.blocked_reason}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={l.status} />
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted">{l.model ?? "—"}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                        {l.latency_ms === null ? "—" : `${NUM.format(l.latency_ms)} ms`}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{l.attempts}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{l.tokens === null ? "—" : NUM.format(l.tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length === 0 && <p className="px-4 py-6 text-center text-muted">Không có truy vấn nào khớp bộ lọc.</p>}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

export default function AdminLogsPage() {
  return (
    <RequireRole roles={["admin"]}>
      <Logs />
    </RequireRole>
  );
}
