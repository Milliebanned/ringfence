# Judging guide

**Ringfence in one line:** when the client pays a construction payment certificate, every party down to tier-2 subcontractors
is paid in that same transaction, and each party's retention stays in the project, so no contractor can sit on it, spend it
or lose it in insolvency.

**Fastest way to see it (about 4 minutes, no wallet):** open https://ringfence-ecru.vercel.app → **Launch app** → **Guided demo** → press **Do it** on each step. Then press **Run all attacks** in the attack lab on the same page.
Every click is a real transaction on Aevum testnet; the "On-chain record" at the bottom links each one to the explorer.

| # | Criterion (points) | Where to look |
|---|---|---|
| 1 | **User experience and presentation (15)** | A product landing page with an animated payment tree (one payment splitting to every tier, retention dropping into the ring), sourced stats, a speed comparison and the insolvency story, then **Launch app**. The setup streams each real transaction as it confirms. The demo needs no wallet and walks 14 steps with a plain-language "why" for each; an "act as anyone" switch lets you try any party. The project page shows a money tree (who was paid, what's ring-fenced, what's under claim), each certificate's split line by line, countdowns for the defects period, and an on-chain timeline. Wallet mode: `/new` (client), `/p/<id>/manage` (contractor, tier-1 sub), role-aware actions on the project page. |
| 2 | **A clear, well-structured demo (10)** | The guided demo: certificate → approval → **one payment pays four parties** → **contractor goes bust**, step-in contractor continues → completion → defect claim disputed and ruled → retention released. Edge cases are part of the story (insolvency, a capped claim, a partial award), and the **attack lab** runs eight cheating attempts against the live contract, showing each refusal. Reproducible: each run creates a fresh project. [PROOF.md](PROOF.md) lists a full run's transactions. |
| 3 | **Documentation (10)** | [README.md](README.md) (problem with sources, persona, architecture diagram, run steps, env vars, what's real vs. demo), [SECURITY.md](SECURITY.md) (guarantees ↔ tests, trust assumptions, limits), landing-page "How it works" and "Guarantees" sections, NatSpec on every contract function. |
| 4 | **Innovation and originality (20)** | Of ~380 public repos for this challenge, none targets construction; the closest mechanisms pay one payee or split among peers. Ringfence's novelty is a **payment tree**: a tier-2 share is carved out of its tier-1 parent and both are paid in the client's transaction, and retention is held per party in a code-enforced ring-fence. This is the UK "project bank account" (which works, but needs trust deeds, banks and auditors; Queensland paused its version over that burden), made a property of the money. |
| 5 | **Technical quality and platform integration (15)** | `contracts/src/Ringfence.sol` (Shanghai-safe, no admin, `SafeERC20`, `nonReentrant`, custom errors). **48 unit/fuzz tests + 3 invariants** (128,000 random calls per run, including a stranger attacking) + a **fork test against the real tUSD8** with EIP-3009 signed funding by a relayer. Aevum integration: deployed on chain 44005, pays in tUSD8, EIP-3009 `receiveWithAuthorization` with a certificate-bound nonce, gas top-ups via Aevum's Multicall3, 1,000-block chunked log reads, HTTPS polling (no WebSocket), legacy transactions. The demo server retries transient RPC failures only before broadcast, so it can never pay twice. |
| 6 | **Real-world utility (15)** | Late payment costs US construction $437B/yr; 92% of subs floated payroll last year; Carillion lost subs ~£800m of retention; the UK intends to ban retentions and needs an alternative that keeps defect security. Persona: a 10–20-person electrical sub, tier 1 or 2. Before → after: paid 51–96 days after the work → paid in the client's transaction; retention at risk in insolvency → ring-fenced. |
| 7 | **Safety, trust and controls (15)** | **Attack lab** on every project page (eight attacks simulated against the live contract, each blocked with the contract's own error). [SECURITY.md](SECURITY.md): no admin/pause/upgrade; money can only go to a package's own payee or, via a settled claim, the client; claims capped at the party's unreserved retention and lapse if ignored; release only after the defects period; signed funding bound to one certificate; invariants prove the books balance. Independent certifier role mirrors real contract administration. |

**Contract on Aevum testnet (44005):** `0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211`, deployed in block 5,338,113,
tx `0xecf4796703382795d6f44bd1a3611377318fabeb111e96d4d361c3851df464fb`. Source: `contracts/src/Ringfence.sol` at the
commit listed in PROOF.md. (The Aevum explorer's verifier isn't working yet, per the starter kit; source and commit are given here instead.)

**Run the tests yourself:**

```bash
cd contracts
forge test --no-match-path 'test/fork/*'
forge test --match-path 'test/fork/RingfenceFork*' --fork-url aevum
```
