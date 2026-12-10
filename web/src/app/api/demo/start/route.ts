import { checkStartLimit, DemoError, startDemo, type DemoEvent } from "@/lib/server/demo";
import { explain } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 300;

function clientIp(req: Request): string {
  const header = process.env.TRUSTED_IP_HEADER?.trim();
  const v = (header && req.headers.get(header)) || req.headers.get("x-forwarded-for") || "local";
  return v.split(",")[0].trim();
}

/**
 * Create a fresh demo project with its own set of demo wallets. Every step is a real transaction.
 * Streams newline-delimited JSON events so the page can show each transaction as it confirms.
 */
export async function POST(req: Request) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: DemoEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        checkStartLimit(clientIp(req));
        await startDemo(send);
      } catch (e) {
        console.error("[demo/start]", e);
        send({ type: "error", error: e instanceof DemoError ? e.message : explain(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
