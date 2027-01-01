# Confidential Intent Pay · AnomaPay onboarding

**[Try the invoice](https://minikwave.github.io/bnb-confidential-intent-pay/) · [Compare both calls](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#testnet) · [Two-minute video](https://minikwave.github.io/bnb-confidential-intent-pay/video/) · [BscScan Exact Match](https://testnet.bscscan.com/address/0x248a8f0c5aeffe694b985b38cf2bea47d39e117a#code)**

## Can a freelancer release the work?

**Keep the work on hold.** Our standalone verifier checks a synthetic 1 USDC AnomaPay receipt. Matching the sample does not establish that anyone paid.

| BSC testnet · chain 97 | Evidence |
| --- | --- |
| `AnomaHoldVerifier` | [`0x248a8f0c5aeffe694b985b38cf2bea47d39e117a`](https://testnet.bscscan.com/address/0x248a8f0c5aeffe694b985b38cf2bea47d39e117a#code) |
| [Deployment · block 151,733,624](https://testnet.bscscan.com/tx/0xc2ffa60a000d35417e6a4a2b82d0ff2994b90309c30302c1a844bb367bd74855) | Two nodes confirmed the 404-byte runtime and [both read-only calls](evidence/hold-testnet.json). |
| [Original receipt](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#testnet) | The digests match. HOLD (6), awaiting observation (14). |
| [Add one base unit](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#testnet-plus-one) | The digest changes. HOLD (6), mismatch (2). Neither call authorizes release. |

[Reproduce the checks](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/TESTNET.md) · [Solidity source](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/contracts/AnomaHoldVerifier.sol) · [Compiler input](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/AnomaHoldVerifier.standard.json) · [Demo source at b43e4618](https://github.com/minikwave/bnb-confidential-intent-pay/tree/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17) · [Draft PR](https://github.com/minikwave/bnb-confidential-intent-pay/pull/1)

[Watch the verifier at 01:45](https://minikwave.github.io/bnb-confidential-intent-pay/video/#testnet). The sample describes a payment on chain 56. Only our digest verifier runs on chain 97. The [AnomaPay SDK exercise](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/ANOMAPAY-TRANSFER.md) uses an in-memory pool. The browser replays saved results without a wallet.

### Separate NEAR and Privacy Pools checks

On 31 December 2026, the [partner-only 1 USDC dry quotes](evidence/near-partner-only.json) returned HTTP 201 for Basic (816 ms) and Advanced (640 ms). Neither produced a deposit address or a swap. [Compare the authentication methods](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#near) or review the [Privacy Pools share threshold](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#pool-boundary) and [Router and Zap estimates](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#pool-router).

## Local AnomaPay walkthrough

A freelancer sends a payment request for **1 USDC on BNB Smart Chain**. The client sees a long Pay Address and a receipt. Was the address copied correctly? Has the amount changed? Can either check tell the freelancer that payment arrived?

### Try it without a wallet

| Action | What to look for | What that tells you |
|---|---|---|
| **Remove 3 characters** from the sample AnomaPay Pay Address, then restore it | 135 bytes → 133 bytes → 135 bytes | The browser detects the incomplete address. Even a correct checksum cannot identify the recipient. |
| Expand **SDK 2.0.1** | Seven checks from the [local SDK run](evidence/sdk-local.json) | Node validated a disposable address and recovered an encrypted intent. The published example uses synthetic data. |
| **Add 1 base unit** to the original invoice record, then **Reset amount** | Match → Mismatch → Match | The browser computes SHA-256 and compares it with two saved fields. The original unsigned receipt stays on **HOLD**. |
| In the separate NEAR example, switch from **Standard** to **Confidential** | An expired estimate becomes an authentication prompt | A public quote cannot stand in for a confidential quote. |

**The payment decision** · Keep the invoice open. The local SDK prepared two mint resources and simulated a pool transfer in memory. It sent no payment. The separate testnet deployment above checks only the public sample.

[Architecture](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/ARCHITECTURE.md) · [Privacy model](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/PRIVACY-MODEL.md) · [Sample receipt](evidence/receipt-anomapay.json) · [Video transcript](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/DEMO.md) · [NEAR partner checklist](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/PARTNER-JWT.md)

## Run the app

Use Node.js 22.14+ and npm. Run the commands at the project root. No wallet, API credentials or funded account is required. Open [the local app](http://127.0.0.1:5173/) after starting the demo.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run guard
npm run local
npm run dry-run
npm run verify -- out/receipt-anomapay.json
npm run verify -- out/receipt-near.json
npm run demo
```

Choose **AnomaPay**, select **Create intent & pay (dry run)**, then **Verify digests**. Repeat with **NEAR Confidential Intents**. The first flow builds an SDK payload locally and simulates a pool transfer. The offline NEAR lesson validates a private quote request locally and stops at `auth-required`. The server ignores partner credentials for both demo flows.

For the offline lesson, open `replay/index.html` in a browser with Web Crypto support. Run `npm run replay` to rebuild the example from reviewed evidence. The separate app in `demo/` requires the local server. The full verifier runs all 25 consistency checks on each receipt.

## Local architecture

```mermaid
flowchart LR
  I["Invoice · recipient, asset, amount, expiry"] --> C["Intent hash and commitment"]
  C --> A["AnomaPay SDK 2.0.1 · local ARM preview"]
  A --> P["Simulated shield and transfer"]
  C --> B["1Click dry quote schema · BSC to Arbitrum"]
  B --> G["Local lesson · credentials omitted"]
  P --> R["Unsigned draft receipt · HOLD"]
  G --> R
  R --> V["Verify 25 consistency checks"]
  L["Read-only probes · synthetic addresses"] --> S["Archived public estimate and authentication responses"]
  S --> U["Separate NEAR comparison · recorded responses"]
  R --> D["Public AnomaPay sample · original receipt"]
  D --> T["Browser checks · address format and SHA-256"]
  T --> H["Invoice remains on HOLD"]
```

### Local and simulated work

| Area | What runs | What remains outside this demo |
|---|---|---|
| AnomaPay | Real SDK keyrings, Pay Address validation, ARM mint resources and action-tree witness. A fresh unfunded signer creates a local Permit2 typed-data signature | No wallet connection, approval, proof job, deposit or chain transaction |
| Pool | In-memory `DryRunShieldedPool` with `sim:anomapay:*` identifiers | No live shielded transfer or real balance |
| NEAR | Local request validation and fixture tests. Real partner-only dry estimates for basic and advanced are archived above | The 100 USDT example shows the earlier unauthenticated route. The 1 USDC review uses saved partner quotes. No deposit, settlement or automatic fallback |
| Receipts | [AnomaPay](evidence/receipt-anomapay.json) and [NEAR](evidence/receipt-near.json) each passed 25 local checks. The verdict is HOLD and each draft is unsigned | No independent attestation, settled funds or on-chain proof |
| AnomaPay address lesson | `npm run local` checks a disposable Pay Address and encrypts and reopens a sample invoice using a saved estimate | The example does not route a Pay Address into a 1Click recipient field |

The original [35 tests](evidence/original.tap) passed before integration. The [combined 45 tests](evidence/tests.tap) cover the original scenarios plus eight verification checks and two integration checks. The [48-test onboarding suite](evidence/onboarding.tap) adds three [regression tests](tests/onboarding.test.mjs) for Pay Address compatibility with the SDK, receipt changes and the NEAR authentication boundary. The refreshed suite uses ephemeral test inputs and expects the reviewed Heliax public reference. Legacy fallback has a separate test. Test-only simulated passkey PRF data and synthetic EVM addresses never represent a customer. Never fund any demo address. The serialized reports omit the raw resource payload, witness signature, seeds and private keys. The sample receipt contains terms and public identifiers in clear text. Only share synthetic examples.

## Earlier API checks without credentials · 27 December 2026 UTC

The table and local checklist document the original unauthenticated run. For the subsequent HTTP 201 responses, see the [partner authentication results](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/NEAR-EVIDENCE.md) and [updated checklist](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/PARTNER-JWT.md).

| Route or check | Recorded result | Interpretation |
|---|---|---|
| [MVP route](evidence/live-probes.json) | 235 tokens. Public `dry: true` returned 201 for 1 BSC USDC → 0.994398 Arbitrum USDC. Basic and advanced each returned 401 | All three requests used synthetic addresses and no JWT. No confidential quote was returned |
| [AnomaPay configuration](evidence/heliax-bsc.json) | Exact original path returned 200. Five enabled production networks, BSC 56 with 35 tokens and no chain 97 | Two token addresses and precisions, both forwarders and the protocol adapter match. The transfer logic reference differs from the legacy constant |
| [Backend health](evidence/heliax.json) | HTTP 200, backend version 2.8.1. Root returned 404 | Health only |
| [BSC testnet](evidence/bsc-testnet.json) | Chain 97, [block 150880014](https://testnet.bscscan.com/block/150880014) | Independent RPC reads only |
| [Secondary standard](evidence/quote-standard.json) and [basic](evidence/quote-basic.json) | 100 BSC USDT → 99.609804 Ethereum USDC in 609 ms. Basic returned 401 in 269 ms | Same request with one added confidentiality field. See the [token snapshot](evidence/tokens.json) |
| [Offline SDK](evidence/sdk-local.json) | Seven checks passed including WASM initialization and sample invoice round trip | Included in the test suite |

These estimates have expired. The captured 401 requested **user authentication**. A partner JWT identifies the integration. The [later 1 USDC partner-only test](evidence/near-partner-only.json) succeeded at both confidentiality levels. The 100 USDT lesson is a separate route. The [checklist](PARTNER-JWT.md) separates both credentials.

Run `npm run probe:live` for the original route and `npm run config:check` to compare the public BSC configuration against the reviewed reference. Results go to `out/`. Run `npm run live` for the secondary route, health and BSC RPC checks in `runs/<UTC>/`. All three commands omit credentials and leave `evidence/` untouched. Captures store selected fields. Response hashes refer to the received bytes before filtering. Prices, asset lists and block heights vary.

## Rechecking the Heliax block

1. On 26 December the original [probe notes](docs/ANOMAPAY-SDK-VERIFIED.md) reported HTTP 451 and a regional restriction message. The same [configuration path](https://pay.v2.prod.heliax.app/configuration/all) returned **200** here on 27 December. The earlier response is consistent with a location-dependent restriction. We cannot establish the precise jurisdiction or policy from those two observations. The reviewed [BSC snapshot](config/bnb.reference.json) now supplies the published transfer logic reference to the offline SDK. No proving route was called.
2. The [official v2.0.1 example](https://github.com/anoma/anoma-app-sdk/blob/v2.0.1/examples/balance/src/main.ts) also names `pay.prod.heliax.app` and `galileo.prod.heliax.app`. Using the [published health path](https://github.com/anoma/anoma-app-sdk/blob/v0.18.1/src/api/paths.ts), both returned 404. These are historical references. Neither is a verified replacement for v2.
3. The [published SDK entry point](https://github.com/anoma/anoma-app-sdk/blob/v2.0.1/src/index.ts) exposes `initSdk()`. The installed package does not export `TransferBackendClient`. On Node 22.14 the ARM loader requests a local `file:` URL. [The Node loader](src/lib/sdk-node.mjs) temporarily serves only that installed WASM file and restores `fetch` afterwards. No SDK files are patched.
4. For an AnomaPay testnet, [ask Heliax](https://docs.anoma.net/build-simple-app) for supported chain IDs, sandbox backend and indexer URLs, Envio configuration, read permissions and asset metadata. No public AnomaPay endpoint for BSC 97 was verified. Check the approved API version and its read-only health method, independently verify [BSC chain ID 97](https://docs.bnbchain.org/bnb-smart-chain/developers/wallet-configuration/), and compare supported test assets before using any sandbox fixture. Stop on mismatch or missing support. No discovery keys, approvals, proofs, mints, deposits, transfers or withdrawals are sent by this kit.


## Privacy and track fit

In a cross-chain swap, the deposit and payout remain public transactions. Similar timestamps and amounts can allow observers to link them. The quote provider sees the assets, amount and synthetic addresses. The offline demo does not submit an invoice to any provider. See the [privacy model](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/PRIVACY-MODEL.md), [NEAR disclosure](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/NEAR-CONFIDENTIAL.md) and [official confidential swaps guide](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/confidential-swaps).

The [AnomaPay onboarding track](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) fits a working SDK rehearsal. The NEAR experiment demonstrates dry estimates only. A complete confidential payment flow remains out of scope for this demonstration. Review the [remaining checks](docs/E2E-CHECKLIST.md) before publication.

## ERC-XXXX linkage (BWL standards work)

The receipt follows BWL's [ERC-XXXX v2 draft summary](docs/PRIOR_WORK.md)
(Verifiable Abstention and Evidence Binding, 2026-12-25, local draft):

| ERC-XXXX field | Value in this receipt |
|---|---|
| `criteriaHash` | `intentHash` = keccak256 of the UTF-8 criteria preimage (the ConfidentialIntent lines) — same rule as the draft's worked example `0x96a042…6ffec` |
| `deliverableHash` | `clearing_digest` (sha256 over the canonical clearing record) |
| `evidenceRoot` | keccak256 over the typed settlement references + settlement meta |
| `requestId` / `attemptId` / `subjectId` | keccak256 of `cip/request/v1|workflow|intentId`, `cip/attempt/v1|clearing_digest`, `cip/subject/v1|intentId` |
| `verdict` | `HOLD` (6) in dry-run / pending, `PASS` (1) only for a live observed settlement, `FAIL` (2) for a failed one |
| `reasonCode` | `AWAITING_OBSERVATION` (14) / `OK` (1) / `MISMATCH` (2) |
| `independence` | `SELF_REPORTED` (1) — the settlement watcher is operator-run; never claimed independent |
| `typeHash` | `0xb63ce326116ae2433be180da4359ed10402eb1df680d332553f96e63c816ea86` (recomputed and checked in tests) |

The ERC-XXXX object in the receipt is an **unsigned draft** (`signed: false`); EIP-712 signing with
an evaluator key is a later step.

Settlement handles follow the typed-reference shape discussed on `x402-foundation/x402#4891`
(`tx_hash | commitment | clearing_digest | psp_reference`): `commitment` carries
`scheme: "cip/intent-v1"` and a CAIP-2 `network`; `clearing_digest` names `algorithm: "sha256"` and
the bytes it covers; `tx_hash` is accepted only in lowercase canonical form (no normalisation).

## Prior work and license

See the [prior-work declaration](https://github.com/minikwave/bnb-confidential-intent-pay/blob/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17/docs/PRIOR_WORK.md) and [MIT license](LICENSE). The ERC-XXXX reference is a BWL draft.

## Rebuild the hosted demo

The [hosted version](https://minikwave.github.io/bnb-confidential-intent-pay/) was built from [`b43e4618`](https://github.com/minikwave/bnb-confidential-intent-pay/tree/b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17). The default checkout contains the earlier local demo. To reproduce the hosted files, start in a fresh clone of this repository and select the recorded revision.

```sh
git fetch origin evidence/20261231-integration
git switch --detach b43e4618d4dd05f4330d1c63c0fe077d3dd8bf17
node scripts/build-pages.mjs
```

Serve `site/` over HTTPS or localhost. Playback requires no wallet, backend or API credentials.
