"use client";

import List from "@/components/List";
import { PageHead } from "@/components/Ui";
import { moment, type AuditRow } from "@/lib/api";

export default function AuditPage() {
  return (
    <>
      <PageHead title="Nhật ký thao tác" note="Mọi thay đổi do admin thực hiện. Không sửa hay xóa được từ trang này." />
      <List<AuditRow>
        path="/admin/audit"
        filters={[{ kind: "search", key: "q", label: "Thao tác, đối tượng, ghi chú" }]}
        rowKey={(a) => a.id}
        unit="thao tác"
        empty="Chưa có thao tác nào được ghi."
        columns={[
          { head: "Thao tác", cell: (a) => <span className="font-medium">{a.hanh_dong}</span> },
          { head: "Đối tượng", cell: (a) => a.doi_tuong },
          { head: "Ghi chú", cell: (a) => a.ghi_chu },
          { head: "Người làm", cell: (a) => a.nguoi },
          { head: "Lúc", right: true, cell: (a) => moment(a.created_at) },
        ]}
      />
    </>
  );
}
