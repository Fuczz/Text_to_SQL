"use client";

import Link from "next/link";
import List, { useFilters, type Filter } from "@/components/List";
import { PageHead, Status } from "@/components/Ui";
import { formatVnd, moment, ORDER_STATUS, type OrderRow } from "@/lib/api";

const TABS: [string, string][] = [["", "Tất cả"], ...ORDER_STATUS.map((s): [string, string] => [s, s])];

export default function OrdersPage() {
  const { get, set } = useFilters();
  const late = get("qua_han") === "true";
  const filters: Filter[] = [
    { kind: "search", key: "q", label: "Mã đơn, tên hoặc mã khách" },
    { kind: "date", key: "tu", label: "Từ ngày" },
    { kind: "date", key: "den", label: "Đến ngày" },
    { kind: "fixed", key: "ma_kh", label: (v) => `Khách ${v}` },
    { kind: "fixed", key: "cua_hang", label: () => "Đơn của một cửa hàng" },
    { kind: "fixed", key: "qua_han", label: () => "Chờ xác nhận quá 2 ngày" },
  ];
  return (
    <>
      <PageHead title="Đơn hàng" />
      <div role="group" aria-label="Trạng thái đơn" className="no-scrollbar mb-3 flex gap-1 overflow-x-auto">
        {TABS.map(([v, text]) => {
          const on = !late && get("trang_thai") === v;
          return (
            <button key={v} aria-pressed={on} onClick={() => set({ trang_thai: v, qua_han: "" })} className={`btn ${on ? "btn-brand" : ""}`}>
              {text}
            </button>
          );
        })}
      </div>
      <List<OrderRow>
        path="/admin/orders"
        filters={filters}
        fixed={{ trang_thai: get("trang_thai") }}
        rowKey={(o) => o.id}
        unit="đơn"
        empty="Không có đơn nào khớp bộ lọc."
        columns={[
          { head: "Mã đơn", cell: (o) => <Link href={`/don-hang/chi-tiet?id=${o.id}`} className="font-medium text-brand hover:underline">{o.ma_don}</Link> },
          { head: "Đặt lúc", cell: (o) => moment(o.ngay_dat), className: "whitespace-nowrap" },
          { head: "Khách", cell: (o) => <span>{o.khach} <span className="text-muted">{o.ma_kh}</span></span> },
          { head: "Cửa hàng", cell: (o) => o.ten_cua_hang },
          { head: "Giao tới", cell: (o) => o.tinh_thanh_giao },
          { head: "Thanh toán", cell: (o) => o.phuong_thuc_thanh_toan },
          { head: "Trạng thái", cell: (o) => <Status>{o.trang_thai}</Status> },
          { head: "Tổng tiền", right: true, cell: (o) => formatVnd(o.tong_thanh_toan) },
        ]}
      />
    </>
  );
}
