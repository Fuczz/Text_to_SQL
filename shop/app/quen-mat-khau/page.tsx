"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import AuthShell from "@/components/AuthShell";
import { Field, Notice } from "@/components/Form";
import { getSupabase } from "@/lib/supabase";

const MESSAGES: Record<string, string> = {
  over_email_send_rate_limit: "Vừa có quá nhiều thư được gửi. Đợi ít phút rồi thử lại.",
  over_request_rate_limit: "Bạn thử quá nhiều lần. Đợi vài phút rồi thử lại.",
  email_address_invalid: "Địa chỉ email này không dùng được.",
};

/** Ba web còn lại cũng dẫn tới đây, vì cả bốn web dùng chung một tài khoản. */
export default function ForgotPasswordPage() {
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/dat-lai-mat-khau` });
      if (err) throw err;
      setSentTo(email);
    } catch (err) {
      const { code = "" } = err as { code?: string };
      setError(MESSAGES[code] ?? "Chưa gửi được thư. Hãy thử lại sau ít phút.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Quên mật khẩu">
      {sentTo ? (
        <div className="space-y-4">
          {/* Không nói email có tài khoản hay không, để người khác không dò được ai đang dùng Chợ Mây. */}
          <Notice kind="ok">Nếu {sentTo} có tài khoản, bạn sẽ nhận được thư chứa liên kết đặt lại mật khẩu. Không thấy thư thì xem cả mục thư rác.</Notice>
          <button type="button" onClick={() => setSentTo(null)} className="btn w-full">
            Gửi lại hoặc dùng email khác
          </button>
        </div>
      ) : (
        <form method="post" onSubmit={submit} className="space-y-4">
          <p className="text-muted">Nhập email của tài khoản. Chúng tôi sẽ gửi liên kết để bạn đặt mật khẩu mới, dùng cho cả bốn web.</p>
          <Field label="Email">
            <input name="email" type="email" required autoComplete="email" className="field" />
          </Field>
          {error && <Notice kind="bad">{error}</Notice>}
          <button disabled={busy} className="btn btn-brand w-full">
            {busy ? "Đang gửi…" : "Gửi liên kết"}
          </button>
        </form>
      )}
      <p className="mt-4 text-center text-muted">
        <Link href="/dang-nhap" className="font-semibold text-brand hover:underline">
          Quay lại đăng nhập
        </Link>
      </p>
    </AuthShell>
  );
}
