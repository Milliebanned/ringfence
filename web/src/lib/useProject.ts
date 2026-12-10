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
    () => createPublicClient({ chain: net.chain, transport: http(net.chain.rpcUrls.default.http[0]) }) as PublicClient,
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
  });
}

export interface TimelineItem {
  name: string;
  args: Record<string, unknown>;
  hash: Hex;
  block: bigint;
  logIndex: number;
}

/**
 * Every Ringfence event for this project (projectId is the first indexed topic of every event).
 * Scans from the deploy block in 1,000-block chunks, then only new blocks on each refresh.
 */
const cache = new Map<string, { scanned: bigint; items: TimelineItem[] }>();

export function useTimeline(id: bigint | undefined) {
  const { net } = useNetwork();
  const client = usePublic();
  return useQuery<TimelineItem[]>({
    queryKey: ["timeline", net.key, net.ringfence, id?.toString()],
    enabled: Boolean(net.ringfence && id),
    refetchInterval: 4_000,
    queryFn: async () => {
      const key = `${net.key}:${net.ringfence}:${id}`;
      const latest = await client.getBlockNumber();
      const start = cache.get(key) ?? { scanned: (net.deployBlock ?? latest - 5_000n) - 1n, items: [] };
      const items = [...start.items];
      const topic = pad(toHex(id!), { size: 32 });
      for (let from = start.scanned + 1n; from <= latest; from += MAX_LOG_RANGE) {
        const to = from + MAX_LOG_RANGE - 1n > latest ? latest : from + MAX_LOG_RANGE - 1n;
        const logs = (await client.request({
          method: "eth_getLogs",
          params: [{ address: net.ringfence!, fromBlock: toHex(from), toBlock: toHex(to), topics: [null, topic] }],
        })) as Log[];
        for (const l of logs) {
          try {
            const d = decodeEventLog({ abi: ringfenceAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
            items.push({
              name: d.eventName,
              args: d.args as Record<string, unknown>,
              hash: l.transactionHash as Hex,
              block: BigInt(l.blockNumber ?? 0),
              logIndex: Number(l.logIndex ?? 0),
            });
          } catch {
            // not ours
          }
        }
      }
      cache.set(key, { scanned: latest, items });
      return items.sort((a, b) => (a.block === b.block ? a.logIndex - b.logIndex : Number(a.block - b.block)));
    },
  });
}
