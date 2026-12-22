import Icon from "@/components/Icon";

export default function Pager({ page, total, size, go }: { page: number; total: number; size: number; go: (p: number) => void }) {
  const pages = Math.ceil(total / size);
  if (pages <= 1) return null;
  return (
    <nav aria-label="Trang" className="mt-4 flex items-center justify-center gap-3">
      <button aria-label="Trang trước" disabled={page <= 1} onClick={() => go(page - 1)} className="btn size-10 min-h-0! p-0!">
        <Icon name="left" size={17} />
      </button>
      <span className="tabular-nums">
        {page} / {pages}
      </span>
      <button aria-label="Trang sau" disabled={page >= pages} onClick={() => go(page + 1)} className="btn size-10 min-h-0! p-0!">
        <Icon name="right" size={17} />
      </button>
    </nav>
  );
}
