"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Glass from "@/components/Glass";
import { AuthError, getMe, USE_MOCK } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import type { Me } from "@/lib/types";

export const MOCK_ROLE_CHANGE = "mockrolechange";

interface Session {
  me: Me;
  logout: () => Promise<void>;
  /** Đổi lỗi thành câu hiển thị; lỗi 401 thì đăng xuất và chuyển về trang đăng nhập. */
  errorText: (err: unknown) => string;
}

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession phải nằm trong <SessionProvider>");
  return session;
}

/**
 * Bọc các trang cần đăng nhập: kiểm tra phiên Supabase, lấy vai trò qua GET /me,
 * theo dõi đăng xuất ở tab khác. Quyền thật vẫn do backend kiểm tra ở từng API.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const expire = useCallback(async () => {
    if (!USE_MOCK) await getSupabase().auth.signOut().catch(() => undefined);
    router.replace("/login?reason=expired");
  }, [router]);

  const logout = useCallback(async () => {
    if (!USE_MOCK) await getSupabase().auth.signOut();
    router.replace("/login");
  }, [router]);

  const errorText = useCallback(
    (err: unknown) => {
      if (err instanceof AuthError) {
        void expire();
        return "Phiên đăng nhập đã hết hạn.";
      }
      return err instanceof Error ? err.message : "Có lỗi xảy ra";
    },
    [expire],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setError(null);
      try {
        if (!USE_MOCK) {
          const { data } = await getSupabase().auth.getSession();
          if (!data.session) {
            router.replace("/login");
            return;
          }
        }
        const profile = await getMe();
        if (!cancelled) setMe(profile);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof AuthError) void expire();
        else setError(err instanceof Error ? err.message : "Không tải được hồ sơ người dùng");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, expire, attempt]);

  // Đăng xuất ở tab khác hoặc phiên bị thu hồi → về trang đăng nhập
  useEffect(() => {
    if (USE_MOCK) {
      const reload = () => setAttempt((n) => n + 1);
      addEventListener(MOCK_ROLE_CHANGE, reload);
      return () => removeEventListener(MOCK_ROLE_CHANGE, reload);
    }
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login");
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  if (error) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4">
        <Glass className="arrive space-y-4 rounded-[2rem] p-7">
          <h1 className="text-xl font-semibold">Không vào được ứng dụng</h1>
          <p role="alert" className="text-danger">
            {error}
          </p>
          <div className="flex gap-3">
            <button onClick={() => setAttempt((n) => n + 1)} className="btn btn-primary rounded-full px-5 py-2.5 font-semibold">
              Thử lại
            </button>
            <button onClick={logout} className="btn rounded-full px-5 py-2.5 font-semibold">
              Đăng xuất
            </button>
          </div>
        </Glass>
      </main>
    );
  }
  if (!me) return <p className="p-6 text-muted">Đang kiểm tra đăng nhập...</p>;

  return <SessionContext.Provider value={{ me, logout, errorText }}>{children}</SessionContext.Provider>;
}
