import { expect, test } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// TC-PRF-01/02 (NFR-02). Needs `node scripts/make-synthetic-fixtures.mjs --big`.
// Run with BENCH=1. Times are measured from file selection to the Summary.
const here = dirname(fileURLToPath(import.meta.url));
const PRIVATE = join(here, "..", "..", "..", "fixtures-private");
test.skip(!process.env.BENCH, "benchmarks only on demand (BENCH=1)");

const cases = [
  { id: "TC-PRF-01", file: "syn-coffee-15mb.csv", targetMs: 5_000 },
  { id: "TC-PRF-02", file: "syn-big-100.csv", targetMs: 30_000 },
  ...(process.env.MAVEN_DIR
    ? [
        { id: "TC-PRF-01 (MAV-RAW)", file: join(process.env.MAVEN_DIR, "maven_raw.csv"), targetMs: 5_000 },
      ]
    : []),
];

const results: Record<string, unknown>[] = [];

for (const c of cases) {
  test(`${c.id} ${c.file}`, async ({ page }) => {
    test.setTimeout(180_000);
    const path = c.file.includes("/") || c.file.includes("\\") ? c.file : join(PRIVATE, c.file);
    test.skip(!existsSync(path), `missing fixture ${path}`);
    await page.goto("/");
    const t0 = Date.now();
    await page.getByTestId("file-input").setInputFiles(path);
    await expect(page.getByTestId("summary-text")).toBeVisible({ timeout: 170_000 });
    const ms = Date.now() - t0;
    const heap = await page.evaluate(() => (performance as any).memory?.usedJSHeapSize ?? null);
    results.push({ id: c.id, file: c.file, ms, targetMs: c.targetMs, mainHeapBytes: heap });
    console.log(`${c.id}: ${ms} ms (target < ${c.targetMs} ms)`);
    expect(ms).toBeLessThan(c.targetMs);
  });
}

test.afterAll(() => {
  if (!results.length) return;
  mkdirSync(join(here, "..", "test-results"), { recursive: true });
  writeFileSync(join(here, "..", "test-results", "bench.json"), JSON.stringify(results, null, 2));
});
