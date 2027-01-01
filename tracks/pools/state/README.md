# Pool Entry · simulated deposit and state checks

On January 1, 2027 we used the official Privacy Pools v2 TypeScript SDK 1.1.0 to create and verify a synthetic deposit proof. Two independent BSC public RPCs simulated a native 0.02 BNB deposit at [block 142753452](https://bscscan.com/block/142753452). Each returned nine successful calls. [Captured result](receipt.json) · [Network inventory](availability.json)

A [second run](repeat.json) at block 142756887 checked a new proof and commitment on both nodes. The index sequence was identical.

## What changed

Our earlier Pool Entry rehearsal checked whether a call succeeded. The new run checks what would have changed inside the simulation. Both providers decoded the vault's Note and Deposited events. The amount and asset matched the request. The inserted commitment matched a public proof signal. Its insertion timestamp equaled the simulated block time. Both providers observed the same new root. The circular index advanced from 3 to 4 inside the simulation. A separate read at the pinned block still showed index 3 and no stored commitment.

Only the random demo caller's balance was overridden in account state. The simulated next block time was set to the block timestamp plus one second because [PoolVault](https://docs.privacypools.com/protocol/contracts/pool-vault) timestamps leaves. No contract code or storage was overridden. The synthetic sender, value and calldata went to public endpoints. The script reads no private keys and never signs or broadcasts. There is no transaction hash, spendable note, ASP approval, or real deposit. The [simulation API](https://geth.ethereum.org/docs/interacting-with-geth/rpc/ns-eth) executes calls in a temporary state. A block link establishes the reference height only.

## Reproduce

Use Node 24. The 21 offline tests need only the files in this folder. They check record consistency, not authenticity of a saved JSON file.

```sh
node --test test.mjs
```

For a new live read-only run, use a network connection and no wallet.

```sh
npm --prefix .. ci --ignore-scripts --no-audit --no-fund
node record-availability.mjs
node simulate.mjs
```

The SDK downloads circuit artifacts from Pinata using its manifest and verifies SHA-256. An optional local cache at .probe/artifacts accepts wasm, zkey and json with the same checksum checks. Reproduction requires both RPC providers to support eth_simulateV1, finalized historical state, the official ASP API, and compatible current deployment parameters. The sample also exercises the below-minimum BNB and unsupported USDT cases. New proofs and block heights will differ. The default commands print results without replacing the evidence. The simulator sends progress to stderr and writes JSON to stdout. The optional --record flag creates a new file only when the target is absent.

The [BNB deployment](https://docs.privacypools.com/deployments/bnb) uses chain 56. The public ASP inventory and SDK defaults did not list BSC testnet chain 97 at capture. [Sepolia](https://docs.privacypools.com/deployments/sepolia) is an Ethereum development network. The [competition](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) calls for BNB Chain mainnet or testnet. A simulated action cannot establish eligibility.
