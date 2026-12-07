import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { clickBar, CORE_FIXTURES, openCoffee, upload } from "./helpers";

test("TC-RES-01 landing page loads no DuckDB asset and creates no worker", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(urls.filter((u) => u.includes("/duckdb/"))).toEqual([]);
  expect(await page.evaluate(() => window.__quickEda!.workerAlive())).toBe(false);
});

test("TC-PRV-03 all requests go to our own origin; none after the worker is ready", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await openCoffee(page);
  const afterReady = requests.length;
  await clickBar(page, "store_location", 0, 3);
  await expect(page.getByLabel("Active filters")).toBeVisible();
  await page.waitForTimeout(1000);
  const external = requests.filter((u) => !u.startsWith(origin) && !u.startsWith("blob:") && !u.startsWith("data:"));
  expect(external).toEqual([]);
  expect(requests.slice(afterReady)).toEqual([]);
});

test("TC-PRV-02 PII is detected and masked; reveal toggle shows it", async ({ page }) => {
  await upload(page, join(CORE_FIXTURES, "syn-pii.csv"));
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 60_000 });
  for (const c of ["nama_pelanggan", "email", "no_hp", "nik"]) await expect(page.getByTestId(`card-${c}`)).toContainText("PII");
  await expect(page.getByTestId("card-Nama_Produk")).not.toContainText("PII");

  // Preview table is masked
  await page.locator("#sec-preview").scrollIntoViewIfNeeded();
  const table = page.getByTestId("preview-table");
  await expect(table).toBeVisible();
  const firstRow = await table.locator("tbody tr").first().locator("th, td").allTextContents();
  expect(firstRow[2]).toMatch(/^[a-z]{2}\*\*\*@example\.com$/); // email
  expect(firstRow[3]).toMatch(/^08\d{2}\*+\d{4}$/); // phone
  expect(firstRow[4]).toMatch(/^\d{4}\*{12}$/); // NIK
  expect(firstRow[1]).toMatch(/^[A-Z]\*+$/); // name

  // Top-N in the drawer is masked too
  await page.getByTestId("card-email").getByRole("button", { name: /All stats/ }).click();
  await expect(page.getByRole("dialog").locator("tbody")).not.toContainText(/[a-z]{3,}\.[a-z]+\d*@/);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Show sensitive values" }).click();
  await page.locator("#sec-preview").scrollIntoViewIfNeeded();
  await expect(table.locator("tbody tr").first()).toContainText("@example.com");
  await expect(table.locator("tbody tr").first()).not.toContainText("***");
});

test("TC-PRV-04 clear session stops the worker and leaves no stored data", async ({ page }) => {
  await openCoffee(page);
  const before = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    idb: (await indexedDB.databases()).length,
  }));
  expect(before).toEqual({ local: 0, session: 0, idb: 0 });
  await page.getByTestId("new-file").click();
  await page.getByTestId("clear-session").click();
  await expect(page.getByTestId("dropzone")).toBeVisible();
  const after = await page.evaluate(async () => ({
    alive: window.__quickEda!.workerAlive(),
    local: localStorage.length,
    session: sessionStorage.length,
    idb: (await indexedDB.databases()).length,
  }));
  expect(after).toEqual({ alive: false, local: 0, session: 0, idb: 0 });
});

test("TC-PRV-05 CSP header restricts connect-src to self", async ({ request }) => {
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"];
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("default-src 'self'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(csp).toContain("frame-ancestors 'none'");
});

test("TC-RES-02 idle dashboard: no worker messages, requests or long tasks", async ({ page }) => {
  test.setTimeout(150_000);
  const idleMs = Number(process.env.IDLE_MS ?? 60_000);
  await openCoffee(page);
  await page.waitForTimeout(2000); // let the first render settle
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  const calls = await page.evaluate(() => window.__quickEda!.engineCalls());
  await page.evaluate(() => {
    (window as any).__longTasks = 0;
    new PerformanceObserver((list) => ((window as any).__longTasks += list.getEntries().length)).observe({ type: "longtask" });
  });
  await page.waitForTimeout(idleMs);
  const result = await page.evaluate(() => ({ calls: window.__quickEda!.engineCalls(), longTasks: (window as any).__longTasks }));
  expect(result.calls).toBe(calls);
  expect(result.longTasks).toBe(0);
  expect(requests).toEqual([]);
});

test("TC-RES-06 second visit serves static assets from the browser cache", async ({ page }) => {
  await openCoffee(page);
  await page.reload();
  await page.getByRole("button", { name: /Coffee shop sales/ }).click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 60_000 });
  const transfers = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((e) => e as PerformanceResourceTiming)
      .filter((e) => e.name.includes("/_next/static/") && e.name.endsWith(".js"))
      .map((e) => e.transferSize),
  );
  expect(transfers.length).toBeGreaterThan(0);
  expect(transfers.every((t) => t === 0)).toBe(true);
});

test("TC-RES-08 precompressed Brotli and WASM content type", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const js = html.match(/\/_next\/static\/chunks\/[^"]+\.js/)![0];
  const r = await request.get(js, { headers: { "Accept-Encoding": "br" } });
  expect(r.headers()["content-encoding"]).toBe("br");
  expect(r.headers()["cache-control"]).toContain("immutable");
  const wasm = await request.get(`/duckdb/${(await import("../lib/duckdb-version")).DUCKDB_VERSION}/duckdb-eh.wasm`, {
    headers: { "Accept-Encoding": "br" },
  });
  expect(wasm.headers()["content-type"]).toBe("application/wasm");
  expect(wasm.headers()["content-encoding"]).toBe("br");
});
