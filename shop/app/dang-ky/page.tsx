"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import AuthShell from "@/components/AuthShell";
import GoogleButton from "@/components/GoogleButton";
import { Field, Notice } from "@/components/Form";
import { safeNext } from "@/lib/account";
import { getSupabase } from "@/lib/supabase";

const MESSAGES: Record<string, string> = {
  user_already_exists: "Email này đã có tài khoản. Hãy đăng nhập.",
  email_exists: "Email này đã có tài khoản. Hãy đăng nhập.",
  signup_disabled: "Chợ Mây đang tạm đóng đăng ký.",
  weak_password: "Mật khẩu còn dễ đoán. Dùng ít nhất 8 ký tự, gồm cả chữ và số.",
  over_email_send_rate_limit: "Vừa có quá nhiều lượt đăng ký. Đợi ít phút rồi thử lại.",
  email_address_invalid: "Địa chỉ email này không dùng được.",
};

function RegisterForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    if (password !== form.get("again")) return setError("Hai lần nhập mật khẩu chưa giống nhau.");
    setError(null);
    setBusy(true);
    try {
      // Vai trò KHÔNG gửi từ đây: trigger trong CSDL luôn tạo tài khoản mới là khách hàng.
      const { data, error: err } = await getSupabase().auth.signUp({
        email,
        password,
        options: { data: { full_name: String(form.get("full_name")).trim() }, emailRedirectTo: `${location.origin}/dang-nhap` },
      });
      if (err) throw err;
      if (data.session) return router.replace(next);
      setSentTo(email);
    } catch (err) {
      const { code = "", message = "" } = err as { code?: string; message?: string };
      setError(MESSAGES[code] ?? `Không đăng ký được. ${message}`);
      setBusy(false);
    }
  }

  if (sentTo)
    return (
      <div className="space-y-4">
        <Notice kind="ok">Đã gửi thư xác nhận tới {sentTo}. Bấm vào liên kết trong thư để kích hoạt tài khoản, rồi đăng nhập.</Notice>
        <Link href="/dang-nhap" className="btn btn-brand w-full">
          Tới trang đăng nhập
        </Link>
      </div>
    );

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <Field label="Họ tên">
        <input name="full_name" required minLength={2} maxLength={80} autoComplete="name" className="field" />
      </Field>
      <Field label="Email">
        <input name="email" type="email" required autoComplete="email" className="field" />
      </Field>
      <Field label="Mật khẩu" hint="Ít nhất 8 ký tự">
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className="field" />
      </Field>
      <Field label="Nhập lại mật khẩu">
        <input name="again" type="password" required autoComplete="new-password" className="field" />
      </Field>
      {error && <Notice kind="bad">{error}</Notice>}
      <button disabled={busy} className="btn btn-brand w-full">
        {busy ? "Đang tạo tài khoản…" : "Đăng ký"}
      </button>
      <GoogleButton next={next} />
      <p className="text-center text-muted">
        Đã có tài khoản?{" "}
        <Link href={next === "/" ? "/dang-nhap" : `/dang-nhap?next=${encodeURIComponent(next)}`} className="font-semibold text-brand hover:underline">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}

export default function RegisterPage() {
  return (
    <AuthShell title="Đăng ký">
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
