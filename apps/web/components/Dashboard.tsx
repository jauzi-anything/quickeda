"use client";

import { useApp } from "../stores/app";
import { ColumnCard } from "./column-card/ColumnCard";
import { ColumnDrawer } from "./column-card/ColumnDrawer";
import { FilterBar } from "./filters/FilterBar";
import { PreviewTable } from "./preview/PreviewTable";
import { QualitySection } from "./quality/QualitySection";
import { Relationships } from "./relationships/Relationships";
import { matchesType, Sidebar, useColumnSearch } from "./Sidebar";
import { SummarySection } from "./summary/SummarySection";
import { TopBar } from "./TopBar";
import { SectionTitle, typeKey } from "./ui";

export function Dashboard() {
  const columns = useApp((s) => s.base?.columns ?? []);
  const search = useColumnSearch();
  const shown = columns.filter(
    (c) => c.name.toLowerCase().includes(search.query.toLowerCase()) && matchesType(typeKey(c), search.type),
  );

  return (
    <div className="min-h-screen bg-canvas">
      <TopBar />
      <div className="flex">
        <Sidebar search={search} />
        <div className="min-w-0 flex-1">
        <FilterBar />
        <main className="space-y-12 px-4 py-6 lg:px-6" data-testid="dashboard">
          <SummarySection />
          <QualitySection />
          <section aria-labelledby="sec-columns">
            <SectionTitle
              id="sec-columns"
              index={3}
              title="Columns"
              subtitle="A closer look at each field. Click a bar or drag across a histogram to filter the whole dashboard."
            />
            {shown.length === 0 ? (
              <p className="text-[13px] text-ink-muted">No columns match the search.</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {shown.map((c) => (
                  <ColumnCard key={c.name} name={c.name} />
                ))}
              </div>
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
