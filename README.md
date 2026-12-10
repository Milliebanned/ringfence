# Ringfence

[![CI](https://github.com/Milliebanned/ringfence/actions/workflows/ci.yml/badge.svg)](https://github.com/Milliebanned/ringfence/actions/workflows/ci.yml)

**Construction payments the main contractor can't sit on.** When the client pays a payment certificate, every party on the
project, down to tier-2 subcontractors, is paid in that same transaction. Each party's retention is held by the contract, per
party, never on the main contractor's balance sheet, so a slow or insolvent contractor can't delay it, spend it or lose it.

Built for the [Aevum Builder Challenge #1](https://dorahacks.io/hackathon/qday) on QDay Aevum testnet (chain 44005), paying in tUSD8.

- **Live app:** https://ringfence-ecru.vercel.app
- **Try it with no wallet:** landing page → **Launch app** → **Guided demo** (`/app/demo`) plays every party; every click is a real Aevum transaction, and each step locks until the chain confirms it. Finished demos return their test funds to the treasury.
- **Attack lab:** on any project page, run eight real attacks (self-approval, over-certifying, underpaying, over-claiming, early release, a hidden tier-3 company…) simulated against the live contract; each shows the contract's own error.
- **Contract on Aevum testnet (44005):** [`0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211`](https://explorer-test.qday.info/address/0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211) (block 5,338,113) · a full demo run's transactions are in [PROOF.md](PROOF.md)
- **For judges:** [JUDGE.md](JUDGE.md) maps each judging criterion to this repo.

## The problem

| | Source |
|---|---|
| Late payment costs US construction **$437B a year** | [Rabbet 2026](https://www.prnewswire.com/news-releases/slow-payments-cost-us-construction-an-estimated-437-billion-a-year-rabbet-report-finds-302953812.html) |
| **92%** of subcontractors paid staff out of their own pockets last year while waiting to be paid | [Siteline 2026](https://www.siteline.com/blog/92-percent-of-subcontractors-floated-payroll-last-year-new-siteline-report-finds) |
| 1 in 5 subcontractors wait **6+ months** for final payment and retention | Siteline 2026 |
| Carillion was holding about **£800m** of subcontractors' retention when it collapsed | [Cooling Post (BESA), 2018](https://www.coolingpost.com/uk-news/carillion-holding-800m-retentions/) · [Construction News, 2019](https://www.constructionnews.co.uk/contractors/carillion/how-carillions-collapse-shook-the-industry-16-01-2019/) |
| Ring-fenced UK project bank accounts paid subs in **15–18 days instead of 64**, and protected them when Carillion fell | [Constructing Excellence](https://constructingexcellence.org.uk/research-shows-project-bank-accounts-making-inroads-into-construction-payment-abuse/) |
| Queensland **paused** its project trust accounts in 2025 over the admin burden of running them through banks and auditors | [Xact Accounting](https://xactaccounting.com.au/resources/queensland-trust-account-rollout-paused/) |

Ring-fencing works; doing it with trust deeds, banks and auditors is too expensive. Ringfence makes the ring-fence a property
of the money.

**Who it's for:** the owner of a 10–20-person electrical or mechanical subcontractor working tier 1 or tier 2 on a commercial
build, who today waits 56 days on average to be paid ([Billd, 2025](https://www.prnewswire.com/news-releases/2025-national-subcontractor-market-report-reveals-substantial-disparity-in-profit-among-subcontractors-302429593.html)) and carries 5–10% retention for months or years.

## How it works

One contract, [`contracts/src/Ringfence.sol`](contracts/src/Ringfence.sol). No owner, admin, pause or upgrade.

```mermaid
sequenceDiagram
  participant C as Contractor
  participant Q as Certifier
  participant O as Client
  participant R as Ringfence
  participant S as Subcontractors (tier 1 & 2)
  C->>R: submitCertificate(lines per package)
  Q->>R: approveCertificate
  O->>R: fundCertificate(exact total)  (or signed EIP-3009, no gas)
  R->>C: own share − retention
  R->>S: each own share − retention, same transaction
  Note over R: retention held per package
  Q->>R: certifyCompletion (defects period starts)
  O->>R: raiseDefect (capped at that party's retention)
  S->>R: accept / dispute → certifier rules → or lapses to the sub
  R->>S: releaseRetention after the defects period (anyone can trigger)
```

1. **Tree of packages:** the main contractor adds tier-1 subs; a tier-1 sub adds tier-2 subs under itself. Children can't exceed their parent's contract sum.
2. **One certificate, everyone paid at once:** a tier-1 line includes its tier-2 work; the tier-2 share is carved out and paid directly. The owner pays exactly the certificate total.
3. **Retention per party, in the contract:** 0–10% per package. If the contractor is replaced, subs' retention doesn't move and the old contractor keeps what it earned.
4. **Capped defect claims:** only during the defects period, only up to that party's unreserved retention; accept / dispute / certifier rules; ignored claims lapse to the sub.
5. **Release:** after the defects period anyone can release; it can only go to that package's payee.
6. **Gasless option:** the client can fund with an EIP-3009 signature bound to one certificate.

The landing page's "How it works" and "Guarantees" sections explain the rules in plain language.

## Two ways to use it

- **No wallet (demo):** `/app/demo` creates a fresh project with seven demo parties (client, contractor, certifier, three subs, a step-in contractor). Each session derives its own wallets from a server secret, so sessions never collide; every action is a real transaction. Demo amounts are scaled 1 : 1,000,000 ($46,000 = 0.046 tUSD8) so the faucet can fund many runs.
- **Your wallet:** `/app/new` creates a real project as the client; the contractor and subs use `/app/p/<id>/manage` and the project page with their own wallets.

## Tests

```bash
cd contracts
forge test --no-match-path 'test/fork/*'                                  # 48 unit + fuzz + 3 invariants
forge test --match-path 'test/fork/RingfenceFork*' --fork-url aevum       # full lifecycle on the real tUSD8
```

- Unit tests: permissions, multi-tier payout maths, contract-sum race between two approved certificates, signed funding bound to one certificate and not replayable, contractor insolvency and replacement, retention timing, defect accept/dispute/award/lapse, reserved retention not released early.
- Fuzz: whatever the amounts and retention rates, every unit the client pays is paid out or held.
- Invariants (handler, 128,000 random calls per run, including a stranger trying every money-moving function): contract balance == `totalHeld`; `totalHeld` == sum of every package's retention; reserved ≤ held; everything the client paid is with payees, back with the client, or held.
- Fork test against the real tUSD8 on Aevum: create → submit → approve → **signed EIP-3009 funding by a relayer** → completion → release.
- **UI end-to-end** ([`web/e2e/demo-flow.mjs`](web/e2e/demo-flow.mjs)): a headless browser clicks through all 14 steps of the guided demo on Aevum testnet, from setup to the last retention release (~7 min). [`web/e2e/attack-lab.mjs`](web/e2e/attack-lab.mjs) runs every attack in the attack lab against a live project. [`web/e2e/wallet-ui.mjs`](web/e2e/wallet-ui.mjs) drives wallet mode through the real UI with an injected test wallet per party (submit from Manage, withdraw, reject, certify completion, raise a claim, dispute, award half, appoint a step-in contractor). [`web/e2e/wallet-flow.mjs`](web/e2e/wallet-flow.mjs) runs wallet mode with real test wallets and pays a certificate by **signature only** through the gasless relay (client spends 0 gas; a replayed signature is refused).
- CI runs the contract build, Shanghai check, unit/fuzz/invariant tests, fork tests, typecheck and the web build on every push.

## Run it locally

Needs Node 22+, pnpm, Foundry.

```bash
pnpm install
make fork                                    # terminal 1: local copy of Aevum (chain 440050)
# terminal 2: deploy and give a treasury wallet test funds (fork only)
cd contracts && forge script script/DeployRingfence.s.sol --rpc-url http://127.0.0.1:8555 --broadcast --legacy --private-key <test key>
make deal TO=<treasury address> AMOUNT=50
cp web/.env.example web/.env.local           # set NEXT_PUBLIC_RINGFENCE_FORK, DEMO_* (see below)
make dev                                      # http://localhost:3000
```

| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_NETWORKS` | `aevum` in production (`fork,aevum` locally) |
| `NEXT_PUBLIC_RINGFENCE_AEVUM` / `_FORK` | Ringfence address per network |
| `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM` / `_FORK` | block the timeline starts scanning from |
| `DEMO_NETWORK` | network the no-wallet demo runs on |
| `DEMO_SECRET` | 32+ random chars; demo wallets are derived from it |
| `DEMO_TREASURY_KEY` | test wallet that funds demo sessions (gas + a little tUSD8) |
| `DEMO_GAS_SCALE` | multiply demo gas top-ups (only for a local fork's higher gas price) |
| `TRUSTED_IP_HEADER` | client-IP header for demo rate limits (`x-vercel-forwarded-for` on Vercel) |

## What's real and what isn't

- Real: every payment, retention hold, claim and release is a transaction on Aevum testnet in tUSD8 (or on a local fork in development).
- Demo: the companies and people are fictional; demo amounts are scaled down; the certifier's valuation and defect evidence are hashes of placeholder text.
- Not built: off-chain document storage for valuations and photos, real identity of parties, fiat on/off-ramp, mainnet. Test tokens only; not audited.

## Credits and licences

Photographs on the landing page are from [Unsplash](https://unsplash.com) under the [Unsplash License](https://unsplash.com/license), resized and colour-graded: Emmanuel Ikwuegbu ([electrician](https://unsplash.com/photos/_2AlIm-F6pw)), Gab Audiovisuel ([site, Nantes](https://unsplash.com/photos/hhXTjR9RrqY)), Jan Huber ([site, Bubikon](https://unsplash.com/photos/kO8f82u73Es)), David Maier ([tower crane](https://unsplash.com/photos/zwvs7RRCp8E)), Timur Seyfelmlyukov ([cranes, Lisbon](https://unsplash.com/photos/_Yvc7TlKQSU)). The hero's tier blocks are drawn in code.

Based on the [Aevum Starter Kit](https://github.com/qday-io/aevum-starter-kit) (MIT, PQA Labs): chain config, tUSD8 helpers,
Next.js/wagmi/RainbowKit scaffolding and the Shanghai opcode check. Third-party licences are listed in [NOTICE.md](NOTICE.md).
Ringfence's contract, tests, demo server and pages were written during the build window. MIT licensed, see [LICENSE](LICENSE).
