/**
 * Runs the attack lab on a project page and prints the contract's answer to each attack.
 *   cd web && node e2e/attack-lab.mjs https://ringfence-ecru.vercel.app 2
 */
import { chromium } from "playwright";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
const [base = "http://localhost:3000", id = "2"] = process.argv.slice(2);
await p.goto(`${base}/app/p/${id}`, { waitUntil: "networkidle" });
await p.waitForTimeout(3000);
await p.getByRole("button", { name: "Run all attacks" }).click();
await p.waitForSelector(".attacks li:nth-child(8).blocked, .attacks li:nth-child(8).allowed", { timeout: 60000 });

console.log(await p.locator(".attacks li").allInnerTexts());
await b.close();
