import Link from "next/link";
import { TierBlocks } from "@/components/landing/TierBlocks";
import "./landing.css";

const REPO = "https://github.com/Milliebanned/ringfence";
const CONTRACT = "0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211";

const metrics = [
  { n: "$437B", t: "a year: what late payment costs US construction", s: "Rabbet, 2026", href: "https://www.prnewswire.com/news-releases/slow-payments-cost-us-construction-an-estimated-437-billion-a-year-rabbet-report-finds-302953812.html" },
  { n: "92%", t: "of subcontractors paid staff out of their own pocket while waiting to be paid", s: "Siteline, 2026", href: "https://www.siteline.com/blog/92-percent-of-subcontractors-floated-payroll-last-year-new-siteline-report-finds" },
  { n: "£800M", t: "of subcontractors' retention Carillion was holding when it collapsed", s: "BESA via Cooling Post, 2018", href: "https://www.coolingpost.com/uk-news/carillion-holding-800m-retentions/" },
  { n: "56", t: "days on average a subcontractor waits to be paid", s: "Billd, 2025", href: "https://www.prnewswire.com/news-releases/2025-national-subcontractor-market-report-reveals-substantial-disparity-in-profit-among-subcontractors-302429593.html" },
];

const steps = [
  { n: "01", t: "Certify", d: "The main contractor lists what every party earned this period, sub-subcontractors included. The project's independent certifier approves it." },
  { n: "02", t: "Pay once", d: "The client pays the exact total. In that same transaction the contract pays every party its own share. Nobody in the middle holds anyone else's money." },
  { n: "03", t: "Hold", d: "Each party's retention stays in the project, per party, off the main contractor's books. Defect claims are capped at that party's own retention." },
  { n: "04", t: "Release", d: "When the defects period ends, anyone can release retention. It can only go to the party it belongs to." },
];

const guarantees = [
  ["No admin key", "No owner, no pause, no upgrade. Nobody can redirect a payment."],
  ["Money goes to its payee", "A share or retention can only be paid to its party, or to the client through a settled claim."],
  ["Claims are capped", "A defect claim can reserve one party's own retention, never more and never anyone else's."],
  ["Silence favours the sub", "A claim nobody answers or rules on lapses back to the subcontractor."],
  ["Signed payments stay put", "A gasless payment is signed for one certificate on one contract and can't be reused."],
  ["The books balance", "Invariant tests make hundreds of thousands of random calls and check every unit is accounted for."],
];

function Photo({ src, alt, w, h, caption, credit, className = "" }: { src: string; alt: string; w: number; h: number; caption?: string; credit: string; className?: string }) {
  return (
    <figure className={`rf-photo ${className}`}>
      <img src={src} alt={alt} width={w} height={h} loading="lazy" decoding="async" />
      <figcaption>
        {caption && <span className="rf-cap">{caption}</span>}
        <span className="rf-credit">Photo: {credit} / Unsplash</span>
      </figcaption>
    </figure>
  );
}

function Arrow() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M1 7h11M8 3l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function Mark() {
  return (
    <svg className="mark" width="30" height="22" viewBox="0 0 30 22" aria-hidden="true">
      <rect x="0" y="0" width="30" height="4" fill="currentColor" />
      <rect x="0" y="6" width="24" height="4" fill="currentColor" />
      <rect x="0" y="12" width="30" height="4" fill="currentColor" />
      <rect x="0" y="18" width="18" height="4" fill="currentColor" />
    </svg>
  );
}

export default function Landing() {
  return (
    <div className="rf">
      <section className="rf-hero">
        <header className="rf-head">
          <Link href="/" className="rf-logo" aria-label="Ringfence home">
            <Mark />
            Ringfence
          </Link>
          <nav className="rf-links" aria-label="Sections">
            <a href="#cost">The cost</a>
            <a href="#how">How it works</a>
            <a href="#insolvency">Insolvency</a>
            <a href="#guarantees">Guarantees</a>
            <a href={REPO} target="_blank" rel="noreferrer">Docs</a>
          </nav>
          <div className="rf-head-cta">
            <Link href="/app" className="rf-btn">
              <span>Launch app</span>
              <span className="rf-btn-arrow"><Arrow /></span>
            </Link>
          </div>
        </header>

        <div className="rf-visual">
          <TierBlocks />
        </div>

        <div className="rf-hero-copy">
          <h1>
            <span>Construction money</span>
            <span>gets stuck in the chain.</span>
            <span>We pay every tier at once</span>
          </h1>
          <p className="rf-lede">
            Late payment costs US construction $437B a year. Ringfence pays the main contractor and every subcontractor below it in
            the same transaction the client pays, and keeps retention where no contractor can touch it.
          </p>
          <div className="rf-ctas">
            <Link href="/app" className="rf-btn">
              <span>Launch app</span>
              <span className="rf-btn-arrow"><Arrow /></span>
            </Link>
            <a className="rf-textlink" href={`${REPO}/blob/main/PROOF.md`} target="_blank" rel="noreferrer">
              See a live run on-chain
            </a>
          </div>
        </div>

        <footer className="rf-hero-foot">
          <p>
            A live run on Aevum testnet paid four companies their $46,000 certificate in a single transaction, two tiers deep,
            with each party&apos;s retention held in the project.
          </p>
          <ul className="rf-marks" aria-label="Built on">
            <li>QDay Aevum</li>
            <li>tUSD8</li>
            <li>EIP-3009</li>
          </ul>
        </footer>
      </section>

      <section id="cost" className="rf-section">
        <div className="rf-row-head">
          <span className="rf-index">01</span>
          <h2>The cost of waiting</h2>
          <p>
            Payment trickles down: client, main contractor, subcontractor, their subcontractor. Every link can hold it, and 5–10%
            of every payment is held back as retention on the main contractor&apos;s books.
          </p>
        </div>
        <Photo
          className="rf-band"
          src="/photos/site-worker.webp"
          alt="An electrician in a hard hat and work gloves wiring a panel on a building site"
          w={1600}
          h={686}
          caption="The electrician who did the work waits 56 days on average to be paid, if the main contractor is still solvent."
          credit="Emmanuel Ikwuegbu"
        />
        <div className="rf-metrics">
          {metrics.map((m) => (
            <a key={m.n} href={m.href} target="_blank" rel="noreferrer" className="rf-metric">
              <span className="rf-num">{m.n}</span>
              <span className="rf-metric-t">{m.t}</span>
              <span className="rf-src">{m.s}</span>
            </a>
          ))}
        </div>
      </section>

      <section id="how" className="rf-section">
        <div className="rf-row-head">
          <span className="rf-index">02</span>
          <h2>How it works</h2>
          <p>One contract on Aevum. The rules below are all there is.</p>
        </div>
        <div className="rf-how">
        <ol className="rf-steps">
          {steps.map((s) => (
            <li key={s.n}>
              <span className="rf-step-n">{s.n}</span>
              <span className="rf-step-t">{s.t}</span>
              <span className="rf-step-d">{s.d}</span>
            </li>
          ))}
        </ol>
        <Photo
          className="rf-side"
          src="/photos/site-busy.webp"
          alt="Aerial view of a busy building site with tower cranes, red formwork and many trades at work"
          w={800}
          h={1000}
          caption="One site, a dozen trades. One payment pays them all."
          credit="Gab Audiovisuel"
        />
        </div>
      </section>

      <section id="insolvency" className="rf-section">
        <div className="rf-row-head">
          <span className="rf-index">03</span>
          <h2>When the main contractor goes bust</h2>
          <p>With Ringfence the main contractor never holds a subcontractor&apos;s money, so its collapse changes nothing for them.</p>
        </div>
        <Photo
          className="rf-band"
          src="/photos/site-formwork.webp"
          alt="A construction site under a stormy sky: formwork, stacked props and scaffolding, no one working"
          w={1600}
          h={702}
          caption="When the main contractor fails, the site stops and the subcontractors queue as unsecured creditors."
          credit="Jan Huber"
        />
        <div className="rf-compare">
          <div>
            <h3>Today</h3>
            <ul>
              <li>The contractor&apos;s accounts are frozen</li>
              <li>Unpaid invoices and retention become unsecured debts</li>
              <li>Subcontractors wait years for a fraction of what they earned</li>
            </ul>
          </div>
          <div className="rf-compare-good">
            <h3>Ringfence</h3>
            <ul>
              <li>The contractor&apos;s wallet empties. It doesn&apos;t matter</li>
              <li>The client appoints a step-in contractor in one transaction</li>
              <li>Every subcontractor&apos;s retention is exactly where it was</li>
            </ul>
          </div>
        </div>
      </section>

      <section id="guarantees" className="rf-section">
        <div className="rf-row-head">
          <span className="rf-index">04</span>
          <h2>Guarantees</h2>
          <p>Enforced by the contract, tested by invariants, and visible in the app&apos;s attack lab.</p>
        </div>
        <dl className="rf-guarantees">
          {guarantees.map(([t, d]) => (
            <div key={t}>
              <dt>{t}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rf-section">
        <div className="rf-row-head">
          <span className="rf-index">05</span>
          <h2>Why now</h2>
          <p>Ring-fencing works. Running it through banks, trust deeds and auditors doesn&apos;t.</p>
        </div>
        <div className="rf-why-wrap">
        <Photo
          className="rf-side rf-side-small"
          src="/photos/site-tower.webp"
          alt="A tower under construction with a crane on top against a cloudy sky"
          w={720}
          h={900}
          credit="David Maier"
        />
        <div className="rf-why">
          <p><strong>UK, March 2026.</strong> The government announced it intends to ban cash retentions after Carillion, ISG and Buckingham.</p>
          <p><strong>UK project bank accounts</strong> paid subcontractors in 15–18 days instead of 64 and protected them when Carillion fell.</p>
          <p><strong>Queensland, 2025.</strong> Paused its project trust accounts over the cost of administering them.</p>
        </div>
        </div>
      </section>

      <section className="rf-final">
        <img className="rf-final-bg" src="/photos/site-cranes.webp" alt="" width={1800} height={900} loading="lazy" decoding="async" />
        <h2>
          Play every party.
          <br />
          See it pay in one transaction
        </h2>
        <div className="rf-ctas">
          <Link href="/app/demo" className="rf-btn">
            <span>Start the guided demo</span>
            <span className="rf-btn-arrow"><Arrow /></span>
          </Link>
          <Link className="rf-textlink" href="/app">Open the app</Link>
        </div>
        <p className="rf-final-note">No wallet needed. Every step is a real transaction on Aevum testnet.</p>
        <p className="rf-final-credit">Photo: Timur Seyfelmlyukov / Unsplash</p>
      </section>

      <footer className="rf-foot">
        <span className="rf-logo small"><Mark /> Ringfence</span>
        <span>
          Contract{" "}
          <a href={`https://explorer-test.qday.info/address/${CONTRACT}`} target="_blank" rel="noreferrer">
            {CONTRACT.slice(0, 8)}…{CONTRACT.slice(-6)}
          </a>
        </span>
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
        <span>Test tokens only. Not audited.</span>
      </footer>
    </div>
  );
}
