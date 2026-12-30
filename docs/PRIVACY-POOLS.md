# Privacy Pools v2 on BNB Chain

The [new SDK check](../examples/privacy-pools/README.md) now reads direct-deposit eligibility and unit limits on BSC separately from this initial catalog comparison.

**Public catalog result for this demo — HOLD_ASSET_NOT_LISTED**

The [demo receipt](../evidence/receipt-anomapay.json) requests one BSC USDC. An [independent read-only check](../evidence/privacy-pools.json) on 2026-12-30 UTC found BNB, USDT, FDUSD, U and ppUSDT in the [production relayer catalog](https://relayer-v2-prod-149184580131.us-east1.run.app/v1/details) for chain 56. It did not list the requested USDC contract. The standalone checker holds this route. It never substitutes another asset or chain. The main app's payment flow is unchanged.

The [BNB deployment guide](https://docs.privacypools.com/deployments/bnb) distinguishes relay, swap and direct deposit assets. Its September example excluded FDUSD from the relayer. Our later snapshot includes FDUSD. The same guide describes USDT entering via a router into ppUSDT. A ticker alone cannot establish deposit eligibility. Even an exact address match leaves the decision pending an independent read of `Entrypoint.assets(asset)`, including enabled status and minimum amount. No on-chain read or quote was made here.

## Reproduce with Node 22+

From the project root, run the offline regression tests first. To obtain a fresh public listing, run the second command.

```sh
node --test tests/privacy-pools.test.mjs
node scripts/privacy-pools.mjs
```

The tests compare a fixed public sample to the local receipt and exercise chain and token mismatches. The live command sends one fixed GET with no invoice, address parameter, body or credentials. Only BSC token tickers and contract addresses, public sample fields, the response digest and check metadata appear in the output. A network error or unexpected schema stops the check.

## What remains for an SDK prototype

The [SDK setup guide](https://docs.privacypools.com/dev-guide/local-setup) describes building `@privacy-pools-v2/sdk` from its workspace. [Sepolia](https://docs.privacypools.com/deployments/sepolia) is the default development deployment and has separate test USDC. An actual BSC prototype would need an explicit [PoolSessionBuilder deployment](https://docs.privacypools.com/sdk/pool-session-builder), matching circuits and verifiers, and suitable indexer or archive access. This check used no Privacy Pools SDK, ASP attestation, wallet, proof, deposit, withdrawal or transaction. It only establishes a catalog compatibility result.
