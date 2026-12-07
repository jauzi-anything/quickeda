// SQL helpers. Identifiers are always quoted; user values go through
// prepared-statement parameters. `literal` is only used for values that the
// code itself produced (numbers, format strings, file names chosen by us).

/** Quote an identifier: `a"b` becomes `"a""b"`. */
export function ident(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Quote a string literal: `it's` becomes `'it''s'`. */
export function literal(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Format a number for SQL. Non-finite numbers become NULL. */
export function num(value: number): string {
  if (!Number.isFinite(value)) return "NULL";
  return String(value);
}

/** Deterministic, SQL-safe alias for the i-th column in a wide aggregate query. */
export function alias(prefix: string, i: number): string {
  return `${prefix}_${i}`;
}

/** Convert BigInt and other driver-specific values to plain JSON numbers. */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return NaN;
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "boolean") return value ? 1 : 0;
  const n = Number(value);
  return n;
}

export function toStr(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}
