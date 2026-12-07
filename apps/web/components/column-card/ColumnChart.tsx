"use client";
// Chart for one column, chosen by the rule engine (TDD 8.5), with crossfilter
// interactions: click a bar to filter, brush a histogram to filter a range (FR-19).

import { barData, chartKindFor, type ColumnProfile, type FilterClause } from "@quick-eda/core";
import { useMemo } from "react";
import { useApp } from "../../stores/app";
import { EChart } from "../charts/EChart";
import { barOption, histogramOption, hourlyOption, lineOption } from "../charts/options";

export function ColumnChart({ col, height = 180 }: { col: ColumnProfile; height?: number }) {
  const clauses = useApp((s) => s.filter.clauses);
  const toggle = useApp((s) => s.toggleFilter);
  const setColumnFilter = useApp((s) => s.setColumnFilter);
  const own = clauses.filter((c) => c.column === col.name);
  const kind = chartKindFor(col);
  const total = Math.max(col.rowCount - col.missingCount, 0);

  const selected = useMemo(() => {
    const s = new Set<string>();
    for (const c of own) if (c.op === "eq") s.add(String(c.value));
    return s;
  }, [own]);
  const range = own.find((c): c is Extract<FilterClause, { op: "between" }> => c.op === "between");
  const hour = own.find((c) => c.op === "eq" && c.part === "hour") as Extract<FilterClause, { op: "eq" }> | undefined;

  const bars = useMemo(() => (kind === "bar" ? barData(col, "Other") : []), [kind, col]);
  // Ordered values (numbers, days, months) read left to right; categories as horizontal bars.
  const horizontal = !(col.numeric?.lowCardinality || col.categorical?.naturalOrder);
  const option = useMemo(() => {
    switch (kind) {
      case "bar":
        return barOption(bars, selected, { total, horizontal });
      case "histogram":
        if (col.numeric) return histogramOption(col.numeric.histogram, range ? { min: range.min, max: range.max } : undefined);
        return histogramOption(col.text?.lengthHistogram ?? [], undefined, (v) => `${Math.round(v)} ch`);
      case "line":
        return lineOption(col.datetime?.series ?? [], col.datetime?.granularity ?? "month");
      case "hourly":
        return hourlyOption(col.time?.byHour ?? [], hour ? Number(hour.value) : undefined);
      default:
        return undefined;
    }
  }, [kind, bars, selected, total, col, range, hour, horizontal]);

  if (!option) return null;

  const label = `${kind} chart of ${col.name}`;
  if (kind === "bar") {
    const h = horizontal ? Math.max(height, Math.min(bars.length, 11) * 22 + 30) : height;
    return (
      <EChart
        option={option}
        height={h}
        ariaLabel={label}
        onClick={(p) => {
          const bar = bars[horizontal ? bars.length - 1 - p.dataIndex : p.dataIndex];
          if (!bar || bar.filterValue === undefined) return;
          toggle({ column: col.name, op: "eq", value: bar.filterValue });
        }}
      />
    );
  }
  if (kind === "hourly") {
    return (
      <EChart
        option={option}
        height={height}
        ariaLabel={label}
        onClick={(p) => toggle({ column: col.name, op: "eq", value: p.dataIndex, part: "hour" })}
      />
    );
  }
  if (kind === "histogram" && col.numeric) {
    const bins = col.numeric.histogram;
    return (
      <EChart
        option={option}
        height={height}
        ariaLabel={`${label}. Drag across the chart to filter a range.`}
        brushX
        onBrushEnd={(p, chart) => {
          const area = p.areas?.[0];
          if (!area?.coordRange) {
            setColumnFilter(undefined, col.name);
            return;
          }
          const [a, b] = area.coordRange as [number, number];
          const lo = bins[Math.max(0, Math.min(a, b))];
          const hi = bins[Math.min(bins.length - 1, Math.max(a, b))];
          if (!lo || !hi) return;
          chart.dispatchAction({ type: "brush", areas: [] });
          setColumnFilter({ column: col.name, op: "between", min: lo.binStart, max: hi.binEnd }, col.name);
        }}
      />
    );
  }
  return <EChart option={option} height={height} ariaLabel={label} />;
}
