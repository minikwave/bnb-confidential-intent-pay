# AnomaPay private transfer rehearsal

A merchant can check the payment amount and who would receive the change before a proving request. This standalone example exercises the SDK directly. The main demo still uses a simulated settlement pool and holds its receipt for independent observation.

## Reproduce

Use Node.js 22+ from the repository root. Install once with `npm ci --ignore-scripts --no-audit --no-fund`. Then run either command offline.

```sh
node --no-deprecation scripts/anomapay-transfer.mjs
node --no-deprecation --test tests/anomapay-transfer.test.mjs
```

The [recorded output](../evidence/anomapay-transfer.json) retains only summary values. Fresh in-memory keys change on every run. The regression test ignores the Node version and timestamp when comparing the summaries.

## What the SDK did

The [Anoma transfer guide](https://docs.anoma.net/transfers) describes a transfer between private accounts. We use the API signatures shipped by `@anomaorg/anoma-app-sdk@2.0.1`. The script creates a synthetic sender resource using the BSC forwarder and USDC token reference. The resource stands in for an indexed input. It has no on-chain value.

| Independent case | SDK result |
| --- | --- |
| Spend 1 of 1 USDC | One persistent output for the payee |
| Spend 0.75 of 1 USDC | 0.75 for the payee and 0.25 back to the sender |
| Spend one atomic unit over the input | Insufficient resources |
| Request zero units | Invalid quantity |
| Request USDT against the USDC resource | No matching resources |

For each positive case, `ParametersDraftResolver` selects the resource and computes change. `PayloadBuilder.withAuthorization().build()` creates the local parameters. Checks compare each output's discovery, encryption and authority fields against its intended receiver, verify the token and total, and check that the sender authorization field is populated. All key material, addresses, signatures and payloads stay in memory.

## Separate public configuration check

The [saved configuration review](../evidence/anomapay-bsc-recheck.json) records a read-only [Heliax GET](https://pay.v2.prod.heliax.app/configuration/all) on 2026-12-30 UTC. It returned HTTP 200. The BSC adapter, two forwarders, USDC, USDT and transfer logic reference matched the project fixture. That response listed no testnets. The sender never connects to this endpoint. Run `npm run config:check` separately to refresh the public check in `out/heliax-bsc.json`.

No indexer sync, fee quote, backend verification, proof, broadcast, on-chain settlement or funds movement was attempted. The output amounts illustrate local resource accounting before any fee.
