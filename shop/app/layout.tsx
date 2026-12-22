import type { Metadata } from "next";
import { Baloo_2, Be_Vietnam_Pro } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import Chrome from "@/components/Chrome";
import Toaster from "@/components/Toast";
import "./globals.css";

const body = Be_Vietnam_Pro({ subsets: ["vietnamese", "latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-body" });
const baloo = Baloo_2({ subsets: ["vietnamese", "latin"], weight: ["700"], variable: "--font-baloo" });

export const metadata: Metadata = {
  title: "Chợ Mây",
  description: "Sàn mua sắm trực tuyến nhiều người bán",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={`${body.variable} ${baloo.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <Suspense fallback={<div className="h-25 bg-brand" />}>
          <Chrome>{children}</Chrome>
        </Suspense>
        <Toaster />
      </body>
    </html>
  );
}
