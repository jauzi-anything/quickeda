// ECharts option builders. Charts only ever receive aggregated data (NFR-04).
import type { BarDatum } from "@quick-eda/core";
import type { EChartsOption } from "../../lib/echarts";
import { fmtInt, fmtNum, shortPeriod } from "../../lib/format";

export const C = {
  primary: "#4338CA",
  selected: "#3730A3",
  muted: "#CBD5E1",
  sky: "#0284C7",
  teal: "#0D9488",
  amber: "#D97706",
  rose: "#E11D48",
  slate: "#64748B",
  track: "#E2E8F0",
  ink: "#0F172A",
  inkMuted: "#475569",
};

const font = { fontFamily: "Inter, system-ui, sans-serif", fontSize: 11, color: C.inkMuted };
const tooltip = {
  trigger: "item" as const,
  backgroundColor: "#0F172A",
  borderWidth: 0,
  textStyle: { color: "#F8FAFC", fontSize: 12, fontFamily: "Inter, system-ui, sans-serif" },
  extraCssText: "border-radius:8px;box-shadow:0 10px 25px -5px rgba(15,23,42,.25);",
};

/** Horizontal bar chart for categories (top-N + Other) or natural order. */
export function barOption(
  bars: BarDatum[],
  selected: Set<string>,
  opts: { horizontal?: boolean; total: number },
): EChartsOption {
  const anySelected = selected.size > 0;
  const horizontal = opts.horizontal ?? true;
  const labels = bars.map((b) => b.label);
  const data = bars.map((b) => ({
    value: b.value,
    itemStyle: {
      color:
        b.filterValue === undefined
          ? C.slate
          : anySelected
            ? selected.has(String(b.filterValue))
              ? C.selected
              : C.muted
            : C.primary,
      borderRadius: horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0],
    },
  }));
  const cat = {
    type: "category" as const,
    data: horizontal ? [...labels].reverse() : labels,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { ...font, width: 110, overflow: "truncate" as const, interval: 0 },
  };
  const val = {
    type: "value" as const,
    axisLabel: { ...font, formatter: (v: number) => fmtInt(v) },
    splitLine: { lineStyle: { color: C.track } },
  };
  return {
    animationDuration: 100,
    grid: { left: horizontal ? 118 : 36, right: 16, top: 8, bottom: horizontal ? 20 : 28 },
    tooltip: {
      ...tooltip,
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
): EChartsOption {
  const data = bins.map((b) => ({
    value: b.count,
    itemStyle: {
      color: range ? (b.binEnd > range.min && b.binStart <= range.max ? C.selected : C.muted) : C.primary,
    },
  }));
  return {
    animationDuration: 100,
    grid: { left: 40, right: 12, top: 8, bottom: 28 },
    tooltip: {
      ...tooltip,
      formatter: (p: any) => {
        const b = bins[p.dataIndex];
        return `${label(b.binStart)} – ${label(b.binEnd)}<br/><b>${fmtInt(b.count)}</b> rows`;
      },
    },
    brush: { xAxisIndex: 0, brushType: "lineX", brushMode: "single", throttleType: "debounce", throttleDelay: 150,
      brushStyle: { color: "rgba(67,56,202,0.08)", borderColor: C.primary }, outOfBrush: { colorAlpha: 1 } },
    toolbox: { show: false },
    xAxis: {
      type: "category",
      data: bins.map((b) => label(b.binStart)),
      axisLabel: { ...font, hideOverlap: true },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: C.muted } },
    },
    yAxis: { type: "value", axisLabel: { ...font, formatter: (v: number) => compact(v) }, splitLine: { lineStyle: { color: C.track } } },
    series: [{ type: "bar", data, barCategoryGap: "8%", cursor: "crosshair" }],
  };
}

export function lineOption(series: { period: string; count: number; days: number }[], granularity: string): EChartsOption {
  return {
    animationDuration: 100,
    grid: { left: 44, right: 12, top: 12, bottom: 28 },
    tooltip: {
      ...tooltip,
      trigger: "axis",
      formatter: (p: any) => {
        const s = series[p[0].dataIndex];
        return `<b>${s.period}</b><br/>${fmtInt(s.count)} rows · ${fmtNum(s.count / s.days)} per day`;
      },
    },
    xAxis: {
      type: "category",
      data: series.map((s) => shortPeriod(s.period, granularity)),
      axisLabel: { ...font, hideOverlap: true },
      axisLine: { lineStyle: { color: C.muted } },
    },
    yAxis: { type: "value", axisLabel: { ...font, formatter: (v: number) => compact(v) }, splitLine: { lineStyle: { color: C.track } } },
    series: [
      {
        type: "line",
        data: series.map((s) => s.count),
        smooth: false,
        symbolSize: 5,
        lineStyle: { color: C.teal, width: 2 },
        itemStyle: { color: C.teal },
        areaStyle: { color: "rgba(13,148,136,0.08)" },
      },
    ],
  };
}

export function hourlyOption(byHour: { hour: number; count: number }[], selectedHour?: number): EChartsOption {
  return {
    animationDuration: 100,
    grid: { left: 40, right: 8, top: 8, bottom: 24 },
    tooltip: { ...tooltip, formatter: (p: any) => `${String(p.dataIndex).padStart(2, "0")}:00–${String(p.dataIndex).padStart(2, "0")}:59<br/><b>${fmtInt(p.value)}</b> rows` },
    xAxis: {
      type: "category",
      data: byHour.map((h) => String(h.hour).padStart(2, "0")),
      axisLabel: { ...font, interval: 2 },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: C.muted } },
    },
    yAxis: { type: "value", axisLabel: { ...font, formatter: (v: number) => compact(v) }, splitLine: { lineStyle: { color: C.track } } },
    series: [
      {
        type: "bar",
        cursor: "pointer",
        data: byHour.map((h) => ({
          value: h.count,
          itemStyle: {
            color: selectedHour === undefined ? C.sky : selectedHour === h.hour ? C.selected : C.muted,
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
      ...tooltip,
      formatter: (p: any) => `${escapeHtml(columns[p.value[1]])} × ${escapeHtml(columns[p.value[0]])}<br/><b>r = ${p.value[2]}</b>`,
    },
    xAxis: { type: "category", data: columns, axisLabel: { ...font, rotate: 40, width: 90, overflow: "truncate" }, splitArea: { show: false } },
    yAxis: { type: "category", data: columns, axisLabel: { ...font, width: 100, overflow: "truncate" } },
    visualMap: {
      min: -1,
      max: 1,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 0,
      itemHeight: 120,
      textStyle: font,
      inRange: { color: ["#B45309", "#FCD34D", "#F8FAFC", "#A5B4FC", "#3730A3"] },
    },
    series: [
      {
        type: "heatmap",
        data,
        label: { show: columns.length <= 8, fontSize: 10, formatter: (p: any) => (typeof p.value[2] === "number" ? p.value[2].toFixed(2) : "") },
        itemStyle: { borderColor: "#fff", borderWidth: 1 },
      },
    ],
  };
}

export function scatterOption(points: [number, number][], x: string, y: string): EChartsOption {
  return {
    animation: false,
    grid: { left: 48, right: 12, top: 12, bottom: 36 },
    tooltip: { ...tooltip, formatter: (p: any) => `${escapeHtml(x)}: ${fmtNum(p.value[0])}<br/>${escapeHtml(y)}: ${fmtNum(p.value[1])}` },
    xAxis: { type: "value", name: x, nameLocation: "middle", nameGap: 22, nameTextStyle: font, axisLabel: font, splitLine: { lineStyle: { color: C.track } } },
    yAxis: { type: "value", name: y, nameTextStyle: font, axisLabel: font, splitLine: { lineStyle: { color: C.track } } },
    series: [{ type: "scatter", data: points, symbolSize: 4, itemStyle: { color: "rgba(67,56,202,0.35)" }, large: true }],
  };
}

export function missingOption(items: { name: string; pct: number }[]): EChartsOption {
  return {
    animationDuration: 100,
    grid: { left: 118, right: 40, top: 4, bottom: 20 },
    tooltip: { ...tooltip, formatter: (p: any) => `<b>${escapeHtml(p.name)}</b><br/>${p.value.toFixed(1)}% missing` },
    xAxis: { type: "value", max: 100, axisLabel: { ...font, formatter: "{value}%" }, splitLine: { lineStyle: { color: C.track } } },
    yAxis: {
      type: "category",
      data: items.map((i) => i.name).reverse(),
      axisLabel: { ...font, width: 110, overflow: "truncate" },
      axisTick: { show: false },
      axisLine: { show: false },
    },
    series: [
      {
        type: "bar",
        data: items
          .map((i) => ({ value: i.pct, itemStyle: { color: i.pct > 30 ? C.amber : i.pct > 0 ? C.sky : C.muted, borderRadius: [0, 3, 3, 0] } }))
          .reverse(),
        barMaxWidth: 14,
        label: { show: true, position: "right", fontSize: 10, color: C.inkMuted, formatter: (p: any) => `${p.value.toFixed(1)}%` },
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
    tooltip: { ...tooltip, formatter: () => `min ${fmtNum(s.min)} · Q1 ${fmtNum(s.q1)} · median ${fmtNum(s.median)} · Q3 ${fmtNum(s.q3)} · max ${fmtNum(s.max)}` },
    xAxis: { type: "value", axisLabel: font, splitLine: { show: false }, scale: true },
    yAxis: { type: "category", data: [""], show: false },
    series: [
      {
        type: "boxplot",
        data: [[lo, s.q1, s.median, s.q3, hi]],
        itemStyle: { color: "#EEF2FF", borderColor: C.primary },
        boxWidth: [12, 22],
      },
    ],
  };
}

function compact(v: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);
}

export function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
