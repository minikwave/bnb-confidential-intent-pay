# Confidential Intent Pay · AnomaPay onboarding

**[Try the invoice demo](https://minikwave.github.io/bnb-confidential-intent-pay/) · [Watch the two-minute video](https://minikwave.github.io/bnb-confidential-intent-pay/video/) · [Inspect the AnomaPay receipt](evidence/receipt-anomapay.json)**

A freelancer sends a payment request for **1 USDC on BNB Smart Chain**. The client sees a long Pay Address and a receipt. Was the address copied correctly? Has the amount changed? Can either check tell the freelancer that payment arrived?

**BSC testnet** · [Replay the evidence](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#testnet) · [Watch at 01:45](https://minikwave.github.io/bnb-confidential-intent-pay/video/#testnet) · [AnomaHoldVerifier · BscScan Exact Match](https://testnet.bscscan.com/address/0x248a8f0c5aeffe694b985b38cf2bea47d39e117a#code) · [Deployment](https://testnet.bscscan.com/tx/0xc2ffa60a000d35417e6a4a2b82d0ff2994b90309c30302c1a844bb367bd74855) · [Reproduce the two calls](docs/TESTNET.md). The verifier distinguishes the original receipt from a one-unit change. Both results keep the work on hold.

## Review the payment decision offline

Open [review/index.html](review/index.html) from a local checkout, or select **Review evidence** in [the invoice demo](replay/index.html). Compare an exact amount, change and a one-unit overspend. NEAR and Privacy Pools are separate review paths. Twelve examples link to the underlying JSON and require no wallet.

At [BSC block 142473814](https://bscscan.com/block/142473814), a [route check](docs/ANOMAPAY-ROUTE.md) compared Heliax configuration with code at five addresses and 17 public reads. Both forwarders referenced the same active adapter. We checked the sample Pay Address against the stored receipt. The SDK exercise uses a separate synthetic payee. Neither check proves settlement. The invoice stays on **HOLD**.

[Captured response](evidence/anomapay-route.json) · [Original review · 82 passed](evidence/review-tests.txt) · [Share boundary · 87 passed](evidence/pool-boundary-tests.txt) · [Router checks · 91 passed](evidence/pool-router-tests.txt). To regenerate the review, run `node scripts/build-review.mjs`. The separate [Privacy Pools SDK suite](evidence/privacy-pools-review.txt) passed eight tests in an earlier run. The [hosted review](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#near) replays the NEAR evidence. Select **01:08** in the [two-minute recording](https://minikwave.github.io/bnb-confidential-intent-pay/video/) to compare the authentication methods.

### Why the pool check stays on hold

The [second read](evidence/privacy-pools-recheck.json) at [BSC block 142485166](https://bscscan.com/block/142485166) still showed direct USDC deposits disabled. A separate preview with the same raw input produced **9.933896417134230421** ppUSDT shares, below the ten-share minimum. The [vault asset read](evidence/privacy-pools-asset.json) at [block 142485449](https://bscscan.com/block/142485449) returned a different address from the configured USDT contract. No direct USDT deposit or router conversion has been demonstrated. [Reproduce the checks](examples/privacy-pools/README.md).

At [block 142535842](https://bscscan.com/block/142535842), the [same-block comparison](evidence/pool-boundary.json) traced the ppUSDT backing to the Aave aToken and then to the configured USDT reserve. The two addresses refer to distinct assets. Both USDC and USDT were disabled for direct deposits. The separate share preview reached 10 shares with 10.066633963881061396 aTokens. One atomic unit less returned 9.999999999999999999 shares. The original 1 USDC invoice remains on **HOLD**. These are historical contract previews. No transaction ran.

At [block 142538162](https://bscscan.com/block/142538162), the [router and Zap](evidence/pool-router.json) both quoted **10.066638075812999285 USDT** for ten ppUSDT shares. The 15 direct RPC reads also confirmed that direct USDC deposits remained disabled. The quote applies only to the USDT example. No asset was converted or deposited.

Try the saved examples in the [public review](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#pool) or open the [local copy](review/index.html#pool). The examples use different assets and blocks. Both leave the original invoice on HOLD.

1. [Check the share minimum](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#pool-boundary). Switch between the quoted aToken input and one atomic unit less. Compare the share count with the ten-share threshold. [Recorded calls](evidence/pool-boundary.json) · `node scripts/pool-boundary.mjs`
2. [Compare Router and Zap](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#pool-router). Compare the two recorded USDT inputs for the same number of shares. These are historical quotes only. [Recorded calls](evidence/pool-router.json) · `node scripts/pool-router.mjs`

Both commands run offline by default. The new comparisons are interactive supplements to the AnomaPay and NEAR video.

### Try it without a wallet

| Action | What to look for | What that tells you |
|---|---|---|
| **Remove 3 characters** from the sample AnomaPay Pay Address, then restore it | 135 bytes → 133 bytes → 135 bytes | The browser detects the incomplete address. Even a correct checksum cannot identify the recipient. |
| Expand **SDK 2.0.1** | Seven checks from the [local SDK run](evidence/sdk-local.json) | Node validated a disposable address and recovered an encrypted intent. The published example uses synthetic data. |
| **Add 1 base unit** to the original invoice record, then **Reset amount** | Match → Mismatch → Match | The browser computes SHA-256 and compares it with two saved fields. The original unsigned receipt stays on **HOLD**. |
| In the separate NEAR example, switch from **Standard** to **Confidential** | An expired estimate becomes an authentication prompt | A public quote cannot stand in for a confidential quote. |

**The payment decision** · Keep the invoice open. The demo prepared two mint resources with the Anoma SDK, simulated a pool transfer in memory and never submitted a proof or transaction. Payment needs independent settlement evidence.

[Architecture](docs/ARCHITECTURE.md) · [Privacy model](docs/PRIVACY-MODEL.md) · [Onboarding source](replay/) · [Recording script](DEMO.md) · [NEAR partner checklist](PARTNER-JWT.md)

## NEAR 1Click · two confidential dry quotes on 31 December 2026

A contractor asks for **1 USDC on BNB Smart Chain → USDC on Arbitrum**. We used the partner header alone. The quote service returned both estimates without a user session or wallet signature. Each request used synthetic addresses and `dry: true`. No deposit address, transfer or settlement followed.

| Confidentiality | HTTP | Time | Estimated output | Minimum output | Invoice |
|---|---:|---:|---:|---:|---|
| Basic | 201 | 816 ms | 0.994398 USDC | 0.984454 USDC | HOLD |
| Advanced | 201 | 640 ms | 0.994398 USDC | 0.984454 USDC | HOLD |

[Inspect the filtered report](evidence/near-partner-only.json) or open [the NEAR review](review/index.html#near) locally. The app checked the echoed request and ran 25 local receipt checks per level. Both estimates are historical. The timings describe one observation each. A confidential estimate alone does not establish private settlement or track eligibility.

Run `node scripts/check-near-partner.mjs` offline without installing dependencies. It checks the two stored observations against the earlier route, amounts and controls. The response digests refer to the original bytes, which the collector discarded. The offline checks cannot independently authenticate a provider response. See [the opt-in reproduction steps](docs/NEAR-SESSION.md#reproduce) for a new estimate.

## Independent checks and earlier controls

| Question | Evidence | Decision |
|---|---|---|
| Can the contractor get a confidential NEAR estimate using a fresh user session? | [Two empty ownership proofs](docs/NEAR-SESSION.md) returned **201**. The corresponding user-only basic dry quotes returned **401**. The second reported `Invalid token`. [Recorded responses](evidence/near-session.json) | **HOLD**. These user-only tests stopped after the rejected basic request. The partner-only run above succeeded. The combined mode remains untested live. |
| Can the invoice's BSC USDC go directly into Privacy Pools v2? | The [official SDK example](examples/privacy-pools/README.md) reads the vault, asset configuration, units and a share preview. [Thirteen returned values](evidence/privacy-pools-bsc.json) at [block 142400218](https://bscscan.com/block/142400218) show that direct USDC and USDT deposits were disabled. | **HOLD**. The 1 USDC invoice stays unchanged. The separate share preview returned about 9.934 ppUSDT for ten underlying units, below the minimum of ten shares. |

The [offline test results](evidence/session-tests.txt) include both suites. See the separate installation step for the [optional SDK](examples/privacy-pools/README.md). No live deposit, token substitution, proof submission or settlement was attempted.

## Integration checks · 30 December 2026 UTC

[Local test run · 59/59 passed](evidence/integration-tests.txt) with Node.js 24.22.3.

AnomaPay is the main invoice flow. NEAR is a separate **BSC → Arbitrum** quote experiment. The app never forwards the AnomaPay Pay Address to a quote service. Every receipt stays on **HOLD**.

| Evidence | Observed result | Boundary |
|---|---|---|
| [AnomaPay SDK 2.0.1](docs/ANOMAPAY-TRANSFER.md) · [local output](evidence/anomapay-transfer.json) | The SDK built private transfer parameters for 1 USDC and a split of 0.75 to the payee plus 0.25 back to the sender. It rejected an overspend, zero amount and a token mismatch. | Synthetic input resource and ephemeral keys. No prover, payment or broadcast. |
| [Heliax BSC configuration](evidence/anomapay-bsc-recheck.json) | HTTP 200. The BSC references matched our fixture. | Public configuration only. No BSC testnet in this response. |
| [NEAR 1Click comparison](docs/NEAR-EVIDENCE.md) · [capture](evidence/near-dry.json) | 235 assets. The public dry request returned **201** with an estimated 0.994398 USDC for 1 USDC. Basic and advanced each returned **401**. | The public estimate expired. No key was used in these controls. The adapter stops without falling back to public routing. |
| [Privacy Pools v2 asset check](docs/PRIVACY-POOLS.md) | The BSC USDC contract used by this invoice was absent from the relayer's chain 56 catalog. | Separate compatibility check. No asset substitution, SDK deposit or private transfer. |

After installation, run `node --no-deprecation scripts/anomapay-transfer.mjs` locally. Run `node scripts/near-evidence.mjs` separately for public dry quotes. The [HackQuest NEAR brief](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) calls for a confidential intent in a core flow. On 30 December, only the public comparison returned 201. The 31 December partner results are separate. The [authentication guide](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication) distinguishes integration credentials from end-user authorization.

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

Choose **AnomaPay**, select **Create intent & pay (dry run)**, then **Verify digests**. Repeat with **NEAR Confidential Intents**. The first flow builds an SDK payload locally and simulates a pool transfer. The second validates a private quote request locally and stops at `auth-required`. The server ignores partner credentials for both demo flows.

For the offline lesson, open `replay/index.html` in a browser with Web Crypto support. Run `npm run replay` to rebuild the example from reviewed evidence. The separate app in `demo/` requires the local server. The full verifier runs all 25 consistency checks on each receipt.

## Architecture

```mermaid
flowchart LR
  I["Invoice · recipient, asset, amount, expiry"] --> C["Intent hash and commitment"]
  C --> A["AnomaPay SDK 2.0.1 · local ARM preview"]
  A --> P["Simulated shield and transfer"]
  C --> B["1Click dry quote schema · BSC to Arbitrum"]
  B --> G["Auth required · no confidential quote"]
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

## Read-only API evidence · 27 December 2026 UTC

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

In a cross-chain swap, the deposit and payout remain public transactions. Similar timestamps and amounts can allow observers to link them. The quote provider sees the assets, amount and synthetic addresses. The offline demo does not submit an invoice to any provider. See the [privacy model](docs/PRIVACY-MODEL.md), [NEAR disclosure](docs/NEAR-CONFIDENTIAL.md) and [official confidential swaps guide](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/confidential-swaps).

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

See the [prior-work declaration](docs/PRIOR_WORK.md) and [MIT license](LICENSE). The ERC-XXXX reference is a BWL draft.

## Rebuild the hosted demo

From a fresh checkout, run `node scripts/build-pages.mjs` and serve `site/` as static files over HTTPS or localhost. The published `gh-pages` branch contains this output. No API keys, backend or wallet are required.
