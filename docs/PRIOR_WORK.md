# Prior work & independence from the other BNB Privacy Hackathon submissions

## Prior work (pre-existing assets referenced, not copied)

| Asset | Owner | What it is | How it is used here |
|---|---|---|---|
| ERC-XXXX v2 draft (Verifiable Abstention and Evidence Binding, local draft 2026-12-25) | BWL / @minikwave | 17-field `VerdictReceipt`, `criteriaHash = keccak256(UTF-8 criteria)`, EIP-712 type hash `0xb63ce326…ea86` | Referenced for the receipt schema and the criteria rule; the type hash and the criteria worked example are recomputed in `tests/intent.test.mjs`. No code is copied. |
| x402 typed settlement reference discussion (`x402-foundation/x402#4891`, PR #4913) | x402 community / @minikwave | `reference: {type, value}` with `tx_hash \| commitment \| clearing_digest \| psp_reference` and canonical-form rules | Referenced for the typed reference shape in `src/domain/receipt.mjs`. |
| `@anomaorg/anoma-app-sdk 2.0.1` + `@anomaorg/arm-bindings 2.0.0` (npm, Apache-2.0) | Anoma | Keyring, Pay Address, ARM resources, TransferBuilder, mint Parameters | npm dependency — the real local cryptography for Workflow A. |
| AnomaPay docs (`docs.anoma.net`) and Anoma Explorer contracts catalogue | Anoma | Protocol description, v2 contract addresses on BSC | Reference for `config/bnb.reference.json` and the privacy model. |
| NEAR Intents docs (`docs.near-intents.org`) and the public 1Click API | NEAR Intents / Defuse | Confidential Swaps (`confidentiality`), Confidential Intents, quote API, Terms of Service §7.1 | API and disclosure source for Workflow B; asset ids snapshotted from `GET /v0/tokens`. |
| `viem`, `zod` (npm) | — | Hashing, EIP-712 signing, schema validation | npm dependencies. |
| BWL ReceiptGate / NEXTON Receipts narrative | BWL | "payment evidence receipt" product line | Narrative only; the receipt schema here is new. |

## What is new (built for this hackathon, 2026-12-26)

- `replay/` — browser exercise for sample Pay Address format, recorded SDK checks, receipt edits and the separate NEAR comparison. `tests/onboarding.test.mjs` compares browser outcomes with the installed SDK.
- `src/domain/intent.mjs` — the `ConfidentialIntent (cip/1)` schema, canonical criteria preimage, `criteriaHash === intentHash`, commitment.
- `src/domain/receipt.mjs` — typed settlement references, clearing record / `clearing_digest`, ERC-XXXX v2 draft receipt builder, 25-check verifier.
- `src/domain/disclosure.mjs` — ToS §7.1 / AnomaPay disclosure strings and the forbidden-claim list.
- `src/adapters/anomapay/*` — SDK key helpers, `DryRunShieldedPool`, Workflow A dry-run adapter (mint resources + Permit2 witness signature + Parameters payload, nothing submitted).
- `src/adapters/near/*` — 1Click quote schema, auth gate, Workflow B dry-run adapter.
- `src/guard.mjs`, `src/cli.mjs`, `scripts/serve-demo.mjs`, `scripts/live-probes.mjs`, `demo/*`, `tests/*`, `docs/*`, `config/*`.
- `out/dry-run-report.json`, `out/receipt-anomapay.json`, `out/receipt-near.json`, `out/live-probes.json` (generated evidence).

## Independence from `#1 Quote to Payout` (Zama) and `#2 x402 Mixnet Relay` (Nym)

This is a **separate product**: its own repository (`bnb-confidential-intent-pay`), its own demo, its own
narrative ("a confidential payment intent with an ERC-XXXX-bound settlement receipt, rehearsed with
AnomaPay or NEAR Confidential Intents"), and its own code. It shares no contracts, deployments,
source files or data with `Quote to Payout` (Zama confidential payouts) or `x402 Mixnet Relay`
(Nym mixnet routing). The only common thread is the same HackQuest account submitting distinct
projects; the shared BWL standards work (ERC-XXXX) is disclosed above as prior work.
