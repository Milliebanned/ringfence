"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import { useNetwork } from "@/lib/network";
import { demoAct, loadDemos, saveDemo, type DemoSession } from "@/lib/demo-client";

/** Abort the setup if Aevum sends nothing for this long (a normal round confirms in 5–40 s). */
const QUIET_MS = 75_000;

const CAST = [
  { name: "Riverside Health Trust", role: "Client", note: "pays each approved certificate" },
  { name: "Halden Construction", role: "Main contractor", note: "submits certificates, then goes bust" },
  { name: "Mara Okafor, QS", role: "Independent certifier", note: "approves, rules on disputes" },
  { name: "Sparks Electrical", role: "Tier 1", note: "$100,000 contract, 5% retention" },
  { name: "Wireworks Ltd", role: "Tier 2, under Sparks", note: "$40,000 contract, 3% retention" },
  { name: "Coldline HVAC", role: "Tier 1", note: "$60,000 contract, 5% retention" },
];

const STORY = [
  ["Certify", "Halden submits a $46,000 certificate; the certifier approves it."],
  ["Pay once", "The client pays once. All four parties, tier 2 included, are paid in that transaction."],
  ["Go bust", "Halden collapses. Northgate steps in. Nobody's retention moves."],
  ["Dispute", "A defect claim against Sparks is disputed and ruled on, capped at Sparks' own retention."],
  ["Release", "The defects period ends; every party gets its retention back."],
];

type Row = { kind: "round"; label: string } | { kind: "tx"; label: string; hash: Hex };

export default function DemoPage() {
  const router = useRouter();
  const { net } = useNetwork();
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previous, setPrevious] = useState<DemoSession[]>([]);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => setPrevious(loadDemos().filter((d) => d.network === net.key)), [net.key]);
  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [busy]);

  async function start() {
    setBusy(true);
    setRows([]);
    setError(null);
    // Starting over: hand back what this browser's unfinished demos paid out, so the shared treasury lasts.
    for (const d of loadDemos().filter((x) => x.network === net.key).slice(0, 3)) {
      demoAct(d, { type: "abandon" }).catch(() => {});
    }
    // If Aevum goes quiet for too long, stop waiting and say so, rather than spin forever.
    const ctrl = new AbortController();
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(quiet);
      quiet = setTimeout(() => ctrl.abort(), QUIET_MS);
    };
    try {
      arm();
      const r = await fetch("/api/demo/start", { method: "POST", signal: ctrl.signal });
      if (!r.body) throw new Error(`Request failed (${r.status})`);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        arm();
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          const e = JSON.parse(line);
          if (e.type === "round") setRows((x) => [...x, { kind: "round", label: e.label }]);
          if (e.type === "tx") setRows((x) => [...x, { kind: "tx", label: e.label, hash: e.hash }]);
          if (e.type === "error") throw new Error(e.error);
          if (e.type === "done") {
            clearTimeout(quiet);
            const d: DemoSession = { ...e.result, network: net.key };
            saveDemo(d);
            router.push(`/app/p/${d.projectId}`);
            return;
          }
        }
      }
      throw new Error("The setup stopped before finishing. Please try again.");
    } catch (e) {
      clearTimeout(quiet);
      setError(
        ctrl.signal.aborted
          ? `Aevum testnet hasn't answered for ${QUIET_MS / 1000} seconds. The public RPC is slow right now; please press Start again.`
          : e instanceof Error
            ? e.message
            : String(e),
      );
      setBusy(false);
    }
  }

  const explorer = net.chain.blockExplorers?.default.url;

  return (
    <main className="shell">
      <section className="dash-head">
        <p className="eyebrow">Guided demo · no wallet · {net.label}</p>
        <h1>Run a hospital extension, start to finish</h1>
        <p className="lede">
          You play every party. Each button you press sends a real transaction to {net.label}; the page shows the money moving
          and links every step to the block explorer. The key moment, one payment paying four companies, is step 3, a few minutes
          in. The whole story, including a two-minute defects period, takes about ten minutes.
        </p>
      </section>

      <section className="demo-grid">
        <div className="card">
          <h2>The cast</h2>
          <ul className="cast">
            {CAST.map((c) => (
              <li key={c.name}>
                <strong>{c.name}</strong>
                <span className="chip">{c.role}</span>
                <span className="faint">{c.note}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>The story</h2>
          <ol className="story-steps">
            {STORY.map(([t, d], i) => (
              <li key={t}>
                <span className="story-n">{i + 1}</span>
                <div>
                  <strong>{t}</strong>
                  <p>{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="card launch">
        <div className="guide-head">
          <div>
            <h2>{busy ? "Building your project on chain…" : "Ready when you are"}</h2>
            <p className="sub">
              Setup sends six transactions in four rounds (about a minute on Aevum). Demo amounts are scaled 1 : 1,000,000, so
              $46,000 is 0.046 tUSD8.
            </p>
          </div>
          <button className="btn big" onClick={start} disabled={busy}>
            {busy ? `Working… ${elapsed}s` : "Start a new demo project"}
          </button>
        </div>
        {rows.length > 0 && (
          <ol className="buildlog" aria-live="polite">
            {rows.map((r, i) =>
              r.kind === "round" ? (
                <li key={i} className="round">
                  {r.label}
                </li>
              ) : (
                <li key={i} className="tx">
                  <span className="tick" aria-hidden="true">✓</span>
                  <span>{r.label}</span>
                  {explorer ? (
                    <a className="mono" href={`${explorer}/tx/${r.hash}`} target="_blank" rel="noreferrer">
                      {r.hash.slice(0, 10)}… ↗
                    </a>
                  ) : (
                    <span className="mono faint">{r.hash.slice(0, 10)}…</span>
                  )}
                </li>
              ),
            )}
          </ol>
        )}
        {error && (
          <p className="bad-text" role="alert">
            {error}
          </p>
        )}
      </section>

      {previous.length > 0 && (
        <section className="card">
          <h2>Your earlier demo projects</h2>
          <ul className="project-list">
            {previous.map((d) => (
              <li key={d.projectId}>
                <Link href={`/app/p/${d.projectId}`}>
                  <span>Project #{d.projectId}</span>
                  <span className="chip">Continue</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
