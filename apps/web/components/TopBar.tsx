"use client";
// Top bar: file, privacy cue, view mode, PII toggle, insight language, session actions.

import { BarChart3, Eye, EyeOff, FilePlus, Lock, Trash2 } from "lucide-react";
import { fmtInt } from "../lib/format";
import { useApp } from "../stores/app";
import { Button, Segmented } from "./ui";

export function TopBar() {
  const base = useApp((s) => s.base)!;
  const mode = useApp((s) => s.mode);
  const setMode = useApp((s) => s.setMode);
  const locale = useApp((s) => s.locale);
  const setLocale = useApp((s) => s.setLocale);
  const reveal = useApp((s) => s.reveal);
  const setReveal = useApp((s) => s.setReveal);
  const clear = useApp((s) => s.clearSession);
  const hasPii = base.columns.some((c) => c.isPII);

  return (
    <header className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2 lg:px-6">
      <div className="flex items-center gap-2 font-semibold">
        <BarChart3 size={20} className="text-primary" aria-hidden />
        <span className="hidden sm:inline">Quick EDA</span>
      </div>
      <div className="min-w-0">
        <div className="truncate font-mono text-[13px] font-medium" data-testid="file-name">
          {base.source.fileName}
          {base.source.sheet ? ` › ${base.source.sheet}` : ""}
        </div>
        <div className="font-mono text-[12px] text-ink-subtle tnum">
          {fmtInt(base.rowCount)} rows × {base.columnCount} cols
        </div>
      </div>
      <span className="hidden items-center gap-1.5 rounded-full bg-success-container px-3 py-1 text-[12px] font-medium text-success md:inline-flex">
        <Lock size={13} aria-hidden /> 0 bytes uploaded · processed locally
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Segmented
          label="View mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: "summary", label: "Summary" },
            { value: "analyst", label: "Analyst" },
          ]}
        />
        <Segmented
          label="Insight language"
          value={locale}
          onChange={(v) => void setLocale(v)}
          options={[
            { value: "en", label: "EN" },
            { value: "id", label: "ID" },
          ]}
        />
        {hasPii && (
          <Button
            size="sm"
            variant="ghost"
            icon={reveal ? EyeOff : Eye}
            aria-pressed={reveal}
            onClick={() => void setReveal(!reveal)}
          >
            {reveal ? "Hide sensitive values" : "Show sensitive values"}
          </Button>
        )}
        <Button size="sm" icon={FilePlus} onClick={clear}>
          New file
        </Button>
        <Button size="sm" variant="danger" icon={Trash2} onClick={clear} data-testid="clear-session">
          Clear session
        </Button>
      </div>
    </header>
  );
}
