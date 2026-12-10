/**
 * Wallet-mode end to end on Aevum, without the browser: real wallets create a project, add a sub,
 * submit, approve, and the client pays by SIGNATURE ONLY through /api/relay/fund (no gas). Also checks
 * that replaying the same signature is refused.
 *   node e2e/wallet-flow.mjs <dir containing .secrets/{deployer,owner,contractor,certifier,sparks}.txt> [base-url]
 * Each .txt holds "<address> <private key>" for a TEST wallet.
 */
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseEther, decodeEventLog, keccak256, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
const root = process.argv[2];
const BASE = process.argv[3] ?? "http://localhost:3000";
const key = (n) => privateKeyToAccount(readFileSync(`${root}/.secrets/${n}.txt`, "utf8").trim().split(" ")[1]);
const chain = { id: 44005, name: "Aevum", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc-test.qday.info"] } } };
const t = http("https://rpc-test.qday.info", { retryCount: 5 });
const pub = createPublicClient({ chain, transport: t });
const W = (a) => createWalletClient({ account: a, chain, transport: t });
const RF = "0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211", TUSD8 = "0x456569838f1d43009A91ebA4263147Afd7233483";
const abi = JSON.parse(readFileSync(`${root}/contracts/out/Ringfence.sol/Ringfence.json`, "utf8")).abi;
const erc20 = [{ type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "v", type: "uint256" }], outputs: [{ type: "bool" }] }, { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }];
const tx = async (acct, req) => { const { request } = await pub.simulateContract({ ...req, account: acct }); const h = await W(acct).writeContract({ ...request, type: "legacy" }); const r = await pub.waitForTransactionReceipt({ hash: h }); if (r.status !== "success") throw new Error("reverted " + h); console.log("  ok", req.functionName, h); return r; };
const [treasury, owner, gc, cert, sparks] = ["deployer", "owner", "contractor", "certifier", "sparks"].map(key);
console.log("fund test wallets from treasury");
for (const a of [owner, gc, cert, sparks]) { const h = await W(treasury).sendTransaction({ to: a.address, value: parseEther("0.003"), type: "legacy" }); await pub.waitForTransactionReceipt({ hash: h }); }
await tx(treasury, { address: TUSD8, abi: erc20, functionName: "transfer", args: [owner.address, 30000n] });
console.log("wallet-mode project");
const rc = await tx(owner, { address: RF, abi, functionName: "createProject", args: ["Wallet-mode test", gc.address, cert.address, 10000n, 500, 900n, 600n] });
const pid = rc.logs.map((l) => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics }); } catch { return null; } }).find((d) => d?.eventName === "ProjectCreated").args.projectId;
console.log("  project", pid);
await tx(gc, { address: RF, abi, functionName: "addPackage", args: [pid, 0, sparks.address, 20000n, 500, "Test Sparks"] });
await tx(gc, { address: RF, abi, functionName: "submitCertificate", args: [pid, [{ packageId: 0, gross: 2000n }, { packageId: 1, gross: 8000n }], keccak256(toHex("wallet test"))] });
await tx(cert, { address: RF, abi, functionName: "approveCertificate", args: [pid, 1] });
console.log("client signs only; relay submits");
const nonce = await pub.readContract({ address: RF, abi, functionName: "fundingNonce", args: [pid, 1] });
const validBefore = BigInt(Math.floor(Date.now() / 1000) + 3000);
const sig = await owner.signTypedData({ domain: { name: "tUSD8", version: "2", chainId: 44005, verifyingContract: TUSD8 }, types: { ReceiveWithAuthorization: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] }, primaryType: "ReceiveWithAuthorization", message: { from: owner.address, to: RF, value: 10000n, validAfter: 0n, validBefore, nonce } });
const gasBefore = await pub.getBalance({ address: owner.address });
const res = await fetch(`${BASE}/api/relay/fund`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId: String(pid), certId: "1", validAfter: "0", validBefore: String(validBefore), v: String(parseInt(sig.slice(130, 132), 16)), r: "0x" + sig.slice(2, 66), s: "0x" + sig.slice(66, 130) }) });
console.log("  relay", res.status, JSON.stringify(await res.json()));
const gasAfter = await pub.getBalance({ address: owner.address });
console.log("  client gas spent on payment:", (gasBefore - gasAfter).toString(), "wei");
console.log("  Sparks tUSD8:", (await pub.readContract({ address: TUSD8, abi: erc20, functionName: "balanceOf", args: [sparks.address] })).toString(), "(expect 7600)");
console.log("  replay attempt:", (await (await fetch(`${BASE}/api/relay/fund`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId: String(pid), certId: "1", validAfter: "0", validBefore: String(validBefore), v: String(parseInt(sig.slice(130, 132), 16)), r: "0x" + sig.slice(2, 66), s: "0x" + sig.slice(66, 130) }) })).json()).error);
