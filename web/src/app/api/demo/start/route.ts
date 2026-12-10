import { NextResponse } from "next/server";
import { checkStartLimit, DemoError, startDemo } from "@/lib/server/demo";
import { explain } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 300;

function clientIp(req: Request): string {
  const header = process.env.TRUSTED_IP_HEADER?.trim();
  const v = (header && req.headers.get(header)) || req.headers.get("x-forwarded-for") || "local";
  return v.split(",")[0].trim();
}

/** Create a fresh demo project with its own set of demo wallets. Every step is a real transaction. */
export async function POST(req: Request) {
  try {
    checkStartLimit(clientIp(req));
    const out = await startDemo();
    return NextResponse.json(out);
  } catch (e) {
    const status = e instanceof DemoError ? e.status : 500;
    console.error("[demo/start]", e);
    return NextResponse.json({ error: e instanceof DemoError ? e.message : explain(e) }, { status });
  }
}
