# Quick EDA

Drop a CSV or Excel file and get an interactive exploratory data analysis dashboard in seconds. Everything runs in your browser. The file is never uploaded anywhere.

- **Zero install.** No Python, notebook or account.
- **Private.** DuckDB-WASM reads the file inside a Web Worker. The server only hosts static files and has no endpoint that could receive data. A strict Content Security Policy limits `connect-src` to the site itself.
- **Explained.** The dashboard answers three questions: is the data healthy, what needs fixing, and what stands out. Every sentence is built from measured numbers by deterministic templates, not by an LLM.

## Features

| Area | What you get |
|---|---|
| Input | CSV (delimiter, header and BOM detection, Indonesian number format with `;` files) and `.xlsx` with a sheet picker that suggests the most table-like sheet |
| Profiling | Type detection: numeric, categorical, code, datetime, time of day, boolean, text, ID. Statistics per column, all computed in SQL |
| Summary | 2–4 generated sentences, a data health status (good, needs attention, poor), and key findings |
| Quality checklist | Constant columns, high missing share, exact duplicates, **duplicates ignoring ID columns**, stray spaces, skewed distributions, high cardinality, imbalance, redundant columns, key conflicts, gaps in ID sequences |
| Charts | One auto-chosen chart per column, correlation heatmap, scatter plots for the strongest pairs, missing values by column, data preview |
| Crossfilter | Click a bar or drag across a histogram to filter the whole dashboard. Filters show as removable chips |
| Privacy | Email, phone, NIK and person-name columns are detected and masked by default. "Clear session" stops the worker and frees all memory. Nothing is written to `localStorage`, `sessionStorage` or IndexedDB |
| Views | Summary mode for non-technical readers, Analyst mode with every statistic. Insight text in English or Bahasa Indonesia |

## Architecture

```mermaid
flowchart LR
    subgraph VPS["VPS: static files only (Caddy)"]
        WS[HTML, JS, WASM<br/>precompressed, cached forever]
    end
    WS --> UI
    subgraph Browser
        UI[Next.js UI<br/>ECharts, Zustand]
        subgraph Worker["Engine worker (created on first file)"]
            XL[SheetJS + fflate]
            DB[(DuckDB-WASM)]
            CORE["@quick-eda/core<br/>profiler, checks, insights"]
        end
    end
    UI -- "File, filter, type change" --> CORE
    XL --> DB
    CORE -- SQL --> DB
    CORE -- "aggregated, PII-masked JSON" --> UI
```

- **Raw data never reaches the main thread.** The UI only receives aggregates such as statistics, histogram bins and top-N values.
- **Event-driven.** Work happens only after a user action: choosing a file, a sheet or a filter, changing a type, or toggling a view. There is no polling or timer. Stale queries are dropped, and cards that are off screen are recomputed only when they scroll into view. An idle dashboard uses no CPU.
- **`packages/core` is pure TypeScript.** It has no UI or DOM dependency. DuckDB is injected through a one-method `QueryRunner` interface, so the same code runs against DuckDB-WASM in the browser and DuckDB for Node in tests.

```
apps/web/            Next.js static export, engine worker, UI
packages/core/       detection, SQL builders, checks, insight templates, masking
deploy/              Caddy site template and deploy script
docs/                PRD, TDD, test plan, ADRs, design system, progress notes
scripts/             synthetic fixture generator
```

## Run locally

Requirements: Node.js 24 and pnpm 11.

```bash
pnpm install
pnpm dev                                  # http://localhost:3000
pnpm build                                # static export in apps/web/out
pnpm --filter @quick-eda/web serve        # serve out/ with production headers on :4173
```

## Tests

```bash
pnpm test                 # core: unit + integration against real DuckDB
pnpm test:coverage        # with coverage thresholds (80% lines)
pnpm build && pnpm test:e2e                  # Playwright, Chromium
cd apps/web && ALL_BROWSERS=1 npx playwright test   # also Firefox and Edge
```

| Suite | Content |
|---|---|
| Unit | Type rules, code and PII names, natural order of days and months, masking, `buildWhere`, insight and check templates, health status |
| Integration | Full profiler against fixtures with known defects, crossfilter counts, type override, date formats |
| E2E | Upload errors, Excel sheet picker, crossfilter with `'` in values, chips, PII masking, clear session, CSP header, no requests to other origins, no activity while idle, browser caching, Brotli |
| Benchmarks | `node scripts/make-synthetic-fixtures.mjs --big`, then `cd apps/web && BENCH=1 npx playwright test e2e/bench.spec.ts` |

Latest local results (Chromium, Windows laptop):

| Case | Result | Target |
|---|---|---|
| 12 MB CSV, 154k rows: upload to Summary | 4.1 s | < 5 s |
| 100 MB CSV, 2.6M rows: upload to Summary | 17.8 s | < 30 s |
| Core line coverage | ~92% | ≥ 80% |

### Test data

The test plan uses the Maven Roasters coffee shop dataset as an oracle. Its licence for redistribution is unclear, so it is not in this repository. Instead, `scripts/make-synthetic-fixtures.mjs` generates a synthetic coffee shop dataset with planted defects: 25 repeated rows with new IDs, stray spaces, price conflicts and missing IDs. The generator computes the expected values independently.

To run the Maven oracle tests, export `maven_raw.csv` and `maven_full.csv` as described in `docs/TEST-PLAN.md` appendix A. Then run:

```bash
MAVEN_DIR=/path/to/folder pnpm test
```

## Deploy

The VPS runs only Caddy. CI builds the site, then `deploy/deploy.sh` copies `out/` to a new release folder with rsync and renders the Caddy site block, including the CSP header with hashes of the inline scripts. It validates the config and then switches a symlink. See the comments in `deploy/deploy.sh` for the one-time server setup, and `.github/workflows/deploy.yml` for the required secrets.

## Design decisions

The full reasoning is in `docs/TDD.md` and `docs/adr/`. In short:

- DuckDB-WASM rather than a JavaScript data frame: real SQL, built-in statistics, and file handles that avoid copying data into JS.
- Static export on a VPS: no Node.js process, under 50 MB of RAM for the web server, and assets precompressed at build time.
- Template insights rather than an LLM: sentences always match the numbers, can be tested, and need no network.
- CSP with script hashes rather than `'unsafe-inline'`: a post-build step hashes every inline script.

## Known limitations

- File size is limited by browser memory: 200 MB for CSV and 30 MB for `.xlsx`. Excel files grow a lot when unzipped.
- PII detection uses column names and value patterns, so it can miss personal data. Check before you share a screen.
- Share percentages are counted by rows. Quick EDA does not know which column measures business value.
- Old `.xls` files and password-protected workbooks are not supported.

## License

MIT
