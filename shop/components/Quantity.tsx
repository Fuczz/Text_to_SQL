export default function Quantity({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  const cls = "grid size-9 place-items-center text-lg font-medium hover:bg-paper disabled:opacity-35";
  return (
    <div role="group" aria-label="Số lượng" className="inline-flex items-center rounded-sm border border-line">
      <button aria-label="Bớt một" disabled={value <= 1} onClick={() => onChange(value - 1)} className={cls}>
        −
      </button>
      <span aria-live="polite" className="w-10 border-x border-line text-center leading-9 font-medium tabular-nums">
        {value}
      </span>
      <button aria-label="Thêm một" disabled={value >= max} onClick={() => onChange(value + 1)} className={cls}>
        +
      </button>
    </div>
  );
}
