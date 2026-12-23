"use client";

import Link from "next/link";
import { useState } from "react";
import Dialog from "@/components/Dialog";
import { Notice } from "@/components/Form";
import Gate from "@/components/Gate";
import ChatButton from "@/components/ChatButton";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import { Failed, Price, Stars } from "@/components/ProductCard";
import {
  askReturn,
  CANCEL_REASONS,
  cancelOrder,
  confirmReceived,
  formatVnd,
  getMyOrders,
  getMyReturns,
  RETURN_DAYS,
  RETURN_REASONS,
  sendReview,
  type Order,
  type OrderItem,
  type ReturnRequest,
} from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

const DATE = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const TABS = ["Tất cả", "Chờ xác nhận", "Đang giao", "Đã giao", "Đã hủy", "Trả hàng"] as const;
const STAR_LABEL = ["", "Rất tệ", "Chưa ổn", "Bình thường", "Hài lòng", "Tuyệt vời"];

function shipping(o: Order) {
  if (o.ly_do_huy) return `Lý do hủy: ${o.ly_do_huy}`;
  if (!o.don_vi_van_chuyen) return null;
  if (o.ngay_giao_thuc_te) return `${o.don_vi_van_chuyen} đã giao ngày ${DATE.format(new Date(o.ngay_giao_thuc_te))}`;
  if (o.ngay_giao_du_kien) return `${o.don_vi_van_chuyen}, dự kiến giao ${DATE.format(new Date(o.ngay_giao_du_kien))}`;
  return o.don_vi_van_chuyen;
}

function CancelDialog({ o, onClose, onDone }: { o: Order; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title="Hủy đơn hàng" onClose={onClose}>
      <fieldset className="space-y-1">
        <legend className="mb-2 text-muted">Vì sao bạn hủy đơn {o.ma_don}?</legend>
        {CANCEL_REASONS.map((r) => (
          <label key={r} className="flex min-h-10 cursor-pointer items-center gap-2.5">
            <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="accent-brand" /> {r}
          </label>
        ))}
      </fieldset>
      {error && <Notice kind="bad">{error}</Notice>}
      <div className="mt-5 flex justify-end gap-2.5">
        <button onClick={onClose} className="btn">
          Giữ đơn
        </button>
        <button disabled={busy} onClick={() => void run(() => cancelOrder(o.id, reason))} className="btn btn-brand">
          {busy ? "Đang hủy…" : "Hủy đơn"}
        </button>
      </div>
    </Dialog>
  );
}

type MyReturn = Omit<ReturnRequest, "id">;
/** Còn trong hạn trả hàng: tính theo ngày, nên đúng ngày cuối vẫn gửi được. */
const canReturn = (o: Order) =>
  !!o.ngay_giao_thuc_te && Date.now() - new Date(`${o.ngay_giao_thuc_te.slice(0, 10)}T00:00:00+07:00`).getTime() < (RETURN_DAYS + 1) * 864e5;

function ReturnDialog({ o, onClose, onDone }: { o: Order; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(RETURN_REASONS[0]);
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title="Trả hàng, hoàn tiền" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const more = String(new FormData(e.currentTarget).get("mo_ta")).trim();
          void run(() => askReturn(o.id, reason, more));
        }}
      >
        <fieldset className="space-y-1">
          <legend className="mb-2 text-muted">
            Đơn {o.ma_don} gặp vấn đề gì? Cửa hàng nhận lại toàn bộ đơn và hoàn {formatVnd(o.tong_thanh_toan)}.
          </legend>
          {RETURN_REASONS.map((r) => (
            <label key={r} className="flex min-h-10 cursor-pointer items-center gap-2.5">
              <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="accent-brand" /> {r}
            </label>
          ))}
        </fieldset>
        <textarea name="mo_ta" aria-label="Mô tả thêm" placeholder="Mô tả thêm để cửa hàng xử lý nhanh hơn" rows={3} maxLength={500} className="field my-3" />
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="mt-4 flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            {busy ? "Đang gửi…" : "Gửi yêu cầu"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ReturnNote({ r }: { r: MyReturn }) {
  const text = { "Chờ xử lý": "Đang chờ cửa hàng trả lời", "Chấp nhận": "Đã chấp nhận và hoàn tiền", "Từ chối": "Không được chấp nhận" }[r.trang_thai];
  return (
    <p className="mx-4 mt-3 rounded-md bg-paper px-3.5 py-2.5 sm:mx-5">
      <b>Yêu cầu trả hàng: {text}.</b> Lý do: {r.ly_do}.{r.phan_hoi && ` Trả lời: ${r.phan_hoi}`}
    </p>
  );
}

function ReviewDialog({ o, item, onClose, onDone }: { o: Order; item: OrderItem; onClose: () => void; onDone: () => void }) {
  const [stars, setStars] = useState(5);
  const [text, setText] = useState("");
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title="Đánh giá sản phẩm" onClose={onClose}>
      <div className="flex items-center gap-3">
        <Photo src={item.anh} name={item.ten_san_pham} id={item.san_pham_id} decorative className="size-14 shrink-0 border border-line p-0.5" />
        <p className="line-clamp-2">{item.ten_san_pham}</p>
      </div>
      <div role="group" aria-label="Số sao" className="mt-4 flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} aria-pressed={stars === n} aria-label={`${n} sao`} onClick={() => setStars(n)} className="p-1">
            <svg width="30" height="30" viewBox="0 0 24 24" fill={n <= stars ? "var(--star)" : "#dcd8d6"} aria-hidden>
              <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
            </svg>
          </button>
        ))}
        <span className="ml-2 font-semibold">{STAR_LABEL[stars]}</span>
      </div>
      <textarea
        aria-label="Nhận xét"
        placeholder="Chất lượng, đóng gói, giao hàng thế nào?"
        rows={4}
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="field my-4"
      />
      {error && <Notice kind="bad">{error}</Notice>}
      <div className="mt-4 flex justify-end gap-2.5">
        <button onClick={onClose} className="btn">
          Để sau
        </button>
        <button
          disabled={busy}
          onClick={() => void run(() => sendReview({ don_hang_id: o.id, san_pham_id: item.san_pham_id, so_sao: stars, noi_dung: text }))}
          className="btn btn-brand"
        >
          {busy ? "Đang gửi…" : "Gửi đánh giá"}
        </button>
      </div>
    </Dialog>
  );
}

function OrderCard({ o, ret, reload }: { o: Order; ret?: MyReturn; reload: () => void }) {
  const [open, setOpen] = useState<"cancel" | "return" | OrderItem | null>(null);
  const finish = () => {
    setOpen(null);
    reload();
  };
  const { busy, error, run } = useAction(reload);
  const ship = shipping(o);
  const attach = { don_hang: { id: o.id, ma_don: o.ma_don, trang_thai: o.trang_thai, tong: o.tong_thanh_toan } };
  return (
    <article className="card">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <Link href={`/cua-hang?id=${o.cua_hang_id}`} className="flex min-w-0 items-center gap-2 font-semibold hover:text-brand">
          <Icon name="store" size={17} /> <span className="truncate">{o.ten_cua_hang}</span>
        </Link>
        <span className={`shrink-0 font-semibold ${o.trang_thai === "Đã giao" ? "text-fresh" : o.trang_thai === "Đã hủy" ? "text-muted" : "text-brand"}`}>
          {o.trang_thai}
        </span>
      </header>
      <ul>
        {o.san_pham.map((i) => (
          <li key={i.san_pham_id} className="flex items-center gap-3 px-4 pt-3 sm:px-5">
            <Photo src={i.anh} name={i.ten_san_pham} id={i.san_pham_id} decorative className="size-18 shrink-0 border border-line p-1" />
            <div className="min-w-0 flex-1">
              <Link href={`/san-pham?id=${i.san_pham_id}`} className="line-clamp-2 hover:text-brand">
                {i.ten_san_pham}
              </Link>
              <p className="text-muted">x{i.so_luong}</p>
            </div>
            <div className="shrink-0 text-right">
              <span className="block tabular-nums">{formatVnd(i.thanh_tien)}</span>
              {i.so_sao !== null ? (
                <Stars value={i.so_sao} size={14} />
              ) : (
                o.trang_thai === "Đã giao" && (
                  <button
                    onClick={() => setOpen(i)}
                    className="mt-1 rounded-sm border border-brand px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand-soft"
                  >
                    Đánh giá
                  </button>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
      {ret && <ReturnNote r={ret} />}
      <footer className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-line bg-[#fafafa] px-4 py-3.5 sm:px-5">
        <div className="leading-6 text-muted">
          <p>
            Mã đơn {o.ma_don}, đặt ngày {DATE.format(new Date(o.ngay_dat))}
          </p>
          <p>Thanh toán: {o.phuong_thuc_thanh_toan === "COD" ? "khi nhận hàng" : o.phuong_thuc_thanh_toan}</p>
          {ship && <p>{ship}</p>}
          <p className="mt-1 flex flex-wrap gap-x-4">
            <ChatButton target={{ store: o.cua_hang_id, attach }} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
              <Icon name="chat" size={15} /> Nhắn shop
            </ChatButton>
            <ChatButton target={{ cskh: true, attach }} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
              <Icon name="spark" size={15} /> Hỏi chăm sóc khách hàng
            </ChatButton>
          </p>
        </div>
        <div className="ml-auto text-right">
          <p className="text-xs text-muted">
            Phí giao {formatVnd(o.phi_van_chuyen)}
            {o.giam_gia > 0 && `, giảm ${formatVnd(o.giam_gia)}`}
          </p>
          <p>
            Thành tiền <Price value={o.tong_thanh_toan} className="text-xl" />
          </p>
          {error && (
            <p role="alert" className="text-price">
              {error}
            </p>
          )}
          {o.trang_thai === "Chờ xác nhận" && (
            <button onClick={() => setOpen("cancel")} className="btn mt-2">
              Hủy đơn
            </button>
          )}
          {o.trang_thai === "Đã giao" && !ret && canReturn(o) && (
            <button onClick={() => setOpen("return")} className="btn mt-2">
              Trả hàng, hoàn tiền
            </button>
          )}
          {o.trang_thai === "Đang giao" && (
            <button disabled={busy} onClick={() => void run(() => confirmReceived(o.id))} className="btn btn-brand mt-2">
              Đã nhận được hàng
            </button>
          )}
        </div>
      </footer>
      {open === "cancel" && <CancelDialog o={o} onClose={() => setOpen(null)} onDone={finish} />}
      {open === "return" && <ReturnDialog o={o} onClose={() => setOpen(null)} onDone={finish} />}
      {open && typeof open === "object" && <ReviewDialog o={o} item={open} onClose={() => setOpen(null)} onDone={finish} />}
    </article>
  );
}

const PAGE = 20;
function Orders() {
  const { data, error, retry } = useLoad("orders", () => Promise.all([getMyOrders(), getMyReturns()]));
  const kept = useKept(data);
  const all = kept?.[0];
  const [tab, setTab] = useState<(typeof TABS)[number]>("Tất cả");
  const [limit, setLimit] = useState(PAGE);
  const shown = all?.filter((o) => tab === "Tất cả" || o.trang_thai === tab);

  if (error) return <Failed message={error.message} onRetry={retry} />;
  return (
    <>
      <div role="group" aria-label="Trạng thái đơn" className="card no-scrollbar flex overflow-x-auto">
        {TABS.map((t) => {
          const n = t === "Chờ xác nhận" || t === "Đang giao" ? (all?.filter((o) => o.trang_thai === t).length ?? 0) : 0;
          return (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                setLimit(PAGE);
              }}
              aria-pressed={tab === t}
              className={`min-h-12 flex-1 border-b-2 px-4 whitespace-nowrap ${tab === t ? "border-brand font-semibold text-brand" : "border-transparent hover:text-brand"}`}
            >
              {t}
              {n > 0 && <span className="text-brand"> ({n})</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-3 space-y-3">
        {!shown && Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton h-48" />)}
        {shown?.slice(0, limit).map((o) => (
          <OrderCard key={o.id} o={o} ret={kept?.[1].find((r) => r.don_hang_id === o.id)} reload={retry} />
        ))}
        {shown?.length === 0 && (
          <div className="card py-16 text-center">
            <p className="text-muted">{tab === "Tất cả" ? "Bạn chưa có đơn hàng nào." : "Không có đơn nào ở mục này."}</p>
            <Link href="/" className="btn btn-brand mt-4">
              Mua sắm ngay
            </Link>
          </div>
        )}
        {shown && shown.length > limit && (
          <button onClick={() => setLimit(limit + PAGE)} className="btn w-full">
            Xem thêm đơn cũ
          </button>
        )}
      </div>
    </>
  );
}

export default function OrdersPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-3 text-xl font-semibold">Đơn mua</h1>
      <Gate roles={["khach_hang", "nguoi_ban"]} what="xem đơn mua">
        {(a) => <Orders key={a.email} />}
      </Gate>
    </div>
  );
}
