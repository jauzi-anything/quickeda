"use client";
// Column navigator (FR-21): search by name, filter by type, jump to a card.

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../stores/app";
import { cx, TYPE_META, typeKey } from "./ui";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "numeric", label: "Numeric" },
  { key: "categorical", label: "Categorical" },
  { key: "datetime", label: "Date" },
  { key: "boolean", label: "Boolean" },
  { key: "text", label: "Text" },
  { key: "id", label: "ID" },
] as const;

export const SECTIONS = [
  { id: "sec-summary", label: "1. Summary" },
  { id: "sec-quality", label: "2. Data quality" },
  { id: "sec-columns", label: "3. Columns" },
  { id: "sec-relationships", label: "4. Relationships" },
  { id: "sec-preview", label: "5. Data preview" },
];

export function useColumnSearch() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<(typeof FILTERS)[number]["key"]>("all");
  return { query, setQuery, type, setType };
}

export function matchesType(k: string, type: string): boolean {
  if (type === "all") return true;
  if (type === "categorical") return k === "categorical" || k === "code";
  if (type === "datetime") return k === "datetime" || k === "time";
  return k === type;
}

export function Sidebar({ search }: { search: ReturnType<typeof useColumnSearch> }) {
  const columns = useApp((s) => s.base?.columns ?? []);
  const filterCols = useApp((s) => s.filter.clauses.map((c) => c.column).join("|"));
  const shown = useMemo(
    () =>
      columns.filter(
        (c) => c.name.toLowerCase().includes(search.query.toLowerCase()) && matchesType(typeKey(c), search.type),
      ),
    [columns, search.query, search.type],
  );

  return (
    <aside className="sticky top-14 hidden h-[calc(100vh-56px)] w-[260px] shrink-0 flex-col border-r border-line bg-surface lg:flex" aria-label="Column navigator">
      <nav className="border-b border-line px-3 py-3" aria-label="Sections">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="block rounded-[6px] px-2 py-1 text-[13px] text-ink-muted hover:bg-surface-container hover:text-ink">
            {s.label}
          </a>
        ))}
      </nav>
      <div className="px-3 pt-3">
        <div className="text-[12px] font-semibold uppercase tracking-[0.3px] text-ink-subtle">Columns ({columns.length})</div>
        <label className="mt-2 flex h-8 items-center gap-1.5 rounded-[8px] border border-line-strong px-2 focus-within:border-primary-strong">
          <Search size={14} className="text-ink-subtle" aria-hidden />
          <input
            value={search.query}
            onChange={(e) => search.setQuery(e.target.value)}
            placeholder="Search columns"
            aria-label="Search columns"
            className="w-full bg-transparent text-[13px] outline-none"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Filter columns by type">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={search.type === f.key}
              onClick={() => search.setType(f.key)}
              className={cx(
                "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                search.type === f.key ? "border-primary bg-primary text-white" : "border-line text-ink-muted hover:border-line-strong",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <ul className="mt-2 flex-1 overflow-y-auto px-2 pb-4">
        {shown.map((c) => {
          const meta = TYPE_META[typeKey(c)];
          const Icon = meta.icon;
          const active = filterCols.split("|").includes(c.name);
          return (
            <li key={c.name}>
              <a
                href={`#col-${c.name}`}
                className={cx(
                  "flex items-center gap-2 rounded-[6px] px-2 py-1.5 text-[13px] hover:bg-surface-container",
                  active && "bg-primary-container",
                )}
              >
                <Icon size={14} className={meta.fg} aria-hidden />
                <span className="truncate font-mono">{c.name}</span>
                {active && <span className="ml-auto text-[10px] font-semibold text-primary">FILTERED</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
