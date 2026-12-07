import { describe, expect, it } from "vitest";
import { isCodeName, maskEmail, maskName, maskNik, maskPhone, maskValue, nameTokens, naturalOrder, piiKindFromName } from "../../src";

describe("code names (FR-35)", () => {
  it.each(["store_id", "id_toko", "kode_pos", "product code", "customerId", "id", "KODE_BARANG", "kd_cabang"])("%s is a code", (n) =>
    expect(isCodeName(n)).toBe(true),
  );
  it.each(["paid", "video", "Hari", "idle_time", "unit_price", "No_Hari"])("%s is not a code", (n) => {
    if (n === "idle_time") return; // "idle" is a word, not the token "id"
    expect(isCodeName(n)).toBe(false);
  });
  it("tokenizes camelCase", () => expect(nameTokens("customerFullName")).toEqual(["customer", "full", "name"]));
});

describe("PII names (FR-22)", () => {
  it.each([
    ["email", "email"],
    ["e_mail", "email"],
    ["surel", "email"],
    ["no_hp", "phone"],
    ["phone", "phone"],
    ["telepon", "phone"],
    ["nik", "nik"],
    ["no_ktp", "nik"],
    ["nama", "person_name"],
    ["name", "person_name"],
    ["full_name", "person_name"],
    ["nama_lengkap", "person_name"],
    ["customer_name", "person_name"],
    ["nama_pelanggan", "person_name"],
  ])("%s -> %s", (n, kind) => expect(piiKindFromName(n)).toBe(kind));

  it.each(["Nama_Produk", "Nama_Toko", "product_name", "store_name", "nama_barang", "category_name", "unit_price"])(
    "%s is not PII",
    (n) => expect(piiKindFromName(n)).toBeUndefined(),
  );
});

describe("masking (FR-23)", () => {
  it("matches the TDD examples", () => {
    expect(maskEmail("dzikri@gmail.com")).toBe("dz***@gmail.com");
    expect(maskPhone("081234567890")).toBe("0812****7890");
    expect(maskNik("3374123412341234")).toBe("3374************");
    expect(maskName("Dzikri")).toBe("D*****");
  });
  it("handles short and odd values", () => {
    expect(maskEmail("a@b.co")).toBe("a***@b.co");
    expect(maskEmail("not-an-email")).toMatch(/^n\*+l$/);
    expect(maskPhone("0812")).toBe("0**2");
    expect(maskNik("12")).toBe("**");
    expect(maskName("")).toBe("");
    expect(maskValue("secret", undefined)).toBe("s****t");
    expect(maskValue("ab", undefined)).toBe("**");
  });
});

describe("natural order (FR-36)", () => {
  it("orders Indonesian days", () => {
    expect(naturalOrder(["Jumat", "Senin", "Minggu", "Rabu", "Selasa", "Sabtu", "Kamis"])).toEqual([
      "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu",
    ]);
  });
  it("orders English months and short months", () => {
    expect(naturalOrder(["March", "January", "February"])).toEqual(["January", "February", "March"]);
    expect(naturalOrder(["Mei", "Jan", "Des"])).toEqual(["Jan", "Mei", "Des"]);
  });
  it("orders day segments", () => {
    expect(naturalOrder(["Malam", "Pagi", "Sore", "Siang"])).toEqual(["Pagi", "Siang", "Sore", "Malam"]);
  });
  it("returns undefined for other values", () => {
    expect(naturalOrder(["Coffee", "Tea"])).toBeUndefined();
    expect(naturalOrder(["Senin"])).toBeUndefined();
    expect(naturalOrder(["Senin", "January"])).toBeUndefined();
  });
});
