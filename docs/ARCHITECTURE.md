# Architecture

## AnomaPay onboarding in the browser

The [hosted demo](https://minikwave.github.io/bnb-confidential-intent-pay/) teaches three checks with different trust boundaries. Users never enter private information. The page makes no API calls.

1. **Address format.** The synthetic recipient comes from the [AnomaPay receipt](../evidence/receipt-anomapay.json). The browser decodes the Base58 sample and compares its byte count and CRC-32 checksum with the SDK format. Shortening the displayed address does not alter the invoice. A valid format cannot establish ownership.
2. **Receipt consistency.** An independent copy of the clearing record changes by one base unit. Web Crypto computes SHA-256 over the sorted JSON and compares it with the recorded clearing digest and deliverable hash. Both outcomes leave the unsigned verdict on HOLD. The local verifier checks 25 conditions.
3. **Quote visibility.** An independent 100 USDT route shows two archived NEAR responses. The 1 USDC AnomaPay receipt never enters this comparison. A separate NEAR draft illustrates the authentication gate.

The [build script](../replay/build.mjs) validates the reviewed samples before writing the static bundle. The seven SDK checks are saved evidence from [a local Node process](../scripts/sdk.mjs) with a disposable keyring. Neither keys nor a proof service are needed in the browser.

## Modules

```
src/
  lib/canonical.mjs            canonical JSON (sorted keys), keccak256/sha256 helpers, CAIP-2 map
  lib/sdk-node.mjs             loads @anomaorg/anoma-app-sdk 2.0.1 (+ file: fetch shim for Node)
  domain/intent.mjs            ConfidentialIntent (cip/1) schema, criteria preimage, intentHash, commitment
  domain/receipt.mjs           typed settlement references, clearing record/digest, ERC-XXXX v2 draft receipt, verify
  domain/disclosure.mjs        ToS §7.1 / AnomaPay disclosure strings, forbidden-claim guard
  adapters/anomapay/
    keys.mjs                   keyring (seed / IKM / passkey PRF), Pay Address inspect
    dryrun-backend.mjs         DryRunShieldedPool — labelled in-memory simulator
    adapter.mjs                Workflow A dry-run: real SDK deposit payload + simulated pool; live refuses
  adapters/near/
    assets.mjs                 1Click asset snapshot loader
    quote-schema.mjs           1Click quote request schema (confidentiality, deposit/recipient/refund types)
    auth.mjs                   env JWT reader (NEAR_INTENTS_JWT), auth description, 401 evidence constants
    checked-dry-quote.mjs      validates confidential responses and retains only a filtered estimate
    quote-session.mjs          optional user login with an unfunded, temporary identity
    adapter.mjs                Workflow B dry-run: build/validate quote request, requestQuote (auth-gated)
  flows.mjs                    scenario A / scenario B orchestration used by CLI, demo server, tests
  guard.mjs                    repo text guard (forbidden claims, secrets, required disclosures)
  cli.mjs                      dry-run | verify <receipt.json> | guard | serve
scripts/
  serve-demo.mjs               localhost HTTP server: static demo + /api/bootstrap /api/run /api/verify
  live-probes.mjs              read-only live probes (1Click tokens, public dry quote, 401 probes, Anoma config)
  near-session.mjs             separate partner-only, session-only and combined dry quote checks
demo/
  index.html, app.js           single-page DRY RUN demo (intent → pay → receipt)
config/
  bnb.reference.json           AnomaPay v2 contract addresses on BSC + tokens + backend hosts (with sources)
  near-assets.json             snapshot of real 1Click asset ids (2026-12-26T07:39Z)
tests/                         node --test suites (intent, receipt, AnomaPay, NEAR, disclosure/guard)
out/                           generated: dry-run-report.json, receipt-*.json, live-probes.json (gitignored)
```

## Data flow — Workflow A (AnomaPay, dry-run)

1. `createConfidentialIntent({ workflow: 'anomapay', payee: Pay Address, amount: 1 USDC on BSC })`
2. `intentHash = keccak256(UTF-8(criteriaPreimage(intent)))` → this is the ERC-XXXX `criteriaHash`.
3. `commitment = keccak256("confidential-intent-pay/commitment/v1\n" + canonicalJson(intent))`.
4. Adapter:
   - `inspectPayAddress(payee)` — real SDK `isValidPayAddress` + `decodePayAddress` (length + CRC32).
   - `createMintResources({ userAddress: throwaway EOA, forwarderAddress, token, quantity, keyring })`
     — real ARM resource pair; `actionTree.toWitness()` is the Permit2 witness root.
   - `signTypedData` Permit2 `PermitWitnessTransferFrom` over `{ actionTreeRoot }` (fresh throwaway key).
   - `buildMintParameters(...)` → `Parameters { resources: [consumed, created] }` (not submitted).
   - `DryRunShieldedPool.shield()` then `.privateTransfer()` → `sim:anomapay:*` steps.
5. `buildSettlementReceipt({ mode: 'dry-run', status: 'simulated-settled', references: [commitmentRef] })`
   → ERC-XXXX draft verdict `HOLD` / `AWAITING_OBSERVATION`.
6. `verifySettlementReceipt(receipt)` re-computes every digest and binding (25 checks).

## Data flow — Workflow B (NEAR Confidential Intents, dry-run)

1. `createConfidentialIntent({ workflow: 'near-confidential', payee: EVM recipient, amount: BSC USDC,
   near: { confidentiality: 'basic', destination: Arbitrum USDC } })`.
2. Adapter resolves `originAsset` / `destinationAsset` from `config/near-assets.json` and checks the
   token contract and decimals against the intent.
3. `buildQuoteRequest(...)` → 1Click quote body with `confidentiality`, `depositType: ORIGIN_CHAIN`,
   `recipientType: DESTINATION_CHAIN`, `refundType: ORIGIN_CHAIN`, `dry: true`, ISO deadline.
   Validated by `NearQuoteRequestSchema`.
4. Without a partner key or user session, the adapter returns `auth-required` and a null quote without calling 1Click. The [user-only control](NEAR-SESSION.md) received HTTP 401 on basic. The [partner-only run](../evidence/near-partner-only.json) sent `X-API-Key` and received HTTP 201 on basic and advanced. Combined credentials remain untested against the live API.
5. Before accepting a confidential estimate, the adapter checks the echoed request, amounts and absence of deposit instructions. A failed check stops the comparison. All dry receipts retain `HOLD` and the NEAR §7.1 disclosure, even when the status is `quote-received`.

## Live-mode boundary

`AnomaPayDryRunAdapter.livePayIntent()` throws `LIVE_NOT_IMPLEMENTED` with the prerequisite list.
The NEAR adapter never fabricates a quote. Nothing in this repository holds a private key, a JWT,
or an approval to spend funds. See [`E2E-CHECKLIST.md`](E2E-CHECKLIST.md).

## Determinism

- All hashes are computed over canonical JSON (sorted object keys) or over explicit UTF-8 strings.
- Tests fix `intentId` and `now`; `dry-run` uses the clock and a fresh UUID.
- Demo accounts use per-process random data via `createUserKeyringFromIkm` — they are labelled
  `demo: true` and must never be funded.
- The Permit2 signer and the 1Click `recipient`/`refundTo` are throwaway addresses derived locally.
