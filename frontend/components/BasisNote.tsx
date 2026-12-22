import type { Basis } from "@/lib/types";

/**
 * Câu trả lời đã tính trên dữ liệu nào, nói bằng lời để người không đọc SQL vẫn thấy AI có hiểu đúng ý không,
 * kèm nút tính lại cho năm khác.
 */
export default function BasisNote({ basis, onAsk }: { basis: Basis; onAsk?: (question: string) => void }) {
  const lines = [...basis.filters];
  if (basis.other) lines.push(`${basis.other} điều kiện khác, xem trong câu SQL`);
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted">
        <span className="font-medium text-ink">Dựa trên</span> {basis.tables.join(", ")}
        {lines.length ? (
          <>
            <span aria-hidden> · </span>
            <span className="font-medium text-ink">chỉ tính</span> {lines.join("; ")}
          </>
        ) : (
          ", không lọc bớt dòng nào"
        )}
        .
      </p>
      {onAsk && basis.periods.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {basis.periods.map((q) => (
            <button key={q} onClick={() => onAsk(q)} className="chip rounded-full px-3 py-1 font-semibold">
              {q.replace("Như câu trên nhưng tính cho ", "Xem ")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
