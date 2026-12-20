"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import ReturnDialog from "@/components/ReturnDialog";
import { useWork } from "@/components/Shell";
import { toast } from "@/components/Toast";
import { ConfirmDialog, Failed, PageHead, Status, Thumb } from "@/components/Ui";
import { api, day, formatVnd, moment, SHOP_URL, type OrderDetail } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

function Facts({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <section className="card p-4">
      <h2 className="mb-2 font-semibold">{title}</h2>
      <dl className="space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="shrink-0 text-muted">{k}</dt>
            <dd className="text-right break-words">{v || "Chưa có"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function OrderPage() {
  return (
    <Suspense fallback={<div aria-label="Đang tải" className="skeleton h-96" />}>
      <Order />
    </Suspense>
  );
}

function Order() {
  const id = useSearchParams().get("id");
  const { recount } = useWork();
  const { data: o, error, retry } = useLoad(`order${id}`, () => api.get<OrderDetail>(`/admin/orders/${Number(id)}`));
  const [doing, setDoing] = useState<"huy" | "da_giao" | "tra" | null>(null);
  if (error) return <Failed message={error.message} onRetry={retry} />;
  if (!o) return <div aria-label="Đang tải" className="skeleton h-96" />;
  const done = (text: string) => {
    setDoing(null);
    toast(text);
    retry();
    recount();
  };
  const open = o.trang_thai === "Chờ xác nhận" || o.trang_thai === "Đang giao";
  return (
    <>
      <Link href="/don-hang" className="no-print mb-2 inline-block text-brand hover:underline">
        Danh sách đơn
      </Link>
      <PageHead title={`Đơn ${o.ma_don}`} note={`Đặt lúc ${moment(o.ngay_dat)} qua ${o.kenh}`}>
        <button onClick={() => window.print()} className="btn">
          In đơn
        </button>
        {o.trang_thai === "Đang giao" && (
          <button onClick={() => setDoing("da_giao")} className="btn">
            Xác nhận đã giao
          </button>
        )}
        {open && (
          <button onClick={() => setDoing("huy")} className="btn btn-bad">
            Hủy đơn
          </button>
        )}
      </PageHead>
      {o.tra_hang && (
        <section className="card mb-4 bg-warn-soft! p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold">
                Khách yêu cầu trả hàng <Status>{o.tra_hang.trang_thai}</Status>
              </p>
              <p className="mt-1">
                {o.tra_hang.ly_do}
                {o.tra_hang.mo_ta && `: ${o.tra_hang.mo_ta}`}
              </p>
              <p className="text-muted">
                Gửi lúc {moment(o.tra_hang.created_at)}
                {o.tra_hang.phan_hoi && `. Trả lời: ${o.tra_hang.phan_hoi}`}
              </p>
            </div>
            {o.tra_hang.trang_thai === "Chờ xử lý" && (
              <button onClick={() => setDoing("tra")} className="btn btn-brand no-print">
                Xử lý yêu cầu
              </button>
            )}
          </div>
        </section>
      )}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_22rem]">
        <section className="card">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold">Sản phẩm</h2>
            <Status>{o.trang_thai}</Status>
          </div>
          <ul className="divide-y divide-line">
            {o.san_pham.map((p) => (
              <li key={p.san_pham_id} className="flex items-center gap-3 px-4 py-2.5">
                <Thumb src={p.anh} />
                <span className="min-w-0 flex-1">
                  <a href={`${SHOP_URL}/san-pham?id=${p.san_pham_id}`} target="_blank" rel="noreferrer" className="block hover:text-brand">
                    {p.ten_san_pham}
                  </a>
                  <span className="text-muted">
                    {formatVnd(p.don_gia)} x {p.so_luong}
                  </span>
                </span>
                <span className="tabular-nums">{formatVnd(p.thanh_tien)}</span>
              </li>
            ))}
          </ul>
          <dl className="ml-auto max-w-80 space-y-1.5 border-t border-line p-4 tabular-nums">
            {[
              ["Tiền hàng", formatVnd(o.tien_hang)],
              [`Giảm giá${o.ma_giam_gia ? ` (${o.ma_giam_gia})` : ""}`, o.giam_gia ? `-${formatVnd(o.giam_gia)}` : formatVnd(0)],
              ["Phí giao", formatVnd(o.phi_van_chuyen)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 border-t border-line pt-2 text-base font-semibold">
              <dt>Khách trả</dt>
              <dd>{formatVnd(o.tong_thanh_toan)}</dd>
            </div>
          </dl>
        </section>
        <div className="space-y-4">
          <Facts
            title="Người nhận"
            rows={[
              ["Tên", o.nguoi_nhan],
              ["Điện thoại", o.so_dien_thoai],
              ["Địa chỉ", o.dia_chi ?? o.tinh_thanh_giao],
              ["Mã khách", <Link key="k" href={`/don-hang?ma_kh=${o.ma_kh}`} className="text-brand hover:underline">{o.ma_kh}</Link>],
            ]}
          />
          <Facts
            title="Giao hàng"
            rows={[
              ["Cửa hàng", <Link key="c" href={`/cua-hang?q=${encodeURIComponent(o.ten_cua_hang)}`} className="text-brand hover:underline">{o.ten_cua_hang}</Link>],
              ["Gửi từ", o.tinh_thanh_gui],
              ["Đơn vị giao", o.don_vi_van_chuyen],
              ["Ngày gửi", day(o.ngay_gui)],
              ["Dự kiến giao", day(o.ngay_giao_du_kien)],
              ["Đã giao", day(o.ngay_giao_thuc_te)],
              ...(o.ly_do_huy ? [["Lý do hủy", o.ly_do_huy] as [string, ReactNode]] : []),
            ]}
          />
          <section className="card p-4">
            <h2 className="mb-2 font-semibold">Thanh toán</h2>
            <p className="text-muted">Khách chọn {o.phuong_thuc_thanh_toan}</p>
            {o.thanh_toan.length === 0 ? (
              <p className="mt-1">Chưa thu tiền.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {o.thanh_toan.map((t, i) => (
                  <li key={i} className="flex justify-between gap-4">
                    <span>
                      {t.loai} <span className="text-muted">{moment(t.ngay_thanh_toan)}</span>
                    </span>
                    <span className={`tabular-nums ${t.so_tien < 0 ? "text-price" : ""}`}>{formatVnd(t.so_tien)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      {(doing === "huy" || doing === "da_giao") && (
        <ConfirmDialog
          title={doing === "huy" ? `Hủy đơn ${o.ma_don}` : `Xác nhận đơn ${o.ma_don} đã giao`}
          note={doing === "huy" ? "Hàng về lại kho của cửa hàng và khách được hoàn số tiền đã trả." : "Dùng khi cửa hàng quên xác nhận. Đơn COD sẽ được ghi là đã thu tiền."}
          reason={{ label: "Lý do can thiệp", hint: "Lưu vào nhật ký thao tác.", choices: doing === "huy" ? ["Cửa hàng không phản hồi", "Đơn có dấu hiệu gian lận"] : ["Khách xác nhận đã nhận hàng"] }}
          button={doing === "huy" ? "Hủy đơn" : "Xác nhận đã giao"}
          bad={doing === "huy"}
          run={(ly_do) => api.post(`/admin/orders/${o.id}`, { hanh_dong: doing, ly_do })}
          onClose={() => setDoing(null)}
          onDone={() => done(doing === "huy" ? "Đã hủy đơn" : "Đã cập nhật đơn")}
        />
      )}
      {doing === "tra" && o.tra_hang && (
        <ReturnDialog id={o.tra_hang.id} order={o.ma_don} onClose={() => setDoing(null)} onDone={() => done("Đã xử lý yêu cầu trả hàng")} />
      )}
    </>
  );
}
