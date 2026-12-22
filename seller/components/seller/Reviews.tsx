"use client";

import Link from "next/link";
import { useState } from "react";
import { Notice } from "@/components/Form";
import Pager from "@/components/Pager";
import Photo from "@/components/Photo";
import { Failed, Stars } from "@/components/Basics";
import { day, NUM } from "@/components/seller/common";
import { Empty, Tabs } from "@/components/seller/Parts";
import { toast } from "@/components/Toast";
import { getSellerReviews, replyReview, type SellerReview, SHOP_URL } from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

function Reply({ r, reload }: { r: SellerReview; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction(() => {
    toast("Đã gửi câu trả lời");
    setOpen(false);
    reload();
  });
  if (!open)
    return (
      <div className="mt-2">
        {r.phan_hoi && (
          <p className="rounded-md bg-paper px-3.5 py-2.5">
            <b className="block text-xs">Bạn trả lời</b>
            {r.phan_hoi}
          </p>
        )}
        <button onClick={() => setOpen(true)} className="min-h-9 font-semibold text-brand hover:underline">
          {r.phan_hoi ? "Sửa câu trả lời" : "Trả lời"}
        </button>
      </div>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const text = String(new FormData(e.currentTarget).get("noi_dung")).trim();
        void run(() => replyReview(r.id, text));
      }}
      className="mt-2 space-y-2"
    >
      <textarea
        name="noi_dung"
        autoFocus
        required
        minLength={2}
        maxLength={500}
        rows={3}
        defaultValue={r.phan_hoi ?? ""}
        aria-label="Câu trả lời"
        placeholder="Mọi người xem sản phẩm đều đọc được câu trả lời này"
        className="field"
      />
      {error && <Notice kind="bad">{error}</Notice>}
      <div className="flex gap-2">
        <button disabled={busy} className="btn btn-brand min-h-9!">
          Gửi
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn min-h-9!">
          Thôi
        </button>
      </div>
    </form>
  );
}

export default function ReviewsTab() {
  const [tab, setTab] = useState("cho");
  const [star, setStar] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, retry } = useLoad(`dg${tab}${star}|${page}`, () => getSellerReviews(star, tab === "cho", page));
  const shown = useKept(data);
  const counts = shown?.phan_bo_sao ?? {};
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <section className="card max-xl:order-2">
        <Tabs
          label="Lọc đánh giá"
          options={[
            ["cho", "Chưa trả lời"],
            ["", "Tất cả"],
          ]}
          value={tab}
          onPick={(t) => {
            setTab(t);
            setPage(1);
          }}
        />
        {error ? (
          <Failed message={error.message} onRetry={retry} />
        ) : !shown ? (
          <div className="skeleton m-4 h-60" />
        ) : shown.items.length === 0 ? (
          <Empty>{tab === "cho" ? "Bạn đã trả lời hết đánh giá." : "Chưa có đánh giá nào."}</Empty>
        ) : (
          <ul className={`divide-y divide-line ${data ? "" : "opacity-50"}`}>
            {shown.items.map((r) => (
              <li key={r.id} className="p-4 sm:px-5">
                <Link href={`${SHOP_URL}/san-pham?id=${r.san_pham_id}`} className="flex items-center gap-2.5 text-muted hover:text-brand">
                  <Photo src={r.anh} name={r.ten_san_pham} id={r.san_pham_id} decorative className="size-9 shrink-0 border border-line p-0.5" />
                  <span className="truncate">{r.ten_san_pham}</span>
                </Link>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 text-muted">
                  <Stars value={r.so_sao} size={14} /> {r.khach}, {day(r.ngay_danh_gia)}, đơn {r.ma_don}
                </p>
                <p className="mt-1 max-w-3xl leading-6 break-words">{r.noi_dung || <span className="text-muted">Khách không viết nội dung.</span>}</p>
                <Reply r={r} reload={retry} />
              </li>
            ))}
          </ul>
        )}
        {shown && (
          <div className="pb-4">
            <Pager page={page} total={shown.total} size={shown.page_size} go={setPage} />
          </div>
        )}
      </section>
      <section className="card p-5">
        <h2 className="mb-3 font-bold">Theo số sao</h2>
        <ul>
          {["", "5", "4", "3", "2", "1"].map((n) => (
            <li key={n}>
              <button
                aria-pressed={star === n}
                onClick={() => {
                  setStar(n);
                  setPage(1);
                }}
                className={`flex min-h-9 w-full items-center gap-3 rounded-md px-2 ${star === n ? "bg-brand-soft font-semibold text-brand" : "hover:bg-paper"}`}
              >
                <span className="w-12 text-left whitespace-nowrap">{n ? `${n} sao` : "Tất cả"}</span>
                <span className="h-1.5 flex-1 rounded-full bg-line">
                  <span className="block h-full rounded-full bg-star" style={{ width: `${n && total ? ((counts[n] ?? 0) / total) * 100 : n ? 0 : 100}%` }} />
                </span>
                <span className="w-12 text-right tabular-nums">{NUM.format(n ? (counts[n] ?? 0) : total)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
