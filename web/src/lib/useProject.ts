"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { createPublicClient, decodeEventLog, http, pad, toHex, type Hex, type Log, type PublicClient } from "viem";
import { MAX_LOG_RANGE } from "@aevum-kit/aevum";
import { useNetwork } from "./network";
import { readProject, ringfenceAbi, type ProjectState } from "./ringfence";

export function usePublic(): PublicClient {
  const { net } = useNetwork();
  return useMemo(
    () =>
      createPublicClient({
        chain: net.chain,
        transport: http(net.chain.rpcUrls.default.http[0], { retryCount: 4, retryDelay: 600, timeout: 20_000 }),
      }) as PublicClient,
    [net],
  );
}

/** The whole project, re-read every few seconds (Aevum has no WebSocket RPC). */
export function useProject(id: bigint | undefined) {
  const { net } = useNetwork();
  const client = usePublic();
  return useQuery<ProjectState>({
    queryKey: ["project", net.key, net.ringfence, id?.toString()],
    enabled: Boolean(net.ringfence && id),
    queryFn: () => readProject(client, net.ringfence!, id!),
    refetchInterval: 3_000,
    retry: 6,
    retryDelay: (n) => Math.min(1_000 * 2 ** n, 8_000),
  });
}

/** Find the first block at or after `ts` by interpolation (a handful of reads, not a full scan). */
async function blockAt(client: PublicClient, ts: bigint, latest: { number: bigint; timestamp: bigint }): Promise<bigint> {
  if (ts >= latest.timestamp) return latest.number;
  let hi = latest;
  let lo = await client.getBlock({ blockNumber: latest.number > 200_000n ? latest.number - 200_000n : 0n });
  if (ts <= lo.timestamp) return lo.number;
  for (let i = 0; i < 8 && hi.number - lo.number > 50n; i++) {
    const span = Number(hi.timestamp - lo.timestamp) || 1;
    const guess = lo.number + BigInt(Math.floor((Number(ts - lo.timestamp) / span) * Number(hi.number - lo.number)));
    const mid = await client.getBlock({ blockNumber: guess <= lo.number ? lo.number + 1n : guess >= hi.number ? hi.number - 1n : guess });
    if (mid.timestamp < ts) lo = mid;
    else hi = mid;
  }
  return lo.number;
}

export interface TimelineHints {
  /** Earliest known activity (first certificate) and latest known activity, as unix seconds. */
  firstTs?: bigint;
  lastTs?: bigint;
}

export interface TimelineItem {
  name: string;
  args: Record<string, unknown>;
  hash: Hex;
  block: bigint;
  logIndex: number;
}

const cache = new Map<string, { ranges: [bigint, bigint][]; items: TimelineItem[] }>();

/**
 * Every Ringfence event for this project (projectId is the first indexed topic of every event).
 * Scans only the blocks around the project's own activity, plus the newest blocks for anything new,
 * so the cost doesn't grow with the age of the chain.
 */
export function useTimeline(id: bigint | undefined, hints: TimelineHints = {}) {
  const { net } = useNetwork();
  const client = usePublic();
  const hintKey = `${hints.firstTs ?? ""}-${hints.lastTs ?? ""}`;
  return useQuery<TimelineItem[]>({
    queryKey: ["timeline", net.key, net.ringfence, id?.toString(), hintKey],
    enabled: Boolean(net.ringfence && id),
    refetchInterval: 5_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const key = `${net.key}:${net.ringfence}:${id}`;
      const latest = await client.getBlock();
      const floor = net.deployBlock ?? 0n;
      const prev = cache.get(key) ?? { ranges: [], items: [] };
      const want: [bigint, bigint][] = [];
      // The project's own activity window (padded): creation happens minutes before the first certificate.
      if (hints.firstTs) {
        const a = await blockAt(client, hints.firstTs - 900n, latest);
        const b = hints.lastTs ? await blockAt(client, hints.lastTs + 900n, latest) : latest.number;
        want.push([a > floor ? a : floor, b]);
      }
      // Always the newest blocks (a project just created, or anything new).
      const recent = latest.number > 3_000n ? latest.number - 3_000n : 0n;
      want.push([recent > floor ? recent : floor, latest.number]);

      const covered = (n: bigint) => prev.ranges.some(([a, b]) => n >= a && n <= b);
      const items = [...prev.items];
      const seen = new Set(items.map((i) => `${i.hash}-${i.logIndex}`));
      const topic = pad(toHex(id!), { size: 32 });
      for (const [a, b] of want) {
        for (let from = a; from <= b; from += MAX_LOG_RANGE) {
          const to = from + MAX_LOG_RANGE - 1n > b ? b : from + MAX_LOG_RANGE - 1n;
          if (covered(from) && covered(to)) continue;
          const logs = (await client.request({
            method: "eth_getLogs",
            params: [{ address: net.ringfence!, fromBlock: toHex(from), toBlock: toHex(to), topics: [null, topic] }],
          })) as Log[];
          for (const l of logs) {
            const k = `${l.transactionHash}-${Number(l.logIndex ?? 0)}`;
            if (seen.has(k)) continue;
            try {
              const d = decodeEventLog({ abi: ringfenceAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
              items.push({
                name: d.eventName,
                args: d.args as Record<string, unknown>,
                hash: l.transactionHash as Hex,
                block: BigInt(l.blockNumber ?? 0),
                logIndex: Number(l.logIndex ?? 0),
              });
              seen.add(k);
            } catch {
              // not ours
            }
          }
        }
      }
      // Remember what's been scanned, except the newest 20 blocks (they may still gain logs).
      const safe = latest.number > 20n ? latest.number - 20n : 0n;
      cache.set(key, { ranges: [...prev.ranges, ...want.map(([a, b]) => [a, b < safe ? b : safe] as [bigint, bigint])], items });
      return items.sort((x, y) => (x.block === y.block ? x.logIndex - y.logIndex : Number(x.block - y.block)));
    },
  });
}
