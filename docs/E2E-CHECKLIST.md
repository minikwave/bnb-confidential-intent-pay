# End-to-end checklist · zero-fund release

- [x] Shorten and restore the sample Pay Address, inspect seven saved SDK checks, then edit the amount by one base unit. Confirm both receipt states retain HOLD. See [48 tests](../evidence/onboarding.tap).
- [x] Re-run the unchanged baseline suite. See [35 original tests](../evidence/original.tap).
- [x] Match public AnomaPay BSC contract and token metadata. Review the refreshed public transfer logic reference.
- [x] Build the SDK payload locally with a disposable signer. Keep the in-memory pool labelled as simulated.
- [x] Validate the 1Click route and retain an empty confidential quote after HTTP 401.
- [x] Verify the two dry-run receipts and confirm both remain HOLD. Do not publish the raw signing payload.
- [x] Read BSC testnet chain 97 and a block independently of the production metadata.
- [ ] Obtain a Heliax-approved testnet environment and verify its supported chains before any integration test. No testnet is listed in the captured backend response.
- [ ] Resolve user authentication and partner scope using the [JWT checklist](../PARTNER-JWT.md). Keep dry mode enabled. Do not silently substitute a public route.

No deposits, wallet approvals, paid transactions, backend proof jobs, external posts or final submissions are part of this rehearsal.
