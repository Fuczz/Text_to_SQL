import type { Column } from "@/lib/types";

function format(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return value.toLocaleString("vi-VN", { maximumFractionDigits: 4 });
  if (typeof value === "boolean") return value ? "Có" : "Không";
  return String(value);
}

export default function ResultTable({ columns, rows }: { columns: Column[]; rows: unknown[][] }) {
  if (rows.length === 0) return <p className="text-sm text-slate-500">Không có dòng nào.</p>;

  return (
    <div className="max-h-96 overflow-auto rounded-md border border-slate-200">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-slate-100">
          <tr>
            {columns.map((c) => (
              <th key={c.name} className={`px-3 py-2 font-medium ${c.type === "numeric" ? "text-right" : "text-left"}`}>
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-slate-100">
              {row.map((value, j) => (
                <td key={j} className={`px-3 py-1.5 ${columns[j]?.type === "numeric" ? "text-right tabular-nums" : ""}`}>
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
