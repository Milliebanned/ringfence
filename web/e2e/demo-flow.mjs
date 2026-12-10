/**
 * End-to-end: drives the guided demo through the real UI, every step a real transaction.
 *   cd web && npx playwright install chromium && node e2e/demo-flow.mjs https://ringfence-ecru.vercel.app
 * Takes ~7 minutes on Aevum (block time + the 2-minute demo defects period). Screenshots go to e2e/shots/.
 */
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://localhost:3000";
import { mkdirSync } from "node:fs";
mkdirSync("e2e/shots", { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
const t0 = Date.now(); const log = (m) => console.log(`[${Math.round((Date.now()-t0)/1000)}s] ${m}`);
p.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await p.goto(base + "/app/demo", { waitUntil: "domcontentloaded", timeout: 90000 });
await p.getByRole("button", { name: "Start a new demo project" }).waitFor({ timeout: 60000 });
// Click once the page is interactive; if the first click landed before hydration, click again.
for (let i = 0; i < 5; i++) {
  await p.getByRole("button", { name: /Start a new demo project|Working/ }).click().catch(() => {});
  const started = await p.waitForSelector("text=/Working|Building your project/", { timeout: 5000 }).then(() => true).catch(() => false);
  if (started) break;
  await p.waitForTimeout(2000);
}
await p.waitForTimeout(20000); await p.screenshot({ path: "e2e/shots/e2e_setup.png" });
await p.waitForURL(/\/app\/p\/\d+/, { timeout: 240000 });
log("project " + p.url());
let lastStep = "";
for (let i = 0; i < 40; i++) {
  await p.waitForSelector(".guide h2", { timeout: 180000 });
  const step = await p.locator(".guide .eyebrow").first().innerText();
  const title = await p.locator(".guide h2").first().innerText();
  if (await p.locator(".guide .chip.good").count()) { log("DONE: " + title); break; }
  const btn = p.getByRole("button", { name: "Do it" });
  if (await btn.count() && await btn.isEnabled()) {
    if (title !== lastStep) log(step + " :: " + title);
    lastStep = title;
    await btn.click();
    await p.waitForFunction(() => !document.querySelector(".guide button.big")?.textContent?.includes("Sending"), null, { timeout: 180000 });
    const err = p.locator(".card.bad[role=alert]");
    if (await err.count()) log("ERROR: " + (await err.innerText()));
    await p.waitForTimeout(3500);
    if (/pays \$46,000/.test(title)) await p.screenshot({ path: "e2e/shots/e2e_paid1.png", fullPage: true });
    if (/goes bust/.test(title)) await p.screenshot({ path: "e2e/shots/e2e_bust.png", fullPage: true });
  } else {
    log("waiting: " + title); await p.waitForTimeout(10000);
  }
}
await p.screenshot({ path: "e2e/shots/e2e_done.png", fullPage: true });
await b.close();
