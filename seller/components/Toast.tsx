"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Message {
  text: string;
  link?: [string, string];
}
let show: ((m: Message) => void) | undefined;
/** Báo ngắn ở cuối màn hình, tự tắt sau vài giây. */
export const toast = (text: string, link?: [string, string]) => show?.({ text, link });

export default function Toaster() {
  const [m, setM] = useState<Message | null>(null);
  useEffect(() => {
    show = setM;
    return () => void (show = undefined);
  }, []);
  useEffect(() => {
    if (!m) return;
    const id = setTimeout(() => setM(null), 4000);
    return () => clearTimeout(id);
  }, [m]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
      {m && (
        <p className="toast pointer-events-auto flex items-center gap-4 rounded-lg bg-ink px-4 py-3 text-white shadow-lg">
          {m.text}
          {m.link && (
            <Link href={m.link[0]} onClick={() => setM(null)} className="font-semibold whitespace-nowrap underline underline-offset-4">
              {m.link[1]}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
