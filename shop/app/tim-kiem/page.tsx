import type { Metadata } from "next";
import { Suspense } from "react";
import Catalog from "@/components/Catalog";

export const metadata: Metadata = { title: "Tìm sản phẩm | Chợ Mây" };

export default function SearchPage() {
  return (
    <Suspense>
      <Catalog />
    </Suspense>
  );
}
