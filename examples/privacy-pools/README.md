# Privacy Pools v2 on BSC — read-only SDK example

Can the demo's **1 USDC** enter the BSC pool as a direct deposit? At [block 142400218](https://bscscan.com/block/142400218), the Entrypoint returned `enabled=false` for the BSC USDC contract. The example returns `HOLD_DISABLED` and preserves the original asset. This check is independent of the AnomaPay rehearsal.

## Reproduce

Use Node 22+ from the repository root. The optional SDK example has its own lockfile. No wallet, API key or environment configuration is needed.

```sh
npm --prefix examples/privacy-pools ci --ignore-scripts --omit=optional --no-audit --no-fund
npm --prefix examples/privacy-pools test
node examples/privacy-pools/preflight.mjs
```

After installation the tests run offline. They replay thirteen public return values through the SDK and compare the decoded output to the [recorded result](../../evidence/privacy-pools-bsc.json). The final command reads a recent BSC block, checks the vault’s asset address and prints fresh JSON. The public RPC may rate-limit queries. A failed read stops the run.

## What was checked

The [0xbow release notes](https://github.com/0xbow-io/privacy-pools-v2-monorepo/releases) identify the public EVM SDK package. This example pins [version 1.1.0](https://www.npmjs.com/package/@0xbow/privacy-pools-v2-sdk/v/1.1.0), `ViemRPCInteractor` and `createEvmEntrypointInteractor`. It supplies the [documented BSC Entrypoint](https://docs.privacypools.com/deployments/bnb) explicitly. The SDK reads `poolVault()` and [six asset configurations](https://docs.privacypools.com/protocol/contracts/entrypoint) against one block. The SDK also reads the five ERC-20 decimal counts and a fixed ppUSDT share preview. The BNB unit comes from viem’s BSC metadata. The client checks the chain ID, PoolVault address and block hash and limits contract calls to those getters. No local receipt is transmitted.

| Public reference | In prior [relayer snapshot](../../evidence/privacy-pools.json) | Direct deposit enabled | Minimum when enabled |
| --- | --- | --- | --- |
| USDC, demo asset | No | No | — |
| Native BNB placeholder | Yes | Yes | 0.02 BNB |
| ppUSDT | Yes | Yes | 10 shares |
| USDT | Yes | No | — |
| FDUSD | Yes | Yes | 10 FDUSD |
| U | Yes | Yes | 10 U |

The relayer snapshot and on-chain read occurred at different times. USDT can appear in routing metadata while its direct deposit flag is off. Independent examples check each enabled asset at its minimum and one atomic unit below. The SDK's `isSameToken` helps check contract identity. The example rejects wrong units, excess precision and wrong-chain requests before converting decimal strings. Passing this boundary confirms only the asset flag and minimum amount.

## How the share check changes a decision

The [ppUSDT share contract](https://bscscan.com/address/0x6C17bE9c864254CA4b2d36223f31AdE94B4d64c2#readContract) returned **9.934045684178308331 shares** for a read-only `previewDeposit(10 × 10¹⁸)` at this block. The input is expressed in raw vault asset units. The ppUSDT minimum is 10 shares, so the example returns `HOLD_BELOW_MINIMUM`. Multiplying ten by the decimal scale alone would miss the [share conversion](https://docs.privacypools.com/protocol/contracts/pp-yield-token). This earlier SDK run covered the ERC-4626 preview only. The separate router comparison below uses a later block.

An earlier optional `aspRegistry()` call returned RPC error code 3. ASP configuration and attestations remain unverified and are outside the thirteen captured reads. No account, proof, signature, transfer, deposit, withdrawal, transaction broadcast or settlement was involved.

## Later checks on 31 December UTC

The [second capture](../../evidence/privacy-pools-recheck.json) repeats the thirteen reads at block 142485166. The share amount changed to 9.933896417134230421. Both previews remain below the ten-share threshold. The invoice asset remains disabled.

The independent [asset() return value](../../evidence/privacy-pools-asset.json) at block 142485449 decodes to `0xa9251ca9de909cb71783723713b21e4233fbf1b1`. This is different from the USDT contract used by the sample. The block hash was checked during that read but was not retained. No underlying token symbol or decimal scale was inferred from the name ppUSDT. New live runs read the address alongside the preview at the same pinned block. An address match alone grants no deposit permission.

## Follow the backing asset at one finalized block

The [PPYieldToken documentation](https://docs.privacypools.com/protocol/contracts/pp-yield-token) explains why a share contract can report an Aave aToken as its asset. The [BNB address book](https://github.com/bgd-labs/aave-address-book/blob/main/src/AaveV3BNB.sol) lists the reserve and aToken separately. At [block 142535842](https://bscscan.com/block/142535842) we checked both links using the contract getters.

| Read | Observation |
| --- | --- |
| ppUSDT `asset()` | `0xa9251ca9de909cb71783723713b21e4233fbf1b1` (Aave aToken) |
| aToken `UNDERLYING_ASSET_ADDRESS()` | `0x55d398326f99059ff775485246999027b3197955` (USDT reserve) |
| Entrypoint | USDC and USDT disabled. ppUSDT enabled with a minimum of ten shares |
| `previewDeposit` for ten aTokens | 9.933807105612319764 shares |
| `previewMint` for ten shares | 10.066633963881061396 aTokens |
| `previewDeposit` for that input less one atomic unit | 9.999999999999999999 shares |
| `previewDeposit` for the quoted input | 10.000000000000000000 shares |

All three decimal getters returned 18. Both boundary reads use the same block as the configuration and asset identity. The [13 recorded results](../../evidence/pool-boundary.json) include the request data and the block hashes read before and after. The offline verifier checks their internal consistency. The [ERC-4626 preview methods](https://eips.ethereum.org/EIPS/eip-4626) do not establish account limits, asset ownership or execution. The original invoice is 1 BSC USDC. It was never converted or deposited.

From the project root, run `node scripts/pool-boundary.mjs` and `node --test tests/pool-boundary.test.mjs`. This standalone check uses Node built-ins. It complements the earlier SDK example. The optional `--live` flag reads the fixed contracts at a new finalized block, prints a separate observation and stops if the expected asset links or deposit settings have changed. The original snapshot stays intact.

## Compare the router and vault for ten shares

The [BNB deployment list](https://docs.privacypools.com/deployments/bnb) and [PPRouter documentation](https://docs.privacypools.com/protocol/contracts/pp-router) identify the route. At [block 142538162](https://bscscan.com/block/142538162), we captured [15 direct RPC reads](../../evidence/pool-router.json) with the same block hash before and after. This check uses Node built-ins. We did not rerun the separate SDK suite.

| Call for ten ppUSDT shares | Result |
| --- | --- |
| PPRouter `quote` and Zap `quoteBuy` | 10.066638075812999285 USDT |
| Vault `previewMint` | 10.066638075812999283 aTokens |
| Vault `previewRedeem` | 10.066638075812999282 aTokens |

The quoted USDT input exceeds the vault mint preview by two atomic units when comparing the two 18-decimal figures. They describe different assets. The gap alone cannot establish a fee. The direct USDC flag remained off, so the **1 USDC invoice stays on HOLD**. A separate `NATIVE_MODE()` query returned an error and is outside the recorded 15 reads. Native routing and account eligibility remain unverified. No conversion or deposit took place.

From the repository root, replay the snapshot and test the checks offline.

```sh
node scripts/pool-router.mjs
node --test tests/pool-router.test.mjs
```

The optional `node scripts/pool-router.mjs --live` reads a new finalized block and prints JSON without replacing the snapshot. It stops if the contract links, deposit flags or quote relationships fail the recorded checks.
