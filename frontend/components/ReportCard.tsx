"use client";

import { useState } from "react";
import { SMALL_BUTTON } from "@/components/Page";
import { getReports, previewReport, saveReports, sendTestReport, type ReportSettings } from "@/lib/api";
import { useAction, useLoad } from "@/lib/use-load";

const DAYS = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const SELECT = "well rounded-full px-3 py-2 text-sm text-ink";

/** Bật tắt báo cáo cho các ô đã ghim. Email luôn gửi tới địa chỉ của tài khoản; đã nối Telegram thì bot cũng nhắn. */
export default function ReportCard() {
  const { data, error, reload } = useLoad(getReports);
  return (
    <section className="frost rounded-3xl p-5">
      <h2 className="font-semibold">Báo cáo và cảnh báo</h2>
      {error ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      ) : data ? (
        <Form key={JSON.stringify(data)} saved={data} reload={reload} />
      ) : (
        <div className="skeleton mt-3 w-1/2" aria-label="Đang tải" />
      )}
    </section>
  );
}

/** Báo cáo sẽ tới đâu, nói rõ kênh nào chưa dùng được và vì sao. */
function destination(s: ReportSettings): string {
  const to = [s.ready && s.email ? `email ${s.email}` : null, s.telegram ? "bot Telegram đã nối" : null].filter(Boolean);
  const hint = s.bot && !s.telegram ? " Nối Telegram ở thẻ bên dưới để bot nhắn ngay trên điện thoại." : "";
  if (to.length) return `Gửi các ô đã ghim tới ${to.join(" và ")}.${hint}`;
  const why = s.ready ? "Tài khoản này chưa có email đã xác nhận." : "Máy chủ chưa cấu hình gửi email.";
  return `${why}${hint || " Bạn vẫn đặt lịch và xem trước được; báo cáo sẽ gửi khi có kênh nhận."}`;
}

function Form({ saved, reload }: { saved: ReportSettings; reload: () => Promise<void> }) {
  const [day, setDay] = useState(saved.weekly_day);
  const [alerts, setAlerts] = useState(saved.alerts);
  const [hour, setHour] = useState(saved.hour);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const changed = day !== saved.weekly_day || alerts !== saved.alerts || hour !== saved.hour;

  async function act(work: () => Promise<unknown>, message: string | null) {
    setDone(null);
    if (await run(work)) setDone(message);
  }

  return (
    <div className="mt-1 space-y-4">
      <p className="text-sm text-muted">{destination(saved)}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
        <label className="flex items-center gap-2">
          Báo cáo hằng tuần
          <select value={day ?? ""} onChange={(e) => setDay(e.target.value ? Number(e.target.value) : null)} className={SELECT}>
            <option value="">Tắt</option>
            {DAYS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={alerts} onChange={(e) => setAlerts(e.target.checked)} className="size-4" />
          Báo khi có số liệu bất thường mới
        </label>
        <label className="flex items-center gap-2">
          Gửi từ
          <select value={hour} onChange={(e) => setHour(Number(e.target.value))} className={SELECT}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {h}:00
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={!changed || busy}
          onClick={() => act(async () => {
            await saveReports({ weekly_day: day, alerts, hour });
            await reload();
          }, null)}
          className={`${SMALL_BUTTON} btn-primary`}
        >
          Lưu lịch gửi
        </button>
        <button disabled={busy} onClick={() => act(async () => setPreview(preview ? null : await previewReport()), null)} className={SMALL_BUTTON}>
          {preview ? "Đóng bản xem trước" : "Xem trước"}
        </button>
        {saved.ready && saved.email && (
          <button disabled={busy} onClick={() => act(sendTestReport, `Đã gửi tới ${saved.email}.`)} className={SMALL_BUTTON}>
            Gửi thử cho tôi
          </button>
        )}
        <span role="status" className="text-sm text-muted">
          {done}
        </span>
      </div>
      {(error ?? saved.last_error) && (
        <p role="alert" className="text-sm text-danger">
          {error ?? `Lần gửi gần nhất bị lỗi: ${saved.last_error}`}
        </p>
      )}
      {preview && <iframe title={preview.subject} srcDoc={preview.html} sandbox="" className="h-[34rem] w-full rounded-2xl bg-white" />}
    </div>
  );
}
