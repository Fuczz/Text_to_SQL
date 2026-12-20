"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/lib/session";

/** Tải dữ liệu khi mở trang; `reload` tải lại mà vẫn giữ dữ liệu cũ trên màn hình. `load` phải là hàm cố định (khai báo ngoài component). */
export function useLoad<T>(load: () => Promise<T>) {
  const { errorText } = useSession();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      setData(await load());
    } catch (err) {
      setError(errorText(err));
    }
  }, [load, errorText]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
}

/** Chạy một thao tác ghi: khóa nút trong lúc chờ và giữ thông báo lỗi. Trả về true nếu thành công. */
export function useAction() {
  const { errorText } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        return true;
      } catch (err) {
        setError(errorText(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [errorText],
  );
  return { busy, error, run };
}
