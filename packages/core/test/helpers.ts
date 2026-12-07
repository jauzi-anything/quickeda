import { DuckDBInstance } from "@duckdb/node-api";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Profiler, type QueryRunner } from "../src";

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

export function fixture(name: string): string {
  // DuckDB accepts forward slashes on every platform.
  return join(FIXTURES, name).replace(/\\/g, "/");
}

export function expected<T = any>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
}

/** QueryRunner backed by DuckDB for Node (same SQL dialect as DuckDB-WASM). */
export async function nodeRunner(): Promise<QueryRunner & { close(): void }> {
  const instance = await DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  return {
    async query<T>(sql: string, params?: unknown[]): Promise<T[]> {
      const reader = await conn.runAndReadAll(sql, (params ?? []) as never);
      return reader.getRowObjectsJS() as T[];
    },
    close() {
      conn.closeSync();
      instance.closeSync();
    },
  };
}

export async function profileCsv(name: string, locale: "en" | "id" = "en") {
  const runner = await nodeRunner();
  const profiler = new Profiler(runner, locale);
  const path = fixture(name);
  const profile = await profiler.loadCsv(path, { fileName: name, fileSizeBytes: 0 });
  return { runner, profiler, profile };
}

export function col(profile: { columns: { name: string }[] }, name: string) {
  const c = profile.columns.find((x) => x.name === name);
  if (!c) throw new Error(`column ${name} not found`);
  return c as any;
}
