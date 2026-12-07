"use client";
// FR-13 heatmap and FR-16 scatter plots for the strongest pairs. Loaded when
// the section scrolls into view, and again when the filter changes.

import { topCorrelatedPairs } from "@quick-eda/core";
import { useEffect, useRef, useState } from "react";
import { getEngine } from "../../lib/engine";
import { useApp } from "../../stores/app";
import { EChart } from "../charts/EChart";
import { heatmapOption, scatterOption } from "../charts/options";
import { Card, SectionTitle, Term } from "../ui";

export function Relationships() {
  const corr = useApp((s) => s.base?.correlation);
  const filter = useApp((s) => s.filter);
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [points, setPoints] = useState<Record<string, [number, number][]>>({});
  const all = topCorrelatedPairs(corr);
  const strongest = all[0];
  const pairs = all.filter((p) => Math.abs(p.r) >= 0.1);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const key = JSON.stringify(filter);
  useEffect(() => {
    if (!visible || !pairs.length) return;
    let cancelled = false;
    (async () => {
      const out: Record<string, [number, number][]> = {};
      for (const p of pairs) out[`${p.x}|${p.y}`] = await getEngine().scatter(p.x, p.y, filter);
      if (!cancelled) setPoints(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, key, corr]);

  return (
    <section aria-labelledby="sec-relationships" ref={ref}>
      <SectionTitle
        id="sec-relationships"
        title="Relationships"
        subtitle="Correlation between numeric measures. ID and code columns are left out."
      />
      {!corr ? (
        <Card className="p-5 text-[13px] text-ink-muted">Fewer than two numeric measures, so there is nothing to correlate.</Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="p-5">
            <h3 className="text-[15px] font-semibold">
              <Term term="correlation">Correlation</Term> heatmap (full dataset)
            </h3>
            {visible && (
              <EChart
                option={heatmapOption(corr.columns, corr.matrix)}
                height={Math.max(corr.columns.length <= 3 ? 220 : 260, corr.columns.length * 30 + 120)}
                ariaLabel={`Correlation heatmap of ${corr.columns.length} numeric columns. ${
                  strongest ? `Strongest pair: ${strongest.x} and ${strongest.y}, r = ${strongest.r.toFixed(2)}.` : ""
                }`}
              />
            )}
          </Card>
          <div className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {pairs.length === 0 && (
              <Card className="p-5 text-[13px] sm:col-span-2 xl:col-span-1 2xl:col-span-2">
                <p className="font-semibold">No meaningful relationships</p>
                <p className="mt-1 text-ink-muted">
                  {strongest
                    ? `The strongest pair, ${strongest.x} and ${strongest.y}, has r = ${strongest.r.toFixed(2)}. Values between −0.1 and 0.1 mean the columns move independently, so no scatter plots are drawn.`
                    : "The numeric columns move independently, so no scatter plots are drawn."}
                </p>
              </Card>
            )}
            {pairs.map((p) => (
              <Card key={`${p.x}|${p.y}`} className="p-4">
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="truncate font-mono font-medium">
                    {p.x} × {p.y}
                  </span>
                  <span className="font-mono text-ink-muted tnum">r = {p.r.toFixed(3)}</span>
                </div>
                {visible && points[`${p.x}|${p.y}`] && (
                  <EChart option={scatterOption(points[`${p.x}|${p.y}`], p.x, p.y)} height={200} ariaLabel={`Scatter plot of ${p.x} and ${p.y}`} />
                )}
              </Card>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
