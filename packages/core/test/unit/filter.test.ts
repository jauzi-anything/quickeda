import { describe, expect, it } from "vitest";
import { andWhere, buildWhere, clauseKey, ident, literal, removeColumnFilter, toggleClause } from "../../src";

describe("buildWhere (TDD 9)", () => {
  it("is empty without clauses", () => {
    expect(buildWhere(undefined)).toEqual({ sql: "", params: [] });
    expect(buildWhere({ clauses: [] }).sql).toBe("");
  });

  it("uses params for values with quotes (TC-FIL-01)", () => {
    const w = buildWhere({ clauses: [{ column: "store_location", op: "eq", value: "Hell's Kitchen" }] });
    expect(w.sql).toBe(`WHERE (CAST("store_location" AS VARCHAR) = ?)`);
    expect(w.params).toEqual(["Hell's Kitchen"]);
  });

  it("quotes identifiers with embedded quotes", () => {
    expect(ident('we"ird')).toBe('"we""ird"');
    expect(literal("it's")).toBe("'it''s'");
    const w = buildWhere({ clauses: [{ column: 'a"b', op: "between", min: 1, max: 2 }] });
    expect(w.sql).toBe(`WHERE ("a""b" BETWEEN ? AND ?)`);
    expect(w.params).toEqual([1, 2]);
  });

  it("supports numbers, booleans, IN, hour parts and exclusion", () => {
    const w = buildWhere(
      {
        clauses: [
          { column: "qty", op: "eq", value: 2 },
          { column: "flag", op: "eq", value: true },
          { column: "city", op: "in", values: ["A", "B"] },
          { column: "t", op: "eq", value: 10, part: "hour" },
          { column: "empty", op: "in", values: [] },
        ],
      },
      "flag",
    );
    expect(w.sql).toBe(
      `WHERE ("qty" = ?) AND (CAST("city" AS VARCHAR) IN (?, ?)) AND (hour("t") = ?) AND (FALSE)`,
    );
    expect(w.params).toEqual([2, "A", "B", 10]);
  });

  it("andWhere combines conditions", () => {
    expect(andWhere({ sql: "", params: [] }, "x IS NOT NULL").sql).toBe("WHERE x IS NOT NULL");
    expect(andWhere({ sql: "WHERE (a = ?)", params: [1] }, "x IS NOT NULL")).toEqual({
      sql: "WHERE (a = ?) AND (x IS NOT NULL)",
      params: [1],
    });
  });

  it("toggle: same bar twice removes the filter; new value replaces (FR-19)", () => {
    const c = { column: "city", op: "eq" as const, value: "A" };
    let s = toggleClause({ clauses: [] }, c);
    expect(s.clauses).toHaveLength(1);
    s = toggleClause(s, { column: "city", op: "eq", value: "B" });
    expect(s.clauses).toEqual([{ column: "city", op: "eq", value: "B" }]);
    s = toggleClause(s, { column: "city", op: "eq", value: "B" });
    expect(s.clauses).toHaveLength(0);
    s = toggleClause(toggleClause(s, c), { column: "x", op: "between", min: 1, max: 2 });
    expect(removeColumnFilter(s, "city").clauses.map(clauseKey)).toEqual(["x|between|1|2"]);
    expect(clauseKey({ column: "a", op: "in", values: [1, 2] })).toBe("a|in|1,2");
  });
});
