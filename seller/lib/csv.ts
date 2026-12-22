type Cell = string | number | null;

/** Chữ bắt đầu bằng = + - @ sẽ bị Excel hiểu là công thức, nên thêm dấu nháy phía trước. */
function cell(v: Cell): string {
  if (v === null) return "";
  if (typeof v === "number") return String(v);
  return `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
}

/** Tải bảng về dạng CSV; có BOM để Excel đọc đúng tiếng Việt. */
export function downloadCsv(name: string, rows: Cell[][]) {
  const blob = new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
