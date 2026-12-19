import type { ReactNode } from "react";
import AppShell from "@/components/AppShell";
import { SessionProvider } from "@/lib/session";

/** Mọi trang cần đăng nhập (đường dẫn không đổi: /chat, /history, /admin/...). */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
