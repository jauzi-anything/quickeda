// Builds e2e/fixtures/syn-workbook.xlsx: a synthetic stand-in for the Maven
// workbook (TEST-PLAN MAV-XLSX). It has a report sheet first, a data sheet with
// an Excel table "Penjualan", real date/time cells, formula cells with cached
// values, Indonesian day names and a Ya/Tidak flag.
import { strToU8, unzipSync, zipSync } from "fflate";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "e2e", "fixtures");
mkdirSync(outDir, { recursive: true });

let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const stores = ["Riverside", "O'Connor Square", "Hilltop"];

const ROWS = 2000;
const header = ["transaction_id", "transaction_date", "transaction_time", "store_location", "Hari", "unit_price", "transaction_qty", "Omzet", "Tanda_Harga_Ganda"];
const ws = {};
const set = (r, c, cell) => (ws[XLSX.utils.encode_cell({ r, c })] = cell);
header.forEach((h, c) => set(0, c, { t: "s", v: h }));
const start = Date.UTC(2023, 0, 1);
for (let i = 0; i < ROWS; i++) {
  const r = i + 1;
  const dayOffset = Math.floor((i / ROWS) * 181);
  const serial = 44927 + dayOffset; // 2023-01-01
  const weekday = new Date(start + dayOffset * 86400000).getUTCDay();
  const seconds = 6 * 3600 + Math.floor(rand() * 15 * 3600);
  const price = [2.5, 3, 3.25, 3.75, 4.5][Math.floor(rand() * 5)];
  const qty = 1 + Math.floor(rand() * 3);
  set(r, 0, { t: "n", v: i + 1 });
  set(r, 1, { t: "n", v: serial, z: "yyyy-mm-dd" });
  set(r, 2, { t: "n", v: seconds / 86400, z: "hh:mm:ss" });
  set(r, 3, { t: "s", v: stores[i % 3] });
  set(r, 4, { t: "s", v: days[weekday] });
  set(r, 5, { t: "n", v: price });
  set(r, 6, { t: "n", v: qty });
  set(r, 7, { t: "n", v: +(price * qty).toFixed(2), f: `F${r + 1}*G${r + 1}` });
  set(r, 8, { t: "s", v: price === 4.5 ? "Ya" : "Tidak" });
}
const lastRef = XLSX.utils.encode_cell({ r: ROWS, c: header.length - 1 });
ws["!ref"] = `A1:${lastRef}`;

const cover = XLSX.utils.aoa_to_sheet([
  ["Laporan EDA Coffee Shop"],
  [],
  ["Laporan ini merangkum hasil eksplorasi data penjualan selama enam bulan pertama tahun 2023, termasuk catatan kualitas data."],
  [],
  ["Toko", "Transaksi"],
  ["Riverside", 667],
]);
const summary = XLSX.utils.aoa_to_sheet([
  ["Bulan", "Total"],
  ["Jan", 100],
  ["Feb", 120],
]);

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, cover, "UK2_EDA");
XLSX.utils.book_append_sheet(wb, ws, "Transactions");
XLSX.utils.book_append_sheet(wb, summary, "Ringkasan");
const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

// Add an Excel table definition for the Transactions sheet (sheet2.xml).
const files = unzipSync(new Uint8Array(buf));
const ref = `A1:${lastRef}`;
files["xl/tables/table1.xml"] = strToU8(
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="Penjualan" displayName="Penjualan" ref="${ref}" totalsRowShown="0">` +
    `<autoFilter ref="${ref}"/><tableColumns count="${header.length}">` +
    header.map((h, i) => `<tableColumn id="${i + 1}" name="${h}"/>`).join("") +
    `</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`,
);
files["xl/worksheets/_rels/sheet2.xml.rels"] = strToU8(
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rIdT1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/></Relationships>`,
);
let sheet = new TextDecoder().decode(files["xl/worksheets/sheet2.xml"]);
if (!sheet.includes("xmlns:r=")) sheet = sheet.replace("<worksheet ", '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
sheet = sheet.replace("</worksheet>", '<tableParts count="1"><tablePart r:id="rIdT1"/></tableParts></worksheet>');
files["xl/worksheets/sheet2.xml"] = strToU8(sheet);
let types = new TextDecoder().decode(files["[Content_Types].xml"]);
types = types.replace(
  "</Types>",
  '<Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/></Types>',
);
files["[Content_Types].xml"] = strToU8(types);

writeFileSync(join(outDir, "syn-workbook.xlsx"), zipSync(files));
// Expected values for the E2E test
const hari = {};
for (let i = 1; i <= ROWS; i++) {
  const v = ws[XLSX.utils.encode_cell({ r: i, c: 4 })].v;
  hari[v] = (hari[v] ?? 0) + 1;
}
writeFileSync(join(outDir, "syn-workbook.expected.json"), JSON.stringify({ rows: ROWS, columns: header.length, hari }, null, 2));
console.log("syn-workbook.xlsx written");
