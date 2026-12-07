import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dateExpr } from "../../src";
import { nodeRunner } from "../helpers";

let runner: Awaited<ReturnType<typeof nodeRunner>>;
beforeAll(async () => {
  runner = await nodeRunner();
});
afterAll(() => runner.close());

async function parse(value: string): Promise<string | null> {
  const [r] = await runner.query<{ v: string | null }>(
    `SELECT CAST(${dateExpr("x")} AS VARCHAR) AS v FROM (SELECT CAST(? AS VARCHAR) AS x)`,
    [value],
  );
  return r.v;
}

describe("dateExpr (FR-07 datetime formats)", () => {
  it.each([
    ["2023-01-05", "2023-01-05 00:00:00"],
    ["2023-01-05 07:06:11", "2023-01-05 07:06:11"],
    ["2023-01-05T07:06:11", "2023-01-05 07:06:11"],
    ["2023-01", "2023-01-01 00:00:00"],
    ["2023/1/5", "2023-01-05 00:00:00"],
    ["13/01/2023", "2023-01-13 00:00:00"],
    ["05/01/2023", "2023-01-05 00:00:00"], // day first
    ["01/13/2023", "2023-01-13 00:00:00"], // month first only when day-first is impossible
    ["13-01-2023", "2023-01-13 00:00:00"],
    ["13.01.2023", "2023-01-13 00:00:00"],
    ["13/01/2023 10:30", "2023-01-13 10:30:00"],
  ])("%s -> %s", async (input, expected) => {
    expect(await parse(input)).toBe(expected);
  });

  it.each(["3.75", "2023", "44927", "07:06:11", "Coffee", "1.234,56", "12/2023x"])("%s is not a date", async (input) => {
    expect(await parse(input)).toBeNull();
  });
});
