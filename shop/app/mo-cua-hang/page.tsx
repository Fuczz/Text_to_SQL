"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Field, Notice, ProvinceSelect } from "@/components/Form";
import Gate from "@/components/Gate";
import { refreshAccount } from "@/lib/account";
import { applyForStore, SELLER_URL, type Account } from "@/lib/shop";

function Apply({ a }: { a: Account }) {
  const don = a.don_mo_cua_hang;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k)).trim();
    setBusy(true);
    setError(null);
    try {
      await applyForStore({ ten_cua_hang: v("ten_cua_hang"), tinh_thanh: v("tinh_thanh"), gioi_thieu: v("gioi_thieu") });
      await refreshAccount();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  if (a.role === "nguoi_ban")
    return (
      <div className="card px-5 py-16 text-center">
        <p className="text-lg font-semibold">Cửa hàng {a.ten_cua_hang} đã mở</p>
        <Link href={SELLER_URL} className="btn btn-brand mt-4">
          Vào Kênh người bán
        </Link>
      </div>
    );
  if (don?.trang_thai === "Chờ duyệt")
    return (
      <div className="card mx-auto max-w-xl p-6">
        <h1 className="text-lg font-semibold">Đơn mở cửa hàng đang chờ duyệt</h1>
        <p className="mt-1 text-muted">Admin của Chợ Mây sẽ xem đơn này. Khi được duyệt, tài khoản của bạn thành người bán.</p>
        <dl className="mt-4 grid grid-cols-[8rem_1fr] gap-y-2.5 border-t border-line pt-4 [&_dt]:text-muted">
          <dt>Tên cửa hàng</dt>
          <dd className="font-semibold">{don.ten_cua_hang}</dd>
          <dt>Gửi hàng từ</dt>
          <dd>{don.tinh_thanh}</dd>
          <dt>Giới thiệu</dt>
          <dd className="break-words">{don.gioi_thieu}</dd>
        </dl>
      </div>
    );
  return (
    <form onSubmit={submit} className="card mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-lg font-semibold">Mở cửa hàng trên Chợ Mây</h1>
      {don?.trang_thai === "Từ chối" && (
        <Notice kind="bad">
          Đơn “{don.ten_cua_hang}” bị từ chối: {don.ly_do} Bạn có thể sửa và gửi lại.
        </Notice>
      )}
      <Field label="Tên cửa hàng">
        <input name="ten_cua_hang" required minLength={2} maxLength={80} defaultValue={don?.ten_cua_hang} className="field" />
      </Field>
      <Field label="Gửi hàng từ">
        <ProvinceSelect name="tinh_thanh" value={don?.tinh_thanh} />
      </Field>
      <Field label="Bạn bán gì?" hint="Nói ngắn gọn mặt hàng và nguồn hàng để admin duyệt nhanh.">
        <textarea name="gioi_thieu" required minLength={10} maxLength={500} rows={4} defaultValue={don?.gioi_thieu} className="field" />
      </Field>
      {error && <Notice kind="bad">{error}</Notice>}
      <button disabled={busy} className="btn btn-brand w-full">
        {busy ? "Đang gửi…" : "Gửi đơn"}
      </button>
    </form>
  );
}

export default function OpenStorePage() {
  return (
    <Gate roles={["khach_hang", "nguoi_ban"]} what="mở cửa hàng">
      {(a) => <Apply a={a} />}
    </Gate>
  );
}
