// ECharts option builders. Charts only ever receive aggregated data (NFR-04).
import type { BarDatum } from "@quick-eda/core";
import type { EChartsOption } from "../../lib/echarts";
import { fmtInt, fmtNum, shortPeriod } from "../../lib/format";

// Canvas charts cannot use CSS classes, so colours and the font are read from the
// design tokens in globals.css once, at first use. Fallbacks match the tokens.
const FALLBACK = {
  "--color-type-numeric": "#4338ca",
  "--color-type-categorical": "#0369a1",
  "--color-type-datetime": "#0f766e",
  "--color-primary": "#3730a3",
  "--color-primary-container": "#eef2ff",
  "--color-line": "#e2e8f0",
  "--color-line-strong": "#cbd5e1",
  "--color-ink": "#0f172a",
  "--color-ink-muted": "#475569",
  "--color-ink-subtle": "#64748b",
  "--color-canvas": "#f8fafc",
  "--color-surface": "#ffffff",
  "--color-warning": "#b45309",
  "--color-corr-neg": "#b45309",
  "--color-corr-neg-soft": "#fcd34d",
  "--color-corr-pos-soft": "#a5b4fc",
  "--color-corr-pos": "#3730a3",
} as const;
type Token = keyof typeof FALLBACK;

let cache: { tokens: Record<Token, string>; font: string } | undefined;
function theme() {
  if (cache) return cache;
  if (typeof document === "undefined") return { tokens: { ...FALLBACK }, font: "system-ui, sans-serif" };
  const css = getComputedStyle(document.documentElement);
  const tokens: Record<Token, string> = { ...FALLBACK };
  for (const k of Object.keys(FALLBACK) as Token[]) tokens[k] = css.getPropertyValue(k).trim() || FALLBACK[k];
  // next/font registers Inter under a generated family name; use what the body resolves to.
  cache = { tokens, font: getComputedStyle(document.body).fontFamily || "system-ui, sans-serif" };
  return cache;
}
const t = (k: Token) => theme().tokens[k];

/** Mark colour per column type, so a chart matches its column's type badge. */
export type ChartTone = "numeric" | "categorical" | "datetime";
const toneColor = (tone: ChartTone) => t(`--color-type-${tone}` as Token);

function alpha(hex: string, a: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const font = () => ({ fontFamily: theme().font, fontSize: 11, color: t("--color-ink-muted") });
const tooltip = () => ({
  trigger: "item" as const,
  backgroundColor: t("--color-ink"),
  borderWidth: 0,
  textStyle: { color: t("--color-canvas"), fontSize: 12, fontFamily: theme().font },
  extraCssText: "border-radius:8px;box-shadow:0 10px 25px -5px rgba(15,23,42,.25);",
});
const muted = () => t("--color-line-strong");
const track = () => t("--color-line");

/** Horizontal bar chart for categories (top-N + Other) or natural order. */
export function barOption(
  bars: BarDatum[],
  selected: Set<string>,
  opts: { horizontal?: boolean; total: number; tone?: ChartTone },
): EChartsOption {
  const base = toneColor(opts.tone ?? "categorical");
  const anySelected = selected.size > 0;
  const horizontal = opts.horizontal ?? true;
  const labels = bars.map((b) => b.label);
  const data = bars.map((b) => ({
    value: b.value,
    itemStyle: {
      color:
        b.filterValue === undefined
          ? t("--color-ink-subtle")
          : anySelected
            ? selected.has(String(b.filterValue))
              ? base
              : muted()
            : base,
      borderRadius: horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0],
    },
  }));
  const cat = {
    type: "category" as const,
    data: horizontal ? [...labels].reverse() : labels,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { ...font(), width: 110, overflow: "truncate" as const, interval: 0 },
  };
  const val = {
    type: "value" as const,
    axisLabel: { ...font(), formatter: (v: number) => fmtInt(v) },
    splitLine: { lineStyle: { color: track() } },
  };
  return {
    animationDuration: 100,
    grid: { left: horizontal ? 118 : 36, right: 16, top: 8, bottom: horizontal ? 20 : 28 },
    tooltip: {
      ...tooltip(),
      formatter: (p: any) => {
        const pct = opts.total > 0 ? ((p.value / opts.total) * 100).toFixed(1) : "0";
        return `<b>${escapeHtml(p.name)}</b><br/>${fmtInt(p.value)} rows · ${pct}%`;
      },
    },
    xAxis: horizontal ? val : cat,
    yAxis: horizontal ? cat : val,
    series: [{ type: "bar", data: horizontal ? [...data].reverse() : data, barMaxWidth: 22, cursor: "pointer" }],
  };
}

/** Histogram (fixed bins) with an optional highlighted range. */
export function histogramOption(
  bins: { binStart: number; binEnd: number; count: number }[],
  range?: { min: number; max: number },
  label: (v: number) => string = fmtNum,
  tone: ChartTone = "numeric",
): EChartsOption {
  const base = toneColor(tone);
  const data = bins.map((b) => ({
    value: b.count,
    itemStyle: {
      color: range ? (b.binEnd > range.min && b.binStart <= range.max ? base : muted()) : base,
    },
  }));
  return {
    animationDuration: 100,
    grid: { left: 40, right: 12, top: 8, bottom: 28 },
    tooltip: {
      ...tooltip(),
      formatter: (p: any) => {
        const b = bins[p.dataIndex];
        return `${label(b.binStart)} – ${label(b.binEnd)}<br/><b>${fmtInt(b.count)}</b> rows`;
      },
    },
    brush: { xAxisIndex: 0, brushType: "lineX", brushMode: "single", throttleType: "debounce", throttleDelay: 150,
      brushStyle: { color: alpha(base, 0.08), borderColor: base }, outOfBrush: { colorAlpha: 1 } },
    toolbox: { show: false },
    xAxis: {
      type: "category",
      data: bins.map((b) => axisNum(b.binStart, label)),
      axisLabel: { ...font(), hideOverlap: true },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: muted() } },
    },
    yAxis: { type: "value", axisLabel: { ...font(), formatter: (v: number) => compact(v) }, splitLine: { lineStyle: { color: track() } } },
    series: [{ type: "bar", data, barCategoryGap: "8%", cursor: "crosshair" }],
  };
}

export function lineOption(series: { period: string; count: number; days: number }[], granularity: string): EChartsOption {
  return {
    animationDuration: 100,
    grid: { left: 44, right: 12, top: 12, bottom: 28 },
    tooltip: {
      ...tooltip(),
      trigger: "axis",
      formatter: (p: any) => {
        const s = series[p[0].dataIndex];
        return `<b>${s.period}</b><br/>${fmtInt(s.count)} rows · ${fmtNum(s.count / s.days)} per day`;
      },
    },
    xAxis: {
      type: "category",
      data: series.map((s) => shortPeriod(s.period, granularity)),
      axisLabel: { ...font(), hideOverlap: true },
      axisLine: { lineStyle: { color: muted() } },
    },
    yAxis: { type: "value", axisLabel: { ...font(), formatter: (v: number) => compact(v) }, splitLine: { lineStyle: { color: track() } } },
    series: [
      {
        type: "line",
        data: series.map((s) => s.count),
        smooth: false,
        symbolSize: 5,
        lineStyle: { color: toneColor("datetime"), width: 2 },
        itemStyle: { color: toneColor("datetime") },
        areaStyle: { color: alpha(toneColor("datetime"), 0.08) },
      },
    ],
  };
}

export function hourlyOption(byHour: { hour: number; count: number }[], selectedHour?: number): EChartsOption {
  return {
    animationDuration: 100,
    grid: { left: 40, right: 8, top: 8, bottom: 24 },
    tooltip: { ...tooltip(), formatter: (p: any) => `${String(p.dataIndex).padStart(2, "0")}:00–${String(p.dataIndex).padStart(2, "0")}:59<br/><b>${fmtInt(p.value)}</b> rows` },
    xAxis: {
      type: "category",
      data: byHour.map((h) => String(h.hour).padStart(2, "0")),
      axisLabel: { ...font(), interval: 2 },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: muted() } },
    },
    yAxis: { type: "value", axisLabel: { ...font(), formatter: (v: number) => compact(v) }, splitLine: { lineStyle: { color: track() } } },
    series: [
      {
        type: "bar",
        cursor: "pointer",
        data: byHour.map((h) => ({
          value: h.count,
          itemStyle: {
            color: selectedHour === undefined || selectedHour === h.hour ? toneColor("datetime") : muted(),
            borderRadius: [2, 2, 0, 0],
          },
        })),
      },
    ],
  };
}

/** Diverging heatmap for correlations (colorblind-safe indigo ↔ amber). */
export function heatmapOption(columns: string[], matrix: number[][]): EChartsOption {
  const data: [number, number, number | string][] = [];
  matrix.forEach((row, i) => row.forEach((v, j) => data.push([j, i, Number.isFinite(v) ? Number(v.toFixed(3)) : "-"])));
  return {
    animationDuration: 100,
    grid: { left: 110, right: 16, top: 8, bottom: 90 },
    tooltip: {
      ...tooltip(),
      formatter: (p: any) => `${escapeHtml(columns[p.value[1]])} × ${escapeHtml(columns[p.value[0]])}<br/><b>r = ${p.value[2]}</b>`,
    },
    xAxis: { type: "category", data: columns, axisLabel: { ...font(), rotate: 40, width: 90, overflow: "truncate" }, splitArea: { show: false } },
    yAxis: { type: "category", data: columns, axisLabel: { ...font(), width: 100, overflow: "truncate" } },
    visualMap: {
      min: -1,
      max: 1,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 0,
      itemHeight: 120,
      text: ["+1", "−1"],
      textStyle: font(),
      inRange: { color: [t("--color-corr-neg"), t("--color-corr-neg-soft"), t("--color-canvas"), t("--color-corr-pos-soft"), t("--color-corr-pos")] },
    },
    series: [
      {
        type: "heatmap",
        data,
        label: { show: columns.length <= 8, fontSize: 10, formatter: (p: any) => (typeof p.value[2] === "number" ? p.value[2].toFixed(2) : "") },
        itemStyle: { borderColor: t("--color-surface"), borderWidth: 1 },
      },
    ],
  };
}

export function scatterOption(points: [number, number][], x: string, y: string): EChartsOption {
  return {
    animation: false,
    grid: { left: 48, right: 12, top: 12, bottom: 36 },
    tooltip: { ...tooltip(), formatter: (p: any) => `${escapeHtml(x)}: ${fmtNum(p.value[0])}<br/>${escapeHtml(y)}: ${fmtNum(p.value[1])}` },
    xAxis: { type: "value", name: x, nameLocation: "middle", nameGap: 22, nameTextStyle: font(), axisLabel: font(), splitLine: { lineStyle: { color: track() } } },
    yAxis: { type: "value", name: y, nameTextStyle: font(), axisLabel: font(), splitLine: { lineStyle: { color: track() } } },
    series: [{ type: "scatter", data: points, symbolSize: 4, itemStyle: { color: alpha(toneColor("numeric"), 0.35) }, large: true }],
  };
}

export function missingOption(items: { name: string; pct: number }[]): EChartsOption {
  return {
    animationDuration: 100,
    grid: { left: 118, right: 40, top: 4, bottom: 20 },
    tooltip: { ...tooltip(), formatter: (p: any) => `<b>${escapeHtml(p.name)}</b><br/>${p.value.toFixed(1)}% missing` },
    xAxis: { type: "value", max: 100, axisLabel: { ...font(), formatter: "{value}%" }, splitLine: { lineStyle: { color: track() } } },
    yAxis: {
      type: "category",
      data: items.map((i) => i.name).reverse(),
      axisLabel: { ...font(), width: 110, overflow: "truncate" },
      axisTick: { show: false },
      axisLine: { show: false },
    },
    series: [
      {
        type: "bar",
        data: items
          .map((i) => ({ value: i.pct, itemStyle: { color: i.pct > 30 ? t("--color-warning") : i.pct > 0 ? t("--color-ink-subtle") : muted(), borderRadius: [0, 3, 3, 0] } }))
          .reverse(),
        barMaxWidth: 14,
        label: { show: true, position: "right", fontSize: 10, color: t("--color-ink-muted"), formatter: (p: any) => `${p.value.toFixed(1)}%` },
      },
    ],
  };
}

export function boxplotOption(s: { min: number; q1: number; median: number; q3: number; max: number; lowerFence: number; upperFence: number }): EChartsOption {
  const lo = Math.max(s.min, s.lowerFence);
  const hi = Math.min(s.max, s.upperFence);
  return {
    animation: false,
    grid: { left: 12, right: 12, top: 4, bottom: 20 },
    tooltip: { ...tooltip(), formatter: () => `min ${fmtNum(s.min)} · Q1 ${fmtNum(s.q1)} · median ${fmtNum(s.median)} · Q3 ${fmtNum(s.q3)} · max ${fmtNum(s.max)}` },
    xAxis: { type: "value", axisLabel: font(), splitLine: { show: false }, scale: true },
    yAxis: { type: "category", data: [""], show: false },
    series: [
      {
        type: "boxplot",
        data: [[lo, s.q1, s.median, s.q3, hi]],
        itemStyle: { color: t("--color-primary-container"), borderColor: toneColor("numeric") },
        boxWidth: [12, 22],
      },
    ],
  };
}

/** Axis tick for a bin edge: at most 3 significant digits, so ticks read 5.4, 8.9, 12 rather than 5.44, 8.88, 12.32 (exact edges stay in the tooltip). */
function axisNum(v: number, label: (v: number) => string): string {
  if (label !== fmtNum) return label(v);
  const digits = Math.abs(v) < 100 ? 2 : 3;
  return new Intl.NumberFormat("en-US", { maximumSignificantDigits: digits, notation: Math.abs(v) >= 10000 ? "compact" : "standard" }).format(v);
}

function compact(v: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);
}

export function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
