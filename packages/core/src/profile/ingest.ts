// Ingest: CSV file -> `raw` (all VARCHAR) -> type detection -> typed `data` table.
// Works with any QueryRunner (DuckDB-WASM in the browser, DuckDB Node in tests).

import { DETECT } from "../checks/thresholds";
import { booleanPair, classify, type Classification, type ColumnSignals } from "../detect/classify";
import { alias, ident, literal, toNumber, toStr } from "../sql";
import type { ColumnType, QueryRunner, StorageType } from "../types";

export const RAW_TABLE = "raw";
export const DATA_TABLE = "data";

export class IngestError extends Error {
  constructor(
    public code:
      | "empty_file"
      | "header_only"
      | "ragged"
      | "unreadable"
      | "no_columns"
      | "not_a_table",
    message: string,
    /** Raw engine message, shown only under "Technical detail". */
    public detail?: string,
  ) {
    super(message);
    this.name = "IngestError";
  }
}

export interface IngestedColumn {
  name: string;
  index: number;
  classification: Classification;
  signals: ColumnSignals;
  boolPair?: [string, string];
}

export interface IngestResult {
  rowCount: number;
  delimiter: string;
  hasHeader: boolean;
  columns: IngestedColumn[];
}

// Day-first formats are tried before month-first ones (Indonesian locale).
const DMY_FORMATS = ["%d/%m/%Y", "%m/%d/%Y", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%m/%d/%Y %H:%M:%S", "%m/%d/%Y %H:%M"];

/**
 * SQL expression that parses a VARCHAR expression into a TIMESTAMP (or NULL).
 * Values are routed by shape first, so the costly multi-format strptime only
 * runs on values that look like day-first dates.
 */
export function dateExpr(v: string): string {
  const time = "( \\d{1,2}:\\d{2}(:\\d{2})?)?";
  return (
    `CASE ` +
    `WHEN regexp_full_match(${v}, '\\d{4}-\\d{1,2}-\\d{1,2}([ T]\\d{1,2}:\\d{2}(:\\d{2}(\\.\\d+)?)?)?') THEN TRY_CAST(${v} AS TIMESTAMP) ` +
    `WHEN regexp_full_match(${v}, '\\d{4}[-/.]\\d{1,2}') THEN try_strptime(regexp_replace(${v}, '[/.]', '-', 'g'), '%Y-%m') ` +
    `WHEN regexp_full_match(${v}, '\\d{4}[/.]\\d{1,2}[/.]\\d{1,2}') THEN try_strptime(regexp_replace(${v}, '[/.]', '-', 'g'), '%Y-%m-%d') ` +
    `WHEN regexp_full_match(${v}, '\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}${time}') THEN ` +
    `try_strptime(regexp_replace(${v}, '[-.]', '/', 'g'), [${DMY_FORMATS.map(literal).join(", ")}]) ` +
    `END`
  );
}

function timeExpr(v: string): string {
  return `coalesce(TRY_CAST(${v} AS TIME), CAST(try_strptime(${v}, ['%H:%M:%S', '%H:%M']) AS TIME))`;
}

function numberExpr(v: string, locale?: "id"): string {
  if (locale === "id") return `TRY_CAST(replace(replace(${v}, '.', ''), ',', '.') AS DOUBLE)`;
  return `TRY_CAST(${v} AS DOUBLE)`;
}

/** Trimmed, empty-as-NULL view of a VARCHAR expression. */
function clean(v: string): string {
  return `nullif(trim(${v}), '')`;
}

/**
 * Expression converting a VARCHAR expression to the given storage type.
 * Used for the initial typed table and for manual type overrides (FR-10).
 */
export function castExpr(
  source: string,
  storage: StorageType,
  opts: { numberLocale?: "id"; boolPair?: [string, string] } = {},
): string {
  const v = clean(source);
  switch (storage) {
    case "DOUBLE":
      return numberExpr(v, opts.numberLocale);
    case "BIGINT":
      return `TRY_CAST(${numberExpr(v, opts.numberLocale)} AS BIGINT)`;
    case "TIMESTAMP":
      return dateExpr(v);
    case "TIME":
      return timeExpr(v);
    case "BOOLEAN": {
      const [t, f] = opts.boolPair ?? ["true", "false"];
      const lv = `lower(${v})`;
      const trues = new Set([t, "true", "1", "ya", "yes", "y"]);
      const falses = new Set([f, "false", "0", "tidak", "no", "n"]);
      return (
        `CASE WHEN ${lv} IN (${[...trues].map(literal).join(", ")}) THEN TRUE ` +
        `WHEN ${lv} IN (${[...falses].map(literal).join(", ")}) THEN FALSE END`
      );
    }
    case "VARCHAR":
    default:
      // Keep the original value (including stray spaces, FR-33); blank becomes NULL.
      return `CASE WHEN ${v} IS NULL THEN NULL ELSE CAST(${source} AS VARCHAR) END`;
  }
}

export interface CsvSniff {
  delimiter: string;
  hasHeader: boolean;
}

export async function sniffCsv(runner: QueryRunner, path: string): Promise<CsvSniff> {
  let result: CsvSniff;
  let firstColumn = "";
  let columnCount = 0;
  try {
    const rows = await runner.query<{ Delimiter: string; HasHeader: boolean; first_col: string; n: unknown }>(
      `SELECT Delimiter, HasHeader, Columns[1].name AS first_col, len(Columns) AS n ` +
        `FROM sniff_csv(${literal(path)}, sample_size = 20480)`,
    );
    const r = rows[0];
    result = { delimiter: toStr(r?.Delimiter) || ",", hasHeader: Boolean(r?.HasHeader ?? true) };
    firstColumn = toStr(r?.first_col);
    columnCount = toNumber(r?.n);
  } catch (e) {
    throw mapCsvError(e);
  }
  // A ragged file makes the sniffer fall back to a single column whose header still
  // contains the real delimiter, e.g. "a,b,c". Report it instead of showing one column.
  if (columnCount === 1 && ![",", ";", "\t"].includes(result.delimiter)) {
    const real = [",", ";", "\t"].find((d) => firstColumn.includes(d));
    if (real) {
      throw new IngestError(
        "ragged",
        "Some rows have a different number of columns than the header. Check the delimiter or fix the broken rows.",
      );
    }
  }
  return result;
}

export function mapCsvError(e: unknown): IngestError {
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof IngestError) return e;
  if (
    /Expected Number of Columns|too many columns|column count|inconsistent|not possible to automatically detect/i.test(msg)
  ) {
    return new IngestError(
      "ragged",
      "Some rows have a different number of columns than the header. Check the delimiter or fix the broken rows.",
    );
  }
  if (/empty|No data|no columns/i.test(msg)) {
    return new IngestError("empty_file", "The file is empty.");
  }
  return new IngestError(
    "unreadable",
    "This file could not be read as CSV. Check that it is saved as CSV (UTF-8), uses one delimiter throughout, and has no unclosed quotes.",
    msg.split("\n")[0],
  );
}

/** Load a CSV into the `raw` table. `path` must already be readable by DuckDB. */
export async function loadCsvRaw(
  runner: QueryRunner,
  path: string,
  sniff?: CsvSniff,
): Promise<CsvSniff> {
  const s = sniff ?? (await sniffCsv(runner, path));
  const delim = s.delimiter === "\\t" ? "\t" : s.delimiter;
  try {
    await runner.query(
      `CREATE OR REPLACE TABLE ${RAW_TABLE} AS SELECT * FROM read_csv(${literal(path)}, ` +
        `all_varchar = true, header = ${s.hasHeader ? "true" : "false"}, delim = ${literal(delim)}, ` +
        `sample_size = 20480)`,
    );
  } catch (e) {
    throw mapCsvError(e);
  }
  await normalizeColumnNames(runner, s.hasHeader);
  return s;
}

/** Strip BOM, name headerless columns `column_1..n`, fill blank names. */
async function normalizeColumnNames(runner: QueryRunner, hasHeader: boolean): Promise<void> {
  const cols = await describe(runner, RAW_TABLE);
  const used = new Set<string>();
  for (let i = 0; i < cols.length; i++) {
    const original = cols[i];
    let name = original.replace(/^﻿/, "").trim();
    if (!hasHeader && /^column\d+$/i.test(original)) name = `column_${i + 1}`;
    if (!name) name = `column_${i + 1}`;
    let unique = name;
    let k = 2;
    while (used.has(unique.toLowerCase())) unique = `${name}_${k++}`;
    used.add(unique.toLowerCase());
    if (unique !== original) {
      await runner.query(`ALTER TABLE ${RAW_TABLE} RENAME COLUMN ${ident(original)} TO ${ident(unique)}`);
    }
  }
}

export async function describe(runner: QueryRunner, table: string): Promise<string[]> {
  const rows = await runner.query<{ column_name: string }>(`DESCRIBE ${ident(table)}`);
  return rows.map((r) => toStr(r.column_name));
}

/** Collect detection signals for every column of `raw` (TDD 8.2). */
export async function collectSignals(runner: QueryRunner, names: string[]): Promise<ColumnSignals[]> {
  if (names.length === 0) return [];
  // Full-column pass: counts, distinct values, average length.
  const full: string[] = ["count(*) AS total_rows"];
  names.forEach((n, i) => {
    const c = ident(n);
    const v = clean(c);
    full.push(
      `count(${v}) AS ${alias("nn", i)}`,
      `count(DISTINCT CASE WHEN ${v} IS NOT NULL THEN ${c} END) AS ${alias("u", i)}`,
      `avg(length(${v})) AS ${alias("len", i)}`,
    );
  });
  const [f] = await runner.query<Record<string, unknown>>(
    `SELECT ${full.join(", ")} FROM ${RAW_TABLE}`,
  );
  const rowCount = toNumber(f.total_rows);

  // Sample pass: parse ratios and value patterns.
  const sample: string[] = [];
  names.forEach((n, i) => {
    const v = clean(ident(n));
    const d = numberExpr(v);
    const di = numberExpr(v, "id");
    const phone = `regexp_replace(${v}, '[\\s\\-]', '', 'g')`;
    sample.push(
      `count(${v}) AS ${alias("sn", i)}`,
      `count(*) FILTER (WHERE ${d} IS NOT NULL) AS ${alias("num", i)}`,
      `count(*) FILTER (WHERE ${di} IS NOT NULL) AS ${alias("numid", i)}`,
      `count(*) FILTER (WHERE ${d} IS NOT NULL AND ${d} <> floor(${d})) AS ${alias("dec", i)}`,
      `count(*) FILTER (WHERE ${di} IS NOT NULL AND ${di} <> floor(${di})) AS ${alias("decid", i)}`,
      `count(*) FILTER (WHERE regexp_full_match(${v}, '\\d{1,2}:\\d{2}(:\\d{2}(\\.\\d+)?)?')) AS ${alias("tm", i)}`,
      `count(*) FILTER (WHERE ${dateExpr(v)} IS NOT NULL) AS ${alias("dt", i)}`,
      `count(*) FILTER (WHERE regexp_full_match(${v}, '0\\d+')) AS ${alias("lz", i)}`,
      `count(*) FILTER (WHERE regexp_full_match(${v}, '[^@\\s]+@[^@\\s]+\\.[^@\\s]+')) AS ${alias("em", i)}`,
      `count(*) FILTER (WHERE regexp_full_match(${phone}, '(\\+62|62|0)8\\d{7,11}')) AS ${alias("ph", i)}`,
      `count(*) FILTER (WHERE regexp_full_match(${v}, '\\d{16}')) AS ${alias("nik", i)}`,
    );
  });
  const sampleSource =
    rowCount > DETECT.sampleRows
      ? `(SELECT * FROM ${RAW_TABLE} USING SAMPLE reservoir(${DETECT.sampleRows} ROWS) REPEATABLE (42))`
      : RAW_TABLE;
  const [s] = await runner.query<Record<string, unknown>>(
    `SELECT ${sample.join(", ")} FROM ${sampleSource}`,
  );

  // Small value sets for boolean detection.
  const small: Record<number, string[]> = {};
  const smallIdx = names
    .map((_, i) => i)
    .filter((i) => toNumber(f[alias("u", i)]) > 0 && toNumber(f[alias("u", i)]) <= 6);
  if (smallIdx.length) {
    const parts = smallIdx.map(
      (i) => `list(DISTINCT lower(${clean(ident(names[i]))})) AS ${alias("vs", i)}`,
    );
    const [r] = await runner.query<Record<string, unknown>>(
      `SELECT ${parts.join(", ")} FROM ${RAW_TABLE}`,
    );
    for (const i of smallIdx) {
      const list = (r[alias("vs", i)] as unknown[] | null) ?? [];
      const values = [...list].filter((x) => x !== null).map(toStr);
      if (values.length <= 3) small[i] = values.sort();
    }
  }

  return names.map((name, i) => {
    const sn = toNumber(s[alias("sn", i)]);
    const ratio = (k: string) => (sn > 0 ? toNumber(s[alias(k, i)]) / sn : 0);
    const numeric = toNumber(s[alias("num", i)]);
    const numericId = toNumber(s[alias("numid", i)]);
    const useId = numeric / Math.max(sn, 1) < DETECT.parseRatio;
    const decimalCount = toNumber(s[alias(useId ? "decid" : "dec", i)]);
    const parsed = useId ? numericId : numeric;
    return {
      name,
      rowCount,
      nonNull: toNumber(f[alias("nn", i)]),
      unique: toNumber(f[alias("u", i)]),
      avgLength: toNumber(f[alias("len", i)]) || 0,
      smallValueSet: small[i],
      sampleSize: sn,
      numericRatio: ratio("num"),
      numericIdRatio: ratio("numid"),
      decimalRatio: parsed > 0 ? decimalCount / parsed : 0,
      timeRatio: ratio("tm"),
      dateRatio: ratio("dt"),
      leadingZeroCount: toNumber(s[alias("lz", i)]),
      emailRatio: ratio("em"),
      phoneRatio: ratio("ph"),
      nikRatio: ratio("nik"),
    } satisfies ColumnSignals;
  });
}

/** Build the typed `data` table from `raw`, then drop `raw` to free memory. */
export async function materialize(runner: QueryRunner, cols: IngestedColumn[]): Promise<void> {
  if (cols.length === 0) throw new IngestError("no_columns", "No columns were found in the file.");
  const select = cols
    .map((c) => {
      const expr = castExpr(ident(c.name), c.classification.storage, {
        numberLocale: c.classification.numberLocale,
        boolPair: c.boolPair,
      });
      return `${expr} AS ${ident(c.name)}`;
    })
    .join(", ");
  await runner.query(`CREATE OR REPLACE TABLE ${DATA_TABLE} AS SELECT ${select} FROM ${RAW_TABLE}`);
  await runner.query(`DROP TABLE IF EXISTS ${RAW_TABLE}`);
}

/** Classify all columns of `raw` and build `data`. */
export async function detectAndMaterialize(
  runner: QueryRunner,
  opts: { semicolonFile?: boolean } = {},
): Promise<{ rowCount: number; columns: IngestedColumn[] }> {
  const names = await describe(runner, RAW_TABLE);
  if (names.length === 0) throw new IngestError("no_columns", "No columns were found in the file.");
  const signals = await collectSignals(runner, names);
  const rowCount = signals[0]?.rowCount ?? 0;
  if (rowCount === 0) {
    throw new IngestError("header_only", "The file only contains a header row and no data.");
  }
  const columns: IngestedColumn[] = signals.map((sig, index) => {
    const classification = classify(sig, opts);
    const boolPair =
      classification.type === "boolean" && sig.smallValueSet ? booleanPair(sig.smallValueSet) : undefined;
    return { name: sig.name, index, classification, signals: sig, boolPair };
  });
  await materialize(runner, columns);
  return { rowCount, columns };
}

/** Change a column's storage in place for a manual type override (FR-10). */
export async function overrideColumnStorage(
  runner: QueryRunner,
  column: string,
  type: ColumnType,
  storage: StorageType,
): Promise<void> {
  const source = `CAST(${ident(column)} AS VARCHAR)`;
  const expr = castExpr(source, storage, type === "boolean" ? { boolPair: ["true", "false"] } : {});
  await runner.query(
    `ALTER TABLE ${DATA_TABLE} ALTER ${ident(column)} SET DATA TYPE ${storage} USING (${expr})`,
  );
}
