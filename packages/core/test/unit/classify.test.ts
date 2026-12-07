import { describe, expect, it } from "vitest";
import { booleanPair, classify, type ColumnSignals } from "../../src";

function sig(p: Partial<ColumnSignals>): ColumnSignals {
  return {
    name: "x",
    rowCount: 1000,
    nonNull: 1000,
    unique: 100,
    avgLength: 5,
    sampleSize: 1000,
    numericRatio: 0,
    numericIdRatio: 0,
    decimalRatio: 0,
    timeRatio: 0,
    dateRatio: 0,
    leadingZeroCount: 0,
    emailRatio: 0,
    phoneRatio: 0,
    nikRatio: 0,
    ...p,
  };
}

describe("classify (FR-07, FR-35)", () => {
  it("numeric when >= 95% parse", () => {
    expect(classify(sig({ numericRatio: 0.96, decimalRatio: 0.5 })).type).toBe("numeric");
    expect(classify(sig({ numericRatio: 0.9 })).type).toBe("categorical");
  });

  it("integer vs decimal storage", () => {
    expect(classify(sig({ numericRatio: 1, decimalRatio: 0 })).storage).toBe("BIGINT");
    expect(classify(sig({ numericRatio: 1, decimalRatio: 0.2 })).storage).toBe("DOUBLE");
  });

  it("leading zeros stay text (TC-TYP-02)", () => {
    const c = classify(sig({ name: "kode_area", numericRatio: 1, leadingZeroCount: 3, unique: 900 }));
    expect(c.type).not.toBe("numeric");
    expect(c.storage).toBe("VARCHAR");
  });

  it("code-named columns: categorical when few values, else id", () => {
    expect(classify(sig({ name: "store_id", numericRatio: 1, unique: 3 }))).toMatchObject({
      type: "categorical",
      role: "code",
    });
    expect(classify(sig({ name: "product_id", numericRatio: 1, unique: 80, rowCount: 149116, nonNull: 149116 }))).toMatchObject({
      type: "categorical",
      role: "code",
    });
    expect(classify(sig({ name: "transaction_id", numericRatio: 1, unique: 1000 }))).toMatchObject({
      type: "id",
      role: "id",
      storage: "BIGINT",
    });
    expect(classify(sig({ name: "customerId", unique: 500 })).type).toBe("id");
  });

  it("unique integers are IDs; unique decimals are numeric", () => {
    expect(classify(sig({ name: "row", numericRatio: 1, unique: 1000 })).type).toBe("id");
    expect(classify(sig({ name: "amount", numericRatio: 1, unique: 1000, decimalRatio: 0.9 })).type).toBe("numeric");
  });

  it("low-cardinality numerics remain numeric", () => {
    expect(classify(sig({ name: "transaction_qty", numericRatio: 1, unique: 6 })).type).toBe("numeric");
  });

  it("boolean pairs, but not arbitrary two-value columns", () => {
    expect(classify(sig({ smallValueSet: ["tidak", "ya"], unique: 2 })).type).toBe("boolean");
    expect(classify(sig({ smallValueSet: ["0", "1"], unique: 2, numericRatio: 1 })).type).toBe("boolean");
    expect(classify(sig({ smallValueSet: ["dobel", "tidak"], unique: 2 })).type).toBe("categorical");
    expect(classify(sig({ smallValueSet: ["weekday", "weekend"], unique: 2 })).type).toBe("categorical");
    expect(booleanPair(["false", "true"])).toEqual(["true", "false"]);
    expect(booleanPair(["a", "b", "c"])).toBeUndefined();
  });

  it("time and datetime", () => {
    expect(classify(sig({ timeRatio: 1 })).type).toBe("time");
    expect(classify(sig({ dateRatio: 0.99 })).type).toBe("datetime");
  });

  it("text vs categorical by average length", () => {
    expect(classify(sig({ avgLength: 80, unique: 1000 })).type).toBe("text");
    expect(classify(sig({ avgLength: 10, unique: 20 })).type).toBe("categorical");
    expect(classify(sig({ avgLength: 10, unique: 1000 })).type).toBe("id");
  });

  it("Indonesian number format only for semicolon files", () => {
    const s = sig({ numericRatio: 0.2, numericIdRatio: 1, decimalRatio: 0.5 });
    expect(classify(s).type).toBe("categorical");
    expect(classify(s, { semicolonFile: true })).toMatchObject({ type: "numeric", numberLocale: "id" });
  });

  it("PII by name and by value pattern; NIK is not numeric", () => {
    expect(classify(sig({ name: "email", unique: 1000 }))).toMatchObject({ isPII: true, piiKind: "email", type: "categorical" });
    expect(classify(sig({ name: "contact", emailRatio: 0.9 }))).toMatchObject({ piiKind: "email" });
    const nik = classify(sig({ name: "nik", numericRatio: 1, unique: 1000 }));
    expect(nik).toMatchObject({ isPII: true, piiKind: "nik", storage: "VARCHAR" });
    expect(classify(sig({ name: "Nama_Produk", unique: 80 })).isPII).toBe(false);
  });

  it("empty column", () => {
    expect(classify(sig({ nonNull: 0, unique: 0 })).type).toBe("categorical");
  });
});
