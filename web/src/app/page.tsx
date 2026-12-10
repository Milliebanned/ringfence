import Link from "next/link";

const evidence = [
  {
    big: "$437B",
    text: "a year: what late payment costs US construction, up from $299B in 2025.",
    src: "Rabbet, 2026 Construction Payments Report",
    href: "https://wrenews.com/rabbet-construction-payment-delays-437-billion-2026-report",
  },
  {
    big: "92%",
    text: "of subcontractors paid their own staff out of pocket last year while waiting to be paid.",
    src: "Siteline, State of Subcontractor Billing 2026",
    href: "https://www.siteline.com/blog/92-percent-of-subcontractors-floated-payroll-last-year-new-siteline-report-finds",
  },
  {
    big: "£800m",
    text: "of subcontractors' retention money lost when the main contractor Carillion collapsed.",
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

export default function Home() {
  return (
    <main className="shell">
      <section className="hero">
        <p className="eyebrow">Ringfence · construction payments on QDay Aevum</p>
        <h1>
          The client paid the contractor in 17 days.
          <br />
          <span className="hero-accent">The electrician who did the work is still waiting.</span>
        </h1>
        <p className="lede">
          On a building site, money flows down a chain: client → main contractor → subcontractor → sub-subcontractor. Every
          link can sit on it. And the 5–10% &ldquo;retention&rdquo; held back from each payment lives on the main contractor&apos;s
          books, so when that contractor goes bust, the subcontractors lose it.
        </p>
        <p className="lede">
          <strong>Ringfence</strong> pays every party directly, in the same transaction the client pays, and keeps retention in
          the project, where no contractor can spend it or lose it.
        </p>
        <div className="actions">
          <Link className="btn big" href="/demo">
            Try the demo, no wallet
          </Link>
          <Link className="btn ghost big" href="/new">
            Start a project with your wallet
          </Link>
        </div>
      </section>

      <section className="evidence">
        {evidence.map((e) => (
          <a key={e.big} className="stat" href={e.href} target="_blank" rel="noreferrer">
            <span className="stat-big">{e.big}</span>
            <span className="stat-text">{e.text}</span>
            <span className="stat-src">{e.src} ↗</span>
          </a>
        ))}
      </section>

      <section className="grid-2">
        <div className="card">
          <h2>Today</h2>
          <ol className="flow bad-flow">
            <li>Client pays the main contractor</li>
            <li>Contractor pays Sparks Electrical 30–60 days later</li>
            <li>Sparks pays its sub, Wireworks, later still</li>
            <li>Each holds back 5–10% retention, on its own books</li>
            <li>Contractor collapses → retention gone, subs queue as unsecured creditors</li>
          </ol>
        </div>
        <div className="card good-card">
          <h2>With Ringfence</h2>
          <ol className="flow good-flow">
            <li>Contractor submits the payment certificate; an independent certifier approves it</li>
            <li>Client pays once → <strong>every party, two tiers deep, is paid in that transaction</strong></li>
            <li>Each party&apos;s retention is held by the contract, per party</li>
            <li>Defect claims are capped at a party&apos;s own retention and lapse if nobody rules</li>
            <li>Contractor collapses → nothing changes for the subs</li>
          </ol>
        </div>
      </section>

      <section className="card info">
        <h2>Why now</h2>
        <p className="sub">
          The UK government announced in March 2026 that it intends to ban cash retentions after Carillion, ISG and Buckingham.
          Queensland paused its project trust accounts in 2025 because running them through banks, trust deeds and auditors
          cost too much. Ring-fenced project money works (UK project bank accounts paid subs in 15–18 days instead of 64, and
          they kept their money when Carillion fell); Ringfence makes the ring-fence a property of the money itself, with no
          trust deed, no auditor and no admin key.
        </p>
      </section>
    </main>
  );
}
