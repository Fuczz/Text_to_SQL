// Giữ kết quả các lượt tải trong bộ nhớ của tab: mở lại trang cũ thì hiện ngay bản đang có rồi cập nhật ngầm.
const MAX_AGE = 5 * 60_000;
const MAX_ENTRIES = 100;
const saved = new Map<string, { at: number; data: unknown }>();
const running = new Map<string, Promise<unknown>>();
let version = 0;

/** Gọi sau mỗi thao tác ghi và khi đổi tài khoản, để không hiện số liệu cũ hay dữ liệu của người trước. */
export function forget() {
  version += 1;
  saved.clear();
  running.clear();
}

export function recall<T>(key: string): T | undefined {
  const hit = saved.get(key);
  return hit && Date.now() - hit.at < MAX_AGE ? (hit.data as T) : undefined;
}

/** Nhiều chỗ cùng xin một thứ thì chỉ gọi máy chủ một lần. `again`: người dùng bấm tải lại, luôn gọi mới. */
export function fetchOnce<T>(key: string, load: () => Promise<T>, again: boolean): Promise<T> {
  const going = running.get(key);
  if (going && !again) return going as Promise<T>;
  const started = version;
  const job = load().then((data) => {
    if (started === version) {
      if (saved.size >= MAX_ENTRIES) saved.clear();
      saved.set(key, { at: Date.now(), data });
    }
    return data;
  });
  running.set(key, job);
  const done = () => {
    if (running.get(key) === job) running.delete(key);
  };
  job.then(done, done);
  return job;
}
