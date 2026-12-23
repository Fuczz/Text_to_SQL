"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Dialog from "@/components/Dialog";
import Icon from "@/components/Icon";
import Photo from "@/components/Photo";
import ProductCard, { DiscountTag, Failed, LikeButton, MallBadge, Price, Stars } from "@/components/ProductCard";
import Quantity from "@/components/Quantity";
import ChatButton from "@/components/ChatButton";
import ForYou from "@/components/ForYou";
import Shelf, { GRID, RecentlySeen } from "@/components/Shelf";
import { toast } from "@/components/Toast";
import { addToCart } from "@/lib/cart";
import { discountPercent, formatSold, formatVnd, getProduct, getStore, getVouchers, shortVnd, type ProductDetail } from "@/lib/shop";
import { markSeen } from "@/lib/saved";
import { useConfig } from "@/lib/config";
import { useLoad, useTitle } from "@/lib/use-load";

const DATE = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const NUM = new Intl.NumberFormat("vi-VN");
const score = (n: number) => n.toLocaleString("vi-VN", { minimumFractionDigits: 1 });

function Gallery({ p }: { p: ProductDetail }) {
  const [at, setAt] = useState(0);
  const [big, setBig] = useState(false);
  const photos = p.hinh_anh.length ? p.hinh_anh : [null];
  const step = (n: number) => setAt((at + n + photos.length) % photos.length);
  const arrow = "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-line bg-card hover:text-brand";
  const arrows = photos.length > 1 && (
    <>
      <button aria-label="Ảnh trước" onClick={() => step(-1)} className={`${arrow} left-2`}>
        <Icon name="left" />
      </button>
      <button aria-label="Ảnh sau" onClick={() => step(1)} className={`${arrow} right-2`}>
        <Icon name="right" />
      </button>
    </>
  );
  return (
    <div
      className="min-w-0 self-start md:sticky md:top-32"
      onKeyDown={(e) => (e.key === "ArrowLeft" ? step(-1) : e.key === "ArrowRight" ? step(1) : undefined)}
    >
      <button
        onClick={() => setBig(true)}
        aria-label="Phóng to ảnh"
        className="group relative block w-full cursor-zoom-in! overflow-hidden rounded-md border border-line"
      >
        <Photo src={photos[at]} name={p.ten_san_pham} id={p.id} eager className="aspect-square w-full p-4" />
        <span className="absolute right-2.5 bottom-2.5 grid size-9 place-items-center rounded-full bg-white/90 text-muted group-hover:text-brand">
          <Icon name="zoom" size={18} />
        </span>
      </button>
      {photos.length > 1 && (
        <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto">
          {photos.map((src, i) => (
            <button
              key={src}
              onClick={() => setAt(i)}
              onMouseEnter={() => setAt(i)}
              aria-label={`Ảnh ${i + 1}`}
              aria-current={i === at}
              className={`shrink-0 overflow-hidden rounded border-2 ${i === at ? "border-brand" : "border-line"}`}
            >
              <Photo src={src} name={p.ten_san_pham} id={p.id} decorative className="size-16 p-0.5" />
            </button>
          ))}
        </div>
      )}
      {big && (
        <Dialog wide title={`Ảnh ${at + 1} / ${photos.length}`} onClose={() => setBig(false)}>
          <div className="relative">
            <Photo src={photos[at]} name={p.ten_san_pham} id={p.id} eager className="h-[min(72dvh,44rem)] w-full" />
            {arrows}
          </div>
          <button onClick={() => setBig(false)} className="btn mt-4 w-full">
            Đóng
          </button>
        </Dialog>
      )}
    </div>
  );
}

function Description({ p }: { p: ProductDetail }) {
  const [all, setAll] = useState(false);
  const long = (p.mo_ta?.length ?? 0) > 700;
  const facts: [string, string | null][] = [
    ["Danh mục", p.ten_danh_muc],
    ["Thương hiệu", p.thuong_hieu],
    ["Kho hàng", NUM.format(p.ton_kho)],
    ["Gửi từ", p.tinh_thanh],
    ["Mã hàng", p.ma_sp],
  ];
  return (
    <section id="chi-tiet" className="card scroll-mt-32 p-4 sm:p-6">
      <h2 className="text-lg font-bold">Thông tin sản phẩm</h2>
      <dl className="mt-3 [&>div:nth-child(odd)]:bg-paper">
        {facts.map(
          ([k, v]) =>
            v && (
              <div key={k} className="grid grid-cols-[7rem_1fr] rounded px-3 py-2.5 sm:grid-cols-[10rem_1fr]">
                <dt className="text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ),
        )}
      </dl>
      {p.mo_ta && (
        <>
          <h2 className="mt-8 text-lg font-bold">Mô tả</h2>
          <p className={`mt-2.5 max-w-[46rem] leading-7 break-words whitespace-pre-line ${long && !all ? "line-clamp-10" : ""}`}>{p.mo_ta}</p>
          {long && (
            <button onClick={() => setAll(!all)} aria-expanded={all} className="mt-2 py-2 font-semibold text-brand hover:underline">
              {all ? "Thu gọn" : "Xem thêm"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Buy({ p }: { p: ProductDetail }) {
  const router = useRouter();
  const [n, setN] = useState(1);
  if (p.trang_thai_cua_hang !== "Hoạt động")
    return <p className="mt-6 rounded-md bg-paper px-4 py-3 font-semibold">Cửa hàng đang tạm nghỉ, chưa nhận đơn mới.</p>;
  if (p.ton_kho <= 0 || p.trang_thai !== "Đang bán") return <p className="mt-6 rounded-md bg-paper px-4 py-3 font-semibold">Sản phẩm tạm hết hàng.</p>;
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <span className="w-24 text-muted">Số lượng</span>
        <Quantity value={n} max={Math.min(99, p.ton_kho)} onChange={setN} />
        <span className={p.ton_kho < 10 ? "font-semibold text-price" : "text-muted"}>
          {p.ton_kho < 10 ? `Chỉ còn ${p.ton_kho} món` : `Còn ${NUM.format(p.ton_kho)} món`}
        </span>
      </div>
      {/* Điện thoại: hai nút mua dính ở đáy màn hình. */}
      <div className="mt-6 flex gap-2.5 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:mt-0 max-md:border-t max-md:border-line max-md:bg-card max-md:p-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          onClick={() => {
            addToCart(p, n);
            toast(`Đã thêm ${n} món vào giỏ hàng`, ["/gio-hang", "Xem giỏ"]);
          }}
          className="btn btn-soft min-h-12! flex-1 px-3! md:max-w-56"
        >
          <Icon name="cart" /> Thêm vào giỏ
        </button>
        <button
          onClick={() => {
            addToCart(p, n);
            router.push("/gio-hang");
          }}
          className="btn btn-brand min-h-12! flex-1 md:max-w-56"
        >
          Mua ngay
        </button>
      </div>
    </>
  );
}

const DAY = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit" });
function StoreVouchers({ store }: { store: number }) {
  const { data } = useLoad("vouchers", getVouchers);
  const mine = data?.filter((v) => v.cua_hang_id === null || v.cua_hang_id === store);
  if (!mine?.length) return null;
  return (
    <>
      <dt className="pt-1.5 text-muted">Mã giảm giá</dt>
      <dd className="flex flex-wrap gap-2">
        {mine.map((v) => (
          <button
            key={v.id}
            onClick={() =>
              navigator.clipboard.writeText(v.ma_code).then(
                () => toast(`Đã chép mã ${v.ma_code}, dán khi thanh toán`),
                () => toast(`Mã của bạn: ${v.ma_code}`),
              )
            }
            title={`Đơn từ ${formatVnd(v.don_toi_thieu)}, đến ${DAY.format(new Date(v.ngay_ket_thuc)).replace("-", "/")}`}
            className="min-h-8 rounded border border-dashed border-brand px-2.5 font-semibold text-brand hover:bg-brand-soft"
          >
            Giảm {v.loai === "Phần trăm" ? `${v.gia_tri}%` : shortVnd(v.gia_tri)}, đơn từ {shortVnd(v.don_toi_thieu)}
          </button>
        ))}
      </dd>
    </>
  );
}

const JOINED = new Intl.DateTimeFormat("vi-VN", { month: "numeric", year: "numeric" });
function StoreCard({ p }: { p: ProductDetail }) {
  const { data: s } = useLoad(`store${p.cua_hang_id}`, () => getStore(p.cua_hang_id));
  const facts: [string, string][] = s
    ? [
        ["Điểm đánh giá", s.so_sao_tb ? `${score(s.so_sao_tb)} / 5` : "Chưa có"],
        ["Sản phẩm", NUM.format(s.so_san_pham)],
        ["Đã bán", formatSold(s.da_ban)],
        ["Mở từ", JOINED.format(new Date(s.ngay_tham_gia))],
      ]
    : [];
  return (
    <section aria-label="Cửa hàng" className="card p-5 lg:sticky lg:top-32">
      <p className="flex items-center gap-2 text-base font-bold">
        <span className="truncate">{p.ten_cua_hang}</span> {p.loai_cua_hang === "Mall" && <MallBadge />}
      </p>
      <p className="text-muted">{p.tinh_thanh}</p>
      <dl className="mt-4 space-y-2 border-t border-line pt-4">
        {facts.map(([k, v]) => (
          <div key={k} className="flex justify-between">
            <dt className="text-muted">{k}</dt>
            <dd className="font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <ChatButton
        target={{ store: p.cua_hang_id, attach: { san_pham: { id: p.id, ten: p.ten_san_pham, gia: p.gia_niem_yet, anh: p.anh } } }}
        className="btn btn-brand mt-5 w-full"
      >
        <Icon name="chat" size={18} /> Chat với shop
      </ChatButton>
      <Link href={`/cua-hang?id=${p.cua_hang_id}`} className="btn mt-2 w-full">
        Vào cửa hàng
      </Link>
    </section>
  );
}

function Reviews({ p }: { p: ProductDetail }) {
  const total = Object.values(p.phan_bo_sao).reduce((a, b) => a + b, 0);
  return (
    <section id="danh-gia" className="card scroll-mt-32 p-4 sm:p-6">
      <h2 className="text-lg font-bold">Đánh giá của người mua</h2>
      {total === 0 || p.so_sao_tb === null ? (
        <p className="mt-2 text-muted">Chưa có ai đánh giá sản phẩm này.</p>
      ) : (
        <>
          <div className="mt-3 grid gap-5 rounded-lg bg-paper p-4 sm:grid-cols-[11rem_1fr] sm:p-5">
            <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-1">
              <p className="leading-none">
                <span className="text-4xl font-bold tabular-nums">{score(p.so_sao_tb)}</span>
                <span className="text-muted"> / 5</span>
              </p>
              <Stars value={p.so_sao_tb} size={18} />
              <p className="text-sm text-muted">{NUM.format(total)} đánh giá</p>
            </div>
            <ul aria-label="Phân bố số sao" className="space-y-1.5">
              {[5, 4, 3, 2, 1].map((s) => {
                const n = p.phan_bo_sao[String(s)] ?? 0;
                return (
                  <li key={s} className="flex items-center gap-3 text-sm">
                    <span className="w-10">{s} sao</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                      <span className="block h-full bg-star" style={{ width: `${(n / total) * 100}%` }} />
                    </span>
                    <span className="w-10 text-right text-muted tabular-nums">{NUM.format(n)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul className="mt-2 divide-y divide-line">
            {p.danh_gia.map((r) => (
              <li key={r.id} className="py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-semibold">{r.khach}</span>
                  <Stars value={r.so_sao} size={14} />
                  <time className="text-muted">{DATE.format(new Date(r.ngay_danh_gia))}</time>
                </div>
                {r.noi_dung && <p className="mt-1">{r.noi_dung}</p>}
                {r.phan_hoi && (
                  <p className="mt-2 rounded-md bg-paper px-3.5 py-2.5">
                    <b className="block text-xs">{p.ten_cua_hang} trả lời</b>
                    {r.phan_hoi}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {total > p.danh_gia.length && <p className="text-sm text-muted">Đang hiện {p.danh_gia.length} đánh giá mới nhất.</p>}
        </>
      )}
    </section>
  );
}

/** Trang sản phẩm. `key` để đổi sang món khác thì số lượng, ảnh đang xem bắt đầu lại từ đầu. */
export default function ProductPage() {
  const id = Number(useSearchParams().get("id"));
  return <Product key={id} id={id} />;
}

function Product({ id }: { id: number }) {
  const { data: p, error, retry } = useLoad(`p${id}`, () => getProduct(id));
  const ship = useConfig();
  useTitle(p?.ten_san_pham);
  useEffect(() => {
    if (p) markSeen(p.id);
  }, [p]);

  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!p)
    return (
      <div aria-label="Đang tải" className="card mt-7 grid gap-6 p-4 sm:p-6 md:grid-cols-[2fr_3fr]">
        <div className="skeleton aspect-square" />
        <div className="space-y-4">
          <div className="skeleton h-8" />
          <div className="skeleton h-5 w-1/2" />
          <div className="skeleton h-16" />
        </div>
      </div>
    );

  return (
    <>
      <nav aria-label="Đường dẫn" className="mb-2 flex flex-wrap items-center gap-1.5 text-sm text-muted">
        <Link href="/" className="hover:text-brand">
          Trang chủ
        </Link>
        <Icon name="right" size={13} />
        <Link href={`/tim-kiem?category=${p.danh_muc_id}`} className="hover:text-brand">
          {p.ten_danh_muc}
        </Link>
      </nav>

      <section className="card grid gap-6 p-4 sm:p-6 md:grid-cols-[2fr_3fr] md:gap-10">
        <Gallery key={p.id} p={p} />
        <div className="min-w-0">
          <div className="flex items-start gap-3">
            <h1 className="flex-1 text-[1.375rem] leading-8 font-semibold text-pretty">
              {p.loai_cua_hang === "Mall" && (
                <span className="mr-2 align-[3px]">
                  <MallBadge />
                </span>
              )}
              {p.ten_san_pham}
            </h1>
            <LikeButton id={p.id} name={p.ten_san_pham} className="size-11 shrink-0 rounded-full border border-line" />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {p.so_sao_tb !== null && (
              <a href="#danh-gia" className="flex items-center gap-1.5 hover:text-brand">
                <span className="font-semibold">{score(p.so_sao_tb)}</span>
                <Stars value={p.so_sao_tb} size={15} />
                <span className="underline">{NUM.format(p.so_danh_gia)} đánh giá</span>
              </a>
            )}
            <span className="text-muted">Đã bán {formatSold(p.da_ban)}</span>
          </div>
          <div className="mt-5 flex flex-wrap items-baseline gap-x-3">
            <Price value={p.gia_niem_yet} className={`text-[2.125rem] leading-10 ${p.gia_goc ? "text-price" : ""}`} />
            {p.gia_goc && (
              <>
                <s className="text-base text-muted tabular-nums">{formatVnd(p.gia_goc)}</s>
                <DiscountTag percent={discountPercent(p)} />
              </>
            )}
          </div>
          <dl className="mt-6 grid grid-cols-[6rem_1fr] gap-x-4 gap-y-3.5 border-t border-line pt-6">
            <StoreVouchers store={p.cua_hang_id} />
            <dt className="text-muted">Gửi từ</dt>
            <dd className="flex items-center gap-2">
              <Icon name="truck" size={18} className="text-brand" /> {p.tinh_thanh}
            </dd>
            <dt className="text-muted">Thời gian</dt>
            <dd>2 ngày nếu cùng tỉnh, 4 ngày nếu khác tỉnh, tính từ lúc cửa hàng gửi</dd>
            <dt className="text-muted">Phí giao</dt>
            <dd>
              {p.gia_niem_yet >= ship.mien_phi_giao_tu
                ? "Miễn phí"
                : `Từ ${formatVnd(ship.phi_giao_cung_tinh)}, miễn phí khi mua từ ${formatVnd(ship.mien_phi_giao_tu)} cùng cửa hàng`}
            </dd>
            {p.thuong_hieu && (
              <>
                <dt className="text-muted">Thương hiệu</dt>
                <dd>
                  <Link href={`/tim-kiem?q=${encodeURIComponent(p.thuong_hieu)}`} className="text-brand hover:underline">
                    {p.thuong_hieu}
                  </Link>
                </dd>
              </>
            )}
          </dl>
          <Buy key={p.id} p={p} />
        </div>
      </section>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-4 max-lg:order-2">
          <Description key={p.id} p={p} />
          <Reviews p={p} />
        </div>
        <StoreCard p={p} />
      </div>

      {p.lien_quan.length > 0 && (
        <Shelf title={`${p.ten_danh_muc} khác`} href={`/tim-kiem?category=${p.danh_muc_id}`}>
          <div className={GRID}>
            {p.lien_quan.map((x) => (
              <ProductCard key={x.id} p={x} />
            ))}
          </div>
        </Shelf>
      )}
      <ForYou key={p.id} title="Có thể bạn cũng thích" about={p.id} size={12} />
      <RecentlySeen except={p.id} />
    </>
  );
}
