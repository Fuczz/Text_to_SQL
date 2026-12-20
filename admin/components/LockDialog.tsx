"use client";

import { ConfirmDialog } from "@/components/Ui";
import { api } from "@/lib/api";

/** Khóa hoặc mở khóa sản phẩm, cửa hàng, tài khoản. */
export default function LockDialog({
  path, what, name, locked, effect, choices, onClose, onDone,
}: {
  path: string;
  what: string;
  name: string;
  locked: boolean;
  /** điều gì xảy ra khi khóa và khi mở */
  effect: [string, string];
  choices: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <ConfirmDialog
      title={`${locked ? "Mở khóa" : "Khóa"} ${what}`}
      note={`${name}. ${effect[locked ? 1 : 0]}`}
      reason={locked ? undefined : { label: "Lý do khóa", hint: "Chủ tài khoản hoặc người bán sẽ đọc được dòng này.", choices }}
      button={locked ? "Mở khóa" : `Khóa ${what}`}
      bad={!locked}
      run={(ly_do) => api.post(path, { khoa: !locked, ly_do: ly_do || null })}
      onClose={onClose}
      onDone={onDone}
    />
  );
}
