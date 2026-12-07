// Shared data model for Quick EDA (TDD section 7).
// Everything here is plain JSON so it can cross the worker boundary.

export type ColumnType =
  | "numeric"
  | "categorical"
  | "datetime"
  | "time"
  | "boolean"
  | "text"
  | "id";

export type ColumnRole = "measure" | "code" | "id" | "attribute";

export type PiiKind = "email" | "phone" | "nik" | "person_name";

/** Physical storage type of a column in the typed DuckDB table. */
export type StorageType = "VARCHAR" | "DOUBLE" | "BIGINT" | "TIMESTAMP" | "TIME" | "BOOLEAN";

export interface HistogramBin {
  binStart: number;
  binEnd: number;
  count: number;
}

export interface NumericStats {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  std: number;
  q1: number;
  q3: number;
  p90: number;
  skewness: number;
  outlierCount: number;
  lowerFence: number;
  upperFence: number;
  histogram: HistogramBin[];
  /** True when the column has <= 10 distinct values and is shown as a bar chart. */
  lowCardinality: boolean;
}

export interface CategoricalStats {
  uniqueCount: number;
  topN: { value: string; count: number }[];
  otherCount: number;
  /** Non-missing rows the shares are computed from. */
  total: number;
  /** FR-36: natural order of the values (days, months, day segments). */
  naturalOrder?: string[];
}

export type Granularity = "day" | "week" | "month" | "year";

export interface DatetimeStats {
  min: string;
  max: string;
  granularity: Granularity;
  dateOnly: boolean;
  distinctDays: number;
  /** Number of empty periods between min and max (FR-11). */
  missingPeriods: number;
  /** Granularity the missing periods were counted at. */
  gapGranularity: "day" | "month";
  series: { period: string; count: number; days: number }[];
}

export interface TimeStats {
  earliest: string;
  latest: string;
  byHour: { hour: number; count: number }[];
  peakHour: number;
}

export interface BooleanStats {
  trueCount: number;
  falseCount: number;
  trueLabel: string;
  falseLabel: string;
}

export interface TextStats {
  avgLength: number;
  maxLength: number;
  lengthHistogram: HistogramBin[];
}

export interface ColumnProfile {
  name: string;
  /** Position of the column in the source file. */
  index: number;
  detectedType: ColumnType;
  overrideType?: ColumnType;
  role: ColumnRole;
  storage: StorageType;
  isPII: boolean;
  piiKind?: PiiKind;
  rowCount: number;
  missingCount: number;
  uniqueCount: number;
  whitespaceCount: number;
  whitespaceValues: number;
  whitespaceExample?: string;
  numeric?: NumericStats;
  categorical?: CategoricalStats;
  datetime?: DatetimeStats;
  time?: TimeStats;
  boolean?: BooleanStats;
  text?: TextStats;
  insight?: Insight;
  /** Set when stats for this column failed; the rest of the dashboard still renders. */
  error?: string;
}

export type CheckId =
  | "constant"
  | "high_missing"
  | "exact_duplicates"
  | "duplicates_excl_id"
  | "whitespace"
  | "skewed"
  | "high_cardinality"
  | "imbalanced"
  | "redundant_numeric"
  | "redundant_categorical"
  | "key_conflict"
  | "id_gaps";

export type CheckStatus = "passed" | "attention" | "info";

export interface CheckResult {
  id: CheckId;
  status: CheckStatus;
  columns: string[];
  value?: number;
  /** Template parameters, rendered into text by the insight layer. */
  params: Record<string, string | number>;
  title: string;
  why: string;
  action: string;
  technicalDetail?: string;
}

export interface Insight {
  key: string;
  score: number;
  text: string;
  params: Record<string, string | number>;
  targetColumn?: string;
}

export type HealthStatus = "good" | "attention" | "poor";

export interface SourceInfo {
  fileName: string;
  fileSizeBytes: number;
  format: "csv" | "xlsx";
  sheet?: string;
  delimiter?: string;
  hasHeader?: boolean;
}

export interface Overview {
  rowCount: number;
  columnCount: number;
  missingCells: number;
  totalCells: number;
  exactDuplicates: number;
}

export interface CorrelationMatrix {
  columns: string[];
  matrix: number[][];
}

export interface DatasetProfile {
  source: SourceInfo;
  rowCount: number;
  filteredRowCount: number;
  columnCount: number;
  overview: Overview;
  columns: ColumnProfile[];
  correlation?: CorrelationMatrix;
  checks: CheckResult[];
  health: HealthStatus;
  summary: Insight[];
}

export type FilterClause =
  | { column: string; op: "eq"; value: string | number | boolean; part?: "hour" }
  | { column: string; op: "in"; values: (string | number)[] }
  | { column: string; op: "between"; min: number; max: number };

export interface FilterState {
  clauses: FilterClause[];
}

export type ChartKind =
  | "histogram"
  | "boxplot"
  | "bar"
  | "line"
  | "heatmap"
  | "scatter"
  | "missing"
  | "hourly"
  | "none";

export interface ChartSpec {
  id: string;
  kind: ChartKind;
  columns: string[];
  data: unknown;
}

/** Minimal database interface. DuckDB (WASM or Node) is injected through it. */
export interface QueryRunner {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}
