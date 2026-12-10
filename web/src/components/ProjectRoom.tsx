"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAccount, useSignTypedData, useWriteContract } from "wagmi";
import { isAddress, keccak256, maxUint256, parseUnits, toHex, type Address, type Hex } from "viem";
import { erc20Abi } from "@aevum-kit/aevum";
import { useNetwork } from "@/lib/network";
import { usePublic, useProject, useTimeline, type TimelineItem } from "@/lib/useProject";
import {
  dollars,
  duration,
  fmt,
  pct,
  phaseOf,
  retentionReleasableAt,
  ringfenceAbi,
  rolesOf,
  short,
  TUSD8,
  type Certificate,
  type Claim,
  type Package,
  type ProjectState,
} from "@/lib/ringfence";
import { demoAct, demoFor, nameOf, PERSONA_INFO, PERSONA_ORDER, type DemoSession, type Persona } from "@/lib/demo-client";
import { explain } from "@/lib/errors";

// ───────────── helpers ─────────────

function useMoney(demo: boolean) {
  return (v: bigint) => (demo ? dollars(v) : `${fmt(v)} tUSD8`);
}

/** Demo projects are recognisable by name, so anyone opening one (a judge, a shared link) sees dollars and company names. */
export function isDemoProject(name: string): boolean {
  return /\(demo\)$/.test(name) || name === "Riverside Clinic, Block B";
}

type Namer = (a: string) => string | undefined;
const NameCtx = createContext<Namer>(() => undefined);

/** Names for every address on the project, from on-chain state (and the demo cast, for demo projects). */
function makeNamer(s: ProjectState, demoProject: boolean, demo?: DemoSession): Namer {
  const m = new Map<string, string>();
  const put = (a: string, n: string) => m.set(a.toLowerCase(), n);
  put(s.project.owner, demoProject ? PERSONA_INFO.owner.name : "Client");
  put(s.project.certifier, demoProject ? PERSONA_INFO.certifier.name : "Certifier");
  for (const k of s.packages) put(k.payee, k.id === 0 ? (demoProject ? PERSONA_INFO.contractor.name : "Main contractor") : k.name);
  if (s.project.contractor.toLowerCase() !== s.packages[0]?.payee.toLowerCase()) {
    put(s.project.contractor, demoProject ? PERSONA_INFO.stepin.name : "Step-in contractor");
  }
  return (a: string) => nameOf(demo, a) ?? m.get(a.toLowerCase());
}

function Tx({ hash, label }: { hash: Hex; label?: string }) {
  const { net } = useNetwork();
  if (!net.hasExplorer) return <span className="mono faint">{label ?? short(hash)}</span>;
  return (
    <a className="mono" href={`${net.chain.blockExplorers?.default.url}/tx/${hash}`} target="_blank" rel="noreferrer">
      {label ?? short(hash)} ↗
    </a>
  );
}

function Addr({ a }: { a: Address; demo?: DemoSession }) {
  const { net } = useNetwork();
  const name = useContext(NameCtx)(a);
  const text = name ? `${name}` : short(a);
  if (!net.hasExplorer) return <span title={a}>{text}</span>;
  return (
    <a href={`${net.chain.blockExplorers?.default.url}/address/${a}`} target="_blank" rel="noreferrer" title={a}>
      {text}
    </a>
  );
}

// ───────────── action plumbing (demo API or wallet) ─────────────

type Action =
  | { type: "submit"; period: 1 | 2 }
  | { type: "approve"; certId: number }
  | { type: "reject"; certId: number }
  | { type: "fund"; certId: number }
  | { type: "bust" }
  | { type: "complete" }
  | { type: "raise"; packageId: number; amount: string }
  | { type: "accept"; claimId: number }
  | { type: "dispute"; claimId: number }
  | { type: "resolve"; claimId: number; award: string }
  | { type: "lapse"; claimId: number }
  | { type: "release"; packageId: number }
  | { type: "sweep" };

interface Runner {
  busy: string | null;
  error: string | null;
  last: Hex[];
  run: (key: string, fn: () => Promise<Hex[]>) => Promise<void>;
}

function useRunner(onDone: () => void): Runner {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<Hex[]>([]);
  return {
    busy,
    error,
    last,
    run: async (key, fn) => {
      setBusy(key);
      setError(null);
      try {
        const hashes = await fn();
        setLast(hashes);
        onDone();
      } catch (e) {
        setError(explain(e));
      } finally {
        setBusy(null);
      }
    },
  };
}

// ───────────── the story guide (demo) ─────────────

interface Step {
  n: number;
  actor: Persona;
  title: string;
  why: string;
  action?: Action;
  waitUntil?: bigint;
  done?: boolean;
}

function nextStep(s: ProjectState, d: DemoSession): Step {
  const certs = s.certificates;
  const c1 = certs[0];
  const c2 = certs.find((c) => c.id >= 2 && c.status !== "Rejected" && c.status !== "Withdrawn");
  const busted = s.project.contractor.toLowerCase() === d.personas.stepin.toLowerCase();
  const claim = s.claims[s.claims.length - 1];
  const releasable = s.packages.filter((k) => k.retentionHeld - k.reserved > 0n);
  const at = retentionReleasableAt(s.project);

  if (!c1) {
    return {
      n: 1,
      actor: "contractor",
      title: "Halden submits payment certificate #1: $46,000",
      why: "It lists what every party earned this month, down to Wireworks, the tier-2 sub working for Sparks.",
      action: { type: "submit", period: 1 },
    };
  }
  if (c1.status === "Submitted")
    return {
      n: 2,
      actor: "certifier",
      title: "The certifier approves certificate #1",
      why: "An independent quantity surveyor checks the valuation, as on any real project.",
      action: { type: "approve", certId: 1 },
    };
  if (c1.status === "Approved")
    return {
      n: 3,
      actor: "owner",
      title: "The client pays $46,000, and everyone is paid in that one transaction",
      why: "Today Halden would get this money and pay Sparks 30–60 days later, and Sparks would pay Wireworks later still. Here nobody in the middle touches it.",
      action: { type: "fund", certId: 1 },
    };
  if (!busted)
    return {
      n: 4,
      actor: "contractor",
      title: "Halden goes bust",
      why: "Its wallet is emptied to creditors and the client brings in Northgate. Watch the subcontractors' retention: it doesn't move, because Halden never held it.",
      action: { type: "bust" },
    };
  if (!c2)
    return {
      n: 5,
      actor: "stepin",
      title: "Northgate submits certificate #2: $52,000",
      why: "The step-in contractor carries on. The same subcontractors are paid directly, with their history intact.",
      action: { type: "submit", period: 2 },
    };
  if (c2.status === "Submitted")
    return { n: 6, actor: "certifier", title: `The certifier approves certificate #${c2.id}`, why: "Same checks, new contractor.", action: { type: "approve", certId: c2.id } };
  if (c2.status === "Approved")
    return {
      n: 7,
      actor: "owner",
      title: "The client pays $52,000: four parties paid again in one transaction",
      why: "Retention keeps building up inside the project, per package.",
      action: { type: "fund", certId: c2.id },
    };
  if (s.project.completedAt === 0n)
    return {
      n: 8,
      actor: "certifier",
      title: "The certifier certifies practical completion",
      why: "The defects period starts (2 minutes in this demo; usually 6–12 months). Retention is released when it ends.",
      action: { type: "complete" },
    };
  const sparksFree = s.packages[1] ? s.packages[1].retentionHeld - s.packages[1].reserved : 0n;
  const claimAmt = sparksFree >= 1_200n ? 1_200n : (sparksFree * 7n) / 10n;
  if (!claim && at !== null && s.now < at - 20n && claimAmt > 0n)
    return {
      n: 9,
      actor: "owner",
      title: `The client finds faulty sockets and claims ${dollars(claimAmt)} from Sparks' retention`,
      why: "A claim can only reserve Sparks' own retention, never more, and never anyone else's.",
      action: { type: "raise", packageId: 1, amount: claimAmt.toString() },
    };
  if (claim?.status === "Raised")
    return {
      n: 10,
      actor: "sparks",
      title: "Sparks disputes the claim",
      why: "Sparks says only one circuit was faulty. The dispute goes to the independent certifier.",
      action: { type: "dispute", claimId: claim.id },
    };
  if (claim?.status === "Disputed")
    return {
      n: 11,
      actor: "certifier",
      title: `The certifier awards the client ${dollars(claim.amount / 3n)} of the ${dollars(claim.amount)}`,
      why: "The rest stays with Sparks. If the certifier never ruled, the claim would lapse back to Sparks: nobody can freeze money forever.",
      action: { type: "resolve", claimId: claim.id, award: (claim.amount / 3n).toString() },
    };
  if (at !== null && s.now < at)
    return {
      n: 12,
      actor: "owner",
      title: "Defects period running",
      why: "Nobody, not even the client, can take retention out early. It unlocks automatically.",
      waitUntil: at,
    };
  if (releasable.length)
    return {
      n: 13,
      actor: "owner",
      title: `Release retention to ${releasable[0].id === 0 ? PERSONA_INFO.contractor.name : releasable[0].name}`,
      why: "Anyone can trigger it; the money can only go to the package's own payee.",
      action: { type: "release", packageId: releasable[0].id },
    };
  return { n: 14, actor: "owner", title: "Done: every party has been paid in full", why: "", done: true };
}

// ───────────── main component ─────────────

export function ProjectRoom({ id }: { id: bigint }) {
  const { net } = useNetwork();
  const { data: fresh, error, refetch, dataUpdatedAt } = useProject(id);
  // A real clock: the chain time from the last read plus the seconds since, so countdowns never freeze.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const sinceRead = dataUpdatedAt ? Math.max(0, Math.floor((Date.now() - dataUpdatedAt) / 1000)) : 0;
  const s = useMemo(() => (fresh ? { ...fresh, now: fresh.now + BigInt(sinceRead) } : undefined), [fresh, sinceRead]);
  void tick;
  const hints = useMemo(() => {
    if (!fresh) return {};
    const ts: bigint[] = [];
    for (const c of fresh.certificates) ts.push(c.submittedAt, c.decidedAt);
    for (const c of fresh.claims) ts.push(c.raisedAt, c.disputedAt);
    if (fresh.project.completedAt) ts.push(fresh.project.completedAt + fresh.project.defectsPeriod);
    const pos = ts.filter((t) => t > 0n);
    if (!pos.length) return {};
    return { firstTs: pos.reduce((a, b) => (a < b ? a : b)), lastTs: pos.reduce((a, b) => (a > b ? a : b)) };
  }, [fresh]);
  const { data: timeline, refetch: refetchTimeline } = useTimeline(id, hints);
  const [demo, setDemo] = useState<DemoSession | undefined>();
  useEffect(() => setDemo(demoFor(net.key, id.toString())), [net.key, id]);
  const runner = useRunner(() => {
    refetch();
    refetchTimeline();
  });
  const demoProject = Boolean(demo) || (s ? isDemoProject(s.project.name) : false);
  const money = useMoney(demoProject);
  const namer = useMemo(() => (s ? makeNamer(s, demoProject, demo) : () => undefined), [s, demoProject, demo]);

  if (!net.ringfence) return <div className="card">Ringfence isn&apos;t deployed on {net.label}.</div>;
  // Keep showing the last good data through RPC hiccups; only a project that never loaded shows the error.
  if (!s && error) {
    return (
      <div className="card stale" role="status">
        Can&apos;t reach {net.label} right now ({explain(error)}). Retrying automatically…
      </div>
    );
  }
  if (!s) return <div className="card">Loading project #{id.toString()} from {net.label}…</div>;

  const phase = phaseOf(s);
  const at = retentionReleasableAt(s.project);
  const owedOut = s.packages.reduce((a, k) => a + k.paid, 0n);

  return (
    <NameCtx.Provider value={namer}>
    <div className="stack">
      <section className="page-head">
        <div>
          <p className="eyebrow">Project #{id.toString()} · {net.label}{demoProject ? " · demo, $1 = 0.000001 tUSD8" : ""}</p>
          <h1>{s.project.name}</h1>
          <p className="lede">
            {phase === "building" && "Under construction. Certified money goes straight to every party; retention stays ring-fenced here."}
            {phase === "defects" && at && <>Practically complete. Retention unlocks in <strong>{duration(at - s.now)}</strong>.</>}
            {phase === "releasable" && "Defects period over. Anyone can release each party's remaining retention to them."}
          </p>
        </div>
        <div className="fence-total">
          <span className="fence-label">Ring-fenced in the project</span>
          <span className="fence-value num">{money(s.heldInContract)}</span>
          <span className="fence-foot">held by the contract, not by any contractor · {money(owedOut)} already paid out</span>
        </div>
      </section>

      {sinceRead > 20 && (
        <div className="card stale" role="status">
          Reconnecting to {net.label}… last update {sinceRead}s ago. Actions stay safe: nothing is sent twice.
        </div>
      )}
      {demo && <DemoGuide s={s} d={demo} runner={runner} money={money} />}
      {!demo && demoProject && (
        <section className="card info">
          <h2>A guided demo project</h2>
          <p className="sub">This project was run by someone else&apos;s demo session, so you can read everything but not act. Start your own run to play every party.</p>
          <Link className="btn" href="/app/demo">Start my own demo</Link>
        </section>
      )}
      {!demo && !demoProject && <WalletPanel s={s} runner={runner} money={money} />}

      {runner.error && <div className="card bad" role="alert">{runner.error}</div>}

      <MoneyTree s={s} demo={demo} money={money} />
      <Certificates s={s} money={money} demo={demo} />
      <Retention s={s} money={money} />
      <AttackLab s={s} />
      <Timeline items={timeline ?? []} demo={demo} money={money} />
    </div>
    </NameCtx.Provider>
  );
}

// ───────────── demo guide ─────────────

function DemoGuide({ s, d, runner, money }: { s: ProjectState; d: DemoSession; runner: Runner; money: (v: bigint) => string }) {
  const step = nextStep(s, d);
  const [actor, setActor] = useState<Persona | "auto">("auto");
  // After an action, keep the button locked until the chain shows a different next step (or 60 s pass).
  const [pending, setPending] = useState<{ title: string; at: number } | null>(null);
  const waiting = pending !== null && pending.title === step.title && Date.now() - pending.at < 60_000;
  useEffect(() => {
    if (pending && pending.title !== step.title) setPending(null);
  }, [pending, step.title]);
  // When the story is finished, hand the demo money back to the treasury once, so demos don't drain it.
  useEffect(() => {
    if (!step.done) return;
    const key = `ringfence:swept:${d.network}:${d.projectId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      return;
    }
    demoAct(d, { type: "sweep" }).catch(() => undefined);
  }, [step.done, d]);
  const current = actor === "auto" ? step.actor : actor;
  const go = (a: Action, key: string) =>
    runner.run(key, async () => {
      const out = (await demoAct(d, a)).hashes;
      if (key === "guide") setPending({ title: step.title, at: Date.now() });
      return out;
    });
  const remaining = step.waitUntil ? step.waitUntil - s.now : 0n;

  return (
    <section className="card guide">
      <div className="guide-head">
        <div>
          <p className="eyebrow">Step {step.n} of 14 · acting as {PERSONA_INFO[step.actor].name}</p>
          <h2>{step.title}</h2>
          {step.why && <p className="sub">{step.why}</p>}
        </div>
        <div className="guide-cta">
          {step.action && (
            <button className="btn big" disabled={Boolean(runner.busy) || waiting} onClick={() => go(step.action!, "guide")}>
              {runner.busy === "guide" ? "Sending to Aevum…" : waiting ? "Confirming on Aevum…" : "Do it"}
            </button>
          )}
          {step.waitUntil && <span className="countdown num">{duration(remaining)}</span>}
          {step.done && <span className="chip good">All paid</span>}
        </div>
      </div>
      {runner.last.length > 0 && (
        <p className="sub">
          Last transaction{runner.last.length > 1 ? "s" : ""}: {runner.last.map((h) => <Tx key={h} hash={h} />)}
        </p>
      )}
      <details className="personas">
        <summary>Act as anyone (every action is a real Aevum transaction)</summary>
        <div className="persona-tabs" role="tablist">
          {PERSONA_ORDER.map((p) => (
            <button key={p} role="tab" aria-selected={current === p} className="tab" onClick={() => setActor(p)}>
              <strong>{PERSONA_INFO[p].name}</strong>
              <span>{PERSONA_INFO[p].role}</span>
            </button>
          ))}
        </div>
        <PersonaActions s={s} persona={current} onAct={go} busy={runner.busy} money={money} />
      </details>
    </section>
  );
}

function PersonaActions({
  s,
  persona,
  onAct,
  busy,
  money,
}: {
  s: ProjectState;
  persona: Persona;
  onAct: (a: Action, key: string) => void;
  busy: string | null;
  money: (v: bigint) => string;
}) {
  const btn = (label: string, a: Action, key: string) => (
    <button key={key} className="btn ghost small" disabled={Boolean(busy)} onClick={() => onAct(a, key)}>
      {busy === key ? "Sending…" : label}
    </button>
  );
  const items: React.ReactNode[] = [];
  const building = s.project.completedAt === 0n;
  if ((persona === "contractor" || persona === "stepin") && building) {
    items.push(btn("Submit certificate (period 1, $46,000)", { type: "submit", period: 1 }, "p1"));
    items.push(btn("Submit certificate (period 2, $52,000)", { type: "submit", period: 2 }, "p2"));
  }
  if (persona === "contractor") items.push(btn("Go bust (empty wallet, client steps in)", { type: "bust" }, "bust"));
  for (const c of s.certificates) {
    if (persona === "certifier" && c.status === "Submitted") {
      items.push(btn(`Approve #${c.id}`, { type: "approve", certId: c.id }, `a${c.id}`));
      items.push(btn(`Reject #${c.id}`, { type: "reject", certId: c.id }, `r${c.id}`));
    }
    if (persona === "owner" && c.status === "Approved") items.push(btn(`Pay #${c.id} (${money(c.total)})`, { type: "fund", certId: c.id }, `f${c.id}`));
  }
  if (persona === "certifier" && building) items.push(btn("Certify practical completion", { type: "complete" }, "done"));
  if (persona === "owner" && phaseOf(s) === "defects") {
    for (const k of s.packages.filter((k) => k.retentionHeld - k.reserved > 0n)) {
      const amt = ((k.retentionHeld - k.reserved) / 2n || 1n).toString();
      items.push(btn(`Claim ${money(BigInt(amt))} from ${k.name}`, { type: "raise", packageId: k.id, amount: amt }, `cl${k.id}`));
    }
  }
  for (const c of s.claims) {
    const k = s.packages[c.packageId];
    const mine =
      (persona === "sparks" && k.name.startsWith("Sparks")) ||
      (persona === "wireworks" && k.name.startsWith("Wire")) ||
      (persona === "coldline" && k.name.startsWith("Cold")) ||
      (persona === "contractor" && k.id === 0);
    if (mine && c.status === "Raised") {
      items.push(btn(`Accept claim #${c.id}`, { type: "accept", claimId: c.id }, `ac${c.id}`));
      items.push(btn(`Dispute claim #${c.id}`, { type: "dispute", claimId: c.id }, `di${c.id}`));
    }
    if (persona === "certifier" && c.status === "Disputed") {
      items.push(btn(`Award nothing on #${c.id}`, { type: "resolve", claimId: c.id, award: "0" }, `rz${c.id}`));
      items.push(btn(`Award all on #${c.id}`, { type: "resolve", claimId: c.id, award: c.amount.toString() }, `ra${c.id}`));
    }
    const start = c.status === "Raised" ? c.raisedAt : c.status === "Disputed" ? c.disputedAt : null;
    if (start !== null && s.now >= start + s.project.claimWindow) items.push(btn(`Lapse claim #${c.id}`, { type: "lapse", claimId: c.id }, `la${c.id}`));
  }
  if (phaseOf(s) === "releasable") {
    for (const k of s.packages.filter((k) => k.retentionHeld - k.reserved > 0n)) {
      items.push(btn(`Release ${money(k.retentionHeld - k.reserved)} to ${k.name}`, { type: "release", packageId: k.id }, `rel${k.id}`));
    }
  }
  return (
    <div className="actions">
      {items.length ? items : <p className="sub">Nothing for {PERSONA_INFO[persona].name} to do right now.</p>}
    </div>
  );
}

// ───────────── wallet mode ─────────────

function WalletPanel({ s, runner, money }: { s: ProjectState; runner: Runner; money: (v: bigint) => string }) {
  const { address, isConnected } = useAccount();
  const { net } = useNetwork();
  const client = usePublic();
  const { writeContractAsync } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();
  const roles = rolesOf(s, address);
  const rf = net.ringfence!;
  const pid = s.project.id;
  const [claimPkg, setClaimPkg] = useState<number>(-1);
  const [claimAmt, setClaimAmt] = useState("");
  const [claimNote, setClaimNote] = useState("");
  const [newGc, setNewGc] = useState("");

  const write = async (functionName: string, args: readonly unknown[], address_: Address = rf, abi: readonly unknown[] = ringfenceAbi) => {
    // Simulate first so a refusal shows the contract's own reason, not "reverted for an unknown reason".
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await client.simulateContract({ address: address_, abi: abi as any, functionName, args, account: address } as any);
    } catch (e) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r = (e as any)?.walk?.((x: any) => x?.name === "ContractFunctionRevertedError") as any;
      const name: string | undefined = r?.data?.errorName;
      if (name) throw new Error(WHY[name] ? `${WHY[name]} (${name})` : name);
      throw e;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hash = await writeContractAsync({ address: address_, abi: abi as any, functionName, args } as any);
    await client.waitForTransactionReceipt({ hash });
    return hash;
  };
  const go = (key: string, fn: () => Promise<Hex[]>) => runner.run(key, fn);
  const btn = (key: string, label: string, fn: () => Promise<Hex[]>) => (
    <button key={key} className="btn ghost small" disabled={Boolean(runner.busy)} onClick={() => go(key, fn)}>
      {runner.busy === key ? "Confirm in wallet…" : label}
    </button>
  );

  if (!isConnected) {
    return (
      <section className="card info">
        <h2>Viewing as a visitor</h2>
        <p className="sub">Connect the wallet of a party on this project to see your actions, or try the guided demo with no wallet.</p>
        <Link className="btn" href="/app/demo">Try the demo, no wallet</Link>
      </section>
    );
  }
  const items: React.ReactNode[] = [];
  const has = (r: string) => roles.some((x) => x.role === r);
  for (const c of s.certificates) {
    if (has("certifier") && c.status === "Submitted") {
      items.push(btn(`ap${c.id}`, `Approve #${c.id}`, async () => [await write("approveCertificate", [pid, c.id])]));
    }
    if (has("owner") && c.status === "Approved") {
      items.push(
        btn(`f${c.id}`, `Pay #${c.id} (${money(c.total)})`, async () => {
          const out: Hex[] = [];
          const allowance = await client.readContract({ address: TUSD8, abi: erc20Abi, functionName: "allowance", args: [address!, rf] });
          if (allowance < c.total) out.push(await write("approve", [rf, maxUint256], TUSD8, erc20Abi));
          out.push(await write("fundCertificate", [pid, c.id, c.total]));
          return out;
        }),
      );
      items.push(
        btn(`g${c.id}`, `Pay #${c.id} without gas (sign only)`, async () => {
          // EIP-3009: the client signs one authorization bound to this certificate; a relay submits it.
          const nonce = await client.readContract({ address: rf, abi: ringfenceAbi, functionName: "fundingNonce", args: [pid, c.id] });
          const validBefore = BigInt(Math.floor(Date.now() / 1000) + 3000);
          const sig = await signTypedDataAsync({
            domain: { name: "tUSD8", version: "2", chainId: net.chain.id, verifyingContract: TUSD8 },
            types: {
              ReceiveWithAuthorization: [
                { name: "from", type: "address" },
                { name: "to", type: "address" },
                { name: "value", type: "uint256" },
                { name: "validAfter", type: "uint256" },
                { name: "validBefore", type: "uint256" },
                { name: "nonce", type: "bytes32" },
              ],
            },
            primaryType: "ReceiveWithAuthorization",
            message: { from: address!, to: rf, value: c.total, validAfter: 0n, validBefore, nonce },
          });
          const r = `0x${sig.slice(2, 66)}`;
          const sPart = `0x${sig.slice(66, 130)}`;
          const v = parseInt(sig.slice(130, 132), 16);
          const res = await fetch("/api/relay/fund", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ projectId: pid.toString(), certId: String(c.id), validAfter: "0", validBefore: validBefore.toString(), v: String(v), r, s: sPart }),
          });
          const j = await res.json();
          if (!res.ok) throw new Error(j.error ?? `Relay failed (${res.status})`);
          return [j.hash as Hex];
        }),
      );
    }
  }
  if (has("certifier") && s.project.completedAt === 0n) items.push(btn("cc", "Certify practical completion", async () => [await write("certifyCompletion", [pid])]));
  for (const c of s.claims) {
    const k = s.packages[c.packageId];
    if (k.payee.toLowerCase() === address?.toLowerCase() && c.status === "Raised") {
      items.push(btn(`ac${c.id}`, `Accept claim #${c.id}`, async () => [await write("acceptDefect", [pid, c.id])]));
      items.push(btn(`di${c.id}`, `Dispute claim #${c.id}`, async () => [await write("disputeDefect", [pid, c.id])]));
    }
    if (has("certifier") && c.status === "Disputed") {
      items.push(btn(`rz${c.id}`, `Award nothing on #${c.id}`, async () => [await write("resolveDefect", [pid, c.id, 0n])]));
      items.push(btn(`ra${c.id}`, `Award all on #${c.id}`, async () => [await write("resolveDefect", [pid, c.id, c.amount])]));
    }
  }
  if (phaseOf(s) === "releasable") {
    for (const k of s.packages.filter((k) => k.retentionHeld - k.reserved > 0n)) {
      items.push(btn(`rel${k.id}`, `Release ${money(k.retentionHeld - k.reserved)} to ${k.name}`, async () => [await write("releaseRetention", [pid, k.id])]));
    }
  }
  for (const c of s.certificates) {
    if (has("certifier") && (c.status === "Submitted" || c.status === "Approved")) {
      items.push(btn(`rj${c.id}`, `Reject #${c.id}`, async () => [await write("rejectCertificate", [pid, c.id, keccak256(toHex(`Rejected #${c.id} in Ringfence`))])]));
    }
    if (has("contractor") && c.status === "Submitted") {
      items.push(btn(`wd${c.id}`, `Withdraw #${c.id}`, async () => [await write("withdrawCertificate", [pid, c.id])]));
    }
  }
  for (const c of s.claims) {
    if (has("certifier") && c.status === "Disputed") {
      items.push(btn(`rh${c.id}`, `Award half on #${c.id}`, async () => [await write("resolveDefect", [pid, c.id, c.amount / 2n])]));
    }
    const start = c.status === "Raised" ? c.raisedAt : c.status === "Disputed" ? c.disputedAt : null;
    if (start !== null && s.now >= start + s.project.claimWindow) {
      items.push(btn(`la${c.id}`, `Lapse claim #${c.id} (nobody acted in time)`, async () => [await write("lapseDefect", [pid, c.id])]));
    }
  }
  const claimable = s.packages
    .filter((k) => k.retentionHeld - k.reserved > 0n)
    .sort((a, b) => (b.retentionHeld - b.reserved > a.retentionHeld - a.reserved ? 1 : -1));
  const canClaim = has("owner") && phaseOf(s) === "defects" && claimable.length > 0;
  const raiseClaim = (e: React.FormEvent) => {
    e.preventDefault();
    const k = claimable.find((x) => x.id === claimPkg) ?? claimable[0];
    let amount: bigint;
    try {
      amount = parseUnits(claimAmt || "0", 6);
    } catch {
      return;
    }
    if (!k || amount <= 0n) return;
    const free = k.retentionHeld - k.reserved;
    if (amount > free) {
      go("claim", async () => {
        throw new Error(`A claim against ${k.name} can't exceed its unreserved retention, ${money(free)}.`);
      });
      return;
    }
    go("claim", async () => [await write("raiseDefect", [pid, k.id, amount, keccak256(toHex(claimNote || "Defect claim"))])]);
  };
  const replace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAddress(newGc)) return;
    go("replace", async () => [await write("replaceContractor", [pid, newGc as Address])]);
  };
  return (
    <section className="card">
      <h2>Your actions</h2>
      <p className="sub">
        You are:{" "}
        {roles.length
          ? roles
              .map((r) =>
                r.role === "payee"
                  ? `payee of ${r.packages.map((i) => s.packages[i].name).join(", ")}`
                  : ({ owner: "the client", contractor: "the main contractor", certifier: "the certifier" } as Record<string, string>)[r.role] ?? r.role,
              )
              .join(" · ")
          : "not a party on this project"}
        {has("contractor") && (
          <>
            {" "}· Submit certificates and add packages from <Link href={`/app/p/${pid}/manage`}>Manage</Link>.
          </>
        )}
      </p>
      <div className="actions">{items.length ? items : <span className="sub">Nothing to do right now.</span>}</div>
      {canClaim && (
        <form className="inline-form wallet-form" onSubmit={raiseClaim}>
          <strong>Raise a defect claim</strong>
          <select value={claimPkg} onChange={(e) => setClaimPkg(Number(e.target.value))} aria-label="Against">
            {claimable.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} (up to {money(k.retentionHeld - k.reserved)})
              </option>
            ))}
          </select>
          <input value={claimAmt} onChange={(e) => setClaimAmt(e.target.value)} placeholder="Amount, tUSD8" inputMode="decimal" aria-label="Amount" />
          <input value={claimNote} onChange={(e) => setClaimNote(e.target.value)} placeholder="What's wrong (hashed on chain)" aria-label="Note" />
          <button className="btn small" disabled={Boolean(runner.busy)}>{runner.busy === "claim" ? "Confirm in wallet…" : "Raise claim"}</button>
        </form>
      )}
      {has("owner") && (
        <form className="inline-form wallet-form" onSubmit={replace}>
          <strong>Main contractor gone bust?</strong>
          <input value={newGc} onChange={(e) => setNewGc(e.target.value)} placeholder="Step-in contractor's address 0x…" aria-label="New contractor" />
          <button className="btn small ghost" disabled={Boolean(runner.busy) || !isAddress(newGc)}>{runner.busy === "replace" ? "Confirm in wallet…" : "Appoint step-in contractor"}</button>
        </form>
      )}
      {runner.last.length > 0 && <p className="sub">Last: {runner.last.map((h) => <Tx key={h} hash={h} />)}</p>}
    </section>
  );
}

// ───────────── money tree ─────────────

function MoneyTree({ s, demo, money }: { s: ProjectState; demo?: DemoSession; money: (v: bigint) => string }) {
  const root = s.packages[0];
  const tier1 = s.packages.filter((k) => k.tier === 1);
  return (
    <section className="card">
      <h2>Who has been paid</h2>
      <p className="sub">Every party is paid by the contract directly. Retention for each party is held here, per party.</p>
      <div className="tree">
        <PackageCard k={root} s={s} demo={demo} money={money} />
        <div className="tree-children">
          {tier1.map((k) => (
            <div key={k.id} className="tree-branch">
              <PackageCard k={k} s={s} demo={demo} money={money} />
              <div className="tree-children">
                {s.packages
                  .filter((c) => c.tier === 2 && c.parent === k.id)
                  .map((c) => (
                    <PackageCard key={c.id} k={c} s={s} demo={demo} money={money} />
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PackageCard({ k, s, demo, money }: { k: Package; s: ProjectState; demo?: DemoSession; money: (v: bigint) => string }) {
  const nameOfPayee = useContext(NameCtx);
  const pctDone = k.contractSum > 0n ? Number((k.certified * 1000n) / k.contractSum) / 10 : 0;
  const tierLabel = k.tier === 0 ? "Main contractor" : `Tier ${k.tier}`;
  return (
    <article className={`pkg tier-${k.tier}`}>
      <header>
        <span className="chip tier-chip">{tierLabel}</span>
        <h3>{k.id === 0 ? (nameOfPayee(k.payee) ?? "Main contractor") : k.name}</h3>
      </header>
      <dl className="pkg-kv">
        <dt>Paid directly</dt>
        <dd className="num good-text">{money(k.paid)}</dd>
        <dt>Ring-fenced retention ({pct(k.retentionBps)})</dt>
        <dd className="num">
          {money(k.retentionHeld)}
          {k.reserved > 0n && <span className="warn-text"> ({money(k.reserved)} under claim)</span>}
        </dd>
        <dt>Certified / contract</dt>
        <dd className="num">
          {money(k.certified)} / {money(k.contractSum)}
        </dd>
      </dl>
      <div className="bar" aria-label={`${pctDone}% certified`}>
        <span style={{ width: `${Math.min(100, pctDone)}%` }} />
      </div>
      <p className="pkg-payee">
        Paid to <Addr a={k.payee} demo={demo} />
      </p>
      {k.id === 0 && s.project.contractor.toLowerCase() !== k.payee.toLowerCase() && (
        <p className="pkg-note">
          Went bust and was replaced by <Addr a={s.project.contractor} demo={demo} />. Its earned retention still belongs to it.
        </p>
      )}
    </article>
  );
}

// ───────────── certificates ─────────────

function Certificates({ s, money, demo }: { s: ProjectState; money: (v: bigint) => string; demo?: DemoSession }) {
  if (!s.certificates.length) return null;
  return (
    <section className="card">
      <h2>Payment certificates</h2>
      <p className="sub">What each party earned, and exactly how the client&apos;s payment splits. Sub-subcontractors are carved out of their parent&apos;s line, never added twice.</p>
      <div className="stack">
        {[...s.certificates].reverse().map((c) => (
          <CertificateView key={c.id} c={c} s={s} money={money} demo={demo} />
        ))}
      </div>
    </section>
  );
}

function CertificateView({ c, s, money, demo }: { c: Certificate; s: ProjectState; money: (v: bigint) => string; demo?: DemoSession }) {
  const nameOfPayee = useContext(NameCtx);
  void demo;
  const tone = c.status === "Paid" ? "good" : c.status === "Rejected" || c.status === "Withdrawn" ? "bad" : "warn";
  return (
    <div className="cert">
      <div className="cert-head">
        <h3>Certificate #{c.id}</h3>
        <span className={`chip ${tone}`}>{c.status}</span>
        <span className="num cert-total">{money(c.total)}</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Party</th>
              <th>Certified</th>
              <th>Own share</th>
              <th>{c.status === "Paid" ? "Paid now" : "Will be paid"}</th>
              <th>Retention held</th>
            </tr>
          </thead>
          <tbody>
            {c.lines.map((l, i) => {
              const k = s.packages[l.packageId];
              return (
                <tr key={l.packageId}>
                  <td>
                    <span className={`indent t${k.tier}`}>{k.id === 0 ? (nameOfPayee(k.payee) ?? "Main contractor") : k.name}</span>
                  </td>
                  <td className="num">{money(l.gross)}</td>
                  <td className="num">{money(c.ownShare[i])}</td>
                  <td className="num good-text">{money(c.net[i])}</td>
                  <td className="num">{money(c.retention[i])}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ───────────── retention & claims ─────────────

function Retention({ s, money }: { s: ProjectState; money: (v: bigint) => string }) {
  const at = retentionReleasableAt(s.project);
  if (at === null && !s.claims.length) return null;
  return (
    <section className="card">
      <h2>Defects and retention</h2>
      <p className="sub">
        {at !== null && s.now < at && <>Retention unlocks in {duration(at - s.now)}. Until then the client can raise claims, capped at each party&apos;s own retention.</>}
        {at !== null && s.now >= at && "Defects period over. Unclaimed retention can be released to each party by anyone."}
      </p>
      {s.claims.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Claim</th>
                <th>Against</th>
                <th>Claimed</th>
                <th>Status</th>
                <th>Awarded to client</th>
              </tr>
            </thead>
            <tbody>
              {s.claims.map((c: Claim) => (
                <tr key={c.id}>
                  <td>#{c.id}</td>
                  <td>{s.packages[c.packageId].name}</td>
                  <td className="num">{money(c.amount)}</td>
                  <td>
                    <span className={`chip ${c.status === "Raised" || c.status === "Disputed" ? "warn" : "good"}`}>{c.status}</span>
                  </td>
                  <td className="num">{c.status === "Accepted" || c.status === "Resolved" ? money(c.awarded) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ───────────── timeline ─────────────

function describe(i: TimelineItem, s: { money: (v: bigint) => string; name: Namer }): string {
  const a = i.args as Record<string, unknown>;
  const m = (k: string) => s.money(a[k] as bigint);
  const who = (k: string) => s.name(a[k] as string) ?? short(a[k] as string);
  switch (i.name) {
    case "ProjectCreated":
      return `Project created by ${who("owner")}`;
    case "PackageAdded":
      return `Package added: ${a.name} (tier ${a.tier}, ${m("contractSum")})`;
    case "CertificateSubmitted":
      return `Certificate #${a.certId} submitted: ${m("total")}`;
    case "CertificateApproved":
      return `Certificate #${a.certId} approved by the certifier`;
    case "CertificateRejected":
      return `Certificate #${a.certId} rejected`;
    case "CertificateFunded":
      return `Client paid certificate #${a.certId}: ${m("total")}`;
    case "Paid":
      return `  → ${who("payee")} received ${m("net")}, ${m("retention")} ring-fenced`;
    case "CompletionCertified":
      return "Practical completion certified; defects period started";
    case "ContractorReplaced":
      return `Contractor replaced: ${who("oldContractor")} → ${who("newContractor")}`;
    case "DefectRaised":
      return `Defect claim #${a.claimId} raised: ${m("amount")}`;
    case "DefectAccepted":
      return `Claim #${a.claimId} accepted: ${m("amount")} to the client`;
    case "DefectDisputed":
      return `Claim #${a.claimId} disputed`;
    case "DefectResolved":
      return `Claim #${a.claimId} ruled: ${m("awarded")} to the client, ${m("returned")} stays with the subcontractor`;
    case "DefectLapsed":
      return `Claim #${a.claimId} lapsed: ${m("returned")} stays with the subcontractor`;
    case "RetentionReleased":
      return `Retention released to ${who("payee")}: ${m("amount")}`;
    default:
      return i.name;
  }
}

function Timeline({ items, demo, money }: { items: TimelineItem[]; demo?: DemoSession; money: (v: bigint) => string }) {
  const all = useMemo(() => [...items].reverse(), [items]);
  const name = useContext(NameCtx);
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? all : all.slice(0, 10);
  if (!all.length) return null;
  return (
    <section className="card">
      <h2>On-chain record</h2>
      <p className="sub">Every step above, read back from Aevum. Each line links to its transaction.</p>
      <ol className="timeline">
        {rows.map((i) => (
          <li key={`${i.hash}-${i.logIndex}`} className={i.name === "Paid" ? "sub-row" : ""}>
            <span>{describe(i, { money, name })}</span>
            <Tx hash={i.hash} />
          </li>
        ))}
      </ol>
      {all.length > 10 && (
        <button className="btn ghost small timeline-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show latest 10" : `Show all ${all.length} events`}
        </button>
      )}
    </section>
  );
}

// ───────────── attack lab ─────────────

const STRANGER: Address = "0x5ec0dee8b6ae0ab5c4f9b3e3b3d6b0e5c7cd1b2a";

const WHY: Record<string, string> = {
  NotOwner: "Only the client can do that.",
  NotContractor: "Only the current main contractor can do that.",
  NotCertifier: "Only the independent certifier can do that.",
  NotPayee: "Only that package's own payee can do that.",
  OverContractSum: "A package can never be certified for more than its contract sum.",
  WrongAmount: "The client must pay the exact certified total, not a cent less.",
  WrongStatus: "That certificate or claim isn't in a state that allows it.",
  ExceedsRetention: "A claim can't reserve more than that party's own unreserved retention.",
  NotCompleted: "Nothing can touch retention before practical completion.",
  DefectsPeriodRunning: "Retention stays locked until the defects period ends.",
  DefectsPeriodOver: "Claims can only be raised during the defects period.",
  TooDeep: "Only two tiers below the main contractor; nobody can bolt on a hidden layer.",
  AlreadyCompleted: "After completion no more certificates or packages can be added.",
  BadCertificate: "That certificate doesn't exist.",
  NothingToRelease: "There's nothing left to release.",
};

interface Attack {
  key: string;
  attacker: string;
  title: string;
  from: Address;
  functionName: string;
  args: readonly unknown[];
  ifAllowed?: string;
}

type Outcome = { blocked: boolean; error?: string; args?: string; note?: string };

function attacksFor(s: ProjectState): Attack[] {
  const pid = s.project.id;
  const sparks = s.packages.find((k) => k.tier === 1) ?? s.packages[0];
  const tier2 = s.packages.find((k) => k.tier === 2);
  const lastCert = s.certificates[s.certificates.length - 1];
  const free = sparks.retentionHeld - sparks.reserved;
  const list: Attack[] = [
    {
      key: "self-approve",
      attacker: "Main contractor",
      title: "approves its own payment certificate",
      from: s.project.contractor,
      functionName: "approveCertificate",
      args: [pid, lastCert?.id ?? 1],
    },
    {
      key: "over-certify",
      attacker: "Main contractor",
      title: `certifies ${sparks.name} for more than its contract sum`,
      from: s.project.contractor,
      functionName: "submitCertificate",
      args: [pid, [{ packageId: sparks.id, gross: sparks.contractSum - sparks.certified + 1n }], "0x" + "00".repeat(32)],
    },
    {
      key: "takeover",
      attacker: "Main contractor",
      title: "tries to appoint itself, keeping control after it goes bust",
      from: s.project.contractor,
      functionName: "replaceContractor",
      args: [pid, s.project.contractor],
    },
    {
      key: "underpay",
      attacker: "Client",
      title: "pays one unit less than the certified total",
      from: s.project.owner,
      functionName: "fundCertificate",
      args: [pid, lastCert?.id ?? 1, (lastCert?.total ?? 1n) - 1n],
    },
    {
      key: "overclaim",
      attacker: "Client",
      title: `claims more than ${sparks.name}'s retention`,
      from: s.project.owner,
      functionName: "raiseDefect",
      args: [pid, sparks.id, free + 1n, "0x" + "00".repeat(32)],
    },
    {
      key: "early-release",
      attacker: "A stranger",
      title: `releases ${sparks.name}'s retention`,
      from: STRANGER,
      functionName: "releaseRetention",
      args: [pid, sparks.id],
      ifAllowed: `Allowed after the defects period, and the money can only go to ${sparks.name}, never to the caller.`,
    },
    {
      key: "stranger-rules",
      attacker: "A stranger",
      title: "rules on a defect claim",
      from: STRANGER,
      functionName: "resolveDefect",
      args: [pid, Math.max(1, s.project.claimCount), 0n],
    },
  ];
  if (tier2) {
    list.push({
      key: "hidden-tier",
      attacker: tier2.name,
      title: "adds a hidden tier-3 company to siphon payments",
      from: tier2.payee,
      functionName: "addPackage",
      args: [pid, tier2.id, STRANGER, 1n, 0, "Shell Co"],
    });
  }
  return list;
}

function AttackLab({ s }: { s: ProjectState }) {
  const { net } = useNetwork();
  const client = usePublic();
  const [results, setResults] = useState<Record<string, Outcome>>({});
  const [running, setRunning] = useState(false);
  const attacks = attacksFor(s);

  async function runOne(a: Attack): Promise<Outcome> {
    try {
      await client.simulateContract({
        address: net.ringfence!,
        abi: ringfenceAbi,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        functionName: a.functionName as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        args: a.args as any,
        account: a.from,
      });
      return { blocked: false, note: a.ifAllowed ?? "The contract allowed this call." };
    } catch (e) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const reverted = (e as any)?.walk?.((x: any) => x?.name === "ContractFunctionRevertedError") as any;
      const name: string | undefined = reverted?.data?.errorName ?? reverted?.reason;
      if (name) return { blocked: true, error: name, args: reverted?.data?.args?.map(String).join(", ") };
      return { blocked: true, error: "Reverted", note: explain(e) };
    }
  }

  async function runAll() {
    setRunning(true);
    const out: Record<string, Outcome> = {};
    for (const a of attacks) {
      out[a.key] = await runOne(a);
      setResults({ ...out });
    }
    setRunning(false);
  }

  return (
    <section className="card attack-lab">
      <div className="guide-head">
        <div>
          <p className="eyebrow">Attack lab · free, instant, no transaction sent</p>
          <h2>Try to cheat this project</h2>
          <p className="sub">
            Each attack is the real call, simulated against the live contract on {net.label} from the attacker&apos;s own address.
            What you see is the contract&apos;s own answer.
          </p>
        </div>
        <button className="btn big" onClick={runAll} disabled={running}>
          {running ? "Attacking…" : Object.keys(results).length ? "Run again" : "Run all attacks"}
        </button>
      </div>
      <ol className="attacks">
        {attacks.map((a) => {
          const r = results[a.key];
          return (
            <li key={a.key} className={r ? (r.blocked ? "blocked" : "allowed") : ""}>
              <div>
                <strong>{a.attacker}</strong> {a.title}
                <span className="mono faint fn">{a.functionName}()</span>
              </div>
              <div className="verdict">
                {!r && <span className="faint">not run</span>}
                {r?.blocked && (
                  <>
                    <span className="chip good">Blocked</span>
                    <span className="mono">{r.error}</span>
                    <span className="why">{r.error && WHY[r.error] ? WHY[r.error] : r.note}</span>
                  </>
                )}
                {r && !r.blocked && (
                  <>
                    <span className="chip warn">Allowed</span>
                    <span className="why">{r.note}</span>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
