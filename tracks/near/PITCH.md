# Veil Invoice

NEAR Intents · Confidential payments

A contractor wants an invoice paid on Arbitrum. The payer holds USDC on BNB Smart Chain. Which amount should they compare with the invoice when the quoted payout can vary?

Veil Invoice checks a confidential NEAR 1Click quote against the minimum the contractor needs. A 1 USDC budget produced an estimated 0.994398 USDC and a minimum of 0.984454. A 1 USDC invoice falls short. A 0.98 invoice clears the review. The user can share that decision without disclosing the target amount or a customer identifier.

The invoice stays on the local machine. Only the budget, public sample addresses, route and selected mode enter the quote request. Veil checks that the returned mode matches the requested one. An altered, expired or unavailable confidential quote stops the review. There is no public fallback.

## Try it

1. Compare 1.00 with 0.98 in the [interactive demo](https://minikwave.github.io/bnb-confidential-intent-pay/tracks/near/).
2. Select Advanced, inspect the response checks, and export the review. The decision omits both amounts and addresses.
3. Open **Test a rejected quote** and change the budget by one atomic unit. Export is disabled. Repeat after the deadline.
4. Compare the [two January results](evidence/paired.json) and follow the [source instructions](README.md) to verify them locally. The [captioned walkthrough](https://minikwave.github.io/bnb-confidential-intent-pay/tracks/near/video/) takes 69 seconds.

## Scope

The BSC-to-Arbitrum quote path is the product. We reused the December partner-only observations from Confidential Intent Pay and built the invoice policy, consent flow, adapter, replay, export and tests separately. We ran the new adapter on January 1 with an authorized server-side key. Basic and Advanced each returned HTTP 201 with dry mode enabled. Neither response included a deposit address. Payment remains on hold.

The quote provider sees the synthetic request. A record fingerprint can link repeated exports. An actual public deposit or withdrawal could also be linked by time and value. This demo cannot prove private settlement or the relative privacy strength of the two modes. No live customer information, transfer or signature is used.
