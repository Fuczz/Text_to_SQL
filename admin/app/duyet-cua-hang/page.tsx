"use client";

import { useState } from "react";
import { useWork } from "@/components/Shell";
import { toast } from "@/components/Toast";
import { ConfirmDialog, Failed, PageHead, Status } from "@/components/Ui";
import { api, moment, type Application } from "@/lib/api";
import { useKept, useLoad } from "@/lib/use-load";

export default function ApplicationsPage() {
  const { recount } = useWork();
  const { data, error, retry } = useLoad("apps", () => api.get<Application[]>("/admin/applications"));
  const apps = useKept(data);
  const [at, setAt] = useState<{ a: Application; ok: boolean } | null>(null);
  return (
    <>
      <PageHead title="Duyệt mở shop" note="Duyệt xong thì tài khoản thành người bán và cửa hàng xuất hiện trên sàn." />
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !apps ? (
        <div className="skeleton h-60" />
      ) : apps.length === 0 ? (
        <p className="card py-14 text-center text-muted">Chưa có ai nộp đơn mở cửa hàng.</p>
      ) : (
        <ul className="card divide-y divide-line">
          {apps.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4">
              <div className="min-w-0 flex-1 basis-80">
                <p className="font-semibold">
                  {a.ten_cua_hang} <Status>{a.trang_thai}</Status>
                </p>
                <p className="text-muted">
                  {a.full_name ? `${a.full_name}, ` : ""}
                  {a.email}. Gửi hàng từ {a.tinh_thanh}. Nộp lúc {moment(a.created_at)}.
                </p>
                <p className="mt-2 max-w-3xl leading-6 break-words">{a.gioi_thieu}</p>
                {a.ly_do && <p className="mt-1 text-muted">Lý do từ chối: {a.ly_do}</p>}
              </div>
              {a.trang_thai === "Chờ duyệt" && (
                <div className="flex gap-2">
                  <button onClick={() => setAt({ a, ok: false })} className="btn">
                    Từ chối
                  </button>
                  <button onClick={() => setAt({ a, ok: true })} className="btn btn-brand">
                    Duyệt
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {at && (
        <ConfirmDialog
          title={`${at.ok ? "Duyệt" : "Từ chối"} ${at.a.ten_cua_hang}`}
          note={at.ok ? `${at.a.email} sẽ thành người bán và quản lý cửa hàng này.` : undefined}
          reason={at.ok ? undefined : { label: "Lý do", hint: "Người nộp đơn sẽ đọc được dòng này." }}
          button={at.ok ? "Duyệt cửa hàng" : "Từ chối đơn"}
          bad={!at.ok}
          run={(ly_do) => api.post(`/admin/applications/${at.a.id}`, { duyet: at.ok, ly_do: ly_do || null })}
          onClose={() => setAt(null)}
          onDone={() => {
            setAt(null);
            retry();
            recount();
            toast(at.ok ? "Đã duyệt cửa hàng" : "Đã từ chối đơn");
          }}
        />
      )}
    </>
  );
}
