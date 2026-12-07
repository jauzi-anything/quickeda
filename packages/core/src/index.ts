// Public API of @quick-eda/core. No UI, DOM or DuckDB dependency (ADR-004).

export * from "./types";
export * from "./sql";
export * from "./checks/thresholds";
export * from "./checks/checks";
export * from "./detect/classify";
export * from "./detect/names";
export * from "./detect/ordinal";
export * from "./filter/buildWhere";
export * from "./insight/format";
export * from "./insight/templates";
export * from "./insight/generate";
export * from "./mask/index";
export * from "./profile/ingest";
export * from "./profile/stats";
export * from "./profile/profiler";
export * from "./rules/chartRules";
