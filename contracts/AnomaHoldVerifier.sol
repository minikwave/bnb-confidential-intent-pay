// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Replays the public synthetic invoice on BSC testnet.
/// @dev A matching commitment is not payment evidence. No signature or finality is inferred.
contract AnomaHoldVerifier {
    error WrongNetwork();
    bytes32 private constant DOMAIN = keccak256("CIP_ANOMAPAY_HOLD_V1");
    // Derived from evidence/receipt-anomapay.json in scripts/verify-hold.mjs.
    bytes32 public constant FIXTURE = 0xcab4d4ff7c6c585362b4e0b10aa6b9fac8e1ada2afbb71a9f781a5bfc1ace210;
    uint8 private constant HOLD = 6;
    uint8 private constant MISMATCH = 2;
    uint8 private constant AWAITING_OBSERVATION = 14;

    constructor() {
        if (block.chainid != 97) revert WrongNetwork();
    }

    /// @notice Compare three public digests, never raw invoice fields or a private pay address.
    function review(bytes32 criteriaHash, bytes32 clearingDigest, bytes32 evidenceRoot)
        external
        pure
        returns (bool matchesFixture, uint8 verdict, uint8 reasonCode, bool releaseAllowed)
    {
        matchesFixture = keccak256(abi.encode(DOMAIN, criteriaHash, clearingDigest, evidenceRoot)) == FIXTURE;
        return (matchesFixture, HOLD, matchesFixture ? AWAITING_OBSERVATION : MISMATCH, false);
    }
}
