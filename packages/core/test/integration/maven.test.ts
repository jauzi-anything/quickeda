// Oracle tests against the real Maven Roasters fixtures (TEST-PLAN section 3).
// The data is not in the repository (PRD Q8). Generate maven_raw.csv and
// maven_full.csv with TEST-PLAN appendix A, then run:
//   MAVEN_DIR=/path/to/fixtures pnpm test
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Profiler, type DatasetProfile } from "../../src";
import { col, nodeRunner } from "../helpers";

const dir = process.env.MAVEN_DIR;
const rawPath = dir ? join(dir, "maven_raw.csv").replace(/\\/g, "/") : "";
const fullPath = dir ? join(dir, "maven_full.csv").replace(/\\/g, "/") : "";
const haveRaw = !!dir && existsSync(rawPath);
const haveFull = !!dir && existsSync(fullPath);

const near = (actual: number, expected: number, tol: number) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol);
const rel = (actual: number, expected: number) => near(actual, expected, Math.abs(expected) * 0.001);

describe.skipIf(!haveRaw)("Maven oracle: MAV-RAW", () => {
  let profile: DatasetProfile;
  let profiler: Profiler;
  let close: () => void;
  beforeAll(async () => {
    const runner = await nodeRunner();
    close = runner.close;
    profiler = new Profiler(runner, "id");
    profile = await profiler.loadCsv(rawPath, { fileName: "maven_raw.csv", fileSizeBytes: 0 });
  }, 120_000);
  afterAll(() => close?.());

  it("TC-STA-01 overview", () => {
    expect(profile.rowCount).toBe(149116);
    expect(profile.columnCount).toBe(11);
    expect(profile.overview.missingCells).toBe(0);
    expect(profile.overview.exactDuplicates).toBe(0);
  });

  it("TC-STA-02 unit_price", () => {
    const n = col(profile, "unit_price").numeric;
    rel(n.min, 0.8);
    rel(n.max, 45);
    rel(n.mean, 3.3822);
    near(n.median, 3.0, 0.01);
    rel(n.std, 2.6587);
    near(n.q1, 2.5, 0.01);
    near(n.q3, 3.75, 0.01);
    near(n.upperFence, 5.625, 0.01);
    expect(n.outlierCount).toBe(4212);
    near(n.skewness, 8.46, 0.05);
  });

  it("TC-STA-04 store_location and product_category", () => {
    const s = Object.fromEntries(col(profile, "store_location").categorical.topN.map((t: any) => [t.value, t.count]));
    expect(s).toEqual({ "Hell's Kitchen": 50735, Astoria: 50599, "Lower Manhattan": 47782 });
    const c = col(profile, "product_category").categorical.topN;
    expect(c[0]).toEqual({ value: "Coffee", count: 58416 });
    expect(c[1]).toEqual({ value: "Tea", count: 45449 });
    expect(col(profile, "product_category").uniqueCount).toBe(9);
    expect(col(profile, "product_detail").uniqueCount).toBe(80);
  });

  it("TC-STA-05 / TC-STA-06 date and time", () => {
    const d = col(profile, "transaction_date").datetime;
    expect(d.distinctDays).toBe(181);
    expect(d.missingPeriods).toBe(0);
    const t = col(profile, "transaction_time").time;
    expect(t.earliest).toBe("06:00:00");
    expect(t.latest).toBe("20:59:32");
    expect(t.peakHour).toBe(10);
    expect(t.byHour[10].count).toBe(18545);
  });

  it("transaction_qty distribution", () => {
    const q = col(profile, "transaction_qty");
    expect(Object.fromEntries(q.categorical.topN.map((t: any) => [t.value, t.count]))).toEqual({
      "1": 87159, "2": 58642, "3": 3279, "4": 23, "6": 3, "8": 10,
    });
    rel(q.numeric.mean, 1.4383);
    rel(q.numeric.std, 0.5425);
  });

  it("TC-DQ-01..05 and TC-DQ-08 quality findings", () => {
    const f = (id: string) => profile.checks.filter((c) => c.id === id && c.status !== "passed");
    expect(f("duplicates_excl_id")[0]).toMatchObject({ value: 398, status: "attention" });
    expect(f("whitespace")[0]).toMatchObject({ value: 1952, status: "attention", columns: ["product_detail"] });
    expect(f("whitespace")[0].params.example).toBe("Scottish Cream Scone ");
    expect(f("key_conflict").find((c) => c.columns[0] === "product_id" && c.columns[1] === "unit_price")?.value).toBe(15);
    expect(f("id_gaps")[0]).toMatchObject({ value: 340, status: "info" });
    expect(f("skewed").map((c) => c.columns[0])).toEqual(["unit_price"]);
    expect(f("high_missing")).toHaveLength(0);
    expect(f("constant")).toHaveLength(0);
    expect(f("high_cardinality")).toHaveLength(0);
    expect(profile.health).toBe("attention");
  });

  it("TC-INS-01..06 insights", () => {
    const s = profile.summary[0].text;
    expect(s).toContain("149.116 baris dan 11 kolom");
    expect(s).toContain("1 Jan 2023 sampai 30 Jun 2023");
    expect(s).toContain("2 hal perlu perhatian");
    expect(col(profile, "store_location").insight.text).toBe("3 nilai teratas hampir setara, masing-masing 32,0–34,0%");
    expect(col(profile, "product_category").insight.text).toBe("Coffee mendominasi dengan 39,2% baris");
    expect(col(profile, "transaction_qty").insight.text).toBe("58,5% baris bernilai 1");
    near(Number(col(profile, "transaction_date").insight.params.ratio), 2.11, 0.01);
    expect(col(profile, "transaction_time").insight.text).toBe("Puncak pada pukul 10; pukul 07–10 memuat 45,2% baris");
  });

  it("TC-FIL-01..03 crossfilter counts", async () => {
    const hk = { column: "store_location", op: "eq" as const, value: "Hell's Kitchen" };
    expect((await profiler.overview({ clauses: [hk] })).rowCount).toBe(50735);
    const coffee = { column: "product_category", op: "eq" as const, value: "Coffee" };
    expect((await profiler.overview({ clauses: [hk, coffee] })).rowCount).toBe(20187);
    const price = { column: "unit_price", op: "between" as const, min: 3, max: 4 };
    expect((await profiler.overview({ clauses: [price] })).rowCount).toBe(80347);
  });
});

describe.skipIf(!haveFull)("Maven oracle: MAV-FULL", () => {
  let profile: DatasetProfile;
  let close: () => void;
  beforeAll(async () => {
    const runner = await nodeRunner();
    close = runner.close;
    profile = await new Profiler(runner, "id").loadCsv(fullPath, { fileName: "maven_full.csv", fileSizeBytes: 0 });
  }, 180_000);
  afterAll(() => close?.());

  it("TC-TYP-01 type accuracy >= 23/25 and all starred columns", () => {
    const expected: Record<string, string> = {
      transaction_id: "id", transaction_date: "datetime", transaction_time: "time", transaction_qty: "numeric",
      store_id: "categorical", store_location: "categorical", product_id: "categorical", unit_price: "numeric",
      product_category: "categorical", product_type: "categorical", product_detail: "categorical", Omzet: "numeric",
      Bulan: "datetime", Hari: "categorical", No_Hari: "numeric", Jam: "numeric", Segmen_Waktu: "categorical",
      Tipe_Hari: "categorical", Produk_Rapi: "categorical", Tanda_Dobel: "categorical", Tanda_Harga_Ganda: "boolean",
      Kategori_Produk: "categorical", Nama_Produk: "categorical", Nama_Toko: "categorical", Minggu_Ke: "numeric",
    };
    const starred = ["transaction_id", "transaction_date", "transaction_time", "transaction_qty", "store_id",
      "product_id", "unit_price", "Omzet", "Bulan", "Hari", "Tanda_Harga_Ganda"];
    const correct = Object.entries(expected).filter(([n, t]) => col(profile, n).detectedType === t).length;
    expect(correct).toBeGreaterThanOrEqual(23);
    for (const n of starred) expect([n, col(profile, n).detectedType]).toEqual([n, expected[n]]);
    expect(col(profile, "store_id").role).toBe("code");
    expect(col(profile, "product_id").role).toBe("code");
    expect(col(profile, "Hari").categorical.naturalOrder).toEqual(["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]);
  });

  it("TC-STA-03 Omzet", () => {
    const n = col(profile, "Omzet").numeric;
    near(n.median, 3.75, 0.01);
    rel(n.max, 360);
    near(n.q1, 3.0, 0.01);
    near(n.q3, 6.0, 0.01);
    near(n.upperFence, 10.5, 0.01);
    expect(n.outlierCount).toBe(3273);
    near(n.skewness, 41.7, 0.05 * 41.7);
  });

  it("TC-STA-07 correlation excludes ID/code columns", () => {
    const cols = profile.correlation!.columns;
    for (const c of ["transaction_id", "store_id", "product_id"]) expect(cols).not.toContain(c);
    const i = cols.indexOf("unit_price");
    const j = cols.indexOf("Omzet");
    near(profile.correlation!.matrix[i][j], 0.686, 0.01);
  });

  it("TC-DQ-06 / TC-DQ-07 redundant columns and imbalance", () => {
    const groups = profile.checks.filter((c) => c.id === "redundant_categorical");
    const together = (a: string, b: string, kind?: string) =>
      groups.some((g) => g.columns.includes(a) && g.columns.includes(b) && (!kind || g.params.kind === kind));
    expect(together("product_category", "Kategori_Produk", "identical")).toBe(true);
    expect(together("store_location", "Nama_Toko", "identical")).toBe(true);
    expect(together("Produk_Rapi", "Nama_Produk", "identical")).toBe(true);
    expect(together("store_id", "store_location")).toBe(true);
    expect(together("product_id", "product_detail")).toBe(true);
    expect(together("Hari", "No_Hari")).toBe(true);
    expect(profile.checks.some((c) => c.id === "imbalanced" && c.columns[0] === "Tanda_Dobel")).toBe(true);
  });

  it("TC-PRV-01 no PII false positives", () => {
    expect(profile.columns.filter((c) => c.isPII).map((c) => c.name)).toEqual([]);
  });
});
