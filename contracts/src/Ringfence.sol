// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice EIP-3009 (USDC-style) signed transfers. tUSD8 on Aevum implements this.
interface IERC3009 {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

/// @title Ringfence
/// @notice Construction payments the main contractor can't sit on.
///
///         A project has an owner (the client), a main contractor, an independent certifier
///         (the contract administrator) and a tree of subcontract packages:
///
///             package 0  ─ the main contractor's own work
///             tier 1     ─ subcontractors under the main contractor
///             tier 2     ─ sub-subcontractors under a tier-1 subcontractor
///
///         The contractor submits a payment certificate that lists what each package earned this
///         period. Once the certifier approves it, the owner funds it and, **in the same
///         transaction**, every party is paid its own share directly. A package's own share is
///         its certified amount minus what its children were certified, minus retention.
///
///         Retention never passes through the party above. It stays in this contract, per
///         package, until the defects period after completion ends. The owner can raise capped
///         defect claims against a package's retention; the subcontractor accepts or disputes;
///         the certifier rules; a claim nobody rules on in time lapses back to the subcontractor.
///
/// @dev    No owner, no admin, no pause, no upgrade. Nobody can redirect a payee's money.
///         The contract holds only retention and money reserved for open defect claims; the
///         invariant `token.balanceOf(this) == totalHeld` is tested.
contract Ringfence is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant MAX_RETENTION_BPS = 1_000; // 10%: the usual construction ceiling
    uint8 public constant MAX_TIER = 2;
    uint256 public constant MAX_LINES = 32;
    uint64 public constant MAX_DEFECTS_PERIOD = 730 days;

    enum CertStatus {
        None,
        Submitted,
        Approved,
        Paid,
        Rejected,
        Withdrawn
    }

    enum ClaimStatus {
        None,
        Raised,
        Disputed,
        Accepted,
        Resolved,
        Lapsed
    }

    struct Project {
        address owner;
        address contractor;
        address certifier;
        uint64 defectsPeriod; // seconds after completion before retention can be released
        uint64 claimWindow; // seconds a payee has to answer, and the certifier has to rule
        uint64 completedAt; // 0 until the certifier certifies practical completion
        uint32 packageCount;
        uint32 certCount;
        uint32 claimCount;
        string name;
    }

    struct Package {
        address payee;
        uint32 parent; // index of the parent package (package 0 has parent 0)
        uint8 tier; // 0 = main contractor, 1, 2
        uint16 retentionBps;
        uint256 contractSum; // ceiling on everything ever certified to this package
        uint256 certified; // gross certified so far (includes children's work)
        uint256 paid; // net paid to the payee so far (excludes retention)
        uint256 retentionHeld; // retention still held for this package (incl. amounts reserved by claims)
        uint256 reserved; // part of retentionHeld reserved by open defect claims
        uint256 childrenSum; // sum of the children's contract sums
        string name;
    }

    struct Line {
        uint32 packageId;
        uint256 gross; // what this package earned this period, including its children's work
    }

    struct Certificate {
        CertStatus status;
        uint64 submittedAt;
        uint64 decidedAt;
        uint256 total; // what the owner pays: sum of gross over tier-0 and tier-1 lines
        bytes32 noteHash; // hash of the off-chain valuation / pay application document
    }

    struct Claim {
        ClaimStatus status;
        uint32 packageId;
        uint64 raisedAt;
        uint64 disputedAt;
        uint256 amount; // reserved from the package's retention
        uint256 awarded; // what the owner actually received
        bytes32 evidenceHash;
    }

    IERC20 public immutable token;

    /// @notice Money this contract owes to someone: all retention still held, across all projects.
    uint256 public totalHeld;

    uint256 public projectCount;
    mapping(uint256 => Project) private _projects;
    mapping(uint256 => mapping(uint32 => Package)) private _packages;
    mapping(uint256 => mapping(uint32 => Certificate)) private _certs;
    mapping(uint256 => mapping(uint32 => Line[])) private _lines;
    mapping(uint256 => mapping(uint32 => Claim)) private _claims;

    // ───────────────────────────── events ─────────────────────────────

    event ProjectCreated(
        uint256 indexed projectId, address indexed owner, address indexed contractor, address certifier, string name
    );
    event PackageAdded(
        uint256 indexed projectId,
        uint32 indexed packageId,
        uint32 parent,
        uint8 tier,
        address payee,
        uint256 contractSum,
        uint16 retentionBps,
        string name
    );
    event CertificateSubmitted(uint256 indexed projectId, uint32 indexed certId, uint256 total, bytes32 noteHash);
    event CertificateApproved(uint256 indexed projectId, uint32 indexed certId);
    event CertificateRejected(uint256 indexed projectId, uint32 indexed certId, bytes32 reasonHash);
    event CertificateWithdrawn(uint256 indexed projectId, uint32 indexed certId);
    event CertificateFunded(uint256 indexed projectId, uint32 indexed certId, address indexed payer, uint256 total);
    /// @notice One per payee per certificate. This event is the payment receipt.
    event Paid(
        uint256 indexed projectId,
        uint32 indexed certId,
        uint32 indexed packageId,
        address payee,
        uint256 ownShare,
        uint256 net,
        uint256 retention
    );
    event CompletionCertified(uint256 indexed projectId, uint64 completedAt, uint64 retentionReleasableAt);
    event ContractorReplaced(uint256 indexed projectId, address indexed oldContractor, address indexed newContractor);
    event DefectRaised(
        uint256 indexed projectId, uint32 indexed claimId, uint32 indexed packageId, uint256 amount, bytes32 evidenceHash
    );
    event DefectAccepted(uint256 indexed projectId, uint32 indexed claimId, uint256 amount);
    event DefectDisputed(uint256 indexed projectId, uint32 indexed claimId);
    event DefectResolved(uint256 indexed projectId, uint32 indexed claimId, uint256 awarded, uint256 returned);
    event DefectLapsed(uint256 indexed projectId, uint32 indexed claimId, uint256 returned);
    event RetentionReleased(uint256 indexed projectId, uint32 indexed packageId, address indexed payee, uint256 amount);

    // ───────────────────────────── errors ─────────────────────────────

    error ZeroAddress();
    error NotOwner();
    error NotContractor();
    error NotCertifier();
    error NotPayee();
    error UnknownProject();
    error UnknownPackage(uint32 packageId);
    error BadRetention();
    error BadPeriod();
    error TooDeep();
    error OverParentSum(uint32 parent);
    error BadCertificate();
    error EmptyCertificate();
    error TooManyLines();
    error DuplicateLine(uint32 packageId);
    error MissingParentLine(uint32 packageId);
    error ChildrenExceedParent(uint32 packageId);
    error OverContractSum(uint32 packageId);
    error WrongStatus();
    error WrongAmount(uint256 expected, uint256 got);
    error AlreadyCompleted();
    error NotCompleted();
    error DefectsPeriodOver();
    error DefectsPeriodRunning();
    error ExceedsRetention(uint256 available);
    error TooEarly();
    error AwardTooHigh();
    error NothingToRelease();
    error OpenClaims();

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    // ───────────────────────────── setup ─────────────────────────────

    /// @notice Create a project. The caller becomes the owner (the client who pays).
    /// @param contractorSum    contract sum of the main contractor's own package (package 0)
    /// @param contractorRetentionBps retention held on the main contractor's own share
    function createProject(
        string calldata name,
        address contractor,
        address certifier,
        uint256 contractorSum,
        uint16 contractorRetentionBps,
        uint64 defectsPeriod,
        uint64 claimWindow
    ) external returns (uint256 projectId) {
        if (contractor == address(0) || certifier == address(0)) revert ZeroAddress();
        if (contractorRetentionBps > MAX_RETENTION_BPS) revert BadRetention();
        if (defectsPeriod > MAX_DEFECTS_PERIOD || claimWindow == 0 || claimWindow > MAX_DEFECTS_PERIOD) {
            revert BadPeriod();
        }

        projectId = ++projectCount;
        Project storage p = _projects[projectId];
        p.owner = msg.sender;
        p.contractor = contractor;
        p.certifier = certifier;
        p.defectsPeriod = defectsPeriod;
        p.claimWindow = claimWindow;
        p.name = name;
        p.packageCount = 1;

        Package storage root = _packages[projectId][0];
        root.payee = contractor;
        root.retentionBps = contractorRetentionBps;
        root.contractSum = contractorSum;
        root.name = "Main contractor";

        emit ProjectCreated(projectId, msg.sender, contractor, certifier, name);
        emit PackageAdded(projectId, 0, 0, 0, contractor, contractorSum, contractorRetentionBps, "Main contractor");
    }

    /// @notice Add a subcontract package.
    /// @dev    Tier-1 packages (parent = 0) are added by the main contractor.
    ///         Tier-2 packages are added by the payee of their tier-1 parent.
    ///         Children's contract sums can never exceed their parent's.
    function addPackage(
        uint256 projectId,
        uint32 parent,
        address payee,
        uint256 contractSum,
        uint16 retentionBps,
        string calldata name
    ) external returns (uint32 packageId) {
        Project storage p = _project(projectId);
        if (payee == address(0)) revert ZeroAddress();
        if (retentionBps > MAX_RETENTION_BPS) revert BadRetention();
        if (p.completedAt != 0) revert AlreadyCompleted();
        if (parent >= p.packageCount) revert UnknownPackage(parent);

        Package storage par = _packages[projectId][parent];
        uint8 tier = parent == 0 ? 1 : par.tier + 1;
        if (tier > MAX_TIER) revert TooDeep();
        if (parent == 0) {
            if (msg.sender != p.contractor) revert NotContractor();
        } else {
            if (msg.sender != par.payee) revert NotPayee();
            if (par.childrenSum + contractSum > par.contractSum) revert OverParentSum(parent);
        }
        par.childrenSum += contractSum;

        packageId = p.packageCount++;
        Package storage k = _packages[projectId][packageId];
        k.payee = payee;
        k.parent = parent;
        k.tier = tier;
        k.retentionBps = retentionBps;
        k.contractSum = contractSum;
        k.name = name;

        emit PackageAdded(projectId, packageId, parent, tier, payee, contractSum, retentionBps, name);
    }

    // ───────────────────────────── certificates ─────────────────────────────

    /// @notice The main contractor submits a payment certificate for this period.
    /// @dev    Each line's `gross` includes its children's work. Every child line needs its
    ///         parent line in the same certificate, and children can't add up to more than
    ///         their parent. The owner pays the sum of tier-0 and tier-1 lines.
    function submitCertificate(uint256 projectId, Line[] calldata lines, bytes32 noteHash)
        external
        returns (uint32 certId)
    {
        Project storage p = _project(projectId);
        if (msg.sender != p.contractor) revert NotContractor();
        if (p.completedAt != 0) revert AlreadyCompleted();
        uint256 n = lines.length;
        if (n == 0) revert EmptyCertificate();
        if (n > MAX_LINES) revert TooManyLines();

        uint256 total;
        for (uint256 i; i < n; ++i) {
            uint32 id = lines[i].packageId;
            if (id >= p.packageCount) revert UnknownPackage(id);
            if (lines[i].gross == 0) revert BadCertificate();
            for (uint256 j; j < i; ++j) {
                if (lines[j].packageId == id) revert DuplicateLine(id);
            }
            Package storage k = _packages[projectId][id];
            if (k.certified + lines[i].gross > k.contractSum) revert OverContractSum(id);
            if (k.tier <= 1) total += lines[i].gross;
        }
        // Children must sit under a parent line, and can't exceed it.
        for (uint256 i; i < n; ++i) {
            Package storage k = _packages[projectId][lines[i].packageId];
            if (k.tier == 2) {
                (bool found, uint256 parentGross) = _lineGross(lines, k.parent);
                if (!found) revert MissingParentLine(lines[i].packageId);
                if (_childrenGross(projectId, lines, k.parent) > parentGross) revert ChildrenExceedParent(k.parent);
            }
        }

        certId = ++p.certCount;
        Certificate storage c = _certs[projectId][certId];
        c.status = CertStatus.Submitted;
        c.submittedAt = uint64(block.timestamp);
        c.total = total;
        c.noteHash = noteHash;
        Line[] storage stored = _lines[projectId][certId];
        for (uint256 i; i < n; ++i) {
            stored.push(lines[i]);
        }
        emit CertificateSubmitted(projectId, certId, total, noteHash);
    }

    /// @notice The certifier approves a submitted certificate.
    function approveCertificate(uint256 projectId, uint32 certId) external {
        Project storage p = _project(projectId);
        if (msg.sender != p.certifier) revert NotCertifier();
        Certificate storage c = _cert(projectId, certId);
        if (c.status != CertStatus.Submitted) revert WrongStatus();
        c.status = CertStatus.Approved;
        c.decidedAt = uint64(block.timestamp);
        emit CertificateApproved(projectId, certId);
    }

    /// @notice The certifier rejects a submitted or approved (unpaid) certificate.
    function rejectCertificate(uint256 projectId, uint32 certId, bytes32 reasonHash) external {
        Project storage p = _project(projectId);
        if (msg.sender != p.certifier) revert NotCertifier();
        Certificate storage c = _cert(projectId, certId);
        if (c.status != CertStatus.Submitted && c.status != CertStatus.Approved) revert WrongStatus();
        c.status = CertStatus.Rejected;
        c.decidedAt = uint64(block.timestamp);
        emit CertificateRejected(projectId, certId, reasonHash);
    }

    /// @notice The contractor withdraws a certificate that hasn't been approved yet.
    function withdrawCertificate(uint256 projectId, uint32 certId) external {
        Project storage p = _project(projectId);
        if (msg.sender != p.contractor) revert NotContractor();
        Certificate storage c = _cert(projectId, certId);
        if (c.status != CertStatus.Submitted) revert WrongStatus();
        c.status = CertStatus.Withdrawn;
        emit CertificateWithdrawn(projectId, certId);
    }

    /// @notice The owner funds an approved certificate. Everyone is paid in this transaction.
    /// @param  total must equal the certificate total, so the owner signs off on an exact figure.
    function fundCertificate(uint256 projectId, uint32 certId, uint256 total) external nonReentrant {
        Project storage p = _project(projectId);
        if (msg.sender != p.owner) revert NotOwner();
        Certificate storage c = _readyToFund(projectId, certId, total);
        c.status = CertStatus.Paid;
        token.safeTransferFrom(msg.sender, address(this), total);
        _payOut(projectId, certId, c.total);
        emit CertificateFunded(projectId, certId, msg.sender, total);
    }

    /// @notice Fund an approved certificate with the owner's EIP-3009 signature (owner needs no gas).
    /// @dev    The signed nonce must be `fundingNonce(projectId, certId)` and `to` must be this
    ///         contract, so the signature can't be reused for another certificate.
    function fundCertificateWithAuthorization(
        uint256 projectId,
        uint32 certId,
        uint256 validAfter,
        uint256 validBefore,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        address owner_ = _project(projectId).owner;
        uint256 total = _markPaid(projectId, certId);
        _pullSigned(owner_, total, fundingNonce(projectId, certId), validAfter, validBefore, v, r, s);
        _payOut(projectId, certId, total);
        emit CertificateFunded(projectId, certId, owner_, total);
    }

    function _markPaid(uint256 projectId, uint32 certId) private returns (uint256 total) {
        Certificate storage c = _cert(projectId, certId);
        total = c.total;
        _readyToFund(projectId, certId, total);
        c.status = CertStatus.Paid;
    }

    function _pullSigned(
        address from,
        uint256 total,
        bytes32 nonce,
        uint256 validAfter,
        uint256 validBefore,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) private {
        IERC3009(address(token)).receiveWithAuthorization(
            from, address(this), total, validAfter, validBefore, nonce, v, r, s
        );
    }

    /// @notice The EIP-3009 nonce an owner signs to fund `certId`.
    function fundingNonce(uint256 projectId, uint32 certId) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), block.chainid, projectId, certId));
    }

    // ───────────────────────────── completion, defects, retention ─────────────────────────────

    /// @notice The certifier certifies practical completion. The defects period starts now.
    function certifyCompletion(uint256 projectId) external {
        Project storage p = _project(projectId);
        if (msg.sender != p.certifier) revert NotCertifier();
        if (p.completedAt != 0) revert AlreadyCompleted();
        p.completedAt = uint64(block.timestamp);
        emit CompletionCertified(projectId, p.completedAt, p.completedAt + p.defectsPeriod);
    }

    /// @notice The owner can appoint a new main contractor (step-in after insolvency).
    /// @dev    The old contractor keeps package 0's payee and any retention it earned: money
    ///         already owed isn't taken away. The new contractor submits future certificates.
    function replaceContractor(uint256 projectId, address newContractor) external {
        Project storage p = _project(projectId);
        if (msg.sender != p.owner) revert NotOwner();
        if (newContractor == address(0)) revert ZeroAddress();
        emit ContractorReplaced(projectId, p.contractor, newContractor);
        p.contractor = newContractor;
    }

    /// @notice The owner raises a defect claim against a package's retention, during the defects period.
    function raiseDefect(uint256 projectId, uint32 packageId, uint256 amount, bytes32 evidenceHash)
        external
        returns (uint32 claimId)
    {
        Project storage p = _project(projectId);
        if (msg.sender != p.owner) revert NotOwner();
        if (p.completedAt == 0) revert NotCompleted();
        if (block.timestamp >= p.completedAt + p.defectsPeriod) revert DefectsPeriodOver();
        Package storage k = _package(projectId, packageId);
        uint256 available = k.retentionHeld - k.reserved;
        if (amount == 0 || amount > available) revert ExceedsRetention(available);
        k.reserved += amount;

        claimId = ++p.claimCount;
        _claims[projectId][claimId] = Claim({
            status: ClaimStatus.Raised,
            packageId: packageId,
            raisedAt: uint64(block.timestamp),
            disputedAt: 0,
            amount: amount,
            awarded: 0,
            evidenceHash: evidenceHash
        });
        emit DefectRaised(projectId, claimId, packageId, amount, evidenceHash);
    }

    /// @notice The package's payee accepts a claim: the reserved amount goes to the owner.
    function acceptDefect(uint256 projectId, uint32 claimId) external nonReentrant {
        Project storage p = _project(projectId);
        Claim storage cl = _claim(projectId, claimId);
        Package storage k = _packages[projectId][cl.packageId];
        if (msg.sender != k.payee) revert NotPayee();
        if (cl.status != ClaimStatus.Raised) revert WrongStatus();
        cl.status = ClaimStatus.Accepted;
        cl.awarded = cl.amount;
        _settleClaim(k, cl.amount, cl.amount);
        token.safeTransfer(p.owner, cl.amount);
        emit DefectAccepted(projectId, claimId, cl.amount);
    }

    /// @notice The package's payee disputes a claim. The certifier now has `claimWindow` to rule.
    function disputeDefect(uint256 projectId, uint32 claimId) external {
        _project(projectId);
        Claim storage cl = _claim(projectId, claimId);
        if (msg.sender != _packages[projectId][cl.packageId].payee) revert NotPayee();
        if (cl.status != ClaimStatus.Raised) revert WrongStatus();
        cl.status = ClaimStatus.Disputed;
        cl.disputedAt = uint64(block.timestamp);
        emit DefectDisputed(projectId, claimId);
    }

    /// @notice The certifier rules on a disputed claim. `award` (≤ claim) goes to the owner; the rest stays retention.
    function resolveDefect(uint256 projectId, uint32 claimId, uint256 award) external nonReentrant {
        Project storage p = _project(projectId);
        if (msg.sender != p.certifier) revert NotCertifier();
        Claim storage cl = _claim(projectId, claimId);
        if (cl.status != ClaimStatus.Disputed) revert WrongStatus();
        if (award > cl.amount) revert AwardTooHigh();
        cl.status = ClaimStatus.Resolved;
        cl.awarded = award;
        _settleClaim(_packages[projectId][cl.packageId], cl.amount, award);
        if (award > 0) token.safeTransfer(p.owner, award);
        emit DefectResolved(projectId, claimId, award, cl.amount - award);
    }

    /// @notice Anyone can lapse a claim nobody acted on in time. The money stays with the subcontractor.
    /// @dev    A raised claim the payee ignores for `claimWindow` lapses too: silence doesn't lose
    ///         the payee money, and the owner must raise claims early enough to be answered.
    function lapseDefect(uint256 projectId, uint32 claimId) external {
        Project storage p = _project(projectId);
        Claim storage cl = _claim(projectId, claimId);
        uint64 start;
        if (cl.status == ClaimStatus.Raised) start = cl.raisedAt;
        else if (cl.status == ClaimStatus.Disputed) start = cl.disputedAt;
        else revert WrongStatus();
        if (block.timestamp < start + p.claimWindow) revert TooEarly();
        cl.status = ClaimStatus.Lapsed;
        _settleClaim(_packages[projectId][cl.packageId], cl.amount, 0);
        emit DefectLapsed(projectId, claimId, cl.amount);
    }

    /// @notice After the defects period, anyone can release a package's unclaimed retention to its payee.
    /// @dev    Money reserved by open claims stays until those claims are settled or lapse.
    function releaseRetention(uint256 projectId, uint32 packageId) external nonReentrant returns (uint256 amount) {
        Project storage p = _project(projectId);
        if (p.completedAt == 0) revert NotCompleted();
        if (block.timestamp < p.completedAt + p.defectsPeriod) revert DefectsPeriodRunning();
        Package storage k = _package(projectId, packageId);
        amount = k.retentionHeld - k.reserved;
        if (amount == 0) revert NothingToRelease();
        k.retentionHeld -= amount;
        totalHeld -= amount;
        token.safeTransfer(k.payee, amount);
        emit RetentionReleased(projectId, packageId, k.payee, amount);
    }

    // ───────────────────────────── views ─────────────────────────────

    function getProject(uint256 projectId) external view returns (Project memory) {
        return _project(projectId);
    }

    function getPackage(uint256 projectId, uint32 packageId) external view returns (Package memory) {
        return _package(projectId, packageId);
    }

    function getPackages(uint256 projectId) external view returns (Package[] memory out) {
        Project storage p = _project(projectId);
        out = new Package[](p.packageCount);
        for (uint32 i; i < p.packageCount; ++i) {
            out[i] = _packages[projectId][i];
        }
    }

    function getCertificate(uint256 projectId, uint32 certId)
        external
        view
        returns (Certificate memory cert, Line[] memory lines)
    {
        cert = _cert(projectId, certId);
        lines = _lines[projectId][certId];
    }

    function getClaim(uint256 projectId, uint32 claimId) external view returns (Claim memory) {
        return _claim(projectId, claimId);
    }

    /// @notice What each line of a certificate would pay: own share, net to payee, retention held.
    function previewCertificate(uint256 projectId, uint32 certId)
        external
        view
        returns (uint256[] memory ownShare, uint256[] memory net, uint256[] memory retention)
    {
        _cert(projectId, certId);
        Line[] storage lines = _lines[projectId][certId];
        uint256 n = lines.length;
        ownShare = new uint256[](n);
        net = new uint256[](n);
        retention = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            (ownShare[i], net[i], retention[i]) = _split(projectId, lines, i);
        }
    }

    // ───────────────────────────── internals ─────────────────────────────

    function _payOut(uint256 projectId, uint32 certId, uint256 total) private {
        Line[] storage lines = _lines[projectId][certId];
        uint256 n = lines.length;
        uint256 accounted;
        for (uint256 i; i < n; ++i) {
            (uint256 own, uint256 net, uint256 ret) = _split(projectId, lines, i);
            Package storage k = _packages[projectId][lines[i].packageId];
            k.certified += lines[i].gross;
            k.paid += net;
            k.retentionHeld += ret;
            totalHeld += ret;
            accounted += own;
            if (net > 0) token.safeTransfer(k.payee, net);
            emit Paid(projectId, certId, lines[i].packageId, k.payee, own, net, ret);
        }
        // Own shares add up to exactly what the owner paid: every unit is paid out or held.
        assert(accounted == total);
    }

    function _split(uint256 projectId, Line[] storage lines, uint256 i)
        private
        view
        returns (uint256 own, uint256 net, uint256 ret)
    {
        Package storage k = _packages[projectId][lines[i].packageId];
        uint256 children;
        // Only tier-1 lines contain children (their tier-2 subcontractors). The main contractor's
        // line is its own work only; tier-1 lines are paid by the owner alongside it.
        if (k.tier == 1) {
            uint256 n = lines.length;
            for (uint256 j; j < n; ++j) {
                Package storage c = _packages[projectId][lines[j].packageId];
                if (c.tier == 2 && c.parent == lines[i].packageId) children += lines[j].gross;
            }
        }
        own = lines[i].gross - children;
        ret = (own * k.retentionBps) / 10_000;
        net = own - ret;
    }

    function _settleClaim(Package storage k, uint256 reservedAmount, uint256 toOwner) private {
        k.reserved -= reservedAmount;
        if (toOwner > 0) {
            k.retentionHeld -= toOwner;
            totalHeld -= toOwner;
        }
    }

    function _readyToFund(uint256 projectId, uint32 certId, uint256 total) private view returns (Certificate storage c) {
        c = _cert(projectId, certId);
        if (c.status != CertStatus.Approved) revert WrongStatus();
        if (total != c.total) revert WrongAmount(c.total, total);
        // Contract sums may have been reached by an earlier certificate funded in between.
        Line[] storage lines = _lines[projectId][certId];
        for (uint256 i; i < lines.length; ++i) {
            Package storage k = _packages[projectId][lines[i].packageId];
            if (k.certified + lines[i].gross > k.contractSum) revert OverContractSum(lines[i].packageId);
        }
    }

    function _lineGross(Line[] calldata lines, uint32 packageId) private pure returns (bool, uint256) {
        for (uint256 i; i < lines.length; ++i) {
            if (lines[i].packageId == packageId) return (true, lines[i].gross);
        }
        return (false, 0);
    }

    function _childrenGross(uint256 projectId, Line[] calldata lines, uint32 parent) private view returns (uint256 s) {
        for (uint256 i; i < lines.length; ++i) {
            Package storage c = _packages[projectId][lines[i].packageId];
            if (c.tier == 2 && c.parent == parent) s += lines[i].gross;
        }
    }

    function _project(uint256 projectId) private view returns (Project storage p) {
        p = _projects[projectId];
        if (p.owner == address(0)) revert UnknownProject();
    }

    function _package(uint256 projectId, uint32 packageId) private view returns (Package storage k) {
        if (packageId >= _project(projectId).packageCount) revert UnknownPackage(packageId);
        k = _packages[projectId][packageId];
    }

    function _cert(uint256 projectId, uint32 certId) private view returns (Certificate storage c) {
        c = _certs[projectId][certId];
        if (c.status == CertStatus.None) revert BadCertificate();
    }

    function _claim(uint256 projectId, uint32 claimId) private view returns (Claim storage cl) {
        cl = _claims[projectId][claimId];
        if (cl.status == ClaimStatus.None) revert WrongStatus();
    }
}
