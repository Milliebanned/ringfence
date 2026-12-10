import Link from "next/link";
import { PaymentTree } from "@/components/landing/PaymentTree";
import "./landing.css";

const REPO = "https://github.com/Milliebanned/ringfence";
const CONTRACT = "0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211";

const stats = [
  {
    big: "$437B",
    text: "a year: what late payment costs US construction.",
    src: "Rabbet, 2026",
    href: "https://wrenews.com/rabbet-construction-payment-delays-437-billion-2026-report",
  },
  {
    big: "92%",
    text: "of subcontractors paid their staff out of their own pocket last year while waiting to be paid.",
    src: "Siteline, 2026",
    href: "https://www.siteline.com/blog/92-percent-of-subcontractors-floated-payroll-last-year-new-siteline-report-finds",
  },
  {
    big: "£800m",
    text: "of subcontractors' retention gone when one main contractor, Carillion, collapsed.",
    src: "Pinsent Masons",
    href: "https://www.pinsentmasons.com/out-law/analysis/abolition-retentions-uk-construction-unintended-consequences",
  },
  {
    big: "1 in 5",
    text: "subcontractors wait six months or more for their final payment and retention.",
    src: "Siteline, 2026",
    href: "https://www.siteline.com/blog/92-percent-of-subcontractors-floated-payroll-last-year-new-siteline-report-finds",
  },
];

const guarantees = [
  { t: "No admin key", d: "No owner, no pause, no upgrade. Nobody, including us, can redirect a payment." },
  { t: "Money only goes to its payee", d: "A party's share and retention can only ever be paid to that party, or to the client through a settled claim." },
  { t: "Claims are capped", d: "A defect claim can reserve one party's own retention, never more, and never anyone else's." },
  { t: "Silence favours the sub", d: "A claim nobody answers or rules on lapses back to the subcontractor. Nothing is frozen forever." },
  { t: "Signatures can't be replayed", d: "Gasless payments are signed for one certificate on one contract. They can't be reused or redirected." },
  { t: "The books always balance", d: "Proved by invariant tests: hundreds of thousands of random calls, including a stranger attacking every function." },
];

export default function Landing() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap">
          <Link href="/" className="lp-brand" aria-label="Ringfence home">
            <span className="lp-mark" aria-hidden="true" />
            Ringfence
          </Link>
          <nav aria-label="Sections">
            <a href="#problem">Problem</a>
            <a href="#how">How it works</a>
            <a href="#insolvency">Insolvency</a>
            <a href="#trust">Guarantees</a>
            <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
          </nav>
          <Link href="/app" className="lp-btn lp-btn-sm">
            Launch app
          </Link>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-wrap lp-hero-grid">
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">
              <span className="live-dot" aria-hidden="true" /> Live on QDay Aevum testnet
            </p>
            <h1>
              Get paid <em>the moment</em> the client pays.
            </h1>
            <p className="lp-lede">
              Ringfence pays every party on a building project, from the main contractor to its subcontractors&apos; own
              subcontractors, <strong>in the same transaction the client pays</strong>. Retention stays ring-fenced in the project,
              where no contractor can sit on it, spend it or lose it.
            </p>
            <div className="lp-ctas">
              <Link href="/app" className="lp-btn">
                Launch app <span aria-hidden="true">→</span>
              </Link>
              <a href={`${REPO}/blob/main/PROOF.md`} target="_blank" rel="noreferrer" className="lp-btn lp-btn-ghost">
                See a live run on-chain
              </a>
            </div>
            <p className="lp-note">The guided demo needs no wallet. Every click is a real transaction.</p>
          </div>
          <div className="lp-hero-art">
            <PaymentTree />
          </div>
        </div>
      </section>

      <section className="lp-proof" aria-label="Proof points">
        <div className="lp-wrap lp-proof-row">
          <span><strong>Live</strong> on Aevum testnet</span>
          <span><strong>48</strong> unit &amp; fuzz tests</span>
          <span><strong>128,000</strong> random attack calls per run</span>
          <span><strong>0</strong> admin keys</span>
          <span>Paid in <strong>tUSD8</strong></span>
        </div>
      </section>

      <section id="problem" className="lp-section">
        <div className="lp-wrap">
          <p className="lp-kicker">The problem</p>
          <h2>
            Money falls through <em>the chain.</em>
          </h2>
          <p className="lp-section-lede">
            On a building site, payment trickles down: client → main contractor → subcontractor → their subcontractor. Every
            link can hold it. And 5–10% of every payment is held back as retention, on the main contractor&apos;s books.
          </p>
          <div className="lp-stats">
            {stats.map((s) => (
              <a key={s.big} className="lp-stat" href={s.href} target="_blank" rel="noreferrer">
                <span className="lp-stat-big">{s.big}</span>
                <span className="lp-stat-text">{s.text}</span>
                <span className="lp-stat-src">{s.src} ↗</span>
              </a>
            ))}
          </div>

          <div className="lp-race" aria-label="Days until the electrician is paid">
            <div className="lp-race-row">
              <span className="lp-race-label">Today</span>
              <div className="lp-race-track">
                <span className="lp-race-bar bad" style={{ width: "100%" }} />
              </div>
              <span className="lp-race-val">51–96 days</span>
            </div>
            <div className="lp-race-row">
              <span className="lp-race-label">Ringfence</span>
              <div className="lp-race-track">
                <span className="lp-race-bar good" style={{ width: "2.5%" }} />
              </div>
              <span className="lp-race-val good-text">same transaction</span>
            </div>
            <p className="lp-race-foot">Days from pay application until a subcontractor is paid. Billd 2025; Siteline 2026.</p>
          </div>
        </div>
      </section>

      <section id="how" className="lp-section lp-section-alt">
        <div className="lp-wrap">
          <p className="lp-kicker">How it works</p>
          <h2>
            Three steps. <em>One</em> payment.
          </h2>
          <div className="lp-steps">
            <article className="lp-step">
              <span className="lp-step-n">01</span>
              <h3>Certify</h3>
              <p>
                The main contractor lists what every party earned this period, sub-subcontractors included. An independent certifier,
                the quantity surveyor every project already has, approves it.
              </p>
            </article>
            <article className="lp-step">
              <span className="lp-step-n">02</span>
              <h3>Pay once</h3>
              <p>
                The client pays the exact total. In that same transaction the contract pays each party its own share directly:
                nobody in the middle ever holds anyone else&apos;s money.
              </p>
            </article>
            <article className="lp-step">
              <span className="lp-step-n">03</span>
              <h3>Release</h3>
              <p>
                Each party&apos;s retention is held per party in the project. Capped defect claims are ruled by the certifier.
                When the defects period ends, retention goes back to its owner.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section id="insolvency" className="lp-section">
        <div className="lp-wrap lp-split">
          <div>
            <p className="lp-kicker">The test that matters</p>
            <h2>
              The contractor goes bust. <em>Nothing happens.</em>
            </h2>
            <p className="lp-section-lede">
              When Carillion collapsed, subcontractors queued as unsecured creditors for money they had already earned. With
              Ringfence, the main contractor never holds a subcontractor&apos;s money in the first place.
            </p>
          </div>
          <div className="lp-compare">
            <div className="lp-compare-col bad">
              <h3>Today</h3>
              <ul>
                <li>Contractor&apos;s accounts frozen</li>
                <li>Unpaid invoices and retention become unsecured debts</li>
                <li>Subs wait years for pennies on the pound</li>
              </ul>
            </div>
            <div className="lp-compare-col good">
              <h3>Ringfence</h3>
              <ul>
                <li>Contractor&apos;s wallet empties: irrelevant</li>
                <li>Client appoints a step-in contractor in one transaction</li>
                <li>Every sub&apos;s retention is exactly where it was</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="trust" className="lp-section lp-section-alt">
        <div className="lp-wrap">
          <p className="lp-kicker">Guarantees</p>
          <h2>
            Rules enforced by code, <em>not by trust.</em>
          </h2>
          <div className="lp-guarantees">
            {guarantees.map((g) => (
              <article key={g.t} className="lp-guarantee">
                <span className="lp-check" aria-hidden="true">✓</span>
                <div>
                  <h3>{g.t}</h3>
                  <p>{g.d}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section">
        <div className="lp-wrap lp-split">
          <div>
            <p className="lp-kicker">Why now</p>
            <h2>
              Ring-fencing works. <em>Running it by hand doesn&apos;t.</em>
            </h2>
          </div>
          <div className="lp-why">
            <p>
              <strong>UK, March 2026:</strong> the government announced it intends to ban cash retentions after Carillion, ISG and
              Buckingham, and admits defects security needs a replacement.
            </p>
            <p>
              <strong>UK project bank accounts</strong> paid subcontractors in 15–18 days instead of 64, and protected them when
              Carillion fell. They need trust deeds, banks and auditors.
            </p>
            <p>
              <strong>Queensland, 2025:</strong> paused its project trust accounts because of the admin burden.
            </p>
            <p className="lp-why-punch">Ringfence makes the ring-fence a property of the money itself.</p>
          </div>
        </div>
      </section>

      <section className="lp-final">
        <div className="lp-wrap">
          <h2>
            See it work in <span className="lp-big">three minutes</span>
          </h2>
          <p>Play the client, the contractor, the certifier and three subcontractors. No wallet needed.</p>
          <div className="lp-ctas center">
            <Link href="/app/demo" className="lp-btn">
              Start the guided demo <span aria-hidden="true">→</span>
            </Link>
            <Link href="/app" className="lp-btn lp-btn-ghost">
              Launch app
            </Link>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-row">
          <span className="lp-brand small">
            <span className="lp-mark" aria-hidden="true" /> Ringfence
          </span>
          <span>
            Contract on Aevum testnet:{" "}
            <a href={`https://explorer-test.qday.info/address/${CONTRACT}`} target="_blank" rel="noreferrer" className="mono">
              {CONTRACT.slice(0, 8)}…{CONTRACT.slice(-6)}
            </a>
          </span>
          <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
          <span className="lp-muted">Test tokens only · not audited</span>
        </div>
      </footer>
    </div>
  );
}
