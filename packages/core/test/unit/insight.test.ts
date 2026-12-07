import { describe, expect, it } from "vitest";
import {
  buildSummary,
  buildText,
  CAUSAL_WORDS,
  columnInsights,
  fmtBytes,
  fmtDate,
  fmtInt,
  fmtNum,
  fmtPct,
  missingLevel,
  peakWindow,
  type CheckId,
  type ColumnProfile,
} from "../../src";

function column(p: Partial<ColumnProfile>): ColumnProfile {
  return {
    name: "c",
    index: 0,
    detectedType: "categorical",
    role: "attribute",
    storage: "VARCHAR",
    isPII: false,
    rowCount: 149116,
    missingCount: 0,
    uniqueCount: 3,
    whitespaceCount: 0,
    whitespaceValues: 0,
    ...p,
  };
}

const ROWS = 149116;

const storeLocation = column({
  name: "store_location",
  categorical: {
    uniqueCount: 3,
    total: ROWS,
    otherCount: 0,
    topN: [
      { value: "Hell's Kitchen", count: 50735 },
      { value: "Astoria", count: 50599 },
      { value: "Lower Manhattan", count: 47782 },
    ],
  },
});

const productCategory = column({
  name: "product_category",
  uniqueCount: 9,
  categorical: {
    uniqueCount: 9,
    total: ROWS,
    otherCount: ROWS - 58416 - 45449,
    topN: [
      { value: "Coffee", count: 58416 },
      { value: "Tea", count: 45449 },
    ],
  },
});

const qty = column({
  name: "transaction_qty",
  detectedType: "numeric",
  role: "measure",
  storage: "BIGINT",
  uniqueCount: 6,
  numeric: {
    count: ROWS, min: 1, max: 8, mean: 1.4383, median: 1, std: 0.5425, q1: 1, q3: 2, p90: 2,
    skewness: 0.9, outlierCount: 3, lowerFence: -0.5, upperFence: 3.5, histogram: [], lowCardinality: true,
  },
  categorical: {
    uniqueCount: 6,
    total: ROWS,
    otherCount: 0,
    topN: [
      { value: "1", count: 87159 },
      { value: "2", count: 58642 },
      { value: "3", count: 3279 },
      { value: "4", count: 23 },
      { value: "6", count: 3 },
      { value: "8", count: 10 },
    ],
  },
});

const hours = [0, 0, 0, 0, 0, 0, 4594, 13428, 17654, 17764, 18545, 9766, 8708, 8714, 8933, 8979, 8979, 8745, 7562, 6181, 603, 0, 0, 0];
const time = column({
  name: "transaction_time",
  detectedType: "time",
  storage: "TIME",
  uniqueCount: 25000,
  time: {
    earliest: "06:00:00",
    latest: "20:59:32",
    peakHour: 10,
    byHour: hours.map((count, hour) => ({ hour, count })),
  },
});

const date = column({
  name: "transaction_date",
  detectedType: "datetime",
  storage: "TIMESTAMP",
  uniqueCount: 181,
  datetime: {
    min: "2023-01-01 00:00:00",
    max: "2023-06-30 00:00:00",
    granularity: "month",
    dateOnly: true,
    distinctDays: 181,
    missingPeriods: 0,
    gapGranularity: "day",
    series: [
      { period: "2023-01-01", count: 17314, days: 31 },
      { period: "2023-02-01", count: 16359, days: 28 },
      { period: "2023-03-01", count: 21229, days: 31 },
      { period: "2023-04-01", count: 25335, days: 30 },
      { period: "2023-05-01", count: 33527, days: 31 },
      { period: "2023-06-01", count: 35352, days: 30 },
    ],
  },
});

describe("column insights (FR-29)", () => {
  it("TC-INS-02 store_location uses cat.balanced", () => {
    const [i] = columnInsights(storeLocation, ROWS, "id");
    expect(i.key).toBe("cat.balanced");
    expect(i.text).toBe("3 nilai teratas hampir setara, masing-masing 32,0–34,0%");
  });

  it("TC-INS-03 product_category uses cat.dominant", () => {
    const [i] = columnInsights(productCategory, ROWS, "id");
    expect(i.key).toBe("cat.dominant");
    expect(i.text).toBe("Coffee mendominasi dengan 39,2% baris");
    expect(columnInsights(productCategory, ROWS, "en")[0].text).toBe("Coffee leads with 39.2% of rows");
  });

  it("TC-INS-04 transaction_qty", () => {
    const [i] = columnInsights(qty, ROWS, "id");
    expect(i.key).toBe("num.lowcard");
    expect(i.text).toBe("58,5% baris bernilai 1");
  });

  it("TC-INS-05 trend normalized per day", () => {
    const [i] = columnInsights(date, ROWS, "id");
    expect(i.key).toBe("dt.trend");
    expect(Number(i.params.ratio)).toBeCloseTo(2.11, 2);
    expect(i.text).toBe("Rata-rata baris per hari naik 2,11× dari Jan 2023 ke Jun 2023");
    const all = columnInsights(date, ROWS, "id").map((x) => x.key);
    expect(all).toContain("dt.complete");
  });

  it("TC-INS-06 time peak and 07–10 window", () => {
    expect(peakWindow(time.time!.byHour)).toMatchObject({ a: 7, b: 10, count: 67391 });
    const [i] = columnInsights(time, ROWS, "id");
    expect(i.text).toBe("Puncak pada pukul 10; pukul 07–10 memuat 45,2% baris");
  });

  it("skewed, symmetric, boolean, text, id and sparse insights", () => {
    const skewed = column({
      name: "unit_price",
      detectedType: "numeric",
      numeric: { ...qty.numeric!, lowCardinality: false, skewness: 8.46, p90: 4.75, max: 45 },
    });
    expect(columnInsights(skewed, ROWS)[0].key).toBe("num.skewed");
    const sym = column({ detectedType: "numeric", numeric: { ...qty.numeric!, lowCardinality: false } });
    expect(columnInsights(sym, ROWS)[0].key).toBe("num.symmetric");
    const bool = column({
      detectedType: "boolean",
      boolean: { trueCount: 620, falseCount: 9380, trueLabel: "true", falseLabel: "false" },
    });
    expect(columnInsights(bool, 10000)[0].text).toBe("6.2% of rows are true");
    const text = column({ detectedType: "text", missingCount: 4100, text: { avgLength: 80, maxLength: 300, lengthHistogram: [] } });
    expect(columnInsights(text, 10000)[0].key).toBe("text.sparse");
    const textFull = column({ detectedType: "text", text: { avgLength: 80, maxLength: 300, lengthHistogram: [] } });
    expect(columnInsights(textFull, 10000)[0].key).toBe("text.length");
    expect(columnInsights(column({ detectedType: "id", uniqueCount: 10000 }), 10000)[0].key).toBe("id.unique");
    expect(columnInsights(storeLocation, 0)).toEqual([]);
  });

  it("dt.gaps and cat.many", () => {
    const gaps = column({
      detectedType: "datetime",
      datetime: { ...date.datetime!, missingPeriods: 4, series: date.datetime!.series.slice(0, 2) },
    });
    expect(columnInsights(gaps, ROWS)[0].text).toBe("4 empty days between Jan 1, 2023 and Jun 30, 2023");
    const many = column({
      uniqueCount: 30,
      categorical: {
        uniqueCount: 30,
        total: 100,
        otherCount: 60,
        topN: [
          { value: "a", count: 12 },
          { value: "b", count: 10 },
          { value: "c", count: 6 },
        ],
      },
    });
    expect(columnInsights(many, 100)[0].key).toBe("cat.many");
  });
});

describe("summary (FR-25)", () => {
  const cols = [storeLocation, productCategory, qty, time, date];
  const insights = cols.map((c) => columnInsights(c, ROWS, "id")[0]);

  it("TC-INS-01 mentions rows, columns, period and status", () => {
    const s = buildSummary(
      { rowCount: ROWS, filteredRowCount: ROWS, columns: cols, checks: [], health: "attention", insights },
      "id",
    );
    expect(s.text).toContain("Dataset berisi 149.116 baris dan 5 kolom");
    expect(s.text).toContain("periode 1 Jan 2023 sampai 30 Jun 2023");
    expect(s.text).toContain("Kualitas data perlu perhatian");
    expect(s.text).toContain("Temuan menonjol: transaction_date: Rata-rata baris per hari naik 2,11×");
  });

  it("uses the dataset column count when only some columns were recomputed", () => {
    // Regression: a filtered view recomputes visible columns only; the summary must
    // still report the full column count shown in the KPIs.
    const s = buildSummary(
      { rowCount: ROWS, filteredRowCount: 50735, columnCount: 11, columns: cols.slice(0, 2), checks: [], health: "attention", insights: [] },
      "en",
    );
    expect(s.text).toContain("149,116 rows and 11 columns");
  });

  it("does not call near-unique columns 'nearly even'", () => {
    const email = {
      ...storeLocation,
      name: "email",
      uniqueCount: 200,
      categorical: {
        ...storeLocation.categorical!,
        uniqueCount: 200,
        topN: [
          { value: "a@x.com", count: 1 },
          { value: "b@x.com", count: 1 },
          { value: "c@x.com", count: 1 },
        ],
      },
    };
    const ins = columnInsights({ ...email, rowCount: 200, missingCount: 0 }, 200, "en")[0];
    expect(ins.key).toBe("cat.many");
    expect(ins.score).toBeLessThan(0.4);
  });

  it("TC-FIL-05 mentions the subset when filtered", () => {
    const s = buildSummary(
      { rowCount: ROWS, filteredRowCount: 50735, columns: cols, checks: [], health: "attention", insights },
      "id",
    );
    expect(s.text.startsWith("Menampilkan 50.735 dari 149.116 baris.")).toBe(true);
    const en = buildSummary(
      { rowCount: ROWS, filteredRowCount: 50735, columns: [], checks: [], health: "good", insights: [] },
      "en",
    );
    expect(en.text).toBe(
      "Showing 50,735 of 149,116 rows. The dataset has 149,116 rows and 0 columns. Data quality is good: 0 issues need attention and 0 notes.",
    );
  });

  it("TC-INS-07 every number in the text comes from params", () => {
    for (const ins of insights) {
      const numbers = ins.text.match(/\d+(?:[.,]\d+)*/g) ?? [];
      const rendered = JSON.stringify(ins.params) + ins.text;
      expect(numbers.length).toBeGreaterThan(0);
      for (const n of numbers) expect(rendered).toContain(n);
    }
  });

  it("TC-INS-08 no causal words in any template", () => {
    const keys = [
      "cat.dominant", "cat.balanced", "num.skewed", "num.lowcard", "num.symmetric", "dt.trend", "dt.complete",
      "dt.gaps", "time.peak", "bool.share", "text.sparse", "text.length", "id.unique", "cat.many",
    ];
    const checks: CheckId[] = [
      "constant", "high_missing", "exact_duplicates", "duplicates_excl_id", "whitespace", "skewed",
      "high_cardinality", "imbalanced", "redundant_numeric", "redundant_categorical", "key_conflict", "id_gaps",
    ];
    const p = { top: "X", pct: 10, k: 3, min: 1, max: 2, p90: 1, ratio: 2, first: "a", last: "b", start: "a", end: "b",
      h: 1, a: 1, b: 2, value: "v", avg: 3, unique: 4, column: "c", count: 1, example: "e", values: 1, idColumns: "id",
      skewness: 3, outliers: 1, median: 1, mean: 2, upperFence: 3, r: 0.99, columns: "a, b", kind: "identical",
      key: "k", attr: "a", total: 3, rows: 1, cols: 1, status: "good", attention: 0, info: 0 };
    for (const locale of ["en", "id"] as const) {
      const t = buildText(locale);
      const texts = [
        ...keys.map((k) => t.insight(k, p)),
        ...checks.flatMap((c) => Object.values(t.check(c, "attention", p))),
        ...checks.flatMap((c) => Object.values(t.check(c, "passed", p))),
        t.summary(p),
        t.summary({ ...p, kind: "one_to_one" }),
      ].join(" ").toLowerCase();
      for (const w of CAUSAL_WORDS) expect(texts).not.toContain(w);
      expect(t.insight("unknown", p)).toBe("");
    }
  });
});

describe("formatting", () => {
  it("formats per locale", () => {
    expect(fmtInt(149116, "id")).toBe("149.116");
    expect(fmtInt(149116, "en")).toBe("149,116");
    expect(fmtPct(39.17, "id")).toBe("39,2");
    expect(fmtNum(3.3822, "en")).toBe("3.38");
    expect(fmtNum(0.12345, "en")).toBe("0.1235");
    expect(fmtNum(698812.33, "en")).toBe("698,812");
    expect(fmtNum(NaN, "en")).toBe("–");
    expect(fmtDate("2023-06-30", "id")).toBe("30 Jun 2023");
    expect(fmtDate("2023-05-01", "id")).toBe("1 Mei 2023");
    expect(fmtBytes(500, "en")).toBe("500 B");
    expect(fmtBytes(2048, "en")).toBe("2.0 KB");
    expect(fmtBytes(15.2 * 1024 * 1024, "en")).toBe("15.2 MB");
  });

  it("missing KPI level (FR-27, TC-INS-09)", () => {
    expect(missingLevel(0, 100)).toBe("low");
    expect(missingLevel(3, 100)).toBe("low");
    expect(missingLevel(10, 100)).toBe("medium");
    expect(missingLevel(50, 100)).toBe("high");
  });
});
