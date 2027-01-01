# Pool Entry

Pool Entry helps people work out why a private deposit would fail before they connect a wallet. The [interactive demo](https://minikwave.github.io/bnb-confidential-intent-pay/tracks/pools/) replays two separate captures against BNB Chain mainnet. [Watch the walkthrough](https://minikwave.github.io/bnb-confidential-intent-pay/tracks/pools/video/) or [open the pitch](PITCH.md).

| Replay | BNB block | What you can check |
| --- | --- | --- |
| [State changes](state/receipt.json) | [142753452](https://bscscan.com/block/142753452) | Two RPCs simulated a 0.02 BNB deposit. Both returned Note and Deposited and the same commitment and root. The root index moved from 3 to 4 in temporary state. A new read of the original block returned 3 and a zero commitment timestamp. |
| [Five deposit checks](evidence.json) | [142742433](https://bscscan.com/block/142742433) | A separate eth_call rehearsal and SDK checks isolate four reasons a deposit can fail. |

A [second two-node run](state/repeat.json) at [142756887](https://bscscan.com/block/142756887) reproduced the same index sequence with a different commitment. Test both captures with `npm test`.

The browser validates consistency of saved records. Live proof generation and verification run in Node. The block links identify the reference state. Neither is a deposit transaction.

## Run just this project

Use Node 24. Clone the Draft PR branch and serve only the project folder.

```sh
git clone --single-branch --branch draft/pool-entry https://github.com/minikwave/bnb-confidential-intent-pay.git
cd bnb-confidential-intent-pay/tracks/pools
npm ci --ignore-scripts --no-audit --no-fund
npm test
python -m http.server 8080 --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8080/), select each of the three stages and expand **Compare both RPC responses**. To run a fresh unsigned simulation, use `npm run simulate` in another terminal from this folder. It prints JSON without replacing the evidence. [State checks and network requirements](state/README.md). No key, seed or RPC account is required.

**This is a read-only simulation.** No BNB moved. No account was connected, no transaction was signed or broadcast, and no spendable note was created.

## Try the replay

Select **Five deposit checks** to view the earlier capture.

| Select | What happened |
| --- | --- |
| Meet the minimum | The SDK verified a Groth16 deposit proof. The deployed Entrypoint accepted the simulated 0.02 BNB call. |
| One wei below | The SDK rejected the request before generating a proof. |
| Empty balance | The same calldata and call value failed when the simulated balance was zero. |
| Value mismatch | The same proof and sufficient balance failed when the call supplied one wei less. The contract reverted with selector `0xadd8ac22`. |
| Direct USDT | The SDK rejected a plain USDT deposit. The separate ppUSDT yield route was left untouched. |

Open **Inspect the five eth_call cases** for the block, SDK method, Entrypoint and calldata digest. The app distinguishes checks performed by the SDK from checks performed by the remote EVM.

## Refresh the earlier five cases

Use Node.js 24 and npm. The tests check the report offline after installation. The optional capture command replaces `evidence.json` only after all expected outcomes are observed.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run capture
npm test
```

A new capture needs access to the public BNB Chain RPC and a gateway for the SDK's three pinned public circuit artifacts. It needs no credentials. Each run uses fresh random test inputs and a new finalized block, so digests and timing will vary. RPC providers can rate-limit calls or disable state overrides. A capture failure is an error, never a simulated success.

## How the five deposit checks ran

1. [capture.mjs](./capture.mjs) checks chain ID 56, pins a finalized block, reads the Entrypoint bytecode, checks its PoolVault address and reads the live native asset rules through the [v2 TypeScript SDK](https://www.npmjs.com/package/@0xbow/privacy-pools-v2-sdk/v/1.1.0).
2. It uses `PoolSessionDeposit.prepareDepositFor` with a disposable note address hash. The SDK constructs the note commitment, deposit witness, Groth16 proof, encrypted ASP opening and unsigned deposit call. The script checks each circuit artifact against the SHA-256 value in the SDK manifest and calls `ProofService.verifyDeposit`. It checks that no token approval is required.
3. The script calls the official [BNB Chain Entrypoint](https://docs.privacypools.com/deployments/bnb) at the pinned block. The sole override is the temporary balance of a synthetic caller. Contract code and storage are unchanged. For the successful case the temporary balance covers only the call value. A real transaction would also require gas.
4. With the same calldata, an empty balance fails and a reduced call value reverts. The script checks the block hash again. The recorded outcome distinguishes a successful no-return-value call from an empty address or a failed RPC.

In capture.mjs only `eth_chainId`, `eth_getBlockByNumber`, `eth_getCode` and `eth_call` are allowed. The public RPC receives the simulated calldata, value and synthetic caller. Local witness secrets, account material, encrypted openings and executable calldata are excluded from the report. The report contains a digest of the calldata, so independent verification requires rerunning the capture.

## Limits

The simulation pins the X25519 ASP public key from [0xbow's BNB deployment page](https://docs.privacypools.com/deployments/bnb). On 1 January 2027 it matched [the public-key endpoint](https://api-v2.0xbow.io/public-key) in a separate check. There is no live ASP approval or verified decryption. Recheck the key before a fresh capture. The browser checks record consistency, including the one-wei mismatch and revert selector. Only a new SDK run actually verifies a proof.

This rehearsal performs no registration, attestation, relaying, withdrawal or swap. It deliberately discards its note inputs. A real [Privacy Pools deposit](https://docs.privacypools.com/operations/deposit) is publicly observable, requires ASP screening and needs a registered owner before private spending. Passing these checks cannot predict screening, settlement, privacy or hackathon acceptance. No project contract was deployed.
