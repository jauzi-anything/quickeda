// Integration test against SYN-COFFEE, whose ground truth is computed by the
// generator independently of Quick EDA (scripts/make-synthetic-fixtures.mjs).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chartKindFor, type DatasetProfile, type Profiler } from "../../src";
import { col, expected, profileCsv } from "../helpers";

const truth = expected("syn-coffee.expected.json");
let profile: DatasetProfile;
let profiler: Profiler;
let close: () => void;

beforeAll(async () => {
  const r = await profileCsv("syn-coffee.csv", "id");
  profile = r.profile;
  profiler = r.profiler;
  close = () => r.runner.close();
});
afterAll(() => close?.());

describe("SYN-COFFEE profile", () => {
  it("overview", () => {
    expect(profile.rowCount).toBe(truth.rowCount);
    expect(profile.columnCount).toBe(11);
    expect(profile.overview.missingCells).toBe(0);
    expect(profile.overview.exactDuplicates).toBe(0);
  });

  it("types and roles", () => {
    const t = Object.fromEntries(profile.columns.map((c) => [c.name, [c.detectedType, c.role]]));
    expect(t).toEqual({
      transaction_id: ["id", "id"],
      transaction_date: ["datetime", "attribute"],
      transaction_time: ["time", "attribute"],
      transaction_qty: ["numeric", "measure"],
      store_id: ["categorical", "code"],
      store_location: ["categorical", "attribute"],
      product_id: ["categorical", "code"],
      unit_price: ["numeric", "measure"],
      product_category: ["categorical", "attribute"],
      product_type: ["categorical", "attribute"],
      product_detail: ["categorical", "attribute"],
    });
    expect(col(profile, "transaction_date").datetime.dateOnly).toBe(true);
    expect(col(profile, "transaction_qty").numeric.lowCardinality).toBe(true);
    expect(chartKindFor(col(profile, "transaction_qty"))).toBe("bar");
    expect(col(profile, "store_id").numeric).toBeUndefined();
    expect(profile.columns.some((c) => c.isPII)).toBe(false);
  });

  it("categorical frequencies, with apostrophes intact", () => {
    const store = col(profile, "store_location").categorical;
    const counts = Object.fromEntries(store.topN.map((t: any) => [t.value, t.count]));
    expect(counts).toEqual(truth.byStore);
    const cat = col(profile, "product_category").categorical;
    expect(Object.fromEntries(cat.topN.map((t: any) => [t.value, t.count]))).toEqual(truth.byCategory);
    expect(col(profile, "product_detail").uniqueCount).toBe(truth.productDetailUnique);
    const qty = col(profile, "transaction_qty").categorical;
    expect(qty.topN.map((t: any) => t.value)).toEqual(Object.keys(truth.byQty));
  });

  it("datetime and time", () => {
    const d = col(profile, "transaction_date").datetime;
    expect(d.distinctDays).toBe(truth.distinctDates);
    expect(d.missingPeriods).toBe(0);
    expect(d.granularity).toBe("month");
    expect(Object.fromEntries(d.series.map((s: any) => [s.period.slice(0, 7), s.count]))).toEqual(truth.byMonth);
    expect(d.series.map((s: any) => s.days)).toEqual([31, 28, 31, 30, 31, 30]);
    const t = col(profile, "transaction_time").time;
    const byHour = Object.fromEntries(t.byHour.filter((h: any) => h.count > 0).map((h: any) => [String(h.hour), h.count]));
    expect(byHour).toEqual(truth.byHour);
    expect(col(profile, "transaction_date").insight.key).toBe("dt.trend");
    expect(col(profile, "transaction_time").insight.key).toBe("time.peak");
  });

  it("quality checks match planted defects", () => {
    const find = (id: string) => profile.checks.filter((c) => c.id === id && c.status !== "passed");
    expect(find("duplicates_excl_id")[0].value).toBe(truth.duplicatesExclId);
    const ws = find("whitespace");
    expect(ws).toHaveLength(1);
    expect(ws[0].columns).toEqual(["product_detail"]);
    expect(ws[0].value).toBe(truth.whitespaceRows);
    expect(ws[0].params.values).toBe(truth.whitespaceValues);
    const kc = find("key_conflict");
    expect(kc.map((c) => [c.columns[0], c.columns[1], c.value])).toContainEqual(["product_id", "unit_price", truth.keyConflicts]);
    expect(find("id_gaps")[0].value).toBe(truth.idGaps);
    expect(find("high_cardinality")).toHaveLength(0);
    expect(find("constant")).toHaveLength(0);
    expect(find("high_missing")).toHaveLength(0);
    const groups = find("redundant_categorical").map((c) => c.columns);
    expect(groups).toContainEqual(["store_id", "store_location"]);
    expect(profile.health).toBe("attention");
  });

  it("correlation excludes ID and code columns (FR-13)", () => {
    expect(profile.correlation?.columns).toEqual(["transaction_qty", "unit_price"]);
  });

  it("summary in Indonesian", () => {
    const s = profile.summary[0].text;
    expect(s).toContain(`Dataset berisi 17.162 baris dan 11 kolom, periode 1 Jan 2023 sampai 30 Jun 2023.`);
    expect(s).toContain("Kualitas data perlu perhatian: 2 hal perlu perhatian");
  });
});

describe("SYN-COFFEE crossfilter (FR-19)", () => {
  it("TC-FIL-01 value with an apostrophe", async () => {
    const filter = { clauses: [{ column: "store_location", op: "eq" as const, value: "O'Connor Square" }] };
    const ov = await profiler.overview(filter);
    expect(ov.rowCount).toBe(truth.filterStoreApostrophe);
    const [store, cat] = await profiler.columnStats(["store_location", "product_category"], filter);
    // The filtered column keeps its full distribution; others show the subset.
    expect(store.categorical!.total).toBe(truth.rowCount);
    expect(cat.categorical!.total).toBe(truth.filterStoreApostrophe);
  });

  it("TC-FIL-03 numeric range", async () => {
    const filter = { clauses: [{ column: "unit_price", op: "between" as const, min: 3, max: 4 }] };
    expect((await profiler.overview(filter)).rowCount).toBe(truth.filterPrice3to4);
    const [price] = await profiler.columnStats(["unit_price"], filter);
    // Fixed bins: histogram bin edges equal the unfiltered ones.
    expect(price.numeric!.histogram.map((b) => b.binStart)).toEqual(
      col(profile, "unit_price").numeric.histogram.map((b: any) => b.binStart),
    );
  });

  it("hour filter and boolean-free combination", async () => {
    const filter = { clauses: [{ column: "transaction_time", op: "eq" as const, value: 10, part: "hour" as const }] };
    expect((await profiler.overview(filter)).rowCount).toBe(truth.byHour["10"]);
  });

  it("TC-RES-03 stale requests are cancelled", async () => {
    let current = false;
    const err = await profiler
      .columnStats(["store_location"], undefined, { isCurrent: () => current })
      .catch((e) => e);
    expect(err?.name).toBe("CancelledError");
    current = true;
  });

  it("TC-TYP-04 type override recomputes only that column", async () => {
    const before = profiler.queryCount;
    const store = await profiler.overrideType("store_id", "numeric");
    const used = profiler.queryCount - before;
    expect(store?.numeric?.mean).toBeGreaterThan(0);
    expect(store?.overrideType).toBe("numeric");
    expect(used).toBeLessThan(12);
    const back = await profiler.overrideType("store_id", "categorical");
    expect(back?.numeric).toBeUndefined();
    expect(back?.categorical?.topN.length).toBe(3);
  });

  it("preview and scatter", async () => {
    const p = await profiler.preview(undefined, 3);
    expect(p.rows).toHaveLength(3);
    expect(p.columns).toHaveLength(11);
    const pts = await profiler.scatter("transaction_qty", "unit_price", undefined);
    expect(pts.length).toBeLessThanOrEqual(5000);
    expect(pts.length).toBeGreaterThan(0);
  });

  it("relocalize changes text without queries", () => {
    const before = profiler.queryCount;
    const en = profiler.relocalize("en")!;
    expect(profiler.queryCount).toBe(before);
    expect(en.summary[0].text).toContain("The dataset has 17,162 rows");
    profiler.relocalize("id");
  });
});
