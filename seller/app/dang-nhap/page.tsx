"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import AuthShell from "@/components/AuthShell";
import GoogleButton from "@/components/GoogleButton";
import { Field, Notice } from "@/components/Form";
import { safeNext, useAccount } from "@/lib/account";
import { SHOP_URL } from "@/lib/shop";
import { getSupabase } from "@/lib/supabase";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Email hoặc mật khẩu chưa đúng.",
  email_not_confirmed: "Email này chưa xác nhận. Mở thư Chợ Mây vừa gửi và bấm vào liên kết trong đó.",
  over_request_rate_limit: "Bạn thử quá nhiều lần. Đợi vài phút rồi đăng nhập lại.",
};

function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { status } = useAccount();
  // Vừa quay về từ Google, hoặc đã đăng nhập từ trước
  useEffect(() => {
    if (status === "ready" || status === "error") router.replace(next);
  }, [status, next, router]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.signInWithPassword({
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      if (err) throw err;
      router.replace(next);
    } catch (err) {
      const { code = "", message = "" } = err as { code?: string; message?: string };
      setError(MESSAGES[code] ?? `Không đăng nhập được. ${message}`);
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <Field label="Email">
        <input name="email" type="email" required autoComplete="email" className="field" />
      </Field>
      <Field label="Mật khẩu">
        <input name="password" type="password" required autoComplete="current-password" className="field" />
      </Field>
      <p className="-mt-2 text-right text-sm">
        <a href={`${SHOP_URL}/quen-mat-khau`} className="text-brand hover:underline">
          Quên mật khẩu?
        </a>
      </p>
      {error && <Notice kind="bad">{error}</Notice>}
      <button disabled={busy} className="btn btn-brand w-full">
        {busy ? "Đang đăng nhập…" : "Đăng nhập"}
      </button>
      <GoogleButton next={next} />
      <p className="text-center text-muted">
        Chưa có tài khoản?{" "}
        <a href={`${SHOP_URL}/dang-ky`} className="font-semibold text-brand hover:underline">
          Đăng ký trên Chợ Mây
        </a>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell title="Đăng nhập">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
