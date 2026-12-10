import { NextResponse } from "next/server";
import { isHex, type Hex } from "viem";
import { clients, DemoError } from "@/lib/server/demo";
import { ringfenceAbi } from "@/lib/ringfence";
import { explain } from "@/lib/errors";
import { privateKeyToAccount } from "viem/accounts";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Gasless certificate funding. The client signs an EIP-3009 ReceiveWithAuthorization for exactly one
 * certificate (the nonce is bound to it); this route only ever calls Ringfence.fundCertificateWithAuthorization,
 * only for an approved certificate, simulates first, and is rate-limited per IP.
 */
const hits = new Map<string, number[]>();

export async function POST(req: Request) {
  try {
    const ip = (req.headers.get(process.env.TRUSTED_IP_HEADER?.trim() || "x-forwarded-for") ?? "local").split(",")[0].trim();
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= 10) throw new DemoError("Too many gasless payments from this address in the last hour.", 429);
    recent.push(now);
    hits.set(ip, recent);

    const b = (await req.json()) as Record<string, string>;
    if (!/^\d{1,10}$/.test(b.projectId ?? "") || !/^\d{1,6}$/.test(b.certId ?? "")) throw new DemoError("Bad project or certificate.");
    if (!/^\d{1,20}$/.test(b.validAfter ?? "") || !/^\d{1,20}$/.test(b.validBefore ?? "")) throw new DemoError("Bad validity window.");
    if (!isHex(b.r) || !isHex(b.s) || !/^\d{1,3}$/.test(b.v ?? "")) throw new DemoError("Bad signature.");
    const validBefore = BigInt(b.validBefore);
    if (validBefore > BigInt(Math.floor(now / 1000)) + 3600n) throw new DemoError("Signature window too long (max 1 hour).");

    const { pub, wallet, rf } = clients();
    const [cert] = await pub.readContract({ address: rf, abi: ringfenceAbi, functionName: "getCertificate", args: [BigInt(b.projectId), Number(b.certId)] });
    if (Number(cert.status) !== 2) throw new DemoError("That certificate isn't approved and unpaid.", 409);

    const raw = process.env.DEMO_TREASURY_KEY?.trim() ?? "";
    const relayer = privateKeyToAccount((raw.startsWith("0x") ? raw : `0x${raw}`) as Hex);
    const { request } = await pub.simulateContract({
      address: rf,
      abi: ringfenceAbi,
      functionName: "fundCertificateWithAuthorization",
      args: [BigInt(b.projectId), Number(b.certId), BigInt(b.validAfter), validBefore, Number(b.v), b.r as Hex, b.s as Hex],
      account: relayer,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hash = await wallet(relayer).writeContract({ ...(request as any), type: "legacy" });
    const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 90_000, retryCount: 10 });
    if (receipt.status !== "success") throw new DemoError(`Transaction reverted: ${hash}`, 502);
    return NextResponse.json({ hash });
  } catch (e) {
    console.error("[relay/fund]", e);
    const status = e instanceof DemoError ? e.status : 500;
    return NextResponse.json({ error: e instanceof DemoError ? e.message : explain(e) }, { status });
  }
}
