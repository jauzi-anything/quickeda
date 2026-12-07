"use client";
// FR-17: first 100 rows of the (filtered) data, PII masked by the worker.

import { useEffect, useRef, useState } from "react";
import { getEngine } from "../../lib/engine";
import { useApp } from "../../stores/app";
import { Card, SectionTitle } from "../ui";

export function PreviewTable() {
  const filter = useApp((s) => s.filter);
  const reveal = useApp((s) => s.reveal);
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
      <SectionTitle id="sec-preview" index={5} title="Data preview" subtitle="First 100 rows of the current view." />
      <Card className="overflow-hidden">
        <div className="max-h-[480px] overflow-auto">
          {data ? (
            <table className="w-full border-collapse text-[12px]" data-testid="preview-table">
              <thead className="sticky top-0 bg-surface-container">
                <tr>
                  <th className="border-b border-line px-3 py-2 text-right font-mono font-medium text-ink-subtle">#</th>
                  {data.columns.map((c) => (
                    <th key={c} className="whitespace-nowrap border-b border-line px-3 py-2 text-left font-mono font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={i} className="odd:bg-surface even:bg-canvas">
                    <td className="px-3 py-1.5 text-right font-mono text-ink-subtle tnum">{i + 1}</td>
                    {r.map((v, j) => (
                      <td key={j} className="max-w-[240px] truncate whitespace-nowrap px-3 py-1.5 font-mono tnum">
                        {v === null ? <span className="text-ink-subtle">∅</span> : v}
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
