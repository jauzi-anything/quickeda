// Profiler: orchestrates ingest, statistics, checks and insights against an
// injected QueryRunner. One instance per loaded dataset.

import {
  duplicatesExcludingId,
  evaluateChecks,
  healthStatus,
  idGaps,
  keyConflicts,
  redundantCategorical,
} from "../checks/checks";
import { roleForType, storageForType } from "../detect/classify";
import { buildWhere, type WhereClause } from "../filter/buildWhere";
import { buildSummary, columnInsights } from "../insight/generate";
import type { Locale } from "../insight/templates";
import { ident } from "../sql";
import type {
  CheckResult,
  ColumnProfile,
  ColumnType,
  CorrelationMatrix,
  DatasetProfile,
  FilterState,
  Granularity,
  HealthStatus,
  Overview,
  QueryRunner,
  SourceInfo,
} from "../types";
import {
  DATA_TABLE,
  detectAndMaterialize,
  loadCsvRaw,
  overrideColumnStorage,
  sniffCsv,
  type IngestedColumn,
} from "./ingest";
import {
  basicCounts,
  booleanStats,
  categoricalStats,
  correlationMatrix,
  datetimeStats,
  effectiveType,
  numericStats,
  overviewCounts,
  previewRows,
  scatterSample,
  textStats,
  timeStats,
  whitespaceCounts,
  type BinSpec,
} from "./stats";

export type ProgressStage = "reading" | "detecting" | "statistics" | "checks" | "done";

export interface ProgressEvent {
  stage: ProgressStage;
  rowCount?: number;
  columnCount?: number;
}

export type ProgressFn = (e: ProgressEvent) => void;

/** Thrown when a newer request superseded this one (TDD 6.2). */
export class CancelledError extends Error {
  constructor() {
    super("cancelled");
    this.name = "CancelledError";
  }
}

export interface ProfilerOptions {
  locale?: Locale;
  /** Return false to abort between queries (stale request). */
  isCurrent?: () => boolean;
}

export class Profiler {
  private columns: ColumnProfile[] = [];
  private bins = new Map<string, BinSpec>();
  private boolLabels = new Map<string, [string, string]>();
  private granularity = new Map<string, Granularity>();
  private base?: DatasetProfile;
  /** Number of statistic queries issued; used by tests to verify incremental recompute. */
  public queryCount = 0;
  private runner: QueryRunner;

  constructor(
    runner: QueryRunner,
    private locale: Locale = "en",
  ) {
    // Count queries without changing the runner's behaviour.
    this.runner = {
      query: (sql, params) => {
        this.queryCount++;
        return runner.query(sql, params);
      },
    };
  }

  get profile(): DatasetProfile | undefined {
    return this.base;
  }

  setLocale(locale: Locale) {
    this.locale = locale;
  }

  /** CSV path: sniff, load, detect types, profile. */
  async loadCsv(path: string, source: Omit<SourceInfo, "format">, onProgress?: ProgressFn): Promise<DatasetProfile> {
    onProgress?.({ stage: "reading" });
    const sniff = await sniffCsv(this.runner, path);
    await loadCsvRaw(this.runner, path, sniff);
    return this.fromRaw(
      { ...source, format: "csv", delimiter: sniff.delimiter, hasHeader: sniff.hasHeader },
      { semicolonFile: sniff.delimiter === ";" },
      onProgress,
    );
  }

  /** Continue from an already-loaded `raw` table (used by the Excel path). */
  async fromRaw(source: SourceInfo, opts: { semicolonFile?: boolean } = {}, onProgress?: ProgressFn): Promise<DatasetProfile> {
    onProgress?.({ stage: "detecting" });
    const ingested = await detectAndMaterialize(this.runner, opts);
    onProgress?.({ stage: "statistics", rowCount: ingested.rowCount, columnCount: ingested.columns.length });
    this.columns = ingested.columns.map((c) => this.initialColumn(c, ingested.rowCount));
    this.bins.clear();
    this.granularity.clear();
    await this.computeColumns(this.columns.map((c) => c.name), undefined, true);
    onProgress?.({ stage: "checks" });
    this.base = await this.assemble(source);
    onProgress?.({ stage: "done", rowCount: this.base.rowCount, columnCount: this.base.columnCount });
    return this.base;
  }

  private initialColumn(c: IngestedColumn, rowCount: number): ColumnProfile {
    if (c.boolPair) this.boolLabels.set(c.name, c.boolPair);
    return {
      name: c.name,
      index: c.index,
      detectedType: c.classification.type,
      role: c.classification.role,
      storage: c.classification.storage,
      isPII: c.classification.isPII,
      piiKind: c.classification.piiKind,
      rowCount,
      missingCount: 0,
      uniqueCount: 0,
      whitespaceCount: 0,
      whitespaceValues: 0,
    };
  }

  private check(opts?: ProfilerOptions) {
    if (opts?.isCurrent && !opts.isCurrent()) throw new CancelledError();
  }

  /**
   * Compute statistics for the given columns under a filter. Each column ignores
   * its own filter clause so the full distribution stays visible (crossfilter).
   */
  private async computeColumns(
    names: string[],
    filter: FilterState | undefined,
    initial: boolean,
    opts?: ProfilerOptions,
  ): Promise<ColumnProfile[]> {
    const byName = new Map(this.columns.map((c) => [c.name, c]));
    const targets = names.map((n) => byName.get(n)).filter((c): c is ColumnProfile => !!c);

    // Group columns by their effective WHERE clause so stats can be batched.
    const groups = new Map<string, { where: WhereClause; cols: ColumnProfile[] }>();
    for (const col of targets) {
      const where = buildWhere(filter, col.name);
      const key = where.sql + JSON.stringify(where.params);
      const g = groups.get(key) ?? { where, cols: [] };
      g.cols.push(col);
      groups.set(key, g);
    }

    const results: ColumnProfile[] = [];
    for (const { where, cols } of groups.values()) {
      this.check(opts);
      const counts = await this.countsFor(cols.map((c) => c.name), where);
      if (initial) {
        const varchar = cols.filter((c) => c.storage === "VARCHAR").map((c) => c.name);
        const ws = await whitespaceCounts(this.runner, varchar);
        for (const c of cols) {
          const w = ws[c.name];
          if (w) {
            c.whitespaceCount = w.rows;
            c.whitespaceValues = w.values;
            c.whitespaceExample = w.example;
          }
        }
      }

      const numericCols = cols.filter((c) => effectiveType(c) === "numeric");
      let numeric: Awaited<ReturnType<typeof numericStats>> = {};
      let numericError: string | undefined;
      try {
        numeric = await numericStats(
          this.runner,
          numericCols.map((c) => ({ column: c.name, bins: this.bins.get(c.name), integer: c.storage === "BIGINT" })),
          where,
        );
      } catch (e) {
        numericError = String(e instanceof Error ? e.message : e);
      }

      for (const col of cols) {
        this.check(opts);
        const next: ColumnProfile = {
          ...col,
          rowCount: counts.rows,
          missingCount: counts.missing[col.name] ?? 0,
          uniqueCount: counts.unique[col.name] ?? 0,
          numeric: undefined,
          categorical: undefined,
          datetime: undefined,
          time: undefined,
          boolean: undefined,
          text: undefined,
          error: effectiveType(col) === "numeric" ? numericError : undefined,
        };
        try {
          await this.fillStats(next, where, numeric);
        } catch (e) {
          if (e instanceof CancelledError) throw e;
          next.error = String(e instanceof Error ? e.message : e);
        }
        next.insight = columnInsights(next, counts.rows, this.locale)[0];
        results.push(next);
        if (initial) Object.assign(col, next);
      }
    }
    // Keep the requested order.
    const order = new Map(names.map((n, i) => [n, i]));
    return results.sort((a, b) => (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0));
  }

  private async countsFor(names: string[], where: WhereClause) {
    // basicCounts takes a FilterState; build the query directly for a WHERE.
    const parts = ["count(*) AS total_rows"];
    names.forEach((c, i) => {
      parts.push(`count(*) - count(${ident(c)}) AS m_${i}`, `count(DISTINCT ${ident(c)}) AS u_${i}`);
    });
    const [r] = await this.runner.query<Record<string, unknown>>(
      `SELECT ${parts.join(", ")} FROM ${DATA_TABLE} ${where.sql}`,
      where.params,
    );
    const missing: Record<string, number> = {};
    const unique: Record<string, number> = {};
    names.forEach((c, i) => {
      missing[c] = Number(r[`m_${i}`]);
      unique[c] = Number(r[`u_${i}`]);
    });
    return { rows: Number(r.total_rows), missing, unique };
  }

  private async fillStats(
    col: ColumnProfile,
    where: WhereClause,
    numeric: Awaited<ReturnType<typeof numericStats>>,
  ): Promise<void> {
    const t = effectiveType(col);
    switch (t) {
      case "numeric": {
        const n = numeric[col.name];
        if (!n) break;
        const { bins, ...stats } = n;
        if (!this.bins.has(col.name)) this.bins.set(col.name, bins);
        col.numeric = stats;
        if (stats.lowCardinality || col.role === "code") {
          col.categorical = await categoricalStats(this.runner, col.name, where, { numericOrder: true });
        }
        break;
      }
      case "categorical":
        col.categorical = await categoricalStats(this.runner, col.name, where, {
          numericOrder: col.role === "code" && col.storage !== "VARCHAR",
        });
        break;
      case "boolean":
        col.boolean = await booleanStats(this.runner, col.name, where, this.boolLabels.get(col.name));
        break;
      case "datetime": {
        const d = await datetimeStats(this.runner, col.name, where, this.granularity.get(col.name));
        if (d && !this.granularity.has(col.name)) this.granularity.set(col.name, d.granularity);
        col.datetime = d;
        break;
      }
      case "time":
        col.time = await timeStats(this.runner, col.name, where);
        break;
      case "text": {
        const tx = await textStats(this.runner, col.name, where, this.bins.get(col.name));
        const { bins, ...stats } = tx;
        if (!this.bins.has(col.name)) this.bins.set(col.name, bins);
        col.text = stats;
        break;
      }
      case "id":
        break;
    }
  }

  private measureColumns(): string[] {
    return this.columns
      .filter((c) => effectiveType(c) === "numeric" && c.role === "measure")
      .map((c) => c.name);
  }

  private async assemble(source: SourceInfo): Promise<DatasetProfile> {
    const names = this.columns.map((c) => c.name);
    const ov = await overviewCounts(this.runner, names, undefined);
    const rowCount = ov.rows;
    const correlation = await correlationMatrix(this.runner, this.measureColumns(), undefined);
    const idColumns = this.columns.filter((c) => effectiveType(c) === "id").map((c) => c.name);
    const duplicatesExclId = await duplicatesExcludingId(this.runner, names, idColumns);
    const redundantGroups = await redundantCategorical(this.runner, this.columns);
    const conflicts = await keyConflicts(this.runner, this.columns, rowCount);
    const gaps = await idGaps(this.runner, this.columns);
    const ctx = {
      rowCount,
      columns: this.columns,
      correlation,
      exactDuplicates: ov.exactDuplicates,
      duplicatesExclId,
      idColumns,
      redundantGroups,
      keyConflicts: conflicts,
      idGaps: gaps,
    };
    const checks = evaluateChecks(ctx, this.locale);
    const health = healthStatus(checks, ctx);
    const overview: Overview = {
      rowCount,
      columnCount: names.length,
      missingCells: ov.missingCells,
      totalCells: rowCount * names.length,
      exactDuplicates: ov.exactDuplicates,
    };
    this.checkCtx = ctx;
    const profile: DatasetProfile = {
      source,
      rowCount,
      filteredRowCount: rowCount,
      columnCount: names.length,
      overview,
      columns: this.columns.map((c) => ({ ...c })),
      correlation,
      checks,
      health,
      summary: [],
    };
    profile.summary = [this.summaryFor(profile.columns, rowCount, rowCount, checks, health)];
    return profile;
  }

  private checkCtx?: Parameters<typeof evaluateChecks>[0];

  /** Re-render all check texts and insights in another language without queries. */
  relocalize(locale: Locale): DatasetProfile | undefined {
    this.locale = locale;
    if (!this.base || !this.checkCtx) return this.base;
    const checks = evaluateChecks({ ...this.checkCtx, columns: this.columns }, locale);
    const columns = this.columns.map((c) => ({
      ...c,
      insight: columnInsights(c, c.rowCount, locale)[0],
    }));
    this.base = {
      ...this.base,
      checks,
      columns,
      summary: [this.summaryFor(columns, this.base.rowCount, this.base.rowCount, checks, this.base.health)],
    };
    return this.base;
  }

  summaryFor(
    columns: ColumnProfile[],
    rowCount: number,
    filteredRowCount: number,
    checks: CheckResult[],
    health: HealthStatus,
    columnCount = columns.length,
  ) {
    const insights = columns
      .map((c) => c.insight)
      .filter((i): i is NonNullable<typeof i> => !!i);
    return buildSummary({ rowCount, filteredRowCount, columnCount, columns, checks, health, insights }, this.locale);
  }

  /** Crossfilter recompute for a set of (visible) columns. */
  async columnStats(names: string[], filter: FilterState | undefined, opts?: ProfilerOptions): Promise<ColumnProfile[]> {
    return this.computeColumns(names, filter, false, opts);
  }

  /** Overview KPIs for the current filter. */
  async overview(filter: FilterState | undefined, opts?: ProfilerOptions): Promise<Overview> {
    this.check(opts);
    const names = this.columns.map((c) => c.name);
    const ov = await overviewCounts(this.runner, names, filter);
    return {
      rowCount: ov.rows,
      columnCount: names.length,
      missingCells: ov.missingCells,
      totalCells: ov.rows * names.length,
      exactDuplicates: ov.exactDuplicates,
    };
  }

  /** FR-10: change a column's type; only that column is recomputed. */
  async overrideType(column: string, type: ColumnType, filter?: FilterState): Promise<ColumnProfile | undefined> {
    const col = this.columns.find((c) => c.name === column);
    if (!col) return undefined;
    const storage =
      type === "id" || type === "categorical"
        ? col.storage === "BIGINT" || col.storage === "DOUBLE"
          ? col.storage
          : "VARCHAR"
        : storageForType(type);
    if (storage !== col.storage) {
      await overrideColumnStorage(this.runner, column, type, storage);
      col.storage = storage;
      if (type === "boolean") this.boolLabels.set(column, ["true", "false"]);
    }
    col.overrideType = type === col.detectedType ? undefined : type;
    col.role = roleForType(type, col.role);
    this.bins.delete(column);
    this.granularity.delete(column);
    const [full] = await this.computeColumns([column], undefined, true);
    if (this.base) {
      this.base.columns = this.base.columns.map((c) => (c.name === column ? { ...full } : c));
    }
    if (filter?.clauses.length) {
      const [filtered] = await this.computeColumns([column], filter, false);
      return filtered;
    }
    return full;
  }

  async preview(filter: FilterState | undefined, limit?: number) {
    const names = this.columns.map((c) => c.name);
    return { columns: names, rows: await previewRows(this.runner, names, filter, limit) };
  }

  async scatter(x: string, y: string, filter: FilterState | undefined) {
    return scatterSample(this.runner, x, y, filter);
  }

  async correlation(filter: FilterState | undefined): Promise<CorrelationMatrix | undefined> {
    return correlationMatrix(this.runner, this.measureColumns(), filter);
  }

  columnMeta(): ColumnProfile[] {
    return this.columns;
  }
}

export { basicCounts };
