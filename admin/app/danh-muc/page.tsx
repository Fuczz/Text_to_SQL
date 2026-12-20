"use client";

import { useState } from "react";
import Dialog from "@/components/Dialog";
import { toast } from "@/components/Toast";
import { ConfirmDialog, Failed, Field, Notice, PageHead } from "@/components/Ui";
import { api, num, type CategoryRow } from "@/lib/api";
import { useAction, useKept, useLoad } from "@/lib/use-load";

type Job = { act: "them"; parent: CategoryRow | null } | { act: "sua"; c: CategoryRow } | { act: "xoa"; c: CategoryRow };

function NameDialog({ job, onClose, onDone }: { job: Exclude<Job, { act: "xoa" }>; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction(onDone);
  const title = job.act === "sua" ? "Đổi tên danh mục" : job.parent ? `Thêm vào ${job.parent.ten_danh_muc}` : "Thêm ngành hàng";
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const ten_danh_muc = String(new FormData(e.currentTarget).get("ten")).trim();
          void run(() => (job.act === "sua" ? api.put(`/admin/categories/${job.c.id}`, { ten_danh_muc }) : api.post("/admin/categories", { ten_danh_muc, danh_muc_cha_id: job.parent?.id ?? null })));
        }}
        className="space-y-4"
      >
        <Field label="Tên danh mục">
          <input name="ten" autoFocus required minLength={2} maxLength={60} defaultValue={job.act === "sua" ? job.c.ten_danh_muc : ""} className="field" />
        </Field>
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            Lưu
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function CategoriesPage() {
  const { data, error, retry } = useLoad("cats", () => api.get<CategoryRow[]>("/admin/categories"));
  const cats = useKept(data);
  const [job, setJob] = useState<Job | null>(null);
  const done = (text: string) => {
    setJob(null);
    retry();
    toast(text);
  };
  const row = (c: CategoryRow, kids?: CategoryRow[]) => (
    <div className={`flex flex-wrap items-center gap-x-3 px-4 py-1 ${kids ? "bg-paper font-medium" : "pl-8"}`}>
      <span className="min-w-0 flex-1 basis-32">{c.ten_danh_muc}</span>
      <span className="text-right font-normal text-muted tabular-nums">{num(kids ? kids.reduce((s, k) => s + k.so_san_pham, c.so_san_pham) : c.so_san_pham)} sản phẩm</span>
      <span className="flex justify-end sm:w-56">
        {kids && <button onClick={() => setJob({ act: "them", parent: c })} className="act">Thêm mục con</button>}
        <button onClick={() => setJob({ act: "sua", c })} className="act" aria-label={`Đổi tên ${c.ten_danh_muc}`}>Đổi tên</button>
        {c.so_san_pham === 0 && !kids?.length && <button onClick={() => setJob({ act: "xoa", c })} className="act text-price!" aria-label={`Xóa ${c.ten_danh_muc}`}>Xóa</button>}
      </span>
    </div>
  );
  return (
    <>
      <PageHead title="Danh mục" note="Chỉ xóa được danh mục không còn sản phẩm và mục con.">
        <button onClick={() => setJob({ act: "them", parent: null })} className="btn btn-brand">
          Thêm ngành hàng
        </button>
      </PageHead>
      {error ? (
        <Failed message={error.message} onRetry={retry} />
      ) : !cats ? (
        <div className="skeleton h-96" />
      ) : (
        <ul className="card divide-y divide-line">
          {cats.filter((c) => c.danh_muc_cha_id === null).map((c) => {
            const kids = cats.filter((k) => k.danh_muc_cha_id === c.id);
            return (
              <li key={c.id}>
                {row(c, kids)}
                {kids.length > 0 && <ul className="divide-y divide-line border-t border-line">{kids.map((k) => <li key={k.id}>{row(k)}</li>)}</ul>}
              </li>
            );
          })}
        </ul>
      )}
      {job && job.act !== "xoa" && <NameDialog job={job} onClose={() => setJob(null)} onDone={() => done("Đã lưu danh mục")} />}
      {job?.act === "xoa" && (
        <ConfirmDialog
          title={`Xóa danh mục ${job.c.ten_danh_muc}`}
          note="Danh mục này không có sản phẩm. Xóa rồi không lấy lại được."
          button="Xóa danh mục"
          bad
          run={() => api.del(`/admin/categories/${job.c.id}`)}
          onClose={() => setJob(null)}
          onDone={() => done("Đã xóa danh mục")}
        />
      )}
    </>
  );
}
