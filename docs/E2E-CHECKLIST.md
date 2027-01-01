# End-to-end checklist · zero-fund release

- [x] Shorten and restore the sample Pay Address, inspect seven saved SDK checks, then edit the amount by one base unit. Confirm both receipt states retain HOLD. See [48 tests](../evidence/onboarding.tap).
- [x] Re-run the unchanged baseline suite. See [35 original tests](../evidence/original.tap).
- [x] Match public AnomaPay BSC contract and token metadata. Review the refreshed public transfer logic reference.
- [x] Build the SDK payload locally with a disposable signer. Keep the in-memory pool labelled as simulated.
- [x] Preserve the [unauthenticated 401 responses](../evidence/near-dry.json) and the [user-only 401 responses](../evidence/near-session.json) without public fallback.
- [x] Verify [partner-only basic and advanced quotes](../evidence/near-partner-only.json) on the 1 USDC BSC → Arbitrum route. Both returned HTTP 201 without a deposit address. Each receipt retained HOLD.
- [x] Verify the two dry-run receipts and confirm both remain HOLD. Do not publish the raw signing payload.
- [x] Read BSC testnet chain 97 and a block independently of the production metadata.
- [ ] Obtain a Heliax-approved testnet environment and verify its supported chains before any integration test. No testnet is listed in the captured backend response.
- [ ] If a user session is needed, test the [combined mode](NEAR-SESSION.md#reproduce) separately. Only offline fixtures cover it so far.

No deposits, wallet approvals, paid transactions, backend proof jobs, external posts or final submissions are part of this rehearsal.
