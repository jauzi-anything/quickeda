"use client";
// FR-05: choose a sheet. The most table-like sheet is suggested first; report
// sheets are labelled "probably not a data table".

import { FileSpreadsheet, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { fmtBytes } from "../../lib/format";
import { useApp } from "../../stores/app";
import { Button, Card, cx } from "../ui";
import { BrandHeader } from "./Landing";

export function SheetPicker() {
  const sheets = useApp((s) => s.sheets);
  const fileName = useApp((s) => s.fileName);
  const sheetError = useApp((s) => s.sheetError);
  const choose = useApp((s) => s.chooseSheet);
  const cancel = useApp((s) => s.cancelSheets);
  const [selected, setSelected] = useState(sheets[0]?.name);

  return (
    <div className="min-h-screen bg-canvas">
      <BrandHeader />
      <div className="flex justify-center px-4 pt-12">
      <Card className="w-full max-w-[640px] p-6 shadow-[var(--shadow-overlay)]">
        <div className="flex items-center gap-2 text-ink-muted">
          <FileSpreadsheet size={18} aria-hidden />
          <span className="font-mono text-[13px]">{fileName}</span>
        </div>
        <h1 className="mt-2 text-[18px] font-semibold">Choose a sheet to analyze</h1>
        <p className="mt-1 text-[13px] text-ink-muted">
          Only the selected sheet is read. Pivot tables, charts and other sheets are ignored.
        </p>
        {sheetError && (
          <div role="alert" data-testid="sheet-error" className="mt-4 flex gap-2 rounded-[8px] bg-warning-container p-3 text-[13px] text-on-warning-container">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {sheetError}
          </div>
        )}
        <ul role="radiogroup" aria-label="Sheets" className="mt-4 max-h-[420px] space-y-2 overflow-auto">
          {sheets.map((s, i) => (
            <li key={s.name}>
              <label
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-[8px] border p-3 transition-colors duration-100",
                  selected === s.name ? "border-primary-strong bg-primary-container" : "border-line hover:bg-surface-container",
                )}
              >
                <input
                  type="radio"
                  name="sheet"
                  className="mt-1 accent-primary"
                  checked={selected === s.name}
                  onChange={() => setSelected(s.name)}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.name}</span>
                    {i === 0 && s.likelyData && (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-white">Suggested</span>
                    )}
                    {s.tableName && (
                      <span className="rounded-[4px] bg-surface-container px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                        table: {s.tableName}
                      </span>
                    )}
                    {!s.likelyData && (
                      <span className="rounded-full bg-warning-container px-2 py-0.5 text-[11px] font-medium text-on-warning-container">
                        Probably not a data table
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-ink-muted">
                    {fmtBytes(s.xmlBytes)} of sheet data{s.reason ? ` · ${s.reason}` : ""}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={cancel}>Cancel</Button>
          <Button variant="primary" disabled={!selected} onClick={() => selected && void choose(selected)}>
            Analyze sheet
          </Button>
        </div>
      </Card>
      </div>
    </div>
  );
}
