# AnomaPay route check for a 1 USDC invoice

**Decision — HOLD, awaiting settlement evidence.** The demo's BSC route is consistent with the recorded public configuration and contract reads. No payment was made.

## Reproduce

Use Node 22+ and the root lockfile. Run the test offline after installation. The last command is optional and performs a fresh public configuration GET and read-only BSC queries, writing JSON to stdout.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --no-deprecation --test tests/anomapay-route.test.mjs
node --no-deprecation scripts/anomapay-route.mjs
```

The [recorded JSON](../evidence/anomapay-route.json) retains the block hash, response digest, bytecode sizes and hashes, 17 public getter requests and return values, and a local routing summary. The checks run against the public addresses from the [Anoma Explorer](https://explorer.anoma.net/contracts). Neither the receiver address nor any invoice field is sent to the network.

## Observations

The [Heliax configuration](https://pay.v2.prod.heliax.app/configuration/all) returned HTTP 200 and listed 35 tokens on BSC. No testnet appeared. The script read [BSC block 142473814](https://bscscan.com/block/142473814) via the finalized tag, pinned reads to its height and rechecked its hash. The observations were made on 2026-12-31 UTC.

| Public contract | Recorded checks |
| --- | --- |
| [Protocol Adapter](https://bscscan.com/address/0x96F77C57a9fD3C3bD9fa249dEd3D81335BFD053b) | Version 2.0.2, adapter and verifier reported unpaused |
| [ERC-20 Forwarder](https://bscscan.com/address/0x4902fDf89CaA9F5957892367FE6ef2fa65Daa607) | Version 2.0.0, adapter and transfer logic match Heliax |
| [Generic Call Forwarder](https://bscscan.com/address/0xd6809e7FEE86A353986ddDa268D081559B722Bcc) | Version 2.0.0, adapter and generic logic match Heliax |
| [USDC](https://bscscan.com/address/0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d) and [USDT](https://bscscan.com/address/0x55d398326f99059ff775485246999027b3197955) | Both had deployed code, matching symbols and 18 decimals. Both were marked fee-enabled by Heliax. |

The adapter reported neither forwarder's logic reference denied for creation or consumption. The generic forwarder is checked for deployment consistency. The invoice's deposit preview specifically targets the ERC-20 forwarder. The two proxy code hashes refer to the code at the published addresses. Neither the hashes nor the flags prove backend acceptance.

## Local receipt checks and limits

The script decodes the Pay Address in the [existing dry-run receipt](../evidence/receipt-anomapay.json) with the Anoma App SDK and compares all four public receiver fields, then validates the receipt's existing commitments. It checks the preview's chain, spender, token and quantity against the public deployment and compares the 10¹⁸ atomic units to the [independent SDK transfer rehearsal](../evidence/anomapay-transfer.json). That rehearsal used a fresh synthetic recipient. The comparison links asset, amount and reviewed configuration only. It cannot establish that the two runs used the same recipient, or identify the intended merchant.

A recipient, asset, amount, contract or receipt mismatch leaves the route on HOLD with a diagnostic reason. Valid public reads also stay on HOLD. This check does not establish a current invoice, allowance, fee quote, proof, accepted deposit or observed private transfer. No account, signing, indexer registration, transaction or funds were used.
