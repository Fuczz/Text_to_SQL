"use client";

import { toast } from "@/components/Toast";
import { Failed, Field, Notice, PageHead } from "@/components/Ui";
import { api, num, type Settings } from "@/lib/api";
import { useAction, useLoad } from "@/lib/use-load";

const FIELDS: { key: keyof Settings; label: string; hint: string; step: number; max: number }[] = [
  { key: "mien_phi_giao_tu", label: "Miễn phí giao cho đơn từ (₫)", hint: "Tính trên tiền hàng của từng cửa hàng, sau giảm giá.", step: 1000, max: 100_000_000 },
  { key: "phi_giao_cung_tinh", label: "Phí giao cùng tỉnh (₫)", hint: "Khi khách và cửa hàng ở cùng tỉnh, thành.", step: 1000, max: 1_000_000 },
  { key: "phi_giao_khac_tinh", label: "Phí giao khác tỉnh (₫)", hint: "", step: 1000, max: 1_000_000 },
  { key: "cau_hoi_moi_ngay", label: "Số câu hỏi trợ lý AI mỗi người mỗi ngày", hint: "Hết lượt thì phải đợi sang hôm sau.", step: 1, max: 10_000 },
];

export default function SettingsPage() {
  const { data, error, retry } = useLoad("settings", () => api.get<{ gia_tri: Settings; mac_dinh: Settings }>("/admin/settings"), { fresh: true });
  const save = useAction(() => {
    toast("Đã lưu cài đặt");
    retry();
  });
  return (
    <>
      <PageHead title="Cài đặt sàn" note="Áp dụng cho đơn đặt sau khi lưu. Đơn cũ giữ nguyên phí đã tính." />
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !data ? (
        <div className="skeleton h-80 max-w-xl" />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save.run(() => api.put("/admin/settings", Object.fromEntries(FIELDS.map((x) => [x.key, Number(f.get(x.key))]))));
          }}
          className="card max-w-xl space-y-5 p-5"
        >
          {FIELDS.map((x) => (
            <Field key={x.key} label={x.label} hint={`${x.hint} Mặc định ${num(data.mac_dinh[x.key])}.`.trim()}>
              <input name={x.key} type="number" required min={x.key === "cau_hoi_moi_ngay" ? 1 : 0} max={x.max} step={x.step} defaultValue={data.gia_tri[x.key]} className="field max-w-60" />
            </Field>
          ))}
          {save.error && <Notice kind="bad">{save.error}</Notice>}
          <button disabled={save.busy} className="btn btn-brand">
            Lưu cài đặt
          </button>
        </form>
      )}
    </>
  );
}
