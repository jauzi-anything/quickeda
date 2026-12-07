"use client";
// FR-12, FR-29: one card per column with an auto-chosen chart and one insight
// sentence. Charts render only while the card is on screen (TDD 6.2).

import { effectiveType } from "@quick-eda/core";
import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fmtInt, fmtNum, fmtPct } from "../../lib/format";
import { useApp, useColumn } from "../../stores/app";
import { Card, cx, PiiBadge, Stat, TypeBadge } from "../ui";
import { ColumnChart } from "./ColumnChart";

export function ColumnCard({ name }: { name: string }) {
  const { col, stale } = useColumn(name);
  const mode = useApp((s) => s.mode);
  const setVisible = useApp((s) => s.setVisible);
  const openDrawer = useApp((s) => s.openDrawer);
  const filtered = useApp((s) => s.filter.clauses.some((c) => c.column === name));
  const ref = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setOnScreen(entry.isIntersecting);
        setVisible(name, entry.isIntersecting);
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      setVisible(name, false);
    };
  }, [name, setVisible]);

  if (!col) return null;
  const t = effectiveType(col);
  const rows = Math.max(col.rowCount, 1);

  return (
    <Card
      className={cx("flex min-h-[300px] flex-col p-4 scroll-mt-28", filtered && "ring-2 ring-primary-strong")}
      data-testid={`card-${name}`}
      data-stale={stale ? "true" : "false"}
    >
      <div ref={ref} id={`col-${name}`} className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate font-mono text-[14px] font-semibold" title={col.name}>
            {col.name}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <TypeBadge col={col} />
            {col.isPII && <PiiBadge />}
            {filtered && <span className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] font-semibold text-on-primary-container">Active filter</span>}
            {stale && <LoaderCircle size={13} className="animate-spin text-ink-subtle" aria-label="Updating" />}
          </div>
        </div>
        <button
          type="button"
          onClick={() => openDrawer(name)}
          aria-label={`All stats for ${name}`}
          className="tap-inline shrink-0 text-[12px] font-medium text-primary hover:underline"
        >
          All stats →
        </button>
      </div>

      <p className="mt-2 min-h-[40px] text-[13px] leading-[19px] text-ink" data-testid={`insight-${name}`}>
        {col.error ? (
          <span className="inline-flex items-center gap-1 text-error">
            <TriangleAlert size={14} aria-hidden /> Statistics for this column failed.
          </span>
        ) : (
          col.insight?.text
        )}
      </p>

      <div className="mt-1 flex-1">
        {t === "id" ? null : onScreen ? (
          <ColumnChart col={col} />
        ) : (
          <div className="h-[180px] rounded-[8px] bg-surface-container/60" aria-hidden />
        )}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3">
        <Stat label="Missing" value={fmtPct((col.missingCount / rows) * 100)} />
        <Stat label="Unique" value={fmtInt(col.uniqueCount)} />
        {col.numeric && t === "numeric" ? (
          <Stat label="Median" term value={fmtNum(col.numeric.median)} />
        ) : col.categorical?.topN[0] ? (
          <Stat label="Top" value={col.categorical.topN.slice().sort((a, b) => b.count - a.count)[0].value} />
        ) : col.datetime ? (
          <Stat label="Range" value={`${col.datetime.min.slice(0, 10)}…`} />
        ) : (
          <span />
        )}
      </div>
      {mode === "analyst" && col.numeric && t === "numeric" && (
        <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3" data-testid={`analyst-${name}`}>
          <Stat label="Mean" term value={fmtNum(col.numeric.mean)} />
          <Stat label="Std dev" term value={fmtNum(col.numeric.std)} />
          <Stat label="Skewness" term value={col.numeric.skewness.toFixed(2)} />
          <Stat label="Min" value={fmtNum(col.numeric.min)} />
          <Stat label="Max" value={fmtNum(col.numeric.max)} />
          <Stat label="Outliers" term value={fmtInt(col.numeric.outlierCount)} />
        </div>
      )}
      {mode === "analyst" && col.categorical && (t === "categorical" || t === "id") && (
        <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3">
          <Stat label="Cardinality" term value={fmtInt(col.categorical.uniqueCount)} />
          <Stat label="Top-10 share" value={fmtPct(((col.categorical.total - col.categorical.otherCount) / Math.max(col.categorical.total, 1)) * 100)} />
          <Stat label="Storage" value={col.storage} />
        </div>
      )}
    </Card>
  );
}

/** Compact line for identifier columns: they are unique per row, so a chart says nothing. */
export function IdentifierRow({ name }: { name: string }) {
  const { col } = useColumn(name);
  const openDrawer = useApp((s) => s.openDrawer);
  if (!col) return null;
  const nonNull = Math.max(col.rowCount - col.missingCount, 1);
  return (
    <div id={`col-${name}`} data-testid={`card-${name}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 scroll-mt-28">
      <h4 className="min-w-0 truncate font-mono text-[13px] font-semibold">{col.name}</h4>
      <TypeBadge col={col} />
      {col.isPII && <PiiBadge />}
      <span className="font-mono text-[12px] text-ink-muted tnum">
        {fmtPct((col.uniqueCount / nonNull) * 100)} unique · {fmtPct((col.missingCount / Math.max(col.rowCount, 1)) * 100)} missing
      </span>
      <button
        type="button"
        onClick={() => openDrawer(name)}
        aria-label={`All stats for ${name}`}
        className="tap-inline ml-auto text-[12px] font-medium text-primary hover:underline"
      >
        All stats →
      </button>
    </div>
  );
}
