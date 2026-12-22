import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import type { ReactNode } from "react";
import Backdrop from "@/components/Backdrop";
import ServerWaking from "@/components/ServerWaking";
import { MOTION_SCRIPT } from "@/lib/motion-script";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-be-vietnam",
});

export const metadata: Metadata = {
  title: "Trợ lý Text-to-SQL",
  description: "Hỏi dữ liệu bằng tiếng Việt, an toàn và có kiểm duyệt",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={beVietnam.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <Backdrop />
        <ServerWaking />
        {children}
      </body>
    </html>
  );
}
