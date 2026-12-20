"use client";

import { useState } from "react";
import { SMALL_BUTTON, Sql } from "@/components/Page";
import ResultView from "@/components/ResultView";
import { checkAnswer } from "@/lib/api";
import type { CheckResult } from "@/lib/types";
import { useAction } from "@/lib/use-load";

const LABEL: Record<CheckResult["verdict"], [string, string]> = {
  khop: ["Khớp", "text-good"],
  da_so: ["Khớp 2 trên 3", "text-warn"],
  nguoc: ["Không khớp", "text-danger"],
  khac: ["Không khớp", "text-danger"],
  khong_ro: ["Chưa kết luận được", "text-warn"],
};

/** Nhờ AI viết lại câu truy vấn từ đầu rồi so kết quả. Tốn thêm 1 đến 2 lượt gọi AI nên chỉ chạy khi bấm. */
export default function CrossCheck({ queryId }: { queryId: string }) {
  const { busy, error, run } = useAction();
  const [result, setResult] = useState<CheckResult | null>(null);

  if (!result)
    return (
      <div className="space-y-2 text-sm">
        <button disabled={busy} onClick={() => run(async () => setResult(await checkAnswer(queryId)))} className={SMALL_BUTTON}>
          {busy ? "AI đang viết lại để so..." : "Kiểm tra chéo"}
        </button>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </div>
    );

  const [label, color] = LABEL[result.verdict];
  return (
    <section role="status" className="space-y-3 rounded-2xl border border-line px-4 py-3 text-sm">
      <p className="max-w-[68ch]">
        <span className={`font-semibold ${color}`}>Kiểm tra chéo: {label}. </span>
        {result.text}
      </p>
      {result.verdict === "khop" && (
        <p className="max-w-[68ch] text-muted">Trùng kết quả giúp tin hơn, nhưng AI vẫn có thể hiểu sai giống nhau. Số quan trọng thì nên xem lại câu SQL.</p>
      )}
      {result.other && (
        <details>
          <summary className="w-fit cursor-pointer font-medium transition-colors hover:text-ink">Xem kết quả kia</summary>
          <div className="mt-3 space-y-4">
            {result.other.explanation && <p className="max-w-[68ch]">{result.other.explanation}</p>}
            <ResultView data={result.other} />
            {result.other.sql && <Sql>{result.other.sql}</Sql>}
          </div>
        </details>
      )}
    </section>
  );
}
