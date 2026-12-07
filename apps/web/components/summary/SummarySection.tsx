"use client";
// FR-25/26: auto-generated summary and data health status.

import type { HealthStatus } from "@quick-eda/core";
import { CircleCheck, Filter, OctagonAlert, TriangleAlert } from "lucide-react";
import { useApp } from "../../stores/app";
import { Card, cx, SectionTitle } from "../ui";

const HEALTH: Record<HealthStatus, { label: string; cls: string; icon: typeof CircleCheck }> = {
  good: { label: "Data health: Good", cls: "bg-success-container text-on-success-container", icon: CircleCheck },
  attention: { label: "Data health: Needs attention", cls: "bg-warning-container text-on-warning-container", icon: TriangleAlert },
  poor: { label: "Data health: Poor", cls: "bg-error-container text-on-error-container", icon: OctagonAlert },
};

export function SummarySection() {
  const base = useApp((s) => s.base)!;
  const view = useApp((s) => s.view);
  const filtered = useApp((s) => s.filter.clauses.length > 0);
  const openDrawer = useApp((s) => s.openDrawer);
  const summary = filtered && view?.summary ? view.summary : base.summary[0];
  const h = HEALTH[base.health];
  const Icon = h.icon;
  const highlights = base.columns
    .map((c) => c.insight)
    .filter((i): i is NonNullable<typeof i> => !!i && i.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return (
    <section aria-labelledby="sec-summary">
      <SectionTitle id="sec-summary" index={1} title={filtered ? "Summary (filtered)" : "Summary"} />
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold", h.cls)} data-testid="health">
            <Icon size={15} aria-hidden /> {h.label}
          </span>
          <span className="text-[12px] text-ink-subtle">Auto-generated from measured values only</span>
          {filtered && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-container px-2.5 py-0.5 text-[12px] font-medium text-on-primary-container">
              <Filter size={12} aria-hidden /> filtered view
            </span>
          )}
        </div>
        <p className="mt-3 max-w-[900px] text-[15px] leading-[24px]" data-testid="summary-text">
          {summary?.text}
        </p>
        {highlights.length > 0 && !filtered && (
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="text-[13px] font-medium text-ink-muted">Key findings:</span>
            {highlights.map((i) => (
              <button
                key={i.targetColumn}
                type="button"
                onClick={() => openDrawer(i.targetColumn)}
                className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-line bg-surface-container px-2.5 py-0.5 text-[12px] hover:border-primary-strong"
              >
                <span className="font-mono font-medium">{i.targetColumn}</span>
                <span className="truncate text-ink-muted">· {i.text}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
