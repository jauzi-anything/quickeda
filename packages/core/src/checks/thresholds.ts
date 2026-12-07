// Thresholds from PRD section 6.8 and TDD section 8.2 / 8.4.
// Keep all magic numbers here so they are easy to review and tune.

export const DETECT = {
  /** Share of non-empty values that must parse for numeric/datetime/time. */
  parseRatio: 0.95,
  /** Code-named columns with unique ratio <= this are categorical codes, else IDs (PRD FR-07). */
  codeCategoricalMaxUniqueRatio: 0.05,
  /** Unique ratio above which a non-decimal column is an ID. */
  idUniqueRatio: 0.95,
  /** ID-by-uniqueness only applies to tables with at least this many rows. */
  idMinRows: 20,
  /** Numeric columns with at most this many distinct values render as bars. */
  lowCardinalityMax: 10,
  /** Average string length above which a column is free text. */
  textAvgLength: 50,
  /** Rows sampled for type detection. */
  sampleRows: 10_000,
  /** Share of values that must match a PII value pattern. */
  piiValueRatio: 0.8,
} as const;

export const CHECKS = {
  highMissingRatio: 0.3,
  skewness: 2,
  highCardinalityUnique: 50,
  highCardinalityRatio: 0.05,
  imbalancedShare: 0.9,
  redundantCorrelation: 0.95,
  /** Key conflicts are only reported when at most this share of keys conflict. */
  keyConflictMaxShare: 0.25,
  /** Cap on column pairs examined by pairwise checks (TDD 8.4). */
  maxPairs: 200,
  /** Pairwise categorical checks only for columns with at most this many distinct values. */
  pairMaxUnique: 10_000,
} as const;

export const HEALTH = {
  attentionForPoor: 3,
  duplicateShareForPoor: 0.05,
  missingColumnShareForPoor: 0.25,
  columnMissingRatioForPoor: 0.5,
} as const;

export const CHARTS = {
  topN: 10,
  minBins: 10,
  maxBins: 50,
  scatterMaxPoints: 5_000,
  scatterMaxPairs: 5,
  maxCorrelationColumns: 30,
  previewRows: 100,
} as const;

export const KPI = {
  /** Missing-cell share below this is "Low". */
  missingLow: 0.05,
  missingMedium: 0.2,
} as const;
