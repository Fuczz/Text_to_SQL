"use client";

import { useState } from "react";
import List, { useFilters } from "@/components/List";
import { toast } from "@/components/Toast";
import { ConfirmDialog, PageHead, Stars } from "@/components/Ui";
import { api, day, SHOP_URL, type ReviewRow } from "@/lib/api";

export default function ReviewsPage() {
  const { get } = useFilters();
  const hidden = get("an") === "true";
  const [at, setAt] = useState<ReviewRow | null>(null);
  const [version, setVersion] = useState(0);
  return (
    <>
      <PageHead title="Đánh giá" note="Đánh giá bị ẩn không còn trên trang sản phẩm và không tính vào điểm sao." />
      <List<ReviewRow>
        path="/admin/reviews"
        version={version}
        filters={[
          { kind: "search", key: "q", label: "Sản phẩm, cửa hàng, nội dung" },
          { kind: "select", key: "so_sao", label: "Số sao", options: [["", "Mọi số sao"], ...[1, 2, 3, 4, 5].map((n): [string, string] => [String(n), `${n} sao`])] },
          { kind: "select", key: "an", label: "Hiển thị", options: [["", "Đang hiện"], ["true", "Đã ẩn"]] },
        ]}
        rowKey={(r) => r.id}
        unit="đánh giá"
        empty={hidden ? "Chưa ẩn đánh giá nào." : "Không có đánh giá nào khớp."}
        columns={[
          { head: "Đánh giá", cell: (r) => <span className="block max-w-120"><Stars n={r.so_sao} /><span className="block break-words">{r.noi_dung || <span className="text-muted">Không viết nội dung</span>}</span>{r.phan_hoi && <span className="block text-muted">Cửa hàng trả lời: {r.phan_hoi}</span>}</span> },
          { head: "Sản phẩm", cell: (r) => <a href={`${SHOP_URL}/san-pham?id=${r.san_pham_id}`} target="_blank" rel="noreferrer" className="hover:text-brand">{r.ten_san_pham}</a> },
          { head: "Cửa hàng", cell: (r) => r.ten_cua_hang },
          { head: "Khách", cell: (r) => r.ma_kh },
          { head: "Ngày", cell: (r) => day(r.ngay_danh_gia) },
          { head: "Thao tác", right: true, cell: (r) => <button onClick={() => setAt(r)} className="act">{r.an ? "Hiện lại" : "Ẩn"}</button> },
        ]}
      />
      {at && (
        <ConfirmDialog
          title={at.an ? "Hiện lại đánh giá" : "Ẩn đánh giá"}
          note={at.noi_dung ?? `Đánh giá ${at.so_sao} sao, không có nội dung.`}
          reason={at.an ? undefined : { label: "Lý do ẩn", hint: "Lưu vào nhật ký thao tác.", choices: ["Ngôn từ xúc phạm", "Quảng cáo, spam", "Lộ thông tin cá nhân"] }}
          button={at.an ? "Hiện lại" : "Ẩn đánh giá"}
          bad={!at.an}
          run={(ly_do) => api.post(`/admin/reviews/${at.id}`, { an: !at.an, ly_do: ly_do || null })}
          onClose={() => setAt(null)}
          onDone={() => {
            setAt(null);
            setVersion(version + 1);
            toast(at.an ? "Đã hiện lại đánh giá" : "Đã ẩn đánh giá");
          }}
        />
      )}
    </>
  );
}
