"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import Assistant, { AskBar } from "@/components/Assistant";
import { RankBars, RevenueBars, Stat } from "@/components/Charts";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Form";
import Gate from "@/components/Gate";
import { Failed, MallBadge } from "@/components/ProductCard";
import Workspace, { useSection, WorkBar } from "@/components/Workspace";
import { useAccount } from "@/lib/account";
import {
  decideApplication, getApplications, getOverview, getStoreNames, getUsers, ROLE_LABEL, setUserRole, shortVnd,
  type Account, type AdminUser, type Role, type StoreApplication,
} from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

const NUM = new Intl.NumberFormat("vi-VN");
const DATE = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const thisMonth = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date());

const QUESTIONS = [
  "Doanh thu toàn sàn 6 tháng gần nhất",
  "5 cửa hàng có doanh thu cao nhất tháng này",
  "Danh mục nào có doanh thu cao nhất năm nay?",
  "Tháng này cửa hàng nào có tỷ lệ hủy đơn cao nhất?",
];

function OverviewTab({ ask }: { ask: (q: string) => void }) {
  const { data, error, retry } = useLoad("overview", getOverview);
  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!data) return <div aria-label="Đang tải" className="skeleton h-96" />;
  const m = data.theo_thang.find((x) => x.thang === thisMonth());
  const orders30 = data.trang_thai.reduce((s, t) => s + t.so_don, 0);
  return (
    <div className="space-y-4">
      <div className="card grid grid-cols-2 gap-px overflow-hidden bg-line! lg:grid-cols-4">
        <Stat label="Doanh thu tháng này" value={shortVnd(m?.doanh_thu ?? 0)} />
        <Stat label="Đơn tháng này" value={NUM.format(m?.so_don ?? 0)} />
        <Stat label="Khách mua tháng này" value={NUM.format(m?.so_khach_mua ?? 0)} />
        <Stat label="Tỷ lệ hủy tháng này" value={m?.so_don ? `${((m.so_don_huy / m.so_don) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%` : "0%"} />
      </div>
      <AskBar ask={ask} placeholder="Hỏi về toàn sàn, ví dụ: ngành hàng nào tăng mạnh nhất quý này?" suggestions={QUESTIONS.slice(0, 3)} />
      <section className="card p-5">
        <h2 className="mb-5 font-semibold">Doanh thu theo tháng</h2>
        <RevenueBars data={data.theo_thang.map((x) => ({ ...x, moc: x.thang }))} partial={thisMonth()} />
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-semibold">Doanh thu theo danh mục</h2>
          <p className="mb-4 text-xs text-muted">Ba tháng gần nhất, trước giảm giá</p>
          <RankBars data={data.danh_muc.map((d) => ({ label: d.ten, value: d.doanh_thu, note: shortVnd(d.doanh_thu) }))} />
        </section>
        <section className="card p-5">
          <h2 className="font-semibold">Đơn 30 ngày qua</h2>
          <p className="mb-4 text-xs text-muted">{NUM.format(orders30)} đơn, chia theo trạng thái</p>
          <RankBars data={data.trang_thai.map((t) => ({ label: t.trang_thai, value: t.so_don, note: NUM.format(t.so_don) }))} />
        </section>
      </div>
      <section className="card overflow-x-auto p-5">
        <h2 className="font-semibold">Cửa hàng dẫn đầu</h2>
        <p className="mb-3 text-xs text-muted">Ba tháng gần nhất</p>
        <table className="w-full min-w-140 text-left tabular-nums [&_td]:border-t [&_td]:border-line [&_td]:py-2.5 [&_td]:pr-4 [&_th]:py-2 [&_th]:pr-4 [&_th]:font-normal [&_th]:text-muted">
          <thead>
            <tr>
              <th>Cửa hàng</th>
              <th className="text-right">Đơn</th>
              <th className="text-right">Tỷ lệ hủy</th>
              <th className="pr-0! text-right">Doanh thu</th>
            </tr>
          </thead>
          <tbody>
            {data.cua_hang.map((c) => (
              <tr key={c.cua_hang_id}>
                <td>
                  <Link href={`/cua-hang/${c.cua_hang_id}`} className="mr-2 hover:text-brand">
                    {c.ten_cua_hang}
                  </Link>
                  {c.loai === "Mall" && <MallBadge />}
                </td>
                <td className="text-right">{NUM.format(c.so_don)}</td>
                <td className="text-right">{c.so_don ? ((c.so_don_huy / c.so_don) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : 0}%</td>
                <td className="pr-0! text-right font-semibold">{shortVnd(c.doanh_thu)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function ApplicationCard({ a, reload }: { a: StoreApplication; reload: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const { busy, error, run } = useAction(() => {
    setRejecting(false);
    reload();
  });
  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{a.ten_cua_hang}</h3>
          <p className="text-muted">
            {a.full_name ?? "Chưa đặt tên"} ({a.email}), gửi hàng từ {a.tinh_thanh}, nộp ngày {DATE.format(new Date(a.created_at))}
          </p>
        </div>
        <span className={`font-semibold ${a.trang_thai === "Đã duyệt" ? "text-fresh" : a.trang_thai === "Từ chối" ? "text-muted" : "text-brand"}`}>{a.trang_thai}</span>
      </div>
      <p className="mt-3 max-w-3xl leading-6 break-words">{a.gioi_thieu}</p>
      {a.ly_do && <p className="mt-2 text-muted">Lý do từ chối: {a.ly_do}</p>}
      {error && !rejecting && (
        <div className="mt-3">
          <Notice kind="bad">{error}</Notice>
        </div>
      )}
      {a.trang_thai === "Chờ duyệt" && (
        <div className="mt-4 flex gap-2.5">
          <button disabled={busy} onClick={() => void run(() => decideApplication(a.id, true))} className="btn btn-brand">
            Duyệt
          </button>
          <button disabled={busy} onClick={() => setRejecting(true)} className="btn">
            Từ chối
          </button>
        </div>
      )}
      {rejecting && (
        <Dialog title={`Từ chối “${a.ten_cua_hang}”`} onClose={() => setRejecting(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const reason = String(new FormData(e.currentTarget).get("ly_do")).trim();
              void run(() => decideApplication(a.id, false, reason));
            }}
            className="space-y-4"
          >
            <Field label="Lý do" hint="Người nộp đơn sẽ đọc được dòng này.">
              <textarea name="ly_do" required maxLength={300} rows={3} className="field" />
            </Field>
            {error && <Notice kind="bad">{error}</Notice>}
            <div className="flex justify-end gap-2.5">
              <button type="button" onClick={() => setRejecting(false)} className="btn">
                Quay lại
              </button>
              <button disabled={busy} className="btn btn-brand">
                Từ chối đơn
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </article>
  );
}

function RoleDialog({ u, onClose, onDone }: { u: AdminUser; onClose: () => void; onDone: () => void }) {
  const [role, setRole] = useState<Role>(u.role);
  const [store, setStore] = useState(u.cua_hang_id ? String(u.cua_hang_id) : "");
  const { data: stores } = useLoad("stores", getStoreNames);
  const { busy, error, run } = useAction(onDone);
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() => setUserRole(u.user_id, role, role === "nguoi_ban" ? Number(store) : null));
  }
  return (
    <Dialog title="Đổi vai trò" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-muted">{u.full_name ? `${u.full_name} (${u.email})` : u.email}</p>
        <Field label="Vai trò">
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="field">
            {Object.entries(ROLE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {role === "nguoi_ban" && (
          <Field label="Cửa hàng">
            <select required value={store} onChange={(e) => setStore(e.target.value)} className="field">
              <option value="" disabled>
                Chọn cửa hàng
              </option>
              {stores?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.ten_cua_hang}
                </option>
              ))}
            </select>
          </Field>
        )}
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            Lưu vai trò
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function UsersTab({ me }: { me: string }) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const { data, error, retry } = useLoad(`users${q}`, () => getUsers(q));
  const users = useKept(data);
  return (
    <section className="card p-5">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(String(new FormData(e.currentTarget).get("q")).trim());
        }}
        className="mb-4 flex max-w-md gap-2"
      >
        <input name="q" type="search" aria-label="Tìm tài khoản" placeholder="Tìm theo tên hoặc email" className="field" />
        <button className="btn">Tìm</button>
      </form>
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !users ? (
        <div className="skeleton h-60" />
      ) : users.length === 0 ? (
        <p className="py-10 text-center text-muted">Không có tài khoản nào khớp.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {users.map((u) => (
            <li key={u.user_id} className="flex flex-wrap items-center gap-x-5 gap-y-1 py-3">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block truncate font-semibold">{u.full_name ?? "Chưa đặt tên"}</span>
                <span className="block truncate text-muted">{u.email}</span>
              </span>
              <span className="w-44">
                {ROLE_LABEL[u.role]}
                {u.ten_cua_hang && <span className="block truncate text-xs text-muted">{u.ten_cua_hang}</span>}
              </span>
              <span className="w-24 text-muted max-sm:hidden">{DATE.format(new Date(u.created_at))}</span>
              {u.email === me ? (
                <span className="w-24 text-right text-muted">Là bạn</span>
              ) : (
                <button onClick={() => setEditing(u)} className="w-24 py-2 text-right font-semibold text-brand hover:underline">
                  Đổi vai trò
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RoleDialog
          u={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            retry();
          }}
        />
      )}
    </section>
  );
}

function Manage({ a }: { a: Account }) {
  const admin = a.role === "admin";
  const [at, go] = useSection(admin ? (["tong-quan", "duyet", "tai-khoan"] as const) : (["tong-quan"] as const));
  const { data, error, retry } = useLoad(`apps${admin}`, async () => (admin ? getApplications() : []));
  const apps = useKept(data);
  const waiting = apps?.filter((x) => x.trang_thai === "Chờ duyệt").length;
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState<{ text: string } | null>(null);
  return (
    <>
      <Workspace
        name="Quản lý sàn"
        owner={
          <>
            <p className="truncate text-base font-bold">{a.full_name || a.email}</p>
            <p className="text-xs text-muted">{ROLE_LABEL[a.role]}</p>
          </>
        }
        at={at}
        go={go}
        items={[
          { key: "tong-quan", label: "Tổng quan", icon: "chart" },
          ...(admin
            ? ([
                { key: "duyet", label: "Duyệt cửa hàng", icon: "store", count: waiting },
                { key: "tai-khoan", label: "Tài khoản", icon: "users" },
              ] as const)
            : []),
        ]}
      >
        {at === "tong-quan" && <OverviewTab ask={(text) => {
            setQuestion({ text });
            setAsking(true);
          }} />}
        {at === "tai-khoan" && <UsersTab me={a.email} />}
        {at === "duyet" &&
          (error ? (
            <Failed message={error.message} onRetry={retry} />
          ) : !apps ? (
            <div className="skeleton h-60" />
          ) : apps.length === 0 ? (
            <p className="card py-16 text-center text-muted">Chưa có đơn mở cửa hàng nào.</p>
          ) : (
            <div className="space-y-4">
              {apps.map((x) => (
                <ApplicationCard key={x.id} a={x} reload={retry} />
              ))}
            </div>
          ))}
      </Workspace>
      <Assistant open={asking} setOpen={setAsking} question={question} scope="Dữ liệu toàn sàn" suggestions={QUESTIONS} />
    </>
  );
}

export default function ManagePage() {
  const { account } = useAccount();
  const ready = account?.role === "admin" || account?.role === "quan_ly";
  return (
    <Suspense>
      {!ready && <WorkBar name="Quản lý sàn" />}
      <div className={ready ? "contents" : "wrap py-8"}>
        <Gate roles={["admin", "quan_ly"]} what="quản lý sàn">
          {(a) => <Manage a={a} />}
        </Gate>
      </div>
    </Suspense>
  );
}
