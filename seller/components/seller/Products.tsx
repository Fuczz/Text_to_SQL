"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Form";
import Icon from "@/components/Icon";
import Pager from "@/components/Pager";
import Photo from "@/components/Photo";
import { Failed, Price } from "@/components/Basics";
import { NUM } from "@/components/seller/common";
import { toast } from "@/components/Toast";
import {
  formatVnd,
  getCategories,
  getSellerProducts,
  saveSellerProduct,
  setProductsStatus,
  type ProductFilter,
  type SellerProduct,
  SHOP_URL,
} from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

function ProductForm({ p, copy, onClose, onDone }: { p: SellerProduct | null; copy: boolean; onClose: () => void; onDone: () => void }) {
  const { data: cats } = useLoad("cats", getCategories);
  const [photos, setPhotos] = useState((p?.hinh_anh ?? []).join("\n"));
  const { busy, error, run } = useAction(onDone);
  const urls = photos
    .split("\n")
    .map((u) => u.trim())
    .filter(Boolean);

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
        copy ? undefined : p?.id,
      ),
    );
  }

  return (
    <Dialog wide title={p && !copy ? "Sửa sản phẩm" : "Thêm sản phẩm"} onClose={onClose}>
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
            <input name="dang_ban" type="checkbox" defaultChecked={p && !copy ? p.trang_thai === "Đang bán" : true} className="size-4.5 accent-brand" />
            Đang bán
          </label>
          {error && <Notice kind="bad">{error}</Notice>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={onClose} className="btn">
              Quay lại
            </button>
            <button disabled={busy} className="btn btn-brand">
              {busy ? "Đang lưu…" : p && !copy ? "Lưu thay đổi" : "Đăng bán"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

const FILTERS: [ProductFilter, string][] = [
  ["", "Tất cả"],
  ["dang_ban", "Đang bán"],
  ["sap_het", "Sắp hết hàng"],
  ["ngung_ban", "Ngừng bán, bị khóa"],
];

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
        saveSellerProduct({ ...p, trang_thai: p.trang_thai === "Đang bán" ? "Đang bán" : "Ngừng bán", ton_kho: n, mo_ta: p.mo_ta ?? "" }, p.id).catch(
          (e: Error) => {
            setV(String(p.ton_kho));
            toast(`Chưa lưu được: ${e.message}`);
            throw e;
          },
        ),
      );
  }
  return (
    <input
      type="number"
      min={0}
      aria-label={`Tồn kho của ${p.ten_san_pham}`}
      value={v}
      disabled={busy || p.trang_thai === "Bị khóa"}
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

/** "new": thêm mới; `copy`: thêm mới với thông tin chép từ sản phẩm có sẵn. */
export type Editing = SellerProduct | "new" | { copy: SellerProduct } | null;

export default function ProductsTab({ editing, setEditing }: { editing: Editing; setEditing: (p: Editing) => void }) {
  const params = useSearchParams();
  const first = params.get("loc") as ProductFilter;
  const [loc, setLoc] = useState<ProductFilter>(FILTERS.some(([k]) => k === first) ? first : "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, retry } = useLoad(`sp${q}|${loc}|${page}`, () => getSellerProducts(q, loc, page));
  const shown = useKept(data);
  const [picked, setPicked] = useState<number[]>([]);
  const here = shown?.items.filter((p) => p.trang_thai !== "Bị khóa").map((p) => p.id) ?? [];
  const chosen = picked.filter((id) => here.includes(id));
  const bulk = useAction(() => {
    setPicked([]);
    retry();
  });
  const setAll = (to: "Đang bán" | "Ngừng bán") =>
    void bulk.run(async () => {
      const { xong } = await setProductsStatus(chosen, to);
      toast(to === "Đang bán" ? `Đã mở bán ${xong} sản phẩm` : `Đã ngừng bán ${xong} sản phẩm`);
    });
  return (
    <section className="card">
      {chosen.length > 0 && (
        <div className="sticky top-15 z-10 flex flex-wrap items-center gap-2.5 rounded-t-lg border-b border-line bg-brand-soft px-4 py-2 max-lg:top-27">
          <span className="mr-auto font-semibold">Đã chọn {chosen.length} sản phẩm</span>
          {bulk.error && (
            <span role="alert" className="text-price">
              {bulk.error}
            </span>
          )}
          <button disabled={bulk.busy} onClick={() => setAll("Đang bán")} className="btn min-h-9!">
            Mở bán
          </button>
          <button disabled={bulk.busy} onClick={() => setAll("Ngừng bán")} className="btn min-h-9!">
            Ngừng bán
          </button>
          <button onClick={() => setPicked([])} className="min-h-9 px-2 hover:underline">
            Bỏ chọn
          </button>
        </div>
      )}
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
        <p className="px-4 py-16 text-center text-muted">
          {q || loc ? "Không có sản phẩm nào ở mục này." : "Cửa hàng chưa có sản phẩm. Thêm món đầu tiên để bắt đầu bán."}
        </p>
      ) : (
        <>
          <div className={`relative overflow-x-auto transition-opacity ${data ? "" : "opacity-50"}`} aria-busy={!data}>
            <table className="w-full min-w-170 [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-3 [&_th]:font-normal [&_th]:whitespace-nowrap [&_th]:text-muted [&_tr>*:first-child]:pl-4 sm:[&_tr>*:first-child]:pl-6">
              <thead>
                <tr className="[&+tr]:border-0">
                  <th className="w-10 text-left">
                    <input
                      type="checkbox"
                      aria-label="Chọn cả trang"
                      checked={here.length > 0 && chosen.length === here.length}
                      onChange={(e) => setPicked(e.target.checked ? here : [])}
                      className="size-4.5 accent-brand"
                    />
                  </th>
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
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${p.ten_san_pham}`}
                        disabled={p.trang_thai === "Bị khóa"}
                        checked={chosen.includes(p.id)}
                        onChange={(e) => setPicked(e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))}
                        className="size-4.5 accent-brand"
                      />
                    </td>
                    <td>
                      <span className="flex items-center gap-3">
                        <Photo
                          src={p.hinh_anh[0]}
                          name={p.ten_san_pham}
                          id={p.id}
                          decorative
                          className={`size-14 shrink-0 rounded border border-line p-0.5 ${p.trang_thai !== "Đang bán" ? "opacity-50" : ""}`}
                        />
                        <span className="min-w-0">
                          <Link href={`${SHOP_URL}/san-pham?id=${p.id}`} className="line-clamp-2 leading-5 font-medium hover:text-brand">
                            {p.ten_san_pham}
                          </Link>
                          <span className="text-xs text-muted">
                            {p.ma_sp}, {p.ten_danh_muc}
                            {p.trang_thai === "Ngừng bán" && <b className="text-ink">, ngừng bán</b>}
                          </span>
                          {p.trang_thai === "Bị khóa" && <span className="block text-xs text-price">Sàn khóa: {p.ly_do_khoa}</span>}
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
                    <td className="text-right whitespace-nowrap">
                      <button
                        onClick={() => setEditing({ copy: p })}
                        aria-label={`Nhân bản ${p.ten_san_pham}`}
                        className="min-h-10 px-2 hover:text-brand hover:underline"
                      >
                        Nhân bản
                      </button>
                      <button
                        disabled={p.trang_thai === "Bị khóa"}
                        onClick={() => setEditing(p)}
                        aria-label={`Sửa ${p.ten_san_pham}`}
                        className="min-h-10 px-2 font-semibold text-brand hover:underline disabled:opacity-40"
                      >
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
          p={editing === "new" ? null : "copy" in editing ? editing.copy : editing}
          copy={editing !== "new" && "copy" in editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            toast(editing === "new" || "copy" in editing ? "Đã đăng sản phẩm mới" : "Đã lưu thay đổi");
            setEditing(null);
            retry();
          }}
        />
      )}
    </section>
  );
}
