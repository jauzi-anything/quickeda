import { describe, expect, it } from "vitest";
import { evaluateChecks, healthStatus, type ColumnProfile } from "../../src";

function column(p: Partial<ColumnProfile>): ColumnProfile {
  return {
    name: "c",
    index: 0,
    detectedType: "categorical",
    role: "attribute",
    storage: "VARCHAR",
    isPII: false,
    rowCount: 1000,
    missingCount: 0,
    uniqueCount: 5,
    whitespaceCount: 0,
    whitespaceValues: 0,
    ...p,
  };
}

describe("evaluateChecks (FR-15)", () => {
  it("TC-DQ-08: two attention findings -> needs attention", () => {
    const columns = [
      column({ name: "transaction_id", detectedType: "id", role: "id", uniqueCount: 1000 }),
      column({ name: "product_detail", whitespaceCount: 1952, whitespaceValues: 1, whitespaceExample: "Scottish Cream Scone " }),
    ];
    const ctx = { rowCount: 149116, columns, exactDuplicates: 0, duplicatesExclId: 398, idColumns: ["transaction_id"] };
    const checks = evaluateChecks(ctx, "id");
    const attention = checks.filter((c) => c.status === "attention");
    expect(attention.map((c) => c.id).sort()).toEqual(["duplicates_excl_id", "whitespace"]);
    expect(healthStatus(checks, ctx)).toBe("attention");
    const ws = attention.find((c) => c.id === "whitespace")!;
    expect(ws.columns).toEqual(["product_detail"]);
    expect(ws.title).toContain("product_detail");
    expect(ws.why).toContain("Scottish Cream Scone ");
    expect(ws.action.length).toBeGreaterThan(0);
    expect(ws.technicalDetail).toBe("1.952 baris, 1 nilai berbeda");
    expect(checks.find((c) => c.id === "high_missing")?.title).toBe("Tidak ada sel kosong");
  });

  it("good health when nothing needs attention", () => {
    const ctx = { rowCount: 10, columns: [column({ rowCount: 10 })], exactDuplicates: 0, idColumns: [] };
    const checks = evaluateChecks(ctx);
    expect(checks.every((c) => c.status === "passed")).toBe(true);
    expect(healthStatus(checks, ctx)).toBe("good");
  });

  it("TC-DQ-10: high missing and constant columns", () => {
    const columns = [
      column({ name: "comment", missingCount: 450, uniqueCount: 10 }),
      column({ name: "constant_col", uniqueCount: 1 }),
    ];
    const checks = evaluateChecks({ rowCount: 1000, columns, exactDuplicates: 0, idColumns: [] });
    expect(checks.find((c) => c.id === "high_missing" && c.status === "attention")?.columns).toEqual(["comment"]);
    expect(checks.find((c) => c.id === "constant" && c.status === "attention")?.columns).toEqual(["constant_col"]);
  });

  it("info checks: skew, cardinality, imbalance, redundancy, conflicts, gaps", () => {
    const columns = [
      column({
        name: "price",
        detectedType: "numeric",
        role: "measure",
        numeric: {
          count: 1000, min: 0, max: 45, mean: 3.4, median: 3, std: 2.6, q1: 2.5, q3: 3.75, p90: 4.75,
          skewness: 8.46, outlierCount: 42, lowerFence: 0.6, upperFence: 5.6, histogram: [], lowCardinality: false,
        },
      }),
      column({ name: "detail", uniqueCount: 120 }),
      column({ name: "product_id", role: "code", uniqueCount: 120 }),
      column({
        name: "flag",
        uniqueCount: 2,
        categorical: { uniqueCount: 2, total: 1000, otherCount: 0, topN: [{ value: "Tidak", count: 995 }, { value: "Dobel", count: 5 }] },
      }),
      column({
        name: "b",
        detectedType: "boolean",
        uniqueCount: 2,
        boolean: { trueCount: 20, falseCount: 980, trueLabel: "ya", falseLabel: "tidak" },
      }),
    ];
    const checks = evaluateChecks({
      rowCount: 1000,
      columns,
      exactDuplicates: 3,
      idColumns: [],
      correlation: { columns: ["price", "total"], matrix: [[1, 0.98], [0.98, 1]] },
      redundantGroups: [{ kind: "identical", columns: ["a", "b"] }, { kind: "one_to_one", columns: ["c", "d"] }],
      keyConflicts: [{ key: "product_id", attr: "price", keys: 15, totalKeys: 80 }],
      idGaps: [{ column: "transaction_id", gaps: 340, min: 1, max: 149456 }],
    });
    const ids = (id: string) => checks.filter((c) => c.id === id);
    expect(ids("skewed")[0]).toMatchObject({ status: "info", columns: ["price"] });
    expect(ids("high_cardinality").map((c) => c.columns[0])).toEqual(["detail"]);
    expect(ids("imbalanced").map((c) => c.columns[0])).toEqual(["flag", "b"]);
    expect(ids("redundant_numeric")[0].technicalDetail).toBe("Pearson r = 0.980");
    expect(ids("redundant_categorical")).toHaveLength(2);
    expect(ids("key_conflict")[0].title).toBe("15 product_id values have more than one price");
    expect(ids("id_gaps")[0].value).toBe(340);
    expect(ids("exact_duplicates")[0].status).toBe("attention");
  });

  it("poor health: many issues, many duplicates, or very sparse columns", () => {
    const columns = [1, 2, 3, 4].map((i) => column({ name: `c${i}`, uniqueCount: 1 }));
    const ctx = { rowCount: 100, columns, exactDuplicates: 0, idColumns: [] };
    expect(healthStatus(evaluateChecks(ctx), ctx)).toBe("poor");
    const dupCtx = { rowCount: 100, columns: [column({})], exactDuplicates: 10, idColumns: [] };
    expect(healthStatus(evaluateChecks(dupCtx), dupCtx)).toBe("poor");
    const sparse = { rowCount: 100, columns: [column({ missingCount: 60 }), column({})], exactDuplicates: 0, idColumns: [] };
    expect(healthStatus(evaluateChecks(sparse), sparse)).toBe("poor");
  });
});
