"use client";

import { useState, type FormEvent } from "react";
import Dialog from "@/components/Dialog";
import { FilterBar, useFilters } from "@/components/List";
import LockDialog from "@/components/LockDialog";
import { useWork } from "@/components/Shell";
import { toast } from "@/components/Toast";
import { Failed, Field, Notice, PageHead, Status } from "@/components/Ui";
import { api, day, ROLE_LABEL, type Role, type User } from "@/lib/api";
import { useAction, useKept, useLoad } from "@/lib/use-load";

function RoleDialog({ u, onClose, onDone }: { u: User; onClose: () => void; onDone: () => void }) {
  const [role, setRole] = useState<Role>(u.role);
  const [store, setStore] = useState(u.cua_hang_id ? String(u.cua_hang_id) : "");
  const { data: stores } = useLoad("stores", () => api.get<{ id: number; ten_cua_hang: string }[]>("/admin/stores"));
  const { busy, error, run } = useAction(onDone);
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() => api.put(`/admin/users/${u.user_id}/role`, { role, cua_hang_id: role === "nguoi_ban" ? Number(store) : null }));
  }
  return (
    <Dialog title="Đổi vai trò" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-muted">{u.full_name ? `${u.full_name} (${u.email})` : u.email}</p>
        <Field label="Vai trò" hint={role === "admin" ? "Admin làm được mọi thao tác ở trang này, kể cả đổi vai trò người khác." : role === "quan_ly" ? "Quản lý sàn chỉ xem số liệu tổng hợp." : undefined}>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="field">
            {Object.entries(ROLE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {role === "nguoi_ban" && (
          <Field label="Cửa hàng">
            <select required value={store} onChange={(e) => setStore(e.target.value)} className="field">
              <option value="" disabled>
                Chọn cửa hàng
              </option>
              {stores?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.ten_cua_hang}
                </option>
              ))}
            </select>
          </Field>
        )}
        {error && <Notice kind="bad">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn">
            Quay lại
          </button>
          <button disabled={busy} className="btn btn-brand">
            Lưu vai trò
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function UsersPage() {
  const { me } = useWork();
  const q = useFilters().get("q");
  const [at, setAt] = useState<{ u: User; act: "vai_tro" | "khoa" } | null>(null);
  const { data, error, retry } = useLoad(`users${q}`, () => api.get<User[]>("/admin/users", { q }));
  const users = useKept(data);
  const done = (text: string) => {
    setAt(null);
    retry();
    toast(text);
  };
  return (
    <>
      <PageHead title="Tài khoản" />
      <section className="card">
        <FilterBar filters={[{ kind: "search", key: "q", label: "Tên hoặc email" }]} />
        {error ? (
          <Failed message={error.message} onRetry={retry} />
        ) : !users ? (
          <div className="p-3"><div className="skeleton h-60" /></div>
        ) : users.length === 0 ? (
          <p className="py-14 text-center text-muted">Không có tài khoản nào khớp.</p>
        ) : (
          <table className="grid-table">
            <thead>
              <tr><th>Tài khoản</th><th>Vai trò</th><th>Cửa hàng</th><th>Mã khách</th><th>Tạo ngày</th><th>Trạng thái</th><th className="num">Thao tác</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.user_id}>
                  <td><span className="block font-medium">{u.full_name ?? "Chưa đặt tên"}</span><span className="text-muted">{u.email}</span></td>
                  <td data-label="Vai trò">{ROLE_LABEL[u.role]}</td>
                  <td data-label="Cửa hàng">{u.ten_cua_hang}</td>
                  <td data-label="Mã khách">{u.ma_kh}</td>
                  <td data-label="Tạo ngày">{day(u.created_at)}</td>
                  <td data-label="Trạng thái"><span><Status>{u.bi_khoa ? "Bị khóa" : "Hoạt động"}</Status>{u.ly_do_khoa && <span className="block text-xs text-muted">{u.ly_do_khoa}</span>}</span></td>
                  <td data-label="Thao tác" className="num">
                    {u.email === me.email ? (
                      <span className="text-muted">Là bạn</span>
                    ) : (
                      <span>
                        <button onClick={() => setAt({ u, act: "vai_tro" })} className="act">Đổi vai trò</button>
                        <button onClick={() => setAt({ u, act: "khoa" })} className="act">{u.bi_khoa ? "Mở khóa" : "Khóa"}</button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {users && users.length >= 50 && <p className="border-t border-line px-3 py-2 text-muted">Chỉ hiện 50 tài khoản đầu. Gõ tên hoặc email để tìm người khác.</p>}
      </section>
      {at?.act === "vai_tro" && <RoleDialog u={at.u} onClose={() => setAt(null)} onDone={() => done("Đã đổi vai trò")} />}
      {at?.act === "khoa" && (
        <LockDialog
          path={`/admin/users/${at.u.user_id}/lock`}
          what="tài khoản"
          name={at.u.email}
          locked={at.u.bi_khoa}
          effect={["Người này không dùng được trang nào nữa, có hiệu lực ngay.", "Người này đăng nhập và dùng lại được bình thường."]}
          choices={["Đặt đơn ảo", "Gian lận mã giảm giá", "Quấy rối người khác"]}
          onClose={() => setAt(null)}
          onDone={() => done(at.u.bi_khoa ? "Đã mở khóa tài khoản" : "Đã khóa tài khoản")}
        />
      )}
    </>
  );
}
