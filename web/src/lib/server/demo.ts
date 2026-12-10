import "server-only";
import { randomBytes } from "node:crypto";
import {
  createPublicClient,
  createWalletClient,
  encodePacked,
  http,
  isHex,
  keccak256,
  parseAbi,
  parseEther,
  parseEventLogs,
  maxUint256,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { erc20Abi } from "@aevum-kit/aevum";
import { networkByKey, defaultNetwork, type Network } from "@/lib/env";
import { ringfenceAbi, TUSD8 } from "@/lib/ringfence";

/**
 * Demo mode: judges and visitors act as every party without a wallet.
 *
 * Each demo session gets its own set of wallets derived from DEMO_SECRET + a random session id,
 * so sessions never share nonces and the server can always find (and sweep) the money again.
 * Every action is a real transaction on the configured network (Aevum testnet in production).
 *
 * Amounts are scaled 1 : 1,000,000: one base unit of tUSD8 (0.000001) stands for $1 of work,
 * so a $46,000 certificate costs 0.046 tUSD8 and the faucet can fund hundreds of runs.
 */

export const PERSONAS = ["owner", "contractor", "certifier", "sparks", "wireworks", "coldline", "stepin"] as const;
export type Persona = (typeof PERSONAS)[number];

export const PERSONA_INFO: Record<Persona, { name: string; blurb: string }> = {
  owner: { name: "Riverside Health Trust", blurb: "The client. Pays each approved certificate." },
  contractor: { name: "Halden Construction", blurb: "Main contractor. Submits payment certificates." },
  certifier: { name: "Mara Okafor, QS", blurb: "Independent certifier. Approves certificates, rules on defects." },
  sparks: { name: "Sparks Electrical", blurb: "Tier-1 subcontractor under Halden." },
  wireworks: { name: "Wireworks Ltd", blurb: "Tier-2: sub-subcontractor under Sparks." },
  coldline: { name: "Coldline HVAC", blurb: "Tier-1 subcontractor under Halden." },
  stepin: { name: "Northgate Builders", blurb: "Steps in if Halden goes bust." },
};

/** Demo timings, short enough to watch: defects period 2 min, claim window 90 s. */
export const DEMO_DEFECTS_SECONDS = 120n;
export const DEMO_CLAIM_WINDOW_SECONDS = 90n;

// Aevum's gas price is ~1 gwei; a local anvil fork can run 10x higher. DEMO_GAS_SCALE covers that.
const GAS_SCALE = BigInt(Math.max(1, Math.round(Number(process.env.DEMO_GAS_SCALE ?? 1))));
// At ~1 gwei a demo party spends well under 0.001 tQDAY; the client sends the most transactions.
const GAS_PER_PERSONA = parseEther("0.0015") * GAS_SCALE;
const OWNER_GAS = parseEther("0.004") * GAS_SCALE;
// The client is funded just before each payment (not up front), so an abandoned demo strands almost nothing.
// A new demo needs the treasury to hold at least this much: both certificates ($46,000 + $52,000 at demo scale).
const MIN_TREASURY_TUSD8 = 100_000n;

const multicall3Abi = parseAbi([
  "struct Call3Value { address target; bool allowFailure; uint256 value; bytes callData; }",
  "struct Result { bool success; bytes returnData; }",
  "function aggregate3Value(Call3Value[] calls) payable returns (Result[] returnData)",
]);
const MULTICALL3: Address = "0xcA11bde05977b3631167028862bE2a173976CA11";

export function demoNetwork(): Network {
  return networkByKey(process.env.DEMO_NETWORK) ?? defaultNetwork;
}

function secret(): string {
  const s = process.env.DEMO_SECRET?.trim();
  if (!s || s.length < 32) throw new DemoError("Demo mode is not configured (DEMO_SECRET).", 503);
  return s;
}

function treasury(): PrivateKeyAccount {
  const raw = process.env.DEMO_TREASURY_KEY?.trim() ?? "";
  const key = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
  if (!isHex(key) || key.length !== 66) throw new DemoError("Demo mode is not configured (DEMO_TREASURY_KEY).", 503);
  return privateKeyToAccount(key);
}

export class DemoError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function newSessionId(): string {
  return randomBytes(16).toString("hex");
}

export function isSessionId(s: unknown): s is string {
  return typeof s === "string" && /^[0-9a-f]{32}$/.test(s);
}

export function personaAccount(session: string, persona: Persona): PrivateKeyAccount {
  const key = keccak256(encodePacked(["string", "string", "string"], [secret(), session, persona]));
  return privateKeyToAccount(key);
}

export function personaAddresses(session: string): Record<Persona, Address> {
  return Object.fromEntries(PERSONAS.map((p) => [p, personaAccount(session, p).address])) as Record<Persona, Address>;
}

export function clients() {
  const net = demoNetwork();
  if (!net.ringfence) throw new DemoError(`Ringfence is not deployed on ${net.label}.`, 503);
  // The public Aevum RPC occasionally drops a request; retry with backoff before giving up.
  const transport = http(net.chain.rpcUrls.default.http[0], { retryCount: 5, retryDelay: 800, timeout: 30_000 });
  const pub = createPublicClient({ chain: net.chain, transport });
  const wallet = (account: PrivateKeyAccount) => createWalletClient({ account, chain: net.chain, transport });
  return { net, rf: net.ringfence, pub, wallet };
}

/** Send a contract write as `account`, wait for it, return the hash. Legacy txs, like the kit. */
export async function send(
  account: PrivateKeyAccount,
  req: { address: Address; abi: readonly unknown[]; functionName: string; args?: readonly unknown[]; value?: bigint },
): Promise<Hex> {
  const { pub, wallet } = clients();
  // Before broadcast: safe to retry on network errors (a contract revert is not retried).
  // After broadcast: only the receipt wait is retried, so a retry can never send twice.
  let hash: Hex | undefined;
  for (let attempt = 1; !hash; attempt++) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { request } = await pub.simulateContract({ ...(req as any), account });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      hash = await wallet(account).writeContract({ ...(request as any), type: "legacy" });
    } catch (e) {
      if (!isTransient(e) || attempt >= 4) throw e;
      await sleep(1_500 * attempt);
    }
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 90_000, retryCount: 10 });
      if (receipt.status !== "success") throw new DemoError(`Transaction reverted: ${hash}`, 502);
      return hash;
    } catch (e) {
      if (e instanceof DemoError || attempt >= 4) throw e;
      await sleep(2_000 * attempt);
    }
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Network trouble talking to the RPC, as opposed to the contract saying no. */
function isTransient(e: unknown): boolean {
  const s = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/revert|ContractFunctionRevertedError|insufficient funds/i.test(s)) return false;
  return /HTTP request failed|HttpRequestError|timed? ?out|fetch failed|ECONNRESET|socket|429|50[234]|nonce too low|already known/i.test(s);
}

// ───────────── rate limits (best effort, per instance) ─────────────

const starts = new Map<string, number[]>();
let dayKey = "";
let dayCount = 0;
const PER_IP_PER_HOUR = Number(process.env.DEMO_PER_IP_PER_HOUR ?? 6);
const PER_DAY = Number(process.env.DEMO_PER_DAY ?? 150);

export function checkStartLimit(ip: string) {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dayKey) {
    dayKey = today;
    dayCount = 0;
  }
  if (dayCount >= PER_DAY) throw new DemoError("The demo has hit today's limit. Try again tomorrow or connect a wallet.", 429);
  const recent = (starts.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= PER_IP_PER_HOUR) throw new DemoError("Too many demos from this address in the last hour.", 429);
  recent.push(now);
  starts.set(ip, recent);
  dayCount++;
}

// ───────────── start a demo ─────────────

export interface DemoStart {
  session: string;
  projectId: string;
  personas: Record<Persona, Address>;
  txs: { label: string; hash: Hex }[];
}

export type DemoEvent =
  | { type: "round"; n: number; label: string }
  | { type: "tx"; label: string; hash: Hex }
  | { type: "done"; result: DemoStart }
  | { type: "error"; error: string };

export async function startDemo(emit: (e: DemoEvent) => void = () => {}): Promise<DemoStart> {
  const { pub, rf } = clients();
  const session = newSessionId();
  const people = personaAddresses(session);
  const acct = (p: Persona) => personaAccount(session, p);
  const t = treasury();
  const txs: { label: string; hash: Hex }[] = [];
  const push = (label: string, hash: Hex) => {
    txs.push({ label, hash });
    emit({ type: "tx", label, hash });
  };

  emit({ type: "round", n: 0, label: "Checking the demo treasury" });
  const [gasBal, tokBal] = await Promise.all([
    pub.getBalance({ address: t.address }),
    pub.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [t.address] }),
  ]);
  const gasNeeded = GAS_PER_PERSONA * BigInt(PERSONAS.length - 1) + OWNER_GAS + parseEther("0.002");
  if (gasBal < gasNeeded || tokBal < MIN_TREASURY_TUSD8) {
    throw new DemoError("The demo treasury is empty right now. Connect a wallet instead, or try again later.", 503);
  }

  // Four rounds instead of seven sequential waits. Within a round, one account's transactions
  // get consecutive nonces; different accounts run side by side.
  const calls = PERSONAS.map((p) => ({
    target: people[p],
    allowFailure: false,
    value: p === "owner" ? OWNER_GAS : GAS_PER_PERSONA,
    callData: "0x" as Hex,
  }));
  const value = calls.reduce((s, c) => s + c.value, 0n);

  // Round 1: gas for all 7 parties (one Multicall3 transaction). The client's tUSD8 arrives when it pays.
  emit({ type: "round", n: 1, label: "Funding the seven demo parties" });
  const r1 = await sendBatch(t, [
    { address: MULTICALL3, abi: multicall3Abi, functionName: "aggregate3Value", args: [calls], value },
  ]);
  push("Treasury tops up gas for 7 demo parties", r1[0].hash);
  emit({ type: "round", n: 2, label: "The client creates the project" });

  // Round 2: the client creates the project (Halden's own package: $20,000, 5% retention)
  // and lets Ringfence collect approved certificates.
  const r2 = await sendBatch(acct("owner"), [
    {
      address: rf,
      abi: ringfenceAbi,
      functionName: "createProject",
      args: ["Riverside Clinic, Block B (demo)", people.contractor, people.certifier, 20_000n, 500, DEMO_DEFECTS_SECONDS, DEMO_CLAIM_WINDOW_SECONDS],
    },
    { address: TUSD8, abi: erc20Abi, functionName: "approve", args: [rf, maxUint256] },
  ]);
  push("Client creates the project", r2[0].hash);
  push("Client approves Ringfence to collect certified amounts", r2[1].hash);
  // Read our own project id from our own receipt: concurrent demos can't mix them up.
  const created = parseEventLogs({ abi: ringfenceAbi, logs: r2[0].logs, eventName: "ProjectCreated" })[0];
  if (!created) throw new DemoError("Project creation didn't emit ProjectCreated.", 502);
  const projectId = created.args.projectId;

  // Round 3: Halden adds Sparks and Coldline (tier 1).
  emit({ type: "round", n: 3, label: "Halden signs up its subcontractors" });
  const r3 = await sendBatch(acct("contractor"), [
    { address: rf, abi: ringfenceAbi, functionName: "addPackage", args: [projectId, 0, people.sparks, 100_000n, 500, "Sparks Electrical"] },
    { address: rf, abi: ringfenceAbi, functionName: "addPackage", args: [projectId, 0, people.coldline, 60_000n, 500, "Coldline HVAC"] },
  ]);
  push("Halden adds Sparks Electrical (tier 1, $100,000, 5% retention)", r3[0].hash);
  push("Halden adds Coldline HVAC (tier 1, $60,000, 5% retention)", r3[1].hash);
  emit({ type: "round", n: 4, label: "Sparks signs up its own subcontractor" });

  // Round 4: Sparks adds Wireworks under itself (tier 2). Package ids: 0 Halden, 1 Sparks, 2 Coldline, 3 Wireworks.
  const r4 = await sendBatch(acct("sparks"), [
    { address: rf, abi: ringfenceAbi, functionName: "addPackage", args: [projectId, 1, people.wireworks, 40_000n, 300, "Wireworks Ltd"] },
  ]);
  push("Sparks adds Wireworks (tier 2, $40,000, 3% retention)", r4[0].hash);

  const result = { session, projectId: projectId.toString(), personas: people, txs };
  emit({ type: "done", result });
  return result;
}

type WriteReq = { address: Address; abi: readonly unknown[]; functionName: string; args?: readonly unknown[]; value?: bigint };

/**
 * Send several transactions from one account with consecutive nonces, then wait for all of them.
 * Each is simulated first (transient RPC errors retried); a revert stops the batch before anything is sent after it.
 */
async function sendBatch(account: PrivateKeyAccount, reqs: WriteReq[]) {
  const { pub, wallet } = clients();
  let nonce = await withRetry(() => pub.getTransactionCount({ address: account.address, blockTag: "pending" }));
  const hashes: Hex[] = [];
  for (const req of reqs) {
    const n = nonce++;
    hashes.push(
      await withRetry(async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const gas = await pub.estimateContractGas({ ...(req as any), account });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return wallet(account).writeContract({ ...(req as any), account, nonce: n, gas: (gas * 13n) / 10n, type: "legacy" });
      }),
    );
  }
  return Promise.all(
    hashes.map(async (hash) => {
      const receipt = await withRetry(() => pub.waitForTransactionReceipt({ hash, timeout: 90_000, retryCount: 10 }));
      if (receipt.status !== "success") throw new DemoError(`Transaction reverted: ${hash}`, 502);
      return { hash, logs: receipt.logs };
    }),
  );
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isTransient(e) || attempt >= 4) throw e;
      await sleep(1_500 * attempt);
    }
  }
}

// ───────────── act ─────────────

export type DemoAction =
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
  | { type: "sweep" }
  | { type: "abandon" };

/** The two certificates of the demo story. Package ids: 0 Halden, 1 Sparks, 2 Coldline, 3 Wireworks. */
const PERIODS: Record<1 | 2, { packageId: number; gross: bigint }[]> = {
  // $46,000: Halden 4,000; Sparks 30,000 of which Wireworks 10,000; Coldline 12,000
  1: [
    { packageId: 0, gross: 4_000n },
    { packageId: 1, gross: 30_000n },
    { packageId: 3, gross: 10_000n },
    { packageId: 2, gross: 12_000n },
  ],
  // $52,000: Halden 6,000; Sparks 28,000 of which Wireworks 14,000; Coldline 18,000
  2: [
    { packageId: 0, gross: 6_000n },
    { packageId: 1, gross: 28_000n },
    { packageId: 3, gross: 14_000n },
    { packageId: 2, gross: 18_000n },
  ],
};

// Halden's "creditors" are the demo treasury, so the demo money is recycled rather than burned.
const creditors = (): Address => treasury().address;

function amountArg(s: string): bigint {
  if (!/^\d{1,12}$/.test(s)) throw new DemoError("Amount must be a whole number of demo dollars.");
  return BigInt(s);
}

export async function act(session: string, projectId: bigint, action: DemoAction): Promise<{ hashes: Hex[] }> {
  const { pub, rf } = clients();
  const people = personaAddresses(session);
  const acct = (p: Persona) => personaAccount(session, p);

  const project = await pub.readContract({ address: rf, abi: ringfenceAbi, functionName: "getProject", args: [projectId] });
  if (project.owner.toLowerCase() !== people.owner.toLowerCase()) {
    throw new DemoError("This demo session doesn't own that project.", 403);
  }
  const contractorNow = project.contractor.toLowerCase() === people.stepin.toLowerCase() ? "stepin" : "contractor";
  const payeeOf = async (claimId: number): Promise<Persona> => {
    const c = await pub.readContract({ address: rf, abi: ringfenceAbi, functionName: "getClaim", args: [projectId, claimId] });
    const k = await pub.readContract({ address: rf, abi: ringfenceAbi, functionName: "getPackage", args: [projectId, c.packageId] });
    const hit = PERSONAS.find((p) => people[p].toLowerCase() === k.payee.toLowerCase());
    if (!hit) throw new DemoError("Unknown payee.");
    return hit;
  };
  const R = { address: rf, abi: ringfenceAbi } as const;

  switch (action.type) {
    case "submit": {
      const lines = PERIODS[action.period];
      if (!lines) throw new DemoError("Unknown period.");
      // Idempotency: never stack a second certificate while one is still waiting, and never repeat a period.
      const statuses = await Promise.all(
        Array.from({ length: Number(project.certCount) }, (_, i) =>
          pub.readContract({ ...R, functionName: "getCertificate", args: [projectId, i + 1] }).then(([c]) => Number(c.status)),
        ),
      );
      if (statuses.some((st) => st === 1 || st === 2)) throw new DemoError("A certificate is already waiting for approval or payment.", 409);
      const live = statuses.filter((st) => st === 1 || st === 2 || st === 3).length;
      if (live >= action.period) throw new DemoError(`Certificate for period ${action.period} has already been submitted.`, 409);
      const note = keccak256(encodePacked(["string", "uint8"], ["Valuation, period", action.period]));
      return { hashes: [await send(acct(contractorNow), { ...R, functionName: "submitCertificate", args: [projectId, lines, note] })] };
    }
    case "approve":
      return { hashes: [await send(acct("certifier"), { ...R, functionName: "approveCertificate", args: [projectId, action.certId] })] };
    case "reject":
      return {
        hashes: [
          await send(acct("certifier"), {
            ...R,
            functionName: "rejectCertificate",
            args: [projectId, action.certId, keccak256(encodePacked(["string"], ["Over-valued"]))],
          }),
        ],
      };
    case "fund": {
      const [c] = await pub.readContract({ ...R, functionName: "getCertificate", args: [projectId, action.certId] });
      if (Number(c.status) !== 2) throw new DemoError("That certificate isn't approved and unpaid.", 409);
      // Just-in-time: the treasury sends the client exactly what this certificate needs, then the client pays.
      const hashes: Hex[] = [];
      const have = await pub.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [people.owner] });
      if (have < c.total) {
        hashes.push(await send(treasury(), { address: TUSD8, abi: erc20Abi, functionName: "transfer", args: [people.owner, c.total - have] }));
      }
      hashes.push(await send(acct("owner"), { ...R, functionName: "fundCertificate", args: [projectId, action.certId, c.total] }));
      return { hashes };
    }
    case "bust": {
      // Halden goes bust: its wallet is emptied to creditors and the client brings in Northgate.
      const hashes: Hex[] = [];
      const bal = await pub.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [people.contractor] });
      if (bal > 0n) {
        hashes.push(await send(acct("contractor"), { address: TUSD8, abi: erc20Abi, functionName: "transfer", args: [creditors(), bal] }));
      }
      if (contractorNow === "contractor") {
        hashes.push(await send(acct("owner"), { ...R, functionName: "replaceContractor", args: [projectId, people.stepin] }));
      }
      return { hashes };
    }
    case "complete":
      return { hashes: [await send(acct("certifier"), { ...R, functionName: "certifyCompletion", args: [projectId] })] };
    case "raise":
      return {
        hashes: [
          await send(acct("owner"), {
            ...R,
            functionName: "raiseDefect",
            args: [
              projectId,
              action.packageId,
              amountArg(action.amount),
              keccak256(encodePacked(["string"], ["Snagging list: faulty socket circuits, level 2"])),
            ],
          }),
        ],
      };
    case "accept":
      return { hashes: [await send(acct(await payeeOf(action.claimId)), { ...R, functionName: "acceptDefect", args: [projectId, action.claimId] })] };
    case "dispute":
      return { hashes: [await send(acct(await payeeOf(action.claimId)), { ...R, functionName: "disputeDefect", args: [projectId, action.claimId] })] };
    case "resolve":
      return {
        hashes: [
          await send(acct("certifier"), { ...R, functionName: "resolveDefect", args: [projectId, action.claimId, amountArg(action.award)] }),
        ],
      };
    case "lapse":
      return { hashes: [await send(acct("owner"), { ...R, functionName: "lapseDefect", args: [projectId, action.claimId] })] };
    case "release":
      // Anyone may release; the owner persona pays the gas so the subcontractor doesn't have to.
      return { hashes: [await send(acct("owner"), { ...R, functionName: "releaseRetention", args: [projectId, action.packageId] })] };
    case "sweep":
    case "abandon": {
      // sweep: once every party has been paid in full, return each demo wallet's test tUSD8 to the treasury.
      // abandon: the visitor started a new demo; return whatever this unfinished one paid out (retention stays in the contract).
      if (action.type === "sweep") {
        const pkgs = await pub.readContract({ ...R, functionName: "getPackages", args: [projectId] });
        if (pkgs.some((k) => k.retentionHeld > 0n)) throw new DemoError("Retention is still held; finish the story first.", 409);
      }
      const t = treasury().address;
      const sends = await Promise.all(
        PERSONAS.map(async (p) => {
          const a = people[p];
          const [bal, gas] = await Promise.all([
            pub.readContract({ address: TUSD8, abi: erc20Abi, functionName: "balanceOf", args: [a] }),
            pub.getBalance({ address: a }),
          ]);
          if (bal === 0n || gas === 0n) return null;
          return send(acct(p), { address: TUSD8, abi: erc20Abi, functionName: "transfer", args: [t, bal] }).catch(() => null);
        }),
      );
      return { hashes: sends.filter((h): h is Hex => Boolean(h)) };
    }
    default:
      throw new DemoError("Unknown action.");
  }
}

export function personaFromAddress(session: string, who: Address): Persona | undefined {
  const people = personaAddresses(session);
  return PERSONAS.find((p) => people[p].toLowerCase() === who.toLowerCase());
}
