# Pool Entry

Privacy Pools · Private payments

Someone preparing a BNB deposit needs to know whether an error comes from the asset, the minimum, their available balance or the value carried by the contract call. Repeatedly sending transactions to find out would cost gas. Pool Entry reproduces those failures before anyone connects a wallet.

## The operation

The TypeScript SDK's PoolSessionDeposit.prepareDepositFor path prepares a native BNB deposit. We verified its Groth16 proof and simulated the call against the deployed Entrypoint on BNB Chain. At the same finalized block, a temporary synthetic balance of 0.02 BNB passed, zero balance failed, and a call value one wei smaller reverted. The SDK separately rejected a below-minimum deposit and direct USDT.

## Try it

1. In **State changes**, compare the two recorded eth_simulateV1 responses at block 142753452. Both produced Note and Deposited events. The simulated root index advanced from 3 to 4. Reading the pinned block again showed 3 and no stored commitment. [Compare the results](state/receipt.json).
2. In **Five deposit checks** at block 142742433, start with **Meet the minimum** in the [replay](https://minikwave.github.io/bnb-confidential-intent-pay/tracks/pools/). Follow the SDK check, proof and call result.
3. Compare **One wei below** and **Value mismatch**. The first stops before proof generation. The second reaches the contract and reverts.
4. Inspect the [record](evidence.json) for the mainnet block, code hash, selector and simulation results. Use the [setup instructions](README.md) for a fresh run. The [English walkthrough](https://minikwave.github.io/bnb-confidential-intent-pay/tracks/pools/video/) includes English captions.

## Privacy and limitations

The browser replays a captured run. The SDK created the proof locally. The RPC received the simulation's value, caller and calldata. The public report omits private note inputs and executable calldata. In a real deposit the sender and amount are publicly visible. Screening and registered ownership are separate prerequisites for later private spending.

This independent prototype builds on earlier asset availability research. It exercises the SDK and the real mainnet contract via eth_call and eth_simulateV1 with only a simulated caller balance. There is no payment, funded note, withdrawal, deployment or transaction hash. No contract was deployed by this project. The referenced Entrypoint belongs to Privacy Pools.
