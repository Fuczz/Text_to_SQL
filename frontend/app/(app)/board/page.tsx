"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import BoardBuilder from "@/components/BoardBuilder";
import Page, { SMALL_BUTTON } from "@/components/Page";
import ReportCard from "@/components/ReportCard";
import ResultView from "@/components/ResultView";
import TelegramCard from "@/components/TelegramCard";
import { getPins, orderPins, removePin, runPin } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Pin, ResultData } from "@/lib/types";
import { useAction, useLoad } from "@/lib/use-load";

const TIME = new Intl.DateTimeFormat("vi-VN", { timeStyle: "short" });

interface TileProps {
  pin: Pin;
  first: boolean;
  last: boolean;
  busy: boolean;
  move: (by: number) => void;
  remove: () => void;
}

function Tile({ pin, first, last, busy, move, remove }: TileProps) {
  const { errorText } = useSession();
  const [data, setData] = useState<ResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      setData(await runPin(pin.id));
      setAt(new Date());
    } catch (err) {
      setError(errorText(err));
    }
  }, [pin.id, errorText]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <section className="frost flex min-w-0 flex-col gap-4 rounded-3xl p-5">
      <div>
        <h2 className="font-semibold">{pin.title}</h2>
        {pin.title !== pin.question && <p className="text-sm text-muted">{pin.question}</p>}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : data ? (
        <ResultView data={data} />
      ) : (
        <div className="skeleton w-2/3" aria-label="Đang tải" />
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="mr-auto">{at && `Số liệu lúc ${TIME.format(at)}`}</span>
        <span className="no-print contents">
          <button onClick={refresh} className={SMALL_BUTTON}>
            Làm mới
          </button>
          <button disabled={first || busy} onClick={() => move(-1)} aria-label={`Đưa ${pin.title} lên trước`} className={SMALL_BUTTON}>
            ←
          </button>
          <button disabled={last || busy} onClick={() => move(1)} aria-label={`Đưa ${pin.title} ra sau`} className={SMALL_BUTTON}>
            →
          </button>
          <button disabled={busy} onClick={remove} className={SMALL_BUTTON}>
            Bỏ ghim
          </button>
        </span>
      </div>
    </section>
  );
}

export default function BoardPage() {
  const { data: pins, error, reload } = useLoad(getPins);
  const action = useAction();

  async function change(work: () => Promise<unknown>) {
    if (await action.run(work)) await reload();
  }
  function move(i: number, by: number) {
    const ids = pins!.map((p) => p.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    void change(() => orderPins(ids));
  }

  return (
    <Page
      title="Bảng của tôi"
      lead="Các câu trả lời bạn đã ghim. Mỗi lần mở trang, số liệu được truy vấn lại theo quyền hiện tại của bạn."
      error={error ?? action.error}
      retry={reload}
      loading={!pins}
    >
      {!!pins?.length && (
        <div className="no-print flex justify-end">
          <button onClick={() => window.print()} className={SMALL_BUTTON} title="Chọn “Lưu dưới dạng PDF” trong hộp thoại in để có file PDF">
            In hoặc lưu PDF
          </button>
        </div>
      )}
      {pins && (
        <div className="no-print">
          <BoardBuilder pinned={pins.length} onPinned={reload} />
        </div>
      )}
      {pins?.length === 0 && (
        <div className="frost rise rounded-3xl px-5 py-8 text-center">
          <p className="text-muted">Chưa ghim ô nào. Tả bảng bạn cần ở trên, hoặc hỏi một câu rồi bấm “Ghim lên bảng của tôi” dưới câu trả lời.</p>
          <Link href="/chat" className="btn btn-primary mt-4 inline-block rounded-full px-5 py-2.5 font-semibold">
            Đi hỏi
          </Link>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {pins?.map((p, i) => (
          <Tile
            key={p.id}
            pin={p}
            first={i === 0}
            last={i === pins.length - 1}
            busy={action.busy}
            move={(by) => move(i, by)}
            remove={() => void change(() => removePin(p.id))}
          />
        ))}
      </div>
      <div className="no-print space-y-4">
        {!!pins?.length && <ReportCard />}
        {pins && <TelegramCard />}
      </div>
    </Page>
  );
}
