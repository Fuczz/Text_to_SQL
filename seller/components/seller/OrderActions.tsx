"use client";

import { useState } from "react";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Form";
import { CARRIERS, SELLER_CANCEL_REASONS, sellerOrderAction, type SellerOrder } from "@/lib/shop";
import { useAction } from "@/lib/use-load";

/** Nút xử lý một đơn: xác nhận gửi hàng, hủy, báo đã giao. */
export default function OrderActions({ o, reload }: { o: Pick<SellerOrder, "id" | "trang_thai">; reload: () => void }) {
  const [open, setOpen] = useState<"ship" | "cancel" | null>(null);
  const [carrier, setCarrier] = useState(CARRIERS[0]);
  const [reason, setReason] = useState(SELLER_CANCEL_REASONS[0]);
  const { busy, error, run } = useAction(() => {
    setOpen(null);
    reload();
  });
  if (o.trang_thai !== "Chờ xác nhận" && o.trang_thai !== "Đang giao") return null;
  return (
    <div className="mt-2 flex flex-wrap justify-end gap-2">
      {error && !open && (
        <p role="alert" className="w-full text-price">
          {error}
        </p>
      )}
      {o.trang_thai === "Đang giao" ? (
        <button disabled={busy} onClick={() => void run(() => sellerOrderAction(o.id, { hanh_dong: "da_giao" }))} className="btn">
          Đã giao xong
        </button>
      ) : (
        <>
          <button onClick={() => setOpen("cancel")} className="btn">
            Hủy đơn
          </button>
          <button onClick={() => setOpen("ship")} className="btn btn-brand">
            Xác nhận, gửi hàng
          </button>
        </>
      )}
      {open && (
        <Dialog title={open === "ship" ? "Gửi hàng" : "Hủy đơn"} onClose={() => setOpen(null)}>
          <div className="space-y-4 text-left">
            {open === "ship" ? (
              <Field label="Đơn vị vận chuyển">
                <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="field">
                  {CARRIERS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="Lý do" hint="Hàng sẽ được trả về kho, khách được hoàn tiền nếu đã thanh toán.">
                <select value={reason} onChange={(e) => setReason(e.target.value)} className="field">
                  {SELLER_CANCEL_REASONS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            )}
            {error && <Notice kind="bad">{error}</Notice>}
            <div className="flex justify-end gap-2.5">
              <button onClick={() => setOpen(null)} className="btn">
                Quay lại
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    sellerOrderAction(o.id, open === "ship" ? { hanh_dong: "xac_nhan", don_vi_van_chuyen: carrier } : { hanh_dong: "huy", ly_do: reason }),
                  )
                }
                className="btn btn-brand"
              >
                {open === "ship" ? "Gửi hàng" : "Hủy đơn này"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
