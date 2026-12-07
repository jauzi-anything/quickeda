// Chart selection per column (TDD 8.5).

import { CHARTS } from "../checks/thresholds";
import { effectiveType } from "../profile/stats";
import type { ChartKind, ChartSpec, ColumnProfile, CorrelationMatrix } from "../types";

export function chartKindFor(col: ColumnProfile): ChartKind {
  const t = effectiveType(col);
  switch (t) {
    case "numeric":
      return col.numeric?.lowCardinality ? "bar" : "histogram";
    case "categorical":
    case "boolean":
      return "bar";
    case "datetime":
      return "line";
    case "time":
      return "hourly";
    case "text":
      return "histogram";
    case "id":
    default:
      return "none";
  }
}

export interface BarDatum {
  label: string;
  value: number;
  /** Raw value used for filtering; undefined for the "Other" bucket. */
  filterValue?: string | number | boolean;
}

/** Bar data for categorical-like columns: top-N plus "Other" (NFR-04). */
export function barData(col: ColumnProfile, otherLabel = "Other"): BarDatum[] {
  const t = effectiveType(col);
  if (t === "boolean" && col.boolean) {
    return [
      { label: col.boolean.trueLabel, value: col.boolean.trueCount, filterValue: true },
      { label: col.boolean.falseLabel, value: col.boolean.falseCount, filterValue: false },
    ];
  }
  const c = col.categorical;
  if (!c) return [];
  const numericValues = t === "numeric";
  const bars: BarDatum[] = c.topN.map((x) => ({
    label: x.value,
    value: x.count,
    filterValue: numericValues ? Number(x.value) : x.value,
  }));
  if (c.otherCount > 0) bars.push({ label: otherLabel, value: c.otherCount });
  return bars;
}

export function chartSpecFor(col: ColumnProfile): ChartSpec {
  const kind = chartKindFor(col);
  let data: unknown = null;
  switch (kind) {
    case "bar":
      data = barData(col);
      break;
    case "histogram":
      data = col.numeric?.histogram ?? col.text?.lengthHistogram ?? [];
      break;
    case "line":
      data = col.datetime?.series ?? [];
      break;
    case "hourly":
      data = col.time?.byHour ?? [];
      break;
  }
  return { id: `col:${col.name}`, kind, columns: [col.name], data };
}

/** Top correlated pairs for scatter plots (FR-16), strongest first. */
export function topCorrelatedPairs(
  corr: CorrelationMatrix | undefined,
  max: number = CHARTS.scatterMaxPairs,
): { x: string; y: string; r: number }[] {
  if (!corr) return [];
  const pairs: { x: string; y: string; r: number }[] = [];
  for (let i = 0; i < corr.columns.length; i++) {
    for (let j = i + 1; j < corr.columns.length; j++) {
      const r = corr.matrix[i][j];
      if (Number.isFinite(r)) pairs.push({ x: corr.columns[i], y: corr.columns[j], r });
    }
  }
  return pairs.sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, max);
}
