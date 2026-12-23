"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import Glass from "@/components/Glass";
import GoogleButton from "@/components/GoogleButton";
import MotionToggle from "@/components/MotionToggle";
import { SHOP_URL, USE_MOCK } from "@/lib/api";
import { useBusyBackdrop } from "@/lib/motion";
import { getSupabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useBusyBackdrop(loading);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("reason") === "expired") {
      setNotice("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      return;
    }
    if (USE_MOCK) return;
    // Vừa quay về từ Google, hoặc đã đăng nhập từ trước. Chưa điền key Supabase thì cứ để form hiện như thường.
    (async () => {
      const { data } = await getSupabase().auth.getSession();
      if (data.session) router.replace("/chat");
    })().catch(() => undefined);
  }, [router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { error: authError } = await getSupabase().auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      router.push("/chat");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập thất bại");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <MotionToggle className="fixed! right-4 top-4 z-10" />
      <Glass className={`tilt arrive ${loading ? "busy" : ""} rounded-[2.25rem] [--tilt:6deg] p-7 sm:p-9`}>
        <h1 className="step mb-1 text-3xl font-semibold tracking-tight">Đăng nhập</h1>
        <p className="step mb-7 text-muted">Trợ lý hỏi dữ liệu bằng tiếng Việt</p>

        {notice && (
          <p role="status" className="well step mb-5 rounded-2xl p-3 text-sm text-warn">
            {notice}
          </p>
        )}

        {USE_MOCK && (
          <p className="well step mb-5 rounded-2xl p-3 text-sm text-warn">
            Đang bật chế độ dữ liệu giả.{" "}
            <Link href="/chat" className="font-medium underline">
              Vào thẳng trang chat
            </Link>
          </p>
        )}

        <form onSubmit={onSubmit} className="space-y-3">
          <input
            type="email"
            style={{ "--i": 2 } as CSSProperties}
            required
            aria-label="Email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="well step w-full rounded-full px-5 py-3"
          />
          <input
            type="password"
            style={{ "--i": 3 } as CSSProperties}
            required
            aria-label="Mật khẩu"
            placeholder="Mật khẩu"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="well step w-full rounded-full px-5 py-3"
          />
          {error && (
            <p role="alert" className="shake text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            style={{ "--i": 4 } as CSSProperties}
            className="btn btn-primary step mt-3 flex w-full items-center justify-center gap-2.5 rounded-full px-5 py-3 font-semibold disabled:opacity-70"
          >
            {loading && <span className="spinner" aria-hidden />}
            {loading ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>
        <p className="mt-4 text-center text-sm">
          <a href={`${SHOP_URL}/quen-mat-khau`} className="text-muted underline underline-offset-2">
            Quên mật khẩu?
          </a>
        </p>
        {!USE_MOCK && <GoogleButton />}
      </Glass>
    </main>
  );
}
