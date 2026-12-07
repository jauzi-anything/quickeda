"use client";
// Progress indicator while the worker reads and profiles the file (NFR-02).

import { Check, LoaderCircle, Lock } from "lucide-react";
import { useApp } from "../../stores/app";
import { Button, Card, cx } from "../ui";
import { BrandHeader } from "./Landing";

const STAGES = [
  { key: "reading", label: "Reading file" },
  { key: "detecting", label: "Detecting column types" },
  { key: "statistics", label: "Computing statistics" },
  { key: "checks", label: "Checking data quality" },
] as const;

export function Loading() {
  const stage = useApp((s) => s.stage);
  const fileName = useApp((s) => s.fileName);
  const clear = useApp((s) => s.clearSession);
  const current = STAGES.findIndex((s) => s.key === stage);

  return (
    <div className="min-h-screen bg-canvas">
      <BrandHeader />
      <div className="flex justify-center px-4 pt-16">
      <Card className="w-full max-w-[440px] p-6" aria-live="polite" aria-busy="true">
        <div className="truncate font-mono text-[13px] text-ink-muted">{fileName}</div>
        <h1 className="mt-1 text-[18px] font-semibold">Analyzing in your browser…</h1>
        <ol className="mt-4 space-y-2.5">
          {STAGES.map((s, i) => {
            const done = i < current;
            const active = i === current || (current < 0 && i === 0);
            return (
              <li key={s.key} className={cx("flex items-center gap-2.5 text-[13px]", done || active ? "text-ink" : "text-ink-subtle")}>
                {done ? (
                  <Check size={16} className="text-success" aria-hidden />
                ) : active ? (
                  <LoaderCircle size={16} className="animate-spin text-primary" aria-hidden />
                ) : (
                  <span className="h-4 w-4 rounded-full border border-line-strong" aria-hidden />
                )}
                {s.label}
              </li>
            );
          })}
        </ol>
        <p className="mt-5 flex items-center gap-1.5 text-[12px] text-success">
          <Lock size={13} aria-hidden /> 0 bytes uploaded · processed locally
        </p>
        <Button className="mt-4" size="sm" onClick={() => clear()}>
          Cancel
        </Button>
      </Card>
      </div>
    </div>
  );
}
