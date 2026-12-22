import type { Metadata } from "next";
import { Baloo_2, Be_Vietnam_Pro } from "next/font/google";
import { Suspense, type ReactNode } from "react";
import Toaster from "@/components/Toast";
import "./globals.css";

const body = Be_Vietnam_Pro({ subsets: ["vietnamese", "latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-body" });
const baloo = Baloo_2({ subsets: ["vietnamese", "latin"], weight: ["700"], variable: "--font-baloo" });

export const metadata: Metadata = {
  title: "Kênh người bán | Chợ Mây",
  description: "Quản lý sản phẩm, đơn hàng và doanh thu của cửa hàng trên Chợ Mây",
};

/** Web riêng cho người bán: không có đầu trang mua sắm, mỗi trang tự vẽ thanh trên cùng (WorkBar). */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={`${body.variable} ${baloo.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <Suspense>
          <main className="flex min-h-dvh flex-1 flex-col">{children}</main>
        </Suspense>
        <Toaster />
      </body>
    </html>
  );
}
