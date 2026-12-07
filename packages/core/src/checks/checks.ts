// Data-quality checklist (PRD FR-15, FR-32–FR-38; TDD section 8.4).
// Profile-only checks are pure; pairwise checks issue a bounded number of queries.

import { buildText, type Locale } from "../insight/templates";
import { DATA_TABLE } from "../profile/ingest";
import { effectiveType } from "../profile/stats";
import { alias, ident, toNumber } from "../sql";
import type {
  CheckId,
  CheckResult,
  CheckStatus,
  ColumnProfile,
  CorrelationMatrix,
  HealthStatus,
  QueryRunner,
} from "../types";
import { CHECKS, HEALTH } from "./thresholds";

const T = DATA_TABLE;

export interface CheckContext {
  rowCount: number;
  columns: ColumnProfile[];
  correlation?: CorrelationMatrix;
  exactDuplicates: number;
  duplicatesExclId?: number;
  idColumns: string[];
  redundantGroups?: { kind: "identical" | "one_to_one"; columns: string[] }[];
  keyConflicts?: { key: string; attr: string; keys: number; totalKeys: number }[];
  idGaps?: { column: string; gaps: number; min: number; max: number }[];
}

function result(
  id: CheckId,
  status: CheckStatus,
  columns: string[],
  params: Record<string, string | number>,
  locale: Locale,
  value?: number,
): CheckResult {
  const text = buildText(locale).check(id, status, params);
  return { id, status, columns, value, params, ...text };
}

/** Pure part of the checklist, from profile numbers only. */
export function evaluateChecks(ctx: CheckContext, locale: Locale = "en"): CheckResult[] {
  const out: CheckResult[] = [];
  const cols = ctx.columns;
  const rows = ctx.rowCount;

  // Constant columns
  const constant = cols.filter((c) => c.uniqueCount === 1 && c.missingCount < rows);
  for (const c of constant) out.push(result("constant", "attention", [c.name], { column: c.name }, locale, 1));
  if (!constant.length) out.push(result("constant", "passed", [], {}, locale));

  // Missing
  const highMissing = cols.filter((c) => rows > 0 && c.missingCount / rows > CHECKS.highMissingRatio);
  for (const c of highMissing) {
    out.push(
      result(
        "high_missing",
        "attention",
        [c.name],
        { column: c.name, pct: (c.missingCount / rows) * 100, count: c.missingCount },
        locale,
        c.missingCount,
      ),
    );
  }
  if (!highMissing.length) {
    const anyMissing = cols.some((c) => c.missingCount > 0);
    out.push(result("high_missing", "passed", [], { none: anyMissing ? 0 : 1 }, locale));
  }

  // Exact duplicates
  if (ctx.exactDuplicates > 0) {
    out.push(
      result(
        "exact_duplicates",
        "attention",
        [],
        { count: ctx.exactDuplicates, pct: (ctx.exactDuplicates / Math.max(rows, 1)) * 100 },
        locale,
        ctx.exactDuplicates,
      ),
    );
  } else {
    out.push(result("exact_duplicates", "passed", [], {}, locale));
  }

  // Duplicates ignoring ID columns (FR-32)
  if (ctx.idColumns.length && ctx.duplicatesExclId !== undefined) {
    if (ctx.duplicatesExclId > 0) {
      out.push(
        result(
          "duplicates_excl_id",
          "attention",
          ctx.idColumns,
          {
            count: ctx.duplicatesExclId,
            idColumns: ctx.idColumns.join(", "),
            pct: (ctx.duplicatesExclId / Math.max(rows, 1)) * 100,
          },
          locale,
          ctx.duplicatesExclId,
        ),
      );
    } else {
      out.push(result("duplicates_excl_id", "passed", ctx.idColumns, { idColumns: ctx.idColumns.join(", ") }, locale));
    }
  }

  // Whitespace (FR-33)
  const ws = cols.filter((c) => c.whitespaceCount > 0);
  for (const c of ws) {
    out.push(
      result(
        "whitespace",
        "attention",
        [c.name],
        {
          column: c.name,
          count: c.whitespaceCount,
          values: c.whitespaceValues,
          example: c.whitespaceExample ?? "",
        },
        locale,
        c.whitespaceCount,
      ),
    );
  }
  if (!ws.length) out.push(result("whitespace", "passed", [], {}, locale));

  // Skewed numeric distributions
  for (const c of cols) {
    if (effectiveType(c) !== "numeric" || !c.numeric || c.role === "id") continue;
    if (Math.abs(c.numeric.skewness) > CHECKS.skewness) {
      out.push(
        result(
          "skewed",
          "info",
          [c.name],
          {
            column: c.name,
            skewness: c.numeric.skewness,
            outliers: c.numeric.outlierCount,
            median: c.numeric.median,
            mean: c.numeric.mean,
            upperFence: c.numeric.upperFence,
          },
          locale,
          c.numeric.skewness,
        ),
      );
    }
  }

  // High cardinality: > 50 values and > 5% unique; codes are expected to be many-valued.
  for (const c of cols) {
    if (effectiveType(c) !== "categorical" || c.role === "code") continue;
    const ratio = rows > 0 ? c.uniqueCount / rows : 0;
    if (c.uniqueCount > CHECKS.highCardinalityUnique && ratio > CHECKS.highCardinalityRatio) {
      out.push(
        result(
          "high_cardinality",
          "info",
          [c.name],
          { column: c.name, unique: c.uniqueCount, pct: ratio * 100 },
          locale,
          c.uniqueCount,
        ),
      );
    }
  }

  // Imbalanced: one category covers > 90% of rows
  for (const c of cols) {
    const t = effectiveType(c);
    if (c.uniqueCount < 2) continue;
    let top: { value: string; count: number } | undefined;
    if (t === "boolean" && c.boolean) {
      const b = c.boolean;
      top =
        b.trueCount >= b.falseCount
          ? { value: b.trueLabel, count: b.trueCount }
          : { value: b.falseLabel, count: b.falseCount };
    } else if ((t === "categorical" || c.numeric?.lowCardinality) && c.categorical?.topN.length) {
      top = [...c.categorical.topN].sort((a, b) => b.count - a.count)[0];
    }
    if (!top || rows === 0) continue;
    const share = top.count / rows;
    if (share > CHECKS.imbalancedShare) {
      out.push(
        result("imbalanced", "info", [c.name], { column: c.name, value: top.value, pct: share * 100 }, locale, share),
      );
    }
  }

  // Redundant numeric columns
  if (ctx.correlation) {
    const { columns, matrix } = ctx.correlation;
    for (let i = 0; i < columns.length; i++) {
      for (let j = i + 1; j < columns.length; j++) {
        const r = matrix[i][j];
        if (Number.isFinite(r) && Math.abs(r) > CHECKS.redundantCorrelation) {
          out.push(
            result(
              "redundant_numeric",
              "info",
              [columns[i], columns[j]],
              { a: columns[i], b: columns[j], r },
              locale,
              r,
            ),
          );
        }
      }
    }
  }

  // Redundant categorical groups (FR-34)
  for (const g of ctx.redundantGroups ?? []) {
    out.push(
      result(
        "redundant_categorical",
        "info",
        g.columns,
        { columns: g.columns.join(", "), kind: g.kind, count: g.columns.length },
        locale,
        g.columns.length,
      ),
    );
  }

  // Key conflicts (FR-37)
  for (const k of ctx.keyConflicts ?? []) {
    out.push(
      result(
        "key_conflict",
        "info",
        [k.key, k.attr],
        { key: k.key, attr: k.attr, count: k.keys, total: k.totalKeys },
        locale,
        k.keys,
      ),
    );
  }

  // ID gaps (FR-38)
  for (const g of ctx.idGaps ?? []) {
    out.push(
      result("id_gaps", "info", [g.column], { column: g.column, count: g.gaps, min: g.min, max: g.max }, locale, g.gaps),
    );
  }

  return out;
}

/** FR-26 data health. */
export function healthStatus(checks: CheckResult[], ctx: Pick<CheckContext, "rowCount" | "columns">): HealthStatus {
  const attention = checks.filter((c) => c.status === "attention").length;
  const rows = Math.max(ctx.rowCount, 1);
  const dupes = checks
    .filter((c) => (c.id === "exact_duplicates" || c.id === "duplicates_excl_id") && c.status === "attention")
    .reduce((m, c) => Math.max(m, c.value ?? 0), 0);
  const veryMissing = ctx.columns.filter((c) => c.missingCount / rows > HEALTH.columnMissingRatioForPoor).length;
  if (
    attention > HEALTH.attentionForPoor ||
    dupes / rows > HEALTH.duplicateShareForPoor ||
    (ctx.columns.length > 0 && veryMissing / ctx.columns.length > HEALTH.missingColumnShareForPoor)
  ) {
    return "poor";
  }
  if (attention >= 1) return "attention";
  return "good";
}

// ---------------------------------------------------------------------------
// Query-backed checks

export async function duplicatesExcludingId(
  runner: QueryRunner,
  allColumns: string[],
  idColumns: string[],
): Promise<number | undefined> {
  const rest = allColumns.filter((c) => !idColumns.includes(c));
  if (!idColumns.length || !rest.length) return undefined;
  const [r] = await runner.query<{ n: unknown; d: unknown }>(
    `SELECT (SELECT count(*) FROM ${T}) AS n, ` +
      `(SELECT count(*) FROM (SELECT DISTINCT ${rest.map(ident).join(", ")} FROM ${T})) AS d`,
  );
  return toNumber(r.n) - toNumber(r.d);
}

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    const p = this.parent.get(x)!;
    if (p === x) return x;
    const root = this.find(p);
    this.parent.set(x, root);
    return root;
  }
  union(a: string, b: string) {
    this.parent.set(this.find(a), this.find(b));
  }
}

/** FR-34: identical columns and one-to-one column pairs. */
export async function redundantCategorical(
  runner: QueryRunner,
  columns: ColumnProfile[],
): Promise<{ kind: "identical" | "one_to_one"; columns: string[] }[]> {
  const candidates = columns.filter(
    (c) =>
      c.role !== "id" &&
      effectiveType(c) !== "text" &&
      c.uniqueCount > 1 &&
      c.uniqueCount <= CHECKS.pairMaxUnique &&
      (effectiveType(c) !== "numeric" || c.numeric?.lowCardinality || c.role === "code"),
  );
  const pairs: [ColumnProfile, ColumnProfile][] = [];
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      if (candidates[i].uniqueCount === candidates[j].uniqueCount) pairs.push([candidates[i], candidates[j]]);
    }
  }
  const bounded = pairs.slice(0, CHECKS.maxPairs);
  if (!bounded.length) return [];

  const parts: string[] = [];
  bounded.forEach(([a, b], k) => {
    const x = `CAST(${ident(a.name)} AS VARCHAR)`;
    const y = `CAST(${ident(b.name)} AS VARCHAR)`;
    parts.push(`count(*) FILTER (WHERE ${x} IS DISTINCT FROM ${y}) AS ${alias("diff", k)}`);
    parts.push(`count(DISTINCT (${ident(a.name)}, ${ident(b.name)})) AS ${alias("pair", k)}`);
  });
  const [r] = await runner.query<Record<string, unknown>>(`SELECT ${parts.join(", ")} FROM ${T}`);

  const identical = new UnionFind();
  const oneToOne = new UnionFind();
  const identicalMembers = new Set<string>();
  const oneToOneMembers = new Set<string>();
  bounded.forEach(([a, b], k) => {
    const diff = toNumber(r[alias("diff", k)]);
    const pairCount = toNumber(r[alias("pair", k)]);
    if (diff === 0) {
      identical.union(a.name, b.name);
      identicalMembers.add(a.name).add(b.name);
    } else if (pairCount === a.uniqueCount && a.missingCount === b.missingCount) {
      oneToOne.union(a.name, b.name);
      oneToOneMembers.add(a.name).add(b.name);
    }
  });

  const groups = (uf: UnionFind, members: Set<string>) => {
    const map = new Map<string, string[]>();
    const order = columns.map((c) => c.name).filter((n) => members.has(n));
    for (const n of order) {
      const root = uf.find(n);
      map.set(root, [...(map.get(root) ?? []), n]);
    }
    return [...map.values()].filter((g) => g.length > 1);
  };
  return [
    ...groups(identical, identicalMembers).map((g) => ({ kind: "identical" as const, columns: g })),
    ...groups(oneToOne, oneToOneMembers).map((g) => ({ kind: "one_to_one" as const, columns: g })),
  ];
}

/** FR-37: one code value with several values of an attribute that is otherwise determined by it. */
export async function keyConflicts(
  runner: QueryRunner,
  columns: ColumnProfile[],
  rowCount: number,
): Promise<{ key: string; attr: string; keys: number; totalKeys: number }[]> {
  const keys = columns.filter((c) => c.role === "code" && c.uniqueCount > 1);
  const attrs = columns.filter(
    (c) => c.role !== "id" && effectiveType(c) !== "text" && c.uniqueCount > 1 && c.uniqueCount < rowCount * 0.5,
  );
  const out: { key: string; attr: string; keys: number; totalKeys: number }[] = [];
  let budget = CHECKS.maxPairs;
  for (const key of keys) {
    const targets = attrs.filter((a) => a.name !== key.name).slice(0, budget);
    budget -= targets.length;
    if (!targets.length) continue;
    const inner = targets.map((a, i) => `count(DISTINCT ${ident(a.name)}) AS ${alias("a", i)}`).join(", ");
    const outer = targets.map((_, i) => `count(*) FILTER (WHERE ${alias("a", i)} > 1) AS ${alias("k", i)}`).join(", ");
    const [r] = await runner.query<Record<string, unknown>>(
      `SELECT count(*) AS total, ${outer} FROM (SELECT ${ident(key.name)}, ${inner} FROM ${T} ` +
        `WHERE ${ident(key.name)} IS NOT NULL GROUP BY ${ident(key.name)})`,
    );
    const total = toNumber(r.total);
    targets.forEach((a, i) => {
      const n = toNumber(r[alias("k", i)]);
      if (n > 0 && n <= total * CHECKS.keyConflictMaxShare) {
        out.push({ key: key.name, attr: a.name, keys: n, totalKeys: total });
      }
    });
    if (budget <= 0) break;
  }
  return out;
}

/** FR-38: numbers missing from an integer ID sequence. */
export async function idGaps(
  runner: QueryRunner,
  columns: ColumnProfile[],
): Promise<{ column: string; gaps: number; min: number; max: number }[]> {
  const ids = columns.filter((c) => effectiveType(c) === "id" && c.storage === "BIGINT");
  const out: { column: string; gaps: number; min: number; max: number }[] = [];
  for (const c of ids) {
    const x = ident(c.name);
    const [r] = await runner.query<Record<string, unknown>>(
      `SELECT min(${x}) AS mn, max(${x}) AS mx, count(DISTINCT ${x}) AS u FROM ${T}`,
    );
    const min = toNumber(r.mn);
    const max = toNumber(r.mx);
    const u = toNumber(r.u);
    const range = max - min + 1;
    const gaps = range - u;
    // Only sequences that are mostly filled are "sequential IDs".
    if (gaps > 0 && u / range >= 0.5) out.push({ column: c.name, gaps, min, max });
  }
  return out;
}
