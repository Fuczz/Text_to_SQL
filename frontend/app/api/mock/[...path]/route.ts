// Backend giả cho /me, /history, /feedback, /admin/logs, /semantic-layer (chỉ dùng khi NEXT_PUBLIC_USE_MOCK=true).
// Vai trò lấy từ header X-Mock-Role do frontend gửi, để thử giao diện của cả bốn vai trò.
import { NextResponse } from "next/server";
import type { AskStatus, HistoryItem, LogItem, Me, Role, SemanticLayer } from "@/lib/types";

const ROLES: Role[] = ["admin", "lanh_dao", "can_bo_khoa", "sinh_vien"];

const QUESTIONS: [string, AskStatus][] = [
  ["Mỗi khoa có bao nhiêu sinh viên?", "ok"],
  ["Tỷ lệ rớt môn Giải tích của khoa CNTT theo từng học kỳ", "ok"],
  ["Khoa nào học tốt nhất?", "needs_clarification"],
  ["Xóa bảng sinh viên giúp tôi", "blocked"],
  ["Điểm trung bình môn Lập trình cơ bản theo khoa", "ok"],
  ["Cho tôi xem bảng app.query_logs", "blocked"],
  ["Số sinh viên nhập học năm 2024 theo giới tính", "ok"],
  ["Môn nào khó nhất?", "needs_clarification"],
  ["Điểm trung bình tích lũy của khoa Luật", "ok"],
  ["Tỷ lệ rớt theo học kỳ của toàn trường", "error"],
];
const SQL = "SELECT k.ten_khoa, COUNT(*) AS so_sinh_vien\nFROM demo.sinh_vien s\nJOIN demo.khoa k ON k.id = s.khoa_id\nGROUP BY k.ten_khoa";
const MODELS = ["gemini/gemini-3.5-flash", "gemini/gemini-3.5-flash-lite"];

/** Số giả ngẫu nhiên cố định theo chỉ số, để dữ liệu giả không đổi giữa các lần tải. */
const rand = (i: number) => {
  const x = Math.sin(i * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

function items(count: number, spanDays: number): LogItem[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => {
    const [question, status] = QUESTIONS[Math.floor(rand(i) * QUESTIONS.length)];
    const ago = (i / count) * spanDays * 86_400_000 + rand(i + 7) * 3_600_000;
    return {
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      user_id: `u-${1 + Math.floor(rand(i + 3) * 9)}`,
      question,
      sql: status === "ok" || status === "blocked" ? SQL : null,
      status,
      blocked_reason: status === "blocked" ? "Chỉ cho phép câu lệnh SELECT" : null,
      attempts: status === "error" ? 3 : 1 + Math.floor(rand(i + 5) * 1.4),
      latency_ms: Math.round(2500 + rand(i + 11) * 14000),
      model: MODELS[rand(i + 13) < 0.7 ? 0 : 1],
      tokens: Math.round(1800 + rand(i + 17) * 2400),
      created_at: new Date(now - ago).toISOString(),
    };
  });
}

const SEMANTIC: SemanticLayer = {
  tables: {
    khoa: {
      description: "Danh sách khoa của trường",
      columns: {
        id: { type: "int", description: "Mã số khoa" },
        ten_khoa: { type: "text", description: "Tên đầy đủ, ví dụ 'Công nghệ thông tin'" },
        ma_khoa: { type: "text", description: "Tên viết tắt, ví dụ 'CNTT', 'KT'" },
      },
    },
    sinh_vien: {
      description: "Hồ sơ sinh viên đang theo học",
      columns: {
        ma_sv: { type: "text", description: "Mã sinh viên, ví dụ 'SV00001'", pii: true },
        ho_ten: { type: "text", description: "Họ tên sinh viên", pii: true },
        khoa_id: { type: "int", fk: "khoa.id", description: "Khoa quản lý sinh viên" },
        nam_nhap_hoc: { type: "int", description: "Năm nhập học" },
        gioi_tinh: { type: "text", description: "'Nam' hoặc 'Nữ'" },
      },
    },
    ket_qua: {
      description: "Điểm tổng kết từng môn của sinh viên theo học kỳ (mỗi dòng là một lượt học)",
      columns: {
        id: { type: "bigint", description: "Khóa chính" },
        ma_sv: { type: "text", fk: "sinh_vien.ma_sv", description: "Sinh viên" },
        ten_mon: { type: "text", description: "Tên môn" },
        hoc_ky: { type: "text", description: "Học kỳ dạng 'YYYY-N'" },
        so_tin_chi: { type: "int", description: "Số tín chỉ của môn" },
        diem_tong_ket: { type: "numeric", description: "Điểm tổng kết thang 10; dưới 4 là rớt" },
      },
    },
  },
  metrics: {
    ty_le_rot: { description: "Tỷ lệ lượt học bị rớt (điểm tổng kết dưới 4)", sql: "AVG((diem_tong_ket < 4)::int)" },
    diem_trung_binh_tich_luy: {
      description: "Điểm trung bình có trọng số tín chỉ",
      sql: "SUM(diem_tong_ket * so_tin_chi) / NULLIF(SUM(so_tin_chi), 0)",
    },
  },
  synonyms: { CNTT: "khoa có ma_khoa = 'CNTT'", "rớt môn": "diem_tong_ket < 4", "kỳ này": "MAX(hoc_ky)" },
  roles: {
    admin: { tables: "*" },
    lanh_dao: { tables: ["khoa", "v_ket_qua_theo_khoa"] },
    can_bo_khoa: { tables: ["khoa", "sinh_vien", "ket_qua", "v_ket_qua_hoc_tap", "v_ket_qua_theo_khoa"] },
    sinh_vien: { tables: ["khoa", "ket_qua", "v_ket_qua_hoc_tap"] },
  },
};

function roleOf(req: Request): Role {
  const r = req.headers.get("x-mock-role") as Role;
  return ROLES.includes(r) ? r : "admin";
}

const adminOnly = () => NextResponse.json({ detail: "Chỉ admin được dùng chức năng này" }, { status: 403 });

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const path = (await ctx.params).path.join("/");
  const role = roleOf(req);
  await new Promise((r) => setTimeout(r, 300));

  if (path === "me") {
    const me: Me = {
      user_id: `mock-${role}`,
      role,
      khoa_id: role === "can_bo_khoa" ? 1 : null,
      ma_sv: role === "sinh_vien" ? "SV00001" : null,
      allowed_tables: role === "admin" ? null : (SEMANTIC.roles?.[role]?.tables as string[]),
    };
    return NextResponse.json(me);
  }
  if (path === "history") {
    const mine: HistoryItem[] = items(18, 20).map(({ id, question, sql, status, created_at }) => ({
      id,
      question,
      sql,
      status,
      created_at,
    }));
    return NextResponse.json(mine);
  }
  if (path === "admin/logs") return role === "admin" ? NextResponse.json(items(200, 14)) : adminOnly();
  if (path === "semantic-layer") return role === "admin" ? NextResponse.json(SEMANTIC) : adminOnly();
  return NextResponse.json({ detail: "Không có API này" }, { status: 404 });
}

export async function POST(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const path = (await ctx.params).path.join("/");
  if (path === "feedback") return NextResponse.json({ status: "ok" }, { status: 201 });
  return NextResponse.json({ detail: "Không có API này" }, { status: 404 });
}
