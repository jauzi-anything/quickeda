"use client";
// Landing + upload (FR-01, FR-03, FR-04). Nothing heavy loads here: the worker
// and DuckDB-WASM are created only after a file is chosen (TC-RES-01).

import { ArrowRight, BarChart3, CircleCheck, FileText, Filter, FolderOpen, Lock, ShieldCheck, Sparkles, TriangleAlert, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { LIMITS, useApp } from "../../stores/app";
import { Button, cx } from "../ui";

const SAMPLES = [
  {
    url: "/samples/coffee-shop-sales.csv",
    name: "coffee-shop-sales.csv",
    title: "Coffee shop sales",
    meta: "17,162 rows · 11 cols · 1.2 MB",
    blurb: "Synthetic Jan–Jun sales with planted duplicates, stray spaces and price conflicts.",
  },
  {
    url: "/samples/customers-pii.csv",
    name: "customers-pii.csv",
    title: "Customers with personal data",
    meta: "200 rows · 6 cols · 17 KB",
    blurb: "Fake names, e-mails, phone numbers and NIK to show PII masking.",
  },
];

export function Landing() {
  const loadFile = useApp((s) => s.loadFile);
  const loadSample = useApp((s) => s.loadSample);
  const error = useApp((s) => s.error);
  const status = useApp((s) => s.status);
  const fileName = useApp((s) => s.fileName);
  const notice = useApp((s) => s.notice);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void loadFile(f);
  };

  return (
    <div className="min-h-screen bg-canvas">
      <BrandHeader />

      <main className="mx-auto max-w-[960px] px-4 pb-16 pt-12 sm:px-6">
        <h1 className="text-center text-[28px] font-bold leading-[34px] tracking-[-0.5px] sm:text-[40px] sm:leading-[48px] sm:tracking-[-0.75px]">
          Drop a dataset. Get an interactive EDA dashboard in seconds.
        </h1>
        <p className="mx-auto mt-3 max-w-[60ch] text-balance text-center text-[15px] leading-[22px] text-ink-muted">
          Automatic column type detection, distributions, data-quality checks and crossfiltering, running entirely
          inside your browser tab.
        </p>

        {notice && status === "idle" && (
          <p role="status" className="mx-auto mt-8 flex max-w-[720px] items-center gap-2 rounded-[12px] bg-success-container px-4 py-3 text-[13px] font-medium text-on-success-container">
            <CircleCheck size={16} className="shrink-0 text-success" aria-hidden /> {notice}
          </p>
        )}

        {status === "error" && error && (
          <div role="alert" data-testid="error-alert" className="mx-auto mt-8 flex max-w-[720px] gap-3 rounded-[12px] border border-error-line bg-error-container p-4 text-on-error-container">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-error" aria-hidden />
            <div className="min-w-0">
              <div className="font-semibold">{fileName ? `Could not open ${fileName}` : "Could not open the file"}</div>
              <div className="mt-0.5 text-[13px]">{error.message}</div>
              {error.detail && (
                <details className="mt-2 text-[12px]">
                  <summary className="tap-inline cursor-pointer font-medium">Technical detail</summary>
                  <code className="mt-1 block break-words font-mono">{error.detail}</code>
                </details>
              )}
              <p className="mt-2 text-[13px]">Choose another file below, or open a sample dataset to see how it works.</p>
            </div>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            onFiles(e.dataTransfer.files);
          }}
          data-testid="dropzone"
          className={cx(
            "mx-auto mt-8 flex max-w-[720px] flex-col items-center rounded-[16px] border-2 border-dashed px-6 py-12 text-center transition-colors duration-100",
            drag ? "border-primary-strong bg-primary-container" : "border-line-strong bg-surface",
          )}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-primary">
            <Upload size={22} aria-hidden />
          </div>
          <p className="mt-4 text-[15px] font-semibold">Drop a CSV or Excel file here</p>
          <p className="mt-1 text-[13px] text-ink-muted">
            <span className="font-mono">.csv</span> up to {LIMITS.csvBytes / 1024 / 1024} MB ·{" "}
            <span className="font-mono">.xlsx</span> up to {LIMITS.xlsxBytes / 1024 / 1024} MB · one file per session
          </p>
          <Button variant="primary" icon={FolderOpen} className="mt-5 h-11 px-5 text-[14px]" onClick={() => input.current?.click()}>
            Choose file
          </Button>
          <input
            ref={input}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Choose a CSV or Excel file"
            data-testid="file-input"
            onChange={(e) => {
              onFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <p className="mt-5 inline-flex items-center gap-1.5 text-[12px] text-success">
            <ShieldCheck size={14} aria-hidden /> Your data never leaves your browser. No upload, no account.
          </p>
        </div>

        <section aria-labelledby="samples" className="mx-auto mt-10 max-w-[720px]">
          <h2 id="samples" className="text-[15px] font-semibold">
            Or try a sample dataset
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {SAMPLES.map((s) => (
              <button
                key={s.url}
                type="button"
                onClick={() => void loadSample(s.url, s.name)}
                className="group rounded-[12px] border border-line bg-surface p-4 text-left transition-colors duration-100 hover:border-primary-strong"
              >
                <div className="flex items-center justify-between font-semibold">
                  {s.title}
                  <ArrowRight size={16} className="text-ink-subtle group-hover:text-primary" aria-hidden />
                </div>
                <div className="mt-0.5 font-mono text-[12px] text-ink-muted">{s.meta}</div>
                <p className="mt-2 text-[13px] text-ink-muted">{s.blurb}</p>
              </button>
            ))}
          </div>
        </section>

        <section aria-label="How it works" className="mx-auto mt-12 grid max-w-[720px] gap-6 sm:grid-cols-3">
          {[
            { icon: FileText, t: "1. Upload", d: "Read locally with the browser File API. Nothing leaves your tab." },
            { icon: Sparkles, t: "2. Auto-analysis", d: "Detects types, statistics, personal data, correlations and quality issues." },
            { icon: Filter, t: "3. Explore", d: "Click any bar or brush a histogram to filter every chart." },
          ].map(({ icon: Icon, t, d }) => (
            <div key={t}>
              <Icon size={18} className="text-primary" aria-hidden />
              <div className="mt-2 font-semibold">{t}</div>
              <p className="mt-1 text-[13px] text-ink-muted">{d}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-line px-4 py-6 text-center text-[12px] text-ink-muted">
        Quick EDA · open source, MIT License · all processing happens in your browser
      </footer>
    </div>
  );
}

/** Brand bar shared by the landing, loading and sheet-picker screens. */
export function BrandHeader() {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-6">
      <div className="flex shrink-0 items-center gap-2 font-semibold">
        <BarChart3 size={20} className="text-primary" aria-hidden /> Quick EDA
      </div>
      <span
        className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-success-container px-3 py-1 text-[12px] font-medium text-success"
        title="0 bytes uploaded: the file is processed inside this browser tab."
      >
        <Lock size={13} className="shrink-0" aria-hidden />
        <span className="sm:hidden">Processed locally</span>
        <span className="hidden sm:inline">0 bytes uploaded · processed locally</span>
      </span>
    </header>
  );
}
