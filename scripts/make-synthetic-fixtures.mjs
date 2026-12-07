// Generates the synthetic fixtures from TEST-PLAN section 2.2 plus a synthetic
// coffee-shop dataset (SYN-COFFEE) used as the public sample and as a stand-in
// for the Maven fixtures, which are kept out of the repository (PRD Q8).
//
// Every planted defect is counted here independently of Quick EDA and written to
// syn-coffee.expected.json, so integration tests compare against ground truth.
//
// Usage: node scripts/make-synthetic-fixtures.mjs [--big]

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = join(root, "packages/core/test/fixtures");
const samples = join(root, "apps/web/public/samples");
mkdirSync(fixtures, { recursive: true });
mkdirSync(samples, { recursive: true });

// Deterministic PRNG (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCsv(header, rows, delim = ",") {
  const cell = delim === "," ? csvCell : (v) => (v === null || v === undefined ? "" : String(v));
  return [header.map(cell).join(delim), ...rows.map((r) => r.map(cell).join(delim))].join("\n") + "\n";
}
const write = (name, content) => writeFileSync(join(fixtures, name), content);

// ---------------------------------------------------------------------------
// Small synthetic fixtures

write(
  "syn-semicolon.csv",
  toCsv(
    ["produk", "harga", "jumlah", "kota"],
    [
      ["Kopi Susu", "1.234,56", "2", "Bandung"],
      ["Teh Manis", "15.000", "1", "Jakarta"],
      ["Roti Bakar", "22.500,5", "3", "Surabaya"],
      ["Es Jeruk", "9.750", "1", "Jakarta"],
      ["Kopi Hitam", "12.000", "2", "Bandung"],
    ],
    ";",
  ),
);

write("syn-noheader.csv", "1,alpha,2023-01-01\n2,beta,2023-01-02\n3,gamma,2023-01-03\n4,delta,2023-01-04\n");
write("syn-bom.csv", "﻿city,amount\nBandung,10\nJakarta,20\nSurabaya,30\n");

{
  const r = rng(7);
  const rows = [];
  for (let i = 0; i < 60; i++) {
    const phone = `0812${String(Math.floor(r() * 1e8)).padStart(8, "0")}`;
    const zip = i % 3 === 0 ? `0${Math.floor(1000 + r() * 8999)}` : `${Math.floor(10000 + r() * 89999)}`;
    rows.push([i + 1, phone, zip]);
  }
  write("syn-leadzero.csv", toCsv(["row", "phone_number", "kode_pos"], rows));
}

{
  const r = rng(11);
  const first = ["Andi", "Budi", "Citra", "Dewi", "Eko", "Fitri", "Gilang", "Hana", "Indra", "Joko"];
  const last = ["Pratama", "Saputra", "Lestari", "Wijaya", "Santoso", "Hidayat", "Nugroho", "Kusuma"];
  const products = ["Kopi Susu", "Teh Tarik", "Roti Bakar", "Es Jeruk"];
  const rows = [];
  for (let i = 0; i < 200; i++) {
    const f = first[Math.floor(r() * first.length)];
    const l = last[Math.floor(r() * last.length)];
    rows.push([
      `${f} ${l}`,
      `${f.toLowerCase()}.${l.toLowerCase()}${i}@example.com`,
      `08${Math.floor(1 + r() * 9)}${String(Math.floor(r() * 1e9)).padStart(9, "0")}`,
      `3${String(Math.floor(r() * 1e15)).padStart(15, "0")}`,
      products[Math.floor(r() * products.length)],
      Math.floor(10 + r() * 90) * 1000,
    ]);
  }
  write("syn-pii.csv", toCsv(["nama_pelanggan", "email", "no_hp", "nik", "Nama_Produk", "total"], rows));
  writeFileSync(join(samples, "customers-pii.csv"), toCsv(["nama_pelanggan", "email", "no_hp", "nik", "Nama_Produk", "total"], rows));
}

write("syn-empty.csv", "");
write("syn-headeronly.csv", "a,b,c\n");
write("syn-ragged.csv", "a,b,c\n1,2,3\n4,5\n6,7,8,9,10\n11,12,13\n");

{
  const r = rng(3);
  const rows = [];
  for (let i = 0; i < 200; i++) {
    rows.push([i + 1, i < 90 ? "" : `note ${Math.floor(r() * 10)}`, "same", Math.round(r() * 100)]);
  }
  write("syn-missing.csv", toCsv(["row", "comment", "constant_col", "score"], rows));
}

// ---------------------------------------------------------------------------
// SYN-COFFEE: synthetic coffee-shop sales, Jan–Jun 2023

const stores = [
  { id: 1, name: "Riverside" },
  { id: 2, name: "O'Connor Square" },
  { id: 4, name: "Hilltop" },
];
// product_id, category, type, detail, price
const products = [
  [1, "Coffee", "Drip coffee", "House Blend", 2.5],
  [2, "Coffee", "Drip coffee", "Dark Roast", 2.75],
  [3, "Coffee", "Espresso", "Espresso Shot", 2.0],
  [4, "Coffee", "Espresso", "Cappuccino", 3.25],
  [5, "Coffee", "Espresso", "Latte", 3.5],
  [6, "Coffee", "Espresso", "Flat White", 3.75],
  [7, "Tea", "Black tea", "Breakfast Tea", 2.5],
  [8, "Tea", "Green tea", "Sencha", 2.75],
  [9, "Tea", "Herbal tea", "Chamomile", 2.5],
  [10, "Tea", "Chai", "Spiced Chai", 3.0],
  [11, "Bakery", "Pastry", "Butter Croissant", 3.5],
  [12, "Bakery", "Pastry", "Almond Croissant", 3.75],
  [13, "Bakery", "Muffin", "Blueberry Muffin", 3.0],
  [14, "Bakery", "Scone", "Cheddar Scone", 3.25],
  [15, "Chocolate", "Drinking chocolate", "Hot Chocolate", 4.0],
  [16, "Chocolate", "Bar", "Dark Chocolate Bar", 6.0],
  [17, "Merchandise", "Mug", "Ceramic Mug", 14.0],
  [18, "Merchandise", "Beans", "Whole Beans 250g", 18.0],
  [19, "Merchandise", "Tumbler", "Travel Tumbler", 28.0],
  [20, "Merchandise", "Gift", "Gift Box", 45.0],
];
const productWeights = [10, 6, 5, 9, 10, 5, 6, 4, 3, 4, 6, 3, 4, 3, 4, 2, 0.8, 0.6, 0.4, 0.2];
const hourWeights = { 6: 4, 7: 10, 8: 12, 9: 12, 10: 13, 11: 7, 12: 6, 13: 6, 14: 6, 15: 6, 16: 5, 17: 5, 18: 4, 19: 2, 20: 1 };

function pick(r, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return i;
  }
  return weights.length - 1;
}

function makeCoffee() {
  const r = rng(2023);
  const rows = [];
  const hours = Object.keys(hourWeights).map(Number);
  const hw = hours.map((h) => hourWeights[h]);
  const start = Date.UTC(2023, 0, 1);
  const conflictProducts = new Set([4, 11, 13]); // these get a second price for some rows
  const spacedProduct = 11; // "Butter Croissant " with trailing space in some rows
  for (let day = 0; day < 181; day++) {
    const date = new Date(start + day * 86400000).toISOString().slice(0, 10);
    const perDay = Math.round(60 + (day / 180) * 70 + (r() - 0.5) * 10); // rising volume
    for (let k = 0; k < perDay; k++) {
      const store = stores[Math.floor(r() * stores.length)];
      const p = products[pick(r, productWeights)];
      const h = hours[pick(r, hw)];
      const time = `${String(h).padStart(2, "0")}:${String(Math.floor(r() * 60)).padStart(2, "0")}:${String(Math.floor(r() * 60)).padStart(2, "0")}`;
      const qty = [1, 1, 1, 1, 1, 1, 2, 2, 2, 3][Math.floor(r() * 10)];
      let price = p[4];
      if (conflictProducts.has(p[0]) && r() < 0.1) price = +(price + 0.25).toFixed(2);
      let detail = p[3];
      if (p[0] === spacedProduct && r() < 0.3) detail = `${detail} `;
      rows.push({ date, time, qty, store, p, price, detail });
    }
  }
  // Sort by date/time, assign IDs with gaps
  rows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  let id = 1;
  const gapEvery = Math.floor(rows.length / 40);
  const out = [];
  let gaps = 0;
  rows.forEach((row, i) => {
    if (i > 0 && i % gapEvery === 0 && gaps < 37) {
      id += 1; // skip one number
      gaps += 1;
    }
    out.push([id, row.date, row.time, row.qty, row.store.id, row.store.name, row.p[0], row.price, row.p[1], row.p[2], row.detail]);
    id += 1;
  });
  // Plant duplicates that differ only by transaction_id
  const dupes = 25;
  for (let d = 0; d < dupes; d++) {
    const src = out[Math.floor(r() * out.length)];
    out.push([id++, ...src.slice(1)]);
  }
  return { header: ["transaction_id", "transaction_date", "transaction_time", "transaction_qty", "store_id", "store_location", "product_id", "unit_price", "product_category", "product_type", "product_detail"], rows: out };
}

const coffee = makeCoffee();
const coffeeCsv = toCsv(coffee.header, coffee.rows);
write("syn-coffee.csv", coffeeCsv);
writeFileSync(join(samples, "coffee-shop-sales.csv"), coffeeCsv);

// Ground truth, computed directly from the generated rows.
{
  const rows = coffee.rows;
  const key = (r) => JSON.stringify(r.slice(1));
  const seen = new Set();
  let dupExclId = 0;
  for (const r of rows) {
    const k = key(r);
    if (seen.has(k)) dupExclId++;
    else seen.add(k);
  }
  const ids = rows.map((r) => r[0]);
  const idGaps = Math.max(...ids) - Math.min(...ids) + 1 - new Set(ids).size;
  const ws = rows.filter((r) => r[10] !== r[10].trim());
  const pricesByProduct = new Map();
  for (const r of rows) {
    const s = pricesByProduct.get(r[6]) ?? new Set();
    s.add(r[7]);
    pricesByProduct.set(r[6], s);
  }
  const keyConflicts = [...pricesByProduct.values()].filter((s) => s.size > 1).length;
  const byStore = {};
  for (const r of rows) byStore[r[5]] = (byStore[r[5]] ?? 0) + 1;
  const byCategory = {};
  for (const r of rows) byCategory[r[8]] = (byCategory[r[8]] ?? 0) + 1;
  const byHour = {};
  for (const r of rows) {
    const h = Number(r[2].slice(0, 2));
    byHour[h] = (byHour[h] ?? 0) + 1;
  }
  const byQty = {};
  for (const r of rows) byQty[r[3]] = (byQty[r[3]] ?? 0) + 1;
  const byMonth = {};
  for (const r of rows) byMonth[r[1].slice(0, 7)] = (byMonth[r[1].slice(0, 7)] ?? 0) + 1;
  const hokRows = rows.filter((r) => r[5] === "O'Connor Square").length;
  const priceBetween = rows.filter((r) => r[7] >= 3 && r[7] <= 4).length;
  const expected = {
    rowCount: rows.length,
    columnCount: coffee.header.length,
    duplicatesExclId: dupExclId,
    idGaps,
    whitespaceRows: ws.length,
    whitespaceValues: new Set(ws.map((r) => r[10])).size,
    keyConflicts,
    productDetailUnique: new Set(rows.map((r) => r[10])).size,
    distinctDates: new Set(rows.map((r) => r[1])).size,
    byStore,
    byCategory,
    byHour,
    byQty,
    byMonth,
    filterStoreApostrophe: hokRows,
    filterPrice3to4: priceBetween,
  };
  write("syn-coffee.expected.json", JSON.stringify(expected, null, 2) + "\n");
  console.log("SYN-COFFEE", expected.rowCount, "rows");
}

// ---------------------------------------------------------------------------
// SYN-COFFEE-15MB (only with --big): SYN-COFFEE repeated to the size of MAV-RAW
// (±15 MB, ±150k rows) for TC-PRF-01. Not committed.

if (process.argv.includes("--big")) {
  mkdirSync(join(root, "fixtures-private"), { recursive: true });
  const lines = [coffee.header.join(",")];
  let id = 1;
  for (let k = 0; k < 9; k++) {
    for (const r of coffee.rows) lines.push([id++, ...r.slice(1)].map(csvCell).join(","));
  }
  writeFileSync(join(root, "fixtures-private/syn-coffee-15mb.csv"), lines.join("\n") + "\n");
  console.log("SYN-COFFEE-15MB", id - 1, "rows");
}

// ---------------------------------------------------------------------------
// SYN-BIG-100 (only with --big; not committed)

if (process.argv.includes("--big")) {
  const r = rng(100);
  const cats = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"];
  const lines = ["id,category,value,score,flag,created"];
  let size = lines[0].length;
  let i = 0;
  while (size < 100 * 1024 * 1024) {
    const line = `${i},${cats[Math.floor(r() * cats.length)]},${(r() * 1000).toFixed(3)},${Math.floor(r() * 100)},${r() < 0.5 ? "true" : "false"},2023-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`;
    lines.push(line);
    size += line.length + 1;
    i++;
  }
  mkdirSync(join(root, "fixtures-private"), { recursive: true });
  writeFileSync(join(root, "fixtures-private/syn-big-100.csv"), lines.join("\n") + "\n");
  console.log("SYN-BIG-100", i, "rows");
}
