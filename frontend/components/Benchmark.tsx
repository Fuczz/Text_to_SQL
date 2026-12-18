"use client";

import { useId, useState } from "react";
import { formatPercent, formatSeconds } from "@/lib/stats";

/** Phần tóm tắt trong file JSON mà eval/run_eval.py ghi vào eval/results/. */
interface Group {
  correct: number;
  correct_relaxed: number;
  total: number;
}
interface EvalSummary {
  model: string;
  total: number;
  correct: number;
  correct_relaxed: number;
  by_difficulty?: Partial<Record<"easy" | "medium" | "hard", Group>>;
  avg_latency_ms: number | null;
  avg_tokens: number | null;
}
interface Run extends EvalSummary {
  file: string;
}

const FULL_SET = 150;
const NUM = new Intl.NumberFormat("vi-VN");
const LEVELS = [
  ["easy", "Dễ"],
  ["medium", "Trung bình"],
  ["hard", "Khó"],
] as const;

function parse(text: string, file: string): Run {
  const d = JSON.parse(text) as Partial<EvalSummary>;
  if (typeof d.model !== "string" || typeof d.total !== "number" || typeof d.correct !== "number") {
    throw new Error(`${file}: không phải file kết quả của run_eval.py`);
  }
  return {
    file,
    model: d.model,
    total: d.total,
    correct: d.correct,
    correct_relaxed: d.correct_relaxed ?? d.correct,
    by_difficulty: d.by_difficulty,
    avg_latency_ms: d.avg_latency_ms ?? null,
    avg_tokens: d.avg_tokens ?? null,
  };
}

/**
 * So sánh kết quả benchmark giữa các model. Chỉ hiển thị số liệu thực nghiệm từ file
 * do run_eval.py sinh ra; file đọc ngay trên trình duyệt, không gửi đi đâu.
 */
export default function Benchmark() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  async function load(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const loaded: Run[] = [];
    const problems: string[] = [];
    for (const f of Array.from(files)) {
      try {
        loaded.push(parse(await f.text(), f.name));
      } catch (e) {
        problems.push(e instanceof SyntaxError ? `${f.name}: không đọc được JSON` : (e as Error).message);
      }
    }
    if (problems.length) setError(problems.join(" · "));
    setRuns((prev) => [...prev.filter((r) => !loaded.some((n) => n.file === r.file)), ...loaded]);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={inputId} className="btn cursor-pointer rounded-full px-4 py-2 text-sm font-semibold">
          Chọn file kết quả…
        </label>
        <input
          id={inputId}
          type="file"
          accept="application/json,.json"
          multiple
          className="sr-only"
          onChange={(e) => {
            void load(e.target.files);
            e.target.value = "";
          }}
        />
        {runs.length > 0 && (
          <button onClick={() => setRuns([])} className="text-sm text-muted underline-offset-4 hover:underline">
            Xóa bảng
          </button>
        )}
        <p className="text-sm text-muted">
          File JSON trong <code>eval/results/</code> do <code>run_eval.py</code> sinh ra. Có thể chọn nhiều file để so sánh model.
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}

      {runs.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
          Chưa có kết quả benchmark. Trang không hiển thị số liệu minh họa: chạy <code>python eval/run_eval.py --model …</code> cho từng model rồi
          chọn file kết quả ở trên.
        </p>
      ) : (
        <div className="mt-4 overflow-auto rounded-2xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-solid text-left">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Model</th>
                <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Số câu</th>
                <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Đúng (chặt)</th>
                <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Đúng (đủ cột)</th>
                {LEVELS.map(([, label]) => (
                  <th key={label} className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">
                    {label}
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Độ trễ TB</th>
                <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Token TB</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.file} className="border-t border-line align-top">
                  <td className="min-w-60 px-4 py-2.5">
                    <div className="font-semibold">{r.model}</div>
                    <div className="text-xs text-muted">
                      Thực nghiệm · {r.file}
                      {r.total < FULL_SET && <span className="text-warn"> · chạy thử {r.total} câu, chưa đủ bộ {FULL_SET}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{NUM.format(r.total)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatPercent(r.correct, r.total)}
                    <div className="text-xs text-muted">
                      {r.correct}/{r.total}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatPercent(r.correct_relaxed, r.total)}</td>
                  {LEVELS.map(([key]) => {
                    const g = r.by_difficulty?.[key];
                    return (
                      <td key={key} className="px-4 py-2.5 text-right tabular-nums">
                        {g ? formatPercent(g.correct, g.total) : "—"}
                        {g && (
                          <div className="text-xs text-muted">
                            {g.correct}/{g.total}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{formatSeconds(r.avg_latency_ms)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.avg_tokens === null ? "—" : NUM.format(r.avg_tokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
