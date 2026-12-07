// FilterState -> SQL WHERE clause (TDD section 9).
// Column names are quoted identifiers; values are prepared-statement params.

import { ident } from "../sql";
import type { FilterClause, FilterState } from "../types";

export interface WhereClause {
  /** Either "" or a string starting with "WHERE ". */
  sql: string;
  params: unknown[];
}

function clauseSql(c: FilterClause, params: unknown[]): string {
  const col = ident(c.column);
  switch (c.op) {
    case "eq": {
      if (c.part === "hour") {
        params.push(Number(c.value));
        return `hour(${col}) = ?`;
      }
      if (typeof c.value === "boolean") {
        params.push(c.value);
        return `${col} = ?`;
      }
      if (typeof c.value === "number") {
        params.push(c.value);
        return `${col} = ?`;
      }
      // Compare as text so codes stored as VARCHAR and numbers shown as text both match.
      params.push(String(c.value));
      return `CAST(${col} AS VARCHAR) = ?`;
    }
    case "in": {
      if (c.values.length === 0) return "FALSE";
      const marks = c.values.map((v) => {
        params.push(String(v));
        return "?";
      });
      return `CAST(${col} AS VARCHAR) IN (${marks.join(", ")})`;
    }
    case "between": {
      params.push(c.min, c.max);
      return `${col} BETWEEN ? AND ?`;
    }
  }
}

export function buildWhere(state: FilterState | undefined, excludeColumn?: string): WhereClause {
  const params: unknown[] = [];
  const parts = (state?.clauses ?? [])
    .filter((c) => c.column !== excludeColumn)
    .map((c) => `(${clauseSql(c, params)})`);
  return { sql: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}

/** Combine a filter WHERE with an extra condition. */
export function andWhere(where: WhereClause, condition: string): WhereClause {
  if (!where.sql) return { sql: `WHERE ${condition}`, params: where.params };
  return { sql: `${where.sql} AND (${condition})`, params: where.params };
}

export function clauseKey(c: FilterClause): string {
  switch (c.op) {
    case "eq":
      return `${c.column}|eq|${c.part ?? ""}|${String(c.value)}`;
    case "in":
      return `${c.column}|in|${c.values.join(",")}`;
    case "between":
      return `${c.column}|between|${c.min}|${c.max}`;
  }
}

/**
 * Toggle a clause: clicking the same bar twice removes the filter (FR-19).
 * A new clause on a column replaces the previous clause on that column.
 */
export function toggleClause(state: FilterState, clause: FilterClause): FilterState {
  const key = clauseKey(clause);
  const exists = state.clauses.some((c) => clauseKey(c) === key);
  if (exists) return { clauses: state.clauses.filter((c) => clauseKey(c) !== key) };
  return { clauses: [...state.clauses.filter((c) => c.column !== clause.column), clause] };
}

export function removeColumnFilter(state: FilterState, column: string): FilterState {
  return { clauses: state.clauses.filter((c) => c.column !== column) };
}
