"use client";

import { useEffect, useState } from "react";
import { SMALL_BUTTON } from "@/components/Page";
import ResultView from "@/components/ResultView";
import { addPin, draftBoard } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { BoardTile, Role } from "@/lib/types";
import { useAction } from "@/lib/use-load";

const IDEAS: Record<Role, string[]> = {
  admin: ["Theo dõi doanh thu, đơn hủy và giao trễ toàn sàn", "Sức khỏe các cửa hàng trong 3 tháng gần đây"],
  quan_ly: ["Doanh thu và tỷ lệ hủy theo tháng, theo cửa hàng", "Danh mục nào đang lên, danh mục nào đang xuống"],
  nguoi_ban: ["Tình hình bán hàng của cửa hàng tôi", "Sản phẩm bán chạy, tồn kho thấp và đánh giá kém"],
  khach_hang: ["Chi tiêu và đơn hàng của tôi", "Những gì tôi mua nhiều nhất"],
};
const MAX_PINS = 20;

/** Tả bảng cần theo dõi bằng một câu, xem bản nháp, bỏ ô không cần rồi ghim. */
export default function BoardBuilder({ pinned, onPinned }: { pinned: number; onPinned: () => Promise<unknown> }) {
  const { me } = useSession();
  const { busy, error, run } = useAction();
  const [request, setRequest] = useState("");
  const [tiles, setTiles] = useState<BoardTile[] | null>(null);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const drafting = busy && !tiles;

  useEffect(() => {
    if (!drafting) return;
    setSeconds(0);
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [drafting]);

  const chosen = (tiles ?? []).filter((t) => t.query_id && !skipped.has(t.query_id));
  const room = MAX_PINS - pinned;

  function draft(text: string) {
    setRequest(text);
    setTiles(null);
    setMessage(null);
    void run(async () => {
      const out = await draftBoard(text);
      setMessage(out.message);
      setSkipped(new Set());
      setTiles(out.tiles.length ? out.tiles : null);
    });
  }

  function pin() {
    void run(async () => {
      let done = 0;
      try {
        for (const t of chosen) {
          await addPin(t.query_id!, t.title, t.data!.chart);
          done += 1;
          setTiles((prev) => prev!.filter((x) => x !== t));
        }
        setTiles(null);
        setRequest("");
        setMessage(`Đã ghim ${done} ô.`);
      } finally {
        if (done) await onPinned();
      }
    });
  }

  return (
    <section className="frost space-y-4 rounded-3xl p-5">
      <div>
        <h2 className="font-semibold">Tạo bảng bằng một câu</h2>
        <p className="text-sm text-muted">Tả điều bạn muốn theo dõi, AI dựng sẵn vài ô để bạn chọn.</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (request.trim().length >= 3) draft(request.trim());
        }}
        className="flex flex-wrap gap-2.5"
      >
        <input
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          maxLength={500}
          aria-label="Mô tả bảng cần tạo"
          placeholder={`Ví dụ: ${IDEAS[me.role][0]}`}
          className="well min-w-0 flex-1 basis-64 rounded-full px-4 py-2.5"
        />
        <button disabled={busy || request.trim().length < 3} className={`${SMALL_BUTTON} btn-primary`}>
          {drafting ? `Đang dựng... ${seconds}s` : tiles ? "Dựng lại" : "Dựng bảng"}
        </button>
      </form>
      {!tiles && !busy && (
        <div className="flex flex-wrap gap-2 text-sm">
          {IDEAS[me.role].map((idea) => (
            <button key={idea} onClick={() => draft(idea)} className="chip rounded-full px-3.5 py-1.5 text-left font-semibold">
              {idea}
            </button>
          ))}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {tiles && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {tiles.map((t, i) => {
              const off = !t.query_id || skipped.has(t.query_id);
              return (
                <article key={t.query_id ?? i} className={`min-w-0 space-y-4 rounded-2xl border border-line p-4 ${off ? "opacity-60" : ""}`}>
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={!off}
                      disabled={!t.query_id || busy}
                      onChange={() =>
                        setSkipped((prev) => {
                          const next = new Set(prev);
                          if (!next.delete(t.query_id!)) next.add(t.query_id!);
                          return next;
                        })
                      }
                      className="mt-1 size-4 accent-[var(--accent)]"
                    />
                    <span>
                      <span className="block font-semibold">{t.title}</span>
                      {t.question !== t.title && <span className="block text-sm text-muted">{t.question}</span>}
                    </span>
                  </label>
                  {t.data ? <ResultView data={t.data} /> : <p className="text-sm text-warn">{t.message}</p>}
                </article>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button disabled={busy || !chosen.length || chosen.length > room} onClick={pin} className={`${SMALL_BUTTON} btn-primary`}>
              {busy ? "Đang ghim..." : `Ghim ${chosen.length} ô đã chọn`}
            </button>
            <button disabled={busy} onClick={() => setTiles(null)} className={SMALL_BUTTON}>
              Bỏ bản nháp
            </button>
            {chosen.length > room && <span className="text-warn">Bảng chỉ còn chỗ cho {Math.max(0, room)} ô. Bỏ chọn bớt hoặc gỡ ô cũ.</span>}
          </div>
        </>
      )}
    </section>
  );
}
