"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import Lens from "@/components/Lens";
import GoogleButton from "@/components/GoogleButton";
import { Field, Notice } from "@/components/Ui";
import { safeNext, useAccount } from "@/lib/account";
import { SHOP_URL } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Email hoặc mật khẩu chưa đúng.",
  email_not_confirmed: "Email này chưa xác nhận.",
  over_request_rate_limit: "Bạn thử quá nhiều lần. Đợi vài phút rồi đăng nhập lại.",
};

export default function LoginPage() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { status } = useAccount();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
    } catch (err) {
      const { code = "", message = "" } = err as { code?: string; message?: string };
      setError(MESSAGES[code] ?? `Không đăng nhập được. ${message}`);
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form method="post" onSubmit={submit} className="lens tilt toast relative w-full max-w-96 space-y-4 rounded-[2rem] p-7">
        <Lens />
        <h1 className="text-2xl font-semibold">
          Chợ Mây <span className="font-normal text-muted">Quản trị</span>
        </h1>
        <Field label="Email">
          <input name="email" type="email" required autoComplete="email" className="field" />
        </Field>
        <Field label="Mật khẩu">
          <input name="password" type="password" required autoComplete="current-password" className="field" />
        </Field>
        <p className="-mt-2 text-right text-sm">
          <a href={`${SHOP_URL}/quen-mat-khau`} className="text-brand underline underline-offset-2">
            Quên mật khẩu?
          </a>
        </p>
        {error && <Notice kind="bad">{error}</Notice>}
        <button disabled={busy} className="btn btn-brand w-full">
          {busy ? "Đang đăng nhập…" : "Đăng nhập"}
        </button>
        <GoogleButton next={next} />
        <p className="text-muted">
          Chỉ dành cho admin và quản lý sàn. Mua hàng hoặc bán hàng thì vào{" "}
          <a href={SHOP_URL} className="text-brand underline underline-offset-2">
            trang Chợ Mây
          </a>
          .
        </p>
      </form>
    </main>
  );
}
