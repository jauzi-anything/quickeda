// Locale-aware number and date formatting for generated sentences.

export type Locale = "en" | "id";

const intl: Record<Locale, string> = { en: "en-US", id: "id-ID" };

export function fmtInt(n: number, locale: Locale): string {
  if (!Number.isFinite(n)) return "–";
  return new Intl.NumberFormat(intl[locale], { maximumFractionDigits: 0 }).format(Math.round(n));
}

/** Fixed decimals, e.g. percentages with 1 decimal. */
export function fmtFixed(n: number, digits: number, locale: Locale): string {
  if (!Number.isFinite(n)) return "–";
  return new Intl.NumberFormat(intl[locale], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function fmtPct(n: number, locale: Locale): string {
  return fmtFixed(n, 1, locale);
}

/** Compact general number: up to 4 significant decimals, grouping for large values. */
export function fmtNum(n: number, locale: Locale): string {
  if (!Number.isFinite(n)) return "–";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 4;
  return new Intl.NumberFormat(intl[locale], { maximumFractionDigits: digits }).format(n);
}

const MONTHS: Record<Locale, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  id: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"],
};

/** "2023-06-30 ..." -> "30 Jun 2023" (id) or "Jun 30, 2023" (en). */
export function fmtDate(iso: string, locale: Locale): string {
  const y = iso.slice(0, 4);
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  const mon = MONTHS[locale][m - 1] ?? "";
  if (!d) return `${mon} ${y}`;
  return locale === "id" ? `${d} ${mon} ${y}` : `${mon} ${d}, ${y}`;
}

/** "2023-01-01" -> "Jan 2023" */
export function fmtMonth(iso: string, locale: Locale): string {
  const y = iso.slice(0, 4);
  const m = Number(iso.slice(5, 7));
  return `${MONTHS[locale][m - 1] ?? ""} ${y}`;
}

export function fmtPeriod(iso: string, granularity: string, locale: Locale): string {
  if (granularity === "month") return fmtMonth(iso, locale);
  if (granularity === "year") return iso.slice(0, 4);
  return fmtDate(iso, locale);
}

export function pad2(h: number): string {
  return String(h).padStart(2, "0");
}

export function fmtBytes(bytes: number, locale: Locale): string {
  if (bytes < 1024) return `${fmtInt(bytes, locale)} B`;
  if (bytes < 1024 * 1024) return `${fmtFixed(bytes / 1024, 1, locale)} KB`;
  return `${fmtFixed(bytes / (1024 * 1024), 1, locale)} MB`;
}
