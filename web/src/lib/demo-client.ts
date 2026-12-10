"use client";

import type { Address, Hex } from "viem";

export type Persona = "owner" | "contractor" | "certifier" | "sparks" | "wireworks" | "coldline" | "stepin";

export const PERSONA_ORDER: Persona[] = ["owner", "contractor", "certifier", "sparks", "wireworks", "coldline", "stepin"];

export const PERSONA_INFO: Record<Persona, { name: string; role: string }> = {
  owner: { name: "Riverside Health Trust", role: "Client (owner)" },
  contractor: { name: "Halden Construction", role: "Main contractor" },
  certifier: { name: "Mara Okafor, QS", role: "Independent certifier" },
  sparks: { name: "Sparks Electrical", role: "Tier-1 subcontractor" },
  wireworks: { name: "Wireworks Ltd", role: "Tier-2 subcontractor" },
  coldline: { name: "Coldline HVAC", role: "Tier-1 subcontractor" },
  stepin: { name: "Northgate Builders", role: "Step-in contractor" },
};

export interface DemoSession {
  session: string;
  projectId: string;
  personas: Record<Persona, Address>;
  txs: { label: string; hash: Hex }[];
  network: string;
}

const KEY = "ringfence:demo";

export function loadDemos(): DemoSession[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as DemoSession[];
  } catch {
    return [];
  }
}

export function saveDemo(d: DemoSession) {
  try {
    const all = loadDemos().filter((x) => !(x.projectId === d.projectId && x.network === d.network));
    localStorage.setItem(KEY, JSON.stringify([d, ...all].slice(0, 10)));
  } catch {
    // storage blocked: the demo still works for this page view
  }
}

export function demoFor(network: string, projectId: string): DemoSession | undefined {
  return loadDemos().find((d) => d.network === network && d.projectId === projectId);
}

export function nameOf(d: DemoSession | undefined, who: string): string | undefined {
  if (!d) return undefined;
  const hit = PERSONA_ORDER.find((p) => d.personas[p]?.toLowerCase() === who.toLowerCase());
  return hit ? PERSONA_INFO[hit].name : undefined;
}

export async function demoAct(d: DemoSession, action: Record<string, unknown>): Promise<{ hashes: Hex[] }> {
  const r = await fetch("/api/demo/act", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ session: d.session, projectId: d.projectId, action }),
  });
  const text = await r.text();
  let j: { error?: string; hashes?: Hex[] } | undefined;
  try {
    j = JSON.parse(text);
  } catch {
    // The host cut the request off (Aevum was slow). The transaction may still confirm; the page re-reads the chain.
    throw new Error("Aevum testnet is slow right now. This step may still confirm in a moment; if the page doesn't move on, press the button again.");
  }
  if (!r.ok || !j?.hashes) throw new Error(j?.error ?? `Request failed (${r.status})`);
  return j as { hashes: Hex[] };
}
