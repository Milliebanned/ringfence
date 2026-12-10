// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ringfence} from "../src/Ringfence.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

/// @dev Drives Ringfence with random but well-formed actions from the right roles,
///      plus random calls from a stranger that must never move money.
contract Handler is Test {
    Ringfence public rf;
    MockUSD8 public token;

    address public owner = makeAddr("inv-owner");
    address public contractor = makeAddr("inv-contractor");
    address public certifier = makeAddr("inv-certifier");
    address public stranger = makeAddr("inv-stranger");
    address[4] public subs;

    uint256[] public projects;
    uint256 public ownerPaidIn; // everything the owner ever put in
    uint256 public ownerGotBack; // defect awards paid to the owner

    constructor(Ringfence rf_, MockUSD8 token_) {
        rf = rf_;
        token = token_;
        subs = [makeAddr("s1"), makeAddr("s2"), makeAddr("s3"), makeAddr("s4")];
        token.mint(owner, type(uint128).max);
        vm.prank(owner);
        token.approve(address(rf), type(uint256).max);
        _newProject(500, 30 days, 7 days);
    }

    function projectCount() external view returns (uint256) {
        return projects.length;
    }

    function _pid(uint256 seed) internal view returns (uint256) {
        return projects[seed % projects.length];
    }

    function _newProject(uint16 ret, uint64 defects, uint64 window) internal {
        vm.prank(owner);
        uint256 p = rf.createProject("inv", contractor, certifier, 1e18, ret, defects, window);
        projects.push(p);
        vm.prank(contractor);
        rf.addPackage(p, 0, subs[0], 1e18, 500, "t1a");
        vm.prank(contractor);
        rf.addPackage(p, 0, subs[1], 1e18, 300, "t1b");
        vm.prank(subs[0]);
        rf.addPackage(p, 1, subs[2], 4e17, 1_000, "t2a");
        vm.prank(subs[0]);
        rf.addPackage(p, 1, subs[3], 4e17, 0, "t2b");
    }

    function newProject(uint16 ret, uint32 defects, uint32 window) external {
        if (projects.length >= 4) return;
        _newProject(uint16(bound(ret, 0, 1_000)), uint64(bound(defects, 0, 60 days)), uint64(bound(window, 1, 20 days)));
    }

    /// Submit, approve and fund a random but valid certificate.
    function payCertificate(uint256 seed, uint64 a, uint64 b, uint64 c, uint64 d, uint64 e) external {
        uint256 p = _pid(seed);
        if (rf.getProject(p).completedAt != 0) return;
        uint256 t2a = bound(c, 0, 1e12);
        uint256 t2b = bound(d, 0, 1e12);
        uint256 t1a = bound(b, t2a + t2b, t2a + t2b + 1e12);
        Ringfence.Line[] memory tmp = new Ringfence.Line[](5);
        uint256 n;
        if (a % 3 != 0) tmp[n++] = Ringfence.Line(0, bound(a, 1, 1e12));
        if (t1a > 0) {
            tmp[n++] = Ringfence.Line(1, t1a);
            if (t2a > 0) tmp[n++] = Ringfence.Line(3, t2a);
            if (t2b > 0) tmp[n++] = Ringfence.Line(4, t2b);
        }
        if (e % 2 == 0) tmp[n++] = Ringfence.Line(2, bound(e, 1, 1e12));
        if (n == 0) return;
        Ringfence.Line[] memory lines = new Ringfence.Line[](n);
        for (uint256 i; i < n; ++i) {
            lines[i] = tmp[i];
        }
        vm.prank(contractor);
        uint32 id = rf.submitCertificate(p, lines, 0);
        vm.prank(certifier);
        rf.approveCertificate(p, id);
        (Ringfence.Certificate memory cert,) = rf.getCertificate(p, id);
        vm.prank(owner);
        rf.fundCertificate(p, id, cert.total);
        ownerPaidIn += cert.total;
    }

    function complete(uint256 seed) external {
        uint256 p = _pid(seed);
        if (rf.getProject(p).completedAt != 0) return;
        vm.prank(certifier);
        rf.certifyCompletion(p);
    }

    function raise(uint256 seed, uint32 pkg, uint256 amount) external {
        uint256 p = _pid(seed);
        Ringfence.Project memory pr = rf.getProject(p);
        if (pr.completedAt == 0 || block.timestamp >= pr.completedAt + pr.defectsPeriod) return;
        pkg = uint32(bound(pkg, 0, pr.packageCount - 1));
        Ringfence.Package memory k = rf.getPackage(p, pkg);
        uint256 avail = k.retentionHeld - k.reserved;
        if (avail == 0) return;
        vm.prank(owner);
        rf.raiseDefect(p, pkg, bound(amount, 1, avail), 0);
    }

    function answer(uint256 seed, uint32 claimSeed, uint8 action, uint256 award) external {
        uint256 p = _pid(seed);
        Ringfence.Project memory pr = rf.getProject(p);
        if (pr.claimCount == 0) return;
        uint32 id = uint32(bound(claimSeed, 1, pr.claimCount));
        Ringfence.Claim memory cl = rf.getClaim(p, id);
        address payee = rf.getPackage(p, cl.packageId).payee;
        if (cl.status == Ringfence.ClaimStatus.Raised) {
            if (action % 2 == 0) {
                vm.prank(payee);
                rf.acceptDefect(p, id);
                ownerGotBack += cl.amount;
            } else {
                vm.prank(payee);
                rf.disputeDefect(p, id);
            }
        } else if (cl.status == Ringfence.ClaimStatus.Disputed) {
            uint256 aw = bound(award, 0, cl.amount);
            vm.prank(certifier);
            rf.resolveDefect(p, id, aw);
            ownerGotBack += aw;
        }
    }

    function lapse(uint256 seed, uint32 claimSeed) external {
        uint256 p = _pid(seed);
        Ringfence.Project memory pr = rf.getProject(p);
        if (pr.claimCount == 0) return;
        uint32 id = uint32(bound(claimSeed, 1, pr.claimCount));
        Ringfence.Claim memory cl = rf.getClaim(p, id);
        uint64 start = cl.status == Ringfence.ClaimStatus.Raised
            ? cl.raisedAt
            : cl.status == Ringfence.ClaimStatus.Disputed ? cl.disputedAt : type(uint64).max;
        if (start == type(uint64).max || block.timestamp < start + pr.claimWindow) return;
        rf.lapseDefect(p, id);
    }

    function release(uint256 seed, uint32 pkg) external {
        uint256 p = _pid(seed);
        Ringfence.Project memory pr = rf.getProject(p);
        if (pr.completedAt == 0 || block.timestamp < pr.completedAt + pr.defectsPeriod) return;
        pkg = uint32(bound(pkg, 0, pr.packageCount - 1));
        Ringfence.Package memory k = rf.getPackage(p, pkg);
        if (k.retentionHeld == k.reserved) return;
        rf.releaseRetention(p, pkg);
    }

    function warp(uint32 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 20 days));
    }

    /// A stranger tries every money-moving function. None may succeed.
    function strangerAttack(uint256 seed, uint8 which) external {
        uint256 p = _pid(seed);
        uint256 before = token.balanceOf(stranger);
        vm.startPrank(stranger);
        which = which % 6;
        if (which == 0) try rf.fundCertificate(p, 1, 0) {} catch {}
        if (which == 1) try rf.replaceContractor(p, stranger) {} catch {}
        if (which == 2) try rf.raiseDefect(p, 0, 1, 0) {} catch {}
        if (which == 3) try rf.resolveDefect(p, 1, 1) {} catch {}
        if (which == 4) try rf.acceptDefect(p, 1) {} catch {}
        if (which == 5) try rf.certifyCompletion(p) {} catch {}
        vm.stopPrank();
        assertEq(token.balanceOf(stranger), before, "a stranger moved money");
        assertEq(rf.getProject(p).contractor, contractor, "a stranger replaced the contractor");
    }
}

contract RingfenceInvariantTest is StdInvariant, Test {
    Ringfence rf;
    MockUSD8 token;
    Handler h;

    function setUp() public {
        token = new MockUSD8();
        rf = new Ringfence(IERC20(address(token)));
        h = new Handler(rf, token);
        targetContract(address(h));
    }

    /// The contract holds exactly what it owes: no money created, none stuck.
    function invariant_balanceEqualsTotalHeld() public view {
        assertEq(token.balanceOf(address(rf)), rf.totalHeld());
    }

    /// totalHeld is exactly the sum of every package's held retention.
    function invariant_totalHeldIsSumOfRetention() public view {
        uint256 sum;
        for (uint256 i; i < h.projectCount(); ++i) {
            uint256 p = h.projects(i);
            Ringfence.Package[] memory ks = rf.getPackages(p);
            for (uint256 j; j < ks.length; ++j) {
                sum += ks[j].retentionHeld;
                assertLe(ks[j].reserved, ks[j].retentionHeld, "reserved more than held");
            }
        }
        assertEq(sum, rf.totalHeld());
    }

    /// Everything the owner paid in is either with payees, back with the owner, or held.
    function invariant_ownerMoneyFullyAccounted() public view {
        uint256 withPayees = token.balanceOf(h.contractor());
        for (uint256 i; i < 4; ++i) {
            withPayees += token.balanceOf(h.subs(i));
        }
        assertEq(h.ownerPaidIn(), withPayees + h.ownerGotBack() + rf.totalHeld());
    }
}
