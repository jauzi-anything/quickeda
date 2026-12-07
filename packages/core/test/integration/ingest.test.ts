import { afterEach, describe, expect, it } from "vitest";
import { IngestError, Profiler } from "../../src";
import { col, fixture, nodeRunner, profileCsv } from "../helpers";

const open: { close(): void }[] = [];
afterEach(() => open.splice(0).forEach((r) => r.close()));

async function load(name: string) {
  const r = await profileCsv(name);
  open.push(r.runner);
  return r;
}

describe("CSV ingest (FR-02, FR-04)", () => {
  it("TC-ING-02 semicolon delimiter and Indonesian numbers", async () => {
    const { profile } = await load("syn-semicolon.csv");
    expect(profile.source.delimiter).toBe(";");
    expect(profile.columns.map((c) => c.name)).toEqual(["produk", "harga", "jumlah", "kota"]);
    const harga = col(profile, "harga");
    expect(harga.detectedType).toBe("numeric");
    expect(harga.numeric.min).toBeCloseTo(1234.56, 6);
    expect(harga.numeric.max).toBeCloseTo(22500.5, 6);
  });

  it("TC-ING-03 no header -> column_1..n", async () => {
    const { profile } = await load("syn-noheader.csv");
    expect(profile.source.hasHeader).toBe(false);
    expect(profile.columns.map((c) => c.name)).toEqual(["column_1", "column_2", "column_3"]);
    expect(profile.rowCount).toBe(4);
    expect(col(profile, "column_3").detectedType).toBe("datetime");
  });

  it("TC-ING-03 BOM is not part of the first column name", async () => {
    const { profile } = await load("syn-bom.csv");
    expect(profile.columns[0].name).toBe("city");
    expect(profile.columns[0].name.charCodeAt(0)).not.toBe(0xfeff);
  });

  it("TC-ING-04 specific errors for empty, header-only and ragged files", async () => {
    for (const [name, code] of [
      ["syn-headeronly.csv", "header_only"],
      ["syn-ragged.csv", "ragged"],
    ] as const) {
      const runner = await nodeRunner();
      open.push(runner);
      const err = await new Profiler(runner)
        .loadCsv(fixture(name), { fileName: name, fileSizeBytes: 1 })
        .catch((e) => e);
      expect(err).toBeInstanceOf(IngestError);
      expect((err as IngestError).code).toBe(code);
    }
    const runner = await nodeRunner();
    open.push(runner);
    const err = await new Profiler(runner)
      .loadCsv(fixture("syn-empty.csv"), { fileName: "e", fileSizeBytes: 0 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(IngestError);
  });

  it("TC-TYP-02 leading zeros are kept", async () => {
    const { profile, profiler } = await load("syn-leadzero.csv");
    const phone = col(profile, "phone_number");
    expect(phone.storage).toBe("VARCHAR");
    expect(col(profile, "kode_pos").storage).toBe("VARCHAR");
    const preview = await profiler.preview(undefined, 5);
    expect(preview.rows[0][1]).toMatch(/^0812/);
    expect(preview.rows[0][2]).toMatch(/^0/);
  });

  it("TC-DQ-10 high missing and constant column", async () => {
    const { profile } = await load("syn-missing.csv");
    const att = profile.checks.filter((c) => c.status === "attention");
    expect(att.find((c) => c.id === "high_missing")?.columns).toEqual(["comment"]);
    expect(att.find((c) => c.id === "constant")?.columns).toEqual(["constant_col"]);
    expect(col(profile, "comment").missingCount).toBe(90);
  });

  it("TC-PRV-01/02 PII detection without false positives", async () => {
    const { profile } = await load("syn-pii.csv");
    const kinds = Object.fromEntries(profile.columns.map((c) => [c.name, c.piiKind ?? null]));
    expect(kinds).toEqual({
      nama_pelanggan: "person_name",
      email: "email",
      no_hp: "phone",
      nik: "nik",
      Nama_Produk: null,
      total: null,
    });
    expect(col(profile, "nik").storage).toBe("VARCHAR");
  });
});
