import Link from "next/link";

export const metadata = { title: "How it works" };

export default function How() {
  return (
    <main className="shell">
      <section className="page-head">
        <div>
          <p className="eyebrow">How it works</p>
          <h1>Six rules, enforced by one contract on Aevum</h1>
          <p className="lede">Ringfence has no owner, no admin key, no pause and no upgrade. These rules are all there is.</p>
        </div>
      </section>
      <div className="prose">
        <h2>1. The project is a tree of contracts</h2>
        <p>
          The client creates a project naming the main contractor and an independent certifier (the quantity surveyor or contract
          administrator a real project already has). The main contractor adds tier-1 subcontractors; each tier-1 subcontractor adds
          its own tier-2 subcontractors. A child&apos;s contract sum can never exceed its parent&apos;s.
        </p>

        <h2>2. One certificate, every party paid in the same transaction</h2>
        <p>
          Each period the contractor submits a payment certificate: what each package earned, including the tier-2 work inside its
          tier-1 parent. The certifier approves it. When the client pays the exact total, the contract splits it in that same
          transaction:
        </p>
        <pre>{`Certificate #1                         client pays $46,000
  Halden (main contractor)   4,000  → paid 3,800   held 200
  Sparks (tier 1)           30,000  → own share 20,000 (30,000 − Wireworks 10,000)
                                     → paid 19,000  held 1,000
    ↳ Wireworks (tier 2)    10,000  → paid 9,700   held 300
  Coldline (tier 1)         12,000  → paid 11,400  held 600
                                                    ────────
  paid out 43,900 + ring-fenced 2,100 = 46,000 exactly`}</pre>
        <p>Nobody in the middle ever holds someone else&apos;s money, so nobody can pay late or spend it.</p>

        <h2>3. Retention stays in the project, per party</h2>
        <p>
          Each party&apos;s retention (0–10%) is held by the contract under that party&apos;s package. It is not on the main
          contractor&apos;s balance sheet. If the main contractor collapses, the client appoints a step-in contractor; the
          subcontractors&apos; retention doesn&apos;t move, and the old contractor keeps the retention it already earned.
        </p>

        <h2>4. Defect claims are capped and can&apos;t freeze money forever</h2>
        <p>
          After the certifier certifies practical completion, a defects period runs. The client can claim against one party&apos;s
          retention, never more than that party&apos;s unreserved retention. The party accepts or disputes; the certifier rules
          on disputes. A claim nobody acts on within the response window lapses back to the subcontractor.
        </p>

        <h2>5. Release is automatic and can only go one way</h2>
        <p>When the defects period ends, anyone can trigger the release. The money can only go to that package&apos;s own payee.</p>

        <h2>6. The books always balance</h2>
        <p>
          The contract&apos;s tUSD8 balance always equals the retention it holds. That is checked by invariant tests that make
          hundreds of thousands of random calls, including a stranger trying every money-moving function.
        </p>

        <h2>Who can do what</h2>
        <pre>{`client       create project · pay approved certificates · replace contractor · raise defect claims
contractor   add tier-1 packages · submit / withdraw certificates
tier-1 sub   add tier-2 packages under itself · accept / dispute claims against itself
certifier    approve / reject certificates · certify completion · rule on disputed claims
anyone       release retention after the defects period · lapse ignored claims`}</pre>

        <h2>Paying without gas</h2>
        <p>
          The client can also fund a certificate by signing an EIP-3009 authorization with tUSD8; anyone can submit it. The
          signature is bound to that one certificate, so it can&apos;t be replayed or redirected.
        </p>
        <p>
          <Link className="btn" href="/demo">Try it now, no wallet</Link>
        </p>
      </div>
    </main>
  );
}
