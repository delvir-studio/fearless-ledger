// Package the built board for Vercel's Build Output API (no build runs on Vercel).
//   npm run build && ACCESS_CODE=... node scripts/bundle-vercel.mjs [outDir]
// The data file is copied into the function only; the static site holds no match data.
// Only a SHA-256 of the access code is written into the bundle.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

const out = resolve(process.argv[2] ?? ".deploy/fearless-ledger");
const code = process.env.ACCESS_CODE ?? "";
if (code.length < 16) {
  console.error("Set ACCESS_CODE (16+ characters) to bundle the judge gate.");
  process.exit(2);
}
const data = resolve("data/derived/scout.json");
if (!existsSync(data) || !existsSync("dist/index.html")) {
  console.error("Run `npm run data` and `npm run build` first.");
  process.exit(2);
}
const root = join(out, ".vercel", "output");
rmSync(root, { recursive: true, force: true });
mkdirSync(join(root, "static"), { recursive: true });
cpSync("dist", join(root, "static"), { recursive: true });

const fn = join(root, "functions", "api", "data.func");
mkdirSync(fn, { recursive: true });
cpSync(data, join(fn, "scout.json"));
const hash = createHash("sha256").update(code).digest("hex");
writeFileSync(
  join(fn, "index.js"),
  `"use strict";
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createHash, timingSafeEqual } = require("node:crypto");
const BODY = readFileSync(join(__dirname, "scout.json"));
const WANT = Buffer.from("${hash}", "hex");
module.exports = (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end('{"error":"method"}');
  }
  const given = createHash("sha256").update(String(req.headers["x-access-code"] || "")).digest();
  if (!timingSafeEqual(given, WANT)) {
    res.statusCode = 401;
    return res.end('{"error":"locked"}');
  }
  res.statusCode = 200;
  res.end(BODY);
};
`,
);
writeFileSync(join(fn, ".vc-config.json"), JSON.stringify({ runtime: "nodejs22.x", handler: "index.js", launcherType: "Nodejs", maxDuration: 10 }, null, 2));

const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const headers = {
  "Content-Security-Policy": csp,
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
};
writeFileSync(
  join(root, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "/(.*)", headers, continue: true },
        { src: "/assets/(.*)", headers: { "Cache-Control": "public, max-age=31536000, immutable" }, continue: true },
        { handle: "filesystem" },
        { src: "/(.*)", status: 404, dest: "/404.html" },
      ],
    },
    null,
    2,
  ),
);
writeFileSync(join(root, "static", "robots.txt"), "User-agent: *\nDisallow: /\n");
console.log(`bundle ready: ${root}`);
