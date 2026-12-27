# Recording script · two minutes

Run `npm run demo` and open [the local app](http://127.0.0.1:5173/). Use synthetic invoice text only. Keep the **DRY RUN** label visible. Open [the read-only MVP snapshot](evidence/live-probes.json) and [the offline comparison](replay/index.html) in separate tabs. Use the original BSC-to-Arbitrum example for the first four shots. The last comparison uses a separate BSC-to-Ethereum example.

| Time | Screen | Narration |
|---|---|---|
| 0:00–0:15 | Select AnomaPay and leave the 1 USDC sample. | “A contractor sends an invoice. Before paying it, the client wants to know what the wallet can verify, what it might disclose, and what a receipt actually proves.” |
| 0:15–0:38 | Click **Create intent & pay (dry run)**. Highlight the Pay Address, witness root and payload digest. | “AnomaPay’s SDK checks the recipient’s address and builds two resources locally. A disposable signer creates the witness signature. We keep the digest on the receipt. The shield and transfer happen in memory. Nothing goes to a proving service.” |
| 0:38–0:56 | Click **Verify digests**. Point to HOLD. | “The invoice and the simulated result agree across twenty-five checks. Look at the verdict. It still says hold. A customer should never treat this local test as proof of payment.” |
| 0:56–1:20 | Switch to NEAR and run again. Show `auth-required`, then the recorded 201, 401 and 401. | “For a cross-chain payout, we prepare a route from BNB Smart Chain to Arbitrum. Our separate public quote gave us a price. Both private modes asked for user authentication. The app stops and leaves the quote empty.” |
| 1:20–1:45 | Click **Compare recorded dry quotes** in the footer. Choose **Standard**, open **Inspect recorded request**, then switch to **Confidential**. | “Here’s a second recorded example, this time to Ethereum. Only one request field changes. The estimate disappears. A public quote still reveals the route, amount and sample addresses to the provider. It cannot stand in for a private one.” |
| 1:45–2:00 | Expand **SDK 2.0.1** under **Local device**, then return to the receipt. | “The audience can practice this without a funded wallet. Check what stays local, inspect what a provider sees, and look for actual settlement before marking an invoice as paid.” |

The service logs are historical. Keep their date visible. Do not film credentials, system paths, accounts or unfiltered network logs.
