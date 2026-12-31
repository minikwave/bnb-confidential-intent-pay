# NEAR 1Click · partner and user authentication

The app requests a dry estimate for 1 USDC from BSC to Arbitrum through `NearIntentsAdapter`. A quote leaves the invoice open. The separate AnomaPay lesson never sends its payment address to 1Click.

## Partner only · 31 December 2026 UTC

The [partner-only report](../evidence/near-partner-only.json) was captured at `2026-12-31T08:49:28.247Z`. With `X-API-Key` alone, 1Click returned HTTP 201 for basic (816 ms) and advanced (640 ms). Both estimated 0.994398 USDC with a minimum of 0.984454 USDC. Each receipt passed 25 local checks and retained **HOLD**. The run required no user login or ownership signature. No deposit instructions or settlement followed.

## User session only · 30 December 2026 UTC

[Two independent runs](../evidence/near-session.json) used fresh, unfunded ERC-191 identities and the public salt from `intents.near`. Both used the same synthetic recipients as the [unauthenticated comparison](NEAR-EVIDENCE.md).

| Final NEAR block for the salt | Empty intent login | Basic quote with user session only | Receipt |
|---:|---|---|---|
| 231387649 | HTTP 201 | HTTP 401 | 25 checks, HOLD |
| 231387769 | HTTP 201 | HTTP 401, `Invalid token` | 25 checks, HOLD |

An earlier attempt using the documentation's example salt received 401. Two public RPCs reported a different value at block 231387565. The final code reads the live contract before constructing each proof. This comparison cannot isolate the cause of the first rejection.

The login issued a short-lived credential. The quote endpoint declined it. We stopped on the first rejected level in each session, so **advanced was not attempted with a session**. The earlier no-credential control returned 401 for both levels.

## Reproduce

Install with `npm ci --ignore-scripts --no-audit --no-fund`. Run `node --test tests/near-session.test.mjs` offline. The success responses in those tests are fixtures. They check header separation, empty ownership proof, current salt, field matching, redaction, terminal cleanup and absence of public fallback.

For a fresh check, choose one command in an interactive terminal.

- `node scripts/near-session.mjs --session-only` repeats the user-only control. It exits with status 1 on rejection and saves a filtered summary in `out/near-session.json`.
- `node scripts/near-session.mjs --partner-only` requests a confidential estimate using the partner header alone. It skips the NEAR RPC lookup and ownership proof. The filtered report goes to `out/near-partner-only.json`. This is an independent diagnostic, with no automatic fallback to another mode.
- `npm run near:partner` asks for an existing **1Click partner API key** with echo disabled. It sends the key as `X-API-Key` only to the fixed quote endpoint alongside a new user session in the Authorization header. Use only a key you are authorized to use. Never paste a wallet key, seed, password, user session or API key into an issue, terminal command or chat. No key is saved. The result goes to `out/near-partner.json`.

Both partner modes use a hidden terminal prompt. The local three-part check catches obvious mistakes but cannot authenticate a JWT. An accepted basic response must be HTTP 201, echo the request, contain consistent amounts and omit deposit instructions. Only then is advanced attempted. Authorization errors, throttling, transport failures and malformed estimates stop the comparison. The combined mode has only been exercised with [offline fixtures](../tests/near-session.test.mjs).

The [official authentication guide](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication) distinguishes partner and user credentials. The [quote reference](https://docs.near-intents.org/api-reference/oneclick/request-a-swap-quote) documents the partner header. Whether the combined credentials permit this route has not been verified. No permissions or account settings change.

## Scope and privacy

1. Only modes that use a user session invoke the [session helper](../src/adapters/near/quote-session.mjs). It sends a final-state [RPC view](https://docs.near.org/api/rpc/introduction) for `current_salt`. The versioned nonce follows the v0 wire layout of [intents-sdk 0.99.0](https://www.npmjs.com/package/@defuse-protocol/intents-sdk/v/0.99.0).
2. An in-memory account signs an [empty ownership intent](https://docs.near-intents.org/api-reference/user-auth/authenticate-user-with-signed-data) with a five-minute deadline. Its only destination is the 1Click authentication endpoint. We never use a wallet extension, refresh a session, read balances or publish a signed transaction.
3. The [runner](../scripts/near-session.mjs) allows only confidential, exact-input dry estimates. Redirects, embedded accounts, public fallback and app fees are excluded. A response with deposit instructions or changed request fields fails validation. The report omits credentials, proof, private keys, server error bodies and account identifiers of the ephemeral signer.
4. In [this routing mode](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/confidential-swaps), an executed swap would still have a public deposit and public payout. Neither test produced a deposit address, swap or transaction hash.
