import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

// Local stand-in for the hosted /api/data function. Serves the gitignored build output.
// Set ACCESS_CODE to exercise the judge gate locally; unset, the local board is open.
function localData(): Plugin {
  const file = resolve(__dirname, process.env.SCOUT_FILE ?? "data/derived/scout.json");
  const code = process.env.ACCESS_CODE ?? "";
  const handler = async (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) => {
    if (!req.url?.startsWith("/api/data")) return next();
    res.setHeader("Cache-Control", "no-store");
    if (code) {
      const given = Buffer.from(String(req.headers["x-access-code"] ?? ""));
      const want = Buffer.from(code);
      if (given.length !== want.length || !timingSafeEqual(given, want)) {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "locked" }));
        return;
      }
    }
    try {
      const body = await readFile(file);
      res.setHeader("Content-Type", "application/json");
      res.end(body);
    } catch {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: "not_built" }));
    }
  };
  return {
    name: "local-data",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  root: "web",
  publicDir: "public",
  build: { outDir: "../dist", emptyOutDir: true, sourcemap: false },
  plugins: [localData()],
  server: { port: 5178, strictPort: true },
  preview: { port: 5179, strictPort: true },
});
