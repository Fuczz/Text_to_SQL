"use client";

import { useState } from "react";
import Dialog from "@/components/Dialog";
import { Field, Notice } from "@/components/Form";
import Pager from "@/components/Pager";
import { Failed, Price } from "@/components/ProductCard";
import { moment } from "@/components/seller/common";
import { Empty, Tabs } from "@/components/seller/Parts";
import { toast } from "@/components/Toast";
import { answerReturn, getSellerReturns, type SellerReturn } from "@/lib/shop";
import { useAction, useKept, useLoad } from "@/lib/use-load";

function AnswerDialog({ r, accept, onClose, onDone }: { r: SellerReturn; accept: boolean; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone);
  return (
    <Dialog title={accept ? "Nhận lại hàng" : "Từ chối trả hàng"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const reply = String(new FormData(e.currentTarget).get("phan_hoi")).trim();
          void run(() => answerReturn(r.id, accept, reply));
        }}
        className="space-y-4"
      >
        <p className="leading-6 text-muted">
          {accept ? `Hàng của đơn ${r.ma_don} được cộng lại vào kho và khách được hoàn toàn bộ tiền đã trả.` : `Đơn ${r.ma_don} giữ nguyên là đã giao. Khách sẽ đọc được lý do của bạn.`}
        </p>
        <Field label={accept ? "Lời nhắn cho khách (không bắt buộc)" : "Lý do từ chối"}>
          <textarea name="phan_hoi" required={!accept} minLength={accept ? undefined : 3} maxLength={300} rows={3} className="field" />
        </Field>
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            {accept ? "Nhận lại hàng, hoàn tiền" : "Từ chối"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function ReturnsTab({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState("Chờ xử lý");
  const [page, setPage] = useState(1);
  const [at, setAt] = useState<{ r: SellerReturn; accept: boolean } | null>(null);
  const { data, error, retry } = useLoad(`tra${status}${page}`, () => getSellerReturns(status, page));
  const shown = useKept(data);
  return (
    <section className="card">
      <Tabs
        label="Trạng thái yêu cầu"
        options={[["Chờ xử lý", "Chờ xử lý"], ["Chấp nhận", "Đã nhận lại"], ["Từ chối", "Đã từ chối"], ["", "Tất cả"]]}
        value={status}
        onPick={(s) => {
          setStatus(s);
          setPage(1);
        }}
      />
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !shown ? (
        <div className="skeleton m-4 h-60" />
      ) : shown.items.length === 0 ? (
        <Empty>{status === "Chờ xử lý" ? "Không có yêu cầu trả hàng nào đang chờ bạn." : "Không có yêu cầu nào ở mục này."}</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {shown.items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4 sm:px-5">
              <div className="min-w-0 flex-1 basis-72">
                <p>
                  <b>{r.ma_don}</b> <span className="text-muted">{r.nguoi_nhan}, gửi lúc {moment(r.created_at)}</span>
                </p>
                <p className="mt-1">
                  {r.ly_do}
                  {r.mo_ta && `: ${r.mo_ta}`}
                </p>
                <p className="mt-1 text-muted">{r.san_pham}</p>
                {r.phan_hoi && <p className="mt-1 text-muted">Bạn trả lời: {r.phan_hoi}</p>}
              </div>
              <div className="ml-auto text-right">
                <Price value={r.tong_thanh_toan} className="text-lg" />
                {r.trang_thai === "Chờ xử lý" ? (
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => setAt({ r, accept: false })} className="btn">
                      Từ chối
                    </button>
                    <button onClick={() => setAt({ r, accept: true })} className="btn btn-brand">
                      Nhận lại hàng
                    </button>
                  </div>
                ) : (
                  <p className="text-muted">{r.trang_thai === "Chấp nhận" ? "Đã hoàn tiền" : "Đã từ chối"}</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {shown && <div className="pb-4"><Pager page={page} total={shown.total} size={shown.page_size} go={setPage} /></div>}
      {at && (
        <AnswerDialog
          {...at}
          onClose={() => setAt(null)}
          onDone={() => {
            toast(at.accept ? "Đã nhận lại hàng và hoàn tiền" : "Đã từ chối yêu cầu");
            setAt(null);
            retry();
            onChange();
          }}
        />
      )}
    </section>
  );
}
