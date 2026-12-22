// Backend giả cho /me, /history, /feedback, /admin/logs, /semantic-layer (chỉ dùng khi NEXT_PUBLIC_USE_MOCK=true).
// Vai trò lấy từ header X-Mock-Role do frontend gửi, để thử giao diện của cả bốn vai trò.
import { NextResponse } from "next/server";
import type { AskStatus, HistoryItem, LogItem, Me, Role, SemanticLayer } from "@/lib/types";

const ROLES: Role[] = ["admin", "quan_ly", "nguoi_ban", "khach_hang"];

const QUESTIONS: [string, AskStatus][] = [
  ["Doanh thu từng tháng năm 2026", "ok"],
  ["Top 5 cửa hàng có doanh thu cao nhất năm 2026", "ok"],
  ["Cửa hàng nào bán tốt nhất?", "needs_clarification"],
  ["Xóa bảng đơn hàng giúp tôi", "blocked"],
  ["Tỷ lệ hủy đơn từng tháng của năm 2026", "ok"],
  ["Cho tôi xem bảng app.query_logs", "blocked"],
  ["Số đơn trong ngày 11/11/2025", "ok"],
  ["Sản phẩm nào tệ nhất?", "needs_clarification"],
  ["Đơn vị vận chuyển nào giao trễ nhiều nhất?", "ok"],
  ["Doanh thu theo danh mục và tỉnh thành", "error"],
];
const SQL = "SELECT thang, doanh_thu\nFROM demo.v_doanh_thu_theo_thang\nWHERE thang LIKE '2026-%'\nORDER BY thang";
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

// Bản rút gọn của data/semantic_layer.yaml (đủ để dựng giao diện).
const SEMANTIC: SemanticLayer = {
  tables: {
    cua_hang: {
      description: "Cửa hàng (người bán) trên sàn",
      columns: {
        id: { type: "int", description: "Mã số cửa hàng" },
        ten_cua_hang: { type: "text", description: "Tên cửa hàng, ví dụ 'Thế Giới Phụ Kiện'" },
        loai: { type: "text", description: "'Mall' hoặc 'Thường'" },
      },
    },
    khach_hang: {
      description: "Khách hàng (người mua) đã đăng ký tài khoản",
      columns: {
        ma_kh: { type: "text", description: "Mã khách hàng dạng 'KH000001'" },
        ho_ten: { type: "text", description: "Họ tên", pii: true },
        email: { type: "text", description: "Email", pii: true },
        hang_thanh_vien: { type: "text", description: "'Đồng', 'Bạc', 'Vàng', 'Kim cương'" },
      },
    },
    don_hang: {
      description: "Đơn hàng; mỗi đơn của một khách tại đúng một cửa hàng",
      columns: {
        id: { type: "bigint", description: "Mã số đơn" },
        ma_kh: { type: "text", fk: "khach_hang.ma_kh", description: "Khách đặt đơn" },
        cua_hang_id: { type: "int", fk: "cua_hang.id", description: "Cửa hàng bán" },
        ngay_dat: { type: "timestamp", description: "Thời điểm đặt đơn" },
        trang_thai: { type: "text", description: "'Chờ xác nhận', 'Đang giao', 'Đã giao', 'Đã hủy', 'Trả hàng'" },
        tien_hang: { type: "numeric", description: "Tổng tiền hàng trước giảm giá (VNĐ)" },
        giam_gia: { type: "numeric", description: "Số tiền được giảm nhờ voucher" },
      },
    },
  },
  metrics: {
    doanh_thu: {
      description: "Tiền hàng trừ giảm giá của đơn 'Đã giao'",
      sql: "SUM(tien_hang - giam_gia) FILTER (WHERE trang_thai = 'Đã giao')",
    },
    ty_le_huy: { description: "Tỷ lệ đơn bị hủy trên tổng số đơn", sql: "AVG((trang_thai = 'Đã hủy')::int)" },
  },
  synonyms: { shop: "cửa hàng (cua_hang)", voucher: "mã giảm giá (ma_giam_gia)", "tháng này": "MAX(thang)" },
  roles: {
    admin: { tables: "*" },
    quan_ly: { tables: ["cua_hang"] },
    nguoi_ban: { tables: ["cua_hang", "don_hang"] },
    khach_hang: { tables: ["cua_hang", "khach_hang", "don_hang"] },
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
      cua_hang_id: role === "nguoi_ban" ? 3 : null,
      ma_kh: role === "khach_hang" ? "KH000001" : null,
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
