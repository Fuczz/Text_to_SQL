import type { Metadata } from "next";
import type { ReactNode } from "react";

import { WorkBar } from "@/components/Workspace";

export const metadata: Metadata = { title: "Đăng nhập | Kênh người bán" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <WorkBar name="Kênh người bán" />
      <div className="wrap py-6">{children}</div>
    </>
  );
}
