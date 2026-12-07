"use client";
// FR-06, FR-14, FR-15, FR-27, FR-28: KPIs with status labels and the checklist.

import { missingLevel, type CheckResult } from "@quick-eda/core";
import { ChevronDown, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { fmtBytes, fmtInt, fmtPct } from "../../lib/format";
import { useApp } from "../../stores/app";
import { EChart } from "../charts/EChart";
import { missingOption } from "../charts/options";
import { Card, cx, SectionTitle } from "../ui";

function Kpi({ label, value, tag, tagCls, hint, testId }: { label: string; value: string; tag?: string; tagCls?: string; hint?: string; testId?: string }) {
  return (
    <Card className="p-4" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-ink-muted">{label}</span>
        {tag && <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-semibold", tagCls)}>{tag}</span>}
      </div>
      <div className="mt-1 font-mono text-[22px] font-semibold tnum">{value}</div>
      {hint && <div className="mt-0.5 text-[12px] text-ink-subtle">{hint}</div>}
    </Card>
  );
}

const LEVEL = {
  low: { tag: "Low", cls: "bg-success-container text-success" },
  medium: { tag: "Medium", cls: "bg-warning-container text-on-warning-container" },
  high: { tag: "High", cls: "bg-error-container text-error" },
};

export function QualitySection() {
  const base = useApp((s) => s.base)!;
  const view = useApp((s) => s.view);
  const filtered = useApp((s) => s.filter.clauses.length > 0);
  const mode = useApp((s) => s.mode);
  const openDrawer = useApp((s) => s.openDrawer);
  const ov = filtered && view ? view.overview : base.overview;
  const missingPct = (ov.missingCells / Math.max(ov.totalCells, 1)) * 100;
  const level = LEVEL[missingLevel(ov.missingCells, ov.totalCells)];
  const pii = base.columns.filter((c) => c.isPII).length;
  const dt = base.columns.find((c) => c.datetime)?.datetime;
  const nearDup = base.checks.find((c) => c.id === "duplicates_excl_id" && c.status !== "passed");

  const attention = base.checks.filter((c) => c.status === "attention");
  const info = base.checks.filter((c) => c.status === "info");
  const passed = base.checks.filter((c) => c.status === "passed");
  const [showPassed, setShowPassed] = useState(false);
  const missingCols = base.columns
    .map((c) => ({ name: c.name, pct: (c.missingCount / Math.max(base.rowCount, 1)) * 100 }))
    .filter((c) => c.pct > 0);

  return (
    <section aria-labelledby="sec-quality">
      <SectionTitle
        id="sec-quality"
        title="Quality details"
        subtitle="Completeness, duplicates and the remaining checks. Issues that need attention are listed in the overview above."
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label={filtered ? "Filtered rows" : "Rows"}
          value={fmtInt(ov.rowCount)}
          hint={filtered ? `of ${fmtInt(base.rowCount)} (${fmtPct((ov.rowCount / base.rowCount) * 100)})` : dt
                ? `${dt.min.slice(0, 10)} – ${dt.max.slice(0, 10)}`
                : `${fmtBytes(base.source.fileSizeBytes)}, held in this tab only`}
          testId="kpi-rows"
        />
        <Kpi label="Columns" value={fmtInt(base.columnCount)} hint={pii ? `${pii} PII masked` : "No personal data detected"} />
        <Kpi
          label="Missing cells"
          value={fmtPct(missingPct)}
          tag={level.tag}
          tagCls={level.cls}
          hint={ov.missingCells === 0 ? "Every cell is filled" : `${fmtInt(ov.missingCells)} empty cells`}
          testId="kpi-missing"
        />
        <Kpi
          label="Exact duplicate rows"
          value={fmtInt(ov.exactDuplicates)}
          tag={ov.exactDuplicates > 0 ? "Check" : undefined}
          tagCls="bg-warning-container text-on-warning-container"
          hint={
            ov.exactDuplicates > 0
              ? "Possibly double-recorded rows"
              : nearDup?.value
                ? `No identical rows, but ${fmtInt(nearDup.value)} repeat if IDs are ignored`
                : "No identical rows"
          }
          testId="kpi-duplicates"
        />
      </div>

      <Card className="mt-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold">Checklist</h3>
          <span className="text-[12px] text-ink-subtle" data-testid="check-counts">
            {attention.length} need attention · {info.length} good to know · {passed.length} passed
            {filtered && " · computed on the full dataset"}
          </span>
        </div>

        {attention.length > 0 && (
          <p className="mt-3 text-[13px] text-ink-muted">
            <a href="#sec-summary" className="tap-inline font-medium text-primary hover:underline">
              {attention.length} {attention.length === 1 ? "issue needs" : "issues need"} attention
            </a>{" "}
            · listed in the overview.
          </p>
        )}
        {info.length > 0 && (
          <div className="mt-4">
            <h4 className="text-[13px] font-semibold text-ink-muted">Good to know ({info.length})</h4>
            <CheckList checks={info} tone="info" analyst={mode === "analyst"} onColumn={openDrawer} />
          </div>
        )}

        <div className="mt-4 border-t border-line pt-3">
          <button
            type="button"
            aria-expanded={showPassed}
            onClick={() => setShowPassed((v) => !v)}
            className="tap-inline inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-ink"
          >
            <CircleCheck size={15} className="text-success" aria-hidden /> {passed.length} passed checks
            <ChevronDown size={15} className={cx("transition-transform duration-100", showPassed && "rotate-180")} aria-hidden />
          </button>
          {showPassed && (
            <ul className="mt-2 grid gap-1 text-[13px] text-ink-muted sm:grid-cols-2" data-testid="passed-checks">
              {passed.map((c, i) => (
                <li key={i}>✓ {c.title}</li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {missingCols.length > 0 && (
        <MissingChart items={missingCols} />
      )}
    </section>
  );
}

/** One check per row: title, why, suggested action, technical detail, link to the column. */
export function CheckList({
  checks,
  tone,
  analyst,
  onColumn,
}: {
  checks: CheckResult[];
  tone: "attention" | "info";
  analyst: boolean;
  onColumn: (c: string) => void;
}) {
  const Icon = tone === "attention" ? TriangleAlert : Info;
  return (
    <ul className="mt-2 space-y-2">
      {checks.map((c, i) => (
        <li
          key={`${c.id}-${i}`}
          data-testid={`check-${c.id}`}
          className={cx(
            "flex flex-wrap gap-x-3 gap-y-1 rounded-[8px] border p-3 sm:flex-nowrap",
            tone === "attention" ? "border-warning-line bg-warning-container/50" : "border-line bg-surface",
          )}
        >
          <Icon size={17} className={cx("mt-0.5 shrink-0", tone === "attention" ? "text-warning" : "text-type-categorical")} aria-hidden />
          <div className="min-w-0 flex-1 basis-[calc(100%-32px)] sm:basis-auto">
            <div className="font-semibold">{c.title}</div>
            {c.why && <div className="text-[13px] text-ink-muted">{c.why}</div>}
            {c.action && (
              <div className="mt-1 text-[13px]">
                <span className="font-medium">Suggested: </span>
                {c.action}
              </div>
            )}
            {c.technicalDetail && (analyst || tone === "attention") && (
              <div className="mt-1 break-words font-mono text-[12px] text-ink-muted">{c.technicalDetail}</div>
            )}
          </div>
          {c.columns[0] && (
            <button
              type="button"
              onClick={() => onColumn(c.columns[0])}
              aria-label={`Go to column ${c.columns[0]}`}
              className="tap-inline ml-7 h-fit shrink-0 whitespace-nowrap text-[12px] font-medium text-primary hover:underline sm:ml-0"
            >
              Go to column →
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function MissingChart({ items }: { items: { name: string; pct: number }[] }) {
  const sorted = [...items].sort((a, b) => b.pct - a.pct).slice(0, 20);
  return (
    <Card className="mt-4 p-5">
      <h3 className="text-[15px] font-semibold">Missing values by column</h3>
      <EChart option={missingOption(sorted)} height={Math.max(80, sorted.length * 24 + 30)} ariaLabel="Missing values by column" />
    </Card>
  );
}
