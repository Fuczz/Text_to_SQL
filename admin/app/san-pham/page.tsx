"use client";

import { useState } from "react";
import List, { useFilters } from "@/components/List";
import LockDialog from "@/components/LockDialog";
import { toast } from "@/components/Toast";
import { PageHead, Status, Thumb } from "@/components/Ui";
import { api, formatVnd, num, SHOP_URL, type CategoryRow, type ProductRow } from "@/lib/api";
import { useLoad } from "@/lib/use-load";

export default function ProductsPage() {
  const { get } = useFilters();
  const [at, setAt] = useState<ProductRow | null>(null);
  const [version, setVersion] = useState(0);
  const { data: cats } = useLoad("cats", () => api.get<CategoryRow[]>("/admin/categories"));
  const top = cats?.filter((c) => c.danh_muc_cha_id === null) ?? [];
  return (
    <>
      <PageHead title="Sản phẩm" note="Sản phẩm bị khóa biến khỏi trang mua sắm, người bán không tự mở lại được." />
      <List<ProductRow>
        path="/admin/products"
        version={version}
        filters={[
          { kind: "search", key: "q", label: "Tên hoặc mã sản phẩm" },
          {
            kind: "select", key: "loc", label: "Trạng thái",
            options: [["", "Mọi trạng thái"], ["dang_ban", "Đang bán"], ["ngung_ban", "Ngừng bán"], ["bi_khoa", "Bị khóa"], ["het_hang", "Hết hàng"]],
          },
          {
            kind: "select", key: "danh_muc", label: "Danh mục",
            options: [["", "Mọi danh mục"], ...top.flatMap((t): [string, string][] => [[String(t.id), t.ten_danh_muc], ...cats!.filter((c) => c.danh_muc_cha_id === t.id).map((c): [string, string] => [String(c.id), `\u00a0\u00a0\u00a0${c.ten_danh_muc}`])])],
          },
          { kind: "fixed", key: "cua_hang", label: () => "Hàng của một cửa hàng" },
        ]}
        rowKey={(p) => p.id}
        unit="sản phẩm"
        empty={get("loc") === "bi_khoa" ? "Không có sản phẩm nào đang bị khóa." : "Không có sản phẩm nào khớp."}
        columns={[
          { head: "Sản phẩm", cell: (p) => <span className="flex min-w-60 items-center gap-3"><Thumb src={p.anh} /><span className="min-w-0"><a href={`${SHOP_URL}/san-pham?id=${p.id}`} target="_blank" rel="noreferrer" className="block hover:text-brand">{p.ten_san_pham}</a><span className="text-muted">{p.ma_sp}</span></span></span> },
          { head: "Cửa hàng", cell: (p) => p.ten_cua_hang },
          { head: "Danh mục", cell: (p) => p.ten_danh_muc },
          { head: "Giá", right: true, cell: (p) => formatVnd(p.gia_niem_yet) },
          { head: "Kho", right: true, cell: (p) => <span className={p.ton_kho ? "" : "text-price"}>{num(p.ton_kho)}</span> },
          { head: "Đã bán", right: true, cell: (p) => num(p.da_ban) },
          { head: "Sao", right: true, cell: (p) => p.so_sao_tb?.toLocaleString("vi-VN") ?? "Chưa có" },
          { head: "Trạng thái", cell: (p) => <span><Status>{p.trang_thai}</Status>{p.ly_do_khoa && <span className="block text-xs text-muted">{p.ly_do_khoa}</span>}</span> },
          { head: "Thao tác", right: true, cell: (p) => <button onClick={() => setAt(p)} className="act">{p.trang_thai === "Bị khóa" ? "Mở khóa" : "Khóa"}</button> },
        ]}
      />
      {at && (
        <LockDialog
          path={`/admin/products/${at.id}/lock`}
          what="sản phẩm"
          name={at.ten_san_pham}
          locked={at.trang_thai === "Bị khóa"}
          effect={["Khách không thấy và không mua được nữa.", "Sản phẩm về trạng thái Ngừng bán, người bán tự bật bán lại."]}
          choices={["Nghi hàng giả, hàng nhái", "Hàng cấm kinh doanh", "Thông tin, hình ảnh sai sự thật"]}
          onClose={() => setAt(null)}
          onDone={() => {
            setAt(null);
            setVersion(version + 1);
            toast(at.trang_thai === "Bị khóa" ? "Đã mở khóa sản phẩm" : "Đã khóa sản phẩm");
          }}
        />
      )}
    </>
  );
}
