// Minimal static server for `out/` that mirrors the production Caddy config:
// CSP header, immutable caching, precompressed .br/.gz, correct WASM MIME type.
// Used for local preview and Playwright. Usage: node scripts/serve-static.mjs [port]
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "out");
const port = Number(process.argv[2] ?? process.env.PORT ?? 4173);
const csp = existsSync(join(root, "_headers/csp.txt")) ? readFileSync(join(root, "_headers/csp.txt"), "utf8").trim() : "";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".csv": "text/csv; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function resolve(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/^([/\\])+/, "");
  if (clean.startsWith("..")) return null;
  for (const candidate of [clean, `${clean}.html`, join(clean, "index.html")]) {
    const p = join(root, candidate);
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

createServer((req, res) => {
  const file = resolve(req.url ?? "/");
  if (!file || file.includes("_headers")) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const headers = {
    "Content-Type": types[extname(file)] ?? "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": /[/\\](_next[/\\]static|duckdb)[/\\]/.test(file) ? "public, max-age=31536000, immutable" : "no-cache",
    Vary: "Accept-Encoding",
  };
  if (csp) headers["Content-Security-Policy"] = csp;
  const accept = String(req.headers["accept-encoding"] ?? "");
  let body = file;
  if (accept.includes("br") && existsSync(`${file}.br`)) {
    body = `${file}.br`;
    headers["Content-Encoding"] = "br";
  } else if (accept.includes("gzip") && existsSync(`${file}.gz`)) {
    body = `${file}.gz`;
    headers["Content-Encoding"] = "gzip";
  }
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end();
  createReadStream(body).pipe(res);
}).listen(port, () => console.log(`Serving out/ on http://localhost:${port}`));
