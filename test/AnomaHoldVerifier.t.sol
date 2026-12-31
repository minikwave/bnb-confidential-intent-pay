// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AnomaHoldVerifier} from "../contracts/AnomaHoldVerifier.sol";

interface Vm {
    function chainId(uint256) external;
}

contract AnomaHoldVerifierTest {
    bytes32 constant C = 0x7f92c24a78f31867130ed7a4a5969d5c879b1ac05e7059c6394c7e7cb31619fd;
    bytes32 constant D = 0xe01942a4b9709ba3fb7fc0fff8b29c25be88525e1cdbec04d4e15a0df7a3e173;
    bytes32 constant E = 0xf5e06fa628eb0d44d8a6dbd00b6b2c98e737999c0338d5bafc7b7e0269c2f5b5;
    AnomaHoldVerifier verifier;

    function setUp() public {
        verifier = new AnomaHoldVerifier();
    }

    function testOriginalIsNotPermissionToRelease() public view {
        (bool matches, uint8 verdict, uint8 reason, bool release) = verifier.review(C, D, E);
        require(matches && verdict == 6 && reason == 14 && !release);
    }

    function testOneUnitChange() public view {
        bytes32 changed = 0xa1621c50b43a8501995f6f75d56566607c2c5b3cc76fc3b1b5dde51f86ead4ef;
        (bool matches, uint8 verdict, uint8 reason, bool release) = verifier.review(C, changed, E);
        require(!matches && verdict == 6 && reason == 2 && !release);
    }

    function testFuzzNoRelease(bytes32 c, bytes32 d, bytes32 e) public view {
        (bool matches, uint8 verdict, uint8 reason, bool release) = verifier.review(c, d, e);
        require(matches == (c == C && d == D && e == E));
        require(!release && verdict == 6 && reason == (matches ? 14 : 2));
    }

    function testRejectOtherNetwork() public {
        Vm(address(uint160(uint256(keccak256("hevm cheat code"))))).chainId(56);
        try new AnomaHoldVerifier() { revert("unexpected deployment"); }
        catch (bytes memory why) { require(bytes4(why) == AnomaHoldVerifier.WrongNetwork.selector); }
    }
}
