import { describe, expect, it } from "vitest";
import { barData, chartKindFor, chartSpecFor, maskColumn, maskRows, topCorrelatedPairs, type ColumnProfile } from "../../src";

function column(p: Partial<ColumnProfile>): ColumnProfile {
  return {
    name: "c", index: 0, detectedType: "categorical", role: "attribute", storage: "VARCHAR", isPII: false,
    rowCount: 10, missingCount: 0, uniqueCount: 3, whitespaceCount: 0, whitespaceValues: 0, ...p,
  };
}
const numeric = {
  count: 10, min: 0, max: 1, mean: 0.5, median: 0.5, std: 0.1, q1: 0.25, q3: 0.75, p90: 0.9, skewness: 0,
  outlierCount: 0, lowerFence: 0, upperFence: 1, histogram: [{ binStart: 0, binEnd: 1, count: 10 }], lowCardinality: false,
};

describe("chart rules (TDD 8.5)", () => {
  it("picks a chart per type", () => {
    expect(chartKindFor(column({ detectedType: "numeric", numeric }))).toBe("histogram");
    expect(chartKindFor(column({ detectedType: "numeric", numeric: { ...numeric, lowCardinality: true } }))).toBe("bar");
    expect(chartKindFor(column({ detectedType: "categorical" }))).toBe("bar");
    expect(chartKindFor(column({ detectedType: "boolean" }))).toBe("bar");
    expect(chartKindFor(column({ detectedType: "datetime" }))).toBe("line");
    expect(chartKindFor(column({ detectedType: "time" }))).toBe("hourly");
    expect(chartKindFor(column({ detectedType: "text" }))).toBe("histogram");
    expect(chartKindFor(column({ detectedType: "id" }))).toBe("none");
    expect(chartKindFor(column({ detectedType: "id", overrideType: "categorical" }))).toBe("bar");
  });

  it("builds bar data with an Other bucket and typed filter values", () => {
    const cat = column({
      categorical: { uniqueCount: 12, total: 10, otherCount: 2, topN: [{ value: "a", count: 8 }] },
    });
    expect(barData(cat, "Lainnya")).toEqual([
      { label: "a", value: 8, filterValue: "a" },
      { label: "Lainnya", value: 2 },
    ]);
    const qty = column({
      detectedType: "numeric",
      numeric: { ...numeric, lowCardinality: true },
      categorical: { uniqueCount: 2, total: 10, otherCount: 0, topN: [{ value: "1", count: 6 }, { value: "2", count: 4 }] },
    });
    expect(barData(qty).map((b) => b.filterValue)).toEqual([1, 2]);
    const bool = column({ detectedType: "boolean", boolean: { trueCount: 3, falseCount: 7, trueLabel: "ya", falseLabel: "tidak" } });
    expect(barData(bool)).toEqual([
      { label: "ya", value: 3, filterValue: true },
      { label: "tidak", value: 7, filterValue: false },
    ]);
    expect(barData(column({}))).toEqual([]);
  });

  it("chart specs", () => {
    expect(chartSpecFor(column({ detectedType: "numeric", numeric })).data).toEqual(numeric.histogram);
    expect(chartSpecFor(column({ detectedType: "datetime" })).data).toEqual([]);
    expect(chartSpecFor(column({ detectedType: "time" })).kind).toBe("hourly");
    expect(chartSpecFor(column({ detectedType: "id" })).data).toBeNull();
  });

  it("top correlated pairs by absolute r", () => {
    const pairs = topCorrelatedPairs({
      columns: ["a", "b", "c"],
      matrix: [[1, 0.2, -0.9], [0.2, 1, NaN], [-0.9, NaN, 1]],
    });
    expect(pairs).toEqual([{ x: "a", y: "c", r: -0.9 }, { x: "a", y: "b", r: 0.2 }]);
    expect(topCorrelatedPairs(undefined)).toEqual([]);
  });
});

describe("maskColumn / maskRows (FR-23)", () => {
  const email = column({
    name: "email",
    isPII: true,
    piiKind: "email",
    whitespaceExample: "zz@x.com ",
    categorical: { uniqueCount: 2, total: 2, otherCount: 0, topN: [{ value: "dzikri@gmail.com", count: 2 }] },
    insight: { key: "cat.dominant", score: 1, text: "dzikri@gmail.com leads", params: { top: "dzikri@gmail.com" } },
  });

  it("masks top-N, examples and insight text", () => {
    const m = maskColumn(email);
    expect(m.categorical!.topN[0].value).toBe("dz***@gmail.com");
    expect(m.insight!.text).toBe("dz***@gmail.com leads");
    expect(m.whitespaceExample).toBe("z***@x.com ");
    expect(maskColumn(email, true)).toBe(email);
    const plain = column({});
    expect(maskColumn(plain)).toBe(plain);
  });

  it("masks preview cells unless revealed", () => {
    const rows = [["dzikri@gmail.com", "x"], [null, "y"]];
    const cols = [email, column({ name: "other" })];
    expect(maskRows(cols, rows)).toEqual([["dz***@gmail.com", "x"], [null, "y"]]);
    expect(maskRows(cols, rows, new Set(["email"]))).toEqual(rows);
  });
});
