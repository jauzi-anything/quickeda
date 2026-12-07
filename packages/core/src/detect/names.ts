// Column-name heuristics: code columns (FR-35) and PII names (FR-22).

/** Split a column name into lowercase tokens: `customerName` and `customer_name` give the same tokens. */
export function nameTokens(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const CODE_RE = /(^|[_\s-])(id|kode|kd|code)([_\s-]|$)/i;

/** FR-35: `store_id`, `id_toko`, `kode_pos`, `productCode`, `customerId`. */
export function isCodeName(name: string): boolean {
  if (CODE_RE.test(name)) return true;
  if (/[a-z0-9](Id|ID|Code|Kode)$/.test(name)) return true;
  const lower = name.toLowerCase();
  return lower === "id" || lower.startsWith("kode") || lower.startsWith("code");
}

const NON_PERSON_NOUNS = new Set([
  "produk", "product", "products", "toko", "store", "shop", "barang", "item", "items",
  "kategori", "category", "file", "kota", "city", "brand", "merek", "perusahaan", "company",
  "bank", "jalan", "street", "sheet", "tabel", "table", "kolom", "column", "domain",
  "menu", "paket", "package", "event", "acara", "cabang", "branch", "outlet", "region",
  "wilayah", "provinsi", "province", "negara", "country", "jenis", "type", "tipe", "warna",
  "color", "colour", "project", "proyek", "model", "host", "server", "app", "campaign",
]);

const EMAIL_TOKENS = new Set(["email", "surel", "mail"]);
const PHONE_TOKENS = new Set(["hp", "phone", "telepon", "telp", "tlp", "wa", "whatsapp", "mobile", "handphone", "ponsel"]);
const NIK_TOKENS = new Set(["nik", "ktp"]);
const NAME_TOKENS = new Set(["nama", "name", "fullname", "firstname", "lastname"]);

export type PiiNameKind = "email" | "phone" | "nik" | "person_name";

/** FR-22 name heuristic. Returns undefined when the name does not suggest personal data. */
export function piiKindFromName(name: string): PiiNameKind | undefined {
  const tokens = nameTokens(name);
  const joined = tokens.join("_");
  if (tokens.some((t) => EMAIL_TOKENS.has(t)) || joined.includes("e_mail")) return "email";
  if (tokens.some((t) => NIK_TOKENS.has(t))) return "nik";
  if (tokens.some((t) => PHONE_TOKENS.has(t))) return "phone";
  if (tokens.some((t) => NAME_TOKENS.has(t))) {
    // `Nama_Produk`, `product_name`, `store_name` describe things, not people.
    if (tokens.some((t) => NON_PERSON_NOUNS.has(t))) return undefined;
    return "person_name";
  }
  return undefined;
}
