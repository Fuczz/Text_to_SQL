import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import Shell from "@/components/Shell";
import Toaster from "@/components/Toast";
import "./globals.css";

const plex = IBM_Plex_Sans({ subsets: ["vietnamese", "latin"], weight: ["400", "500", "600"], variable: "--font-plex" });

export const metadata: Metadata = {
  title: "Quản trị Chợ Mây",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={plex.variable}>
      <body>
        <Suspense>
          <Shell>{children}</Shell>
        </Suspense>
        <Toaster />
      </body>
    </html>
  );
}
