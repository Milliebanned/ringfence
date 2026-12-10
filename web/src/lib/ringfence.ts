import { ringfenceAbi, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { formatUnits, parseAbiItem, type Address, type Hex, type PublicClient } from "viem";

export { ringfenceAbi };
export const TUSD8 = TUSD8_ADDRESS as Address;

export const CERT_STATUS = ["None", "Submitted", "Approved", "Paid", "Rejected", "Withdrawn"] as const;
export const CLAIM_STATUS = ["None", "Raised", "Disputed", "Accepted", "Resolved", "Lapsed"] as const;
export type CertStatus = (typeof CERT_STATUS)[number];
export type ClaimStatus = (typeof CLAIM_STATUS)[number];

export interface Project {
  id: bigint;
  owner: Address;
  contractor: Address;
  certifier: Address;
  defectsPeriod: bigint;
  claimWindow: bigint;
  completedAt: bigint;
  packageCount: number;
  certCount: number;
  claimCount: number;
  name: string;
}

export interface Package {
  id: number;
  payee: Address;
  parent: number;
  tier: number;
  retentionBps: number;
  contractSum: bigint;
  certified: bigint;
  paid: bigint;
  retentionHeld: bigint;
  reserved: bigint;
  childrenSum: bigint;
  name: string;
}

export interface Line {
  packageId: number;
  gross: bigint;
}

export interface Certificate {
  id: number;
  status: CertStatus;
  submittedAt: bigint;
  decidedAt: bigint;
  total: bigint;
  noteHash: Hex;
  lines: Line[];
  ownShare: bigint[];
  net: bigint[];
  retention: bigint[];
}

export interface Claim {
  id: number;
  status: ClaimStatus;
  packageId: number;
  raisedAt: bigint;
  disputedAt: bigint;
  amount: bigint;
  awarded: bigint;
  evidenceHash: Hex;
}

export interface ProjectState {
  project: Project;
  packages: Package[];
  certificates: Certificate[];
  claims: Claim[];
  heldInContract: bigint;
  now: bigint;
}

/** Read everything the project page shows, in parallel. */
export async function readProject(client: PublicClient, rf: Address, id: bigint): Promise<ProjectState> {
  const [p, pkgs, block] = await Promise.all([
    client.readContract({ address: rf, abi: ringfenceAbi, functionName: "getProject", args: [id] }),
    client.readContract({ address: rf, abi: ringfenceAbi, functionName: "getPackages", args: [id] }),
    client.getBlock(),
  ]);
  const project: Project = {
    id,
    owner: p.owner,
    contractor: p.contractor,
    certifier: p.certifier,
    defectsPeriod: p.defectsPeriod,
    claimWindow: p.claimWindow,
    completedAt: p.completedAt,
    packageCount: Number(p.packageCount),
    certCount: Number(p.certCount),
    claimCount: Number(p.claimCount),
    name: p.name,
  };
  const packages: Package[] = pkgs.map((k, i) => ({
    id: i,
    payee: k.payee,
    parent: Number(k.parent),
    tier: Number(k.tier),
    retentionBps: Number(k.retentionBps),
    contractSum: k.contractSum,
    certified: k.certified,
    paid: k.paid,
    retentionHeld: k.retentionHeld,
    reserved: k.reserved,
    childrenSum: k.childrenSum,
    name: k.name,
  }));

  const certIds = Array.from({ length: project.certCount }, (_, i) => i + 1);
  const claimIds = Array.from({ length: project.claimCount }, (_, i) => i + 1);
  const [certs, previews, claims] = await Promise.all([
    Promise.all(
      certIds.map((c) =>
        client.readContract({ address: rf, abi: ringfenceAbi, functionName: "getCertificate", args: [id, c] }),
      ),
    ),
    Promise.all(
      certIds.map((c) =>
        client.readContract({ address: rf, abi: ringfenceAbi, functionName: "previewCertificate", args: [id, c] }),
      ),
    ),
    Promise.all(
      claimIds.map((c) => client.readContract({ address: rf, abi: ringfenceAbi, functionName: "getClaim", args: [id, c] })),
    ),
  ]);

  const certificates: Certificate[] = certs.map(([c, lines], i) => ({
    id: i + 1,
    status: CERT_STATUS[Number(c.status)] ?? "None",
    submittedAt: c.submittedAt,
    decidedAt: c.decidedAt,
    total: c.total,
    noteHash: c.noteHash,
    lines: lines.map((l) => ({ packageId: Number(l.packageId), gross: l.gross })),
    ownShare: [...previews[i][0]],
    net: [...previews[i][1]],
    retention: [...previews[i][2]],
  }));

  const claimList: Claim[] = claims.map((c, i) => ({
    id: i + 1,
    status: CLAIM_STATUS[Number(c.status)] ?? "None",
    packageId: Number(c.packageId),
    raisedAt: c.raisedAt,
    disputedAt: c.disputedAt,
    amount: c.amount,
    awarded: c.awarded,
    evidenceHash: c.evidenceHash,
  }));

  const heldInContract = packages.reduce((s, k) => s + k.retentionHeld, 0n);
  return { project, packages, certificates, claims: claimList, heldInContract, now: block.timestamp };
}

// ───────────── roles ─────────────

export type Role = "owner" | "contractor" | "certifier" | "payee" | "viewer";

export function rolesOf(state: ProjectState, who: Address | undefined): { role: Role; packages: number[] }[] {
  if (!who) return [];
  const w = who.toLowerCase();
  const out: { role: Role; packages: number[] }[] = [];
  if (state.project.owner.toLowerCase() === w) out.push({ role: "owner", packages: [] });
  if (state.project.contractor.toLowerCase() === w) out.push({ role: "contractor", packages: [] });
  if (state.project.certifier.toLowerCase() === w) out.push({ role: "certifier", packages: [] });
  const mine = state.packages.filter((k) => k.payee.toLowerCase() === w && k.id !== 0).map((k) => k.id);
  if (mine.length) out.push({ role: "payee", packages: mine });
  return out;
}

// ───────────── timing ─────────────

export function retentionReleasableAt(p: Project): bigint | null {
  return p.completedAt === 0n ? null : p.completedAt + p.defectsPeriod;
}

export type Phase = "building" | "defects" | "releasable";

export function phaseOf(s: ProjectState): Phase {
  const at = retentionReleasableAt(s.project);
  if (at === null) return "building";
  return s.now >= at ? "releasable" : "defects";
}

// ───────────── money ─────────────

export const DECIMALS = 6;

/** tUSD8 with up to 6 decimals, trimmed. */
export function fmt(v: bigint, opts: { min?: number } = {}): string {
  const s = formatUnits(v, DECIMALS);
  const [i, f = ""] = s.split(".");
  const frac = f.replace(/0+$/, "").padEnd(opts.min ?? 0, "0");
  const int = Number(i).toLocaleString("en-US");
  return frac ? `${int}.${frac}` : int;
}

/**
 * Demo projects are scaled 1 : 1,000,000 so the testnet faucet can fund many runs:
 * 1 base unit of tUSD8 (0.000001) stands for $1 of construction work.
 */
export const DEMO_SCALE = 1_000_000n;

export function dollars(v: bigint): string {
  return `$${Number(v).toLocaleString("en-US")}`;
}

export function pct(bps: number): string {
  return `${(bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}

export function short(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function duration(secs: bigint | number): string {
  let s = Number(secs);
  if (s <= 0) return "now";
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

// ───────────── events (timeline) ─────────────

export const EVENTS = {
  ProjectCreated: parseAbiItem(
    "event ProjectCreated(uint256 indexed projectId, address indexed owner, address indexed contractor, address certifier, string name)",
  ),
  PackageAdded: parseAbiItem(
    "event PackageAdded(uint256 indexed projectId, uint32 indexed packageId, uint32 parent, uint8 tier, address payee, uint256 contractSum, uint16 retentionBps, string name)",
  ),
  CertificateSubmitted: parseAbiItem(
    "event CertificateSubmitted(uint256 indexed projectId, uint32 indexed certId, uint256 total, bytes32 noteHash)",
  ),
  CertificateApproved: parseAbiItem("event CertificateApproved(uint256 indexed projectId, uint32 indexed certId)"),
  CertificateRejected: parseAbiItem(
    "event CertificateRejected(uint256 indexed projectId, uint32 indexed certId, bytes32 reasonHash)",
  ),
  CertificateFunded: parseAbiItem(
    "event CertificateFunded(uint256 indexed projectId, uint32 indexed certId, address indexed payer, uint256 total)",
  ),
  Paid: parseAbiItem(
    "event Paid(uint256 indexed projectId, uint32 indexed certId, uint32 indexed packageId, address payee, uint256 ownShare, uint256 net, uint256 retention)",
  ),
  CompletionCertified: parseAbiItem(
    "event CompletionCertified(uint256 indexed projectId, uint64 completedAt, uint64 retentionReleasableAt)",
  ),
  ContractorReplaced: parseAbiItem(
    "event ContractorReplaced(uint256 indexed projectId, address indexed oldContractor, address indexed newContractor)",
  ),
  DefectRaised: parseAbiItem(
    "event DefectRaised(uint256 indexed projectId, uint32 indexed claimId, uint32 indexed packageId, uint256 amount, bytes32 evidenceHash)",
  ),
  DefectAccepted: parseAbiItem("event DefectAccepted(uint256 indexed projectId, uint32 indexed claimId, uint256 amount)"),
  DefectDisputed: parseAbiItem("event DefectDisputed(uint256 indexed projectId, uint32 indexed claimId)"),
  DefectResolved: parseAbiItem(
    "event DefectResolved(uint256 indexed projectId, uint32 indexed claimId, uint256 awarded, uint256 returned)",
  ),
  DefectLapsed: parseAbiItem("event DefectLapsed(uint256 indexed projectId, uint32 indexed claimId, uint256 returned)"),
  RetentionReleased: parseAbiItem(
    "event RetentionReleased(uint256 indexed projectId, uint32 indexed packageId, address indexed payee, uint256 amount)",
  ),
} as const;
