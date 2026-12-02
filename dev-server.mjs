// Локальный запуск без Vercel CLI: статика + функции из api/.
//   node dev-server.mjs            → http://localhost:3150
//   DATABASE_URL=postgres://... node dev-server.mjs   → с облаком
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = +process.env.PORT || 3150;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) {
      const name = url.pathname.slice(5).replace(/[^a-z0-9-]/gi, "");
      const file = path.join(ROOT, "api", name + ".js");
      await fs.access(file);
      const mod = await import(pathToFileURL(file).href);
      return await mod.default(req, res);
    }
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
    if (!p || p.endsWith(path.sep)) p = path.join(p, "index.html");
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) throw new Error("outside");
    const data = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
  } catch (e) {
    if (!res.headersSent) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Не найдено"); }
  }
}).listen(PORT, () => console.log(`Присед 100: http://localhost:${PORT}`));
