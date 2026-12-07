# ADR-009: CSP with inline-script hashes

- **Status:** Accepted
- **Context:** The Next.js static export puts the React Server Components payload in inline `<script>` tags. The obvious fix is `script-src 'unsafe-inline'`, but that would weaken the main privacy claim: an injected script could send data away. TDD question T4.
- **Decision:** `apps/web/scripts/postbuild.mjs` computes a SHA-256 hash of every inline script in `out/**/*.html`. It then:
  1. adds a `<meta http-equiv="Content-Security-Policy">` tag to each page, so the policy also applies on hosts that send no headers;
  2. writes the full header, including `frame-ancestors 'none'`, to `out/_headers/csp.txt`. `deploy/deploy.sh` puts this into the Caddy site block.
- **Consequences:** `script-src` is limited to `'self'`, `'wasm-unsafe-eval'` and the hashes. Every build can produce new hashes, so the Caddy config is rendered on each deploy. `_headers/` is blocked from public access.
