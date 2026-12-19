"use client";

import type { ReactNode } from "react";
import { PROVINCES } from "@/lib/provinces";
import type { Address } from "@/lib/shop";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block font-medium">
      <span className="mb-1 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

export function ProvinceSelect({ name, value }: { name: string; value?: string }) {
  return (
    <select name={name} required defaultValue={value ?? ""} className="field">
      <option value="" disabled>
        Chọn tỉnh, thành phố
      </option>
      {PROVINCES.map((p) => (
        <option key={p}>{p}</option>
      ))}
    </select>
  );
}

export function AddressFields({ a, name }: { a?: Address | null; name?: string | null }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Người nhận">
        <input name="nguoi_nhan" required minLength={2} maxLength={80} autoComplete="name" defaultValue={a?.nguoi_nhan ?? name ?? ""} className="field" />
      </Field>
      <Field label="Số điện thoại">
        <input
          name="so_dien_thoai"
          type="tel"
          required
          pattern="0[0-9]{9}"
          title="10 chữ số, bắt đầu bằng 0"
          autoComplete="tel-national"
          defaultValue={a?.so_dien_thoai}
          className="field"
        />
      </Field>
      <Field label="Tỉnh, thành phố">
        <ProvinceSelect name="tinh_thanh" value={a?.tinh_thanh} />
      </Field>
      <Field label="Số nhà, đường, phường">
        <input name="dia_chi" required minLength={5} maxLength={200} autoComplete="street-address" defaultValue={a?.dia_chi} className="field" />
      </Field>
    </div>
  );
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const readAddress = (f: FormData): Address => ({
  nguoi_nhan: text(f, "nguoi_nhan"),
  so_dien_thoai: text(f, "so_dien_thoai"),
  tinh_thanh: text(f, "tinh_thanh"),
  dia_chi: text(f, "dia_chi"),
});

export function Notice({ kind, children }: { kind: "ok" | "bad"; children: ReactNode }) {
  return (
    <p role={kind === "bad" ? "alert" : "status"} className={`rounded-sm px-3.5 py-2.5 ${kind === "bad" ? "bg-price-soft text-brand-deep" : "bg-fresh-soft text-fresh"}`}>
      {children}
    </p>
  );
}
