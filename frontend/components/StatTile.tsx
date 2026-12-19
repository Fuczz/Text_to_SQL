import type { CSSProperties, ReactNode } from "react";

/** Ô số liệu: nhãn, một con số lớn, ghi chú nhỏ bên dưới. `wide` chiếm 2 cột từ màn hình vừa trở lên. */
export default function StatTile({
  label,
  value,
  note,
  i,
  wide,
}: {
  label: ReactNode;
  value: string;
  note?: string;
  i: number;
  wide?: boolean;
}) {
  return (
    <div className={`frost step rounded-3xl px-5 py-4 ${wide ? "col-span-2" : ""}`} style={{ "--i": i } as CSSProperties}>
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-muted">{note}</div>}
    </div>
  );
}
