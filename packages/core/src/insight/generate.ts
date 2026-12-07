// Deterministic insight rules (FR-25, FR-29; TDD 8.6, ADR-008).

import { effectiveType } from "../profile/stats";
import type { CheckResult, ColumnProfile, HealthStatus, Insight } from "../types";
import { fmtDate, fmtPeriod } from "./format";
import { buildText, type Locale } from "./templates";

type Params = Record<string, string | number>;

function make(key: string, score: number, params: Params, locale: Locale, column: string): Insight {
  return { key, score, params, text: buildText(locale).insight(key, params), targetColumn: column };
}

/** Best contiguous window of `size` hours by row count. */
export function peakWindow(byHour: { hour: number; count: number }[], size = 4): { a: number; b: number; count: number } {
  let best = { a: 0, b: size - 1, count: -1 };
  for (let start = 0; start + size <= 24; start++) {
    let sum = 0;
    for (let h = start; h < start + size; h++) sum += byHour[h]?.count ?? 0;
    if (sum > best.count) best = { a: start, b: start + size - 1, count: sum };
  }
  return best;
}

/** All insights for one column, best first. `rows` is the row count of the current view. */
export function columnInsights(col: ColumnProfile, rows: number, locale: Locale = "en"): Insight[] {
  const out: Insight[] = [];
  const t = effectiveType(col);
  const name = col.name;
  if (rows <= 0) return out;
  const share = (count: number) => (count / rows) * 100;

  if (t === "id") {
    const nonNull = rows - col.missingCount;
    out.push(make("id.unique", 0.1, { pct: nonNull > 0 ? (col.uniqueCount / nonNull) * 100 : 0 }, locale, name));
    return out;
  }

  if (col.missingCount / rows > 0.3) {
    out.push(make("text.sparse", 0.5, { pct: share(rows - col.missingCount) }, locale, name));
  }

  if (t === "numeric" && col.numeric) {
    const s = col.numeric;
    if (s.lowCardinality && col.categorical?.topN.length) {
      const top = [...col.categorical.topN].sort((a, b) => b.count - a.count)[0];
      const pct = share(top.count);
      out.push(make("num.lowcard", 0.45 + pct / 500, { top: top.value, pct }, locale, name));
    } else if (s.skewness > 2) {
      out.push(make("num.skewed", 0.75, { p90: s.p90, max: s.max }, locale, name));
    } else if (Number.isFinite(s.median)) {
      out.push(make("num.symmetric", 0.25, { median: s.median, q1: s.q1, q3: s.q3 }, locale, name));
    }
  }

  if ((t === "categorical" || (t === "numeric" && !col.numeric)) && col.categorical) {
    const c = col.categorical;
    const sorted = [...c.topN].sort((a, b) => b.count - a.count);
    if (c.uniqueCount >= 2 && sorted.length >= 2) {
      const k = Math.min(3, c.uniqueCount, sorted.length);
      const shares = sorted.slice(0, k).map((x) => share(x.count));
      const spread = Math.max(...shares) - Math.min(...shares);
      const gap = shares[0] - shares[1];
      // Near-unique columns (e-mails, phone numbers, free codes) have tiny, even
      // top shares. "Nearly even" is true but says nothing, so report them as
      // many distinct values with a low score instead.
      const nonNull = Math.max(rows - col.missingCount, 1);
      const nearUnique = c.uniqueCount / nonNull > 0.9 || shares[0] < 2;
      if (nearUnique) {
        out.push(make("cat.many", 0.15, { unique: c.uniqueCount, top: sorted[0].value, pct: shares[0] }, locale, name));
      } else if (spread < 3) {
        out.push(
          make("cat.balanced", 0.55, { k, min: Math.min(...shares), max: Math.max(...shares) }, locale, name),
        );
      } else if (gap >= 5) {
        out.push(make("cat.dominant", 0.5 + Math.min(0.3, gap / 100), { top: sorted[0].value, pct: shares[0] }, locale, name));
      } else {
        out.push(
          make("cat.many", 0.2, { unique: c.uniqueCount, top: sorted[0].value, pct: shares[0] }, locale, name),
        );
      }
    }
  }

  if (t === "boolean" && col.boolean) {
    const b = col.boolean;
    out.push(make("bool.share", 0.4, { pct: share(b.trueCount), value: b.trueLabel }, locale, name));
  }

  if (t === "datetime" && col.datetime) {
    const d = col.datetime;
    const series = d.series;
    if (series.length >= 3) {
      const first = series[0];
      const last = series[series.length - 1];
      const ratio = last.count / last.days / (first.count / first.days);
      if (Number.isFinite(ratio) && (ratio >= 1.2 || ratio <= 1 / 1.2)) {
        out.push(
          make(
            "dt.trend",
            0.8,
            {
              ratio,
              first: fmtPeriod(first.period, d.granularity, locale),
              last: fmtPeriod(last.period, d.granularity, locale),
            },
            locale,
            name,
          ),
        );
      }
    }
    const start = fmtDate(d.min, locale);
    const end = fmtDate(d.max, locale);
    if (d.missingPeriods === 0 && d.gapGranularity === "day" && d.distinctDays > 1) {
      out.push(make("dt.complete", 0.6, { start, end }, locale, name));
    } else if (d.missingPeriods > 0) {
      out.push(make("dt.gaps", 0.5, { count: d.missingPeriods, unit: d.gapGranularity, start, end }, locale, name));
    }
  }

  if (t === "time" && col.time) {
    const w = peakWindow(col.time.byHour);
    out.push(
      make("time.peak", 0.7, { h: col.time.peakHour, a: w.a, b: w.b, pct: share(w.count) }, locale, name),
    );
  }

  if (t === "text" && col.text && col.missingCount / rows <= 0.3) {
    out.push(make("text.length", 0.2, { avg: col.text.avgLength, max: col.text.maxLength }, locale, name));
  }

  return out.sort((a, b) => b.score - a.score);
}

export interface SummaryInput {
  rowCount: number;
  filteredRowCount: number;
  /** Total column count of the dataset. Defaults to `columns.length`; pass it when
   * `columns` is only the subset that was recomputed for a filtered view. */
  columnCount?: number;
  columns: ColumnProfile[];
  checks: CheckResult[];
  health: HealthStatus;
  /** Insights per column for the current view. */
  insights: Insight[];
}

/** FR-25 summary: status sentence plus 2–3 top findings. */
export function buildSummary(input: SummaryInput, locale: Locale = "en"): Insight {
  const text = buildText(locale);
  const attention = input.checks.filter((c) => c.status === "attention").length;
  const info = input.checks.filter((c) => c.status === "info").length;
  const dateCol = input.columns.find((c) => effectiveType(c) === "datetime" && c.datetime);
  const top = input.insights
    .filter((i) => i.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const findings = top.map((i) => `${i.targetColumn}: ${i.text}`);
  const params: Params = {
    rows: input.rowCount,
    cols: input.columnCount ?? input.columns.length,
    status: input.health,
    attention,
    info,
  };
  if (input.filteredRowCount !== input.rowCount) params.filtered = input.filteredRowCount;
  if (dateCol?.datetime) {
    params.start = dateCol.datetime.min;
    params.end = dateCol.datetime.max;
  }
  if (findings.length) params.insights = findings.join("; ");
  return { key: "summary", score: 1, params, text: text.summary(params) };
}

export type KpiLevel = "low" | "medium" | "high";

/** FR-27: status label for the missing-cells KPI (0% counts as "Low"). */
export function missingLevel(missingCells: number, totalCells: number): KpiLevel {
  const r = missingCells / Math.max(totalCells, 1);
  if (r < 0.05) return "low";
  if (r < 0.2) return "medium";
  return "high";
}
