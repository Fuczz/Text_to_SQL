"use client";

import Link from "next/link";
import { useState } from "react";
import Dialog from "@/components/Dialog";
import List from "@/components/List";
import LockDialog from "@/components/LockDialog";
import { toast } from "@/components/Toast";
import { Field, Notice, PageHead, Status } from "@/components/Ui";
import { api, day, num, percent, SHOP_URL, shortVnd, type StoreRow } from "@/lib/api";
import { PROVINCES } from "@/lib/provinces";
import { useAction } from "@/lib/use-load";

function EditDialog({ s, onClose, onDone }: { s: StoreRow; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title="Sửa cửa hàng" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api.put(`/admin/stores/${s.id}`, Object.fromEntries(new FormData(e.currentTarget))));
        }}
        className="space-y-4"
      >
        <Field label="Tên cửa hàng">
          <input name="ten_cua_hang" required minLength={2} maxLength={80} defaultValue={s.ten_cua_hang} className="field" />
        </Field>
        <Field label="Gửi hàng từ">
          <select name="tinh_thanh" defaultValue={s.tinh_thanh} className="field">
            {[...new Set([s.tinh_thanh, ...PROVINCES])].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="Loại" hint="Mall có nhãn riêng và nằm ở mục Mall trên trang chủ.">
          <select name="loai" defaultValue={s.loai} className="field">
            <option>Thường</option>
            <option>Mall</option>
          </select>
        </Field>
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            Lưu
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function StoresPage() {
  const [at, setAt] = useState<{ s: StoreRow; act: "sua" | "khoa" } | null>(null);
  const [version, setVersion] = useState(0);
  const done = (text: string) => {
    setAt(null);
    setVersion(version + 1);
    toast(text);
  };
  return (
    <>
      <PageHead title="Cửa hàng" note="Số đơn, tỷ lệ hủy và doanh thu tính trong 30 ngày qua." />
      <List<StoreRow>
        path="/admin/store-list"
        version={version}
        filters={[
          { kind: "search", key: "q", label: "Tên hoặc mã cửa hàng" },
          { kind: "select", key: "loc", label: "Loại", options: [["", "Tất cả"], ["mall", "Mall"], ["thuong", "Thường"], ["tam_nghi", "Tạm nghỉ"], ["bi_khoa", "Bị khóa"]] },
        ]}
        rowKey={(s) => s.id}
        unit="cửa hàng"
        empty="Không có cửa hàng nào khớp."
        columns={[
          { head: "Cửa hàng", cell: (s) => <span><a href={`${SHOP_URL}/cua-hang?id=${s.id}`} target="_blank" rel="noreferrer" className="font-medium hover:text-brand">{s.ten_cua_hang}</a>{s.loai === "Mall" && <span className="ml-2 rounded-sm border border-brand px-1 text-xs text-brand">Mall</span>}<span className="block text-muted">{s.tinh_thanh}, tham gia {day(s.ngay_tham_gia)}</span></span> },
          { head: "Chủ shop", cell: (s) => s.chu_cua_hang ?? <span className="text-muted">Chưa gắn tài khoản</span> },
          { head: "Đang bán", right: true, cell: (s) => <Link href={`/san-pham?cua_hang=${s.id}`} className="text-brand hover:underline">{num(s.dang_ban)}</Link> },
          { head: "Đơn", right: true, cell: (s) => <Link href={`/don-hang?cua_hang=${s.id}`} className="text-brand hover:underline">{num(s.so_don)}</Link> },
          { head: "Tỷ lệ hủy", right: true, cell: (s) => percent(s.da_huy, s.so_don) },
          { head: "Doanh thu", right: true, cell: (s) => shortVnd(s.doanh_thu) },
          { head: "Sao", right: true, cell: (s) => s.so_sao_tb?.toLocaleString("vi-VN") ?? "Chưa có" },
          { head: "Trạng thái", cell: (s) => <span><Status>{s.trang_thai}</Status>{s.ly_do_khoa && <span className="block text-xs text-muted">{s.ly_do_khoa}</span>}</span> },
          { head: "Thao tác", right: true, cell: (s) => <span><button onClick={() => setAt({ s, act: "sua" })} className="act">Sửa</button><button onClick={() => setAt({ s, act: "khoa" })} className="act">{s.trang_thai === "Bị khóa" ? "Mở khóa" : "Khóa"}</button></span> },
        ]}
      />
      {at?.act === "sua" && <EditDialog s={at.s} onClose={() => setAt(null)} onDone={() => done("Đã lưu cửa hàng")} />}
      {at?.act === "khoa" && (
        <LockDialog
          path={`/admin/stores/${at.s.id}/lock`}
          what="cửa hàng"
          name={at.s.ten_cua_hang}
          locked={at.s.trang_thai === "Bị khóa"}
          effect={["Mọi sản phẩm của cửa hàng biến khỏi sàn. Đơn đang chạy vẫn được xử lý tiếp.", "Cửa hàng và sản phẩm hiện lại trên sàn."]}
          choices={["Tỷ lệ hủy đơn quá cao", "Bán hàng cấm, hàng giả", "Gian lận đơn hàng"]}
          onClose={() => setAt(null)}
          onDone={() => done(at.s.trang_thai === "Bị khóa" ? "Đã mở khóa cửa hàng" : "Đã khóa cửa hàng")}
        />
      )}
    </>
  );
}
