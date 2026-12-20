"use client";

import Link from "next/link";
import { useState } from "react";
import { AddressFields, Notice, readAddress } from "@/components/Form";
import Gate from "@/components/Gate";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import { MallBadge, Price } from "@/components/ProductCard";
import { refreshAccount } from "@/lib/account";
import { clearCart, useCart } from "@/lib/cart";
import { formatVnd, getQuote, getVouchers, PAYMENTS, placeOrder, type Account, type Address, type Payment, type Voucher } from "@/lib/shop";
import { useLoad } from "@/lib/use-load";

const PAYMENT_NOTE: Record<Payment, string> = {
  COD: "Trả tiền khi nhận hàng",
  "Ví điện tử": "Mô phỏng, không trừ tiền thật",
  Thẻ: "Mô phỏng, không cần nhập số thẻ",
  "Chuyển khoản": "Mô phỏng, không cần chuyển tiền",
};
const voucherText = (v: Voucher) =>
  `${v.ma_code}: giảm ${v.loai === "Phần trăm" ? `${v.gia_tri}%` : formatVnd(v.gia_tri)}, đơn từ ${formatVnd(v.don_toi_thieu)}`;

type Placed = Awaited<ReturnType<typeof placeOrder>>;

function Done({ r }: { r: Placed }) {
  return (
    <div className="card mx-auto max-w-xl p-6 text-center sm:p-9">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-fresh text-white">
        <Icon name="check" size={34} />
      </span>
      <h1 className="mt-4 text-xl font-semibold">Đặt hàng thành công</h1>
      <ul className="mt-5 divide-y divide-line border-y border-line text-left">
        {r.don_hang.map((d) => (
          <li key={d.id} className="flex items-baseline justify-between gap-4 py-3">
            <span>
              <span className="font-semibold">{d.ten_cua_hang}</span>
              <span className="block text-xs text-muted">{d.ma_don}</span>
            </span>
            <Price value={d.tong_thanh_toan} />
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center gap-2.5">
        <Link href="/" className="btn">
          Mua tiếp
        </Link>
        <Link href="/don-hang" className="btn btn-brand">
          Xem đơn mua
        </Link>
      </div>
    </div>
  );
}

function Checkout({ a }: { a: Account }) {
  const cart = useCart();
  const [address, setAddress] = useState<Address | null>(a.dia_chi);
  const [editing, setEditing] = useState(!a.dia_chi);
  const [codes, setCodes] = useState<Record<number, string>>({});
  const [pay, setPay] = useState<Payment>("COD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);

  const request = { items: cart.map((i) => ({ san_pham_id: i.id, so_luong: i.so_luong })), ma_giam_gia: codes };
  const key = JSON.stringify([request, address?.tinh_thanh]);
  const { data: quote, error: quoteError, retry } = useLoad(key, async () =>
    cart.length ? getQuote({ ...request, tinh_thanh: address?.tinh_thanh }) : null,
    { fresh: true },
  );
  const { data: vouchers } = useLoad("vouchers", getVouchers);

  async function order() {
    if (!address || editing || !quote) return;
    setBusy(true);
    setError(null);
    try {
      const r = await placeOrder({ ...request, phuong_thuc: pay, giao_toi: address });
      setPlaced(r);
      clearCart();
      scrollTo({ top: 0 });
      void refreshAccount();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (placed) return <Done r={placed} />;
  if (cart.length === 0)
    return (
      <div className="card px-5 py-16 text-center">
        <p className="text-lg font-semibold">Chưa có món nào để thanh toán</p>
        <Link href="/" className="btn btn-brand mt-4">
          Mua sắm ngay
        </Link>
      </div>
    );

  const badCode = quote?.cua_hang.some((g) => g.loi_ma);
  const sum = (k: "tien_hang" | "giam_gia" | "phi_van_chuyen") => quote?.cua_hang.reduce((s, g) => s + g[k], 0) ?? 0;

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Thanh toán</h1>

      <section className="card border-t-3 border-brand p-5">
        <div className="mb-3 flex items-center gap-2 text-base font-semibold text-brand">
          <Icon name="pin" size={19} />
          <h2>Địa chỉ nhận hàng</h2>
        </div>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setAddress(readAddress(new FormData(e.currentTarget)));
              setEditing(false);
            }}
          >
            <AddressFields a={address} name={a.full_name} />
            <button className="btn btn-soft mt-4">Dùng địa chỉ này</button>
          </form>
        ) : (
          address && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>
                <span className="font-semibold">
                  {address.nguoi_nhan} ({address.so_dien_thoai})
                </span>
                <span className="max-sm:block sm:ml-4">
                  {address.dia_chi}, {address.tinh_thanh}
                </span>
              </p>
              <button onClick={() => setEditing(true)} className="font-semibold text-brand hover:underline">
                Thay đổi
              </button>
            </div>
          )
        )}
      </section>

      {quoteError ? (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p role="alert" className="text-price">
            {quoteError.message}
          </p>
          <span className="flex gap-2">
            <Link href="/gio-hang" className="btn">
              Sửa giỏ hàng
            </Link>
            <button onClick={retry} className="btn">
              Thử lại
            </button>
          </span>
        </div>
      ) : !quote ? (
        <div aria-label="Đang tính tiền" className="skeleton h-64" />
      ) : (
        quote.cua_hang.map((g) => (
          <section key={g.cua_hang_id} className="card">
            <h2 className="flex items-center gap-2 border-b border-line px-5 py-3 font-semibold">
              {g.loai_cua_hang === "Mall" && <MallBadge />}
              {g.ten_cua_hang}
            </h2>
            <ul>
              {g.san_pham.map((p) => (
                <li key={p.san_pham_id} className="flex items-center gap-3 px-5 pt-3">
                  <Photo src={p.anh} name={p.ten_san_pham} id={p.san_pham_id} decorative className="size-13 shrink-0 border border-line p-0.5" />
                  <span className="line-clamp-2 min-w-0 flex-1">{p.ten_san_pham}</span>
                  <span className="shrink-0 text-right tabular-nums">
                    {formatVnd(p.don_gia)} x{p.so_luong}
                    <span className="block font-semibold">{formatVnd(p.thanh_tien)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 grid gap-x-8 gap-y-3 border-t border-dashed border-line bg-[#fafafa] px-5 py-4 md:grid-cols-[1fr_auto]">
              <label className="flex min-w-0 max-w-full flex-wrap max-sm:w-full items-center gap-x-3 gap-y-1.5">
                <span className="flex items-center gap-1.5">
                  <Icon name="ticket" size={18} className="text-brand" /> Mã giảm giá
                </span>
                <select
                  value={codes[g.cua_hang_id] ?? ""}
                  onChange={(e) => setCodes({ ...codes, [g.cua_hang_id]: e.target.value })}
                  className="min-h-9 max-w-full max-sm:w-full min-w-0 rounded-sm border border-line bg-card px-2 max-sm:text-base"
                >
                  <option value="">Không dùng mã</option>
                  {vouchers
                    ?.filter((v) => v.cua_hang_id === null || v.cua_hang_id === g.cua_hang_id)
                    .map((v) => (
                      <option key={v.id} value={v.ma_code} disabled={g.tien_hang < v.don_toi_thieu}>
                        {voucherText(v)}
                      </option>
                    ))}
                </select>
                {g.loi_ma && (
                  <span role="alert" className="w-full text-price">
                    {g.loi_ma}
                  </span>
                )}
              </label>
              <p className="text-right tabular-nums">
                {g.giam_gia > 0 && <span className="block text-fresh">Giảm {formatVnd(g.giam_gia)}</span>}
                <span className="block text-muted">Phí giao: {g.phi_van_chuyen ? formatVnd(g.phi_van_chuyen) : "miễn phí"}</span>
                Tổng cửa hàng này <Price value={g.tong_thanh_toan} className="text-base" />
              </p>
            </div>
          </section>
        ))
      )}

      <section className="card p-5">
        <fieldset>
          <legend className="text-base font-semibold">Phương thức thanh toán</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {PAYMENTS.map((p) => (
              <label key={p} className="cursor-pointer rounded-sm border border-line p-3 has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:outline-2 has-focus-visible:outline-brand">
                <span className="flex items-center gap-2 font-semibold">
                  <input type="radio" name="pay" checked={pay === p} onChange={() => setPay(p)} className="accent-brand" />
                  {p === "COD" ? "Khi nhận hàng" : p}
                </span>
                <span className="mt-0.5 block pl-5.5 text-xs text-muted">{PAYMENT_NOTE[p]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <dl className="mt-5 ml-auto grid max-w-xs grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-2 border-t border-line pt-4 [&_dd]:text-right [&_dd]:tabular-nums [&_dt]:text-muted">
          <dt>Tiền hàng</dt>
          <dd>{formatVnd(sum("tien_hang"))}</dd>
          {sum("giam_gia") > 0 && (
            <>
              <dt>Giảm giá</dt>
              <dd>-{formatVnd(sum("giam_gia"))}</dd>
            </>
          )}
          <dt>Phí giao</dt>
          <dd>{formatVnd(sum("phi_van_chuyen"))}</dd>
          <dt>Tổng thanh toán</dt>
          <dd>
            <Price value={quote?.tong ?? 0} className="text-2xl" />
          </dd>
        </dl>
        <div className="mt-4 flex flex-col items-end gap-3">
          {error && <Notice kind="bad">{error}</Notice>}
          {editing && <p className="text-muted">Điền địa chỉ rồi bấm “Dùng địa chỉ này” để đặt hàng.</p>}
          <button onClick={() => void order()} disabled={busy || editing || !quote || badCode} className="btn btn-brand w-full sm:w-52">
            {busy ? "Đang đặt…" : "Đặt hàng"}
          </button>
        </div>
      </section>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Gate roles={["khach_hang", "nguoi_ban"]} what="đặt hàng">
      {(a) => <Checkout a={a} />}
    </Gate>
  );
}
