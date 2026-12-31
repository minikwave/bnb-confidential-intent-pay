# Check the AnomaPay sample on BSC testnet

A freelancer receives a receipt for 1 USDC. Can the client change one base unit and still present it as the original? [AnomaHoldVerifier](https://testnet.bscscan.com/address/0x248a8f0c5aeffe694b985b38cf2bea47d39e117a) compares three public digests to a fixed commitment to our [unsigned example](../evidence/receipt-anomapay.json). A match still leaves the work on hold.

**Network** BSC testnet, chain 97. [Creation at block 151733624](https://testnet.bscscan.com/tx/0xc2ffa60a000d35417e6a4a2b82d0ff2994b90309c30302c1a844bb367bd74855) · [Solidity source](../contracts/AnomaHoldVerifier.sol) · [Two-node check](../evidence/hold-testnet.json).

| Local input to the clearing record | Match | Verdict | Reason | Release allowed |
| --- | --- | --- | --- | --- |
| Original quantity of 1000000000000000000 | Yes | HOLD (6) | Awaiting observation (14) | No |
| Same quantity plus one base unit | No | HOLD (6) | Mismatch (2) | No |

## Reproduce with no wallet

Use Node 22 or newer and Foundry with Solidity 0.8.28. Run from the repository root. The last command needs the two public BSC testnet endpoints. It makes read-only calls.

```sh
npm ci --ignore-scripts --no-audit --no-fund
forge test
node --test tests/verify-hold.test.mjs
node scripts/verify-hold.mjs 0xc2ffa60a000d35417e6a4a2b82d0ff2994b90309c30302c1a844bb367bd74855
```

The [verifier script](../scripts/verify-hold.mjs) runs the existing 25 checks on the sample, recomputes its clearing digest from canonical JSON, then changes only the quantity and computes a second digest. The contract compares the criteria hash, clearing digest and evidence root with the published commitment under the domain `CIP_ANOMAPAY_HOLD_V1`. The two RPC endpoints must agree on the creation transaction, receipt, chain, canonical block, 404-byte runtime, fixture and both responses at a common finalized height. Later read heights can differ from the saved evidence.

## Scope

The sample describes an AnomaPay route on chain 56. Our standalone testnet contract only compares public digests on chain 97. It does not verify a signature, query an AnomaPay settlement service, transfer funds or authorize release. The two inputs are public examples and the review runs as an RPC call. Keep private invoice data out of calldata and public RPC requests. A matching fixture proves consistency with this specific sample only.

The source compiles for Paris with 200 optimizer runs and no metadata hash. Verification here is an exact bytecode comparison against the local build. The explorer link identifies the address and transaction. The demo and its original video remain read-only.
