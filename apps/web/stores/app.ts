// App state (Zustand). All computation is triggered by user events (TDD 6.1):
// file.selected, sheet.selected, filter.changed, columnType.overridden,
// viewMode.changed, pii.toggled, session.cleared. No timers except the 150 ms
// filter debounce.
"use client";

import {
  toggleClause,
  type ColumnProfile,
  type ColumnType,
  type DatasetProfile,
  type FilterClause,
  type FilterState,
  type Insight,
  type Locale,
  type Overview,
  type ProgressStage,
} from "@quick-eda/core";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { Comlink, getEngine, terminateEngine } from "../lib/engine";
import type { EngineError, LoadResult, SheetInfo } from "../workers/engine.worker";

export const LIMITS = { csvBytes: 200 * 1024 * 1024, xlsxBytes: 30 * 1024 * 1024 };

export type Status = "idle" | "loading" | "sheets" | "ready" | "error";
export type Mode = "summary" | "analyst";

interface View {
  overview: Overview;
  summary?: Insight;
  columns: Record<string, ColumnProfile>;
  /** filterVersion each column was computed for; anything else is stale. */
  fresh: Record<string, number>;
}

interface AppState {
  status: Status;
  stage?: ProgressStage;
  fileName?: string;
  fileSize?: number;
  error?: EngineError;
  sheets: SheetInfo[];
  sheetError?: string;
  base?: DatasetProfile;
  filter: FilterState;
  filterVersion: number;
  queryId: number;
  view?: View;
  pendingFilter: boolean;
  visible: Set<string>;
  mode: Mode;
  locale: Locale;
  reveal: boolean;
  drawer?: string;
  /** One-line confirmation shown on the landing page after a session is wiped. */
  notice?: string;

  loadFile(file: File): Promise<void>;
  loadSample(url: string, name: string): Promise<void>;
  chooseSheet(name: string): Promise<void>;
  cancelSheets(): void;
  toggleFilter(clause: FilterClause): void;
  setColumnFilter(clause: FilterClause | undefined, column: string): void;
  removeFilter(index: number): void;
  clearFilters(): void;
  setVisible(column: string, visible: boolean): void;
  setMode(mode: Mode): void;
  setLocale(locale: Locale): Promise<void>;
  setReveal(reveal: boolean): Promise<void>;
  overrideType(column: string, type: ColumnType): Promise<void>;
  openDrawer(column?: string): void;
  clearSession(notice?: string): void;
}

const EMPTY_FILTER: FilterState = { clauses: [] };
let debounce: ReturnType<typeof setTimeout> | undefined;
let lazyQueue = new Set<string>();
let lazyScheduled = false;

function overviewOf(p: DatasetProfile): Overview {
  return p.overview;
}

export const useApp = create<AppState>((set, get) => {
  const progress = Comlink.proxy((e: { stage: ProgressStage }) => set({ stage: e.stage }));

  function applyLoad(result: LoadResult) {
    if (result.kind === "profile") {
      set({
        status: "ready",
        base: result.profile,
        stage: "done",
        sheets: [],
        sheetError: undefined,
        filter: EMPTY_FILTER,
        filterVersion: 0,
        view: undefined,
        error: undefined,
      });
    } else if (result.kind === "sheets") {
      set({ status: "sheets", sheets: result.sheets, sheetError: result.error?.message, stage: undefined });
    } else {
      // A failed load leaves nothing useful in the worker; free it.
      terminateEngine();
      set({ status: "error", error: result.error, stage: undefined });
    }
  }

  /** Ask the worker for the given columns under the current filter. */
  async function request(columns: string[], withOverview: boolean) {
    const { filter, queryId, filterVersion } = get();
    if (!filter.clauses.length) return;
    const res = await getEngine().recompute(queryId, filter, columns, withOverview);
    if (res.stale || res.queryId !== get().queryId) return; // superseded (TC-RES-03)
    const prev = get().view;
    const cols = { ...(prev?.columns ?? {}) };
    const fresh = { ...(prev?.fresh ?? {}) };
    for (const c of res.columns ?? []) {
      cols[c.name] = c;
      fresh[c.name] = filterVersion;
    }
    set({
      pendingFilter: withOverview ? false : get().pendingFilter,
      view: {
        overview: res.overview ?? prev?.overview ?? overviewOf(get().base!),
        summary: res.summary ?? prev?.summary,
        columns: cols,
        fresh,
      },
    });
  }

  function onFilterChanged(next: FilterState) {
    const queryId = get().queryId + 1;
    const filterVersion = get().filterVersion + 1;
    if (debounce) clearTimeout(debounce);
    if (!next.clauses.length) {
      set({ filter: next, queryId, filterVersion, view: undefined, pendingFilter: false });
      return;
    }
    set({ filter: next, queryId, filterVersion, pendingFilter: true });
    debounce = setTimeout(() => {
      debounce = undefined;
      void request([...get().visible], true);
    }, 150);
  }

  function scheduleLazy(column: string) {
    lazyQueue.add(column);
    if (lazyScheduled) return;
    lazyScheduled = true;
    queueMicrotask(() => {
      lazyScheduled = false;
      const cols = [...lazyQueue];
      lazyQueue = new Set();
      if (cols.length && !debounce) void request(cols, false);
    });
  }

  async function startLoad(file: File) {
    const isExcel = /\.xlsx?$/i.test(file.name);
    const limit = isExcel ? LIMITS.xlsxBytes : LIMITS.csvBytes;
    set({ notice: undefined });
    if (file.size === 0) {
      set({ status: "error", error: { code: "empty_file", message: "The file is empty." }, fileName: file.name });
      return;
    }
    if (file.size > limit) {
      const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
      set({
        status: "error",
        fileName: file.name,
        error: {
          code: "too_large",
          message: `${file.name} is ${mb(file.size)}. The limit for ${isExcel ? "Excel" : "CSV"} files is ${mb(limit)}.`,
        },
      });
      return;
    }
    if (!/\.(csv|tsv|txt|xlsx|xls)$/i.test(file.name)) {
      set({
        status: "error",
        fileName: file.name,
        error: { code: "unsupported", message: "Only CSV and Excel (.xlsx) files are supported." },
      });
      return;
    }
    set({
      status: "loading",
      stage: "reading",
      fileName: file.name,
      fileSize: file.size,
      error: undefined,
      base: undefined,
      view: undefined,
      filter: EMPTY_FILTER,
      drawer: undefined,
      reveal: false,
    });
    const result = await getEngine().loadFile(file, get().locale, progress);
    applyLoad(result);
  }

  return {
    status: "idle",
    sheets: [],
    filter: EMPTY_FILTER,
    filterVersion: 0,
    queryId: 0,
    pendingFilter: false,
    visible: new Set(),
    mode: "summary",
    locale: "en",
    reveal: false,

    loadFile: startLoad,

    async loadSample(url, name) {
      set({ status: "loading", stage: "reading", fileName: name, error: undefined });
      const res = await fetch(url);
      const blob = await res.blob();
      await startLoad(new File([blob], name, { type: "text/csv" }));
    },

    async chooseSheet(name) {
      set({ status: "loading", stage: "reading", sheetError: undefined });
      applyLoad(await getEngine().loadSheet(name, progress));
    },

    cancelSheets() {
      get().clearSession();
    },

    toggleFilter(clause) {
      onFilterChanged(toggleClause(get().filter, clause));
    },

    setColumnFilter(clause, column) {
      const rest = get().filter.clauses.filter((c) => c.column !== column);
      onFilterChanged({ clauses: clause ? [...rest, clause] : rest });
    },

    removeFilter(index) {
      onFilterChanged({ clauses: get().filter.clauses.filter((_, i) => i !== index) });
    },

    clearFilters() {
      onFilterChanged(EMPTY_FILTER);
    },

    setVisible(column, visible) {
      const s = new Set(get().visible);
      if (visible) s.add(column);
      else s.delete(column);
      set({ visible: s });
      const { filter, view, filterVersion } = get();
      // Off-screen cards stay stale until they scroll into view (TDD 6.2).
      if (visible && filter.clauses.length && view?.fresh[column] !== filterVersion) scheduleLazy(column);
    },

    setMode(mode) {
      // Pure re-render; no worker call (TC-RES-04).
      set({ mode });
    },

    async setLocale(locale) {
      set({ locale });
      if (get().base) {
        const base = await getEngine().setLocale(locale);
        if (base) set({ base });
        refreshView();
      }
    },

    async setReveal(reveal) {
      set({ reveal });
      const base = await getEngine().setReveal(reveal);
      if (base) set({ base });
      refreshView();
    },

    async overrideType(column, type) {
      const res = await getEngine().overrideType(column, type, get().filter);
      if (!res) return;
      const base = get().base!;
      const columns = base.columns.map((c) => (c.name === column ? res.base : c));
      const view = get().view;
      set({
        base: { ...base, columns },
        view: view
          ? { ...view, columns: { ...view.columns, [column]: res.view }, fresh: { ...view.fresh, [column]: get().filterVersion } }
          : view,
      });
    },

    openDrawer(column) {
      set({ drawer: column });
    },

    clearSession(notice) {
      if (debounce) clearTimeout(debounce);
      terminateEngine();
      set({
        status: "idle",
        stage: undefined,
        fileName: undefined,
        fileSize: undefined,
        error: undefined,
        sheets: [],
        sheetError: undefined,
        base: undefined,
        view: undefined,
        filter: EMPTY_FILTER,
        filterVersion: 0,
        pendingFilter: false,
        drawer: undefined,
        reveal: false,
        visible: new Set(),
        notice,
      });
    },
  };

  function refreshView() {
    const { filter } = get();
    if (!filter.clauses.length) return;
    set({ filterVersion: get().filterVersion + 1, queryId: get().queryId + 1, pendingFilter: true });
    void request([...get().visible], true);
  }
});

/** Column profile to display: filtered view when fresh, else base (marked stale). */
export function useColumn(name: string): { col?: ColumnProfile; stale: boolean; base?: ColumnProfile } {
  return useApp(
    useShallow((s) => {
    const base = s.base?.columns.find((c) => c.name === name);
    if (!s.filter.clauses.length) return { col: base, stale: false, base };
    const v = s.view?.columns[name];
    const fresh = s.view?.fresh[name] === s.filterVersion;
    return { col: v ?? base, stale: !fresh, base };
    }),
  );
}
