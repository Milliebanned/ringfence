/**
 * Hero visual: isometric prisms drawn with real geometry (no images), stepping down like the tiers of a
 * building project. One mint block is the party being paid. Near and far blocks are blurred for depth of field.
 */

type Prism = { x: number; y: number; w: number; d: number; h: number; tone: "cream" | "mint"; blur: number };

const COS = Math.cos(Math.PI / 6);
const SIN = Math.sin(Math.PI / 6);
const S = 1; // scale

function iso(x: number, y: number, z: number): [number, number] {
  return [(x - y) * COS * S, (x + y) * SIN * S - z * S];
}

function pts(list: [number, number][]): string {
  return list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
}

// Long bars receding to the back-right, tallest at the back, like the reference's composition.
const PRISMS: Prism[] = [
  { x: -80, y: -440, w: 760, d: 150, h: 340, tone: "cream", blur: 2.5 },
  { x: -80, y: -250, w: 300, d: 160, h: 250, tone: "cream", blur: 0 },
  { x: 260, y: -250, w: 230, d: 160, h: 290, tone: "mint", blur: 0 },
  { x: 530, y: -250, w: 200, d: 160, h: 240, tone: "cream", blur: 1.5 },
  { x: -80, y: -50, w: 420, d: 160, h: 180, tone: "cream", blur: 0 },
  { x: 380, y: -50, w: 360, d: 160, h: 210, tone: "cream", blur: 1.5 },
  { x: -120, y: 150, w: 520, d: 180, h: 110, tone: "cream", blur: 7 },
  { x: 440, y: 150, w: 340, d: 180, h: 150, tone: "cream", blur: 8 },
];

const FILL = {
  cream: { top: "url(#c-top)", left: "url(#c-left)", right: "url(#c-right)" },
  mint: { top: "url(#m-top)", left: "url(#m-left)", right: "url(#m-right)" },
};

function Block({ p }: { p: Prism }) {
  const { x, y, w, d, h } = p;
  // corners at the base and the top
  const b = (dx: number, dy: number) => iso(x + dx, y + dy, 0);
  const t = (dx: number, dy: number) => iso(x + dx, y + dy, h);
  const top = [t(0, 0), t(w, 0), t(w, d), t(0, d)];
  const left = [t(0, d), t(w, d), b(w, d), b(0, d)]; // front face (towards viewer, lower-left)
  const right = [t(w, 0), t(w, d), b(w, d), b(w, 0)]; // end face (lower-right)
  const f = FILL[p.tone];
  return (
    <g filter={p.blur ? `url(#blur-${p.blur})` : undefined}>
      <polygon points={pts(left)} fill={f.left} />
      <polygon points={pts(right)} fill={f.right} />
      <polygon points={pts(top)} fill={f.top} />
      <polyline points={pts([top[3], top[0], top[1]])} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1.2" />
    </g>
  );
}

export function TierBlocks() {
  // painter's order: back (small x+y) first
  const ordered = [...PRISMS].sort((a, b) => a.x + a.y - (b.x + b.y));
  return (
    <svg className="tier-blocks" viewBox="-560 -620 1260 900" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="c-top" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6f0e3" />
          <stop offset="1" stopColor="#ddd3bd" />
        </linearGradient>
        <linearGradient id="c-left" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b7ab8f" />
          <stop offset="1" stopColor="#5d6a55" />
        </linearGradient>
        <linearGradient id="c-right" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7f8467" />
          <stop offset="1" stopColor="#2f4a40" />
        </linearGradient>
        <linearGradient id="m-top" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b8fbd4" />
          <stop offset="1" stopColor="#7ff2ad" />
        </linearGradient>
        <linearGradient id="m-left" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6cf2a4" />
          <stop offset="1" stopColor="#1f9a5c" />
        </linearGradient>
        <linearGradient id="m-right" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#38c97b" />
          <stop offset="1" stopColor="#0f6b45" />
        </linearGradient>
        {[1.5, 2.5, 7, 8].map((s) => (
          <filter key={s} id={`blur-${s}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={s} />
          </filter>
        ))}
      </defs>
      {ordered.map((p, i) => (
        <Block key={i} p={p} />
      ))}
    </svg>
  );
}
