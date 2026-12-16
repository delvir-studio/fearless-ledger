// Captures the live board for the demo video.
// node video/capture/shots.mjs <outDir> '<[["name","#/hash"],...]>'
// Reads the judge code from devpost/JUDGE_ACCESS.local.md at run time; it is never written or shown.
// Writes <name>.png (full page, 2x) and boxes.json (CSS-px boxes of key regions per page).
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const out = process.argv[2] || "video/capture/raw";
const pages = JSON.parse(process.argv[3] || "[]");
mkdirSync(out, { recursive: true });
const code = readFileSync("devpost/JUDGE_ACCESS.local.md", "utf8").match(/FL-[A-Za-z0-9-]+/)[0];
const base = "https://fearless-ledger.vercel.app";
const SEL = ["header", ".hero", ".lead", ".section-head", ".board", ".board > section", ".stepper button", ".planner-bar",
  ".plan-players", ".plan-players > .block", ".plan-side > .block", ".plan-side button", ".callout", ".callout > div", ".block-section", "main h2", "main h3", "table", "pre", "main p",
  ".brand", ".brand > *", "main select", "main .seg", "main [role=group]", ".lead-pct", ".lead-champ", ".lead-sample", ".lead-note", ".depth", ".ban-row", ".hit"];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: Number(process.env.DSF || 2) });
const page = await ctx.newPage();
await page.goto(base + "/");
await page.waitForSelector("input[type=password]");
await page.fill("input[type=password]", code);
await page.click("button[type=submit]");
await page.waitForSelector("main");
const boxes = {};
for (const [name, hash] of pages) {
  await page.goto(base + "/" + hash);
  await page.waitForSelector("main .block, main article", { timeout: 20000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  boxes[name] = await page.evaluate((sels) => {
    const r = [];
    for (const s of sels) document.querySelectorAll(s).forEach((el, i) => {
      const b = el.getBoundingClientRect();
      r.push({ s, i, x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height), t: (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 50) });
    });
    document.querySelectorAll("main *").forEach((el, i) => {
      const t = (el.textContent || "").trim();
      if (el.children.length === 0 && /^\d+ comfort picks?$/.test(t)) { const b = el.getBoundingClientRect(); r.push({ s: "comfort", i, x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height), t }); }
    });
    return { W: document.documentElement.scrollWidth, H: document.documentElement.scrollHeight, r };
  }, SEL);
}
writeFileSync(`${out}/boxes.json`, JSON.stringify(boxes, null, 1));
await browser.close();
console.log("ok");
