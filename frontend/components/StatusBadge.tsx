import type { AskStatus } from "@/lib/types";

const STATUS: Record<AskStatus, { label: string; className: string; icon: string }> = {
  ok: { label: "Thành công", className: "text-good", icon: "M5 12.5l4.5 4.5L19 7.5" },
  needs_clarification: {
    label: "Cần làm rõ",
    className: "text-warn",
    icon: "M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01",
  },
  needs_approval: { label: "Cần duyệt", className: "text-warn", icon: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" },
  blocked: { label: "Bị chặn", className: "text-danger", icon: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM9.5 9.5l5 5M14.5 9.5l-5 5" },
  error: { label: "Lỗi", className: "text-danger", icon: "M12 8v5M12 16.5v.01M10.3 3.9L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" },
};

export const STATUS_LABEL = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label])) as Record<
  AskStatus,
  string
>;

/** Trạng thái luôn có biểu tượng + chữ, không chỉ dựa vào màu. */
export default function StatusBadge({ status }: { status: AskStatus }) {
  const s = STATUS[status] ?? STATUS.error;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${s.className}`}>
      <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d={s.icon} />
      </svg>
      {s.label}
    </span>
  );
}
