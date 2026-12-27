# Privacy model — what is private, what stays public, who can see what

Sources: AnomaPay docs (`docs.anoma.net/anoma-pay-introduction`, `sdk-overview`, `transfers`),
NEAR Intents docs (`Confidential Swaps`, `Confidential Intents`, Terms of Service §7.1).
This page states limits as plainly as the benefits; the demo and receipts carry the same wording.

## What the public lesson reveals

The demo ships synthetic addresses, invoice terms and sample hashes to every visitor. No real recipient should use those addresses. The format checker and receipt comparisons operate in the browser. Anyone can inspect or reproduce the examples. The SDK encryption exercise took place locally, separately from these public records. The pool transfer is simulated and the invoice stays on HOLD.

## Workflow A — AnomaPay on BNB Smart Chain

AnomaPay V1 keeps value in an Anoma shielded pool on BSC. "Shielded (private)" means ownership
inside the pool is private, known to the holder; the pool itself is an on-chain contract.

| Data | Public / private | Notes |
|---|---|---|
| Shield (mint) transaction on BSC | **public** | depositor EVM address, token, amount, forwarder/adapter, timestamp, tx hash — all on BscScan |
| Shielded pool total balance | **public** | the total held by the pool is visible on-chain |
| Which Pay Address owns which tokens | **private** | encrypted resources; only the owner's keys decrypt them |
| Transfer inside the pool (shielded → shielded) | **private on-chain** | the amount and the parties are not visible on-chain; the recipient is named by their Pay Address (four public keys) |
| Withdraw (burn) to an EVM address | **public** | destination address, token, amount, timestamp |
| Pay Address | shareable | encodes four public keys (33+33+33+32 bytes + CRC32); sharing it reveals no balance |
| Proving backend request | **seen by the operator** | the backend receives the transfer payload to build the proof and submit the transaction |
| Correlation from outside | **possible** | a deposit and a later withdrawal of similar size can be paired by timing |

Disclosures attached to every AnomaPay receipt (`src/domain/disclosure.mjs`):

- Shield (deposit) and withdraw (burn) are public EVM transactions on BNB Smart Chain: the wallet address, token, amount and timestamp are visible on-chain.
- The total balance of the AnomaPay shielded pool is public; which tokens a given Pay Address owns is not.
- A transfer inside the shielded pool does not reveal the amount or the parties on-chain; the recipient is named by their Pay Address (four public keys).
- The proving backend receives the transfer payload in order to build the proof and submit the transaction. It is operator-run infrastructure.
- Deposits and withdrawals can sometimes be correlated by timing and amount from outside the pool.

## Workflow B — NEAR Confidential Intents (1Click `confidentiality`)

A foreign-to-foreign swap with `confidentiality: "basic" | "advanced"`: the swap itself settles on
the NEAR private shard (`intents.far`) instead of NEAR mainnet.

| Data | Public / private | Notes |
|---|---|---|
| The swap itself (order size, timing, counterparty on the NEAR side) | **private** | settles on the private shard; not visible to public indexers |
| Deposit on the origin chain (e.g. BSC) | **public** | a normal on-chain transaction |
| Payout on the destination chain (e.g. Arbitrum) | **public** | a normal on-chain transaction |
| Pairing deposit ↔ payout | **often possible** | they happen close in time with similar value; an observer can follow the swap end to end |
| Quote request / API auth | operator-side | Partner JWT authenticates the integration; reading confidential balances needs a separate User-Session token |

Required disclosure (NEAR Terms of Service §7.1; attached to every NEAR receipt and shown on the
demo page):

> Confidential swap: the swap settles on the NEAR private shard, while the deposit on the origin chain and the payout on the destination chain remain public transactions. They usually happen close in time and carry similar value, so an observer can often pair them and follow the swap end to end.

The `confidentiality` level (`basic` / `advanced`) is part of the intent's `criteriaHash`, so the
chosen level is bound to the payment terms.

## What this repository does NOT claim

- No statement that deposits/withdrawals (NEAR) or shield/withdraw transactions (AnomaPay) are hidden.
- No claim of independence from timing/amount correlation.
- No claim that the shielded pool's total or the public-chain legs are invisible.
- The word list in `src/domain/disclosure.mjs` (`FORBIDDEN_CLAIMS`) covers overclaim terms; `npm run
  guard` fails the build if any of them appears in README, docs, demo, src or config.
- The ERC-XXXX receipt's `independence` field is `SELF_REPORTED`, never `INDEPENDENT`.

## Dry-run

In this scaffold nothing reaches a chain: balances move only inside `DryRunShieldedPool` (in-memory),
identifiers are `sim:anomapay:*` labels, and every receipt says `mode: "dry-run"` with the
`DRY RUN — nothing here is a chain transaction…` disclosure. A dry-run receipt can never carry the
ERC-XXXX verdict `PASS` (checked by `verifySettlementReceipt`).
