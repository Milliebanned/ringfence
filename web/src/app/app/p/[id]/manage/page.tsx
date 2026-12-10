"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useAccount, useWriteContract } from "wagmi";
import { isAddress, keccak256, parseUnits, toHex, type Address } from "viem";
import { useNetwork } from "@/lib/network";
import { usePublic, useProject } from "@/lib/useProject";
import { fmt, ringfenceAbi } from "@/lib/ringfence";
import { explain } from "@/lib/errors";

/** Contractor: add tier-1 packages, submit certificates. Tier-1 payee: add tier-2 packages under itself. */
export default function Manage() {
  const { id } = useParams<{ id: string }>();
  const pid = BigInt(/^\d+$/.test(id) ? id : "0");
  const { net } = useNetwork();
  const { address } = useAccount();
  const client = usePublic();
  const { writeContractAsync } = useWriteContract();
  const { data: s, refetch } = useProject(pid);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pkg, setPkg] = useState({ parent: "0", payee: "", sum: "", ret: "5", name: "" });
  const [gross, setGross] = useState<Record<number, string>>({});

  if (!s) return <main className="shell"><div className="card">Loading…</div></main>;
  const me = address?.toLowerCase();
  const isGc = s.project.contractor.toLowerCase() === me;
  const myTier1 = s.packages.filter((k) => k.tier === 1 && k.payee.toLowerCase() === me);
  const parents = [...(isGc ? [s.packages[0]] : []), ...myTier1];

  async function tx(fn: () => Promise<`0x${string}`>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      const hash = await fn();
      await client.waitForTransactionReceipt({ hash });
      setMsg(ok);
      refetch();
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy(false);
    }
  }

  const addPackage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAddress(pkg.payee)) return setMsg("Payee needs a valid address.");
    tx(
      () =>
        writeContractAsync({
          address: net.ringfence!,
          abi: ringfenceAbi,
          functionName: "addPackage",
          args: [pid, Number(pkg.parent), pkg.payee as Address, parseUnits(pkg.sum || "0", 6), Math.round(Number(pkg.ret) * 100), pkg.name || "Package"],
        }),
      "Package added.",
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = Object.entries(gross)
      .filter(([, v]) => v && Number(v) > 0)
      .map(([k, v]) => ({ packageId: Number(k), gross: parseUnits(v, 6) }));
    if (!lines.length) return setMsg("Enter at least one amount.");
    tx(
      () =>
        writeContractAsync({
          address: net.ringfence!,
          abi: ringfenceAbi,
          functionName: "submitCertificate",
          args: [pid, lines, keccak256(toHex(`certificate ${Date.now()}`))],
        }),
      "Certificate submitted. The certifier can now approve it on the project page.",
    );
  };

  return (
    <main className="shell">
      <section className="page-head">
        <div>
          <p className="eyebrow">Project #{id} · manage</p>
          <h1>{s.project.name}</h1>
          <p className="lede"><Link href={`/app/p/${id}`}>← Back to the project</Link></p>
        </div>
      </section>
      {!isGc && !myTier1.length && <div className="card">Connect the main contractor&apos;s wallet, or a tier-1 subcontractor&apos;s, to manage this project.</div>}
      {parents.length > 0 && s.project.completedAt === 0n && (
        <form className="card form" onSubmit={addPackage}>
          <h2>Add a subcontract package</h2>
          <label>
            Under
            <select value={pkg.parent} onChange={(e) => setPkg({ ...pkg, parent: e.target.value })}>
              {parents.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.id === 0 ? "Main contractor (adds a tier-1 sub)" : `${k.name} (adds a tier-2 sub)`}
                </option>
              ))}
            </select>
          </label>
          <label>Name<input value={pkg.name} onChange={(e) => setPkg({ ...pkg, name: e.target.value })} placeholder="Sparks Electrical" /></label>
          <label>Payee address<input value={pkg.payee} onChange={(e) => setPkg({ ...pkg, payee: e.target.value })} placeholder="0x…" /></label>
          <div className="form-row">
            <label>Contract sum (tUSD8)<input value={pkg.sum} onChange={(e) => setPkg({ ...pkg, sum: e.target.value })} inputMode="decimal" /></label>
            <label>Retention (%)<input value={pkg.ret} onChange={(e) => setPkg({ ...pkg, ret: e.target.value })} inputMode="decimal" /></label>
          </div>
          <div className="actions"><button className="btn" disabled={busy}>Add package</button></div>
        </form>
      )}
      {isGc && s.project.completedAt === 0n && (
        <form className="card form" onSubmit={submit}>
          <h2>Submit a payment certificate</h2>
          <p className="sub">Enter what each package earned this period. A tier-1 line includes its tier-2 subs&apos; work; their share is carved out automatically.</p>
          {s.packages.map((k) => (
            <label key={k.id} className={`indent t${k.tier}`}>
              {k.name} <span className="faint">(left: {fmt(k.contractSum - k.certified)} tUSD8)</span>
              <input value={gross[k.id] ?? ""} onChange={(e) => setGross({ ...gross, [k.id]: e.target.value })} inputMode="decimal" placeholder="0" />
            </label>
          ))}
          <div className="actions"><button className="btn" disabled={busy}>Submit certificate</button></div>
        </form>
      )}
      {msg && <div className="card" role="status">{msg}</div>}
    </main>
  );
}
