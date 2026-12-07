/// <reference lib="webworker" />
// Engine worker: DuckDB-WASM + @quick-eda/core profiler (TDD sections 2, 5, 6).
// Created lazily on the first file selection. Raw data never leaves this worker:
// the main thread only receives aggregated, PII-masked JSON.

import * as duckdb from "@duckdb/duckdb-wasm";
import {
  CancelledError,
  IngestError,
  loadCsvRaw,
  maskChecks,
  maskColumn,
  maskRows,
  Profiler,
  type ColumnProfile,
  type ColumnType,
  type CorrelationMatrix,
  type DatasetProfile,
  type FilterState,
  type Insight,
  type Locale,
  type Overview,
  type ProgressEvent,
  type QueryRunner,
} from "@quick-eda/core";
import * as Comlink from "comlink";
import { DUCKDB_VERSION } from "../lib/duckdb-version";
import { ExcelError, listSheets, sheetToCsv, type SheetInfo } from "./excel";

export type { SheetInfo } from "./excel";

export interface EngineError {
  code: string;
  message: string;
  /** Raw engine message for the collapsed "Technical detail". */
  detail?: string;
}

export type LoadResult =
  | { kind: "profile"; profile: DatasetProfile }
  | { kind: "sheets"; sheets: SheetInfo[]; error?: EngineError }
  | { kind: "error"; error: EngineError };

export interface RecomputeResult {
  queryId: number;
  stale: boolean;
  overview?: Overview;
  columns?: ColumnProfile[];
  summary?: Insight;
}

let db: duckdb.AsyncDuckDB | undefined;
let conn: duckdb.AsyncDuckDBConnection | undefined;
let profiler: Profiler | undefined;
let locale: Locale = "en";
let latestQueryId = 0;
let excelBytes: Uint8Array | undefined;
let excelFile: { name: string; size: number } | undefined;
let excelSheets: SheetInfo[] = [];
const revealed = new Set<string>();

async function getConnection(): Promise<duckdb.AsyncDuckDBConnection> {
  if (conn) return conn;
  const base = `${self.location.origin}/duckdb/${DUCKDB_VERSION}`;
  const bundle = await duckdb.selectBundle({
    mvp: { mainModule: `${base}/duckdb-mvp.wasm`, mainWorker: `${base}/duckdb-browser-mvp.worker.js` },
    eh: { mainModule: `${base}/duckdb-eh.wasm`, mainWorker: `${base}/duckdb-browser-eh.worker.js` },
  });
  const worker = new Worker(bundle.mainWorker!);
  db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  // No persistence of any kind (ADR-005).
  await db.open({ path: ":memory:", query: { castBigIntToDouble: true } });
  conn = await db.connect();
  return conn;
}

function plain(value: unknown): unknown {
  if (typeof value === "bigint") return Number(value);
  if (value && typeof value === "object") {
    if (Array.isArray(value)) return value.map(plain);
    const v = value as { toArray?: () => unknown[]; toJSON?: () => unknown };
    // Arrow vectors (LIST results) and structs
    if (typeof v.toArray === "function" && !(value instanceof Date)) return Array.from(v.toArray()).map(plain);
  }
  return value;
}

function rows<T>(table: { toArray(): { toJSON(): Record<string, unknown> }[] }): T[] {
  return table.toArray().map((r) => {
    const o = r.toJSON();
    for (const k of Object.keys(o)) o[k] = plain(o[k]);
    return o as T;
  });
}

function runnerFor(c: duckdb.AsyncDuckDBConnection): QueryRunner {
  return {
    async query<T>(sql: string, params?: unknown[]): Promise<T[]> {
      if (params && params.length) {
        const stmt = await c.prepare(sql);
        try {
          return rows<T>(await stmt.query(...params));
        } finally {
          await stmt.close();
        }
      }
      return rows<T>(await c.query(sql));
    },
  };
}

async function reset(): Promise<void> {
  profiler = undefined;
  revealed.clear();
  excelBytes = undefined;
  excelSheets = [];
  if (conn) {
    await conn.query("DROP TABLE IF EXISTS data; DROP TABLE IF EXISTS raw;").catch(() => undefined);
  }
  if (db) await db.dropFiles().catch(() => undefined);
}

function toError(e: unknown): EngineError {
  if (e instanceof IngestError) return { code: e.code, message: e.message, detail: e.detail };
  if (e instanceof ExcelError) return { code: e.code, message: e.message };
  const msg = e instanceof Error ? e.message : String(e);
  if (/memory|Out of Memory|allocation|RangeError: Array buffer/i.test(msg)) {
    return {
      code: "out_of_memory",
      message: "The browser ran out of memory while reading this file. Try a smaller file or save it as CSV.",
    };
  }
  return {
    code: "unknown",
    message: "Something went wrong while reading this file. Try saving it again as CSV (UTF-8), or try a sample dataset.",
    detail: msg.split("\n")[0],
  };
}

function present(profile: DatasetProfile): DatasetProfile {
  const columns = profile.columns.map((c) => maskColumn(c, revealed.has(c.name)));
  const checks = maskChecks(profile.checks, profile.columns, revealed, locale);
  const summary = profiler
    ? [profiler.summaryFor(columns, profile.rowCount, profile.filteredRowCount, checks, profile.health)]
    : profile.summary;
  return { ...profile, columns, checks, summary };
}

async function profileCsv(
  fileName: string,
  size: number,
  register: (db: duckdb.AsyncDuckDB) => Promise<string>,
  onProgress?: (e: ProgressEvent) => void,
  format: "csv" | "xlsx" = "csv",
  sheet?: string,
): Promise<DatasetProfile> {
  const c = await getConnection();
  const path = await register(db!);
  profiler = new Profiler(runnerFor(c), locale);
  if (format === "csv") {
    return profiler.loadCsv(path, { fileName, fileSizeBytes: size }, onProgress);
  }
  await loadCsvRaw(runnerFor(c), path, { delimiter: ",", hasHeader: true });
  return profiler.fromRaw({ fileName, fileSizeBytes: size, format: "xlsx", sheet }, {}, onProgress);
}

const api = {
  async loadFile(file: File, loc: Locale, onProgress?: (e: ProgressEvent) => void): Promise<LoadResult> {
    try {
      locale = loc;
      await reset();
      const isExcel = /\.xlsx$/i.test(file.name);
      const isOldExcel = /\.xls$/i.test(file.name);
      if (isOldExcel) {
        throw new ExcelError("unsupported", "Old .xls files are not supported. Save the file as .xlsx or CSV and try again.");
      }
      if (isExcel) {
        onProgress?.({ stage: "reading" });
        excelBytes = new Uint8Array(await file.arrayBuffer());
        excelFile = { name: file.name, size: file.size };
        excelSheets = listSheets(excelBytes);
        return { kind: "sheets", sheets: excelSheets };
      }
      const profile = await profileCsv(
        file.name,
        file.size,
        async (d) => {
          await d.registerFileHandle("input.csv", file, duckdb.DuckDBDataProtocol.BROWSER_FILEREADER, true);
          return "input.csv";
        },
        onProgress,
      );
      return { kind: "profile", profile: present(profile) };
    } catch (e) {
      return { kind: "error", error: toError(e) };
    }
  },

  async loadSheet(name: string, onProgress?: (e: ProgressEvent) => void): Promise<LoadResult> {
    const sheet = excelSheets.find((s) => s.name === name);
    if (!excelBytes || !sheet || !excelFile) {
      return { kind: "error", error: { code: "unknown", message: "Choose the file again." } };
    }
    try {
      onProgress?.({ stage: "reading" });
      const { csv } = sheetToCsv(excelBytes, sheet);
      const file = excelFile;
      const profile = await profileCsv(
        file.name,
        file.size,
        async (d) => {
          await d.dropFile("sheet.csv").catch(() => undefined);
          await d.registerFileText("sheet.csv", csv);
          return "sheet.csv";
        },
        onProgress,
        "xlsx",
        name,
      );
      // Free the workbook buffer once the data is in DuckDB (TDD 8.1 step 5).
      excelBytes = undefined;
      await db?.dropFile("sheet.csv").catch(() => undefined);
      return { kind: "profile", profile: present(profile) };
    } catch (e) {
      const err = toError(e);
      if (err.code === "not_a_table") {
        excelSheets = excelSheets.map((s) => (s.name === name ? { ...s, likelyData: false } : s));
        return {
          kind: "sheets",
          sheets: excelSheets,
          error: { code: "not_a_table", message: `"${name}" does not look like a data table. Choose another sheet.` },
        };
      }
      return { kind: "error", error: err };
    }
  },

  /** Crossfilter recompute for visible columns (TDD 5.2, 6.2). */
  async recompute(queryId: number, filter: FilterState, columns: string[], withOverview: boolean): Promise<RecomputeResult> {
    latestQueryId = Math.max(latestQueryId, queryId);
    if (!profiler?.profile) return { queryId, stale: true };
    const isCurrent = () => queryId === latestQueryId;
    try {
      const base = profiler.profile;
      const overview = withOverview ? await profiler.overview(filter, { isCurrent }) : undefined;
      const cols = columns.length ? await profiler.columnStats(columns, filter, { isCurrent }) : [];
      if (!isCurrent()) return { queryId, stale: true };
      const masked = cols.map((c) => maskColumn(c, revealed.has(c.name)));
      const summary =
        overview &&
        profiler.summaryFor(
          masked.length ? masked : base.columns.map((c) => maskColumn(c, revealed.has(c.name))),
          base.rowCount,
          overview.rowCount,
          maskChecks(base.checks, base.columns, revealed, locale),
          base.health,
          base.columnCount,
        );
      return { queryId, stale: false, overview, columns: masked, summary };
    } catch (e) {
      if (e instanceof CancelledError) return { queryId, stale: true };
      throw e;
    }
  },

  async overrideType(column: string, type: ColumnType, filter: FilterState): Promise<{ base: ColumnProfile; view: ColumnProfile } | undefined> {
    if (!profiler) return undefined;
    const view = await profiler.overrideType(column, type, filter);
    const base = profiler.profile?.columns.find((c) => c.name === column);
    if (!view || !base) return undefined;
    return { base: maskColumn(base, revealed.has(column)), view: maskColumn(view, revealed.has(column)) };
  },

  async preview(filter: FilterState): Promise<{ columns: string[]; rows: (string | null)[][] }> {
    if (!profiler) return { columns: [], rows: [] };
    const p = await profiler.preview(filter);
    return { columns: p.columns, rows: maskRows(profiler.columnMeta(), p.rows, revealed) };
  },

  async scatter(x: string, y: string, filter: FilterState): Promise<[number, number][]> {
    return profiler ? profiler.scatter(x, y, filter) : [];
  },

  async correlation(filter: FilterState): Promise<CorrelationMatrix | undefined> {
    return profiler?.correlation(filter);
  },

  /** FR-23 toggle: reveal or hide PII values; no new query needed. */
  async setReveal(reveal: boolean): Promise<DatasetProfile | undefined> {
    revealed.clear();
    if (reveal && profiler) for (const c of profiler.columnMeta()) if (c.isPII) revealed.add(c.name);
    return profiler?.profile ? present(profiler.profile) : undefined;
  },

  async setLocale(loc: Locale): Promise<DatasetProfile | undefined> {
    locale = loc;
    const p = profiler?.relocalize(loc);
    return p ? present(p) : undefined;
  },
};

export type EngineApi = typeof api;

Comlink.expose(api);
