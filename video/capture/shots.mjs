// Captures the board for the demo video: the local build by default, or CAPTURE_BASE=<url>.
//   ACCESS_CODE=<any 16+ characters> npx vite preview
//   CAPTURE_CODE=<the same> node video/capture/shots.mjs video/assets/screens
// Optional second argument: '<[["name","#/hash"],...]>' to capture other pages.
// Without CAPTURE_CODE, the judge code is read from devpost/JUDGE_ACCESS.local.md; it is never written or shown.
// Writes <name>.png (full page, 2x) and boxes.json (CSS-px boxes of key regions per page).
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const out = process.argv[2] || "video/capture/raw";
const PLAN = "#/planner?team=54198&series=3000378&step=";
const FILM = [["scout", "#/scout?team=54198"], ["p0", `${PLAN}0`], ["p1", `${PLAN}1`], ["p1r", `${PLAN}1&reveal=1`],
  ["p2", `${PLAN}2`], ["p3", `${PLAN}3`], ["p4", `${PLAN}4`], ["method", "#/method?team=54198"]];
const pages = process.argv[3] ? JSON.parse(process.argv[3]) : FILM;
mkdirSync(out, { recursive: true });
const code = process.env.CAPTURE_CODE || readFileSync("devpost/JUDGE_ACCESS.local.md", "utf8").match(/FL-[A-Za-z0-9-]+/)[0];
const base = process.env.CAPTURE_BASE || "http://localhost:5179";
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
