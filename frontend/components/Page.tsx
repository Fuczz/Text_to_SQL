import type { CSSProperties, ReactNode } from "react";

/** Khung chung của các trang danh sách: tiêu đề, dòng dẫn, lỗi có nút thử lại, khung chờ. */
export default function Page({
  title,
  lead,
  error,
  retry,
  loading,
  children,
}: {
  title: string;
  lead: ReactNode;
  error?: string | null;
  retry?: () => void;
  loading?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-6xl px-3 pb-16 pt-8 sm:px-4">
      <h1 className="step text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="step mt-1 max-w-3xl text-muted" style={{ "--i": 2 } as CSSProperties}>
        {lead}
      </p>
      {error && (
        <div className="frost rise mt-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-4">
          <p role="alert" className="text-danger">
            {error}
          </p>
          {retry && (
            <button onClick={retry} className="btn rounded-full px-4 py-2 text-sm font-semibold">
              Thử lại
            </button>
          )}
        </div>
      )}
      {loading && !error && (
        <div className="frost mt-6 space-y-3 rounded-3xl p-5" aria-label="Đang tải">
          <div className="skeleton w-1/3" />
          <div className="skeleton w-2/3" />
          <div className="skeleton w-1/2" />
        </div>
      )}
      <div className="mt-6 space-y-4">{children}</div>
    </main>
  );
}

export const SMALL_BUTTON = "btn rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-60";

export function Sql({ children }: { children: string }) {
  return <pre className="mt-2 overflow-x-auto rounded-2xl bg-[#071c25] p-4 text-sm leading-relaxed whitespace-pre-wrap text-[#d9eef5]">{children}</pre>;
}
