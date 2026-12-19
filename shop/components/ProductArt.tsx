// Hình vẽ dự phòng khi ảnh thật của sản phẩm không tải được (xem Photo.tsx): mỗi loại hàng có một hình phẳng riêng,
// chọn theo từ khóa trong tên; màu hàng đổi theo id để lưới sản phẩm không bị lặp.
import type { ReactNode } from "react";

/** c: màu chính, d: đậm, l: nhạt */
interface Tone {
  c: string;
  d: string;
  l: string;
}

const TONES: Tone[] = [
  { c: "#e2604a", d: "#b23f2d", l: "#f8c9bd" },
  { c: "#3f7fc4", d: "#285a93", l: "#c3dbf3" },
  { c: "#2f9c74", d: "#1d6d50", l: "#bfe6d5" },
  { c: "#e9a63a", d: "#b97a17", l: "#fae2b4" },
  { c: "#8468b8", d: "#5d4590", l: "#dbcff0" },
  { c: "#4a5560", d: "#2b333b", l: "#cdd4da" },
  { c: "#d9739a", d: "#ab4a70", l: "#f7d0de" },
  { c: "#4fa7b5", d: "#2f7986", l: "#c6e6eb" },
];
const INK = "#2b333b";
const SKIN = "#f1c9a8";

/** Những món mà màu ngẫu nhiên trông sai (son xanh, quần jean hồng) thì giới hạn bảng màu. */
const TONE_LIMITS: [string, number[]][] = [
  ["son", [0, 6]],
  ["jean", [1, 5]],
  ["kẻ mắt", [1, 5, 7]],
];

type Draw = (t: Tone) => ReactNode;

const shirt = (t: Tone, extra?: ReactNode): ReactNode => (
  <>
    <path d="M74 42 36 62l14 36 16-6v72h68V92l16 6 14-36-38-20c-4 12-14 18-26 18S78 54 74 42z" fill={t.c} />
    <path d="M66 92v72h14V80zM134 92v72h-14V80z" fill={t.d} opacity=".22" />
    <path d="M74 42c4 12 14 18 26 18s22-6 26-18l-8-3c-3 8-9 12-18 12s-15-4-18-12z" fill={t.d} />
    {extra}
  </>
);
const dress = (t: Tone, hem = 168): ReactNode => (
  <>
    <path d={`M80 34v22l-8 34-26 ${hem - 90}h108l-26-${hem - 90}-8-34V34h-8v12c-4 8-20 8-24 0V34z`} fill={t.c} />
    <path d={`M100 92 88 ${hem}h24zM72 90h56l2 8H70z`} fill={t.d} opacity=".45" />
  </>
);
const pants = (t: Tone, hem = 168, wide = 0): ReactNode => (
  <>
    <path d={`M66 36h68l${8 + wide} ${hem - 36}h-${34 + wide}l-8-84-8 84H${58 - wide}z`} fill={t.c} />
    <path d="M66 36h68l1 12H65z" fill={t.d} />
    <path d="M100 48v28M72 52c0 12-4 16-8 18M128 52c0 12 4 16 8 18" stroke={t.d} strokeWidth="3" fill="none" />
  </>
);
const shoe = (t: Tone, sole = "#fff", extra?: ReactNode): ReactNode => (
  <>
    <path d="M32 92c14 6 30 4 42-10l58 34c12 6 34 6 38 24v8H32z" fill={t.c} />
    <path d="M32 92c14 6 30 4 42-10l10 6c-12 18-32 22-52 20zM146 122c12 4 22 8 24 18v8h-30c-2-10 0-20 6-26z" fill={t.d} />
    <path d="M28 146h144c2 12-4 18-12 18H40c-8 0-13-6-12-18z" fill={sole} stroke={t.d} strokeWidth="3" />
    <path d="m92 94-8 10m20-3-8 10m20-3-8 10" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
    {extra}
  </>
);
const bottle = (t: Tone, pump = false): ReactNode => (
  <>
    {pump ? <path d="M94 30h30v8h-18v20H94z" fill={t.d} /> : <rect x="82" y="34" width="36" height="24" rx="4" fill={t.d} />}
    <path d="M78 58h44c10 4 14 12 14 22v78c0 6-4 10-10 10H74c-6 0-10-4-10-10V80c0-10 4-18 14-22z" fill={t.c} />
    <rect x="64" y="92" width="72" height="48" fill="#fff" opacity=".9" />
    <path d="M76 106h36M76 118h48M76 128h24" stroke={t.d} strokeWidth="4" strokeLinecap="round" />
    <path d="M72 78v84" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".4" />
  </>
);
const book = (t: Tone, extra: ReactNode): ReactNode => (
  <>
    <path d="M58 34h88a6 6 0 0 1 6 6v124H62a12 12 0 0 1-12-12V42a8 8 0 0 1 8-8z" fill={t.c} />
    <path d="M62 150h90v14H62a7 7 0 0 1 0-14z" fill="#fffdf6" stroke={t.d} strokeWidth="2" />
    <path d="M50 42a8 8 0 0 1 8-8h6v116c-8 0-14 4-14 8z" fill={t.d} />
    {extra}
  </>
);
const bag = (t: Tone): ReactNode => (
  <>
    <path d="M70 84c0-60 60-60 60 0" fill="none" stroke={t.d} strokeWidth="7" />
    <path d="M44 80h112l10 80a8 8 0 0 1-8 8H42a8 8 0 0 1-8-8z" fill={t.c} />
    <path d="M44 80h112l2 14H42z" fill={t.d} opacity=".5" />
    <circle cx="70" cy="90" r="4" fill={t.l} />
    <circle cx="130" cy="90" r="4" fill={t.l} />
  </>
);
const phone = (t: Tone, big = false): ReactNode => (
  <>
    <rect x="46" y="34" width="66" height="132" rx="12" fill={t.c} />
    <rect x="54" y="42" width="30" height="34" rx="8" fill={t.d} />
    <circle cx="63" cy="52" r="6" fill={INK} stroke={t.l} strokeWidth="2" />
    <circle cx="75" cy="66" r="6" fill={INK} stroke={t.l} strokeWidth="2" />
    <rect x="88" y="30" width="70" height="140" rx="12" fill={INK} />
    <rect x="93" y="35" width="60" height="130" rx="8" fill={t.l} />
    <path d="M93 120c20-22 40 6 60-18v55a8 8 0 0 1-8 8h-44a8 8 0 0 1-8-8z" fill={t.c} />
    <circle cx="123" cy="42" r="3" fill={INK} />
    {big && <path d="m126 60-14 22h10l-4 18 16-24h-10z" fill={t.d} />}
  </>
);
const powerbank = (t: Tone): ReactNode => (
  <>
    <rect x="58" y="36" width="84" height="130" rx="16" fill={t.c} />
    <rect x="58" y="36" width="22" height="130" rx="11" fill={t.d} opacity=".35" />
    <rect x="84" y="44" width="14" height="6" rx="2" fill={INK} />
    <rect x="104" y="44" width="20" height="6" rx="2" fill={INK} />
    <path d="m108 78-20 32h16l-6 26 24-36h-16z" fill="#fff" />
    <g fill={t.l}>
      <circle cx="92" cy="150" r="3" />
      <circle cx="102" cy="150" r="3" />
      <circle cx="112" cy="150" r="3" />
    </g>
  </>
);
const diaper = (t: Tone, tape: boolean): ReactNode => (
  <>
    <path d="M36 62h128c2 22-6 34-22 40-14 6-18 18-18 34 0 10-48 10-48 0 0-16-4-28-18-34-16-6-24-18-22-40z" fill="#fff" stroke={t.c} strokeWidth="4" />
    <path d="M36 62h128l-1 16H37z" fill={t.l} />
    {tape && <path d="M28 66h22v14H28zM150 66h22v14h-22z" fill={t.c} />}
    <path d="M100 92c-10-12-24 2 0 18 24-16 10-30 0-18z" fill={t.c} />
  </>
);
const fan = (t: Tone, stand: boolean): ReactNode => (
  <>
    {stand ? (
      <path d="M96 120h8v42h-8zM66 162h68a6 6 0 0 1 0 10H66a6 6 0 0 1 0-10z" fill={t.d} />
    ) : (
      <path d="M62 138h76l8 30H54z" fill={t.d} />
    )}
    <circle cx="100" cy="82" r="54" fill="#fff" stroke={t.c} strokeWidth="6" />
    {[0, 120, 240].map((a) => (
      <path key={a} d="M100 82c-18-12-18-36 0-44 18 8 16 30 0 44z" fill={t.c} transform={`rotate(${a} 100 82)`} />
    ))}
    <circle cx="100" cy="82" r="38" fill="none" stroke={t.l} strokeWidth="2" />
    <circle cx="100" cy="82" r="10" fill={t.d} />
  </>
);

/** Thứ tự quan trọng: từ khóa cụ thể đứng trước. */
const ART: [string, Draw][] = [
  ["tai nghe bluetooth", (t) => (
    <>
      <rect x="48" y="96" width="104" height="68" rx="26" fill={t.c} />
      <path d="M48 122h104" stroke={t.d} strokeWidth="4" />
      <circle cx="100" cy="138" r="4" fill={t.l} />
      <path d="M62 44c14-8 30 2 30 16 0 8-6 12-12 12l2 34H70l-4-36c-12-4-14-20-4-26zM138 44c-14-8-30 2-30 16 0 8 6 12 12 12l-2 34h12l4-36c12-4 14-20 4-26z" fill="#fff" stroke={t.d} strokeWidth="3" />
      <path d="M48 122h104v16a26 26 0 0 1-26 26H74a26 26 0 0 1-26-26z" fill={t.c} />
    </>
  )],
  ["tai nghe có dây", (t) => (
    <>
      <path d="M70 70c0 50 30 34 30 70s40 40 46 8M130 70c0 50-30 34-30 70" fill="none" stroke={t.d} strokeWidth="5" strokeLinecap="round" />
      <path d="M56 42h26a10 10 0 0 1 0 28H56zM144 42h-26a10 10 0 0 0 0 28h26z" fill={t.c} />
      <rect x="46" y="44" width="12" height="24" rx="6" fill={INK} />
      <rect x="142" y="44" width="12" height="24" rx="6" fill={INK} />
      <rect x="94" y="112" width="12" height="28" rx="6" fill={t.c} />
    </>
  )],
  ["tai nghe", (t) => (
    <>
      <path d="M46 112c-4-90 112-90 108 0" fill="none" stroke={t.d} strokeWidth="12" />
      <path d="M62 60c20-24 56-24 76 0" fill="none" stroke={t.l} strokeWidth="6" strokeLinecap="round" />
      <rect x="34" y="98" width="36" height="62" rx="16" fill={t.c} />
      <rect x="130" y="98" width="36" height="62" rx="16" fill={t.c} />
      <rect x="62" y="104" width="14" height="50" rx="7" fill={INK} />
      <rect x="124" y="104" width="14" height="50" rx="7" fill={INK} />
    </>
  )],
  ["pin trâu", (t) => phone(t, true)],
  ["điện thoại", (t) => phone(t)],
  ["củ sạc", (t) => (
    <>
      <path d="M78 32h8v28h-8zM114 32h8v28h-8z" fill="#9aa5ad" />
      <rect x="54" y="58" width="92" height="104" rx="18" fill="#fff" stroke={t.c} strokeWidth="5" />
      <path d="m106 78-22 34h16l-6 26 26-38h-16z" fill={t.c} />
      <rect x="88" y="148" width="24" height="7" rx="3.5" fill={INK} />
    </>
  )],
  ["cáp sạc", (t) => (
    <>
      <path d="M62 78c0 70 76 80 76 30s-60-40-60 0 60 40 60 10V78" fill="none" stroke={t.c} strokeWidth="8" strokeLinecap="round" />
      <path d="M50 46h24v36H50zM126 46h24v36h-24z" fill={t.d} />
      <path d="M54 30h16v16H54zM130 30h16v16h-16z" fill="#9aa5ad" />
    </>
  )],
  ["ốp lưng", (t) => (
    <>
      <rect x="56" y="28" width="88" height="144" rx="20" fill={t.c} />
      <rect x="64" y="36" width="72" height="128" rx="14" fill={t.l} />
      <rect x="70" y="42" width="34" height="38" rx="10" fill={t.d} />
      <circle cx="80" cy="53" r="6" fill="#fff" />
      <circle cx="94" cy="68" r="6" fill="#fff" />
      <path d="M100 104c-10-12-26 4 0 22 26-18 10-34 0-22z" fill={t.c} />
    </>
  )],
  ["sạc dự phòng", powerbank],
  ["maxi", (t) => dress(t, 174)],
  ["đầm", (t) => dress(t, 156)],
  ["váy bé gái", (t) => dress(t, 142)],
  ["chân váy", (t) => (
    <>
      <path d="M72 46h56l34 104c-30 14-94 14-124 0z" fill={t.c} />
      <path d="M72 46h56l3 12H69zM88 58 74 154h8l14-96zM112 58l14 96h-8l-14-96z" fill={t.d} opacity=".7" />
    </>
  )],
  ["quần áo bé", (t) => (
    <>
      <g transform="translate(24 -2) scale(.76)">{shirt(t, <path d="m100 84 6 13 14 2-10 10 3 14-13-7-13 7 3-14-10-10 14-2z" fill="#fff" />)}</g>
      <path d="M70 128h60l6 44h-28l-8-22-8 22H64z" fill={t.d} />
    </>
  )],
  ["áo sơ mi", (t) => shirt(t, (
    <>
      <path d="M82 39 100 60l18-21 8 5-14 26-12-10-12 10-14-26z" fill="#fff" />
      <path d="M100 62v102" stroke={t.d} strokeWidth="3" />
      <g fill="#fff"><circle cx="106" cy="84" r="3" /><circle cx="106" cy="108" r="3" /><circle cx="106" cy="132" r="3" /></g>
    </>
  ))],
  ["áo polo", (t) => shirt(t, (
    <>
      <path d="M82 39 100 60l18-21 8 5-14 24-12-8-12 8-14-24z" fill={t.d} />
      <path d="M100 60v30" stroke={t.l} strokeWidth="6" />
      <circle cx="122" cy="88" r="5" fill={t.l} />
    </>
  ))],
  ["áo kiểu", (t) => shirt(t, <path d="M66 148c8 10 16 10 22 0 8 10 16 10 24 0 6 10 14 10 22 0v18H66zM88 66c8 8 16 8 24 0l-12 24z" fill={t.l} />)],
  ["áo", (t) => shirt(t, <path d="M80 92h40v8H80zM80 106h40v8H80z" fill={t.l} />)],
  ["quần short", (t) => pants(t, 118, 8)],
  ["ống rộng", (t) => pants(t, 168, 14)],
  ["tã quần", (t) => diaper(t, false)],
  ["quần", (t) => pants(t)],
  ["tã", (t) => diaper(t, true)],
  ["body", (t) => (
    <>
      <path d="M72 40 40 60l12 30 14-6v34c0 22 14 28 22 50h24c8-22 22-28 22-50V84l14 6 12-30-32-20c-4 12-52 12-56 0z" fill={t.c} />
      <path d="M88 168h24l3-10H85z" fill={t.d} />
      <circle cx="100" cy="98" r="16" fill="#fff" />
      <circle cx="94" cy="96" r="2.5" fill={INK} /><circle cx="106" cy="96" r="2.5" fill={INK} />
      <path d="M95 103c3 4 7 4 10 0" stroke={INK} strokeWidth="2" fill="none" />
    </>
  )],
  ["túi đeo chéo", (t) => (
    <>
      <path d="M48 96C50 10 150 10 152 96" fill="none" stroke={t.d} strokeWidth="5" />
      <rect x="38" y="88" width="124" height="78" rx="14" fill={t.c} />
      <path d="M38 102a14 14 0 0 1 14-14h96a14 14 0 0 1 14 14c0 22-30 32-62 32s-62-10-62-32z" fill={t.d} />
      <rect x="90" y="124" width="20" height="18" rx="4" fill="#f0c65a" />
    </>
  )],
  ["túi", bag],
  ["ví", (t) => (
    <>
      <rect x="34" y="62" width="132" height="88" rx="12" fill={t.c} />
      <path d="M34 74a12 12 0 0 1 12-12h108a12 12 0 0 1 12 12l-66 42z" fill={t.d} />
      <circle cx="100" cy="114" r="9" fill="#f0c65a" />
      <path d="M44 140h112" stroke={t.l} strokeWidth="3" strokeDasharray="6 5" />
    </>
  )],
  ["dép", (t) => (
    <>
      {[58, 142].map((x, i) => (
        <g key={x} transform={`rotate(${i ? 6 : -6} ${x} 100)`}>
          <path d={`M${x} 30c24 0 34 22 32 46-2 20-6 28-6 46 0 28-8 46-26 46s-26-18-26-46c0-18-4-26-6-46-2-24 8-46 32-46z`} fill={t.l} stroke={t.d} strokeWidth="4" />
          <path d={`M${x - 36} 66c20-14 52-14 72 0l-2 42c-20-10-48-10-68 0z`} fill={t.c} />
          <path d={`M${x - 35} 80c20-12 50-12 70 0`} fill="none" stroke={t.l} strokeWidth="4" />
        </g>
      ))}
    </>
  )],
  ["giày tây", (t) => (
    <>
      <path d="M34 84c16 8 34 6 44-4 24 30 84 18 92 58H34z" fill={t.d === "#2b333b" ? INK : "#5b3a27"} />
      <path d="M78 80c6 14 22 22 38 26l-6 14c-20-4-36-14-42-32z" fill="#3c2519" />
      <path d="M30 138h142v14H82l-4 12H32z" fill="#2a1a12" />
    </>
  )],
  ["giày đá bóng", (t) => shoe(t, t.l, <path d="M44 164h10v10H44zM72 164h10v10H72zM122 164h10v10h-10zM148 164h10v10h-10z" fill={t.d} />)],
  ["giày", (t) => shoe(t)],
  ["bộ nồi", (t) => (
    <>
      <path d="M48 96h104v52a16 16 0 0 1-16 16H64a16 16 0 0 1-16-16z" fill="#c9d1d6" />
      <path d="M48 96h22v68h-6a16 16 0 0 1-16-16z" fill="#fff" opacity=".6" />
      <path d="M28 104h20v10H28zM152 104h20v10h-20z" fill={t.c} />
      <path d="M44 96c4-26 108-26 112 0z" fill="#dfe5e8" stroke="#aab4ba" strokeWidth="3" />
      <circle cx="100" cy="68" r="9" fill={t.c} />
      <path d="M44 94h112v7H44z" fill="#aab4ba" />
    </>
  )],
  ["chảo", (t) => (
    <>
      <rect x="126" y="36" width="18" height="66" rx="9" transform="rotate(45 135 69)" fill={t.d} />
      <circle cx="86" cy="112" r="58" fill={t.c} />
      <circle cx="86" cy="112" r="47" fill={INK} />
      <path d="M62 104c4-18 30-22 42-8 18 2 14 28-2 30-14 12-44 4-40-22z" fill="#fff" />
      <circle cx="84" cy="112" r="10" fill="#f5b52e" />
    </>
  )],
  ["hộp đựng", (t) => (
    <>
      <path d="M40 112h120l-8 50a8 8 0 0 1-8 6H56a8 8 0 0 1-8-6z" fill={t.l} stroke={t.c} strokeWidth="3" />
      <rect x="34" y="98" width="132" height="16" rx="8" fill={t.c} />
      <path d="M54 56h92l-6 38H60z" fill={t.l} stroke={t.c} strokeWidth="3" />
      <rect x="48" y="44" width="104" height="14" rx="7" fill={t.d} />
      <circle cx="80" cy="142" r="10" fill="#e2604a" /><circle cx="104" cy="146" r="9" fill="#2f9c74" /><circle cx="126" cy="140" r="10" fill="#f5b52e" />
    </>
  )],
  ["chăn", (t) => (
    <>
      <path d="M30 70h140v88H30z" fill={t.l} />
      <rect x="24" y="52" width="12" height="118" rx="6" fill="#a8754a" />
      <rect x="164" y="84" width="12" height="86" rx="6" fill="#a8754a" />
      <rect x="42" y="66" width="50" height="28" rx="12" fill="#fff" />
      <path d="M36 104c40-14 88 8 130-6v54H36z" fill={t.c} />
      <path d="M36 104c40-14 88 8 130-6v12c-42 14-90-8-130 6z" fill={t.d} />
      <g fill={t.l}><circle cx="66" cy="132" r="4" /><circle cx="96" cy="138" r="4" /><circle cx="126" cy="132" r="4" /><circle cx="150" cy="140" r="4" /></g>
    </>
  )],
  ["gối", (t) => (
    <>
      <path d="M40 70c40-10 80-10 120 0 10 20 10 46 0 66-40 10-80 10-120 0-10-20-10-46 0-66z" fill="#fff" stroke={t.c} strokeWidth="4" />
      <path d="M44 104c36-16 76-16 112 0 2 12 0 22-4 30-36 8-70 8-104 0-4-8-6-18-4-30z" fill={t.l} />
      <path d="M62 116c24-8 52-8 76 0" fill="none" stroke={t.c} strokeWidth="4" strokeLinecap="round" />
    </>
  )],
  ["đèn ngủ", (t) => (
    <>
      <circle cx="100" cy="86" r="66" fill="#fdeebc" opacity=".8" />
      <path d="M74 44h52l20 60H54z" fill={t.c} />
      <path d="M96 104h8v46h-8z" fill="#a8754a" />
      <rect x="68" y="150" width="64" height="14" rx="7" fill="#a8754a" />
      <path d="M84 44h14l-6 60H66z" fill="#fff" opacity=".35" />
    </>
  )],
  ["kệ", (t) => (
    <>
      <path d="M42 34h10v136H42zM148 34h10v136h-10zM42 72h116v8H42zM42 118h116v8H42zM42 160h116v8H42z" fill="#a8754a" />
      <path d="M62 44h12v28H62zM76 50h10v22H76z" fill={t.c} /><path d="M112 54h28v18h-28z" fill={t.l} />
      <circle cx="78" cy="104" r="14" fill={t.d} /><path d="M108 92h30v26h-30z" fill={t.c} />
      <path d="M64 136h34v24H64zM112 142h24v18h-24z" fill={t.l} />
    </>
  )],
  ["tranh treo", (t) => (
    <>
      <path d="m100 28-40 24h80z" fill="none" stroke="#8a949b" strokeWidth="3" />
      <rect x="36" y="50" width="128" height="104" fill="#a8754a" />
      <rect x="46" y="60" width="108" height="84" fill={t.l} />
      <circle cx="126" cy="82" r="12" fill="#f5b52e" />
      <path d="m46 144 34-48 26 34 16-18 32 32z" fill={t.c} /><path d="m46 144 34-48 12 16-22 32z" fill={t.d} />
    </>
  )],
  ["kem chống nắng", (t) => (
    <>
      <path d="M62 38h76l-8 108H70z" fill="#f5b52e" />
      <rect x="70" y="146" width="60" height="22" rx="4" fill={t.d} />
      <circle cx="100" cy="84" r="16" fill="#fff" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <rect key={a} x="98" y="56" width="4" height="9" rx="2" fill="#fff" transform={`rotate(${a} 100 84)`} />)}
      <path d="M62 38h76l-1 8H63z" fill="#d18d12" />
    </>
  )],
  ["serum", (t) => (
    <>
      <path d="M90 26h20v30H90z" fill={INK} /><rect x="80" y="52" width="40" height="18" rx="3" fill={t.d} />
      <rect x="62" y="70" width="76" height="98" rx="12" fill={t.c} opacity=".85" />
      <rect x="74" y="92" width="52" height="46" fill="#fff" />
      <path d="M100 98c-8 12-10 16-10 20a10 10 0 0 0 20 0c0-4-2-8-10-20z" fill={t.c} />
    </>
  )],
  ["sữa rửa mặt", (t) => bottle(t, true)],
  ["son", (t) => (
    <>
      <path d="M62 78h30v88H62z" fill={INK} /><path d="M62 78h30v12H62z" fill="#f0c65a" />
      <path d="M66 78V46l22-12v44z" fill={t.c} />
      <rect x="110" y="56" width="32" height="110" rx="4" fill={t.c} /><rect x="110" y="56" width="32" height="46" rx="4" fill={INK} /><path d="M110 98h32v8h-32z" fill="#f0c65a" />
    </>
  )],
  ["kẻ mắt", (t) => (
    <>
      <path d="M40 80c30-34 90-34 120 0-30 30-90 30-120 0z" fill="#fff" stroke={INK} strokeWidth="5" />
      <circle cx="100" cy="78" r="18" fill={t.c} /><circle cx="100" cy="78" r="8" fill={INK} />
      <path d="M40 80c30-38 90-38 120 0l14-12c-30-48-112-46-134 12z" fill={INK} />
      <g transform="rotate(-18 100 146)"><rect x="50" y="138" width="80" height="14" rx="7" fill={t.c} /><path d="m130 138 28 7-28 7z" fill={INK} /></g>
    </>
  )],
  ["phấn phủ", (t) => (
    <>
      <circle cx="100" cy="66" r="42" fill={t.d} /><circle cx="100" cy="66" r="33" fill="#dfeaf0" />
      <path d="m80 80 30-34M92 88l26-30" stroke="#fff" strokeWidth="5" />
      <ellipse cx="100" cy="138" rx="60" ry="32" fill={t.c} /><ellipse cx="100" cy="132" rx="50" ry="24" fill={SKIN} />
      <path d="M66 134c16-12 52-12 68 0" stroke="#dcab85" strokeWidth="3" fill="none" />
    </>
  )],
  ["tinh dầu", (t) => (
    <>
      <rect x="84" y="32" width="32" height="26" rx="4" fill={INK} />
      <path d="M88 58h24c24 12 32 36 32 62 0 30-16 46-44 46s-44-16-44-46c0-26 8-50 32-62z" fill="#e9a63a" opacity=".9" />
      <path d="M58 112h84c4 34-12 54-42 54s-46-20-42-54z" fill="#b97a17" opacity=".7" />
      <path d="M100 84c14 14 14 34 0 48-14-14-14-34 0-48z" fill={t.l} />
    </>
  )],
  ["dầu", (t) => bottle(t, true)],
  ["xếp hình", (t) => (
    <>
      <path d="M40 112h56v54H40z" fill={t.c} /><path d="M104 112h56v54h-56z" fill="#f5b52e" /><path d="M72 56h56v54H72z" fill="#3f7fc4" />
      <g fill="#fff" opacity=".9"><circle cx="68" cy="139" r="13" /><path d="m132 124 14 28h-28zM88 72h24v22H88z" /></g>
      <path d="M50 104h14v8H50zM72 104h14v8H72zM114 104h14v8h-14zM136 104h14v8h-14zM82 48h14v8H82zM104 48h14v8h-14z" fill={t.d} />
    </>
  )],
  ["gấu bông", (t) => (
    <>
      <circle cx="68" cy="46" r="15" fill="#b98253" /><circle cx="132" cy="46" r="15" fill="#b98253" />
      <ellipse cx="100" cy="134" rx="42" ry="38" fill="#b98253" /><ellipse cx="100" cy="138" rx="26" ry="26" fill="#ecd0ae" />
      <circle cx="100" cy="74" r="40" fill="#c8925f" /><ellipse cx="100" cy="86" rx="18" ry="14" fill="#ecd0ae" />
      <circle cx="84" cy="68" r="5" fill={INK} /><circle cx="116" cy="68" r="5" fill={INK} /><ellipse cx="100" cy="80" rx="6" ry="4" fill={INK} />
      <path d="m100 112-20-8v18zM100 112l20-8v18z" fill={t.c} /><circle cx="60" cy="162" r="14" fill="#c8925f" /><circle cx="140" cy="162" r="14" fill="#c8925f" />
    </>
  )],
  ["xe đồ chơi", (t) => (
    <>
      <path d="M62 64h62l26 36H50z" fill={t.l} stroke={t.d} strokeWidth="5" />
      <path d="M30 100h132a10 10 0 0 1 10 10v30H28v-34z" fill={t.c} /><path d="M98 64h6v36h-6z" fill={t.d} />
      <circle cx="62" cy="142" r="20" fill={INK} /><circle cx="138" cy="142" r="20" fill={INK} /><circle cx="62" cy="142" r="8" fill="#f5b52e" /><circle cx="138" cy="142" r="8" fill="#f5b52e" />
      <circle cx="164" cy="114" r="6" fill="#fdeebc" />
    </>
  )],
  ["nồi chiên", (t) => (
    <>
      <path d="M50 62c0-20 14-30 50-30s50 10 50 30l6 90a14 14 0 0 1-14 14H58a14 14 0 0 1-14-14z" fill={t.d === "#2b333b" ? t.c : INK} />
      <rect x="72" y="46" width="56" height="26" rx="8" fill="#11161a" /><path d="M82 59h14M104 59h14" stroke="#6fe0b4" strokeWidth="5" strokeLinecap="round" />
      <path d="M50 92h100l3 46H47z" fill="#46525c" /><rect x="78" y="104" width="44" height="14" rx="7" fill={t.c} /><path d="M92 112h16v34H92z" fill={t.c} />
    </>
  )],
  ["nồi cơm", (t) => (
    <>
      <path d="M40 88h120v48c0 18-14 30-34 30H74c-20 0-34-12-34-30z" fill="#fff" stroke={t.c} strokeWidth="4" />
      <path d="M40 88c0-60 120-60 120 0z" fill={t.c} /><path d="M66 52c8-24 60-24 68 0" fill="none" stroke={t.d} strokeWidth="7" />
      <rect x="72" y="106" width="56" height="34" rx="8" fill={t.l} /><circle cx="88" cy="123" r="6" fill="#e2604a" /><path d="M102 118h16M102 128h10" stroke={t.d} strokeWidth="4" strokeLinecap="round" />
    </>
  )],
  ["máy xay", (t) => (
    <>
      <path d="M66 46h68l-10 74H76z" fill={t.l} stroke={t.c} strokeWidth="4" /><path d="M70 78h60l-6 42H76z" fill="#e2604a" opacity=".8" />
      <path d="M134 56h14c8 0 8 36-18 38" fill="none" stroke={t.c} strokeWidth="7" /><rect x="60" y="32" width="80" height="14" rx="5" fill={t.d} />
      <path d="M72 120h56l10 48H62z" fill={t.c} /><circle cx="100" cy="146" r="10" fill="#fff" /><path d="M100 146v-8" stroke={t.d} strokeWidth="4" />
    </>
  )],
  ["máy ép", (t) => (
    <>
      <path d="M72 30h34l-4 30H76z" fill={t.d} /><rect x="60" y="58" width="58" height="50" rx="8" fill={t.l} stroke={t.c} strokeWidth="4" />
      <path d="M56 108h70a10 10 0 0 1 10 10v50H56z" fill={t.c} /><path d="M118 82h18v12h-18z" fill={t.d} />
      <path d="M134 118h32l-4 50h-24z" fill="#fff" stroke="#b9c2c8" strokeWidth="3" /><path d="M136 136h28l-3 30h-22z" fill="#f08c2e" /><circle cx="84" cy="138" r="9" fill="#fff" />
    </>
  )],
  ["máy lọc", (t) => (
    <>
      <rect x="58" y="32" width="84" height="134" rx="18" fill="#fff" stroke="#c6ced3" strokeWidth="4" />
      <ellipse cx="100" cy="48" rx="28" ry="6" fill={t.c} />
      {[78, 90, 102, 114, 126, 138].map((y) => <path key={y} d={`M72 ${y}h56`} stroke="#cbd3d8" strokeWidth="5" strokeLinecap="round" />)}
      <path d="M30 70c10-10 10 10 20 0M30 92c10-10 10 10 20 0M150 70c10-10 10 10 20 0M150 92c10-10 10 10 20 0" fill="none" stroke={t.c} strokeWidth="4" strokeLinecap="round" />
    </>
  )],
  ["quạt đứng", (t) => fan(t, true)],
  ["quạt", (t) => fan(t, false)],
  ["sách tô màu", (t) => book({ ...t, c: "#fff", d: t.c, l: t.l }, (
    <>
      <path d="M108 62c-20-18-44 6 0 40 44-34 20-58 0-40z" fill={t.c} /><path d="M74 116c20-12 44 12 66 0v18H74z" fill="#f5b52e" />
      <path d="m136 124 26-50 10 5-26 50-12 8z" fill="#3f7fc4" />
    </>
  ))],
  ["truyện", (t) => book(t, (
    <>
      <path d="M76 52h64v34l-10-2-6 10-8-10H76z" fill="#fff" /><circle cx="106" cy="120" r="18" fill={SKIN} /><path d="M86 118c0-28 42-28 40 0-10-10-30-10-40 0z" fill={INK} />
      <path d="M90 66h34M90 74h20" stroke={t.d} strokeWidth="4" strokeLinecap="round" />
    </>
  ))],
  ["sách", (t) => book(t, (
    <>
      <path d="M78 56h60v8H78zM78 70h44v8H78z" fill="#fff" /><circle cx="108" cy="112" r="20" fill={t.l} /><path d="M108 98v14l10 6" stroke={t.d} strokeWidth="5" fill="none" strokeLinecap="round" />
    </>
  ))],
  ["sổ tay", (t) => (
    <>
      <rect x="52" y="34" width="98" height="132" rx="8" fill={t.c} /><path d="M128 34h10v132h-10z" fill={t.d} />
      {[48, 68, 88, 108, 128, 148].map((y) => <rect key={y} x="42" y={y} width="22" height="6" rx="3" fill="#9aa5ad" />)}
      <rect x="74" y="58" width="42" height="26" rx="3" fill="#fff" />
    </>
  )],
  ["bút", (t) => (
    <>
      {[{ x: 62, f: t.c }, { x: 94, f: INK }, { x: 126, f: "#e2604a" }].map(({ x, f }) => (
        <g key={x}><rect x={x} y="34" width="16" height="92" rx="6" fill={f} /><path d={`M${x} 126h16l-5 26h-6z`} fill="#cbd3d8" /><path d={`M${x + 6} 152h4l-2 12z`} fill={INK} /><rect x={x + 11} y="40" width="4" height="40" rx="2" fill="#fff" opacity=".6" /></g>
      ))}
    </>
  )],
  ["balo", (t) => (
    <>
      <path d="M82 44c0-22 36-22 36 0" fill="none" stroke={t.d} strokeWidth="7" /><path d="M50 84c0-30 18-44 50-44s50 14 50 44v70a14 14 0 0 1-14 14H64a14 14 0 0 1-14-14z" fill={t.c} />
      <rect x="64" y="104" width="72" height="50" rx="10" fill={t.d} /><path d="M64 120h72" stroke={t.l} strokeWidth="4" /><rect x="96" y="116" width="8" height="16" rx="3" fill="#f0c65a" /><path d="M70 78h60" stroke={t.l} strokeWidth="4" strokeLinecap="round" />
    </>
  )],
  ["tạ", (t) => (
    <>
      <path d="M60 92h80v16H60z" fill="#8a949b" /><rect x="46" y="58" width="20" height="84" rx="7" fill={t.c} /><rect x="134" y="58" width="20" height="84" rx="7" fill={t.c} />
      <rect x="30" y="70" width="18" height="60" rx="7" fill={t.d} /><rect x="152" y="70" width="18" height="60" rx="7" fill={t.d} />
    </>
  )],
  ["thảm", (t) => (
    <>
      <path d="M62 60h108l-22 96H40z" fill={t.c} /><path d="M74 72h80l-16 72H58z" fill="none" stroke={t.l} strokeWidth="3" />
      <ellipse cx="52" cy="108" rx="20" ry="52" transform="rotate(13 52 108)" fill={t.d} /><ellipse cx="50" cy="108" rx="10" ry="30" transform="rotate(13 50 108)" fill={t.l} />
    </>
  )],
  ["dây kháng", (t) => (
    <>
      <path d="M56 60c-30 60 20 110 52 70s50-40 38-70" fill="none" stroke={t.c} strokeWidth="11" strokeLinecap="round" />
      <rect x="36" y="38" width="46" height="18" rx="9" fill={INK} /><rect x="122" y="38" width="46" height="18" rx="9" fill={INK} /><path d="M48 54 58 72 70 54zM134 54l12 18 10-18z" fill={t.d} />
    </>
  )],
  ["lều", (t) => (
    <>
      <path d="M100 40 24 160h152z" fill={t.c} /><path d="M100 40 176 160h-38z" fill={t.d} /><path d="m100 70-28 90h56z" fill={INK} /><path d="m100 70-28 90h14z" fill={t.l} />
      <path d="m24 160-10 8M176 160l10 8" stroke="#8a949b" strokeWidth="4" strokeLinecap="round" />
    </>
  )],
  ["ghế", (t) => (
    <>
      <path d="M52 168 138 96M148 168 62 96M56 40l10 60M144 40l-10 60" stroke="#8a949b" strokeWidth="7" strokeLinecap="round" /><path d="M54 40h92l-8 50H62z" fill={t.c} /><path d="M58 90h84l8 18H50z" fill={t.d} />
      <path d="M40 78h26v8H40zM134 78h26v8h-26z" fill={INK} />
    </>
  )],
  ["bình giữ nhiệt", (t) => (
    <>
      <rect x="76" y="30" width="48" height="30" rx="8" fill={INK} /><rect x="68" y="58" width="64" height="112" rx="16" fill={t.c} /><path d="M68 98h64v8H68z" fill={t.d} /><rect x="78" y="70" width="8" height="88" rx="4" fill="#fff" opacity=".4" />
      <path d="m104 120 10 18h-20z" fill={t.l} />
    </>
  )],
];

export default function ProductArt({
  name,
  id,
  className = "",
  bare = false,
}: {
  name: string;
  id: number;
  className?: string;
  /** Bỏ nền và bóng: dùng trong banner. */
  bare?: boolean;
}) {
  const key = name.toLowerCase();
  const allowed = TONE_LIMITS.find(([k]) => key.split(" ").includes(k) || (k.includes(" ") && key.includes(k)))?.[1];
  const mix = id * 5 + (id >> 3);
  const t = TONES[allowed ? allowed[mix % allowed.length] : mix % TONES.length];
  const draw = ART.find(([k]) => key.includes(k))?.[1] ?? bag;
  return (
    <svg viewBox="0 0 200 200" aria-hidden className={`block ${className}`} style={bare ? undefined : { background: `color-mix(in srgb, ${t.l} 26%, #fff)` }}>
      {!bare && <ellipse cx="100" cy="171" rx="66" ry="7" fill={INK} opacity=".1" />}
      {draw(t)}
    </svg>
  );
}
