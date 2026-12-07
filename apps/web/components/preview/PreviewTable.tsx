"use client";
// FR-17: first 100 rows of the (filtered) data, PII masked by the worker.

import { useEffect, useRef, useState } from "react";
import { getEngine } from "../../lib/engine";
import { useApp } from "../../stores/app";
import { Card, SectionTitle } from "../ui";

export function PreviewTable() {
  const filter = useApp((s) => s.filter);
  const reveal = useApp((s) => s.reveal);
  const columns = useApp((s) => s.base?.columns);
  const filtered = filter.clauses.length > 0;
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [data, setData] = useState<{ columns: string[]; rows: (string | null)[][] }>();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const dateOnly = new Set((columns ?? []).filter((c) => c.datetime?.dateOnly).map((c) => c.name));
  const key = JSON.stringify(filter);
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void getEngine()
      .preview(filter)
      .then((d) => !cancelled && setData(d));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, key, reveal]);

  return (
    <section aria-labelledby="sec-preview" ref={ref}>
      <SectionTitle
        id="sec-preview"
        title="Data preview"
        subtitle={filtered ? "First 100 rows that match the active filters." : "First 100 rows of the file."}
      />
      <Card className="overflow-hidden">
        {/* Focusable so keyboard users can scroll a table wider than the screen. */}
        <div className="max-h-[480px] overflow-auto" tabIndex={0} role="region" aria-label="Data preview, scrollable">
          {data ? (
            <table className="w-full border-collapse text-[12px]" data-testid="preview-table">
              <caption className="sr-only">
                {filtered ? "First 100 filtered rows" : "First 100 rows"}; personal data is masked unless shown on purpose.
              </caption>
              <thead className="sticky top-0 bg-surface-container">
                <tr>
                  <th scope="col" className="border-b border-line px-3 py-2 text-right font-mono font-medium text-ink-muted">
                    <span aria-hidden>#</span>
                    <span className="sr-only">Row</span>
                  </th>
                  {data.columns.map((c) => (
                    <th key={c} scope="col" className="whitespace-nowrap border-b border-line px-3 py-2 text-left font-mono font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={i} className="odd:bg-surface even:bg-canvas">
                    <th scope="row" className="px-3 py-1.5 text-right font-mono font-normal text-ink-muted tnum">{i + 1}</th>
                    {r.map((v, j) => (
                      <td key={j} className="max-w-[240px] truncate whitespace-nowrap px-3 py-1.5 font-mono tnum">
                        {v === null ? (
                          <span className="text-ink-muted" title="Empty">
                            ∅<span className="sr-only">empty</span>
                          </span>
                        ) : dateOnly.has(data.columns[j]) ? (
                          v.replace(/ 00:00:00$/, "")
                        ) : (
                          v
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-5 text-[13px] text-ink-muted">Loading preview…</div>
          )}
        </div>
      </Card>
    </section>
  );
}
