# Security model

Ringfence holds other people's money (retention). This file states what it protects, against whom, how, and what it doesn't do.
Test tokens only; not audited.

## What the contract guarantees

| Guarantee | How | Tested by |
|---|---|---|
| Nobody in the chain ever holds a subcontractor's money | `fundCertificate` pays every line's own share directly to that package's payee in the client's transaction | `test_fund_paysEveryTierInOneTransaction`, fork test |
| Every unit the client pays is paid out or held, nothing created or lost | own shares sum to the certificate total (`assert` in `_payOut`); `totalHeld` tracks retention | `testFuzz_conservation`, `invariant_balanceEqualsTotalHeld`, `invariant_ownerMoneyFullyAccounted` |
| Retention is per party and can only go to that party or, via a settled claim, the client | `releaseRetention` pays `k.payee` only; claims move at most the reserved amount to `p.owner` | `test_release_anyoneCanTrigger_paysPayee`, defect tests, `invariant_totalHeldIsSumOfRetention` |
| A contractor collapse doesn't touch subs | contractor never custodies funds; owner can `replaceContractor`; earned retention keeps its payee | `test_contractorInsolvency_subsRetentionUntouched`, `test_replaceContractor_keepsEarnedRetention` |
| Claims can't freeze money forever | claim ≤ unreserved retention; payee answers or certifier rules within `claimWindow`, else anyone lapses it to the sub | `test_ignoredClaim_lapsesToSubcontractor`, `test_unruledDispute_lapsesToSubcontractor` |
| No early retention grab | release only after completion + defects period, which nobody can shorten | `test_release_waitsForDefectsPeriod` |
| A stranger can't move money | every money-moving function checks the caller's role | `strangerAttack` in the invariant handler |
| No over-certification | a package's certified total ≤ its contract sum, rechecked at funding time | `test_submit_cantExceedContractSum`, `test_fund_rechecksContractSum` |
| Signed funding can't be replayed or redirected | EIP-3009 `receiveWithAuthorization`, `to` = Ringfence, nonce = keccak(contract, chainId, project, certificate) | `test_fundWithAuthorization_*` |

No owner, admin, pause, upgrade, `delegatecall` or `selfdestruct`. External calls are only to the immutable token, made with
`SafeERC20`, after state changes, behind `nonReentrant`.

## Trust assumptions (what you still have to trust)

- **The certifier.** Like a real quantity surveyor, they approve certificates, certify completion and rule on disputed claims. They can't move money to themselves. An unresponsive certifier delays approvals; on claims, silence favours the subcontractor (lapse).
- **The main contractor's numbers.** The contractor writes the certificate lines; the certifier checks them. Ringfence enforces arithmetic, ceilings and who gets paid, not whether the work was done.
- **The client funds certificates.** Ringfence can't force a client to pay; it guarantees that once they pay, nobody in between can hold the money.
- **The token.** tUSD8 is USDC-style and its issuer can freeze addresses. A frozen payee address would make its transfer revert and block that certificate's funding until resolved.

## Known limits

- Up to 32 lines per certificate (bounds gas).
- Two tiers below the main contractor.
- Retention capped at 10% per package; defects period ≤ 730 days.
- Rounding: retention is `floor(own share × bps / 10,000)`, so dust always favours the payee.
- A payee whose address is lost can't receive (no recovery); payees should be multisig or smart accounts in production.

## Demo server (web/src/lib/server/demo.ts)

- Demo wallets are derived from `DEMO_SECRET` + a random per-session id; a session may only act on the project its own derived client wallet created.
- The treasury only sends gas and a small amount of test tUSD8 per session; per-IP and per-day start limits (in memory, per instance).
- Transactions are retried only before broadcast; after broadcast only the receipt wait is retried, so a retry can't pay twice.
- Keys live in environment variables, never in the repo (`.env*` and `.secrets/` are git-ignored). Test wallets only.

## Static checks

- `tools/check-shanghai.mjs`: bytecode contains no Cancun-only opcodes (Aevum runs Shanghai).
