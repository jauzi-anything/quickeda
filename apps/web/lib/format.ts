// UI number formatting (design system: comma integers, 1-decimal percentages, tabular nums).
export const fmtInt = (n: number | undefined) =>
  n === undefined || !Number.isFinite(n) ? "–" : new Intl.NumberFormat("en-US").format(Math.round(n));

export const fmtPct = (n: number | undefined) =>
  n === undefined || !Number.isFinite(n) ? "–" : `${n.toFixed(1)}%`;

export function fmtNum(n: number | undefined): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "–";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : abs === 0 ? 0 : 4;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(n);
}

export function fmtBytes(bytes: number | undefined): string {
  if (bytes === undefined) return "–";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const shortPeriod = (iso: string, granularity: string) => {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = months[Number(iso.slice(5, 7)) - 1];
  if (granularity === "year") return iso.slice(0, 4);
  if (granularity === "month") return `${m} ${iso.slice(2, 4)}`;
  return `${m} ${Number(iso.slice(8, 10))}`;
};
