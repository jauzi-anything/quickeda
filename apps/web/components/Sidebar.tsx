"use client";
// Column navigator (FR-21): search by name, filter by type, jump to a card.
// The same content renders in the desktop sidebar (xl+) and in the menu sheet.

import { Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useApp } from "../stores/app";
import { cx, TYPE_META, typeKey, useDialog } from "./ui";
import { NewFileButton, ViewControls } from "./TopBar";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "numeric", label: "Numeric" },
  { key: "categorical", label: "Categorical" },
  { key: "datetime", label: "Date" },
  { key: "boolean", label: "Boolean" },
  { key: "text", label: "Text" },
  { key: "id", label: "Identifier" },
] as const;

export const SECTIONS = [
  { id: "sec-summary", label: "Overview" },
  { id: "sec-quality", label: "Quality details" },
  { id: "sec-columns", label: "Columns" },
  { id: "sec-relationships", label: "Relationships" },
  { id: "sec-preview", label: "Data preview" },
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

type SearchState = ReturnType<typeof useColumnSearch>;

function NavigatorContent({ search, onNavigate }: { search: SearchState; onNavigate?: () => void }) {
  const columns = useApp((s) => s.base?.columns ?? []);
  const filterCols = useApp((s) => s.filter.clauses.map((c) => c.column).join("|"));
  const shown = useMemo(
    () =>
      columns.filter(
        (c) => c.name.toLowerCase().includes(search.query.toLowerCase()) && matchesType(typeKey(c), search.type),
      ),
    [columns, search.query, search.type],
  );
  // Only offer type filters this dataset can match: fewer, relevant choices.
  const filters = useMemo(
    () => FILTERS.filter((f) => f.key === "all" || columns.some((c) => matchesType(typeKey(c), f.key))),
    [columns],
  );

  return (
    <>
      <nav className="border-b border-line px-3 py-3" aria-label="Sections">
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            onClick={onNavigate}
            className="tap flex items-center rounded-[6px] px-2 py-1.5 text-[13px] text-ink-muted hover:bg-surface-container hover:text-ink"
          >
            {s.label}
          </a>
        ))}
      </nav>
      <div className="px-3 pt-3">
        <div className="text-[12px] font-semibold text-ink-muted">Columns ({columns.length})</div>
        <label className="mt-2 flex h-9 items-center gap-1.5 rounded-[8px] border border-line-strong px-2 focus-within:border-primary-strong">
          <Search size={14} className="text-ink-subtle" aria-hidden />
          <input
            value={search.query}
            onChange={(e) => search.setQuery(e.target.value)}
            placeholder="Search columns"
            aria-label="Search columns"
            className="w-full bg-transparent text-[13px] outline-none"
          />
        </label>
        {filters.length > 2 && (
          <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Filter columns by type">
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={search.type === f.key}
                onClick={() => search.setType(f.key)}
                className={cx(
                  "tap rounded-full border px-2.5 py-1 text-[12px] font-medium",
                  search.type === f.key ? "border-primary bg-primary text-on-primary" : "border-line text-ink-muted hover:border-line-strong",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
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
                onClick={onNavigate}
                className={cx(
                  "tap flex items-center gap-2 rounded-[6px] px-2 py-1.5 text-[13px] hover:bg-surface-container",
                  active && "bg-primary-container",
                )}
              >
                <Icon size={14} className={meta.fg} aria-hidden />
                <span className="truncate font-mono">{c.name}</span>
                {active && <span className="ml-auto text-[11px] font-semibold text-primary">Filtered</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function Sidebar({ search }: { search: SearchState }) {
  return (
    <aside
      className="sticky top-14 hidden h-[calc(100vh-56px)] w-[260px] shrink-0 flex-col border-r border-line bg-surface xl:flex"
      aria-label="Column navigator"
    >
      <NavigatorContent search={search} />
    </aside>
  );
}

/** Below xl: one sheet holds the view controls, section links and the column navigator. */
export function NavSheet({ open, onClose, search }: { open: boolean; onClose: () => void; search: SearchState }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(open, panel, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 xl:hidden" role="dialog" aria-modal="true" aria-label="Menu" id="nav-sheet">
      <button type="button" tabIndex={-1} aria-hidden className="absolute inset-0 bg-ink/20" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        className="animate-sheet relative flex h-full w-[min(340px,88vw)] flex-col overflow-y-auto bg-surface shadow-[var(--shadow-overlay)] outline-none"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
          <span className="font-semibold">Quick EDA</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="tap inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-container"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="space-y-4 border-b border-line p-4">
          <ViewControls stacked />
          <NewFileButton align="left" />
        </div>
        <NavigatorContent search={search} onNavigate={onClose} />
      </div>
    </div>
  );
}
