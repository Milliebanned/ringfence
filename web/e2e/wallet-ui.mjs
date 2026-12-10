/**
 * Wallet-mode UI end to end: a headless browser with an injected test wallet (EIP-1193) signed by TEST keys,
 * connecting through the real "Connect Wallet" button and clicking the real buttons and forms as each party.
 *   node e2e/wallet-ui.mjs <dir with .secrets/{owner,contractor,certifier,sparks}.txt> <projectId> [base-url]
 * The project must be a wallet-mode project where those wallets are client, contractor, certifier and a tier-1 payee.
 */
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const [root, projectId, base = "http://localhost:3000"] = process.argv.slice(2);
const RPC = "https://rpc-test.qday.info";
const chain = { id: 44005, name: "Aevum", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const transport = http(RPC, { retryCount: 5 });
const pub = createPublicClient({ chain, transport });
const acct = (n) => privateKeyToAccount(readFileSync(`${root}/.secrets/${n}.txt`, "utf8").trim().split(" ")[1]);
mkdirSync("e2e/shots", { recursive: true });
const t0 = Date.now();
const log = (m) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);

const browser = await chromium.launch();

async function asParty(name, fn) {
  const account = acct(name);
  const wallet = createWalletClient({ account, chain, transport });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
  await page.exposeFunction("__wallet", async (method, params) => {
    switch (method) {
      case "eth_requestAccounts":
      case "eth_accounts":
        return [account.address];
      case "eth_chainId":
        return "0xabe5";
      case "net_version":
        return "44005";
      case "wallet_switchEthereumChain":
      case "wallet_addEthereumChain":
        return null;
      case "eth_sendTransaction": {
        const tx = params[0];
        const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n, gas: tx.gas ? BigInt(tx.gas) : undefined, type: "legacy" });
        return hash;
      }
      case "eth_signTypedData_v4": {
        const td = JSON.parse(params[1]);
        const { EIP712Domain, ...types } = td.types;
        return account.signTypedData({ domain: td.domain, types, primaryType: td.primaryType, message: td.message });
      }
      default:
        return pub.request({ method, params });
    }
  });
  await page.addInitScript(() => {
    const listeners = {};
    window.ethereum = {
      isMetaMask: true,
      request: ({ method, params }) => window.__wallet(method, params ?? []),
      on: (e, f) => ((listeners[e] ??= []).push(f)),
      removeListener: () => {},
    };
  });
  await page.goto(`${base}/app/p/${projectId}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForSelector("h1", { timeout: 60000 });
  const connected = await page.waitForSelector("text=Your actions", { timeout: 15000 }).then(() => true).catch(() => false);
  if (!connected) {
    await page.getByRole("button", { name: /Connect Wallet/i }).first().click();
    await page.getByText(/Browser wallet|Injected|MetaMask/i).first().click();
    await page.waitForSelector("text=Your actions", { timeout: 30000 });
  }
  log(`${name} connected as ${account.address.slice(0, 8)}…`);
  try {
    await fn(page);
  } finally {
    await ctx.close();
  }
}

async function click(page, label) {
  const b = page.getByRole("button", { name: label }).first();
  await b.waitFor({ timeout: 60000 });
  await b.click();
  await page.waitForFunction(() => ![...document.querySelectorAll("button")].some((x) => x.textContent?.includes("Confirm in wallet")), null, { timeout: 120000 });
  const err = page.locator(".card.bad[role=alert]");
  if (await err.count()) throw new Error(`${label}: ${await err.innerText()}`);
  log(`  ✓ ${label}`);
  await page.waitForTimeout(4000);
}

async function submitFromManage(page) {
  await page.goto(`${base}/app/p/${projectId}/manage`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Submit a payment certificate", { timeout: 30000 });
  const inputs = page.locator("form.form").last().locator("input");
  await inputs.nth(0).fill("0.0005");
  await inputs.nth(1).fill("0.001");
  await page.getByRole("button", { name: "Submit certificate" }).click();
  await page.waitForSelector("text=Certificate submitted", { timeout: 120000 });
  log("  ✓ submitted a certificate from Manage");
  await page.goto(`${base}/app/p/${projectId}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4000);
}

await asParty("contractor", async (p) => {
  await submitFromManage(p);
  await click(p, /^Withdraw #\d+/);
  await submitFromManage(p);
});
await asParty("certifier", async (p) => {
  await click(p, /^Reject #\d+/);
  await click(p, "Certify practical completion");
});
await asParty("owner", async (p) => {
  const form = p.locator("form.wallet-form").first();
  await form.waitFor({ timeout: 60000 });
  await form.locator("input").nth(0).fill("0.0002");
  await form.locator("input").nth(1).fill("Socket circuit on level 2 fails test");
  await click(p, "Raise claim");
  await p.screenshot({ path: "e2e/shots/wallet_owner.png", fullPage: true });
});
await asParty("sparks", async (p) => {
  await click(p, /^Dispute claim #\d+/);
});
await asParty("certifier", async (p) => {
  await click(p, /^Award half on #\d+/);
});
await asParty("owner", async (p) => {
  await p.locator('input[aria-label="New contractor"]').fill("0x000000000000000000000000000000000000bEEF");
  await click(p, "Appoint step-in contractor");
  await p.screenshot({ path: "e2e/shots/wallet_done.png", fullPage: true });
});
log("WALLET UI DONE");
await browser.close();
