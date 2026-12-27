# Confidential Intent Pay · AnomaPay · two-minute walkthrough

[Watch the recording](https://minikwave.github.io/bnb-confidential-intent-pay/video/) · [Open the demo](https://minikwave.github.io/bnb-confidential-intent-pay/) · [English subtitles](video/captions.en.srt)

A freelancer sends a sample Pay Address and a one-USDC invoice. The browser checks address format and one receipt digest. The SDK results and NEAR responses were saved earlier. All deposits and payouts on public chains remain public transactions.

## Recording plan

| Start | Chapter | On screen |
| --- | --- | --- |
| 00:00 | AnomaPay | Start at the sample invoice. Keep the 135-byte count visible. |
| 00:15 | Address checks | Remove three characters. Show 133 bytes, then restore the address and check the checksum. |
| 00:32 | Local SDK | Expand the seven saved SDK checks. Close the panel to show the two prepared resources. |
| 00:48 | Receipt integrity | Show the matching digest. Add a base unit, compare both digests, then reset. Keep HOLD visible. |
| 01:24 | NEAR comparison | Compare the expired standard estimate and the confidential request that returned HTTP 401. |
| 01:44 | Payment evidence | Return to the AnomaPay receipt. Point to the missing settlement evidence. |

## English transcript

The captions are embedded in the video. Each timestamp below marks the start of a caption, rounded down to the nearest second.

**00:00** What can you check before paying an invoice?

**00:04** A freelancer sends a client an AnomaPay address with an invoice for one USDC.

**00:09** The client needs to know whether the entire address survived the copy and paste.

**00:14** Remove the last three characters. The decoded address is now two bytes short.

**00:20** The browser flags the incomplete address. Ask the freelancer for the original.

**00:25** Restore it. The length and checksum match. Confirm the recipient's identity separately.

**00:31** Open the saved results from Anoma SDK 2.0.1.

**00:35** The SDK validated a sample Pay Address and recovered an encrypted intent locally.

**00:40** The SDK prepared two mint resources. We simulated the shielded pool in memory.

**00:45** No proof job or payment was sent. Let's check what the receipt actually proves.

**00:50** The browser hashes the saved clearing record and compares it with two receipt fields.

**00:56** What if someone changes the recorded amount?

**00:59** Add one base unit. Only the last digit changes.

**01:04** The new hash differs from the stored one. The check fails.

**01:09** Reset the amount. The match returns.

**01:14** This page checks one digest. The local app runs 25 checks on each sample receipt.

**01:20** Even a perfect match cannot establish settlement.

**01:24** A separate NEAR example shows an expired public estimate for a 100 USDT swap.

**01:29** Choose Confidential. The provider required sign-in and returned HTTP 401 without a quote.

**01:36** The provider still saw the route, amount and sample addresses. We stopped there.

**01:42** Back to the AnomaPay invoice. The receipt describes a simulated transfer.

**01:48** The invoice stays on HOLD until there is independent evidence of payment.

**01:55** Try the address and receipt checks without a wallet.
