"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import AuthShell from "@/components/AuthShell";
import { Field, Notice } from "@/components/Form";
import { getSupabase } from "@/lib/supabase";

const MESSAGES: Record<string, string> = {
  same_password: "Mật khẩu mới phải khác mật khẩu cũ.",
  weak_password: "Mật khẩu còn dễ đoán. Dùng ít nhất 8 ký tự, gồm cả chữ và số.",
  session_not_found: "Liên kết đã hết hạn. Hãy yêu cầu liên kết mới.",
  session_expired: "Liên kết đã hết hạn. Hãy yêu cầu liên kết mới.",
};

type Step = "checking" | "form" | "expired" | "done";

export default function ResetPasswordPage() {
  const [step, setStep] = useState<Step>("checking");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Chỉ mở form cho người vừa bấm liên kết trong thư, không mở cho phiên đăng nhập sẵn có trên máy.
  useEffect(() => {
    // Đọc ngay, vì Supabase xóa phần sau dấu # khi đã nhận phiên.
    const fromLink = new URLSearchParams(location.hash.slice(1)).get("type") === "recovery";
    try {
      const { data } = getSupabase().auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY" || (event === "INITIAL_SESSION" && session && fromLink)) setStep("form");
        else if (event === "INITIAL_SESSION") setStep((now) => (now === "checking" ? "expired" : now));
      });
      return () => data.subscription.unsubscribe();
    } catch {
      setStep("expired"); // chưa điền key Supabase
    }
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("again")) return setError("Hai lần nhập mật khẩu chưa giống nhau.");
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.updateUser({ password });
      if (err) throw err;
      // Người từng biết mật khẩu cũ có thể còn đăng nhập ở máy khác.
      await getSupabase().auth.signOut({ scope: "others" }).catch(() => undefined);
      setStep("done");
    } catch (err) {
      const { code = "" } = err as { code?: string };
      setError(MESSAGES[code] ?? "Chưa đổi được mật khẩu. Hãy thử lại hoặc yêu cầu liên kết mới.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Đặt lại mật khẩu">
      {step === "checking" && <p className="text-muted">Đang kiểm tra liên kết…</p>}
      {step === "expired" && (
        <div className="space-y-4">
          <Notice kind="bad">Liên kết không đúng, đã dùng hoặc đã hết hạn. Hãy yêu cầu liên kết mới.</Notice>
          <Link href="/quen-mat-khau" className="btn btn-brand w-full">
            Gửi liên kết mới
          </Link>
        </div>
      )}
      {step === "form" && (
        <form method="post" onSubmit={submit} className="space-y-4">
          <Field label="Mật khẩu mới" hint="Ít nhất 8 ký tự">
            <input name="password" type="password" required minLength={8} autoComplete="new-password" className="field" />
          </Field>
          <Field label="Nhập lại mật khẩu mới">
            <input name="again" type="password" required minLength={8} autoComplete="new-password" className="field" />
          </Field>
          {error && <Notice kind="bad">{error}</Notice>}
          <button disabled={busy} className="btn btn-brand w-full">
            {busy ? "Đang lưu…" : "Lưu mật khẩu mới"}
          </button>
        </form>
      )}
      {step === "done" && (
        <div className="space-y-4">
          <Notice kind="ok">Đã đổi mật khẩu. Từ giờ dùng mật khẩu mới ở cả bốn web; các thiết bị khác sẽ phải đăng nhập lại.</Notice>
          <Link href="/" className="btn btn-brand w-full">
            Vào Chợ Mây
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
