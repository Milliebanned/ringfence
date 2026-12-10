// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ringfence} from "../src/Ringfence.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";
import {Signing} from "./Signing.sol";

/// @dev Shared fixture: "Riverside Clinic".
///      package 0  main contractor  (own work 20,000, retention 5%)
///      package 1  Sparks Electrical, tier 1 under the contractor (100,000, retention 5%)
///      package 2  Wireworks, tier 2 under Sparks (40,000, retention 3%)
///      package 3  Coldline HVAC, tier 1 (60,000, retention 5%)
abstract contract Base is Test {
    MockUSD8 token;
    Ringfence rf;

    address owner;
    uint256 ownerKey;
    address contractor = makeAddr("contractor");
    address certifier = makeAddr("certifier");
    address sparks = makeAddr("sparks");
    address wireworks = makeAddr("wireworks");
    address coldline = makeAddr("coldline");
    address stranger = makeAddr("stranger");
    address relayer = makeAddr("relayer");

    uint256 pid;
    uint64 constant DEFECTS = 180 days;
    uint64 constant WINDOW = 14 days;

    function setUp() public virtual {
        (owner, ownerKey) = makeAddrAndKey("owner");
        token = new MockUSD8();
        rf = new Ringfence(IERC20(address(token)));
        token.mint(owner, 1_000_000e6);
        vm.prank(owner);
        token.approve(address(rf), type(uint256).max);

        vm.prank(owner);
        pid = rf.createProject("Riverside Clinic", contractor, certifier, 20_000e6, 500, DEFECTS, WINDOW);
        vm.prank(contractor);
        rf.addPackage(pid, 0, sparks, 100_000e6, 500, "Sparks Electrical");
        vm.prank(sparks);
        rf.addPackage(pid, 1, wireworks, 40_000e6, 300, "Wireworks");
        vm.prank(contractor);
        rf.addPackage(pid, 0, coldline, 60_000e6, 500, "Coldline HVAC");
    }

    function _line(uint32 id, uint256 gross) internal pure returns (Ringfence.Line memory) {
        return Ringfence.Line({packageId: id, gross: gross});
    }

    /// contractor 4,000; Sparks 30,000 of which Wireworks 10,000; Coldline 12,000 → total 46,000
    function _standardLines() internal pure returns (Ringfence.Line[] memory l) {
        l = new Ringfence.Line[](4);
        l[0] = _line(0, 4_000e6);
        l[1] = _line(1, 30_000e6);
        l[2] = _line(2, 10_000e6);
        l[3] = _line(3, 12_000e6);
    }

    function _submit(Ringfence.Line[] memory l) internal returns (uint32 id) {
        vm.prank(contractor);
        id = rf.submitCertificate(pid, l, keccak256("valuation"));
    }

    function _approve(uint32 id) internal {
        vm.prank(certifier);
        rf.approveCertificate(pid, id);
    }

    function _fund(uint32 id) internal {
        (Ringfence.Certificate memory c,) = rf.getCertificate(pid, id);
        vm.prank(owner);
        rf.fundCertificate(pid, id, c.total);
    }

    function _payStandard() internal returns (uint32 id) {
        id = _submit(_standardLines());
        _approve(id);
        _fund(id);
    }

    function _complete() internal {
        vm.prank(certifier);
        rf.certifyCompletion(pid);
    }

    function _assertBooksBalance() internal view {
        assertEq(token.balanceOf(address(rf)), rf.totalHeld(), "contract balance == totalHeld");
    }
}

contract RingfenceSetupTest is Base {
    function test_createProject_setsRolesAndRootPackage() public view {
        Ringfence.Project memory p = rf.getProject(pid);
        assertEq(p.owner, owner);
        assertEq(p.contractor, contractor);
        assertEq(p.certifier, certifier);
        assertEq(p.packageCount, 4);
        Ringfence.Package memory root = rf.getPackage(pid, 0);
        assertEq(root.payee, contractor);
        assertEq(root.tier, 0);
        assertEq(root.contractSum, 20_000e6);
    }

    function test_createProject_rejectsBadInput() public {
        vm.expectRevert(Ringfence.ZeroAddress.selector);
        rf.createProject("x", address(0), certifier, 1, 0, 1 days, 1 days);
        vm.expectRevert(Ringfence.BadRetention.selector);
        rf.createProject("x", contractor, certifier, 1, 1_001, 1 days, 1 days);
        vm.expectRevert(Ringfence.BadPeriod.selector);
        rf.createProject("x", contractor, certifier, 1, 0, 1 days, 0);
        vm.expectRevert(Ringfence.BadPeriod.selector);
        rf.createProject("x", contractor, certifier, 1, 0, 731 days, 1 days);
    }

    function test_addPackage_tiersAndParents() public view {
        Ringfence.Package memory w = rf.getPackage(pid, 2);
        assertEq(w.tier, 2);
        assertEq(w.parent, 1);
        assertEq(rf.getPackage(pid, 1).childrenSum, 40_000e6);
    }

    function test_addPackage_onlyContractorAddsTier1() public {
        vm.prank(stranger);
        vm.expectRevert(Ringfence.NotContractor.selector);
        rf.addPackage(pid, 0, stranger, 1e6, 0, "x");
    }

    function test_addPackage_onlyParentPayeeAddsTier2() public {
        vm.prank(contractor);
        vm.expectRevert(Ringfence.NotPayee.selector);
        rf.addPackage(pid, 1, stranger, 1e6, 0, "x");
    }

    function test_addPackage_noTier3() public {
        vm.prank(wireworks);
        vm.expectRevert(Ringfence.TooDeep.selector);
        rf.addPackage(pid, 2, stranger, 1e6, 0, "x");
    }

    function test_addPackage_childrenCantExceedParentSum() public {
        vm.prank(sparks);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.OverParentSum.selector, uint32(1)));
        rf.addPackage(pid, 1, stranger, 60_000e6 + 1, 0, "x");
    }

    function test_addPackage_retentionCapped() public {
        vm.prank(contractor);
        vm.expectRevert(Ringfence.BadRetention.selector);
        rf.addPackage(pid, 0, stranger, 1e6, 1_001, "x");
    }

    function test_addPackage_unknownParent() public {
        vm.prank(contractor);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.UnknownPackage.selector, uint32(9)));
        rf.addPackage(pid, 9, stranger, 1e6, 0, "x");
    }

    function test_unknownProject() public {
        vm.expectRevert(Ringfence.UnknownProject.selector);
        rf.getProject(999);
    }
}

contract RingfenceCertificateTest is Base {
    function test_submit_computesOwnerTotal() public {
        uint32 id = _submit(_standardLines());
        (Ringfence.Certificate memory c, Ringfence.Line[] memory l) = rf.getCertificate(pid, id);
        assertEq(uint8(c.status), uint8(Ringfence.CertStatus.Submitted));
        assertEq(c.total, 46_000e6, "tier-2 work is inside Sparks' line, not added twice");
        assertEq(l.length, 4);
    }

    function test_submit_onlyContractor() public {
        Ringfence.Line[] memory l = _standardLines();
        vm.prank(sparks);
        vm.expectRevert(Ringfence.NotContractor.selector);
        rf.submitCertificate(pid, l, 0);
    }

    function test_submit_rejectsEmptyDuplicateUnknownZero() public {
        vm.startPrank(contractor);
        vm.expectRevert(Ringfence.EmptyCertificate.selector);
        rf.submitCertificate(pid, new Ringfence.Line[](0), 0);

        Ringfence.Line[] memory dup = new Ringfence.Line[](2);
        dup[0] = _line(1, 1e6);
        dup[1] = _line(1, 1e6);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.DuplicateLine.selector, uint32(1)));
        rf.submitCertificate(pid, dup, 0);

        Ringfence.Line[] memory unk = new Ringfence.Line[](1);
        unk[0] = _line(7, 1e6);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.UnknownPackage.selector, uint32(7)));
        rf.submitCertificate(pid, unk, 0);

        Ringfence.Line[] memory zero = new Ringfence.Line[](1);
        zero[0] = _line(1, 0);
        vm.expectRevert(Ringfence.BadCertificate.selector);
        rf.submitCertificate(pid, zero, 0);
        vm.stopPrank();
    }

    function test_submit_tier2NeedsParentLine() public {
        Ringfence.Line[] memory l = new Ringfence.Line[](1);
        l[0] = _line(2, 1e6);
        vm.prank(contractor);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.MissingParentLine.selector, uint32(2)));
        rf.submitCertificate(pid, l, 0);
    }

    function test_submit_childrenCantExceedParentLine() public {
        Ringfence.Line[] memory l = new Ringfence.Line[](2);
        l[0] = _line(1, 5e6);
        l[1] = _line(2, 6e6);
        vm.prank(contractor);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.ChildrenExceedParent.selector, uint32(1)));
        rf.submitCertificate(pid, l, 0);
    }

    function test_submit_cantExceedContractSum() public {
        Ringfence.Line[] memory l = new Ringfence.Line[](1);
        l[0] = _line(3, 60_000e6 + 1);
        vm.prank(contractor);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.OverContractSum.selector, uint32(3)));
        rf.submitCertificate(pid, l, 0);
    }

    function test_submit_tooManyLines() public {
        Ringfence.Line[] memory l = new Ringfence.Line[](33);
        vm.prank(contractor);
        vm.expectRevert(Ringfence.TooManyLines.selector);
        rf.submitCertificate(pid, l, 0);
    }

    function test_approve_onlyCertifier() public {
        uint32 id = _submit(_standardLines());
        vm.prank(owner);
        vm.expectRevert(Ringfence.NotCertifier.selector);
        rf.approveCertificate(pid, id);
        vm.prank(contractor);
        vm.expectRevert(Ringfence.NotCertifier.selector);
        rf.approveCertificate(pid, id);
    }

    function test_reject_thenCantFund() public {
        uint32 id = _submit(_standardLines());
        vm.prank(certifier);
        rf.rejectCertificate(pid, id, keccak256("over-valued"));
        vm.prank(owner);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.fundCertificate(pid, id, 46_000e6);
    }

    function test_withdraw_onlyBeforeApproval() public {
        uint32 id = _submit(_standardLines());
        vm.prank(contractor);
        rf.withdrawCertificate(pid, id);
        (Ringfence.Certificate memory c,) = rf.getCertificate(pid, id);
        assertEq(uint8(c.status), uint8(Ringfence.CertStatus.Withdrawn));

        uint32 id2 = _submit(_standardLines());
        _approve(id2);
        vm.prank(contractor);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.withdrawCertificate(pid, id2);
    }

    function test_fund_requiresApproval() public {
        uint32 id = _submit(_standardLines());
        vm.prank(owner);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.fundCertificate(pid, id, 46_000e6);
    }

    function test_fund_onlyOwner_exactTotal() public {
        uint32 id = _submit(_standardLines());
        _approve(id);
        vm.prank(contractor);
        vm.expectRevert(Ringfence.NotOwner.selector);
        rf.fundCertificate(pid, id, 46_000e6);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.WrongAmount.selector, 46_000e6, 1));
        rf.fundCertificate(pid, id, 1);
    }

    /// The core promise: every tier is paid in the owner's transaction, retention stays in the project.
    function test_fund_paysEveryTierInOneTransaction() public {
        uint256 ownerBefore = token.balanceOf(owner);
        uint32 id = _submit(_standardLines());
        _approve(id);

        vm.expectEmit(true, true, true, true, address(rf));
        emit Ringfence.Paid(pid, id, 1, sparks, 20_000e6, 19_000e6, 1_000e6);
        _fund(id);

        // contractor: own 4,000 - 5% = 3,800
        assertEq(token.balanceOf(contractor), 3_800e6);
        // Sparks: 30,000 - Wireworks 10,000 = own 20,000 - 5% = 19,000
        assertEq(token.balanceOf(sparks), 19_000e6);
        // Wireworks: own 10,000 - 3% = 9,700, paid directly, not through Sparks
        assertEq(token.balanceOf(wireworks), 9_700e6);
        // Coldline: 12,000 - 5% = 11,400
        assertEq(token.balanceOf(coldline), 11_400e6);
        // retention: 200 + 1,000 + 300 + 600 = 2,100 held in the project
        assertEq(token.balanceOf(address(rf)), 2_100e6);
        assertEq(rf.totalHeld(), 2_100e6);
        assertEq(ownerBefore - token.balanceOf(owner), 46_000e6);
        assertEq(rf.getPackage(pid, 2).retentionHeld, 300e6);
        assertEq(rf.getPackage(pid, 1).paid, 19_000e6);
        assertEq(rf.getPackage(pid, 1).certified, 30_000e6);
    }

    function test_preview_matchesPayout() public {
        uint32 id = _submit(_standardLines());
        (uint256[] memory own, uint256[] memory net, uint256[] memory ret) = rf.previewCertificate(pid, id);
        assertEq(own[1], 20_000e6);
        assertEq(net[2], 9_700e6);
        assertEq(ret[3], 600e6);
    }

    function test_fund_cantPayTwice() public {
        uint32 id = _payStandard();
        vm.prank(owner);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.fundCertificate(pid, id, 46_000e6);
    }

    /// Two certificates approved before either is funded can't together exceed a contract sum.
    function test_fund_rechecksContractSum() public {
        Ringfence.Line[] memory l = new Ringfence.Line[](1);
        l[0] = _line(3, 40_000e6);
        uint32 a = _submit(l);
        uint32 b = _submit(l);
        _approve(a);
        _approve(b);
        _fund(a);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.OverContractSum.selector, uint32(3)));
        rf.fundCertificate(pid, b, 40_000e6);
    }

    function test_noCertificatesOrPackagesAfterCompletion() public {
        _complete();
        Ringfence.Line[] memory l = _standardLines();
        vm.prank(contractor);
        vm.expectRevert(Ringfence.AlreadyCompleted.selector);
        rf.submitCertificate(pid, l, 0);
        vm.prank(contractor);
        vm.expectRevert(Ringfence.AlreadyCompleted.selector);
        rf.addPackage(pid, 0, stranger, 1, 0, "late");
    }
}

contract RingfenceSignedFundingTest is Base {
    function _sign(uint32 id, uint256 value, bytes32 nonce) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        return Signing.signReceive(
            vm,
            ownerKey,
            token.DOMAIN_SEPARATOR(),
            Signing.Auth({
                from: owner,
                to: address(rf),
                value: value,
                validAfter: 0,
                validBefore: block.timestamp + 1 hours,
                nonce: nonce
            })
        );
        id;
    }

    function test_fundWithAuthorization_relayerSubmits_ownerNeedsNoGas() public {
        uint32 id = _submit(_standardLines());
        _approve(id);
        (uint8 v, bytes32 r, bytes32 s) = _sign(id, 46_000e6, rf.fundingNonce(pid, id));
        vm.prank(relayer);
        rf.fundCertificateWithAuthorization(pid, id, 0, block.timestamp + 1 hours, v, r, s);
        assertEq(token.balanceOf(wireworks), 9_700e6);
        _assertBooksBalance();
    }

    function test_fundWithAuthorization_signatureBoundToCertificate() public {
        uint32 a = _submit(_standardLines());
        uint32 b = _submit(_standardLines());
        _approve(a);
        _approve(b);
        (uint8 v, bytes32 r, bytes32 s) = _sign(a, 46_000e6, rf.fundingNonce(pid, a));
        vm.prank(relayer);
        vm.expectRevert(); // nonce for certificate a doesn't verify for certificate b
        rf.fundCertificateWithAuthorization(pid, b, 0, block.timestamp + 1 hours, v, r, s);
    }

    function test_fundWithAuthorization_cantReplay() public {
        uint32 id = _submit(_standardLines());
        _approve(id);
        (uint8 v, bytes32 r, bytes32 s) = _sign(id, 46_000e6, rf.fundingNonce(pid, id));
        vm.prank(relayer);
        rf.fundCertificateWithAuthorization(pid, id, 0, block.timestamp + 1 hours, v, r, s);
        vm.prank(relayer);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.fundCertificateWithAuthorization(pid, id, 0, block.timestamp + 1 hours, v, r, s);
    }

    function test_fundWithAuthorization_requiresApproval() public {
        uint32 id = _submit(_standardLines());
        (uint8 v, bytes32 r, bytes32 s) = _sign(id, 46_000e6, rf.fundingNonce(pid, id));
        vm.prank(relayer);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.fundCertificateWithAuthorization(pid, id, 0, block.timestamp + 1 hours, v, r, s);
    }
}

contract RingfenceInsolvencyTest is Base {
    /// The contractor "goes bust": its wallet is emptied and it's replaced. Subs lose nothing.
    function test_contractorInsolvency_subsRetentionUntouched() public {
        _payStandard();
        // contractor's wallet is drained (insolvent); nothing in Ringfence depends on it
        uint256 gcCash = token.balanceOf(contractor);
        vm.prank(contractor);
        token.transfer(stranger, gcCash);

        address newGc = makeAddr("newContractor");
        vm.prank(owner);
        rf.replaceContractor(pid, newGc);
        assertEq(rf.getProject(pid).contractor, newGc);

        // the old contractor can no longer submit
        Ringfence.Line[] memory l = new Ringfence.Line[](1);
        l[0] = _line(3, 1e6);
        vm.prank(contractor);
        vm.expectRevert(Ringfence.NotContractor.selector);
        rf.submitCertificate(pid, l, 0);

        // the new contractor carries on, and pays the same subs directly
        vm.prank(newGc);
        uint32 id = rf.submitCertificate(pid, l, 0);
        _approve(id);
        _fund(id);
        assertEq(token.balanceOf(coldline), 11_400e6 + 950_000);

        _complete();
        vm.warp(block.timestamp + DEFECTS);
        rf.releaseRetention(pid, 1);
        rf.releaseRetention(pid, 2);
        assertEq(token.balanceOf(sparks), 20_000e6, "Sparks got 100% of its own share");
        assertEq(token.balanceOf(wireworks), 10_000e6, "Wireworks got 100% of its own share");
        _assertBooksBalance();
    }

    function test_replaceContractor_onlyOwner() public {
        vm.prank(contractor);
        vm.expectRevert(Ringfence.NotOwner.selector);
        rf.replaceContractor(pid, stranger);
        vm.prank(owner);
        vm.expectRevert(Ringfence.ZeroAddress.selector);
        rf.replaceContractor(pid, address(0));
    }

    /// The old contractor's earned retention still belongs to it after replacement.
    function test_replaceContractor_keepsEarnedRetention() public {
        _payStandard();
        vm.prank(owner);
        rf.replaceContractor(pid, makeAddr("newContractor"));
        _complete();
        vm.warp(block.timestamp + DEFECTS);
        rf.releaseRetention(pid, 0);
        assertEq(token.balanceOf(contractor), 4_000e6);
    }
}

contract RingfenceRetentionTest is Base {
    function test_release_needsCompletion() public {
        _payStandard();
        vm.expectRevert(Ringfence.NotCompleted.selector);
        rf.releaseRetention(pid, 1);
    }

    function test_release_waitsForDefectsPeriod() public {
        _payStandard();
        _complete();
        vm.warp(block.timestamp + DEFECTS - 1);
        vm.expectRevert(Ringfence.DefectsPeriodRunning.selector);
        rf.releaseRetention(pid, 1);
    }

    function test_release_anyoneCanTrigger_paysPayee() public {
        _payStandard();
        _complete();
        vm.warp(block.timestamp + DEFECTS);
        vm.expectEmit(true, true, true, true, address(rf));
        emit Ringfence.RetentionReleased(pid, 2, wireworks, 300e6);
        vm.prank(stranger);
        rf.releaseRetention(pid, 2);
        assertEq(token.balanceOf(wireworks), 10_000e6);
        vm.expectRevert(Ringfence.NothingToRelease.selector);
        rf.releaseRetention(pid, 2);
        _assertBooksBalance();
    }

    function test_certifyCompletion_onlyCertifierOnce() public {
        vm.prank(owner);
        vm.expectRevert(Ringfence.NotCertifier.selector);
        rf.certifyCompletion(pid);
        _complete();
        vm.prank(certifier);
        vm.expectRevert(Ringfence.AlreadyCompleted.selector);
        rf.certifyCompletion(pid);
    }
}

contract RingfenceDefectTest is Base {
    function setUp() public override {
        super.setUp();
        _payStandard(); // Sparks retention 1,000
        _complete();
    }

    function _raise(uint32 pkg, uint256 amount) internal returns (uint32 id) {
        vm.prank(owner);
        id = rf.raiseDefect(pid, pkg, amount, keccak256("photos"));
    }

    function test_raise_onlyOwner_onlyDuringPeriod_capped() public {
        vm.prank(sparks);
        vm.expectRevert(Ringfence.NotOwner.selector);
        rf.raiseDefect(pid, 1, 1, 0);

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.ExceedsRetention.selector, 1_000e6));
        rf.raiseDefect(pid, 1, 1_000e6 + 1, 0);

        _raise(1, 600e6);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Ringfence.ExceedsRetention.selector, 400e6));
        rf.raiseDefect(pid, 1, 401e6, 0);

        vm.warp(block.timestamp + DEFECTS);
        vm.prank(owner);
        vm.expectRevert(Ringfence.DefectsPeriodOver.selector);
        rf.raiseDefect(pid, 1, 1, 0);
    }

    function test_raise_needsCompletion() public {
        // fresh project without completion
        vm.prank(owner);
        uint256 p2 = rf.createProject("p2", contractor, certifier, 1e6, 0, DEFECTS, WINDOW);
        vm.prank(owner);
        vm.expectRevert(Ringfence.NotCompleted.selector);
        rf.raiseDefect(p2, 0, 1, 0);
    }

    function test_accept_paysOwner() public {
        uint32 c = _raise(1, 250e6);
        uint256 before = token.balanceOf(owner);
        vm.prank(sparks);
        rf.acceptDefect(pid, c);
        assertEq(token.balanceOf(owner) - before, 250e6);
        assertEq(rf.getPackage(pid, 1).retentionHeld, 750e6);
        _assertBooksBalance();
    }

    function test_accept_onlyPayee() public {
        uint32 c = _raise(1, 250e6);
        vm.prank(wireworks);
        vm.expectRevert(Ringfence.NotPayee.selector);
        rf.acceptDefect(pid, c);
    }

    function test_dispute_thenCertifierAwardsPart() public {
        uint32 c = _raise(1, 600e6);
        vm.prank(sparks);
        rf.disputeDefect(pid, c);
        vm.prank(certifier);
        vm.expectRevert(Ringfence.AwardTooHigh.selector);
        rf.resolveDefect(pid, c, 600e6 + 1);
        vm.prank(owner);
        vm.expectRevert(Ringfence.NotCertifier.selector);
        rf.resolveDefect(pid, c, 600e6);

        uint256 before = token.balanceOf(owner);
        vm.prank(certifier);
        rf.resolveDefect(pid, c, 200e6);
        assertEq(token.balanceOf(owner) - before, 200e6);
        Ringfence.Package memory k = rf.getPackage(pid, 1);
        assertEq(k.retentionHeld, 800e6);
        assertEq(k.reserved, 0);

        vm.warp(block.timestamp + DEFECTS);
        rf.releaseRetention(pid, 1);
        assertEq(token.balanceOf(sparks), 19_800e6);
        _assertBooksBalance();
    }

    function test_reservedRetentionNotReleasedUntilSettled() public {
        uint32 c = _raise(1, 600e6);
        vm.prank(sparks);
        rf.disputeDefect(pid, c);
        vm.warp(block.timestamp + DEFECTS);
        assertEq(rf.releaseRetention(pid, 1), 400e6, "only the unreserved part is released");
        vm.prank(certifier);
        rf.resolveDefect(pid, c, 0);
        assertEq(rf.releaseRetention(pid, 1), 600e6);
        assertEq(token.balanceOf(sparks), 20_000e6);
        _assertBooksBalance();
    }

    function test_ignoredClaim_lapsesToSubcontractor() public {
        uint32 c = _raise(1, 500e6);
        vm.expectRevert(Ringfence.TooEarly.selector);
        rf.lapseDefect(pid, c);
        vm.warp(block.timestamp + WINDOW);
        vm.prank(stranger);
        rf.lapseDefect(pid, c);
        assertEq(rf.getPackage(pid, 1).reserved, 0);
        assertEq(rf.getPackage(pid, 1).retentionHeld, 1_000e6);
    }

    function test_unruledDispute_lapsesToSubcontractor() public {
        uint32 c = _raise(1, 500e6);
        vm.warp(block.timestamp + WINDOW - 1);
        vm.prank(sparks);
        rf.disputeDefect(pid, c); // dispute restarts the clock for the certifier
        vm.warp(block.timestamp + WINDOW - 1);
        vm.expectRevert(Ringfence.TooEarly.selector);
        rf.lapseDefect(pid, c);
        vm.warp(block.timestamp + 1);
        rf.lapseDefect(pid, c);
        (Ringfence.Claim memory cl) = rf.getClaim(pid, c);
        assertEq(uint8(cl.status), uint8(Ringfence.ClaimStatus.Lapsed));
    }

    function test_settledClaimCantBeReused() public {
        uint32 c = _raise(1, 100e6);
        vm.prank(sparks);
        rf.acceptDefect(pid, c);
        vm.prank(sparks);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.disputeDefect(pid, c);
        vm.expectRevert(Ringfence.WrongStatus.selector);
        rf.lapseDefect(pid, c);
    }
}

contract RingfenceFuzzTest is Base {
    /// Whatever the amounts and retention rates, every unit the owner pays is paid out or held.
    function testFuzz_conservation(uint96 a, uint96 b, uint96 c, uint96 d, uint16 r1, uint16 r2) public {
        r1 = uint16(bound(r1, 0, 1_000));
        r2 = uint16(bound(r2, 0, 1_000));
        vm.prank(owner);
        uint256 p = rf.createProject("fuzz", contractor, certifier, type(uint128).max, r1, DEFECTS, WINDOW);
        vm.prank(contractor);
        rf.addPackage(p, 0, sparks, type(uint128).max, r2, "s");
        vm.prank(sparks);
        rf.addPackage(p, 1, wireworks, type(uint120).max, r1, "w");

        uint256 child = bound(c, 1, 1e15);
        uint256 parent = bound(b, child, 2e15);
        Ringfence.Line[] memory l = new Ringfence.Line[](3);
        l[0] = _line(0, bound(a, 1, 1e15));
        l[1] = _line(1, parent);
        l[2] = _line(2, child);
        d;
        token.mint(owner, 1e17);

        uint256 before = token.balanceOf(owner);
        uint256 held = rf.totalHeld();
        vm.prank(contractor);
        uint32 id = rf.submitCertificate(p, l, 0);
        vm.prank(certifier);
        rf.approveCertificate(p, id);
        (Ringfence.Certificate memory cert,) = rf.getCertificate(p, id);
        vm.prank(owner);
        rf.fundCertificate(p, id, cert.total);

        uint256 paidByOwner = before - token.balanceOf(owner);
        uint256 out = token.balanceOf(contractor) + token.balanceOf(sparks) + token.balanceOf(wireworks);
        assertEq(paidByOwner, out + (rf.totalHeld() - held));
        assertEq(paidByOwner, l[0].gross + parent);
        _assertBooksBalance();
    }
}
