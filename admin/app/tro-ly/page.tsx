"use client";

import { useState } from "react";
import { AskBar } from "@/components/Assistant";
import { Columns, RankBars, Stat } from "@/components/Charts";
import Dialog from "@/components/Dialog";
import List, { useFilters } from "@/components/List";
import { QUESTIONS, useWork } from "@/components/Shell";
import { Failed, PageHead, Status } from "@/components/Ui";
import { api, moment, num, percent, ROLE_LABEL, type AiLog, type AiOverview, type Role, type SemanticLayer } from "@/lib/api";
import { useKept, useLoad } from "@/lib/use-load";

const TABS: [string, string][] = [["", "Tình hình"], ["nhat-ky", "Nhật ký câu hỏi"], ["semantic", "Semantic Layer"]];
const STATUS: Record<AiLog["status"], string> = { ok: "Trả lời được", needs_clarification: "Cần hỏi lại", needs_approval: "Chờ duyệt", blocked: "Bị chặn", error: "Lỗi" };
const usd = (n: number | null) => (n === null ? "Chưa có giá" : `$${n.toLocaleString("vi-VN", { maximumFractionDigits: n < 1 ? 4 : 2 })}`);
const seconds = (ms: number | null) => (ms === null ? "Chưa có" : `${(ms / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giây`);

function Health() {
  const { get, set } = useFilters();
  const days = get("ngay") || "30";
  const { data, error, retry } = useLoad(`ai${days}`, () => api.get<AiOverview>("/admin/ai/overview", { ngay: days }));
  const kept = useKept(data);
  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!kept) return <div className="skeleton h-96" />;
  const t = kept.tong;
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {["7", "30", "90"].map((d) => (
          <button key={d} aria-pressed={days === d} onClick={() => set({ ngay: d })} className={`btn ${days === d ? "btn-brand" : ""}`}>
            {d} ngày
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Câu hỏi" value={num(t.so_cau)} />
        <Stat label="Người dùng trợ lý" value={num(t.so_nguoi)} />
        <Stat label="Trả lời được" value={percent(t.ok, t.so_cau)} />
        <Stat label="Lỗi" value={percent(t.loi, t.so_cau)} />
        <Stat label="Thời gian trả lời thường gặp" value={seconds(t.tre_giua)} />
        <Stat label="Chậm nhất 5% câu" value={seconds(t.tre_95)} />
        <Stat label="Người dùng chấm đúng" value={t.dung + t.sai ? `${num(t.dung)} / ${num(t.dung + t.sai)}` : "Chưa có"} />
        <Stat label="Token đã dùng" value={num(t.tokens)} />
        <Stat label="Chi phí ước tính" value={usd(t.chi_phi)} />
        <Stat label="Câu dùng lại SQL đã có" value={num(t.tu_bo_nho)} />
      </div>
      <section className="card p-4">
        <h2 className="mb-5 font-semibold">Số câu hỏi theo ngày</h2>
        <Columns data={kept.theo_ngay.map((x) => ({ moc: x.moc, value: x.so_cau, note: x.loi ? `${num(x.loi)} câu lỗi` : undefined }))} format={num} empty="Chưa có câu hỏi nào trong khoảng này." />
      </section>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Ai hỏi nhiều</h2>
          <RankBars data={kept.theo_vai_tro.map((x) => ({ label: ROLE_LABEL[x.ten], value: x.so_cau, note: `${num(x.so_cau)} câu` }))} />
        </section>
        <section className="card overflow-hidden">
          <h2 className="p-4 pb-2 font-semibold">Model đã dùng</h2>
          <table className="grid-table">
            <thead>
              <tr><th>Model</th><th className="num">Câu</th><th className="num">Trả lời được</th><th className="num">Thời gian</th><th className="num">Chi phí</th></tr>
            </thead>
            <tbody>
              {kept.theo_model.map((m) => (
                <tr key={m.ten}>
                  <td className="break-all">{m.ten}</td>
                  <td data-label="Câu" className="num">{num(m.so_cau)}</td>
                  <td data-label="Trả lời được" className="num">{percent(m.ok, m.so_cau)}</td>
                  <td data-label="Thời gian" className="num">{seconds(m.tre_giua)}</td>
                  <td data-label="Chi phí" className="num">{usd(m.chi_phi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <section className="card overflow-hidden">
        <h2 className="p-4 pb-1 font-semibold">Thời gian từng bước</h2>
        <p className="px-4 pb-3 text-sm text-muted">Câu dùng lại SQL đã có thì bước AI gần như bằng 0. Bước nào chậm nhất là chỗ nên tối ưu trước.</p>
        {kept.theo_buoc?.length ? (
          <table className="grid-table">
            <thead>
              <tr><th>Bước</th><th className="num">Số câu</th><th className="num">Thường gặp</th><th className="num">Chậm nhất 5% câu</th></tr>
            </thead>
            <tbody>
              {kept.theo_buoc.map((s) => (
                <tr key={s.buoc}>
                  <td>{s.ten}</td>
                  <td data-label="Số câu" className="num">{num(s.so_cau)}</td>
                  <td data-label="Thường gặp" className="num">{seconds(s.giua)}</td>
                  <td data-label="Chậm nhất 5% câu" className="num">{seconds(s.cham)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-4 pb-4 text-sm text-muted">Chưa có số đo. Cần backend bản mới và migration 009, rồi hỏi trợ lý vài câu.</p>
        )}
      </section>
    </div>
  );
}

function LogDialog({ l, onClose }: { l: AiLog; onClose: () => void }) {
  return (
    <Dialog title="Chi tiết câu hỏi" onClose={onClose} wide>
      <div className="space-y-4">
        <p className="leading-6">{l.question}</p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Trạng thái", STATUS[l.status]],
            ["Thời gian", seconds(l.latency_ms)],
            ["Số lần thử", String(l.attempts ?? "Không ghi")],
            ["Token", l.tokens === null ? "Không ghi" : num(l.tokens)],
            ["Model", l.model ?? "Không ghi"],
            ["Người hỏi", l.email ?? "Không rõ"],
            ["Vai trò", l.role ? ROLE_LABEL[l.role] : "Không rõ"],
            ["Lúc", moment(l.created_at)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {l.blocked_reason && <p className="rounded-xl bg-price-soft px-3 py-2 text-price">{l.blocked_reason}</p>}
        {l.rating && <p>Người dùng chấm {l.rating === 1 ? "đúng" : "sai"}{l.comment && `: ${l.comment}`}</p>}
        {l.sql ? <pre className="max-h-80 overflow-auto rounded-xl border border-line bg-black/35 p-3 text-xs leading-5">{l.sql}</pre> : <p className="text-muted">Câu này không sinh ra SQL.</p>}
        <div className="flex justify-end">
          <button onClick={onClose} className="btn">
            Đóng
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function Logs() {
  const [at, setAt] = useState<AiLog | null>(null);
  return (
    <>
      <List<AiLog>
        path="/admin/ai/logs"
        filters={[
          { kind: "search", key: "q", label: "Nội dung câu hỏi" },
          { kind: "select", key: "trang_thai", label: "Trạng thái", options: [["", "Mọi trạng thái"], ...Object.entries(STATUS)] },
          { kind: "select", key: "gop_y", label: "Góp ý", options: [["", "Mọi góp ý"], ["dung", "Chấm đúng"], ["sai", "Chấm sai"]] },
        ]}
        rowKey={(l) => l.id}
        unit="câu hỏi"
        empty="Không có câu hỏi nào khớp."
        columns={[
          { head: "Câu hỏi", cell: (l) => <button onClick={() => setAt(l)} className="block max-w-140 py-1 text-left hover:text-brand">{l.question}</button> },
          { head: "Người hỏi", cell: (l) => l.email ?? "Không rõ" },
          { head: "Vai trò", cell: (l) => (l.role ? ROLE_LABEL[l.role] : "") },
          { head: "Trạng thái", cell: (l) => <Status>{STATUS[l.status]}</Status> },
          { head: "Góp ý", cell: (l) => (l.rating === 1 ? "Đúng" : l.rating === -1 ? "Sai" : "") },
          { head: "Thời gian", right: true, cell: (l) => seconds(l.latency_ms) },
          { head: "Lúc", right: true, cell: (l) => moment(l.created_at) },
        ]}
      />
      {at && <LogDialog l={at} onClose={() => setAt(null)} />}
    </>
  );
}

function Semantic() {
  const { data, error, retry } = useLoad("semantic", () => api.get<SemanticLayer>("/semantic-layer"));
  const [q, setQ] = useState("");
  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!data) return <div className="skeleton h-96" />;
  const find = q.trim().toLowerCase();
  const tables = Object.entries(data.tables).filter(([name, t]) => `${name} ${t.description} ${Object.entries(t.columns).map(([c, x]) => `${c} ${x.description}`).join(" ")}`.toLowerCase().includes(find));
  const who = (table: string) =>
    (Object.keys(ROLE_LABEL) as Role[]).filter((r) => data.roles[r] && (data.roles[r].tables === "*" || data.roles[r].tables.includes(table))).map((r) => ROLE_LABEL[r]).join(", ");
  return (
    <div className="space-y-4">
      <p className="text-muted">Phần mô tả dữ liệu mà trợ lý AI đọc để viết SQL. Muốn sửa thì mở mục Semantic Layer ở web Trợ lý hỏi dữ liệu.</p>
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Chỉ số dùng chung</h2>
        <dl className="divide-y divide-line">
          {Object.entries(data.metrics).map(([k, m]) => (
            <div key={k} className="grid gap-x-4 gap-y-1 py-2 lg:grid-cols-2">
              <dt>{m.description}</dt>
              <dd className="font-mono text-xs break-words text-muted">{m.sql}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
          <h2 className="px-1 font-semibold">Bảng và cột</h2>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm bảng hoặc cột" placeholder="Tìm bảng hoặc cột" className="field sm:w-72" />
        </div>
        {tables.length === 0 && <p className="py-10 text-center text-muted">Không có bảng hay cột nào khớp.</p>}
        <ul className="divide-y divide-line">
          {tables.map(([name, t]) => (
            <li key={name}>
              <details open={find.length > 1 || undefined}>
                <summary className="cursor-pointer px-4 py-2.5 hover:bg-paper">
                  <span className="font-mono font-medium">{name}</span> <span className="text-muted">{t.description}</span>
                </summary>
                <div className="px-4 pb-3">
                  <p className="mb-1 text-xs text-muted">Vai trò được hỏi: {who(name)}</p>
                  <dl className="divide-y divide-line border-t border-line">
                    {Object.entries(t.columns).map(([c, x]) => (
                      <div key={c} className="grid gap-x-4 py-1.5 sm:grid-cols-[14rem_1fr]">
                        <dt className="font-mono text-xs leading-5">{c} <span className="text-muted">{x.type}</span></dt>
                        <dd>{x.description}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Từ đồng nghĩa</h2>
        <dl className="grid gap-x-8 sm:grid-cols-2">
          {Object.entries(data.synonyms).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-line py-1.5">
              <dt className="font-medium">{k}</dt>
              <dd className="text-right text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

export default function AiPage() {
  const { get, set } = useFilters();
  const at = get("muc");
  const { ask } = useWork();
  return (
    <>
      <PageHead title="Trợ lý AI" />
      <div className="mb-4">
        <AskBar ask={ask} placeholder="Hỏi về số liệu toàn sàn, ví dụ: tháng này ngành hàng nào bán chạy?" suggestions={QUESTIONS} />
      </div>
      <div role="group" aria-label="Mục" className="no-scrollbar mb-4 flex gap-5 overflow-x-auto border-b border-line">
        {TABS.map(([v, text]) => (
          <button
            key={v}
            aria-pressed={at === v}
            onClick={() => set({ muc: v, q: "", trang_thai: "", gop_y: "", ngay: "" })}
            className={`min-h-10 border-b-2 whitespace-nowrap ${at === v ? "border-brand font-medium text-brand" : "border-transparent hover:text-brand"}`}
          >
            {text}
          </button>
        ))}
      </div>
      {at === "nhat-ky" ? <Logs /> : at === "semantic" ? <Semantic /> : <Health />}
    </>
  );
}
