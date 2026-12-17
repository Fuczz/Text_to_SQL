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
      clarification: "Bạn muốn xếp hạng theo điểm trung bình hay theo tỷ lệ đậu?",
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
      sql: "DROP TABLE demo.sinh_vien",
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
      "SELECT k.ten_khoa, AVG((kq.diem_tong_ket < 4)::int) AS ty_le_rot\n" +
      "FROM demo.ket_qua kq\nJOIN demo.sinh_vien s ON s.ma_sv = kq.ma_sv\n" +
      "JOIN demo.khoa k ON k.id = s.khoa_id\nWHERE kq.hoc_ky = '2025-2'\nGROUP BY k.ten_khoa\nLIMIT 200",
    explanation: `(Dữ liệu giả) Đã tính tỷ lệ lượt học có điểm tổng kết dưới 4 trong học kỳ 2025-2, theo khoa, cho câu hỏi: "${question}".`,
    columns: [
      { name: "ten_khoa", type: "text" },
      { name: "ty_le_rot", type: "numeric" },
    ],
    rows: [
      ["Công nghệ thông tin", 0.21],
      ["Kinh tế", 0.07],
      ["Ngoại ngữ", 0.06],
      ["Điện - Điện tử", 0.08],
      ["Quản trị kinh doanh", 0.07],
      ["Luật", 0.05],
    ],
    chart: { type: "bar", x: "ten_khoa", y: "ty_le_rot" },
    warnings: [],
    meta: { mock: true, latency_ms: 600, attempts: 1 },
  };
  return NextResponse.json(body);
}
