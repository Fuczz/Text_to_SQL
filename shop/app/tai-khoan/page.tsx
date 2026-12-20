"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AddressFields, Field, Notice, readAddress } from "@/components/Form";
import Gate from "@/components/Gate";
import { refreshAccount } from "@/lib/account";
import { ROLE_LABEL, updateAccount, type Account } from "@/lib/shop";

function Profile({ a }: { a: Account }) {
  const buyer = a.role === "khach_hang" || a.role === "nguoi_ban";
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setNote(null);
    try {
      await updateAccount({ full_name: String(f.get("full_name")).trim(), dia_chi: buyer ? readAddress(f) : null });
      setNote({ ok: true, text: "Đã lưu." });
      void refreshAccount();
    } catch (err) {
      setNote({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[17rem_1fr]">
      <aside className="card p-5">
        <p className="truncate text-lg font-semibold">{a.full_name ?? "Chưa đặt tên"}</p>
        <p className="truncate text-muted">{a.email}</p>
        <dl className="mt-4 space-y-2.5 border-t border-line pt-4 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dt]:text-muted [&_dd]:text-right [&_dd]:font-semibold">
          <div>
            <dt>Vai trò</dt>
            <dd>{ROLE_LABEL[a.role]}</dd>
          </div>
          {a.hang_thanh_vien && (
            <div>
              <dt>Hạng thành viên</dt>
              <dd>{a.hang_thanh_vien}</dd>
            </div>
          )}
          {a.ma_kh && (
            <div>
              <dt>Mã khách hàng</dt>
              <dd>{a.ma_kh}</dd>
            </div>
          )}
          {a.ten_cua_hang && (
            <div>
              <dt>Cửa hàng</dt>
              <dd>
                <Link href={`/cua-hang?id=${a.cua_hang_id}`} className="text-brand hover:underline">
                  {a.ten_cua_hang}
                </Link>
              </dd>
            </div>
          )}
        </dl>
        {a.role === "khach_hang" && (
          <Link href="/mo-cua-hang" className="btn mt-5 w-full">
            {a.don_mo_cua_hang?.trang_thai === "Chờ duyệt" ? "Xem đơn mở cửa hàng" : "Mở cửa hàng"}
          </Link>
        )}
      </aside>
      <form onSubmit={submit} className="card space-y-5 p-5 sm:p-6">
        <h1 className="text-lg font-semibold">Hồ sơ của tôi</h1>
        <div className="sm:w-1/2 sm:pr-2">
          <Field label="Họ tên">
            <input name="full_name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={a.full_name ?? ""} className="field" />
          </Field>
        </div>
        {buyer && (
          <fieldset className="border-t border-line pt-5">
            <legend className="float-left mb-3 w-full font-semibold">Địa chỉ nhận hàng</legend>
            <div className="clear-both">
              <AddressFields a={a.dia_chi} name={a.full_name} />
            </div>
          </fieldset>
        )}
        {note && <Notice kind={note.ok ? "ok" : "bad"}>{note.text}</Notice>}
        <button disabled={busy} className="btn btn-brand min-w-32">
          {busy ? "Đang lưu…" : "Lưu"}
        </button>
      </form>
    </div>
  );
}

export default function AccountPage() {
  return <Gate what="xem tài khoản">{(a) => <Profile key={a.email} a={a} />}</Gate>;
}
