import { expect, type Page } from "@playwright/test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export const CORE_FIXTURES = join(here, "..", "..", "..", "packages", "core", "test", "fixtures");
export const WEB_FIXTURES = join(here, "fixtures");

export async function upload(page: Page, file: string) {
  await page.goto("/");
  await page.getByTestId("file-input").setInputFiles(file);
}

export async function openCoffee(page: Page) {
  await upload(page, join(CORE_FIXTURES, "syn-coffee.csv"));
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 60_000 });
}

export const engineCalls = (page: Page) => page.evaluate(() => window.__quickEda!.engineCalls());

/** Click the horizontal bar for `label` in a column card (bars are top-down in data order). */
export async function clickBar(page: Page, column: string, index: number, count: number) {
  const card = page.getByTestId(`card-${column}`);
  await card.scrollIntoViewIfNeeded();
  const canvas = card.locator("canvas").first();
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  // grid: top 8, bottom 20 (see barOption)
  const top = 8;
  const plot = box.height - 8 - 20;
  const y = box.y + top + (plot / count) * (index + 0.5);
  await page.mouse.click(box.x + box.width * 0.6, y);
}

export async function filteredRows(page: Page): Promise<string> {
  const el = page.getByTestId("filtered-rows");
  await expect(el).toHaveAttribute("data-pending", "false");
  await expect(el).not.toContainText("…");
  return (await el.textContent()) ?? "";
}
