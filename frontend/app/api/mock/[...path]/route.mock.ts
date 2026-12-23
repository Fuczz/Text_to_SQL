// Backend giả cho /me, /history, /feedback, /admin/logs, /semantic-layer (chỉ dùng khi NEXT_PUBLIC_USE_MOCK=true).
// Vai trò lấy từ header X-Mock-Role do frontend gửi, để thử giao diện của cả bốn vai trò.
import { NextResponse } from "next/server";
import type { AiOverview, AskStatus, HistoryItem, LogItem, Me, Role, SemanticLayer } from "@/lib/types";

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

const OVERVIEW: AiOverview = {
  tong: { so_cau: 200, tokens: 600_000, chi_phi: 1.24, tu_bo_nho: 12, chua_co_gia: 0, dung: 9, sai: 2 },
  theo_ngay: [{ moc: "2026-01-02", so_cau: 20, dung: 9, sai: 2, chi_phi: 0.1 }],
  theo_vai_tro: [
    { ten: "admin", so_cau: 120 },
    { ten: "quan_ly", so_cau: 80 },
  ],
  theo_model: [
    { ten: MODELS[0], so_cau: 140, ok: 120, tokens: 450_000, chi_phi: 1.2 },
    { ten: MODELS[1], so_cau: 60, ok: 50, tokens: 150_000, chi_phi: 0.04 },
  ],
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
  if (path === "conversations")
    return NextResponse.json(QUESTIONS.slice(0, 3).map(([title], i) => ({ id: `mock-${i}`, title, turns: i + 1, updated_at: items(3, 6)[i].created_at })));
  if (path.startsWith("conversations/"))
    return NextResponse.json([{ id: "1", question: QUESTIONS[0][0], created_at: items(1, 1)[0].created_at, response: null }]);
  if (path === "admin/logs") return role === "admin" ? NextResponse.json(items(200, 14)) : adminOnly();
  if (path === "guide")
    return NextResponse.json({
      role,
      topics: [
        { id: "doanh-thu", title: "Doanh thu", about: "Doanh thu theo tháng, theo cửa hàng, theo danh mục", approval: false,
          examples: [{ question: QUESTIONS[0][0], approval: false }, { question: QUESTIONS[1][0], approval: false }] },
        { id: "don-hang", title: "Đơn hàng", about: "Số đơn, đơn hủy và trả hàng", approval: role === "quan_ly",
          examples: [{ question: QUESTIONS[4][0], approval: role === "quan_ly" }] },
      ],
      metrics: role === "khach_hang" ? [] : [{ name: "doanh_thu", about: "Tiền hàng trừ giảm giá của đơn đã giao" }],
      glossary: [{ word: "giao trễ", meaning: "tre_han = true trong v_giao_hang" }, { word: "năm nay", meaning: "năm 2026" }],
    });
  if (path === "favorites") return NextResponse.json({ saved: [], frequent: [{ question: QUESTIONS[0][0], times: 3 }] });
  if (path === "reports") return NextResponse.json({ weekly_day: null, alerts: false, hour: 7, last_error: null, email: null, ready: false });
  if (path === "reports/preview") return NextResponse.json({ subject: "Báo cáo tuần", html: "<p>Dữ liệu giả</p>" });
  if (path === "pins" || path === "approvals") return NextResponse.json([]);
  if (path === "admin/examples") return role === "admin" ? NextResponse.json({ waiting: [], learned: [] }) : adminOnly();
  if (path === "semantic-layer/versions") return role === "admin" ? NextResponse.json({ current: 0, versions: [] }) : adminOnly();
  if (path === "admin/ai/overview") return role === "admin" ? NextResponse.json(OVERVIEW) : adminOnly();
  if (path === "semantic-layer") return role === "admin" ? NextResponse.json(SEMANTIC) : adminOnly();
  return NextResponse.json({ detail: "Không có API này" }, { status: 404 });
}

export async function POST(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const path = (await ctx.params).path.join("/");
  if (path === "suggest") {
    const { q } = (await req.json()) as { q: string };
    const typed = q.toLowerCase();
    return NextResponse.json(
      QUESTIONS.filter(([text, status]) => status === "ok" && text.toLowerCase().includes(typed))
        .slice(0, 6)
        .map(([question], i) => ({ question, source: i === 0 ? "history" : "example" })),
    );
  }
  if (["feedback", "favorites", "favorites/dismiss", "pins", "approvals"].includes(path)) return NextResponse.json({ status: "ok" }, { status: 201 });
  return NextResponse.json({ detail: "Không có API này" }, { status: 404 });
}

export async function DELETE() {
  return NextResponse.json({ status: "ok" });
}
