"use client";
// Small design-system primitives (Stitch: button, badge, chip, card, alert).

import type { ColumnProfile, ColumnType } from "@quick-eda/core";
import { effectiveType } from "@quick-eda/core";
import { Calendar, Clock, Hash, KeyRound, Lock, Tag, ToggleLeft, Type, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "secondary",
  size = "md",
  className,
  icon: Icon,
  children,
  ...rest
}: React.ComponentPropsWithRef<"button"> & { variant?: Variant; size?: "sm" | "md"; icon?: LucideIcon }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        "tap inline-flex items-center justify-center gap-1.5 rounded-[8px] font-medium transition-colors duration-100 ease-out disabled:opacity-50 disabled:cursor-not-allowed",
        size === "sm" ? "h-8 px-2.5 text-[13px]" : "h-9 px-3.5 text-[13px]",
        variant === "primary" && "bg-primary text-white hover:bg-primary-strong",
        variant === "secondary" && "border border-line-strong bg-surface text-ink hover:bg-surface-container",
        variant === "ghost" && "text-ink-muted hover:bg-surface-container hover:text-ink",
        variant === "danger" && "border border-error-line bg-surface text-error hover:bg-error-container",
        className,
      )}
    >
      {Icon && <Icon size={16} aria-hidden />}
      {children}
    </button>
  );
}

const TYPE_HINT: Record<ColumnType | "code", string> = {
  numeric: "Numbers you can add up or average.",
  categorical: "A small set of repeating labels.",
  code: "A numeric or short code used as a category label (for example a store number), so it is counted, not averaged.",
  datetime: "Dates or timestamps.",
  time: "Time of day without a date.",
  boolean: "Two values, such as yes/no.",
  text: "Free text.",
  id: "Unique per row, like a transaction number. Counted, not charted.",
};

export const TYPE_META: Record<ColumnType | "code", { label: string; icon: LucideIcon; fg: string; bg: string }> = {
  numeric: { label: "Numeric", icon: Hash, fg: "text-type-numeric", bg: "bg-type-numeric-bg" },
  categorical: { label: "Categorical", icon: Tag, fg: "text-type-categorical", bg: "bg-type-categorical-bg" },
  code: { label: "Code", icon: Tag, fg: "text-type-categorical", bg: "bg-type-categorical-bg" },
  datetime: { label: "Date", icon: Calendar, fg: "text-type-datetime", bg: "bg-type-datetime-bg" },
  time: { label: "Time", icon: Clock, fg: "text-type-datetime", bg: "bg-type-datetime-bg" },
  boolean: { label: "Boolean", icon: ToggleLeft, fg: "text-type-boolean", bg: "bg-type-boolean-bg" },
  text: { label: "Text", icon: Type, fg: "text-type-text", bg: "bg-type-text-bg" },
  id: { label: "Identifier", icon: KeyRound, fg: "text-type-id", bg: "bg-type-id-bg border border-line" },
};

export function typeKey(col: ColumnProfile): ColumnType | "code" {
  const t = effectiveType(col);
  return t === "categorical" && col.role === "code" ? "code" : t;
}

export function TypeBadge({ col, compact }: { col: ColumnProfile; compact?: boolean }) {
  const meta = TYPE_META[typeKey(col)];
  const Icon = meta.icon;
  return (
    <span
      title={TYPE_HINT[typeKey(col)]}
      className={cx(
        "inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[11px] font-semibold tracking-[0.3px]",
        meta.fg,
        meta.bg,
      )}
    >
      <Icon size={12} aria-hidden />
      {!compact && meta.label}
      {col.overrideType && <span className="sr-only"> (changed manually)</span>}
    </span>
  );
}

export function PiiBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-[4px] bg-success-container px-1.5 py-0.5 text-[11px] font-semibold text-success"
      title="Personal data: values are masked"
    >
      <Lock size={11} aria-hidden /> PII
    </span>
  );
}

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("rounded-[12px] border border-line bg-surface", className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ id, title, subtitle, right }: { id: string; title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-[18px] font-semibold leading-[26px] tracking-[-0.2px] scroll-mt-28">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 max-w-[68ch] text-[13px] text-ink-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

const GLOSSARY: Record<string, string> = {
  outlier: "A value far from most others: below Q1 − 1.5×IQR or above Q3 + 1.5×IQR.",
  outliers: "Values far from most others: below Q1 − 1.5×IQR or above Q3 + 1.5×IQR.",
  median: "The middle value when all values are sorted; half are below, half above.",
  skewness: "How lopsided a distribution is. Above 2 means a long tail of large values.",
  correlation: "How closely two numeric columns move together, from −1 to 1.",
  cardinality: "The number of different values in a column.",
  iqr: "Interquartile range: the spread of the middle half of the values (Q3 − Q1).",
  "std dev": "Standard deviation: the typical distance of values from the mean.",
  mean: "The average: the sum of values divided by their count.",
};

/** FR-31: one-sentence explanation for a technical term, on hover and keyboard focus. */
export function Term({ children, term }: { children: ReactNode; term?: string }) {
  const key = (term ?? String(children)).toLowerCase();
  const text = GLOSSARY[key];
  const id = useId();
  const [open, setOpen] = useState(false);
  if (!text) return <>{children}</>;
  return (
    <span className="relative inline-flex">
      <span
        tabIndex={0}
        aria-describedby={id}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="cursor-help underline decoration-dotted decoration-ink-subtle underline-offset-2"
      >
        {children}
      </span>
      <span
        id={id}
        role="tooltip"
        className={cx(
          "pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 w-60 rounded-[8px] bg-ink px-2.5 py-1.5 text-[12px] font-normal normal-case leading-[16px] tracking-normal text-white shadow-[var(--shadow-overlay)]",
          open ? "block" : "hidden",
        )}
      >
        {text}
      </span>
    </span>
  );
}

export function Stat({ label, value, term }: { label: string; value: ReactNode; term?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-semibold uppercase tracking-[0.3px] text-ink-subtle">
        {term ? <Term>{label}</Term> : label}
      </div>
      <div className="tnum truncate font-mono text-[13px] font-medium text-ink">{value}</div>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // Radio-group keyboard pattern: one tab stop, arrow keys move and select.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = (i + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
      className={cx("inline-flex rounded-[8px] border border-line-strong bg-surface-container p-0.5", className)}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cx(
            "tap h-7 flex-1 rounded-[6px] px-2.5 text-[13px] font-medium transition-colors duration-100",
            value === o.value ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal behaviour for drawers and sheets: focus the panel on open, keep Tab
 * inside it, close on Escape, and return focus to the opener on close.
 */
export function useDialog(open: boolean, panel: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !panel.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, panel]);
}
