"use client";

import { useState } from "react";
import ProductCard, { ProductCardSkeleton } from "@/components/ProductCard";
import Shelf, { GRID } from "@/components/Shelf";
import { useAccount } from "@/lib/account";
import { readLiked, readSeen } from "@/lib/saved";
import { getSuggestions, type Suggested } from "@/lib/shop";
import { useLoad } from "@/lib/use-load";

/**
 * Kệ "Gợi ý cho bạn". Mỗi lần mở trang lấy một `seed` mới nên thứ tự được xáo lại, kể cả khi quay lại trang;
 * trong lúc đang xem thì giữ nguyên `seed` để "Xem thêm" không lặp món.
 * Món vừa xem, đã thích được chụp lúc mở trang: bấm thích thêm một món không làm cả kệ đổi chỗ.
 */
export default function ForYou({
  title = "Gợi ý cho bạn",
  about,
  size = 24,
  more = true,
  grid = GRID,
}: {
  title?: string;
  /** Đang xem sản phẩm nào: gợi ý nghiêng về loại hàng đó. */
  about?: number;
  size?: number;
  more?: boolean;
  /** Lớp lưới, khi kệ nằm trong cột hẹp. */
  grid?: string;
}) {
  const { status, account } = useAccount();
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [signals] = useState(() => ({ seen: readSeen(), liked: readLiked() }));
  const [pages, setPages] = useState<Suggested[][]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = status !== "loading";
  const signedIn = Boolean(account?.ma_kh);
  const query = { seed, ...signals, about, page_size: size };
  const { data, error } = useLoad(ready ? `goi-y:${seed}:${about ?? ""}:${signedIn}` : "goi-y:cho", () =>
    ready ? getSuggestions(query, signedIn) : new Promise<never>(() => {}),
  );
  const items = [...(data?.items ?? []), ...pages.flat()];

  async function loadMore() {
    setBusy(true);
    setFailed(false);
    try {
      const next = await getSuggestions({ ...query, page: pages.length + 2 }, signedIn);
      setPages((p) => [...p, next.items]);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  if (error || (data && data.items.length === 0)) return null;
  return (
    <Shelf title={title}>
      <div className={grid}>
        {data
          ? items.map((p) => <ProductCard key={p.id} p={p} note={p.ly_do} />)
          : Array.from({ length: Math.min(size, 12) }, (_, i) => <ProductCardSkeleton key={i} />)}
      </div>
      {more && data && items.length < data.total && pages.length < 8 && (
        <div className="mt-6 text-center">
          {failed && <p className="mb-2 text-price">Chưa tải thêm được, thử lại nhé.</p>}
          <button onClick={() => void loadMore()} disabled={busy} className="btn min-w-72">
            {busy ? "Đang tải…" : "Xem thêm gợi ý"}
          </button>
        </div>
      )}
    </Shelf>
  );
}
