// Statistic queries per column (TDD section 8.3). All aggregation happens in SQL;
// only small JSON results leave this module.

import { CHARTS, DETECT } from "../checks/thresholds";
import { naturalOrder } from "../detect/ordinal";
import { andWhere, buildWhere, type WhereClause } from "../filter/buildWhere";
import { alias, ident, num, toNumber, toStr } from "../sql";
import type {
  BooleanStats,
  CategoricalStats,
  ColumnProfile,
  ColumnType,
  DatetimeStats,
  FilterState,
  Granularity,
  HistogramBin,
  NumericStats,
  QueryRunner,
  TextStats,
  TimeStats,
} from "../types";
import { DATA_TABLE } from "./ingest";

const T = DATA_TABLE;

export function effectiveType(c: Pick<ColumnProfile, "detectedType" | "overrideType">): ColumnType {
  return c.overrideType ?? c.detectedType;
}

export interface BinSpec {
  min: number;
  width: number;
  bins: number;
}

/** Freedman–Diaconis bin width, clamped to 10–50 bins (TDD 8.3). */
export function binSpec(min: number, max: number, q1: number, q3: number, n: number, integer = false): BinSpec {
  const range = max - min;
  if (!Number.isFinite(range) || range <= 0) return { min, width: 1, bins: 1 };
  const iqr = q3 - q1;
  let bins: number;
  if (iqr > 0 && n > 0) {
    const w = (2 * iqr) / Math.cbrt(n);
    bins = Math.ceil(range / w);
  } else {
    bins = Math.ceil(Math.sqrt(Math.max(n, 1)));
  }
  bins = Math.min(CHARTS.maxBins, Math.max(CHARTS.minBins, bins));
  let width = range / bins;
  if (integer && width < 1) {
    width = 1;
    bins = Math.floor(range) + 1;
  }
  return { min, width, bins };
}

export function histogramFromSpec(spec: BinSpec, counts: Map<number, number>): HistogramBin[] {
  const out: HistogramBin[] = [];
  for (let b = 0; b < spec.bins; b++) {
    out.push({
      binStart: spec.min + b * spec.width,
      binEnd: spec.min + (b + 1) * spec.width,
      count: counts.get(b) ?? 0,
    });
  }
  return out;
}

async function histogram(
  runner: QueryRunner,
  expr: string,
  spec: BinSpec,
  where: WhereClause,
): Promise<HistogramBin[]> {
  const w = andWhere(where, `${expr} IS NOT NULL`);
  const rows = await runner.query<{ b: unknown; n: unknown }>(
    `SELECT LEAST(GREATEST(CAST(floor((${expr} - ${num(spec.min)}) / ${num(spec.width)}) AS INTEGER), 0), ${spec.bins - 1}) AS b, ` +
      `count(*) AS n FROM ${T} ${w.sql} GROUP BY 1`,
    w.params,
  );
  const counts = new Map<number, number>();
  for (const r of rows) counts.set(toNumber(r.b), toNumber(r.n));
  return histogramFromSpec(spec, counts);
}

/** Basic counts used by every column card. */
export async function basicCounts(
  runner: QueryRunner,
  columns: string[],
  filter: FilterState | undefined,
): Promise<{ rows: number; missing: Record<string, number>; unique: Record<string, number> }> {
  const where = buildWhere(filter);
  const parts = ["count(*) AS total_rows"];
  columns.forEach((c, i) => {
    parts.push(`count(*) - count(${ident(c)}) AS ${alias("m", i)}`);
    parts.push(`count(DISTINCT ${ident(c)}) AS ${alias("u", i)}`);
  });
  const [r] = await runner.query<Record<string, unknown>>(
    `SELECT ${parts.join(", ")} FROM ${T} ${where.sql}`,
    where.params,
  );
  const missing: Record<string, number> = {};
  const unique: Record<string, number> = {};
  columns.forEach((c, i) => {
    missing[c] = toNumber(r[alias("m", i)]);
    unique[c] = toNumber(r[alias("u", i)]);
  });
  return { rows: toNumber(r.total_rows), missing, unique };
}

export interface NumericRequest {
  column: string;
  /** Fixed bins from the unfiltered profile, so bars stay comparable across filters. */
  bins?: BinSpec;
  integer?: boolean;
}

/** Numeric statistics for several columns sharing one WHERE clause, in one query. */
export async function numericStats(
  runner: QueryRunner,
  requests: NumericRequest[],
  where: WhereClause,
): Promise<Record<string, NumericStats & { bins: BinSpec }>> {
  if (requests.length === 0) return {};
  const parts: string[] = [];
  requests.forEach((req, i) => {
    const x = `CAST(${ident(req.column)} AS DOUBLE)`;
    parts.push(
      `count(${x}) AS ${alias("n", i)}`,
      `min(${x}) AS ${alias("min", i)}`,
      `max(${x}) AS ${alias("max", i)}`,
      `avg(${x}) AS ${alias("mean", i)}`,
      `median(${x}) AS ${alias("med", i)}`,
      `stddev_samp(${x}) AS ${alias("std", i)}`,
      `quantile_cont(${x}, 0.25) AS ${alias("q1", i)}`,
      `quantile_cont(${x}, 0.75) AS ${alias("q3", i)}`,
      `quantile_cont(${x}, 0.90) AS ${alias("p90", i)}`,
      `skewness(${x}) AS ${alias("skew", i)}`,
      `count(DISTINCT ${x}) AS ${alias("u", i)}`,
    );
  });
  const [r] = await runner.query<Record<string, unknown>>(
    `SELECT ${parts.join(", ")} FROM ${T} ${where.sql}`,
    where.params,
  );

  const out: Record<string, NumericStats & { bins: BinSpec }> = {};
  // Outliers and histograms need the fences/bins from the first pass.
  const outlierParts: string[] = [];
  const fences: { lf: number; uf: number }[] = [];
  requests.forEach((req, i) => {
    const q1 = toNumber(r[alias("q1", i)]);
    const q3 = toNumber(r[alias("q3", i)]);
    const iqr = q3 - q1;
    const lf = q1 - 1.5 * iqr;
    const uf = q3 + 1.5 * iqr;
    fences.push({ lf, uf });
    const x = `CAST(${ident(req.column)} AS DOUBLE)`;
    outlierParts.push(
      Number.isFinite(lf)
        ? `count(*) FILTER (WHERE ${x} < ${num(lf)} OR ${x} > ${num(uf)}) AS ${alias("o", i)}`
        : `0 AS ${alias("o", i)}`,
    );
  });
  const [o] = await runner.query<Record<string, unknown>>(
    `SELECT ${outlierParts.join(", ")} FROM ${T} ${where.sql}`,
    where.params,
  );

  for (let i = 0; i < requests.length; i++) {
    const req = requests[i];
    const n = toNumber(r[alias("n", i)]);
    const min = toNumber(r[alias("min", i)]);
    const max = toNumber(r[alias("max", i)]);
    const q1 = toNumber(r[alias("q1", i)]);
    const q3 = toNumber(r[alias("q3", i)]);
    const unique = toNumber(r[alias("u", i)]);
    const spec = req.bins ?? binSpec(min, max, q1, q3, n, req.integer);
    const hist =
      n > 0 ? await histogram(runner, `CAST(${ident(req.column)} AS DOUBLE)`, spec, where) : [];
    out[req.column] = {
      count: n,
      min,
      max,
      mean: toNumber(r[alias("mean", i)]),
      median: toNumber(r[alias("med", i)]),
      std: toNumber(r[alias("std", i)]),
      q1,
      q3,
      p90: toNumber(r[alias("p90", i)]),
      skewness: toNumber(r[alias("skew", i)]),
      outlierCount: toNumber(o[alias("o", i)]),
      lowerFence: fences[i].lf,
      upperFence: fences[i].uf,
      histogram: hist,
      lowCardinality: unique > 0 && unique <= DETECT.lowCardinalityMax,
      bins: spec,
    };
  }
  return out;
}

/** Top-N frequencies; low-cardinality numerics are sorted by value. */
export async function categoricalStats(
  runner: QueryRunner,
  column: string,
  where: WhereClause,
  opts: { numericOrder?: boolean; topN?: number } = {},
): Promise<CategoricalStats> {
  const c = ident(column);
  const topN = opts.topN ?? CHARTS.topN;
  const [agg] = await runner.query<{ total: unknown; uniq: unknown }>(
    `SELECT count(${c}) AS total, count(DISTINCT ${c}) AS uniq FROM ${T} ${where.sql}`,
    where.params,
  );
  const w = andWhere(where, `${c} IS NOT NULL`);
  const rows = await runner.query<{ v: unknown; n: unknown }>(
    `SELECT CAST(${c} AS VARCHAR) AS v, count(*) AS n FROM ${T} ${w.sql} ` +
      `GROUP BY ${c} ORDER BY n DESC, v LIMIT ${topN}`,
    w.params,
  );
  const total = toNumber(agg.total);
  let top = rows.map((r) => ({ value: formatValue(r.v), count: toNumber(r.n) }));
  const uniqueCount = toNumber(agg.uniq);
  const shown = top.reduce((s, t) => s + t.count, 0);
  let order: string[] | undefined;
  if (opts.numericOrder) {
    top = [...top].sort((a, b) => Number(a.value) - Number(b.value));
  } else if (uniqueCount <= topN) {
    order = naturalOrder(top.map((t) => t.value));
    if (order) {
      const rank = new Map(order.map((v, i) => [v, i]));
      top = [...top].sort((a, b) => (rank.get(a.value) ?? 0) - (rank.get(b.value) ?? 0));
    }
  }
  return { uniqueCount, topN: top, otherCount: Math.max(0, total - shown), total, naturalOrder: order };
}

/** Render numbers stored as DOUBLE without a trailing ".0". */
function formatValue(v: unknown): string {
  const s = toStr(v);
  return /^-?\d+\.0$/.test(s) ? s.slice(0, -2) : s;
}

export async function booleanStats(
  runner: QueryRunner,
  column: string,
  where: WhereClause,
  labels: [string, string] = ["true", "false"],
): Promise<BooleanStats> {
  const c = ident(column);
  const [r] = await runner.query<{ t: unknown; f: unknown }>(
    `SELECT count(*) FILTER (WHERE ${c}) AS t, count(*) FILTER (WHERE NOT ${c}) AS f FROM ${T} ${where.sql}`,
    where.params,
  );
  return { trueCount: toNumber(r.t), falseCount: toNumber(r.f), trueLabel: labels[0], falseLabel: labels[1] };
}

function pickGranularity(spanDays: number): Granularity {
  if (spanDays <= 62) return "day";
  if (spanDays <= 366 * 3) return "month";
  return "year";
}

const DAY_MS = 86_400_000;

function parseDay(s: string): number {
  // "YYYY-MM-DD..." -> UTC midnight in ms
  return Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Calendar days of a period, clipped to the observed range. */
export function daysInPeriod(periodStart: string, g: Granularity, minDay: number, maxDay: number): number {
  const start = parseDay(periodStart);
  const d = new Date(start);
  let end: number;
  switch (g) {
    case "day":
      end = start + DAY_MS;
      break;
    case "week":
      end = start + 7 * DAY_MS;
      break;
    case "month":
      end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
      break;
    case "year":
      end = Date.UTC(d.getUTCFullYear() + 1, 0, 1);
      break;
  }
  const s = Math.max(start, minDay);
  const e = Math.min(end, maxDay + DAY_MS);
  return Math.max(1, Math.round((e - s) / DAY_MS));
}

export async function datetimeStats(
  runner: QueryRunner,
  column: string,
  where: WhereClause,
  fixedGranularity?: Granularity,
): Promise<DatetimeStats | undefined> {
  const c = ident(column);
  const [r] = await runner.query<Record<string, unknown>>(
    `SELECT strftime(min(${c}), '%Y-%m-%d %H:%M:%S') AS mn, strftime(max(${c}), '%Y-%m-%d %H:%M:%S') AS mx, ` +
      `count(DISTINCT CAST(${c} AS DATE)) AS days, count(DISTINCT date_trunc('month', ${c})) AS months, ` +
      `coalesce(bool_and(CAST(${c} AS TIME) = TIME '00:00:00'), true) AS date_only ` +
      `FROM ${T} ${where.sql}`,
    where.params,
  );
  const mn = toStr(r.mn);
  const mx = toStr(r.mx);
  if (!mn || !mx) return undefined;
  const minDay = parseDay(mn);
  const maxDay = parseDay(mx);
  const spanDays = Math.round((maxDay - minDay) / DAY_MS) + 1;
  const distinctDays = toNumber(r.days);
  const distinctMonths = toNumber(r.months);
  const g = fixedGranularity ?? pickGranularity(spanDays);

  const w = andWhere(where, `${c} IS NOT NULL`);
  const rows = await runner.query<{ p: unknown; n: unknown }>(
    `SELECT strftime(date_trunc('${g}', ${c}), '%Y-%m-%d') AS p, count(*) AS n FROM ${T} ${w.sql} GROUP BY 1 ORDER BY 1`,
    w.params,
  );
  const series = rows.map((row) => {
    const period = toStr(row.p);
    return { period, count: toNumber(row.n), days: daysInPeriod(period, g, minDay, maxDay) };
  });

  // Gaps are counted per day for dense daily data, otherwise per month.
  let gapGranularity: "day" | "month" = "day";
  let missingPeriods = spanDays - distinctDays;
  if (distinctDays / spanDays < 0.5) {
    gapGranularity = "month";
    const a = new Date(minDay);
    const b = new Date(maxDay);
    const spanMonths =
      (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + 1;
    missingPeriods = spanMonths - distinctMonths;
  }

  return {
    min: mn,
    max: mx,
    granularity: g,
    dateOnly: Boolean(r.date_only),
    distinctDays,
    missingPeriods: Math.max(0, missingPeriods),
    gapGranularity,
    series,
  };
}

export async function timeStats(runner: QueryRunner, column: string, where: WhereClause): Promise<TimeStats | undefined> {
  const c = ident(column);
  const [r] = await runner.query<{ mn: unknown; mx: unknown }>(
    `SELECT CAST(min(${c}) AS VARCHAR) AS mn, CAST(max(${c}) AS VARCHAR) AS mx FROM ${T} ${where.sql}`,
    where.params,
  );
  if (r.mn === null || r.mn === undefined) return undefined;
  const w = andWhere(where, `${c} IS NOT NULL`);
  const rows = await runner.query<{ h: unknown; n: unknown }>(
    `SELECT hour(${c}) AS h, count(*) AS n FROM ${T} ${w.sql} GROUP BY 1 ORDER BY 1`,
    w.params,
  );
  const counts = new Map(rows.map((x) => [toNumber(x.h), toNumber(x.n)]));
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: counts.get(h) ?? 0 }));
  let peakHour = 0;
  for (const b of byHour) if (b.count > byHour[peakHour].count) peakHour = b.hour;
  return { earliest: toStr(r.mn), latest: toStr(r.mx), byHour, peakHour };
}

export async function textStats(
  runner: QueryRunner,
  column: string,
  where: WhereClause,
  bins?: BinSpec,
): Promise<TextStats & { bins: BinSpec }> {
  const len = `CAST(length(${ident(column)}) AS DOUBLE)`;
  const [r] = await runner.query<Record<string, unknown>>(
    `SELECT avg(${len}) AS a, max(${len}) AS mx, min(${len}) AS mn, count(${len}) AS n, ` +
      `quantile_cont(${len}, 0.25) AS q1, quantile_cont(${len}, 0.75) AS q3 FROM ${T} ${where.sql}`,
    where.params,
  );
  const spec =
    bins ??
    binSpec(toNumber(r.mn), toNumber(r.mx), toNumber(r.q1), toNumber(r.q3), toNumber(r.n), true);
  const hist = toNumber(r.n) > 0 ? await histogram(runner, len, spec, where) : [];
  return { avgLength: toNumber(r.a) || 0, maxLength: toNumber(r.mx) || 0, lengthHistogram: hist, bins: spec };
}

/** FR-33: values with leading or trailing spaces, per VARCHAR column, in one query. */
export async function whitespaceCounts(
  runner: QueryRunner,
  columns: string[],
): Promise<Record<string, { rows: number; values: number; example?: string }>> {
  if (columns.length === 0) return {};
  const parts: string[] = [];
  columns.forEach((col, i) => {
    const c = ident(col);
    const cond = `${c} <> trim(${c})`;
    parts.push(
      `count(*) FILTER (WHERE ${cond}) AS ${alias("r", i)}`,
      `count(DISTINCT ${c}) FILTER (WHERE ${cond}) AS ${alias("v", i)}`,
      `min(${c}) FILTER (WHERE ${cond}) AS ${alias("e", i)}`,
    );
  });
  const [r] = await runner.query<Record<string, unknown>>(`SELECT ${parts.join(", ")} FROM ${T}`);
  const out: Record<string, { rows: number; values: number; example?: string }> = {};
  columns.forEach((col, i) => {
    const e = r[alias("e", i)];
    out[col] = {
      rows: toNumber(r[alias("r", i)]),
      values: toNumber(r[alias("v", i)]),
      example: e === null || e === undefined ? undefined : toStr(e),
    };
  });
  return out;
}

/** Overview KPIs for the current filter. */
export async function overviewCounts(
  runner: QueryRunner,
  columns: string[],
  filter: FilterState | undefined,
): Promise<{ rows: number; missingCells: number; exactDuplicates: number }> {
  const where = buildWhere(filter);
  const missing = columns.length
    ? columns.map((c) => `(count(*) - count(${ident(c)}))`).join(" + ")
    : "0";
  const [r] = await runner.query<Record<string, unknown>>(
    `SELECT count(*) AS n, ${missing} AS m FROM ${T} ${where.sql}`,
    where.params,
  );
  const [d] = await runner.query<Record<string, unknown>>(
    `SELECT count(*) AS d FROM (SELECT DISTINCT * FROM ${T} ${where.sql})`,
    where.params,
  );
  const rows = toNumber(r.n);
  return { rows, missingCells: toNumber(r.m), exactDuplicates: rows - toNumber(d.d) };
}

/** Pearson correlation for every pair of measure columns (FR-13), in one query. */
export async function correlationMatrix(
  runner: QueryRunner,
  columns: string[],
  filter: FilterState | undefined,
): Promise<{ columns: string[]; matrix: number[][] } | undefined> {
  const cols = columns.slice(0, CHARTS.maxCorrelationColumns);
  if (cols.length < 2) return undefined;
  const where = buildWhere(filter);
  const parts: string[] = [];
  const index: [number, number][] = [];
  for (let i = 0; i < cols.length; i++) {
    for (let j = i + 1; j < cols.length; j++) {
      parts.push(
        `corr(CAST(${ident(cols[i])} AS DOUBLE), CAST(${ident(cols[j])} AS DOUBLE)) AS ${alias("c", index.length)}`,
      );
      index.push([i, j]);
    }
  }
  const [r] = await runner.query<Record<string, unknown>>(
    `SELECT ${parts.join(", ")} FROM ${T} ${where.sql}`,
    where.params,
  );
  const matrix = cols.map((_, i) => cols.map((__, j) => (i === j ? 1 : NaN)));
  index.forEach(([i, j], k) => {
    const v = toNumber(r[alias("c", k)]);
    matrix[i][j] = v;
    matrix[j][i] = v;
  });
  return { columns: cols, matrix };
}

/** Sampled points for a scatter plot (NFR-04: max 5,000). */
export async function scatterSample(
  runner: QueryRunner,
  x: string,
  y: string,
  filter: FilterState | undefined,
): Promise<[number, number][]> {
  const where = andWhere(buildWhere(filter), `${ident(x)} IS NOT NULL AND ${ident(y)} IS NOT NULL`);
  const rows = await runner.query<{ x: unknown; y: unknown }>(
    `SELECT CAST(${ident(x)} AS DOUBLE) AS x, CAST(${ident(y)} AS DOUBLE) AS y FROM ` +
      `(SELECT ${ident(x)}, ${ident(y)} FROM ${T} ${where.sql}) ` +
      `USING SAMPLE reservoir(${CHARTS.scatterMaxPoints} ROWS) REPEATABLE (7)`,
    where.params,
  );
  return rows.map((r) => [toNumber(r.x), toNumber(r.y)]);
}

/** First rows of the table as strings (FR-17). Masking is applied by the caller. */
export async function previewRows(
  runner: QueryRunner,
  columns: string[],
  filter: FilterState | undefined,
  limit: number = CHARTS.previewRows,
): Promise<(string | null)[][]> {
  const where = buildWhere(filter);
  const sel = columns.map((c, i) => `CAST(${ident(c)} AS VARCHAR) AS ${alias("p", i)}`).join(", ");
  const rows = await runner.query<Record<string, unknown>>(
    `SELECT ${sel} FROM ${T} ${where.sql} LIMIT ${Math.max(0, Math.floor(limit))}`,
    where.params,
  );
  return rows.map((r) =>
    columns.map((_, i) => {
      const v = r[alias("p", i)];
      return v === null || v === undefined ? null : toStr(v);
    }),
  );
}

export { isoDay };
