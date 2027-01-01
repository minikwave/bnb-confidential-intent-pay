# AnomaPay SDK — what was verified with the published package (2026-12-26)

Environment: Node **v24.11.0**, npm 11.6.1, Linux x64 (workspace sandbox).
Everything listed under "Verified locally" ran as real code against the npm package; no wallet
with funds was created or used, and no Anoma backend call was made.

## Package

| Item | Value |
|---|---|
| Package | `@anomaorg/anoma-app-sdk` **2.0.1** (latest dist-tag; published 2026-11-25) |
| License / repo | Apache-2.0 · `github.com/anoma/anoma-app-sdk` |
| Install | `npm install` → 23 packages in ~11 s (with peer `viem ^2.53.1`, `zod ^4.1.13`) |
| Engines | `node >= 22` |
| Own deps | `@anomaorg/arm-bindings 2.0.0`, `@noble/*`, `@scure/base`, `bs58`, `crc-32` |
| Exports | `.` (everything) and `./primitives` only — `./api`, `./lib`, `./constants`, `./domain` were removed in 1.0.0 (CHANGELOG) |
| WASM | `@anomaorg/arm-bindings/generated/web/wasm-bindgen/index_bg.wasm` (536,010 bytes) |

## Verified locally (real SDK calls)

| Call | Observed result |
|---|---|
| `await initSdk()` | OK (this is `initArmBindings` from arm-bindings; note: the docs page calls it `initWasm`, which 2.0.1 does **not** export) |
| Node `fetch(file://…)` during WASM load | fails in Node (`not implemented... yet...` from undici) → `src/lib/sdk-node.mjs` installs a narrow `file:` fetch shim (browsers need none) |
| `createUserKeyring(seed32)` | keyring keys: `authorityKeyPair`, `nullifierKeyPair`, `encryptionKeyPair`, `discoveryKeyPair`, `storageKey`; same seed → same keys |
| `getPayAddressFromKeyring(keyring)` | **184-char Base58** string (`bs58` of 135 bytes: 33+33+33+32 public keys + 4-byte CRC32) |
| `PAY_ADDRESS_BYTE_LENGTH` | 135 |
| `isValidPayAddress(pay)` | `true` for the emitted address; `false` for a 1-character mutation (CRC32), for `'not-an-address'` |
| `decodePayAddress(pay)` | 4 keys: authority/discovery/encryption (33 B each) + nullifierKeyCommitment (32 B) |
| `encodePayAddress(extractUserPublicKeys(kr))` | equals `getPayAddressFromKeyring(kr)` |
| `createUserKeyringFromIkm(ikm, salt)` | deterministic (used for the demo accounts) |
| `createUserKeyringFromPasskey(credential, salt)` | deterministic from a WebAuthn PRF output (`credential.getClientExtensionResults().prf.results.first`); a credential without PRF throws `The selected Passkey provider doesn't support WebAuthn PRF extension…` |
| `toUserKeyringJson` / `fromUserKeyringJson` | round-trip preserves the Pay Address |
| `TransferBuilder.init(vk)` | OK for a 64-hex `vk` **without** `0x`; passing the 0x-prefixed `LEGACY_TRANSFER_LOGIC_REF` throws `Invalid hex length for TransferLogic, expected 64, received 66` |
| `builder.client.createMintResources({ userAddress, forwarderAddress, token, quantity, keyring })` | OK → `{ actionTree, createdResource, consumedResource }`; `actionTree.root().toHex()` is 64 hex; `actionTree.toWitness()` returns `0x` + 64 hex for Permit2 |
| Permit2 witness signature (viem `signTypedData`) | `PermitWitnessTransferFrom` with `permitted{token,amount}`, `spender`, `nonce` (uint256), `deadline` (uint256), `witness{actionTreeRoot}`; domain `{ name: "Permit2", chainId: 56, verifyingContract: 0x000000000022D473030F116dDEE9F6B43aC78BA3 }` → 65-byte signature (this is the typed-data shape the live anomapay.app bundle builds: witness type `Witness { actionTreeRoot: bytes32 }`, deadline = now + 1,800,000 ms) |
| `builder.buildMintParameters(mintResources, { deadline, nonce, signature }, evmAddress, token, keyring)` | OK → `Parameters { resources: [ { consumed: { resource, nullifierKey, witnessData: { TokenTransferEphemeralWrap: { permit2Data, senderWalletAddress, tokenContractAddress } } } }, { created: { resource, witnessData: { TokenTransferPersistent: { … } } } } ] }` (~1.8 KB) |

### Discrepancies between the docs site and the published 2.0.1 package

The docs pages (`docs.anoma.net/sdk-overview`, `getting-started`, `transfers`, last updated
2026-04-02) describe an older SDK. Against the installed package:

| Docs say | Package 2.0.1 ships |
|---|---|
| `initWasm()` | `initSdk()` |
| Pay Address = "180-character Base64URL" | **184-character Base58** (`bs58.encode`) |
| subpath imports `…/api`, `…/domain`, `…/lib`, `…/constants`, `…/wasm` | only `.` and `./primitives` |
| `TransferBackendClient`, `IndexerClient`, `EnvioClient`, `FeedbackClient` | **not exported** in 2.0.1 (`examples/balance/src/main.ts` on `main` imports them, so they appear to return in a later release) |
| `allSupportedChains`, `signPermit`, `getPermit2Data`, `toDeadline` | **not exported** in 2.0.1 |
| `TransferBuilder.init()` with no argument | `TransferBuilder.init(transferLogicVerifyingKey)` (64 hex, no `0x`) |
| `new ParametersDraftResolver(builder, keyring)` | `new ParametersDraftResolver(builder, senderPublicKeys, senderNullifierKey, chain)` |

Because the API clients are not in 2.0.1, a live submission needs either a newer SDK release or the
v2 HTTP endpoints called directly (paths below). The scaffold therefore stops after the locally
computable part (keys → deposit payload) and records the rest in `E2E-CHECKLIST.md`.

## Deployment references (BSC, chainId 56)

From the Anoma Explorer contracts catalogue (`https://explorer.anoma.net/contracts`, read
2026-12-26) — v2 production deployments:

| Contract | BSC address | Explorer link |
|---|---|---|
| Protocol Adapter (`protocol_adapter v2`) | `0x96F77C57a9fD3C3bD9fa249dEd3D81335BFD053b` | https://bscscan.com/address/0x96F77C57a9fD3C3bD9fa249dEd3D81335BFD053b |
| ERC20 Forwarder (`erc20_forwarder v2`) | `0x4902fDf89CaA9F5957892367FE6ef2fa65Daa607` | https://bscscan.com/address/0x4902fDf89CaA9F5957892367FE6ef2fa65Daa607 |
| Generic Call Forwarder (`generic_call_forwarder v2`) | `0xd6809e7FEE86A353986ddDa268D081559B722Bcc` | https://bscscan.com/address/0xd6809e7FEE86A353986ddDa268D081559B722Bcc |

Tokens on BSC (from the 1Click `/v0/tokens` snapshot, 2026-12-26 07:39Z, 18 decimals each):

- USDC `0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d`
- USDT `0x55d398326f99059ff775485246999027b3197955`

The docs say applications should resolve addresses from the **backend network configuration**
rather than hard-coding them; `config/bnb.reference.json` records both the explorer values and that
instruction. Before a live run, replace them with the values returned by `/configuration/all`.

## Live backend (v2) — read from the live app bundle

The current anomapay.app bundle (`assets/index-CfFzbsl0.js`, fetched 2026-12-26) sets:

| Setting | Value |
|---|---|
| `VITE_APP_BACKEND_BASE_URL` | `https://pay.v2.prod.heliax.app` |
| `VITE_APP_INDEXER_BASE_URL` | `https://galileo.v2.prod.heliax.app` |
| feedback | `https://feedback.prod.heliax.app` |

Observed endpoint paths in the bundle (v2, relative to the backend base):

- `/configuration/all`, `/transactions/{network}`, `/transactions/{id}`, `/transactions/{id}/status`,
  `/transactions/receipt/{network}/{hash}`, `/transactions/{network}/estimate-fee`,
  `/tokens/prices`, `/tokens/{network}/{address}/balances`, `/tokens/{network}/{wallet}/permit2/{token}/allowance`, `/health`
- Indexer: `/health`, `/add_key`, `/tags/{discoveryPrivateKey}`, `/nullifying-transactions`, `/sync-status`, `/alchemy`

Probe from this workspace (2026-12-26):

| Request | Result |
|---|---|
| `GET https://pay.v2.prod.heliax.app/configuration/all` | **HTTP 451** `{"message":"service not available in your region"}` |
| `https://backend.anoma.money` (old docs URL) | DNS does not resolve |
| `https://pay.prod.heliax.app/api/v1/configuration/all` (v0.18 endpoint) | HTTP 404 (v1 API removed) |

## 2026-12-27 follow-up

The [same configuration request](../evidence/heliax-bsc.json) returned **HTTP 200** in Codex. The earlier response explicitly mentioned a region. The egress jurisdiction and exact policy were never independently established. The backend included BSC chain 56 and 35 token entries, with no testnet listed. We matched the protocol adapter, both forwarders and the USDC/USDT contracts and precision. The published transfer logic reference differed from the SDK legacy constant. The refreshed [public configuration](../config/bnb.reference.json) now drives the local payload preview. See [the read-only verification path](../README.md#rechecking-the-heliax-block).

## What was NOT done

- No backend transaction submission (`/transactions/...`), no proof requested.
- No Permit2 approval, no ERC-20 transfer, no deposit on BSC.
- The local SDK test sent no mainnet or testnet transaction. `AnomaPayDryRunAdapter.livePayIntent()` refuses with
  the prerequisite list until those steps are built and the user approves real funds.
