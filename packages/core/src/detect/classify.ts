// Column type classification (PRD FR-07, TDD section 8.2).
// Pure function: the SQL layer collects ColumnSignals, this decides the type.

import { DETECT } from "../checks/thresholds";
import type { ColumnRole, ColumnType, PiiKind, StorageType } from "../types";
import { isCodeName, piiKindFromName } from "./names";

export interface ColumnSignals {
  name: string;
  rowCount: number;
  /** Non-empty values in the full column. */
  nonNull: number;
  /** Distinct non-empty values in the full column. */
  unique: number;
  avgLength: number;
  /** Distinct lowercased, trimmed values when there are at most 3, else undefined. */
  smallValueSet?: string[];
  // Ratios below are measured on a sample of non-empty values (0..1).
  sampleSize: number;
  numericRatio: number;
  /** Numeric parse ratio using Indonesian format (1.234,56). */
  numericIdRatio: number;
  /** Share of sampled numeric values with a fractional part. */
  decimalRatio: number;
  timeRatio: number;
  dateRatio: number;
  leadingZeroCount: number;
  emailRatio: number;
  phoneRatio: number;
  nikRatio: number;
}

export interface Classification {
  type: ColumnType;
  role: ColumnRole;
  storage: StorageType;
  /** Use the Indonesian number format when casting. */
  numberLocale?: "id";
  isPII: boolean;
  piiKind?: PiiKind;
}

const BOOLEAN_SETS: [string, string][] = [
  ["true", "false"],
  ["ya", "tidak"],
  ["yes", "no"],
  ["y", "n"],
  ["1", "0"],
];

/** Returns the [trueLabel, falseLabel] pair a value set belongs to, if any. */
export function booleanPair(values: string[]): [string, string] | undefined {
  if (values.length === 0 || values.length > 2) return undefined;
  for (const pair of BOOLEAN_SETS) {
    if (values.every((v) => pair.includes(v))) return pair;
  }
  return undefined;
}

export function detectPii(s: ColumnSignals): PiiKind | undefined {
  const byName = piiKindFromName(s.name);
  if (byName) return byName;
  if (s.sampleSize === 0) return undefined;
  if (s.emailRatio >= DETECT.piiValueRatio) return "email";
  if (s.phoneRatio >= DETECT.piiValueRatio) return "phone";
  if (s.nikRatio >= DETECT.piiValueRatio) return "nik";
  return undefined;
}

export function classify(s: ColumnSignals, opts: { semicolonFile?: boolean } = {}): Classification {
  const piiKind = detectPii(s);
  const pii = { isPII: piiKind !== undefined, piiKind };
  const uniqueRatio = s.nonNull > 0 ? s.unique / s.nonNull : 0;
  const has = (ratio: number) => s.sampleSize > 0 && ratio >= DETECT.parseRatio;

  if (s.nonNull === 0) {
    return { type: "categorical", role: "attribute", storage: "VARCHAR", ...pii };
  }

  // 1. Boolean
  if (s.smallValueSet && booleanPair(s.smallValueSet)) {
    return { type: "boolean", role: "attribute", storage: "BOOLEAN", ...pii };
  }

  // 2. Time of day
  if (has(s.timeRatio)) {
    return { type: "time", role: "attribute", storage: "TIME", ...pii };
  }

  // 3. Datetime (numbers like 2023 or 44927 are excluded by the date formats used)
  if (has(s.dateRatio)) {
    return { type: "datetime", role: "attribute", storage: "TIMESTAMP", ...pii };
  }

  // 4. Leading zeros must survive: phone numbers, postal codes.
  const leadingZero = s.leadingZeroCount > 0;

  const numericStd = has(s.numericRatio);
  const numericId = opts.semicolonFile && !numericStd && has(s.numericIdRatio);
  // Personal identifiers (NIK, phone) are strings even when they look numeric.
  const isNumeric = !leadingZero && !pii.isPII && (numericStd || numericId);
  const integerOnly = isNumeric && s.decimalRatio === 0;

  // 5. Code columns by name (FR-35)
  if (isCodeName(s.name)) {
    if (uniqueRatio <= DETECT.codeCategoricalMaxUniqueRatio) {
      return { type: "categorical", role: "code", storage: "VARCHAR", ...pii };
    }
    return {
      type: "id",
      role: "id",
      storage: integerOnly ? "BIGINT" : "VARCHAR",
      ...pii,
    };
  }

  const looksLikeId =
    s.rowCount >= DETECT.idMinRows && uniqueRatio > DETECT.idUniqueRatio;

  // 6. Numeric
  if (isNumeric) {
    // 7. Unique integers are identifiers, not measures.
    if (looksLikeId && integerOnly && !pii.isPII) {
      return { type: "id", role: "id", storage: "BIGINT", ...pii };
    }
    return {
      type: "numeric",
      role: "measure",
      storage: integerOnly ? "BIGINT" : "DOUBLE",
      numberLocale: numericId ? "id" : undefined,
      ...pii,
    };
  }

  // 8. Free text vs categorical. Long strings are text even when unique.
  if (s.avgLength > DETECT.textAvgLength) {
    return { type: "text", role: "attribute", storage: "VARCHAR", ...pii };
  }

  // 7 (strings). Unique short strings are identifiers, unless they are personal data
  // such as e-mail addresses that the user still wants to see (masked).
  if (looksLikeId && !pii.isPII) {
    return { type: "id", role: "id", storage: "VARCHAR", ...pii };
  }

  return { type: "categorical", role: "attribute", storage: "VARCHAR", ...pii };
}

/** Storage used when the user overrides the type of a column (FR-10). */
export function storageForType(type: ColumnType): StorageType {
  switch (type) {
    case "numeric":
      return "DOUBLE";
    case "datetime":
      return "TIMESTAMP";
    case "time":
      return "TIME";
    case "boolean":
      return "BOOLEAN";
    default:
      return "VARCHAR";
  }
}

export function roleForType(type: ColumnType, current: ColumnRole): ColumnRole {
  if (type === "id") return "id";
  if (type === "numeric") return "measure";
  if (current === "code" && type === "categorical") return "code";
  return "attribute";
}
