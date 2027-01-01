# Confidential Intent Pay · AnomaPay

[Watch the two-minute recording](https://minikwave.github.io/bnb-confidential-intent-pay/video/) · [Try the invoice](https://minikwave.github.io/bnb-confidential-intent-pay/) · [Replay the NEAR checks](https://minikwave.github.io/bnb-confidential-intent-pay/review/#near) · [English subtitles](video/captions.en.srt)

A freelancer needs to decide when to release a file. The browser checks an AnomaPay sample address and recalculates a receipt digest. The SDK and NEAR results come from saved evidence. This silent recording shows the local static demo with English captions and highlights. It never sends a live request.

## Follow along

| Start | Chapter | Action |
| --- | --- | --- |
| 00:00 | Sample invoice | Open the sample invoice for 1 USDC on BNB Smart Chain. |
| 00:07 | Pay Address | Remove three characters. Restore the address and check the checksum. |
| 00:27 | Local SDK | Expand the Anoma SDK 2.0.1 results and inspect the local mint preparation. |
| 00:44 | Receipt integrity | Add one base unit, inspect the digest mismatch and reset the amount. |
| 01:08 | NEAR 1Click | Open NEAR quotes in the evidence review. Compare User only, Basic and Advanced. |
| 01:45 | BSC testnet · HOLD | [Compare the original and altered samples](https://minikwave.github.io/bnb-confidential-intent-pay/review/index.html#testnet). Both deny release. |

## What the quote test establishes

The [user-only sessions](evidence/near-session.json) logged in but received HTTP 401 on the Basic quote. In a separate [partner-only run](evidence/near-partner-only.json), NEAR 1Click returned HTTP 201 for both confidential dry quotes from BSC to Arbitrum. Basic took 816 ms and Advanced took 640 ms. Both estimated 0.994398 USDC for 1 USDC, with a minimum of 0.984454 USDC. These were individual observations, and the estimates are historical.

Each receipt passed 25 local checks. The dry requests returned no deposit address. No swap, payout or settlement occurred. The provider saw the request, and any real deposit or payout would be public on its chain. The recording and static demo need no credentials.

## English transcript

**00:00 · Sample invoice**

A client sends a receipt for 1 USDC. Can a freelancer safely hand over the work?

**00:07 · Pay Address**

First, check the AnomaPay address. The sample contains all 135 bytes. Remove three characters. Only 133 bytes remain. Stop here and ask for the full address. Restore the sample. The checksum passes. Confirm the recipient separately.

**00:27 · Local SDK**

Open the saved SDK checks. Anoma SDK 2.0.1 created a disposable address and recovered an encrypted sample intent locally. The SDK prepared two mint resources in memory. No proof or transfer was sent.

**00:44 · Receipt integrity**

Now compare the original unsigned receipt with the invoice amount on BNB Smart Chain. The browser computes the same SHA-256 digest as the one in the saved receipt. Add one base unit. That tiny edit changes the digest. The receipt fails the check. Reset the amount. The digests match again. Payment is still unconfirmed.

**01:08 · NEAR 1Click**

Now replay two live NEAR 1Click quote tests. Start with user login alone. Both logins succeeded. Both Basic quote requests returned HTTP 401. Use the partner key alone. Basic returned HTTP 201 in 816 ms for a dry quote of 1 USDC from BSC to Arbitrum. The estimate was 0.994398 USDC. The minimum was 0.984454 USDC. Switch to Advanced. Advanced returned HTTP 201 in 640 ms with the same estimate and minimum. Both quotes passed 25 local checks each. Neither yielded a deposit address.

**01:45 · BSC testnet · HOLD**

Open the BSC testnet replay. We deployed AnomaHoldVerifier at block 151,733,624. The sample digest matches. Add one base unit. The changed digest fails. Both results say HOLD. Wait for payment before releasing the work.

On screen from 01:47 · [BscScan · Exact Match](https://testnet.bscscan.com/address/0x248a8F0c5aeffe694B985B38CF2bEa47d39e117A#code) for the deployed contract source.
