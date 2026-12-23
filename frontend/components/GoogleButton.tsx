"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

/** Dự án Supabase đã bật Google chưa. Chưa bật mà vẫn bấm thì người dùng chỉ thấy một trang lỗi JSON. */
async function googleEnabled(): Promise<boolean> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: key } });
  return res.ok && (await res.json()).external?.google === true;
}

/** Tài khoản mới tạo qua Google luôn là khách hàng: vai trò do trigger trong CSDL đặt, không gửi từ đây. */
export default function GoogleButton() {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Google hoặc Supabase từ chối thì quay về đây kèm ?error=... Không in nội dung lỗi vì ai cũng sửa được đường dẫn.
    if (new URLSearchParams(location.search).has("error") || new URLSearchParams(location.hash.slice(1)).has("error"))
      setError("Chưa đăng nhập được bằng Google. Hãy thử lại hoặc dùng email và mật khẩu.");
    googleEnabled().then(setEnabled, () => undefined);
    // Bấm nút Quay lại từ trang Google: trình duyệt khôi phục trang cũ với nút còn đang khóa.
    const restore = () => setBusy(false);
    addEventListener("pageshow", restore);
    return () => removeEventListener("pageshow", restore);
  }, []);

  async function signIn() {
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await getSupabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${location.origin}/login`, queryParams: { prompt: "select_account" } },
      });
      if (err) throw err;
    } catch {
      setError("Không mở được trang đăng nhập Google. Hãy thử lại.");
      setBusy(false);
    }
  }

  if (!enabled && !error) return null;
  return (
    <div className="mt-4 space-y-4">
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {enabled && (
        <>
          <p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-current before:opacity-25 after:h-px after:flex-1 after:bg-current after:opacity-25">
            hoặc
          </p>
          <button type="button" onClick={signIn} disabled={busy} className="btn flex w-full items-center justify-center gap-2.5 rounded-full px-5 py-3 font-semibold disabled:opacity-70">
            <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            {busy ? "Đang mở Google…" : "Tiếp tục với Google"}
          </button>
        </>
      )}
    </div>
  );
}
