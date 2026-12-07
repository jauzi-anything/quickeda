import { test } from "@playwright/test";

// Visual review helper, not an assertion test. Run with SHOTS=1.
test.skip(!process.env.SHOTS, "screenshots only on demand");

test("screenshots", async ({ page }) => {
  const dir = process.env.SHOTS_DIR ?? "test-results/shots";
  await page.goto("/");
  await page.screenshot({ path: `${dir}/landing.png`, fullPage: true });
  await page.getByRole("button", { name: /Coffee shop sales/ }).click();
  await page.getByTestId("dashboard").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/dashboard-top.png` });
  for (const name of ["store_location", "unit_price", "product_detail"]) {
    await page.getByTestId(`card-${name}`).scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${dir}/card-${name}.png` });
  }
  await page.locator("#sec-relationships").scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/relationships.png` });
  // Crossfilter on a store
  await page.getByTestId("card-store_location").scrollIntoViewIfNeeded();
  const canvas = page.getByTestId("card-store_location").locator("canvas").first();
  const box = await canvas.boundingBox();
  if (box) await page.mouse.click(box.x + 200, box.y + 30);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${dir}/filtered.png` });
  await page.getByRole("button", { name: "All stats →" }).nth(7).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/drawer.png` });
});
