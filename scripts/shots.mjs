// Screenshot helper for design self-review: node scripts/shots.mjs <baseUrl> <outDir> [code]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const [base = "http://localhost:5178", out = "docs/design/shots", code = ""] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pages = [
  ["scout", "#/scout?team=54198"],
  ["planner", "#/planner?team=54198&series=3000378&step=4"],
  ["planner-g2-reveal", "#/planner?team=54198&series=3000378&step=1&reveal=1"],
  ["planner-manual", "#/planner?team=340&series=none&step=0"],
  ["method", "#/method?team=54198"],
];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const errors = [];
for (const [w, hgt] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${w}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${w}: ${e.message}`));
  await page.goto(base + "/404-check");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/404-${w}.png`, fullPage: true });
  if (code) {
    await page.goto(base + "/");
    await page.waitForSelector("input[type=password]");
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/gate-${w}.png`, fullPage: true });
    await page.fill("input[type=password]", code);
    await page.click("button[type=submit]");
    await page.waitForSelector("main");
  }
  for (const [name, hash] of pages) {
    await page.goto(base + "/" + hash);
    await page.waitForSelector("main .block, main article", { timeout: 15000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");
