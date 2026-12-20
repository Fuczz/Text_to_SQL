"use client";

import Link from "next/link";
import { useState } from "react";
import List from "@/components/List";
import ReturnDialog from "@/components/ReturnDialog";
import { useWork } from "@/components/Shell";
import { toast } from "@/components/Toast";
import { PageHead, Status } from "@/components/Ui";
import { formatVnd, moment, type ReturnRow } from "@/lib/api";

export default function ReturnsPage() {
  const { recount } = useWork();
  const [at, setAt] = useState<ReturnRow | null>(null);
  const [version, setVersion] = useState(0);
  return (
    <>
      <PageHead title="Trả hàng" note="Cửa hàng xử lý trước. Sàn đứng ra quyết định khi hai bên không thống nhất." />
      <List<ReturnRow>
        path="/admin/returns"
        version={version}
        filters={[
          {
            kind: "select", key: "trang_thai", label: "Trạng thái",
            options: [["", "Mọi trạng thái"], ["Chờ xử lý", "Chờ xử lý"], ["Chấp nhận", "Chấp nhận"], ["Từ chối", "Từ chối"]],
          },
        ]}
        rowKey={(r) => r.id}
        unit="yêu cầu"
        empty="Không có yêu cầu trả hàng nào."
        columns={[
          { head: "Đơn", cell: (r) => <Link href={`/don-hang/chi-tiet?id=${r.don_hang_id}`} className="font-medium text-brand hover:underline">{r.ma_don}</Link> },
          { head: "Gửi lúc", cell: (r) => moment(r.created_at), className: "whitespace-nowrap" },
          { head: "Khách", cell: (r) => r.nguoi_nhan },
          { head: "Cửa hàng", cell: (r) => r.ten_cua_hang },
          { head: "Lý do", cell: (r) => <span>{r.ly_do}{r.mo_ta && <span className="block text-muted">{r.mo_ta}</span>}</span> },
          { head: "Tiền hoàn", right: true, cell: (r) => formatVnd(r.tong_thanh_toan) },
          { head: "Trạng thái", cell: (r) => <Status>{r.trang_thai}</Status> },
          { head: "Thao tác", right: true, cell: (r) => r.trang_thai === "Chờ xử lý" && <button onClick={() => setAt(r)} className="act">Xử lý</button> },
        ]}
      />
      {at && (
        <ReturnDialog
          id={at.id}
          order={at.ma_don}
          onClose={() => setAt(null)}
          onDone={() => {
            setAt(null);
            setVersion(version + 1);
            recount();
            toast("Đã xử lý yêu cầu trả hàng");
          }}
        />
      )}
    </>
  );
}
