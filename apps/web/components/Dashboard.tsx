"use client";

import { effectiveType, type ColumnProfile } from "@quick-eda/core";
import { useMemo, useState } from "react";
import { useApp } from "../stores/app";
import { ColumnCard, IdentifierRow } from "./column-card/ColumnCard";
import { ColumnDrawer } from "./column-card/ColumnDrawer";
import { FilterBar, FilterStatus } from "./filters/FilterBar";
import { PreviewTable } from "./preview/PreviewTable";
import { QualitySection } from "./quality/QualitySection";
import { Relationships } from "./relationships/Relationships";
import { matchesType, NavSheet, Sidebar, useColumnSearch } from "./Sidebar";
import { SummarySection } from "./summary/SummarySection";
import { TopBar } from "./TopBar";
import { Card, SectionTitle, typeKey } from "./ui";

/**
 * Columns with something to say come first. The order is taken from the
 * unfiltered profile so cards do not jump around while crossfiltering.
 */
function rankColumns(columns: ColumnProfile[]): { charted: ColumnProfile[]; identifiers: ColumnProfile[] } {
  const identifiers = columns.filter((c) => effectiveType(c) === "id");
  const charted = columns
    .map((c, i) => ({ c, i, score: c.insight?.score ?? 0 }))
    .filter(({ c }) => effectiveType(c) !== "id")
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ c }) => c);
  return { charted, identifiers };
}

export function Dashboard() {
  const columns = useApp((s) => s.base?.columns ?? []);
  const search = useColumnSearch();
  const [menu, setMenu] = useState(false);
  const { charted, identifiers } = useMemo(() => rankColumns(columns), [columns]);
  const match = (c: ColumnProfile) =>
    c.name.toLowerCase().includes(search.query.toLowerCase()) && matchesType(typeKey(c), search.type);
  const shown = charted.filter(match);
  const shownIds = identifiers.filter(match);

  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="skip-link">
        Skip to analysis
      </a>
      <TopBar onMenu={() => setMenu(true)} menuOpen={menu} />
      <NavSheet open={menu} onClose={() => setMenu(false)} search={search} />
      <div className="flex">
        <Sidebar search={search} />
        <div className="min-w-0 flex-1">
          <FilterBar />
          <FilterStatus />
          <main id="main" tabIndex={-1} className="space-y-12 px-4 py-6 outline-none xl:px-6" data-testid="dashboard">
            <SummarySection />
            <QualitySection />
            <section aria-labelledby="sec-columns">
              <SectionTitle
                id="sec-columns"
                title="Columns"
                subtitle="Most informative first. Click a bar or drag across a histogram to filter every chart; the drawer behind “All stats” has keyboard filters."
              />
              {shown.length === 0 && shownIds.length === 0 ? (
                <p className="text-[13px] text-ink-muted">No columns match the search.</p>
              ) : (
                <>
                  <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    {shown.map((c) => (
                      <ColumnCard key={c.name} name={c.name} />
                    ))}
                  </div>
                  {shownIds.length > 0 && (
                    <Card className="mt-4 divide-y divide-line">
                      <h3 className="px-4 pb-2 pt-3 text-[13px] font-semibold text-ink-muted">
                        Identifier columns · unique per row, so not charted
                      </h3>
                      {shownIds.map((c) => (
                        <IdentifierRow key={c.name} name={c.name} />
                      ))}
                    </Card>
                  )}
                </>
              )}
            </section>
            <Relationships />
            <PreviewTable />
          </main>
        </div>
      </div>
      <ColumnDrawer />
    </div>
  );
}
