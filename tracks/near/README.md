# Veil Invoice

Veil Invoice checks whether a confidential NEAR 1Click quote could cover an invoice. Enter a budget in BNB Smart Chain USDC and an amount due in Arbitrum USDC. The app compares the **minimum** quoted payout with the amount due. Payment stays on hold in every outcome. The app has no wallet connector, signing method, deposit route or settlement action.

## Try the review

Use Node.js 22 or later. No package installation, application account or partner key is needed to replay the sample.

```sh
node server.mjs
```

Open [the local app](http://127.0.0.1:18757/). It binds to IPv4 loopback only. Set `VEIL_PORT` to choose a different local port.

1. Start with the saved 1 USDC budget and 1 USDC invoice. Both archived modes returned an estimate of 0.994398 and a floor of 0.984454 USDC. The shortfall is **0.015546 USDC**.
2. Select **Advanced** and then **0.98**. The same floor now leaves a margin of **0.004454 USDC**. The saved budget stays fixed.
3. Choose **Inspect the quote checks** to see the response fingerprint. Use **Export review** for the public JSON.
4. Open **Test a rejected quote**. Change the echoed amount by one BSC atomic unit or move the review time to the cutoff. Both actions remove the result and disable export. Choose **Check saved quote** to restore the original.

The [original published observations](https://minikwave.github.io/bnb-confidential-intent-pay/evidence/near-partner-only.json) were recorded on 31 December 2026. The [bundled copy](evidence/near-partner-only.json) has SHA-256 `e0ca1d03323336a296959b9dccbe84768176dd0fdb37b843b973c2b797a126f7`. Preserve the original bytes and line endings. Each observation contains a request, selected output fields and the original response fingerprint. Replay reconstructs the echo using those recorded fields and uses the historical capture time. It cannot reproduce the full response or refresh the old price.

## Optional fresh dry quotes

Configure a server process with both `VEIL_ALLOW_NETWORK=1` and a dedicated `NEAR_1CLICK_API_KEY` supplied by its secret manager. Restart the local server from that environment. Never paste the key into the browser or commit it. The server does not read a credentials file.

Select **Fresh · NEAR 1Click**, choose **Basic** or **Advanced**, enter the budget and invoice amount and consent to one request. Each fresh check requires another consent. The [partner key](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication) goes only in the outbound `X-API-Key` header. The server sends one HTTPS POST to the [1Click quote endpoint](https://docs.near-intents.org/api-reference/oneclick/request-a-swap-quote). It requests `EXACT_INPUT`, `dry: true`, 100 basis points of slippage tolerance and the selected confidentiality mode. There is no public mode, retry, redirect, or alternate provider.

The partner sees the request including the exact BSC budget, USDC pair, mode, time limit and fixed public placeholder addresses ending in repeated 1s and 2s. The invoice amount due is used locally. The app does not request names, wallet addresses or invoice references. No deposit address is requested. The server refuses a response containing one.

The [confidential swap guide](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/confidential-swaps) describes the scope of confidentiality. Both modes request confidential handling for the swap. This demo checks the returned mode. It cannot demonstrate a stronger privacy guarantee for Advanced from a dry response. An actual deposit and payout on public chains could still be linked by timing and value.

### Validation and costs

The client builds neither the upstream payload nor the endpoint. The local API accepts a narrow set of invoice fields and constructs the request on the server. A fresh response must have HTTP 200 or 201, valid JSON, the matching request echo, a plausible timestamp, the exact input, and positive integer output values with a consistent floor. A missing partner key, an authorization refusal, an unexpected route, a malformed response or an expired review blocks the estimate. The five-minute cutoff is an application review limit based on the request deadline. A dry quote has no guaranteed price lifetime.

The calculation uses integer arithmetic with 18 BSC decimals and 6 Arbitrum decimals. Input minus expected output is a nominal USDC difference across chains. The estimate minus minimum shows quote headroom. Neither figure is a fee breakdown or an estimate of wallet gas. The floor can satisfy the invoice while the overall payment remains on hold.

### Local API and reproducibility

`GET /api/config` exposes only a Boolean flag. `POST /api/quote` requires the exact local origin, `Content-Type: application/json` and `X-Veil: 1`. The following body replays a recorded review.

```json
{"source":"recorded","mode":"advanced","amount":"1","due":"0.98","scenario":"original"}
```

For an authorized fresh review use `source: "fresh"` and `consent: true`. The scenario must remain `original`. The UI sends amounts as decimal strings. An export excludes invoice values, request addresses, timestamps, invoice identifiers, keys and raw response bodies. It includes the route, mode, result category, source, dry flag, hold state, response fingerprint and a checksum over a fixed field order. The checksum detects accidental changes. Anyone can recompute it, so it cannot authenticate the issuer or prove a payment. A shared response fingerprint can link copies of an export.

```sh
node --test test.mjs
node reproduce.mjs
node reproduce.mjs --verify veil-recorded-advanced.json
```

The third command checks a file exported from the app. The tests use an injected upstream fixture and an ephemeral loopback server. They cover input precision, mismatched and expired echoes, rejected partner access, response limits, public-mode rejection, archive integrity, static rendering and JSON export.

Only when explicitly authorized and running with the server environment configured, the following command requests **one** fresh dry quote and prints a minimal review record. Arguments are mode, BSC budget and Arbitrum amount due. Use the UI instead of the CLI for amounts that should stay out of shell history.

```sh
node reproduce.mjs --fresh advanced 1 0.98
```

## Static demo

Serve these six files from the same HTTPS directory, preserving the evidence subdirectory. All asset references are relative.

- `index.html`
- `app.js`
- `style.css`
- `review.mjs`
- `evidence/near-partner-only.json`
- `evidence/paired.json`

A nested path such as `/bnb-confidential-intent-pay/tracks/near/` uses browser-side replay, checks the archive digest and exports the same record format. Only the root page at `http://127.0.0.1:<port>/` can use the local API. Static pages make no quote requests. Serve the module with a JavaScript MIME type and the archive byte-for-byte. Opening the HTML directly from a file manager does not provide an HTTP origin for loading these assets.
## Independent partner check

On 1 January 2027, two fresh synthetic dry quotes returned HTTP 201. Both had a 0.984454 USDC minimum for a 1 USDC BSC budget. Basic with a 1.00 invoice fell short by 0.015546. Advanced with a 0.98 invoice had 0.004454 spare. Both checks held payment. The local invoice targets explain the different decisions. Both quotes have expired.

Run `node audit-quotes.mjs` to check the recorded decision shape, status, checksum and arithmetic. Run `node audit-quotes.mjs --fresh` with the two server environment variables configured to request a new pair. The full JSON printed by this optional test contains synthetic amounts. The app's Export review button omits amounts. Checksums detect accidental changes, not forgery. The December replay and January observations are separate. No signed intent, deposit address or execution is requested.
