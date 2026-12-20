"use client";

import { useEffect, useState } from "react";
import { SMALL_BUTTON } from "@/components/Page";
import { getTelegram, linkTelegram, unlinkTelegram } from "@/lib/api";
import { useAction, useLoad } from "@/lib/use-load";

/** Nối tài khoản với bot Telegram bằng liên kết dùng một lần. */
export default function TelegramCard() {
  const { data, error, reload } = useLoad(getTelegram);
  const action = useAction();
  const [invite, setInvite] = useState<{ url: string; minutes: number } | null>(null);
  const waiting = Boolean(invite) && !data?.linked;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(reload, 4000); // người dùng đang bấm Start bên Telegram
    const stop = setTimeout(() => setInvite(null), invite!.minutes * 60_000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [waiting, invite, reload]);

  return (
    <section className="frost space-y-3 rounded-3xl p-5">
      <div>
        <h2 className="font-semibold">Hỏi qua Telegram</h2>
        <p className="text-sm text-muted">
          {data && !data.ready
            ? "Máy chủ chưa cấu hình bot Telegram."
            : data?.linked
              ? "Đã nối. Nhắn câu hỏi cho bot, hoặc gõ /bang để xem các ô đã ghim."
              : "Nhắn câu hỏi cho bot và nhận câu trả lời theo đúng quyền của bạn. Câu trả lời sẽ nằm trong Telegram, nên đừng nối trên tài khoản dùng chung."}
        </p>
      </div>
      {data?.ready && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {data.linked ? (
            <button
              disabled={action.busy}
              onClick={() =>
                action.run(async () => {
                  await unlinkTelegram();
                  setInvite(null);
                  await reload();
                })
              }
              className={SMALL_BUTTON}
            >
              Ngắt kết nối
            </button>
          ) : invite ? (
            <>
              <a href={invite.url} target="_blank" rel="noreferrer" className={`${SMALL_BUTTON} btn-primary`}>
                Mở Telegram rồi bấm Start
              </a>
              <span role="status" className="text-muted">
                Đang chờ. Liên kết dùng một lần, hết hạn sau {invite.minutes} phút.
              </span>
            </>
          ) : (
            <button disabled={action.busy} onClick={() => action.run(async () => setInvite(await linkTelegram()))} className={`${SMALL_BUTTON} btn-primary`}>
              Nối với Telegram
            </button>
          )}
        </div>
      )}
      {(action.error ?? error) && (
        <p role="alert" className="text-sm text-danger">
          {action.error ?? error}
        </p>
      )}
    </section>
  );
}
