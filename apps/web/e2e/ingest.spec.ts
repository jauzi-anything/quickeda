import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CORE_FIXTURES, openCoffee, upload, WEB_FIXTURES } from "./helpers";

test("TC-ING-01 upload CSV -> dashboard with rows and columns", async ({ page }) => {
  await openCoffee(page);
  await expect(page.getByTestId("file-name")).toContainText("syn-coffee.csv");
  await expect(page.getByTestId("kpi-rows")).toContainText("17,162");
  await expect(page.getByText("17,162 rows × 11 cols")).toBeVisible();
});

for (const [file, text] of [
  ["syn-empty.csv", "The file is empty."],
  ["syn-headeronly.csv", "only contains a header row"],
  ["syn-ragged.csv", "different number of columns"],
] as const) {
  test(`TC-ING-04 specific error for ${file}`, async ({ page }) => {
    await upload(page, join(CORE_FIXTURES, file));
    const alert = page.getByTestId("error-alert");
    await expect(alert).toContainText(text);
    // The app still works afterwards.
    await expect(page.getByTestId("dropzone")).toBeVisible();
  });
}

test("TC-ING-05/06/07 Excel sheet picker, wrong sheet, then data sheet", async ({ page }) => {
  const expected = JSON.parse(readFileSync(join(WEB_FIXTURES, "syn-workbook.expected.json"), "utf8"));
  await upload(page, join(WEB_FIXTURES, "syn-workbook.xlsx"));
  const radios = page.getByRole("radiogroup", { name: "Sheets" }).locator("li");
  await expect(radios.first()).toContainText("Transactions");
  await expect(radios.first()).toContainText("table: Penjualan");
  await expect(radios.first()).toContainText("Suggested");
  await expect(page.locator("li", { hasText: "UK2_EDA" })).toContainText("Probably not a data table");

  // TC-ING-07: choosing the report sheet returns to the picker with a message.
  await page.locator("li", { hasText: "UK2_EDA" }).getByRole("radio").check();
  await page.getByRole("button", { name: "Analyze sheet" }).click();
  await expect(page.getByTestId("sheet-error")).toContainText("does not look like a data table");

  // TC-ING-06
  await page.locator("li", { hasText: "Transactions" }).getByRole("radio").check();
  await page.getByRole("button", { name: "Analyze sheet" }).click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(`${expected.rows.toLocaleString("en-US")} rows × ${expected.columns} cols`)).toBeVisible();
  await expect(page.getByTestId("file-name")).toContainText("Transactions");
  // Dates are dates (not serial numbers), times are times, formulas use cached values.
  await expect(page.getByTestId("card-transaction_date")).toContainText("Date");
  await expect(page.getByTestId("card-transaction_time")).toContainText("Time");
  await expect(page.getByTestId("card-Omzet")).toContainText("Numeric");
  await expect(page.getByTestId("card-Tanda_Harga_Ganda")).toContainText("Boolean");
  await expect(page.getByTestId("kpi-rows")).toContainText("2023-01-01");
});

test("TC-TYP-03 natural order for Indonesian day names", async ({ page }) => {
  await upload(page, join(WEB_FIXTURES, "syn-workbook.xlsx"));
  await page.getByRole("button", { name: "Analyze sheet" }).click();
  await expect(page.getByTestId("dashboard")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("card-Hari").getByRole("button", { name: "All stats →" }).click();
  const values = await page.getByRole("dialog").locator("tbody tr td:first-child").allTextContents();
  expect(values).toEqual(["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]);
});

test("rejects unsupported and too-large files before processing", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("file-input").setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await expect(page.getByTestId("error-alert")).toContainText("Only CSV and Excel");
  await page.getByTestId("file-input").setInputFiles({ name: "old.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]) });
  await expect(page.getByTestId("error-alert")).toContainText(".xls");
});
