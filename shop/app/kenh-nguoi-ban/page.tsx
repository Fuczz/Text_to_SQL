"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import Assistant, { AskBar } from "@/components/Assistant";
import { RevenueBars } from "@/components/Charts";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Form";
import Icon from "@/components/Icon";
import Pager from "@/components/Pager";
import Photo from "@/components/Photo";
import { Failed, Price } from "@/components/ProductCard";
import { toast } from "@/components/Toast";
import Workspace, { useSection, WorkBar } from "@/components/Workspace";
import { refreshAccount, useAccount } from "@/lib/account";
import {
  CARRIERS, formatVnd, getCategories, getSellerOrders, getSellerProducts, getSellerSummary, ROLE_LABEL, saveSellerProduct, SELLER_CANCEL_REASONS,
  sellerOrderAction, shortVnd, type Account, type ProductFilter,
  type SellerOrder, type SellerProduct, type SellerSummary,
} from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

const NUM = new Intl.NumberFormat("vi-VN");
const DATE = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const thisMonth = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date());
const QUESTIONS = [
  "Tháng này 5 sản phẩm nào của tôi bán chạy nhất?",
  "Doanh thu của tôi 6 tháng gần nhất",
  "Khách hủy đơn của tôi vì lý do gì nhiều nhất?",
  "Sản phẩm nào của tôi còn dưới 20 món trong kho?",
];
const STATUSES = ["Chờ xác nhận", "Đang giao", "Đã giao", "Đã hủy", "Trả hàng", ""] as const;

function OrderActions({ o, reload }: { o: SellerOrder; reload: () => void }) {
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

function OrdersTab({ onChange }: { onChange: () => void }) {
  const first = useSearchParams().get("tt") ?? "";
  const [status, setStatus] = useState<string>(first && (STATUSES as readonly string[]).includes(first) ? first : STATUSES[0]);
  const [page, setPage] = useState(1);
  const { data, error, retry } = useLoad(`so${status}${page}`, () => getSellerOrders(status, page));
  const shown = useKept(data);
  return (
    <>
      <div role="group" aria-label="Trạng thái đơn" className="card no-scrollbar mb-3 flex overflow-x-auto">
        {STATUSES.map((s) => (
          <button
            key={s}
            aria-pressed={status === s}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={`min-h-12 flex-1 border-b-2 px-4 whitespace-nowrap ${status === s ? "border-brand font-semibold text-brand" : "border-transparent hover:text-brand"}`}
          >
            {s || "Tất cả"}
          </button>
        ))}
      </div>
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !shown ? (
        <div className="skeleton h-72" />
      ) : shown.items.length === 0 ? (
        <p className="card py-16 text-center text-muted">Không có đơn nào ở mục này.</p>
      ) : (
        <div className="space-y-3" aria-busy={!data}>
          {shown.items.map((o) => (
            <article key={o.id} className="card p-4 sm:px-5">
              <header className="flex flex-wrap justify-between gap-x-4 border-b border-line pb-2.5">
                <span>
                  <span className="font-semibold">{o.ma_don}</span>
                  <span className="ml-2 text-muted">{DATE.format(new Date(o.ngay_dat)).replace("-", "/")}</span>
                </span>
                <span className="font-semibold text-brand">{o.trang_thai}</span>
              </header>
              <div className="grid gap-x-6 gap-y-3 pt-3 md:grid-cols-[1fr_15rem_auto]">
                <ul className="space-y-2">
                  {o.san_pham.map((i) => (
                    <li key={i.san_pham_id} className="flex items-center gap-2.5">
                      <Photo src={i.anh} name={i.ten_san_pham} id={i.san_pham_id} decorative className="size-12 shrink-0 border border-line p-0.5" />
                      <span className="line-clamp-2">{i.ten_san_pham}</span>
                      <span className="ml-auto shrink-0 tabular-nums">x{i.so_luong}</span>
                    </li>
                  ))}
                </ul>
                <div className="text-muted">
                  <p className="font-semibold text-ink">{o.nguoi_nhan}</p>
                  {o.so_dien_thoai && <p>{o.so_dien_thoai}</p>}
                  <p>{o.dia_chi ?? o.tinh_thanh_giao}</p>
                  {o.ly_do_huy && <p>Lý do hủy: {o.ly_do_huy}</p>}
                  {o.don_vi_van_chuyen && <p>{o.don_vi_van_chuyen}</p>}
                </div>
                <div className="text-right">
                  <Price value={o.tong_thanh_toan} className="text-lg" />
                  <p className="text-muted">{o.phuong_thuc_thanh_toan === "COD" ? "Thu khi giao" : `Đã trả qua ${o.phuong_thuc_thanh_toan}`}</p>
                  <OrderActions
                    o={o}
                    reload={() => {
                      retry();
                      onChange();
                    }}
                  />
                </div>
              </div>
            </article>
          ))}
          <Pager page={page} total={shown.total} size={shown.page_size} go={setPage} />
        </div>
      )}
    </>
  );
}

function ProductForm({ p, onClose, onDone }: { p: SellerProduct | null; onClose: () => void; onDone: () => void }) {
  const { data: cats } = useLoad("cats", getCategories);
  const [photos, setPhotos] = useState((p?.hinh_anh ?? []).join("\n"));
  const { busy, error, run } = useAction(onDone);
  const urls = photos.split("\n").map((u) => u.trim()).filter(Boolean);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? "").trim();
    void run(() =>
      saveSellerProduct(
        {
          ten_san_pham: v("ten_san_pham"),
          danh_muc_id: Number(v("danh_muc_id")),
          gia_niem_yet: Number(v("gia_niem_yet")),
          gia_goc: v("gia_goc") ? Number(v("gia_goc")) : null,
          ton_kho: Number(v("ton_kho")),
          thuong_hieu: v("thuong_hieu") || null,
          mo_ta: v("mo_ta"),
          hinh_anh: urls,
          trang_thai: f.get("dang_ban") ? "Đang bán" : "Ngừng bán",
        },
        p?.id,
      ),
    );
  }

  return (
    <Dialog wide title={p ? "Sửa sản phẩm" : "Thêm sản phẩm"} onClose={onClose}>
      {!cats ? (
        <div className="skeleton h-72" />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Tên sản phẩm">
            <input name="ten_san_pham" required minLength={5} maxLength={150} defaultValue={p?.ten_san_pham} className="field" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Danh mục">
              <select name="danh_muc_id" required defaultValue={p?.danh_muc_id ?? ""} className="field">
                <option value="" disabled>
                  Chọn danh mục
                </option>
                {cats.map((c) => (
                  <optgroup key={c.id} label={c.ten_danh_muc}>
                    {c.con?.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.ten_danh_muc}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>
            <Field label="Thương hiệu (nếu có)">
              <input name="thuong_hieu" maxLength={40} defaultValue={p?.thuong_hieu ?? ""} className="field" />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Giá bán (đồng)">
              <input name="gia_niem_yet" type="number" required min={1000} max={999999999} defaultValue={p?.gia_niem_yet} className="field" />
            </Field>
            <Field label="Giá gốc (nếu đang giảm)">
              <input name="gia_goc" type="number" min={1000} max={999999999} defaultValue={p?.gia_goc ?? ""} className="field" />
            </Field>
            <Field label="Tồn kho">
              <input name="ton_kho" type="number" required min={0} max={1000000} defaultValue={p?.ton_kho ?? 10} className="field" />
            </Field>
          </div>
          <Field label="Link ảnh" hint="Mỗi dòng một link https://, tối đa 8 ảnh. Ảnh đầu là ảnh bìa.">
            <textarea required rows={3} value={photos} onChange={(e) => setPhotos(e.target.value)} className="field text-sm!" />
          </Field>
          {urls.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {urls.slice(0, 8).map((u, i) => (
                <Photo key={u + i} src={u.startsWith("https://") ? u : null} name="Ảnh xem trước" id={i} className="size-16 border border-line p-0.5" />
              ))}
            </div>
          )}
          <Field label="Mô tả">
            <textarea name="mo_ta" rows={5} maxLength={3000} defaultValue={p?.mo_ta ?? ""} className="field" />
          </Field>
          <label className="flex items-center gap-2.5 font-medium">
            <input name="dang_ban" type="checkbox" defaultChecked={p ? p.trang_thai === "Đang bán" : true} className="size-4.5 accent-brand" />
            Đang bán
          </label>
          {error && <Notice kind="bad">{error}</Notice>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={onClose} className="btn">
              Quay lại
            </button>
            <button disabled={busy} className="btn btn-brand">
              {busy ? "Đang lưu…" : p ? "Lưu thay đổi" : "Đăng bán"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

const FILTERS: [ProductFilter, string][] = [["", "Tất cả"], ["dang_ban", "Đang bán"], ["sap_het", "Sắp hết hàng"], ["ngung_ban", "Ngừng bán"]];

/** Sửa nhanh tồn kho ngay trong bảng; Enter hoặc rời ô là lưu. */
function StockInput({ p, reload }: { p: SellerProduct; reload: () => void }) {
  const [v, setV] = useState(String(p.ton_kho));
  const { busy, run } = useAction(() => {
    toast(`Đã lưu tồn kho: ${v} món`);
    reload();
  });
  function save() {
    const n = Number(v);
    if (v === "" || !Number.isInteger(n) || n < 0 || n > 1_000_000) return setV(String(p.ton_kho));
    if (n !== p.ton_kho)
      void run(() =>
        saveSellerProduct({ ...p, ton_kho: n, mo_ta: p.mo_ta ?? "" }, p.id).catch((e: Error) => {
          setV(String(p.ton_kho));
          toast(`Chưa lưu được: ${e.message}`);
          throw e;
        }),
      );
  }
  return (
    <input
      type="number"
      min={0}
      aria-label={`Tồn kho của ${p.ten_san_pham}`}
      value={v}
      disabled={busy}
      onChange={(e) => setV(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setV(String(p.ton_kho));
      }}
      className={`field ml-auto min-h-9! w-24! px-2! text-right text-sm! tabular-nums ${p.ton_kho < 10 ? "border-brand! font-semibold! text-brand" : ""}`}
    />
  );
}

function ProductsTab({ editing, setEditing }: { editing: SellerProduct | "new" | null; setEditing: (p: SellerProduct | "new" | null) => void }) {
  const params = useSearchParams();
  const first = params.get("loc") as ProductFilter;
  const [loc, setLoc] = useState<ProductFilter>(FILTERS.some(([k]) => k === first) ? first : "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, retry } = useLoad(`sp${q}|${loc}|${page}`, () => getSellerProducts(q, loc, page));
  const shown = useKept(data);
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line px-2 sm:px-4">
        <div role="group" aria-label="Lọc sản phẩm" className="no-scrollbar flex overflow-x-auto">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              aria-pressed={loc === key}
              onClick={() => {
                setLoc(key);
                setPage(1);
              }}
              className={`min-h-13 border-b-2 px-3 whitespace-nowrap ${loc === key ? "border-brand font-semibold text-brand" : "border-transparent hover:text-brand"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(String(new FormData(e.currentTarget).get("q")).trim());
            setPage(1);
          }}
          className="flex min-w-60 flex-1 gap-2 py-2 sm:max-w-80"
        >
          <input name="q" type="search" aria-label="Tìm sản phẩm của bạn" placeholder="Tên hoặc mã sản phẩm" className="field min-h-10! text-sm!" />
          <button className="btn min-h-10! px-3!" aria-label="Tìm">
            <Icon name="search" size={17} />
          </button>
        </form>
      </div>
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !shown ? (
        <div className="skeleton m-4 h-72" />
      ) : shown.items.length === 0 ? (
        <p className="px-4 py-16 text-center text-muted">{q || loc ? "Không có sản phẩm nào ở mục này." : "Cửa hàng chưa có sản phẩm. Thêm món đầu tiên để bắt đầu bán."}</p>
      ) : (
        <>
          <div className={`relative overflow-x-auto transition-opacity ${data ? "" : "opacity-50"}`} aria-busy={!data}>
            <table className="w-full min-w-170 [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-3 [&_th]:font-normal [&_th]:whitespace-nowrap [&_th]:text-muted [&_tr>*:first-child]:pl-4 sm:[&_tr>*:first-child]:pl-6">
              <thead>
                <tr className="[&+tr]:border-0">
                  <th className="text-left">Sản phẩm</th>
                  <th className="text-right">Giá bán</th>
                  <th className="text-right">Tồn kho</th>
                  <th className="text-right">Đã bán</th>
                  <th>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.items.map((p) => (
                  <tr key={p.id} className="hover:bg-[#fafafa]">
                    <td>
                      <span className="flex items-center gap-3">
                        <Photo src={p.hinh_anh[0]} name={p.ten_san_pham} id={p.id} decorative className={`size-14 shrink-0 rounded border border-line p-0.5 ${p.trang_thai === "Ngừng bán" ? "opacity-50" : ""}`} />
                        <span className="min-w-0">
                          <Link href={`/san-pham/${p.id}`} className="line-clamp-2 leading-5 font-medium hover:text-brand">
                            {p.ten_san_pham}
                          </Link>
                          <span className="text-xs text-muted">
                            {p.ma_sp}, {p.ten_danh_muc}
                            {p.trang_thai !== "Đang bán" && <b className="text-ink">, ngừng bán</b>}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <Price value={p.gia_niem_yet} />
                      {p.gia_goc && <s className="block text-xs text-muted tabular-nums">{formatVnd(p.gia_goc)}</s>}
                    </td>
                    <td>
                      <StockInput key={`${p.id}-${p.ton_kho}`} p={p} reload={retry} />
                    </td>
                    <td className="text-right tabular-nums">{NUM.format(p.da_ban)}</td>
                    <td className="text-right">
                      <button onClick={() => setEditing(p)} aria-label={`Sửa ${p.ten_san_pham}`} className="min-h-10 px-3 font-semibold text-brand hover:underline">
                        Sửa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pb-4">
            <Pager page={page} total={shown.total} size={shown.page_size} go={setPage} />
          </div>
        </>
      )}
      {editing && (
        <ProductForm
          p={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            toast(editing === "new" ? "Đã đăng sản phẩm mới" : "Đã lưu thay đổi");
            setEditing(null);
            retry();
          }}
        />
      )}
    </section>
  );
}

type Go = (s: "tong-quan" | "don-hang" | "san-pham", extra?: string) => void;

function Sales({ s }: { s: SellerSummary }) {
  const [by, setBy] = useState<"ngay" | "thang">("ngay");
  const change = s.doanh_thu_cung_ky ? (s.doanh_thu_thang / s.doanh_thu_cung_ky - 1) * 100 : null;
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-muted">Doanh thu tháng này</h2>
          <p className="text-[2rem] leading-10 font-bold tabular-nums">{formatVnd(s.doanh_thu_thang)}</p>
          {change !== null && (
            <p className="text-muted">
              <b className={change >= 0 ? "text-fresh" : "text-price"}>
                {change >= 0 ? "Tăng" : "Giảm"} {Math.abs(change).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
              </b>{" "}
              so với cùng số ngày của tháng trước
            </p>
          )}
        </div>
        <div role="group" aria-label="Khoảng thời gian" className="flex rounded-md bg-paper p-1">
          {([["ngay", "30 ngày"], ["thang", "12 tháng"]] as const).map(([k, label]) => (
            <button key={k} aria-pressed={by === k} onClick={() => setBy(k)} className={`min-h-9 rounded px-3.5 ${by === k ? "bg-card font-semibold shadow-sm" : "text-muted hover:text-ink"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-6">{by === "thang" ? <RevenueBars data={s.theo_thang.map((x) => ({ ...x, moc: x.thang }))} partial={thisMonth()} /> : <RevenueBars data={s.theo_ngay.map((x) => ({ ...x, moc: x.ngay }))} />}</div>
      <p className="mt-2 text-xs text-muted">Tính đơn đã giao, sau giảm giá, theo ngày khách đặt.{by === "ngay" && " Đơn mới đặt chưa giao xong nên mấy ngày cuối thường thấp."}</p>
    </section>
  );
}

function Dashboard({ s, go, ask }: { s: SellerSummary; go: Go; ask: (q: string) => void }) {
  const todo: [string, number, boolean, () => void][] = [
    ["Đơn chờ xác nhận", s.cho_xac_nhan, s.cho_xac_nhan > 0, () => go("don-hang")],
    ["Đơn đang giao", s.dang_giao, false, () => go("don-hang", `&tt=${encodeURIComponent("Đang giao")}`)],
    ["Sản phẩm sắp hết", s.sap_het, s.sap_het > 0, () => go("san-pham", "&loc=sap_het")],
    ["Sản phẩm đang bán", s.dang_ban, false, () => go("san-pham", "&loc=dang_ban")],
  ];
  return (
    <div className="space-y-4">
      <section aria-label="Việc cần làm" className="card grid grid-cols-2 gap-px overflow-hidden bg-line! md:grid-cols-4">
        {todo.map(([label, n, hot, open]) => (
          <button key={label} onClick={open} className="bg-card px-5 py-4 text-left hover:bg-[#fafafa]">
            <span className={`block text-[1.75rem] leading-9 font-bold tabular-nums ${hot ? "text-brand" : ""}`}>{NUM.format(n)}</span>
            <span className="text-muted">{label}</span>
          </button>
        ))}
      </section>
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-4">
          <Sales s={s} />
          <AskBar ask={ask} placeholder="Hỏi về cửa hàng của bạn, ví dụ: tháng trước món nào bán chạy?" suggestions={QUESTIONS.slice(0, 3)} />
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
          <section className="card p-5">
            <h2 className="font-bold">Bán chạy 30 ngày qua</h2>
            {s.ban_chay.length === 0 && <p className="mt-2 text-muted">Chưa có đơn nào giao xong trong 30 ngày.</p>}
            <ol className="mt-3 space-y-3">
              {s.ban_chay.map((p) => (
                <li key={p.id}>
                  <Link href={`/san-pham/${p.id}`} className="group flex items-center gap-3">
                    <Photo src={p.anh} name={p.ten_san_pham} id={p.id} decorative className="size-11 shrink-0 rounded border border-line p-0.5" />
                    <span className="line-clamp-2 min-w-0 flex-1 leading-5 group-hover:text-brand">{p.ten_san_pham}</span>
                    <span className="shrink-0 text-right">
                      <b className="block tabular-nums">{NUM.format(p.da_ban)} món</b>
                      <span className="text-xs text-muted">{shortVnd(p.doanh_thu)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          <section className="card p-5">
            <h2 className="font-bold">Cần nhập thêm</h2>
            {s.can_nhap.length === 0 ? (
              <p className="mt-2 text-muted">Mọi sản phẩm đều còn từ 10 món trở lên.</p>
            ) : (
              <>
                <ul className="mt-3 space-y-3">
                  {s.can_nhap.map((p) => (
                    <li key={p.id} className="flex items-center gap-3">
                      <Photo src={p.anh} name={p.ten_san_pham} id={p.id} decorative className="size-11 shrink-0 rounded border border-line p-0.5" />
                      <span className="line-clamp-2 min-w-0 flex-1 leading-5">{p.ten_san_pham}</span>
                      <b className="shrink-0 text-brand">{p.ton_kho ? `Còn ${p.ton_kho}` : "Hết hàng"}</b>
                    </li>
                  ))}
                </ul>
                <button onClick={() => go("san-pham", "&loc=sap_het")} className="btn mt-4 w-full">
                  Cập nhật tồn kho
                </button>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Seller({ a }: { a: Account }) {
  const [at, go] = useSection(["tong-quan", "don-hang", "san-pham"] as const);
  const { data, error, retry } = useLoad(`summary${at}`, getSellerSummary);
  const s = useKept(data);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState<{ text: string } | null>(null);
  const [editing, setEditing] = useState<SellerProduct | "new" | null>(null);
  return (
    <>
      <Workspace
        name="Kênh người bán"
        owner={
          <>
            <p className="truncate text-base font-bold">{a.ten_cua_hang}</p>
            <p className="text-xs text-muted">
              {s?.so_sao_tb != null && `${s.so_sao_tb.toLocaleString("vi-VN")} / 5 sao, `}
              <Link href={`/cua-hang/${a.cua_hang_id}`} className="underline hover:text-brand">
                xem cửa hàng
              </Link>
            </p>
          </>
        }
        at={at}
        go={go}
        items={[
          { key: "tong-quan", label: "Tổng quan", icon: "chart" },
          { key: "don-hang", label: "Đơn hàng", icon: "truck", count: s?.cho_xac_nhan },
          { key: "san-pham", label: "Sản phẩm", icon: "box" },
        ]}
        action={
          at === "san-pham" && (
            <button onClick={() => setEditing("new")} className="btn btn-brand">
              <Icon name="plus" size={17} /> Thêm sản phẩm
            </button>
          )
        }
      >
        {at === "don-hang" && <OrdersTab onChange={retry} />}
        {at === "san-pham" && <ProductsTab editing={editing} setEditing={setEditing} />}
        {at === "tong-quan" &&
          (error ? (
            <Failed message={error.message} onRetry={retry} />
          ) : !s ? (
            <div aria-label="Đang tải" className="space-y-4">
              <div className="skeleton h-24" />
              <div className="skeleton h-96" />
            </div>
          ) : (
            <Dashboard
              s={s}
              go={go}
              ask={(text) => {
                setQuestion({ text });
                setAsking(true);
              }}
            />
          ))}
      </Workspace>
      <Assistant open={asking} setOpen={setAsking} question={question} scope={`Dữ liệu của ${a.ten_cua_hang ?? "cửa hàng bạn"}`} suggestions={QUESTIONS} />
    </>
  );
}

const STEPS: [string, string][] = [
  ["Gửi đơn mở cửa hàng", "Điền tên cửa hàng, nơi gửi hàng và mặt hàng bạn bán."],
  ["Admin duyệt", "Khi đơn được duyệt, tài khoản của bạn thành tài khoản người bán."],
  ["Đăng sản phẩm", "Thêm ảnh, giá, tồn kho. Khách thấy ngay trên trang tìm kiếm."],
  ["Xử lý đơn", "Xác nhận, chọn đơn vị vận chuyển và theo dõi đến lúc giao xong."],
];

/** Người chưa có cửa hàng vẫn xem được Kênh người bán có gì và làm sao để vào. */
function Landing({ a }: { a?: Account }) {
  const staff = a?.role === "admin" || a?.role === "quan_ly";
  const waiting = a?.don_mo_cua_hang?.trang_thai === "Chờ duyệt";
  return (
    <>
      <WorkBar name="Kênh người bán" />
      <section className="grid bg-[#24343a] text-white lg:min-h-112 lg:grid-cols-2">
        <div className="flex flex-col items-start justify-center px-5 py-12 sm:px-10 lg:ml-auto lg:w-full lg:max-w-160 lg:pr-14">
          <h1 className="text-4xl leading-[1.12] font-extrabold text-balance lg:text-5xl">Mở cửa hàng trên Chợ Mây</h1>
          <p className="mt-4 max-w-110 text-base leading-7 text-white/85">
            Quản lý sản phẩm, đơn hàng và doanh thu ở một nơi. Muốn biết số liệu nào, hỏi trợ lý bằng tiếng Việt.
          </p>
          {staff ? (
            <p className="mt-7 max-w-110 rounded-md bg-white/10 px-4 py-3">
              Bạn đang dùng tài khoản {ROLE_LABEL[a.role]}. Kênh này dành cho tài khoản người bán; số liệu toàn sàn nằm ở{" "}
              <Link href="/quan-ly" className="font-semibold underline">
                Quản lý sàn
              </Link>
              .
            </p>
          ) : waiting ? (
            <p className="mt-7 rounded-md bg-white/10 px-4 py-3">Đơn mở cửa hàng “{a.don_mo_cua_hang?.ten_cua_hang}” của bạn đang chờ duyệt.</p>
          ) : (
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/mo-cua-hang" className="btn btn-brand min-h-12! px-6!">
                {a ? "Gửi đơn mở cửa hàng" : "Đăng ký bán hàng"}
              </Link>
              {!a && (
                <Link href="/dang-nhap?next=/kenh-nguoi-ban" className="btn min-h-12! border-white/50! bg-transparent! px-6! text-white! hover:bg-white/10!">
                  Tôi đã có cửa hàng
                </Link>
              )}
            </div>
          )}
        </div>
        <div className="relative h-64 lg:h-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=1100&q=80&auto=format&fit=crop" alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
        </div>
      </section>
      <section className="wrap py-12">
        <h2 className="text-2xl font-bold">Từ đăng ký đến đơn đầu tiên</h2>
        <ol className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="border-t-2 border-ink pt-4">
              <p className="text-base font-bold">
                {i + 1}. {t}
              </p>
              <p className="mt-1 leading-6 text-muted">{d}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function SellerGate() {
  const { status, account, message } = useAccount();
  if (status === "error")
    return (
      <>
        <WorkBar name="Kênh người bán" />
        <div className="wrap py-8">
          <Failed message={`Không tải được tài khoản: ${message}`} onRetry={() => void refreshAccount()} />
        </div>
      </>
    );
  if (status === "guest") return <Landing />;
  if (!account)
    return (
      <>
        <WorkBar name="Kênh người bán" />
        <div aria-label="Đang tải" className="skeleton m-7 h-96" />
      </>
    );
  return account.role === "nguoi_ban" ? <Seller a={account} /> : <Landing a={account} />;
}

export default function SellerPage() {
  return (
    <Suspense>
      <SellerGate />
    </Suspense>
  );
}
