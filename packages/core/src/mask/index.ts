// Apply PII masking to everything that leaves the worker (FR-23).

import { buildText, type Locale } from "../insight/templates";
import type { CheckResult, ColumnProfile } from "../types";
import { maskValue } from "./mask";

export * from "./mask";

/** Copy of a column profile with PII values masked, unless `reveal` is true. */
export function maskColumn(col: ColumnProfile, reveal = false): ColumnProfile {
  if (!col.isPII || reveal) return col;
  const out: ColumnProfile = { ...col };
  if (col.categorical) {
    out.categorical = {
      ...col.categorical,
      topN: col.categorical.topN.map((t) => ({ ...t, value: maskValue(t.value, col.piiKind) })),
      naturalOrder: undefined,
    };
  }
  if (col.whitespaceExample) out.whitespaceExample = maskValue(col.whitespaceExample, col.piiKind);
  if (col.insight) {
    const params = { ...col.insight.params };
    let text = col.insight.text;
    if (typeof params.top === "string") {
      const masked = maskValue(params.top, col.piiKind);
      text = text.split(params.top).join(masked);
      params.top = masked;
    }
    out.insight = { ...col.insight, params, text };
  }
  return out;
}

/** Mask preview cells column by column. */
export function maskRows(
  columns: ColumnProfile[],
  rows: (string | null)[][],
  revealed: Set<string> = new Set(),
): (string | null)[][] {
  const kinds = columns.map((c) => (c.isPII && !revealed.has(c.name) ? c.piiKind : null));
  return rows.map((r) => r.map((v, i) => (v === null || kinds[i] === null ? v : maskValue(v, kinds[i] ?? undefined))));
}

/** Mask values quoted in checklist text (stray-space examples, dominant values) for PII columns. */
export function maskChecks(
  checks: CheckResult[],
  columns: ColumnProfile[],
  revealed: Set<string>,
  locale: Locale,
): CheckResult[] {
  const pii = new Map(columns.filter((c) => c.isPII && !revealed.has(c.name)).map((c) => [c.name, c.piiKind]));
  if (!pii.size) return checks;
  const text = buildText(locale);
  return checks.map((check) => {
    const target = check.columns.find((c) => pii.has(c));
    if (!target) return check;
    const kind = pii.get(target);
    const params = { ...check.params };
    for (const key of ["example", "value"] as const) {
      if (typeof params[key] === "string") params[key] = maskValue(params[key] as string, kind);
    }
    return { ...check, params, ...text.check(check.id, check.status, params) };
  });
}
