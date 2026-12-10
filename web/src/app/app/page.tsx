"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { pad, type Address } from "viem";
import { MAX_LOG_RANGE } from "@aevum-kit/aevum";
import { useNetwork } from "@/lib/network";
import { usePublic } from "@/lib/useProject";
import { EVENTS } from "@/lib/ringfence";
import { loadDemos, type DemoSession } from "@/lib/demo-client";

/** Projects where `who` is the client or the main contractor (both are indexed topics of ProjectCreated). */
function useMyProjects(who: Address | undefined) {
  const { net } = useNetwork();
  const client = usePublic();
  return useQuery({
    queryKey: ["mine", net.key, who],
    enabled: Boolean(who && net.ringfence),
    staleTime: 30_000,
    queryFn: async () => {
      const latest = await client.getBlockNumber();
      const recent = latest > 30_000n ? latest - 30_000n : 0n;
      const from = net.deployBlock && net.deployBlock > recent ? net.deployBlock : recent;
      const found = new Map<string, { id: bigint; name: string; role: string }>();
      for (let s = from; s <= latest; s += MAX_LOG_RANGE) {
        const e = s + MAX_LOG_RANGE - 1n > latest ? latest : s + MAX_LOG_RANGE - 1n;
        const [asOwner, asGc] = await Promise.all([
          client.getLogs({ address: net.ringfence!, event: EVENTS.ProjectCreated, args: { owner: who }, fromBlock: s, toBlock: e }),
          client.getLogs({ address: net.ringfence!, event: EVENTS.ProjectCreated, args: { contractor: who }, fromBlock: s, toBlock: e }),
        ]);
        for (const l of asOwner) found.set(String(l.args.projectId), { id: l.args.projectId!, name: l.args.name!, role: "Client" });
        for (const l of asGc) found.set(String(l.args.projectId), { id: l.args.projectId!, name: l.args.name!, role: "Main contractor" });
      }
      return [...found.values()].sort((a, b) => Number(b.id - a.id));
    },
  });
}

export default function Dashboard() {
  const router = useRouter();
  const { net } = useNetwork();
  const { address, isConnected } = useAccount();
  const [demos, setDemos] = useState<DemoSession[]>([]);
  const [open, setOpen] = useState("");
  useEffect(() => setDemos(loadDemos().filter((d) => d.network === net.key)), [net.key]);
  const mine = useMyProjects(isConnected ? address : undefined);
  void pad;

  return (
    <main className="shell">
      <section className="dash-head">
        <p className="eyebrow">Ringfence · {net.label}</p>
        <h1>Start a project</h1>
        <p className="lede">Play every party in a guided run, or set up a real project with your own wallet. Everything settles on Aevum in tUSD8.</p>
      </section>

      <section className="entry-grid">
        <Link href="/app/demo" className="entry entry-primary">
          <span className="entry-badge">Recommended · about 10 minutes · no wallet</span>
          <h2>Guided demo</h2>
          <p>
            A hospital extension with a client, a main contractor, a certifier and three subcontractors two tiers deep. Watch one
            payment pay everyone, the contractor go bust, and a defect claim get ruled. Every click is a real Aevum transaction.
          </p>
          <span className="entry-cta">Start the demo →</span>
        </Link>
        <Link href="/app/new" className="entry">
          <span className="entry-badge">Your wallet · tQDAY + tUSD8</span>
          <h2>Real project</h2>
          <p>
            Be the client: name the main contractor and an independent certifier. They add subcontractors and submit certificates
            from their own wallets. Use short periods to try the whole lifecycle today.
          </p>
          <span className="entry-cta">Create a project →</span>
        </Link>
      </section>

      <section className="grid-2">
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\d{1,10}$/.test(open.trim())) router.push(`/app/p/${open.trim()}`);
          }}
        >
          <h2>Open a project</h2>
          <p className="sub">Any project on {net.label}, by number. Viewing needs no wallet.</p>
          <div className="inline-form">
            <input value={open} onChange={(e) => setOpen(e.target.value)} placeholder="Project number, e.g. 2" inputMode="numeric" aria-label="Project number" />
            <button className="btn">Open</button>
          </div>
        </form>
        <div className="card">
          <h2>Your projects</h2>
          {!isConnected && demos.length === 0 && <p className="sub">Demo projects you start, and projects where your wallet is the client or contractor, appear here.</p>}
          <ul className="project-list">
            {demos.map((d) => (
              <li key={`d${d.projectId}`}>
                <Link href={`/app/p/${d.projectId}`}>
                  <span>Project #{d.projectId}</span>
                  <span className="chip">Demo</span>
                </Link>
              </li>
            ))}
            {mine.data?.map((p) => (
              <li key={`m${p.id}`}>
                <Link href={`/app/p/${p.id}`}>
                  <span>
                    #{String(p.id)} · {p.name}
                  </span>
                  <span className="chip">{p.role}</span>
                </Link>
              </li>
            ))}
          </ul>
          {mine.isFetching && <p className="sub">Looking for your projects on {net.label}…</p>}
        </div>
      </section>
    </main>
  );
}
