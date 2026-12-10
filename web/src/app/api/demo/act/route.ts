import { NextResponse } from "next/server";
import { act, DemoError, isSessionId, type DemoAction } from "@/lib/server/demo";
import { explain } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 300;

const TYPES = new Set([
  "submit", "approve", "reject", "fund", "bust", "complete", "raise", "accept", "dispute", "resolve", "lapse", "release", "sweep", "abandon",
]);

/** Perform one demo action as the right party. The session may only act on the project it created. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { session?: unknown; projectId?: unknown; action?: DemoAction };
    if (!isSessionId(body.session)) throw new DemoError("Missing or invalid demo session.", 401);
    if (typeof body.projectId !== "string" || !/^\d{1,10}$/.test(body.projectId)) throw new DemoError("Bad project id.");
    if (!body.action || !TYPES.has(body.action.type)) throw new DemoError("Unknown action.");
    const out = await act(body.session, BigInt(body.projectId), body.action);
    return NextResponse.json(out);
  } catch (e) {
    const status = e instanceof DemoError ? e.status : 500;
    console.error("[demo/act]", e);
    return NextResponse.json({ error: e instanceof DemoError ? e.message : explain(e) }, { status });
  }
}
