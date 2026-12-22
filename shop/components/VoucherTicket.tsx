"use client";

import { toast } from "@/components/Toast";
import { formatVnd, type Voucher } from "@/lib/shop";

const DAY = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit" });
const short = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

export default function VoucherTicket({ v }: { v: Voucher }) {
  const percent = v.loai === "Phần trăm";
  return (
    <div className="ticket flex w-80 shrink-0 snap-start items-center rounded-lg bg-card py-3 pr-3">
      <p className="w-21 shrink-0 border-r border-dashed border-[#cfcac7] text-center text-[1.625rem] leading-11 font-extrabold text-brand">
        {percent ? `${v.gia_tri}%` : short(v.gia_tri)}
      </p>
      <div className="min-w-0 flex-1 pl-3.5 text-xs leading-4.5 text-muted">
        <p className="truncate text-sm font-semibold text-ink">{v.ten_cua_hang ?? "Toàn sàn"}</p>
        <p>
          Đơn từ {formatVnd(v.don_toi_thieu)}
          {percent && v.giam_toi_da ? `, giảm tối đa ${short(v.giam_toi_da)}` : ""}
        </p>
        <p>Đến {DAY.format(new Date(v.ngay_ket_thuc)).replace("-", "/")}</p>
      </div>
      <button
        onClick={() =>
          navigator.clipboard.writeText(v.ma_code).then(
            () => toast(`Đã chép mã ${v.ma_code}, dán khi thanh toán`),
            () => toast(`Mã của bạn: ${v.ma_code}`),
          )
        }
        aria-label={`Chép mã ${v.ma_code}`}
        className="min-h-10 px-2 font-semibold text-brand hover:underline"
      >
        Chép mã
      </button>
    </div>
  );
}
