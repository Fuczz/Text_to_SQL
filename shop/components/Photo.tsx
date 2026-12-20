"use client";

import { useState } from "react";
import ProductArt from "@/components/ProductArt";

/** Khung nhỏ thì xin ảnh thu gọn thay vì ảnh gốc, ở máy chủ nào cho phép chọn cỡ (Cloudinary, Amazon, Unsplash). */
function smallPhoto(src: string, width: number): string {
  if (src.startsWith("https://res.cloudinary.com/")) return src.replace(/\/image\/upload\/(?=v\d+\/)/, `/image/upload/c_limit,w_${width},q_auto,f_auto/`);
  if (src.includes("images-amazon.com/") || src.includes("media-amazon.com/")) return src.replace(/_AC_SL\d+_/, `_AC_SL${width}_`);
  if (src.startsWith("https://images.unsplash.com/")) return src.replace(/([?&]w)=\d+/, `$1=${width}`);
  return src;
}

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
  // Bản thu gọn hỏng thì thử ảnh gốc, ảnh gốc cũng hỏng mới thay bằng hình vẽ.
  const [broken, setBroken] = useState<string[]>([]);
  const url = src && [eager ? src : smallPhoto(src, 400), src].find((u) => !broken.includes(u));
  if (!url) return <ProductArt name={name} id={id} className={className} />;
  return (
    // Ảnh nằm ở nhiều máy chủ ngoài (kể cả link người bán tự dán) nên dùng <img> thường thay cho next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={decorative ? "" : name}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken((b) => [...b, url])}
      className={`bg-white ${url.includes("images.unsplash.com") ? "object-cover p-0!" : "object-contain"} ${className}`}
    />
  );
}
