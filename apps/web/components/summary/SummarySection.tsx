"use client";
// FR-25/26: the overview opens as a triage queue. Verdict first, then the
// checks that need attention, then the generated summary in words.

import { effectiveType, type HealthStatus } from "@quick-eda/core";
import { CircleCheck, Filter, OctagonAlert, TriangleAlert } from "lucide-react";
import { fmtInt } from "../../lib/format";
import { useApp } from "../../stores/app";
import { CheckList } from "../quality/QualitySection";
import { cx, TYPE_META, typeKey } from "../ui";

const HEALTH: Record<HealthStatus, { label: string; cls: string; icon: typeof CircleCheck }> = {
  good: { label: "Data health: Good", cls: "bg-success-container text-on-success-container", icon: CircleCheck },
  attention: { label: "Data health: Needs attention", cls: "bg-warning-container text-on-warning-container", icon: TriangleAlert },
  poor: { label: "Data health: Poor", cls: "bg-error-container text-on-error-container", icon: OctagonAlert },
};

function headline(attention: number, health: HealthStatus): string {
  if (attention === 0) return health === "good" ? "This data looks ready to analyze" : "No blocking issues, a few things worth knowing";
  return attention === 1 ? "1 issue to fix before you analyze this data" : `${attention} issues to fix before you analyze this data`;
}

export function SummarySection() {
  const base = useApp((s) => s.base)!;
  const view = useApp((s) => s.view);
  const filtered = useApp((s) => s.filter.clauses.length > 0);
  const mode = useApp((s) => s.mode);
  const openDrawer = useApp((s) => s.openDrawer);
  const summary = filtered && view?.summary ? view.summary : base.summary[0];
  const h = HEALTH[base.health];
  const Icon = h.icon;
  const attention = base.checks.filter((c) => c.status === "attention");
  const dt = base.columns.find((c) => effectiveType(c) === "datetime" && c.datetime)?.datetime;
  const explore = base.columns
    .filter((c) => c.insight && c.insight.score >= 0.4)
    .sort((a, b) => b.insight!.score - a.insight!.score)
    .slice(0, 3);

  return (
    <section aria-labelledby="sec-summary" className="scroll-mt-28">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold", h.cls)} data-testid="health">
          <Icon size={15} aria-hidden /> {h.label}
        </span>
        {filtered && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-container px-2.5 py-1 text-[12px] font-medium text-on-primary-container">
            <Filter size={12} aria-hidden /> Filtered view · checks use the full dataset
          </span>
        )}
      </div>
      <h1 id="sec-summary" className="mt-3 max-w-[32ch] text-balance text-[26px] font-semibold leading-[32px] tracking-[-0.5px] sm:text-[30px] sm:leading-[36px]">
        {headline(attention.length, base.health)}
      </h1>
      <p className="mt-2 font-mono text-[13px] text-ink-muted tnum">
        {fmtInt(base.rowCount)} rows × {base.columnCount} columns
        {dt ? ` · ${dt.min.slice(0, 10)} to ${dt.max.slice(0, 10)}` : ""}
      </p>

      {attention.length > 0 && (
        <div className="mt-5 max-w-[900px]">
          <CheckList checks={attention} tone="attention" analyst={mode === "analyst"} onColumn={openDrawer} />
        </div>
      )}

      <div className="mt-8 max-w-[70ch]">
        <h2 className="text-[13px] font-semibold text-ink-muted">
          {filtered ? "In words, for the filtered rows" : "In words"}
          <span className="font-normal"> · generated from measured values only</span>
        </h2>
        <p className="mt-1.5 text-[15px] leading-[24px]" data-testid="summary-text">
          {summary?.text}
        </p>
      </div>

      {explore.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-ink-muted">Start exploring:</span>
          {explore.map((c) => {
            const meta = TYPE_META[typeKey(c)];
            const TypeIcon = meta.icon;
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => openDrawer(c.name)}
                title={c.insight!.text}
                className="tap inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-mono text-[12px] font-medium hover:border-primary-strong"
              >
                <TypeIcon size={13} className={meta.fg} aria-hidden />
                {c.name}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
