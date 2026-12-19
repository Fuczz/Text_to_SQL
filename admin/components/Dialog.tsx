"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Hộp thoại dùng <dialog> của trình duyệt: tự khóa tiêu điểm, Esc để đóng. */
export default function Dialog({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      className={`m-auto w-[calc(100%-1.5rem)] rounded-sm bg-card text-ink backdrop:bg-black/50 ${wide ? "max-w-3xl" : "max-w-md"}`}
    >
      <div className="p-5 sm:p-6">
        <h2 className="mb-4 text-base font-semibold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
