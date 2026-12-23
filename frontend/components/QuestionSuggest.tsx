"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { getSuggestions } from "@/lib/api";
import type { Suggestion } from "@/lib/types";

const WAIT_MS = 220; // chờ người dùng ngừng gõ một chút rồi mới hỏi máy chủ
const SOURCE_LABEL: Record<Suggestion["source"], string> = { saved: "Đã lưu", history: "Bạn từng hỏi", example: "Câu mẫu" };
export const SUGGEST_LIST_ID = "goi-y-cau-hoi";

/** Bỏ dấu, chữ hoa, dấu câu cuối: để không gợi ý lại đúng câu đang nằm trong ô. */
const same = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[\s?!.]+$/, "").replace(/\s+/g, " ").trim();

/**
 * Gợi ý câu hỏi khi gõ: câu đã lưu, câu chính mình từng hỏi, câu mẫu hợp quyền. Không gọi AI.
 * Lên xuống để chọn, Enter hoặc Tab để đưa câu vào ô, Esc để đóng.
 */
export function useQuestionSuggest(value: string, setValue: (q: string) => void, enabled: boolean) {
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const picked = useRef<string | null>(null);

  useEffect(() => {
    const q = value.trim();
    if (!enabled || q.length < 2 || value === picked.current) {
      setItems([]);
      setOpen(false);
      return;
    }
    const stop = new AbortController();
    const timer = setTimeout(() => {
      getSuggestions(q, stop.signal)
        .then((found) => {
          const useful = found.filter((s) => same(s.question) !== same(q));
          setItems(useful);
          setActive(-1);
          setOpen(useful.length > 0);
        })
        .catch(() => undefined); // chỉ là lối tắt: lỗi thì thôi không gợi ý
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [value, enabled]);

  function pick(question: string) {
    picked.current = question;
    setValue(question);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open || !items.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      // -1 = chưa chọn câu nào (giữ chữ đang gõ); đi quá đầu hay cuối danh sách thì quay về đó
      const n = items.length;
      setActive((i) => (e.key === "ArrowDown" ? (i + 1 >= n ? -1 : i + 1) : i - 1 < -1 ? n - 1 : i - 1));
    } else if ((e.key === "Enter" || e.key === "Tab") && active >= 0 && active < items.length) {
      e.preventDefault();
      pick(items[active].question);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  const shown = open && items.length > 0;
  return {
    items,
    active,
    shown,
    pick,
    close: () => setOpen(false),
    inputProps: {
      role: "combobox" as const,
      "aria-autocomplete": "list" as const,
      "aria-expanded": shown,
      "aria-controls": SUGGEST_LIST_ID,
      "aria-activedescendant": shown && active >= 0 && active < items.length ? `${SUGGEST_LIST_ID}-${active}` : undefined,
      onKeyDown,
    },
  };
}

export function SuggestList({ items, active, onPick }: { items: Suggestion[]; active: number; onPick: (q: string) => void }) {
  return (
    <ul id={SUGGEST_LIST_ID} role="listbox" aria-label="Gợi ý câu hỏi" className="rise mx-auto mb-2 max-w-[54rem] overflow-hidden rounded-3xl border border-line bg-solid/95 py-1.5 shadow-2xl backdrop-blur-xl">
      {items.map((s, i) => (
        <li
          key={s.question}
          id={`${SUGGEST_LIST_ID}-${i}`}
          role="option"
          aria-selected={i === active}
          // mousedown thay cho click: chạy trước khi ô nhập mất focus
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(s.question);
          }}
          className={`flex cursor-pointer items-baseline justify-between gap-3 px-5 py-2 text-sm ${i === active ? "bg-accent/20" : "hover:bg-white/5"}`}
        >
          <span className="min-w-0 truncate">{s.question}</span>
          <span className="shrink-0 text-xs text-muted">{SOURCE_LABEL[s.source]}</span>
        </li>
      ))}
    </ul>
  );
}
