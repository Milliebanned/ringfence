# DoraHacks submission text

Paste each block into the matching field. Links are live.

## Name
Ringfence

## One-liner
Construction payments the main contractor can't sit on: when the client pays, every party down to tier-2 subcontractors is paid in the same transaction, and retention stays ring-fenced in the project.

## Links
- Live app: https://ringfence-ecru.vercel.app (guided demo, no wallet)
- Repo: https://github.com/Milliebanned/ringfence
- Contract (Aevum testnet 44005): 0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211
- Full on-chain run (22 transactions): https://github.com/Milliebanned/ringfence/blob/main/PROOF.md
- Judging guide: https://github.com/Milliebanned/ringfence/blob/main/JUDGE.md
- Demo video: <add YouTube/Loom link>

## Track
Decentralized Payments (also fits "another business payment tool")

## Description

**The problem.** On a building site, money flows down a chain: client → main contractor → subcontractor → their subcontractor. Every link can hold it, and 5–10% of each payment is held back as "retention" on the main contractor's books. Late payment costs US construction $437B a year (Rabbet 2026); 92% of subcontractors paid their own staff out of pocket last year while waiting (Siteline 2026). When the UK's Carillion collapsed, it was holding about £800m of subcontractors' retention (BESA, reported by Cooling Post and Construction News). Ring-fenced project bank accounts fix this (subs paid in 15–18 days instead of 64, protected from insolvency), but they need trust deeds, banks and auditors; Queensland paused its version in 2025 over the admin burden.

**Who it's for.** The owner of a 10–20-person electrical or mechanical subcontractor, tier 1 or 2, who waits 56 days on average to be paid (Billd 2025) and carries retention for months or years.

**What it does.** The contractor submits a payment certificate listing what every party earned, sub-subcontractors included. An independent certifier approves it. When the client pays the exact total, the Ringfence contract pays every party its own share directly in that same transaction, and holds each party's retention per party. Defect claims are capped at a party's own retention and lapse if nobody rules. After the defects period anyone can release retention, and it can only go to its owner. If the main contractor goes bust, the client appoints a step-in contractor and nothing changes for the subcontractors.

**Before → after.** Paid 56 days after the work on average (Billd 2025) → paid in the client's transaction. Retention on the contractor's books, lost in insolvency → ring-fenced per party, released automatically.

## How it's built (technical quality & platform integration)
- `Ringfence.sol` on Aevum testnet, paying in tUSD8. No owner, admin, pause or upgrade; SafeERC20; nonReentrant; Shanghai-safe bytecode.
- Payment tree: tier-2 shares are carved out of their tier-1 parent and both are paid in the client's transaction.
- EIP-3009 `receiveWithAuthorization` funding bound to one certificate (client needs no gas; can't be replayed or redirected).
- Tests: 48 unit/fuzz tests, 3 invariants (128,000 random calls per run, including a stranger attacking every function), a fork test on the real tUSD8, and browser end-to-end tests that click through the whole demo on Aevum. CI on every push.
- Demo server: per-session wallets derived from a secret, gas top-ups through Aevum's Multicall3, transactions batched with explicit nonces, RPC retries only before broadcast (can never pay twice), streamed progress.
- Reads: 1,000-block chunked logs, HTTPS polling (Aevum has no WebSocket RPC), legacy transactions.

## Safety, trust and controls
- Money can only go to a package's own payee, or to the client through a settled claim.
- Claims capped; silence favours the subcontractor (lapse); retention locked until the defects period ends.
- Attack lab in the app: eight cheating attempts simulated against the live contract, each blocked with the contract's own error.
- Threat model and every guarantee ↔ test: SECURITY.md.

## What's real vs. demo
Every payment, claim and release is a real Aevum testnet transaction in tUSD8. Demo companies are fictional; demo amounts are scaled 1 : 1,000,000. Valuations and defect evidence are hashes of placeholder text. Test tokens only; not audited.

## Team
Solo builder.

---

# Demo video script (3:00, demo-first)

Record at 1440×900, browser zoom 110%, notifications off. Start a fresh demo project just before recording; speed up the setup and the defects-period wait in editing.

| Time | On screen | Narration |
|---|---|---|
| 0:00–0:12 | Project page: press **Do it** on "The client pays $46,000"; the four parties light up as paid; open the explorer link | "One payment. Four companies paid. Same transaction. This is Ringfence, live on QDay Aevum." |
| 0:12–0:35 | Landing hero (tier blocks, headline), then the figures section | "On a building site the client pays the contractor, who pays the electrician weeks later, who pays their sub later still. Late payment costs US construction $437 billion a year. 92% of subcontractors paid staff out of their own pocket while waiting." |
| 0:35–0:50 | Insolvency section (Today vs Ringfence) | "And retention, 5% of every payment, sits on the contractor's books. When Carillion collapsed, it was holding about £800 million of it." |
| 0:50–1:05 | Launch app → Guided demo → Start; the build log streams transactions | "Here's a hospital extension: a client, a main contractor, an independent certifier and three subcontractors two tiers deep. Every step is a real transaction." |
| 1:05–1:35 | Certificate submitted → approved → paid; money tree and certificate table | "The contractor certifies what everyone earned. The certifier approves. The client pays once, and the contract pays every party directly, Wireworks included, the tier-2 sub. Retention stays ring-fenced, per party." |
| 1:35–1:55 | **Halden goes bust**; the tree shows "replaced by Northgate"; retention unchanged | "Now the main contractor goes bust. Its wallet is emptied; the client brings in a new contractor. The subcontractors' retention hasn't moved, because the contractor never held it." |
| 1:55–2:20 | Defect claim → dispute → certifier awards part | "After completion the client claims $1,200 for faulty sockets. It can only touch Sparks' own retention. Sparks disputes; the certifier awards $400. If nobody ruled, the claim would lapse back to Sparks." |
| 2:20–2:35 | Countdown ends → release; "every party paid in full" | "When the defects period ends, anyone can release retention, and it can only go to its owner." |
| 2:35–2:50 | Attack lab: Run all attacks, all blocked | "Try to cheat it: self-approval, overpaying yourself, underpaying, claiming too much, a hidden tier-three company. The live contract refuses every one." |
| 2:50–3:00 | Landing final CTA + links | "No admin key. Tested with 128,000 random attack calls. Try it in three minutes, no wallet: ringfence-ecru.vercel.app." |

---

# Demo Day (live, 3–5 min) and Q&A

Run order: start a demo project **before** the call (setup ~1 min), then do steps live from "client pays". Keep a second, completed project open in another tab (e.g. project #5) for the release and attack lab in case of RPC delays.

| Likely question | Answer |
|---|---|
| How is this different from an escrow app? | Escrow holds one payer's money for one payee. Ringfence is a payment *tree*: one client payment is split across every tier in the same transaction, tier-2 shares carved out of tier 1, and each party's retention is ring-fenced per party with capped, lapsing claims. |
| Who uses stablecoins in construction today? | Almost nobody yet. The first users are cross-border subcontracting (e.g. Gulf mega-projects where contractors chased late payments for two years) and regulated dollar stablecoins under the US GENIUS Act. The ring-fence logic also works with any tokenised dollar a bank issues. |
| What if the certifier is malicious? | They can delay approvals, never move money to themselves. On claims, silence favours the subcontractor (lapse). Real projects already rely on a certifier; Ringfence limits what they can do. |
| What's mocked? | The companies and the valuation documents. Every payment, claim and release is a real Aevum transaction. |
| How does it compare to UK project bank accounts / Procore Pay? | PBAs ring-fence through trust deeds, banks and auditors (Queensland paused its version over that cost). Procore Pay moves the contractor's own money when the contractor decides. Ringfence makes the ring-fence a property of the money. |
| How does it make money? | A small fee on certified volume, paid by the client, cheaper than the 1% PBAs are estimated to save, and far cheaper than the 3–5% discount subs give for prompt payment. |
| Why Aevum? | tUSD8 with EIP-3009 for gasless, certificate-bound client payments; cheap enough to pay every party on chain each period; and QDay's post-quantum roadmap matters for money that sits in retention for years. |
| What's next? | Off-chain document storage for valuations and photos, lien-waiver exports, multi-currency projects, a mainnet pilot with one subcontractor network. |
