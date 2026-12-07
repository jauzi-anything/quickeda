// Excel ingest (FR-05, TDD 8.1). Runs inside the engine worker.
// 1. List sheets and Excel tables from the zip directory without parsing sheets.
// 2. Score each sheet for "looks like a data table".
// 3. Parse only the chosen sheet and write it as CSV with ISO dates for DuckDB.

import { unzipSync, strFromU8 } from "fflate";
import * as XLSX from "xlsx";

export interface SheetInfo {
  name: string;
  score: number;
  likelyData: boolean;
  tableName?: string;
  tableRef?: string;
  xmlBytes: number;
  reason: string;
}

export class ExcelError extends Error {
  constructor(
    public code: "unsupported" | "not_a_table" | "corrupt",
    message: string,
  ) {
    super(message);
    this.name = "ExcelError";
  }
}

const CFB_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const ZIP_MAGIC = [0x50, 0x4b];

export function checkExcelSignature(bytes: Uint8Array): void {
  if (CFB_MAGIC.every((b, i) => bytes[i] === b)) {
    throw new ExcelError(
      "unsupported",
      "This looks like an old .xls file or a password-protected workbook. Save it as .xlsx (without a password) or CSV and try again.",
    );
  }
  if (!ZIP_MAGIC.every((b, i) => bytes[i] === b)) {
    throw new ExcelError("corrupt", "The file is not a valid .xlsx workbook.");
  }
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1]) : undefined;
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function resolvePath(base: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

interface ZipIndex {
  sheets: { name: string; path: string }[];
  tables: Map<string, { name: string; ref: string }>; // sheet path -> table
  sizes: Map<string, number>;
}

/** Read workbook structure: only small XML parts are inflated. */
function indexWorkbook(bytes: Uint8Array): ZipIndex {
  const sizes = new Map<string, number>();
  const wanted = (name: string) =>
    name === "xl/workbook.xml" ||
    name === "xl/_rels/workbook.xml.rels" ||
    name.startsWith("xl/tables/") ||
    /^xl\/worksheets\/_rels\/.+\.rels$/.test(name);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        sizes.set(f.name, f.originalSize);
        return wanted(f.name);
      },
    });
  } catch {
    throw new ExcelError("corrupt", "The workbook could not be opened. It may be damaged.");
  }
  const wb = files["xl/workbook.xml"] ? strFromU8(files["xl/workbook.xml"]) : "";
  const rels = files["xl/_rels/workbook.xml.rels"] ? strFromU8(files["xl/_rels/workbook.xml.rels"]) : "";
  const relTargets = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) relTargets.set(id, resolvePath("xl/workbook.xml", target));
  }
  const sheets: { name: string; path: string }[] = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], "name");
    const rid = attr(m[0], "r:id");
    const path = rid ? relTargets.get(rid) : undefined;
    if (name && path) sheets.push({ name, path });
  }
  const tables = new Map<string, { name: string; ref: string }>();
  for (const s of sheets) {
    const relPath = s.path.replace(/([^/]+)$/, "_rels/$1.rels");
    const relXml = files[relPath] ? strFromU8(files[relPath]) : "";
    for (const m of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
      if (!/\/table"?/.test(attr(m[0], "Type") ?? "")) continue;
      const tPath = resolvePath(s.path, attr(m[0], "Target") ?? "");
      const tXml = files[tPath] ? strFromU8(files[tPath]) : "";
      const tag = /<table\b[^>]*>/.exec(tXml)?.[0];
      if (tag) {
        tables.set(s.path, { name: attr(tag, "displayName") ?? attr(tag, "name") ?? "Table", ref: attr(tag, "ref") ?? "" });
        break;
      }
    }
  }
  return { sheets, tables, sizes };
}

const LARGE_SHEET_BYTES = 2 * 1024 * 1024;

/** Score sheets. Small sheets are sampled (first 30 rows); large ones count as data. */
export function listSheets(bytes: Uint8Array): SheetInfo[] {
  checkExcelSignature(bytes);
  const idx = indexWorkbook(bytes);
  if (!idx.sheets.length) throw new ExcelError("corrupt", "No worksheets were found in the workbook.");
  const small = idx.sheets.filter((s) => (idx.sizes.get(s.path) ?? 0) < LARGE_SHEET_BYTES).map((s) => s.name);
  let sampled: XLSX.WorkBook | undefined;
  if (small.length) {
    try {
      sampled = XLSX.read(bytes, { type: "array", sheets: small, sheetRows: 30, dense: true, cellHTML: false, cellText: false });
    } catch {
      sampled = undefined;
    }
  }

  const out = idx.sheets.map((s): SheetInfo => {
    const xmlBytes = idx.sizes.get(s.path) ?? 0;
    const table = idx.tables.get(s.path);
    let score = Math.log10(Math.max(xmlBytes, 10));
    const reasons: string[] = [];
    if (table) {
      score += 100;
      reasons.push(`Excel table "${table.name}"`);
    }
    if (xmlBytes >= LARGE_SHEET_BYTES) {
      score += 30;
      reasons.push("large sheet");
    } else if (sampled?.Sheets[s.name]) {
      const rows = sheetRows(sampled.Sheets[s.name]);
      const nonEmpty = rows.filter((r) => r.some((v) => v !== ""));
      const header = nonEmpty[0] ?? [];
      const headerCells = header.filter((v) => v !== "");
      const allText = headerCells.length > 0 && headerCells.every((v) => typeof v === "string");
      const uniqueHeader = new Set(headerCells).size === headerCells.length;
      const widths = nonEmpty.slice(1).map((r) => r.filter((v) => v !== "").length);
      const consistent = widths.length >= 3 && widths.every((w) => w === headerCells.length);
      const longText = nonEmpty.some((r) => typeof r[0] === "string" && (r[0] as string).length > 80);
      if (headerCells.length >= 2 && allText && uniqueHeader) score += 15;
      if (consistent) {
        score += 15;
        reasons.push("consistent columns");
      }
      if (longText) {
        score -= 40;
        reasons.push("contains paragraphs");
      }
      if (headerCells.length < 2) score -= 20;
      if (nonEmpty.length < 3) {
        score -= 20;
        reasons.push("few rows");
      }
    }
    return {
      name: s.name,
      score,
      likelyData: score >= 30,
      tableName: table?.name,
      tableRef: table?.ref,
      xmlBytes,
      reason: reasons.join(", "),
    };
  });
  return out.sort((a, b) => b.score - a.score);
}

type Cell = string | number | boolean;

function sheetRows(ws: XLSX.WorkSheet): Cell[][] {
  return XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: "", blankrows: false });
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Excel serial date -> ISO text. Time-only values become HH:MM:SS. */
export function serialToIso(serial: number, date1904 = false): string {
  const totalSeconds = Math.round(serial * 86400);
  const days = Math.floor(totalSeconds / 86400);
  const secs = totalSeconds - days * 86400;
  const time = `${pad(Math.floor(secs / 3600))}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`;
  if (days === 0 && !date1904) return time;
  // 1900 system: day 25569 = 1970-01-01 (includes Excel's 1900 leap-year bug for dates after Feb 1900).
  const epochDays = date1904 ? days - 24107 : days - 25569;
  const d = new Date(epochDays * 86400000);
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return secs === 0 ? date : `${date} ${time}`;
}

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Parse one sheet and return it as CSV text. Frees the workbook afterwards. */
export function sheetToCsv(bytes: Uint8Array, sheet: SheetInfo): { csv: string; rows: number; columns: number } {
  let wb: XLSX.WorkBook | undefined = XLSX.read(bytes, {
    type: "array",
    sheets: [sheet.name],
    dense: true,
    cellDates: false,
    cellNF: true,
    cellText: false,
    cellHTML: false,
    cellFormula: false,
  });
  const ws = wb.Sheets[sheet.name];
  if (!ws) throw new ExcelError("not_a_table", "This sheet does not look like a data table.");
  const date1904 = Boolean(wb.Workbook?.WBProps?.date1904);
  const range = XLSX.utils.decode_range(sheet.tableRef || ws["!ref"] || "A1");
  const data = (ws["!data"] ?? []) as (XLSX.CellObject | undefined)[][];
  wb = undefined;

  const text = (c: XLSX.CellObject | undefined): string => {
    if (!c || c.v === undefined || c.v === null) return "";
    switch (c.t) {
      case "n": {
        const v = c.v as number;
        if (c.z && XLSX.SSF.is_date(c.z as string)) return serialToIso(v, date1904);
        return String(v);
      }
      case "b":
        return c.v ? "true" : "false";
      case "d":
        return (c.v as Date).toISOString().replace("T", " ").replace(/\.000Z$/, "").replace(/ 00:00:00$/, "");
      case "e":
        return "";
      default:
        return String(c.v);
    }
  };

  // First non-empty row in range is the header.
  let headerRow = -1;
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = data[r];
    if (row && row.slice(range.s.c, range.e.c + 1).some((c) => text(c) !== "")) {
      headerRow = r;
      break;
    }
  }
  if (headerRow < 0) throw new ExcelError("not_a_table", "This sheet is empty.");
  const width = range.e.c - range.s.c + 1;
  const header = Array.from({ length: width }, (_, i) => text(data[headerRow]?.[range.s.c + i]).trim());
  // Trim trailing empty header columns.
  let lastCol = header.length - 1;
  while (lastCol >= 0 && header[lastCol] === "") lastCol--;
  const filled = header.slice(0, lastCol + 1).filter((h) => h !== "").length;
  if (filled < 2 || filled < (lastCol + 1) * 0.5) {
    throw new ExcelError("not_a_table", "This sheet does not look like a data table.");
  }

  const lines: string[] = [];
  lines.push(header.slice(0, lastCol + 1).map((h, i) => csvCell(h || `column_${i + 1}`)).join(","));
  let rows = 0;
  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const row = data[r];
    if (!row) continue;
    const cells = Array.from({ length: lastCol + 1 }, (_, i) => text(row[range.s.c + i]));
    if (cells.every((v) => v === "")) continue;
    lines.push(cells.map(csvCell).join(","));
    rows++;
  }
  if (rows === 0) throw new ExcelError("not_a_table", "This sheet only contains a header row.");
  return { csv: lines.join("\n") + "\n", rows, columns: lastCol + 1 };
}
