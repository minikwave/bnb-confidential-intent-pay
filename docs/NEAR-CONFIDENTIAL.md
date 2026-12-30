# NEAR Confidential Intents — what the 1Click API accepts, verified 2026-12-26

For later user authentication results and the opt-in command see [session checks](NEAR-SESSION.md).

Sources: `docs.near-intents.org` — Confidential Swaps, Confidential Intents, Making a Request,
API Keys (Authentication). Live probes were run read-only on 2026-12-26 (`npm run probe:live`,
raw output in `out/live-probes.json`). **No deposit, no swap, no JWT was used or invented.**

## Integration path used here (foreign-to-foreign)

"Run a normal `ORIGIN_CHAIN` → `DESTINATION_CHAIN` swap and set the `confidentiality` parameter to
`basic` or `advanced`." — most partners only need this. The request is otherwise identical to a
standard 1Click quote; `depositType: "ORIGIN_CHAIN"`, `recipientType: "DESTINATION_CHAIN"`,
`refundType: "ORIGIN_CHAIN"`.

The other path — `depositType`/`recipientType`/`refundType: "CONFIDENTIAL_INTENTS"` for balances
already inside the Confidential Intents account — needs **Signed Intent Execution** and is rejected
by this adapter's schema (`quote-schema.mjs`).

## Live probe results (2026-12-26, from this workspace)

| Probe | Result |
|---|---|
| `GET https://1click.chaindefuser.com/v0/tokens` | **200**, 235 tokens; snapshot assets (BSC USDC/USDT, Arbitrum USDC) still present |
| `POST /v0/quote` · `confidentiality: "public"` · `dry: true` · no auth | **201** — quote returned, `quoteRequest.confidentiality: "public"`, `amountOut 994398` (1 USDC BSC → 0.994398 USDC Arbitrum) |
| `POST /v0/quote` · `confidentiality: "basic"` · `dry: true` · **no auth** | **401** `{"message":"User authentication is required for confidential intent quotes","error":"Unauthorized","statusCode":401}` |
| `POST /v0/quote` · `confidentiality: "advanced"` · `dry: true` · **no auth** | **401** (same message) |
| Authenticated confidential quote | **not attempted** — `NEAR_INTENTS_JWT` is not set and no token was fabricated |

Consequences reflected in the code:

- `NearIntentsAdapter.requestQuote()` never sends a confidential request without a JWT; it returns
  `{ ok: false, code: "AUTH_REQUIRED", attempted: false }`.
- `dryRunPay()` returns `status: "auth-required"`, `quote: null`, receipt verdict `HOLD` /
  `AWAITING_OBSERVATION`.
- A dry public quote (`confidentiality: "public"`) is the only quote the adapter will request
  unauthenticated; the confidential workflow never falls back to it silently.

## Authentication and follow-up

The [2026-12-27 original-route repeat](../evidence/live-probes.json) again found 235 token entries, a public 201, and 401 for both private levels. The plain 201 contained no deposit address. Neither probe nor demo sends a partner token. The adapter supports an explicitly configured partner header for dry requests. It does not implement user login.

The observed 401 requested user authentication. A Partner JWT identifies the app. Whether it suffices here is unverified. See the [partner checklist](../PARTNER-JWT.md) and [1Click authentication guide](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication).

## Terms of Service §7.1 disclosure

Every NEAR receipt carries this sentence and the demo page shows it:

> Confidential swap: the swap settles on the NEAR private shard, while the deposit on the origin chain and the payout on the destination chain remain public transactions. They usually happen close in time and carry similar value, so an observer can often pair them and follow the swap end to end.

`npm run guard` fails if the sentence disappears from the disclosure module, the README or this
document, and `verifySettlementReceipt` fails any NEAR receipt that lacks it.

## Asset ids used (from the real `/v0/tokens` response)

| Chain | Symbol | assetId | Decimals |
|---|---|---|---:|
| bsc | USDC | `nep141:bnb-0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d.omdep.near` | 18 |
| bsc | USDT | `nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near` | 18 |
| arb | USDC | `nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near` | 6 |
| base | USDC | `nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near` | 6 |
| eth | USDC | `nep141:eth-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.omft.near` | 6 |
| eth | USDT | `nep141:eth-0xdac17f958d2ee523a2206206994597c13d831ec7.omft.near` | 6 |

Full snapshot with capture time: `config/near-assets.json`.
