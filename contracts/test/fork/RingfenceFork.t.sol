// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ringfence} from "../../src/Ringfence.sol";
import {Signing} from "../Signing.sol";

interface ITUSD8f is IERC20 {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

/// @notice Ringfence against the REAL tUSD8 on a local fork of Aevum testnet (chain 44005).
///         Run with: forge test --match-path 'test/fork/RingfenceFork*' --fork-url aevum
contract RingfenceForkTest is Test {
    ITUSD8f constant TUSD8 = ITUSD8f(0x456569838f1d43009A91ebA4263147Afd7233483);

    Ringfence rf;
    address owner;
    uint256 ownerKey;
    address gc = makeAddr("gc");
    address cert = makeAddr("certifier");
    address sparks = makeAddr("sparks");
    address wire = makeAddr("wire");
    uint256 pid;
    uint32 id;

    function test_realTusd8_fullLifecycle_signedFunding() public {
        assertEq(block.chainid, 44005, "run with --fork-url aevum");
        rf = new Ringfence(TUSD8);
        (owner, ownerKey) = makeAddrAndKey("owner");
        deal(address(TUSD8), owner, 1_000e6);
        _setupAndApprove();
        _fundSigned();
        _assertAndRelease();
    }

    function _setupAndApprove() internal {

        vm.prank(owner);
        pid = rf.createProject("fork", gc, cert, 100e6, 500, 1 days, 1 days);
        vm.prank(gc);
        rf.addPackage(pid, 0, sparks, 100e6, 500, "Sparks");
        vm.prank(sparks);
        rf.addPackage(pid, 1, wire, 40e6, 300, "Wire");

        Ringfence.Line[] memory l = new Ringfence.Line[](3);
        l[0] = Ringfence.Line(0, 10e6);
        l[1] = Ringfence.Line(1, 30e6);
        l[2] = Ringfence.Line(2, 10e6);
        vm.prank(gc);
        id = rf.submitCertificate(pid, l, 0);
        vm.prank(cert);
        rf.approveCertificate(pid, id);
    }

    function _fundSigned() internal {

        uint256 deadline = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = Signing.signReceive(
            vm,
            ownerKey,
            TUSD8.DOMAIN_SEPARATOR(),
            Signing.Auth(owner, address(rf), 40e6, 0, deadline, rf.fundingNonce(pid, id))
        );
        vm.prank(makeAddr("relayer"));
        rf.fundCertificateWithAuthorization(pid, id, 0, deadline, v, r, s);
    }

    function _assertAndRelease() internal {

        assertEq(TUSD8.balanceOf(gc), 9.5e6);
        assertEq(TUSD8.balanceOf(sparks), 19e6);
        assertEq(TUSD8.balanceOf(wire), 9.7e6);
        assertEq(TUSD8.balanceOf(address(rf)), rf.totalHeld());

        vm.prank(cert);
        rf.certifyCompletion(pid);
        vm.warp(block.timestamp + 1 days);
        rf.releaseRetention(pid, 2);
        assertEq(TUSD8.balanceOf(wire), 10e6);
    }
}
