// Hàm thống kê dùng chung cho trang Nhật ký và Dashboard quản trị.

/** Phân vị theo hạng gần nhất (p = 50 là trung vị nếu số lượng lẻ). */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  if (p === 50) {
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

export const median = (values: number[]) => percentile(values, 50);

/** Ngày theo giờ máy người xem, dạng yyyy-mm-dd để sắp xếp. */
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const DAY = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit" });

/** Số bản ghi theo ngày, đủ mọi ngày từ `from` (hoặc ngày cũ nhất) tới hôm nay; ngày trống = 0. */
export function countPerDay(dates: string[], from?: Date): { ngay: string; so_truy_van: number }[] {
  if (!dates.length && !from) return [];
  const perDay = new Map<string, number>();
  const times = dates.map((s) => new Date(s).getTime());
  for (const t of times) {
    const k = dayKey(new Date(t));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const d = from ? new Date(from) : new Date(Math.min(...times));
  d.setHours(0, 0, 0, 0);
  const end = new Date();
  const days: { ngay: string; so_truy_van: number }[] = [];
  for (; d <= end; d.setDate(d.getDate() + 1)) days.push({ ngay: DAY.format(d), so_truy_van: perDay.get(dayKey(d)) ?? 0 });
  return days;
}

export const formatSeconds = (ms: number | null) =>
  ms === null ? "—" : `${(ms / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} s`;

export const formatPercent = (part: number, total: number) =>
  total ? `${(Math.round((part / total) * 1000) / 10).toLocaleString("vi-VN")}%` : "—";
