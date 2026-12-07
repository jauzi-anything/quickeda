"use client";
// Column detail drawer: every statistic, type override (FR-10), keyboard-operable
// filters as an alternative to clicking charts (NFR-08).

import { effectiveType, type ColumnType } from "@quick-eda/core";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fmtInt, fmtNum, fmtPct } from "../../lib/format";
import { useApp, useColumn } from "../../stores/app";
import { EChart } from "../charts/EChart";
import { boxplotOption } from "../charts/options";
import { Button, PiiBadge, Stat, TYPE_META, TypeBadge } from "../ui";
import { ColumnChart } from "./ColumnChart";

const TYPES: ColumnType[] = ["numeric", "categorical", "datetime", "time", "boolean", "text", "id"];

export function ColumnDrawer() {
  const name = useApp((s) => s.drawer);
  const close = useApp((s) => s.openDrawer);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!name) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(undefined);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [name, close]);

  if (!name) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <button type="button" aria-label="Close details" className="absolute inset-0 bg-ink/20" onClick={() => close(undefined)} />
      <div
        ref={ref}
        tabIndex={-1}
        className="animate-drawer relative h-full w-full max-w-[560px] overflow-y-auto border-l border-line bg-surface p-6 shadow-[var(--shadow-overlay)] outline-none"
      >
        <DrawerBody name={name} onClose={() => close(undefined)} />
      </div>
    </div>
  );
}

function DrawerBody({ name, onClose }: { name: string; onClose: () => void }) {
  const { col } = useColumn(name);
  const override = useApp((s) => s.overrideType);
  const setColumnFilter = useApp((s) => s.setColumnFilter);
  const toggle = useApp((s) => s.toggleFilter);
  const allChecks = useApp((s) => s.base?.checks);
  const checks = (allChecks ?? []).filter((c) => c.status !== "passed" && c.columns.includes(name));
  const [busy, setBusy] = useState(false);
  const [lo, setLo] = useState("");
  const [hi, setHi] = useState("");
  if (!col) return null;
  const t = effectiveType(col);
  const rows = Math.max(col.rowCount, 1);
  const n = col.numeric;

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="drawer-title" className="truncate font-mono text-[18px] font-semibold">
            {col.name}
          </h2>
          <div className="mt-1 flex items-center gap-2">
            <TypeBadge col={col} />
            {col.isPII && <PiiBadge />}
            {col.overrideType && <span className="text-[12px] text-ink-subtle">detected as {TYPE_META[col.detectedType].label}</span>}
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded-[8px] p-1.5 text-ink-muted hover:bg-surface-container" aria-label="Close">
          <X size={18} aria-hidden />
        </button>
      </div>

      {col.insight && <p className="mt-3 text-[15px] leading-[22px]">{col.insight.text}</p>}

      {checks.map((c, i) => (
        <div key={i} className="mt-3 rounded-[8px] border border-[#FDE68A] bg-warning-container/60 p-3 text-[13px]">
          <div className="font-semibold">{c.title}</div>
          <div className="text-ink-muted">{c.action}</div>
          {c.technicalDetail && <div className="mt-1 font-mono text-[12px] text-ink-subtle">{c.technicalDetail}</div>}
        </div>
      ))}

      <label className="mt-5 flex items-center gap-2 text-[13px]">
        <span className="font-medium">Column type</span>
        <select
          value={t}
          disabled={busy}
          onChange={async (e) => {
            setBusy(true);
            await override(name, e.target.value as ColumnType);
            setBusy(false);
          }}
          className="h-8 rounded-[8px] border border-line-strong bg-surface px-2 text-[13px]"
          data-testid="type-select"
        >
          {TYPES.map((ty) => (
            <option key={ty} value={ty}>
              {TYPE_META[ty].label}
            </option>
          ))}
        </select>
        {busy && <span className="text-ink-subtle">Recomputing…</span>}
      </label>

      <h3 className="mt-6 text-[13px] font-semibold uppercase tracking-[0.3px] text-ink-subtle">Distribution</h3>
      {t !== "id" && <ColumnChart col={col} height={220} />}
      {n && t === "numeric" && <EChart option={boxplotOption(n)} height={70} ariaLabel={`Box plot of ${col.name}`} />}

      <h3 className="mt-6 text-[13px] font-semibold uppercase tracking-[0.3px] text-ink-subtle">All statistics</h3>
      <div className="mt-2 grid grid-cols-3 gap-4">
        <Stat label="Count" value={fmtInt(col.rowCount - col.missingCount)} />
        <Stat label="Missing" value={`${fmtInt(col.missingCount)} (${fmtPct((col.missingCount / rows) * 100)})`} />
        <Stat label="Unique" value={fmtInt(col.uniqueCount)} />
        {n && (
          <>
            <Stat label="Mean" term value={fmtNum(n.mean)} />
            <Stat label="Median" term value={fmtNum(n.median)} />
            <Stat label="Std dev" term value={fmtNum(n.std)} />
            <Stat label="Min" value={fmtNum(n.min)} />
            <Stat label="Q1" value={fmtNum(n.q1)} />
            <Stat label="Q3" value={fmtNum(n.q3)} />
            <Stat label="P90" value={fmtNum(n.p90)} />
            <Stat label="Max" value={fmtNum(n.max)} />
            <Stat label="Skewness" term value={Number.isFinite(n.skewness) ? n.skewness.toFixed(2) : "–"} />
            <Stat label="IQR" term value={fmtNum(n.q3 - n.q1)} />
            <Stat label="Upper fence" value={fmtNum(n.upperFence)} />
            <Stat label="Outliers" term value={fmtInt(n.outlierCount)} />
          </>
        )}
        {col.datetime && (
          <>
            <Stat label="From" value={col.datetime.min.slice(0, col.datetime.dateOnly ? 10 : 19)} />
            <Stat label="To" value={col.datetime.max.slice(0, col.datetime.dateOnly ? 10 : 19)} />
            <Stat label="Distinct days" value={fmtInt(col.datetime.distinctDays)} />
            <Stat label={`Empty ${col.datetime.gapGranularity}s`} value={fmtInt(col.datetime.missingPeriods)} />
          </>
        )}
        {col.time && (
          <>
            <Stat label="Earliest" value={col.time.earliest} />
            <Stat label="Latest" value={col.time.latest} />
            <Stat label="Peak hour" value={`${String(col.time.peakHour).padStart(2, "0")}:00`} />
          </>
        )}
        {col.text && (
          <>
            <Stat label="Avg length" value={fmtNum(col.text.avgLength)} />
            <Stat label="Max length" value={fmtInt(col.text.maxLength)} />
          </>
        )}
        {col.whitespaceCount > 0 && <Stat label="Stray spaces" value={`${fmtInt(col.whitespaceCount)} rows`} />}
      </div>

      {col.categorical && col.categorical.topN.length > 0 && (
        <>
          <h3 className="mt-6 text-[13px] font-semibold uppercase tracking-[0.3px] text-ink-subtle">Most frequent values</h3>
          <table className="mt-2 w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-ink-subtle">
                <th className="py-1.5 font-medium">Value</th>
                <th className="py-1.5 text-right font-medium">Count</th>
                <th className="py-1.5 text-right font-medium">Share</th>
                <th className="py-1.5" />
              </tr>
            </thead>
            <tbody>
              {col.categorical.topN.map((v) => (
                <tr key={v.value} className="border-b border-line/60">
                  <td className="max-w-[220px] truncate py-1.5 font-mono" title={v.value}>
                    {JSON.stringify(v.value).slice(1, -1)}
                  </td>
                  <td className="py-1.5 text-right font-mono tnum">{fmtInt(v.count)}</td>
                  <td className="py-1.5 text-right font-mono tnum">{fmtPct((v.count / rows) * 100)}</td>
                  <td className="py-1.5 text-right">
                    {!col.isPII && (
                      <button
                        type="button"
                        className="text-[12px] font-medium text-primary hover:underline"
                        onClick={() => toggle({ column: name, op: "eq", value: t === "numeric" ? Number(v.value) : v.value })}
                      >
                        Filter
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {n && t === "numeric" && (
        <form
          className="mt-6 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const min = Number(lo === "" ? n.min : lo);
            const max = Number(hi === "" ? n.max : hi);
            if (Number.isFinite(min) && Number.isFinite(max)) setColumnFilter({ column: name, op: "between", min, max }, name);
          }}
        >
          <label className="text-[12px] text-ink-muted">
            Min
            <input value={lo} onChange={(e) => setLo(e.target.value)} placeholder={fmtNum(n.min)} inputMode="decimal" className="mt-0.5 block h-8 w-28 rounded-[8px] border border-line-strong px-2 font-mono text-[13px]" />
          </label>
          <label className="text-[12px] text-ink-muted">
            Max
            <input value={hi} onChange={(e) => setHi(e.target.value)} placeholder={fmtNum(n.max)} inputMode="decimal" className="mt-0.5 block h-8 w-28 rounded-[8px] border border-line-strong px-2 font-mono text-[13px]" />
          </label>
          <Button type="submit" size="sm">
            Filter range
          </Button>
        </form>
      )}
    </>
  );
}
