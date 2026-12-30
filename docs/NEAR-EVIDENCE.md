# NEAR Intents · 1Click verification

The [authenticated control](NEAR-SESSION.md) records two later logins and the quote results separately.

NEAR is the separate cross-chain quote example in Confidential Intent Pay. The AnomaPay flow never sends a Pay Address to 1Click. This check measures the public API and the app's response to missing authentication. A confidential quote and settlement remain unverified.

## Recorded run · 30 Dec 2026, 15:47 UTC

The [sanitized capture](../evidence/near-dry.json) repeats the [earlier BSC to Arbitrum route](../evidence/live-probes.json). All three quote requests used the same synthetic addresses, 1 USDC input, 1% slippage tolerance, deadline and `dry: true`. Only the confidentiality level changed. No credentials, signing, deposits or transfers were involved.

| API call | HTTP | Time | Observation |
| --- | ---: | ---: | --- |
| GET /v0/tokens | 200 | 905 ms | 235 assets. Both USDC asset IDs, contracts, chains and decimal counts matched the snapshot. |
| POST /v0/quote · public | 201 | 635 ms | Request echoed exactly on all submitted fields. Estimated output 0.994398 USDC, minimum 0.984454 USDC. |
| POST /v0/quote · basic | 401 | 316 ms | User authentication required. No quote. |
| POST /v0/quote · advanced | 401 | 260 ms | User authentication required. No quote. |

The public estimate has expired. No deposit address was observed. The capture includes UTC times, HTTP dates, byte counts and SHA-256 fingerprints of the response bodies before filtering. Fingerprints identify the original response bytes. They cannot authenticate the provider or be recomputed from the filtered JSON alone.

## What happens in the app

The [adapter](../src/adapters/near/adapter.mjs) ran both private scenarios with an empty credential environment and a transport that rejects any request. Each made **zero calls**, returned `auth-required`, and produced an unsigned HOLD receipt that passed all 25 local consistency checks. The network comparisons above run separately in the diagnostic script. There is no automatic public retry.

[1Click documents dry requests](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/making-a-request) and [distinguishes a partner key from a user session](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication). The two 401 responses do not establish whether a partner key alone would suffice. No authenticated flow, on-chain privacy or eligibility for a separate award is claimed.

## Reproduce with Node.js 22+

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test tests/near-evidence.test.mjs tests/near.test.mjs
node scripts/near-evidence.mjs
```

The tests use offline fixtures. The last command makes one public token lookup and three dry quote requests to 1Click. It writes `out/near-dry.json` only after validation succeeds. The archived capture stays unchanged. Prices, asset counts, timestamps and timings can vary.
