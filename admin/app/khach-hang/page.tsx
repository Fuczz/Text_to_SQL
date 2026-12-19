"use client";

import Link from "next/link";
import List from "@/components/List";
import { PageHead } from "@/components/Ui";
import { day, formatVnd, num, type CustomerRow } from "@/lib/api";

export default function CustomersPage() {
  return (
    <>
      <PageHead title="Khách hàng" note="Chi tiêu chỉ tính đơn đã giao, sau giảm giá." />
      <List<CustomerRow>
        path="/admin/customers"
        filters={[
          { kind: "search", key: "q", label: "Tên hoặc mã khách" },
          { kind: "select", key: "hang", label: "Hạng", options: [["", "Mọi hạng"], ...["Kim cương", "Vàng", "Bạc", "Đồng"].map((h): [string, string] => [h, h])] },
          { kind: "select", key: "sap_xep", label: "Sắp xếp", options: [["", "Chi nhiều nhất"], ["so_don", "Nhiều đơn nhất"], ["moi", "Mới đăng ký"]] },
        ]}
        rowKey={(k) => k.ma_kh}
        unit="khách"
        empty="Không có khách nào khớp."
        columns={[
          { head: "Khách", cell: (k) => <span><span className="font-medium">{k.ho_ten}</span> <span className="text-muted">{k.ma_kh}</span></span> },
          { head: "Tỉnh, thành", cell: (k) => k.tinh_thanh },
          { head: "Hạng", cell: (k) => k.hang_thanh_vien },
          { head: "Đăng ký", cell: (k) => day(k.ngay_dang_ky) },
          { head: "Đơn", right: true, cell: (k) => (k.so_don ? <Link href={`/don-hang?ma_kh=${k.ma_kh}`} className="text-brand hover:underline">{num(k.so_don)}</Link> : 0) },
          { head: "Đã chi", right: true, cell: (k) => formatVnd(k.chi_tieu) },
          { head: "Đơn gần nhất", right: true, cell: (k) => day(k.don_gan_nhat) || "Chưa mua" },
        ]}
      />
    </>
  );
}
