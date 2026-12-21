import { timeText } from "@/lib/time";
import type { Comparison } from "@/lib/types";

const names = (list: string[]) => list.slice(0, 5).join(", ") + (list.length > 5 ? ` và ${list.length - 5} dòng khác` : "");

/** Số liệu vừa lấy khác gì so với lần trước chạy cùng câu truy vấn. Tính ở backend (services/memory.py). */
export default function ComparisonNote({ comparison: c }: { comparison: Comparison }) {
  const when = timeText(c.asked_at);
  if (c.same) return <p className="text-sm text-muted">Số liệu không đổi từ lần hỏi lúc {when}.</p>;
  return (
    <div className="rounded-2xl border border-accent/40 px-4 py-3 text-sm">
      <p className="font-semibold">So với lần hỏi lúc {when}</p>
      {c.changed === null && <p className="mt-1">Kết quả đã khác, nhưng bảng có dòng trùng tên nên không ghép được từng dòng để so.</p>}
      <ul className="mt-1 space-y-1">
        {c.changes.map((x) => (
          <li key={x.label + x.column} className="tabular-nums">
            {x.label && <span className="font-medium">{x.label}: </span>}
            {x.before} → <strong>{x.after}</strong>{" "}
            <span className="text-muted">
              ({x.up ? "tăng" : "giảm"}
              {x.percent !== null && ` ${Math.abs(x.percent).toLocaleString("vi-VN")}%`})
            </span>
          </li>
        ))}
      </ul>
      {!!c.changed && c.changed > c.changes.length && <p className="mt-1 text-muted">Tổng cộng {c.changed} dòng có thay đổi.</p>}
      {!!c.added.length && <p className="mt-1">Mới xuất hiện: {names(c.added)}</p>}
      {!!c.removed.length && <p className="mt-1">Không còn: {names(c.removed)}</p>}
    </div>
  );
}
