"use client";

import { useState } from "react";
import { SMALL_BUTTON } from "@/components/Page";

/** Nút xóa bấm hai bước: lần đầu chỉ hỏi lại, để không xóa nhầm. */
export default function ConfirmButton({
  label,
  name,
  disabled,
  onConfirm,
}: {
  label: string;
  /** Tên đầy đủ cho trình đọc màn hình, ví dụ "Xóa câu: ..." */
  name: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" disabled={disabled} aria-label={name} onClick={() => setAsking(true)} className={SMALL_BUTTON}>
        {label}
      </button>
    );
  return (
    <span role="group" aria-label={name} className="inline-flex flex-wrap gap-2">
      <button
        type="button"
        autoFocus
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
        className={`${SMALL_BUTTON} text-danger`}
      >
        Xóa thật
      </button>
      <button type="button" onClick={() => setAsking(false)} className={SMALL_BUTTON}>
        Thôi
      </button>
    </span>
  );
}
