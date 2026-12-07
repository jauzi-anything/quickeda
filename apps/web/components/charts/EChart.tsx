"use client";
// React wrapper around a modular ECharts instance. The chart is created only
// while mounted; resizes follow the container via ResizeObserver.

import { useEffect, useRef } from "react";
import { echarts, type EChartsOption } from "../../lib/echarts";

type Handler = (params: any, chart: echarts.ECharts) => void;

export interface EChartProps {
  option: EChartsOption;
  height: number;
  onClick?: Handler;
  onBrushEnd?: Handler;
  brushX?: boolean;
  ariaLabel: string;
  className?: string;
}

export function EChart({ option, height, onClick, onBrushEnd, brushX, ariaLabel, className }: EChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const handlers = useRef({ onClick, onBrushEnd });
  handlers.current = { onClick, onBrushEnd };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    chart.on("click", (p) => handlers.current.onClick?.(p, chart));
    chart.on("brushEnd", (p) => handlers.current.onBrushEnd?.(p, chart));
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption(option, { notMerge: true, lazyUpdate: true });
    if (brushX) {
      chart.dispatchAction({
        type: "takeGlobalCursor",
        key: "brush",
        brushOption: { brushType: "lineX", brushMode: "single" },
      });
    }
  }, [option, brushX]);

  return <div ref={ref} role="img" aria-label={ariaLabel} className={className} style={{ height, width: "100%" }} />;
}
