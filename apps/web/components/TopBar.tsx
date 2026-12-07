"use client";
// Top bar: file, privacy cue, view mode, PII toggle, insight language, session
// action. One row at every width: below xl the controls move into the menu sheet.

import { BarChart3, Eye, EyeOff, FilePlus, Lock, Menu } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fmtInt } from "../lib/format";
import { useApp } from "../stores/app";
import { Button, cx, Segmented } from "./ui";

export const MODE_OPTIONS = [
  { value: "summary" as const, label: "Summary", hint: "Plain-language view: charts, one insight per column, key statistics." },
  { value: "analyst" as const, label: "Analyst", hint: "Adds spread, skewness, outliers and technical detail on every check." },
];

export const LOCALE_OPTIONS = [
  { value: "en" as const, label: "English" },
  { value: "id" as const, label: "Indonesia" },
];

/** View mode, insight language and the PII toggle; shared by the top bar and the menu sheet. */
export function ViewControls({ stacked }: { stacked?: boolean }) {
  const mode = useApp((s) => s.mode);
  const setMode = useApp((s) => s.setMode);
  const locale = useApp((s) => s.locale);
  const setLocale = useApp((s) => s.setLocale);
  const reveal = useApp((s) => s.reveal);
  const setReveal = useApp((s) => s.setReveal);
  const hasPii = useApp((s) => s.base?.columns.some((c) => c.isPII) ?? false);

  return (
    <div className={cx("flex gap-2", stacked ? "flex-col items-stretch gap-4" : "items-center")}>
      <Labelled stacked={stacked} label="View">
        <Segmented label="View mode" value={mode} onChange={setMode} options={MODE_OPTIONS} className={stacked ? "w-full" : undefined} />
      </Labelled>
      <Labelled stacked={stacked} label="Insights in">
        <Segmented
          label="Insight language"
          value={locale}
          onChange={(v) => void setLocale(v)}
          options={LOCALE_OPTIONS}
          className={stacked ? "w-full" : undefined}
        />
      </Labelled>
      {hasPii && (
        <Button
          size="sm"
          variant="ghost"
          icon={reveal ? EyeOff : Eye}
          aria-pressed={reveal}
          title={reveal ? undefined : "Unmasks personal data on screen. Nothing is sent anywhere, but check who can see your screen."}
          onClick={() => void setReveal(!reveal)}
          className={stacked ? "justify-start" : undefined}
        >
          {reveal ? "Hide sensitive values" : "Show sensitive values"}
        </Button>
      )}
    </div>
  );
}

function Labelled({ stacked, label, children }: { stacked?: boolean; label: string; children: React.ReactNode }) {
  if (!stacked) return <>{children}</>;
  return (
    <div>
      <div className="mb-1.5 text-[12px] font-medium text-ink-muted">{label}</div>
      {children}
    </div>
  );
}

/** "New file" with an inline confirmation: closing wipes the data from memory. */
export function NewFileButton({ align = "right" }: { align?: "left" | "right" }) {
  const clear = useApp((s) => s.clearSession);
  const [confirming, setConfirming] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const confirmBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!confirming) return;
    confirmBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setConfirming(false);
    const onDown = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && setConfirming(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [confirming]);

  return (
    <div ref={panel} className="relative">
      <Button size="sm" icon={FilePlus} aria-expanded={confirming} onClick={() => setConfirming((v) => !v)} data-testid="new-file">
        New file
      </Button>
      {confirming && (
        <div
          role="dialog"
          aria-label="Close this file"
          className={cx(
            "absolute top-full z-40 mt-2 w-[300px] rounded-[12px] border border-line bg-surface p-4 shadow-[var(--shadow-overlay)]",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          <p className="text-[13px] font-semibold">Close this file?</p>
          <p className="mt-1 text-[13px] text-ink-muted">
            The analysis closes and the data is wiped from this tab&apos;s memory. Nothing was ever uploaded.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              ref={confirmBtn}
              size="sm"
              variant="danger"
              data-testid="clear-session"
              onClick={() => clear("File closed. Its data was wiped from browser memory.")}
            >
              Close and wipe
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TopBar({ onMenu, menuOpen }: { onMenu: () => void; menuOpen: boolean }) {
  const base = useApp((s) => s.base)!;

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-2 sm:px-4 xl:px-6">
      <button
        type="button"
        onClick={onMenu}
        aria-label="Open menu"
        aria-expanded={menuOpen}
        aria-controls="nav-sheet"
        className="tap inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-container hover:text-ink xl:hidden"
      >
        <Menu size={20} aria-hidden />
      </button>
      <div className="hidden shrink-0 items-center gap-2 font-semibold sm:flex">
        <BarChart3 size={20} className="text-primary" aria-hidden />
        Quick EDA
      </div>
      <div className="min-w-0 flex-1 sm:flex-initial">
        <div className="truncate font-mono text-[13px] font-medium" data-testid="file-name">
          {base.source.fileName}
          {base.source.sheet ? ` › ${base.source.sheet}` : ""}
        </div>
        <div className="truncate font-mono text-[12px] text-ink-muted tnum">
          {fmtInt(base.rowCount)} rows × {base.columnCount} cols
        </div>
      </div>
      <span
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success-container px-2.5 py-1 text-[12px] font-medium text-success"
        title="0 bytes uploaded: the file is processed inside this browser tab."
      >
        <Lock size={13} aria-hidden />
        <span className="xl:hidden">Local</span>
        <span className="sr-only xl:not-sr-only">0 bytes uploaded · processed locally</span>
      </span>
      <div className="ml-auto hidden items-center gap-2 xl:flex">
        <ViewControls />
        <NewFileButton />
      </div>
    </header>
  );
}
