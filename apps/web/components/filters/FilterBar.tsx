"use client";
// FR-20: active filters as removable chips, "Clear all", and filtered row count.

import type { FilterClause } from "@quick-eda/core";
import { Filter, LoaderCircle, X } from "lucide-react";
import { fmtInt, fmtNum } from "../../lib/format";
import { useApp } from "../../stores/app";

export function describeClause(c: FilterClause): string {
  switch (c.op) {
    case "eq":
      return c.part === "hour" ? `${c.column} hour = ${String(c.value).padStart(2, "0")}` : `${c.column} = ${String(c.value)}`;
    case "in":
      return `${c.column} in (${c.values.join(", ")})`;
    case "between":
      return `${c.column} ${fmtNum(c.min)}–${fmtNum(c.max)}`;
  }
}

export function FilterBar() {
  const filter = useApp((s) => s.filter);
  const view = useApp((s) => s.view);
  const total = useApp((s) => s.base?.rowCount ?? 0);
  const pending = useApp((s) => s.pendingFilter);
  const remove = useApp((s) => s.removeFilter);
  const clear = useApp((s) => s.clearFilters);
  if (!filter.clauses.length) return null;
  const rows = view?.overview.rowCount;

  return (
    <div
      className="sticky top-14 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-primary-container/95 px-4 py-2 backdrop-blur lg:px-6"
      aria-label="Active filters"
    >
      <Filter size={15} className="text-primary" aria-hidden />
      <span className="text-[13px] font-medium text-on-primary-container">Active filters:</span>
      {filter.clauses.map((c, i) => (
        <span key={i} className="inline-flex items-center gap-1 rounded-full border border-[#C7D2FE] bg-surface py-0.5 pl-2.5 pr-1 font-mono text-[12px]">
          {describeClause(c)}
          <button
            type="button"
            onClick={() => remove(i)}
            className="rounded-full p-0.5 text-ink-subtle hover:bg-surface-container hover:text-ink"
            aria-label={`Remove filter ${describeClause(c)}`}
          >
            <X size={13} aria-hidden />
          </button>
        </span>
      ))}
      <button type="button" onClick={clear} className="text-[13px] font-medium text-primary hover:underline">
        Clear all
      </button>
      <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[12px] tnum text-on-primary-container" data-testid="filtered-rows" data-pending={pending ? "true" : "false"} aria-live="polite">
        {pending && <LoaderCircle size={13} className="animate-spin" aria-hidden />}
        {rows === undefined ? "…" : `${fmtInt(rows)} of ${fmtInt(total)} rows (${total ? ((rows / total) * 100).toFixed(1) : "0"}%)`}
      </span>
    </div>
  );
}
