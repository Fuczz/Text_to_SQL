"use client";

import { useState } from "react";
import ProductArt from "@/components/ProductArt";

/** Ảnh chụp trong bối cảnh thật (Unsplash) lấp đầy khung; ảnh tách nền giữ nguyên cả món. Dùng ảnh thật của sản phẩm; ảnh hỏng hoặc chưa có thì thay bằng hình vẽ theo tên món. */
export default function Photo({
  src,
  name,
  id,
  className = "",
  eager = false,
  decorative = false,
}: {
  src?: string | null;
  name: string;
  id: number;
  className?: string;
  eager?: boolean;
  /** tên món đã có ngay bên cạnh: không bắt trình đọc màn hình đọc hai lần */
  decorative?: boolean;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return <ProductArt name={name} id={id} className={className} />;
  return (
    // Ảnh nằm ở nhiều máy chủ ngoài (kể cả link người bán tự dán) nên dùng <img> thường thay cho next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={decorative ? "" : name}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(src)}
      className={`bg-white ${src.includes("images.unsplash.com") ? "object-cover p-0!" : "object-contain"} ${className}`}
    />
  );
}
