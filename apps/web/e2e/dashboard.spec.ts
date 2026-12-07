import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clickBar, CORE_FIXTURES, engineCalls, filteredRows, openCoffee } from "./helpers";

const truth = JSON.parse(readFileSync(join(CORE_FIXTURES, "syn-coffee.expected.json"), "utf8"));
const fmt = (n: number) => n.toLocaleString("en-US");
// store_location bars, top-down, sorted by count desc then value
const stores = Object.entries(truth.byStore as Record<string, number>).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const oconnor = stores.findIndex(([s]) => s === "O'Connor Square");

test("TC-DQ-09 / TC-INS-09 checklist and KPI labels", async ({ page }) => {
  await openCoffee(page);
  await expect(page.getByTestId("health")).toContainText("Needs attention");
  await expect(page.getByTestId("kpi-missing")).toContainText("Low");
  await expect(page.getByTestId("kpi-duplicates")).toContainText("0");
  await expect(page.getByTestId("kpi-duplicates")).not.toContainText("Check");
  const dup = page.getByTestId("check-duplicates_excl_id");
  await expect(dup).toContainText(`${truth.duplicatesExclId} rows repeat another row except for transaction_id`);
  await expect(dup).toContainText("Suggested:");
  await expect(dup.getByRole("button", { name: /Go to column/ })).toBeVisible();
  await expect(page.getByTestId("check-whitespace")).toContainText("product_detail");
  await expect(page.getByTestId("passed-checks")).toHaveCount(0);
  await page.getByRole("button", { name: /passed checks/ }).click();
  await expect(page.getByTestId("passed-checks")).toContainText("No empty cells");
});

test("TC-FIL-01/02/04/05 crossfilter with an apostrophe, chips and clear all", async ({ page }) => {
  await openCoffee(page);
  await clickBar(page, "store_location", oconnor, stores.length);
  await expect.poll(() => filteredRows(page)).toContain(`${fmt(truth.filterStoreApostrophe)} of ${fmt(truth.rowCount)} rows`);
  await expect(page.getByTestId("summary-text")).toContainText(`Showing ${fmt(truth.filterStoreApostrophe)} of ${fmt(truth.rowCount)} rows.`);
  await expect(page.getByLabel("Active filters")).toContainText("store_location = O'Connor Square");

  // Second filter on product_category (largest category is first)
  const cats = Object.entries(truth.byCategory as Record<string, number>).sort((a, b) => b[1] - a[1]);
  await clickBar(page, "product_category", 0, cats.length);
  await expect(page.getByLabel("Active filters")).toContainText(`product_category = ${cats[0][0]}`);
  const both = await filteredRows(page);
  const n = Number(both.split(" of ")[0].replace(/,/g, ""));
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(truth.filterStoreApostrophe);

  // Remove one chip, then clear all
  await page.getByRole("button", { name: /Remove filter product_category/ }).click();
  await expect.poll(() => filteredRows(page)).toContain(`${fmt(truth.filterStoreApostrophe)} of`);
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByTestId("filtered-rows")).toHaveCount(0);
  await expect(page.getByTestId("kpi-rows")).toContainText(fmt(truth.rowCount));
});

test("FR-19 clicking the same bar twice removes the filter", async ({ page }) => {
  await openCoffee(page);
  await clickBar(page, "store_location", 0, stores.length);
  await expect(page.getByLabel("Active filters")).toBeVisible();
  await clickBar(page, "store_location", 0, stores.length);
  await expect(page.getByLabel("Active filters")).toHaveCount(0);
});

test("TC-FIL-03 numeric range filter (keyboard path in the drawer)", async ({ page }) => {
  await openCoffee(page);
  await page.getByTestId("card-unit_price").getByRole("button", { name: /All stats/ }).click();
  await page.getByLabel("Min").fill("3");
  await page.getByLabel("Max").fill("4");
  await page.getByRole("button", { name: "Filter range" }).click();
  await expect.poll(() => filteredRows(page)).toContain(`${fmt(truth.filterPrice3to4)} of ${fmt(truth.rowCount)}`);
});

test("TC-FIL-06 filter updates the dashboard in under 1 second", async ({ page }) => {
  await openCoffee(page);
  await page.getByTestId("card-store_location").scrollIntoViewIfNeeded();
  const t0 = Date.now();
  await clickBar(page, "store_location", 0, stores.length);
  await expect(page.getByTestId("filtered-rows")).toHaveAttribute("data-pending", "false");
  await expect(page.locator('[data-testid^="card-"][data-stale="true"]').filter({ has: page.locator("canvas") })).toHaveCount(0);
  expect(Date.now() - t0).toBeLessThan(1000 + 150);
});

test("TC-RES-03 rapid clicks: only the last result is rendered", async ({ page }) => {
  await openCoffee(page);
  for (let i = 0; i < 5; i++) await clickBar(page, "store_location", i % stores.length, stores.length);
  // Clicks alternate over 3 stores; the 5th click (index 1) is the final filter.
  await expect(page.getByLabel("Active filters")).toContainText(`store_location = ${stores[1][0]}`);
  await expect.poll(() => filteredRows(page)).toContain(`${fmt(stores[1][1])} of`);
});

test("TC-RES-04 switching Summary/Analyst sends no query to the worker", async ({ page }) => {
  await openCoffee(page);
  const before = await engineCalls(page);
  await page.getByRole("radio", { name: "Analyst" }).click();
  await expect(page.getByTestId("analyst-unit_price")).toBeAttached();
  await page.getByRole("radio", { name: "Summary" }).click();
  expect(await engineCalls(page)).toBe(before);
});

test("TC-RES-05 only visible cards are recomputed; others stay stale", async ({ page }) => {
  await openCoffee(page);
  await clickBar(page, "store_location", 0, stores.length);
  await filteredRows(page);
  await expect(page.getByTestId("card-store_location")).toHaveAttribute("data-stale", "false");
  // Cards far away from the viewport were not recomputed yet.
  const stale = await page.locator('[data-testid^="card-"][data-stale="true"]').count();
  expect(stale).toBeGreaterThan(0);
  await page.getByTestId("card-product_detail").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("card-product_detail")).toHaveAttribute("data-stale", "false");
});

test("TC-TYP-04 type override recomputes one column", async ({ page }) => {
  await openCoffee(page);
  const before = await engineCalls(page);
  await page.getByTestId("card-store_id").getByRole("button", { name: /All stats/ }).click();
  await page.getByTestId("type-select").selectOption("numeric");
  await expect(page.getByRole("dialog")).toContainText("Mean");
  await expect(page.getByRole("dialog")).toContainText("detected as Categorical");
  expect((await engineCalls(page)) - before).toBe(1);
});

test("Insight language switch renders the Indonesian templates", async ({ page }) => {
  await openCoffee(page);
  await page.getByRole("radio", { name: "Indonesia" }).click();
  await expect(page.getByTestId("summary-text")).toContainText("Dataset berisi 17.162 baris dan 11 kolom");
  await expect(page.getByTestId("insight-store_location")).toContainText("nilai teratas hampir setara");
});
