export default function Logo({ size = 38, tone = "light" }: { size?: number; tone?: "light" | "brand" }) {
  const [cloud, smile] = tone === "light" ? ["#fff", "var(--brand)"] : ["var(--brand)", "#fff"];
  return (
    <svg viewBox="8 10 50 36" width={size} aria-hidden className="shrink-0">
      <path d="M18 44a10 10 0 0 1 0-20 14 14 0 0 1 27-3 12 12 0 0 1 1 23z" fill={cloud} />
      <path d="M24 33a8 8 0 0 0 16 0" fill="none" stroke={smile} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
