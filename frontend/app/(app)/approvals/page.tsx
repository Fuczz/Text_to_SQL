"use client";

import { useState } from "react";
import { RequireRole } from "@/components/AppShell";
import Page, { SMALL_BUTTON, Sql } from "@/components/Page";
import ResultView from "@/components/ResultView";
import { decideApproval, getApprovals, runApproved } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ROLE_LABEL, type Approval, type ResultData } from "@/lib/types";
import { useAction, useLoad } from "@/lib/use-load";

const TIME = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const STATUS: Record<Approval["status"], [string, string]> = {
  cho_duyet: ["Chờ duyệt", "text-warn"],
  da_duyet: ["Đã duyệt", "text-accent"],
  tu_choi: ["Từ chối", "text-danger"],
  het_han: ["Hết hạn", "text-muted"],
};

function Decide({ id, done }: { id: string; done: () => void }) {
  const { busy, error, run } = useAction();
  const [note, setNote] = useState("");
  const [showPii, setShowPii] = useState(false);
  const decide = async (approve: boolean) => {
    if (await run(() => decideApproval(id, { approve, show_pii: approve && showPii, note: note.trim() }))) done();
  };
  return (
    <div className="space-y-3 border-t border-line pt-4 text-sm">
      <label className="flex items-center gap-2.5">
        <input type="checkbox" checked={showPii} onChange={(e) => setShowPii(e.target.checked)} className="size-4" />
        Cho xem đầy đủ tên, email, số điện thoại, ngày sinh (bỏ trống thì vẫn che)
      </label>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        aria-label="Ghi chú"
        placeholder="Ghi chú (bắt buộc khi từ chối)"
        className="well w-full rounded-full px-4 py-2.5"
      />
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2.5">
        <button disabled={busy} onClick={() => decide(true)} className={`${SMALL_BUTTON} btn-primary`}>
          Duyệt
        </button>
        <button disabled={busy || !note.trim()} onClick={() => decide(false)} className={SMALL_BUTTON}>
          Từ chối
        </button>
      </div>
    </div>
  );
}

function Card({ a, admin, reload }: { a: Approval; admin: boolean; reload: () => void }) {
  const { busy, error, run } = useAction();
  const [result, setResult] = useState<ResultData | null>(null);
  const [label, color] = STATUS[a.status];
  return (
    <article className="frost space-y-3 rounded-3xl p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{a.question}</h2>
        <span className={`text-sm font-semibold ${color}`}>{label}</span>
      </div>
      <p className="text-sm text-muted">
        {admin && `${a.requester || "Chưa có tên"} (${a.role ? ROLE_LABEL[a.role] : "không rõ vai trò"}), `}
        {TIME.format(new Date(a.created_at))}. Dữ liệu cần dùng: {a.tables.join(", ")}.
        {a.status === "da_duyet" &&
          a.expires_at &&
          ` Chạy được đến ${TIME.format(new Date(a.expires_at))}${a.show_pii ? ", xem đầy đủ thông tin cá nhân" : ""}.`}
      </p>
      <p>Lý do: {a.reason}</p>
      {a.note && <p>Ghi chú của admin: {a.note}</p>}
      <details className="text-sm" open={admin && a.status === "cho_duyet"}>
        <summary className="w-fit cursor-pointer font-medium text-muted hover:text-ink">Câu SQL sẽ chạy</summary>
        <Sql>{a.sql}</Sql>
      </details>
      {a.mine && a.status === "da_duyet" && (
        <button disabled={busy} onClick={() => void run(async () => setResult(await runApproved(a.id)))} className={`${SMALL_BUTTON} btn-primary`}>
          Xem kết quả
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {result && <ResultView data={result} />}
      {admin && a.status === "cho_duyet" && <Decide id={a.id} done={reload} />}
    </article>
  );
}

function Approvals() {
  const { me } = useSession();
  const admin = me.role === "admin";
  const { data, error, reload } = useLoad(getApprovals);
  return (
    <Page
      title="Phê duyệt truy vấn"
      lead={
        admin
          ? "Quản lý muốn xem dữ liệu khách hàng hoặc từng đơn hàng thì phải có admin duyệt. Duyệt đúng câu SQL bên dưới, có hiệu lực 24 giờ."
          : "Câu hỏi cần dữ liệu khách hàng hoặc từng đơn hàng phải được admin duyệt. Duyệt xong, bạn xem kết quả ở đây trong 24 giờ."
      }
      error={error}
      retry={reload}
      loading={!data}
    >
      {data?.length === 0 && <p className="frost rise rounded-3xl px-5 py-8 text-center text-muted">Chưa có yêu cầu nào.</p>}
      {data?.map((a) => (
        <Card key={a.id} a={a} admin={admin} reload={reload} />
      ))}
    </Page>
  );
}

export default function ApprovalsPage() {
  return (
    <RequireRole roles={["admin", "quan_ly"]}>
      <Approvals />
    </RequireRole>
  );
}
