"use client";

import { useState } from "react";
import Pager from "@/components/Pager";
import { Failed } from "@/components/ProductCard";
import { day, NUM } from "@/components/seller/common";
import { Empty, SearchForm, Table, Tabs } from "@/components/seller/Parts";
import { formatVnd, getSellerCustomers } from "@/lib/shop";
import { useKept, useLoad } from "@/lib/use-load";

export default function CustomersTab() {
  const [sort, setSort] = useState("chi_tieu");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, retry } = useLoad(`kh${sort}${q}|${page}`, () => getSellerCustomers(q, sort, page));
  const shown = useKept(data);
  return (
    <section className="card">
      <Tabs
        label="Sắp xếp khách"
        options={[["chi_tieu", "Chi nhiều nhất"], ["so_don", "Mua nhiều lần"], ["gan_day", "Mới mua gần đây"]]}
        value={sort}
        onPick={(s) => {
          setSort(s);
          setPage(1);
        }}
      >
        <SearchForm
          label="Tên hoặc mã khách"
          onSearch={(v) => {
            setQ(v);
            setPage(1);
          }}
        />
      </Tabs>
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !shown ? (
        <div className="skeleton m-4 h-72" />
      ) : shown.items.length === 0 ? (
        <Empty>{q ? "Không có khách nào khớp." : "Chưa có khách nào mua ở cửa hàng."}</Empty>
      ) : (
        <Table busy={!data} head={[["Khách", "left"], ["Tỉnh, thành", "left"], ["Số đơn", "right"], ["Đơn hủy", "right"], ["Đã chi tại shop", "right"], ["Mua gần nhất", "right"]]}>
          {shown.items.map((k) => (
            <tr key={k.ma_kh}>
              <td>
                <span className="font-medium">{k.ho_ten}</span> <span className="text-xs text-muted">{k.ma_kh}</span>
              </td>
              <td>{k.tinh_thanh}</td>
              <td className="text-right">{NUM.format(k.so_don)}</td>
              <td className="text-right">{NUM.format(k.da_huy)}</td>
              <td className="text-right font-semibold">{formatVnd(k.chi_tieu)}</td>
              <td className="text-right">{day(k.don_gan_nhat)}</td>
            </tr>
          ))}
        </Table>
      )}
      {shown && <div className="pb-4"><Pager page={page} total={shown.total} size={shown.page_size} go={setPage} /></div>}
    </section>
  );
}
