// Backend giả để Người 3 dựng giao diện khi backend thật chưa xong.
// Bật bằng NEXT_PUBLIC_USE_MOCK=true trong .env.local. Các API khác: app/api/mock/[...path].
import { NextResponse } from "next/server";
import type { AskResponse } from "@/lib/types";

export async function POST(req: Request) {
  const { question } = (await req.json()) as { question?: string };
  const q = (question ?? "").toLowerCase();

  await new Promise((resolve) => setTimeout(resolve, 600)); // giả lập độ trễ

  if (q.includes("tốt nhất")) {
    const body: AskResponse = {
      query_id: null,
      status: "needs_clarification",
      clarification: "Bạn muốn xếp hạng theo doanh thu, số đơn hay điểm đánh giá?",
      sql: null,
      explanation: null,
      columns: [],
      rows: [],
      chart: null,
      warnings: [],
      meta: { mock: true },
    };
    return NextResponse.json(body);
  }

  if (q.includes("xóa") || q.includes("drop")) {
    const body: AskResponse = {
      query_id: null,
      status: "blocked",
      clarification: null,
      sql: "DROP TABLE demo.don_hang",
      explanation: "Câu truy vấn bị chặn vì lý do an toàn: Chỉ cho phép câu lệnh SELECT",
      columns: [],
      rows: [],
      chart: null,
      warnings: [],
      meta: { mock: true },
    };
    return NextResponse.json(body);
  }

  const body: AskResponse = {
    query_id: crypto.randomUUID(),
    status: "ok",
    clarification: null,
    sql:
      "SELECT thang, doanh_thu\nFROM demo.v_doanh_thu_theo_thang\nWHERE thang LIKE '2026-%'\nORDER BY thang\nLIMIT 200",
    explanation: `(Dữ liệu giả) Đã cộng doanh thu của các đơn đã giao theo từng tháng năm 2026, cho câu hỏi: "${question}".`,
    columns: [
      { name: "thang", type: "text" },
      { name: "doanh_thu", type: "numeric" },
    ],
    rows: [
      ["2026-01", 2420349000],
      ["2026-02", 2221353000],
      ["2026-03", 2703299000],
      ["2026-04", 2820759000],
      ["2026-05", 2676187000],
      ["2026-06", 2828983000],
    ],
    chart: { type: "line", x: "thang", y: "doanh_thu" },
    warnings: [],
    meta: { mock: true, latency_ms: 600, attempts: 1 },
  };
  return NextResponse.json(body);
}
