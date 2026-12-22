"use client";

import { useState } from "react";
import { Field, Notice, ProvinceSelect } from "@/components/Form";
import Photo from "@/components/Photo";
import { Failed } from "@/components/ProductCard";
import { toast } from "@/components/Toast";
import { refreshAccount } from "@/lib/account";
import { getStoreSettings, saveStoreSettings, type StoreSettings } from "@/lib/shop";
import { useAction, useLoad } from "@/lib/use-load";

function StoreForm({ s, reload }: { s: StoreSettings; reload: () => void }) {
  const [photo, setPhoto] = useState(s.anh_dai_dien ?? "");
  const { busy, error, run } = useAction(() => {
    toast("Đã lưu thiết lập cửa hàng");
    reload();
    void refreshAccount(); // tên cửa hàng hiện ở góc menu
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const v = (k: string) => String(f.get(k) ?? "").trim();
        void run(() =>
          saveStoreSettings({ ten_cua_hang: v("ten_cua_hang"), tinh_thanh: v("tinh_thanh"), gioi_thieu: v("gioi_thieu"), anh_dai_dien: photo.trim(), tam_nghi: f.get("tam_nghi") === "on" }),
        );
      }}
      className="card max-w-2xl space-y-5 p-5 sm:p-6"
    >
      {s.trang_thai === "Bị khóa" && <Notice kind="bad">Cửa hàng đang bị sàn khóa. Lý do: {s.ly_do_khoa}. Bạn sửa được thông tin, nhưng chỉ quản trị viên mở lại được.</Notice>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Tên cửa hàng">
          <input name="ten_cua_hang" required minLength={2} maxLength={80} defaultValue={s.ten_cua_hang} className="field" />
        </Field>
        <Field label="Gửi hàng từ" hint="Dùng để tính phí giao cho khách.">
          <ProvinceSelect name="tinh_thanh" value={s.tinh_thanh} />
        </Field>
      </div>
      <Field label="Giới thiệu" hint="Hiện ở đầu trang cửa hàng.">
        <textarea name="gioi_thieu" rows={4} maxLength={500} defaultValue={s.gioi_thieu ?? ""} className="field" />
      </Field>
      <div className="flex items-start gap-4">
        <Photo src={photo.startsWith("https://") ? photo.trim() : null} name="Ảnh cửa hàng" id={s.id} className="size-16 shrink-0 rounded-full border border-line" />
        <div className="min-w-0 flex-1">
          <Field label="Link ảnh cửa hàng" hint="Link https://, ảnh vuông là đẹp nhất. Để trống thì không hiện ảnh.">
            <input type="url" value={photo} onChange={(e) => setPhoto(e.target.value)} pattern="https://.+" title="Link bắt đầu bằng https://" maxLength={600} className="field" />
          </Field>
        </div>
      </div>
      {s.trang_thai !== "Bị khóa" && (
        <label className="flex gap-3 rounded-md border border-line p-4">
          <input name="tam_nghi" type="checkbox" defaultChecked={s.trang_thai === "Tạm nghỉ"} className="mt-0.5 size-4.5 shrink-0 accent-brand" />
          <span>
            <span className="block font-semibold">Tạm nghỉ bán</span>
            <span className="text-muted">Ẩn mọi sản phẩm và ngừng nhận đơn mới. Đơn đang có vẫn phải xử lý. Bỏ chọn để mở bán lại.</span>
          </span>
        </label>
      )}
      {error && <Notice kind="bad">{error}</Notice>}
      <button disabled={busy} className="btn btn-brand">
        {busy ? "Đang lưu…" : "Lưu thiết lập"}
      </button>
    </form>
  );
}

export default function StoreTab() {
  const { data, error, retry } = useLoad("store-settings", getStoreSettings, { fresh: true });
  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!data) return <div className="skeleton h-96 max-w-2xl" />;
  return <StoreForm s={data} reload={retry} />;
}
