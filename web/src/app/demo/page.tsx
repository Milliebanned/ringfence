"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNetwork } from "@/lib/network";
import { loadDemos, saveDemo, type DemoSession } from "@/lib/demo-client";

const SETUP = [
  "Round 1 · gas for the 7 demo parties + test tUSD8 for the client",
  "Round 2 · client creates the project and lets Ringfence collect certificates",
  "Round 3 · Halden adds Sparks Electrical and Coldline HVAC (tier 1)",
  "Round 4 · Sparks adds Wireworks under itself (tier 2)",
];

export default function DemoPage() {
  const router = useRouter();
  const { net } = useNetwork();
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previous, setPrevious] = useState<DemoSession[]>([]);
  useEffect(() => setPrevious(loadDemos().filter((d) => d.network === net.key)), [net.key]);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setTick((x) => Math.min(x + 1, SETUP.length - 1)), 12_000);
    return () => clearInterval(t);
  }, [busy]);

  async function start() {
    setBusy(true);
    setTick(0);
    setError(null);
    try {
      const r = await fetch("/api/demo/start", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
      const d: DemoSession = { ...j, network: net.key };
      saveDemo(d);
      router.push(`/p/${d.projectId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <section className="page-head">
        <div>
          <p className="eyebrow">Guided demo · no wallet needed</p>
          <h1>Run a construction project in three minutes</h1>
          <p className="lede">
            You&apos;ll play every party on a hospital extension: the client, the main contractor, an independent certifier,
            and three subcontractors two tiers deep. Every click is a real transaction on {net.label}.
          </p>
        </div>
      </section>
      <section className="card">
        <h2>What happens</h2>
        <ol className="story">
          <li>The contractor submits a $46,000 payment certificate; the certifier approves it.</li>
          <li>The client pays once, and <strong>all four parties are paid in that same transaction</strong>, including the tier-2 sub.</li>
          <li>The main contractor <strong>goes bust</strong>. The subcontractors&apos; retention doesn&apos;t move.</li>
          <li>A defect claim is disputed and ruled on, then retention is released when the defects period ends.</li>
        </ol>
        <p className="sub">
          Demo amounts are scaled 1 : 1,000,000 so the testnet faucet can fund many runs: $46,000 is 0.046 tUSD8 on chain.
          Setup takes about a minute: seven real transactions in four rounds.
        </p>
        <div className="actions">
          <button className="btn big" onClick={start} disabled={busy}>
            {busy ? "Setting up on chain…" : "Start a new demo project"}
          </button>
        </div>
        {busy && (
          <ol className="setup-progress">
            {SETUP.map((s, i) => (
              <li key={s} className={i < tick ? "done" : i === tick ? "now" : ""}>{s}</li>
            ))}
          </ol>
        )}
        {error && <p className="bad-text" role="alert">{error}</p>}
      </section>
      {previous.length > 0 && (
        <section className="card">
          <h2>Your earlier demo projects</h2>
          <ul>
            {previous.map((d) => (
              <li key={d.projectId}>
                <a href={`/p/${d.projectId}`}>Project #{d.projectId}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
