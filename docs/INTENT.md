# ConfidentialIntent (cip/1) and the settlement receipt

## 1. Intent document

```json
{
  "version": "cip/1",
  "intentId": "UUID (idempotency key)",
  "createdAt": "ISO-8601",
  "expiresAt": "ISO-8601",
  "workflow": "anomapay | near-confidential",
  "payee": { "kind": "anomapay-pay-address", "payAddress": "…" }
        |  { "kind": "evm", "address": "0x…" }
        |  { "kind": "near-account", "account": "…near" },
  "amount": {
    "quantity": "base units as a decimal string, e.g. 1000000000000000000",
    "token": { "symbol": "USDC", "network": "bsc|arb|base|eth", "contract": "0x…", "decimals": 18 }
  },
  "near": {                              // required iff workflow = near-confidential
    "confidentiality": "basic | advanced",
    "destination": { "network": "arb|base|eth", "symbol": "USDC", "contract": "0x…", "decimals": 6 }
  },
  "memo": "≤140 chars (optional)"
}
```

Validation rules enforced by `ConfidentialIntentSchema` (`src/domain/intent.mjs`):

- `anomapay` → `payee.kind` must be `anomapay-pay-address`, token network must be `bsc`
  (AnomaPay V1 settles on BNB Smart Chain in this scaffold).
- `near-confidential` → `payee.kind` must be `evm` and `near` must be present, with
  `confidentiality ∈ {basic, advanced}`.
- `quantity` is a positive integer string (no floats, no units).
- An expired intent (`expiresAt <= now`) is refused by `assertIntentPayable`.

## 2. criteriaHash === intentHash (ERC-XXXX v2 rule)

ERC-XXXX v2: `criteriaHash = keccak256(UTF-8 bytes of the criteria preimage)`, hashed exactly as
written (no normalization, no trimming). The preimage for a ConfidentialIntent is:

```
confidential-intent-pay/criteria/v1
intentId: <uuid>
workflow: <anomapay | near-confidential>
payee: <kind>:<value>
amount: <quantity> <SYMBOL> on <network> (<contract>, decimals <d>)
expiresAt: <ISO-8601>
route: anomapay-shielded-pool (bsc)
     | confidentiality=<basic|advanced>; destination=<network>:<SYMBOL>:<contract>:<decimals>
memo: <memo or ->
```

The result is carried in the receipt twice (`intent.criteriaHash` and
`ercXXXX.receipt.criteriaHash`) and re-computed during verification.

The same hashing rule reproduces the worked example in the ERC-XXXX v2 draft
(`tests/intent.test.mjs`):

```
keccak256("accept if the delivered file has a valid CSV header (timestamp,amount) and at least 10 data rows; job #42")
= 0x96a042c135c7e30d057211a6a456b1de5c197aa4c6dee476fecbf70d4266ffec
```

## 3. commitment (typed settlement reference)

```
commitment = keccak256(UTF-8("confidential-intent-pay/commitment/v1\n" + canonicalJson(intent)))
```

It is published as a typed settlement reference:

```json
{ "type": "commitment", "scheme": "cip/intent-v1", "network": "eip155:56", "value": "0x…" }
```

- `scheme` says how the commitment is redeemed: the payee presents the intent and the receipt;
  anyone can recompute the commitment from the intent alone (it holds no secret).
- `network` is the CAIP-2 of the chain the token lives on (the commitment is network-scoped).

## 4. Clearing record and clearing_digest

```json
{
  "schema": "cip/clearing-record/v1",
  "mode": "dry-run | live",
  "status": "simulated-settled | quote-ready | quote-received | auth-required | pending | settled | failed",
  "workflow": "…",
  "network": "eip155:56 | …",
  "intentId": "…",
  "criteriaHash": "0x…",
  "commitment": "0x…",
  "payee": "kind:value",
  "token": { "symbol": "USDC", "network": "bsc", "contract": "0x…", "decimals": 18 },
  "quantity": "1000000000000000000",
  "destination": null | { "network": "arb", "symbol": "USDC", "contract": "0x…", "decimals": 6, "confidentiality": "basic" },
  "settledAt": null | "ISO-8601",
  "references": [ … typed settlement references … ],
  "settlementMeta": { … provider, simulated flag, steps, deposit preview, auth state … }
}
```

`clearing_digest`:

```json
{ "algorithm": "sha256", "covers": "cip/clearing-record/v1 canonical JSON (UTF-8)", "value": "0x…" }
```

- `value = sha256(UTF-8(canonicalJson(clearingRecord)))` where canonical JSON sorts object keys.
- The digest covers everything in the record — including the `simulated: true` flags and the
  simulator step labels in dry-run, so a dry-run digest can never be mistaken for a settled one.
- The digest is also the ERC-XXXX `deliverableHash`.

## 5. Typed settlement references (x402 #4891 / PR #4913 shape)

| type | required fields | canonical-form rule |
|---|---|---|
| `tx_hash` | `network` (CAIP-2), `value` | lowercase `0x` + 64 hex exactly as the network emits it; uppercase is rejected, not normalised |
| `commitment` | `scheme`, `network` (CAIP-2), `value` | `scheme` names how it is redeemed (`cip/intent-v1`) |
| `clearing_digest` | `algorithm` (`sha256`), `covers`, `value` | names the algorithm and the bytes it covers |
| `psp_reference` | `issuer` (versioned), `value` | issuer identifies the provider |

Dry-run receipts carry only the `commitment` reference. A `tx_hash` reference is added only when a
real settlement transaction has been observed (live mode).

## 6. Settlement receipt and ERC-XXXX v2 mapping

`receipt.ercXXXX.receipt` is the 17-field `VerdictReceipt` from the ERC-XXXX v2 draft:

| ERC-XXXX field | Value |
|---|---|
| `requestId` | `keccak256("cip/request/v1|<workflow>|<intentId>")` |
| `attemptId` | `keccak256("cip/attempt/v1|<clearing_digest.value>")` |
| `targetContract` | AnomaPay Protocol Adapter on BSC (Workflow A, from `config/bnb.reference.json`); zero address for Workflow B (no on-chain consumer contract yet) |
| `subjectId` | `keccak256("cip/subject/v1|<intentId>")` |
| `deliverableHash` | `clearing_digest.value` |
| `criteriaHash` | `intentHash` |
| `verdict` | `HOLD`(6) dry-run/pending · `PASS`(1) live observed settlement · `FAIL`(2) failure |
| `independence` | `SELF_REPORTED`(1) — the settlement watcher is operator-run |
| `reasonCode` | `AWAITING_OBSERVATION`(14) · `OK`(1) · `MISMATCH`(2) · `OTHER`(255) |
| `observedAt` | unix seconds (settledAt or receipt time) |
| `validUntil` | `observedAt + 86400` for `PASS`, else `0` |
| `evaluator` / `client` / `provider` | zero address in the unsigned draft |
| `evidenceRoot` | `keccak256(canonicalJson({ schema: "cip/evidence-refs/v1", references, settlementMeta }))` |
| `escalationURI` | `""` |
| `reviewDeadline` | `0` |

Type string and hash (recomputed in tests):

```
VerdictReceipt(bytes32 requestId,bytes32 attemptId,address targetContract,bytes32 subjectId,bytes32 deliverableHash,bytes32 criteriaHash,uint8 verdict,uint8 independence,uint8 reasonCode,uint64 observedAt,uint64 validUntil,address evaluator,address client,address provider,bytes32 evidenceRoot,string escalationURI,uint64 reviewDeadline)
→ 0xb63ce326116ae2433be180da4359ed10402eb1df680d332553f96e63c816ea86
```

The receipt object is **unsigned** (`signed: false`). Signing (EIP-712 with an evaluator key) and a
consumer contract are later steps; see [`E2E-CHECKLIST.md`](E2E-CHECKLIST.md).

## 7. Verification (`verifySettlementReceipt`)

Re-computed from the receipt body with no network access (25 checks):

- `criteriaHash`, `commitment` against the intent
- `clearing_digest` against the stored clearing record and its `algorithm`/`covers`
- `requestId`, `attemptId`, `subjectId`, `evidenceRoot`
- ERC-XXXX v2 type hash constant
- every typed reference parses in canonical form; the commitment reference matches
- verdict honesty: `PASS` only for `mode: "live"` + `status: "settled"`, with non-zero
  `criteriaHash`/`deliverableHash`/`evidenceRoot` and `validUntil > observedAt`
- required disclosure present (NEAR §7.1 sentence / AnomaPay deposit-withdraw disclosure)
- address-shaped fields are addresses
