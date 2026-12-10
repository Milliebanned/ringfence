"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAccount, useWriteContract } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { decodeEventLog, isAddress, parseUnits, type Address } from "viem";
import { useNetwork } from "@/lib/network";
import { usePublic } from "@/lib/useProject";
import { ringfenceAbi } from "@/lib/ringfence";
import { explain } from "@/lib/errors";

export default function NewProject() {
  const router = useRouter();
  const { net } = useNetwork();
  const { isConnected } = useAccount();
  const client = usePublic();
  const { writeContractAsync } = useWriteContract();
  const [f, setF] = useState({
    name: "",
    contractor: "",
    certifier: "",
    sum: "1",
    retention: "5",
    defectsDays: "0.01",
    windowDays: "0.01",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!net.ringfence) return setError(`Ringfence isn't deployed on ${net.label}.`);
    if (!isAddress(f.contractor) || !isAddress(f.certifier)) return setError("Contractor and certifier need valid addresses.");
    const bps = Math.round(Number(f.retention) * 100);
    if (!(bps >= 0 && bps <= 1000)) return setError("Retention must be between 0% and 10%.");
    const secs = (d: string) => BigInt(Math.max(1, Math.round(Number(d) * 86400)));
    setBusy(true);
    try {
      const hash = await writeContractAsync({
        address: net.ringfence,
        abi: ringfenceAbi,
        functionName: "createProject",
        args: [f.name || "Untitled project", f.contractor as Address, f.certifier as Address, parseUnits(f.sum, 6), bps, secs(f.defectsDays), secs(f.windowDays)],
      });
      const receipt = await client.waitForTransactionReceipt({ hash });
      for (const l of receipt.logs) {
        try {
          const d = decodeEventLog({ abi: ringfenceAbi, data: l.data, topics: l.topics });
          if (d.eventName === "ProjectCreated") return router.push(`/app/p/${(d.args as { projectId: bigint }).projectId}`);
        } catch {
          // other logs
        }
      }
      setError("Created, but couldn't find the project id in the receipt.");
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <section className="page-head">
        <div>
          <p className="eyebrow">Wallet mode · {net.label}</p>
          <h1>Start a real project</h1>
          <p className="lede">
            You are the client (owner). You&apos;ll need tQDAY for gas and tUSD8 to pay certificates: claim both from the QDay
            faucets. The contractor then adds subcontractors and submits certificates from their own wallet.
          </p>
        </div>
      </section>
      {!isConnected ? (
        <section className="card">
          <h2>Connect the client&apos;s wallet</h2>
          <p className="sub">No wallet? The guided demo plays every party for you.</p>
          <div className="actions">
            <ConnectButton />
            <a className="btn ghost" href="/app/demo">Try the demo instead</a>
          </div>
        </section>
      ) : (
        <form className="card form" onSubmit={create}>
          <label>
            Project name
            <input value={f.name} onChange={set("name")} placeholder="Riverside Clinic, Block B" maxLength={80} />
          </label>
          <label>
            Main contractor&apos;s address
            <input value={f.contractor} onChange={set("contractor")} placeholder="0x…" required />
          </label>
          <label>
            Independent certifier&apos;s address
            <input value={f.certifier} onChange={set("certifier")} placeholder="0x… (quantity surveyor / contract administrator)" required />
          </label>
          <div className="form-row">
            <label>
              Contractor&apos;s own work (tUSD8)
              <input value={f.sum} onChange={set("sum")} inputMode="decimal" />
            </label>
            <label>
              Retention on the contractor (%)
              <input value={f.retention} onChange={set("retention")} inputMode="decimal" />
            </label>
          </div>
          <div className="form-row">
            <label>
              Defects period (days)
              <input value={f.defectsDays} onChange={set("defectsDays")} inputMode="decimal" />
            </label>
            <label>
              Claim response window (days)
              <input value={f.windowDays} onChange={set("windowDays")} inputMode="decimal" />
            </label>
          </div>
          <p className="sub">Short periods (0.01 days ≈ 15 minutes) let you try the whole lifecycle today.</p>
          <div className="actions">
            <button className="btn" disabled={busy}>{busy ? "Confirm in wallet…" : "Create project"}</button>
          </div>
          {error && <p className="bad-text" role="alert">{error}</p>}
        </form>
      )}
    </main>
  );
}
