/**
 * The landing page's signature visual: one client payment enters the ring and splits to every tier
 * in the same instant; retention coins drop back and orbit the ring. Pure SVG + SMIL, no JS.
 */
const DUR = "7s";

const leaves = [
  { id: "gc", x: 90, y: 352, name: "Halden", role: "Main contractor", amt: "$3,800" },
  { id: "sp", x: 250, y: 352, name: "Sparks", role: "Tier 1 · electrical", amt: "$19,000" },
  { id: "co", x: 470, y: 352, name: "Coldline", role: "Tier 1 · HVAC", amt: "$11,400" },
  { id: "ww", x: 330, y: 452, name: "Wireworks", role: "Tier 2 · under Sparks", amt: "$9,700" },
];

const RING = { x: 280, y: 196 };

export function PaymentTree() {
  return (
    <svg className="ptree" viewBox="0 0 560 520" role="img" aria-labelledby="ptree-title ptree-desc">
      <title id="ptree-title">One payment, every tier paid at once</title>
      <desc id="ptree-desc">
        The client pays $46,000 into Ringfence. In the same transaction it pays the main contractor, two tier-1 subcontractors and a
        tier-2 subcontractor, and keeps each party&apos;s retention ring-fenced.
      </desc>
      <defs>
        <radialGradient id="ringGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffb547" stopOpacity="0.55" />
          <stop offset="60%" stopColor="#ff8a1f" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#ff8a1f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="wire" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffb547" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#7f8aa3" stopOpacity="0.25" />
        </linearGradient>
        <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <path id="in" d={`M280 70 L${RING.x} ${RING.y - 46}`} />
        {leaves.map((l) => (
          <path key={l.id} id={`out-${l.id}`} d={`M${RING.x} ${RING.y + 46} C ${RING.x} ${RING.y + 110}, ${l.x} ${l.y - 120}, ${l.x} ${l.y - 30}`} />
        ))}
        {leaves.map((l) => (
          <path key={l.id} id={`back-${l.id}`} d={`M${l.x} ${l.y - 30} C ${l.x} ${l.y - 120}, ${RING.x} ${RING.y + 110}, ${RING.x + 30} ${RING.y + 34}`} />
        ))}
      </defs>

      {/* wires */}
      <line x1="280" y1="70" x2={RING.x} y2={RING.y - 46} stroke="url(#wire)" strokeWidth="1.5" strokeDasharray="3 5" />
      {leaves.map((l) => (
        <use key={l.id} href={`#out-${l.id}`} fill="none" stroke="url(#wire)" strokeWidth="1.5" strokeDasharray="3 5" />
      ))}
      {/* tier-2 relation (contractual, not a money path) */}
      <path d="M250 382 C 250 420, 300 452, 330 452" fill="none" stroke="#3a4152" strokeWidth="1" strokeDasharray="1 4" />

      {/* client */}
      <g className="node node-client">
        <rect x="190" y="22" width="180" height="48" rx="14" />
        <text x="280" y="43" textAnchor="middle" className="n-name">Client pays</text>
        <text x="280" y="60" textAnchor="middle" className="n-amt">$46,000</text>
      </g>

      {/* ring */}
      <circle cx={RING.x} cy={RING.y} r="92" fill="url(#ringGlow)">
        <animate attributeName="r" values="80;96;80" dur={DUR} repeatCount="indefinite" />
      </circle>
      <circle cx={RING.x} cy={RING.y} r="46" className="ring-outer" />
      <circle cx={RING.x} cy={RING.y} r="36" className="ring-inner" />
      <text x={RING.x} y={RING.y - 2} textAnchor="middle" className="ring-label">Ringfence</text>
      <text x={RING.x} y={RING.y + 14} textAnchor="middle" className="ring-sub">holds retention</text>

      {/* orbiting retention coins */}
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} r="4.5" className="coin" opacity="0">
          <animateMotion dur="6s" repeatCount="indefinite" begin={`${i * 1.5}s`} path={`M ${RING.x + 58} ${RING.y} a 58 58 0 1 1 -116 0 a 58 58 0 1 1 116 0`} />
          <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.4;0.45;1" dur={DUR} repeatCount="indefinite" />
        </circle>
      ))}

      {/* payment pulse in */}
      <circle r="7" className="pulse" opacity="0">
        <animateMotion dur={DUR} repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;0.13;1" calcMode="linear">
          <mpath href="#in" />
        </animateMotion>
        <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;0.13;0.14;1" dur={DUR} repeatCount="indefinite" />
      </circle>

      {/* split: four pulses leave at the same instant */}
      {leaves.map((l) => (
        <circle key={l.id} r="5.5" className="pulse" opacity="0">
          <animateMotion dur={DUR} repeatCount="indefinite" keyPoints="0;0;1;1" keyTimes="0;0.15;0.32;1" calcMode="linear">
            <mpath href={`#out-${l.id}`} />
          </animateMotion>
          <animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;0.14;0.15;0.32;0.33;1" dur={DUR} repeatCount="indefinite" />
        </circle>
      ))}

      {/* retention coins drop back to the ring */}
      {leaves.map((l) => (
        <circle key={l.id} r="3.5" className="coin" opacity="0">
          <animateMotion dur={DUR} repeatCount="indefinite" keyPoints="0;0;1;1" keyTimes="0;0.36;0.48;1" calcMode="linear">
            <mpath href={`#back-${l.id}`} />
          </animateMotion>
          <animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;0.35;0.36;0.48;0.49;1" dur={DUR} repeatCount="indefinite" />
        </circle>
      ))}

      {/* leaves */}
      {leaves.map((l) => (
        <g key={l.id} className="node node-leaf">
          <rect x={l.x - 72} y={l.y - 30} width="144" height="62" rx="14" />
          <rect x={l.x - 72} y={l.y - 30} width="144" height="62" rx="14" className="flash">
            <animate attributeName="opacity" values="0;0;0.9;0;0" keyTimes="0;0.31;0.34;0.6;1" dur={DUR} repeatCount="indefinite" />
          </rect>
          <text x={l.x} y={l.y - 9} textAnchor="middle" className="n-name">{l.name}</text>
          <text x={l.x} y={l.y + 7} textAnchor="middle" className="n-role">{l.role}</text>
          <text x={l.x} y={l.y + 24} textAnchor="middle" className="n-paid">
            paid {l.amt}
            <animate attributeName="opacity" values="0.25;0.25;1;1;0.25" keyTimes="0;0.31;0.34;0.9;1" dur={DUR} repeatCount="indefinite" />
          </text>
        </g>
      ))}
      <text x="280" y="508" textAnchor="middle" className="ptree-foot">one transaction · four parties · retention ring-fenced</text>
    </svg>
  );
}
