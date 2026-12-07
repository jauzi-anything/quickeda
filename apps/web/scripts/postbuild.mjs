// After `next build`:
// 1. Compute SHA-256 hashes of every inline <script> and build a strict CSP
//    without 'unsafe-inline' for scripts (TDD 10.1, open question T4).
// 2. Inject the CSP as a <meta> tag (works on any static host) and write it to
//    out/_headers/csp.txt for the Caddy header (frame-ancestors only works there).
// 3. Precompress text assets and WASM to .br and .gz so the web server never
//    compresses on the fly (TDD 11.1).
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "out");

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(out);
const htmlFiles = files.filter((f) => f.endsWith(".html"));

const hashes = new Set();
const inlineScript = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
for (const f of htmlFiles) {
  const html = readFileSync(f, "utf8");
  for (const m of html.matchAll(inlineScript)) {
    if (m[1].length === 0) continue;
    hashes.add(`'sha256-${createHash("sha256").update(m[1], "utf8").digest("base64")}'`);
  }
}

const directives = {
  "default-src": ["'self'"],
  "script-src": ["'self'", "'wasm-unsafe-eval'", ...[...hashes].sort()],
  "worker-src": ["'self'", "blob:"],
  "connect-src": ["'self'"],
  "img-src": ["'self'", "data:", "blob:"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "font-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'none'"],
};
const csp = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`).join("; ");
const headerCsp = `${csp}; frame-ancestors 'none'`;

const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}"/>`;
for (const f of htmlFiles) {
  let html = readFileSync(f, "utf8");
  if (!html.includes('http-equiv="Content-Security-Policy"')) {
    html = html.replace(/<head>/, `<head>${meta}`);
    writeFileSync(f, html);
  }
}
mkdirSync(join(out, "_headers"), { recursive: true });
writeFileSync(join(out, "_headers", "csp.txt"), headerCsp + "\n");
console.log(`CSP: ${hashes.size} inline script hash(es)`);

const compressible = new Set([".html", ".js", ".css", ".wasm", ".json", ".svg", ".txt", ".csv", ".map", ".webmanifest"]);
let count = 0;
for (const f of walk(out)) {
  const ext = extname(f);
  if (!compressible.has(ext) || f.endsWith(".br") || f.endsWith(".gz")) continue;
  const buf = readFileSync(f);
  if (buf.length < 1024) continue;
  writeFileSync(`${f}.br`, brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
  writeFileSync(`${f}.gz`, gzipSync(buf, { level: 9 }));
  count++;
}
console.log(`Precompressed ${count} file(s) to .br and .gz`);
