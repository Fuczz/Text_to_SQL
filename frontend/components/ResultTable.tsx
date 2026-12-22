import type { CSSProperties } from "react";
import type { Column } from "@/lib/types";

function format(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return value.toLocaleString("vi-VN", { maximumFractionDigits: 4 });
  if (typeof value === "boolean") return value ? "Có" : "Không";
  return String(value);
}

export default function ResultTable({ columns, rows }: { columns: Column[]; rows: unknown[][] }) {
  if (rows.length === 0) return <p className="text-sm text-muted">Không có dòng nào.</p>;

  return (
    <div className="max-h-96 overflow-auto rounded-2xl border border-line">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-solid">
          <tr>
            {columns.map((c) => (
              <th
                key={c.name}
                className={`whitespace-nowrap px-4 py-2.5 font-semibold ${c.type === "numeric" ? "text-right" : "text-left"}`}
              >
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              style={{ "--i": Math.min(i, 14) } as CSSProperties}
              className="row border-t border-line transition-colors hover:bg-accent/15"
            >
              {row.map((value, j) => (
                <td
                  key={j}
                  className={`px-4 py-2.5 ${columns[j]?.type === "numeric" ? "text-right tabular-nums" : ""}`}
                >
                  {format(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
