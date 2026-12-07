# Quick EDA — Technical Design Document (TDD)

| | |
|---|---|
| **Versi** | 0.2 (draft) |
| **Tanggal** | 6 Desember 2026 |
| **Pemilik** | Dzikri |
| **Status** | Draft |
| **Dokumen terkait** | `PRD.md`, `TEST-PLAN.md` |

### Riwayat perubahan

| Versi | Perubahan |
|---|---|
| 0.1 | Draft awal |
| 0.2 | (1) Hosting statis di VPS dan model komputasi event-driven (bagian 6 dan 11, ADR-006, ADR-007). (2) Jalur ingest Excel (bagian 8.1). (3) Deteksi tipe diperbarui: tipe waktu, kolom kode, periode bulan, urutan alami (bagian 8.2). (4) Pemeriksaan kualitas baru (bagian 8.4). (5) Generator insight berbasis template (bagian 8.6, ADR-008). (6) Hosting Vercel diganti VPS |

---

## 1. Ringkasan

Quick EDA adalah aplikasi web statis yang disajikan dari VPS. Server hanya mengirim file (HTML, JS, WASM); seluruh pemrosesan data terjadi di browser pengguna:

- DuckDB-WASM membaca file dan menjalankan query SQL di dalam Web Worker.
- Paket `core` mengubah hasil query menjadi profil dataset, checklist kualitas, kalimat insight, dan spesifikasi chart.
- UI Next.js merender dashboard dengan ECharts.

Tidak ada backend, tidak ada database server, dan tidak ada proses aplikasi yang berjalan di VPS.

Komputasi bersifat **event-driven** di dua sisi:

- **Server** hanya bekerja ketika ada request file statis. Request itu pun sebagian besar dilayani dari cache.
- **Browser** hanya menghitung ketika pengguna melakukan aksi.

---

## 2. Arsitektur tingkat tinggi

```mermaid
flowchart LR
    subgraph VPS["VPS (hanya file statis)"]
        WS[Caddy / Nginx<br/>HTML, JS, WASM]
    end

    U[Pengguna] -->|buka halaman| WS
    WS -->|aset, di-cache permanen| UI

    subgraph Browser
        subgraph Main["Main thread (Next.js)"]
            UI[UI & dashboard<br/>ECharts]
            ST[State store<br/>profil + filter + mode]
            RE[Rule engine + insight<br/>core]
        end
        subgraph W["Web Worker (dibuat saat file pertama dipilih)"]
            API[Worker API<br/>Comlink]
            XL[Parser Excel]
            DB[(DuckDB-WASM)]
            PR[Profiler + checks<br/>core]
        end
    end

    U -->|pilih file| UI
    UI -->|event: loadFile| API
    API --> XL --> DB
    PR -->|query SQL| DB
    API -->|DatasetProfile| ST
    ST --> RE
    RE -->|ChartSpec + Insight| UI
    UI -->|event: filter / tipe / mode| ST
    ST -->|event: recompute| API
```

Prinsip utama:

- **Data mentah tidak pernah masuk ke main thread.** Main thread hanya menerima hasil agregasi (statistik, bin histogram, top-N) dalam bentuk JSON kecil.
- **Data tidak pernah menyentuh VPS.** Server tidak punya endpoint untuk menerima data.
- **`core` bersifat murni.** Paket `core` berisi logika deteksi, query builder, pemeriksaan kualitas, generator insight, dan pemilihan chart. Ia tidak bergantung pada React, DOM, atau DuckDB secara langsung (DuckDB disuntikkan lewat interface). Inilah bagian yang nanti dipakai ulang oleh Quick BI.

---

## 3. Tech stack

| Lapisan | Pilihan | Alasan singkat |
|---|---|---|
| Framework | Next.js (App Router, `output: 'export'`) + TypeScript | Menghasilkan file statis murni; tidak perlu `next start` di server |
| Engine data | DuckDB-WASM | SQL analitik cepat di browser; membaca CSV langsung (ADR-002) |
| Parser Excel | SheetJS, dijalankan di Web Worker | Membaca `.xlsx` di browser. Pasang dari distribusi resmi SheetJS, karena versi di registry npm sudah lama tidak diperbarui |
| Komunikasi worker | Web Worker + Comlink | Memanggil fungsi worker seperti fungsi async biasa |
| Chart | Apache ECharts (import modular) | Performa baik, heatmap bawaan, event klik dan brush untuk crossfilter (ADR-003) |
| UI | Tailwind CSS + shadcn/ui | Cepat dan konsisten |
| State | Zustand | Ringan; cocok untuk state filter dan mode tampilan |
| Unit test | Vitest | Cepat, kompatibel TypeScript |
| E2E test | Playwright | Bisa memantau request jaringan dan aktivitas idle |
| Monorepo | pnpm workspaces | Sederhana untuk dua paket |
| Hosting | VPS + Caddy (atau Nginx), opsional di belakang Cloudflare | File statis saja; resource server minimal (ADR-006) |
| CI/CD | GitHub Actions → build → `rsync` ke VPS | Build tidak dilakukan di VPS, sehingga CPU/RAM VPS tidak terpakai saat deploy |

---

## 4. Struktur repository

```
quick-eda/
├── apps/
│   └── web/                       # Next.js app (static export)
│       ├── app/
│       │   ├── page.tsx           # landing + upload
│       │   └── dashboard/
│       ├── components/
│       │   ├── upload/            # dropzone, pemilih sheet Excel
│       │   ├── summary/           # Summary + status kesehatan
│       │   ├── quality/           # checklist kualitas data
│       │   ├── column-card/
│       │   ├── charts/            # wrapper ECharts per jenis chart
│       │   └── filters/
│       ├── workers/
│       │   ├── engine.worker.ts   # DuckDB + profiler
│       │   └── excel.ts           # ingest Excel (dipanggil dari worker)
│       ├── stores/                # Zustand stores
│       └── public/
│           ├── duckdb/            # aset DuckDB-WASM yang di-self-host
│           └── samples/           # contoh dataset
├── packages/
│   └── core/                      # logika murni, tanpa UI
│       ├── src/
│       │   ├── types.ts
│       │   ├── detect/            # deteksi tipe, kolom kode, PII, urutan alami
│       │   ├── profile/           # query builder statistik
│       │   ├── checks/            # pemeriksaan kualitas + ambang batas
│       │   ├── insight/           # template kalimat Summary & kartu
│       │   ├── rules/             # pemilihan chart
│       │   ├── filter/            # SQL builder untuk filter
│       │   └── mask/              # penyamaran PII
│       └── test/
│           └── fixtures/          # CSV kecil; fixture Maven di luar repo
├── deploy/
│   ├── Caddyfile
│   └── deploy.sh                  # rsync hasil build ke VPS
├── docs/
│   ├── PRD.md
│   ├── TDD.md
│   ├── TEST-PLAN.md
│   └── adr/
├── pnpm-workspace.yaml
└── README.md
```

---

## 5. Alur data

### 5.1 Upload dan profiling

```mermaid
sequenceDiagram
    actor User
    participant UI as UI (main thread)
    participant W as Worker
    participant DB as DuckDB-WASM

    User->>UI: drop file (CSV / XLSX)
    UI->>W: loadFile(File)   [worker dibuat jika belum ada]
    alt CSV
        W->>DB: registerFileHandle + read_csv(auto_detect)
    else XLSX
        W->>W: baca daftar sheet & tabel
        W-->>UI: daftar sheet + saran
        User->>UI: pilih sheet
        UI->>W: loadSheet(nama)
        W->>W: parse sheet terpilih saja → CSV/Arrow
        W->>DB: muat ke tabel data
    end
    W-->>UI: progress("parsing selesai")
    W->>DB: deteksi tipe (sampel + validasi)
    W->>DB: statistik per kolom, checks, korelasi
    W-->>UI: DatasetProfile (bertahap)
    UI->>UI: rule engine + insight → ChartSpec[], Insight[]
    UI-->>User: Summary tampil lebih dulu, lalu kartu
```

### 5.2 Crossfilter

```mermaid
sequenceDiagram
    actor User
    participant UI
    participant S as Filter store
    participant W as Worker

    User->>UI: klik bar "Hell's Kitchen" di kolom store_location
    UI->>S: addFilter({column: "store_location", op: "eq", value: "Hell's Kitchen"})
    S->>W: recompute(FilterState, queryId=7)
    W->>W: batalkan query 6 jika masih berjalan
    W->>W: buildWhere(FilterState) → query agregasi ulang
    W-->>S: hasil (queryId=7)
    S-->>UI: render ulang chart + kalimat Summary untuk subset
```

---

## 6. Model komputasi event-driven

Target NFR-10: browser hanya bekerja sebagai respons atas aksi pengguna. Saat pengguna diam, CPU tidak terpakai sama sekali, dan VPS juga tidak bekerja.

### 6.1 Daftar event

| Event | Pemicu | Pekerjaan | Hasil |
|---|---|---|---|
| `file.selected` | Drop/pilih file | Buat worker (lazy), muat DuckDB, ingest | Daftar sheet (Excel) atau langsung profiling |
| `sheet.selected` | Pilih sheet Excel | Parse sheet itu saja | Profiling |
| `filter.changed` | Klik chart, hapus chip | Query agregasi ulang dengan `WHERE` | Chart, KPI, dan kalimat untuk subset |
| `columnType.overridden` | Ubah tipe di kartu | Hitung ulang statistik kolom itu saja | Kartu kolom baru |
| `viewMode.changed` | Toggle Summary/Analyst | Tidak ada query; hanya render ulang | Tampilan berbeda |
| `pii.toggled` | Toggle tampilkan nilai sensitif | Ambil ulang nilai top-N kolom PII tanpa masking | Kartu PII |
| `session.cleared` | Tombol "Hapus sesi" | `worker.terminate()` | Memori dibebaskan |

### 6.2 Aturan

- **Tanpa polling dan timer berulang.** Tidak ada `setInterval`, tidak ada auto-refresh. `setTimeout` hanya dipakai untuk debounce (150 ms).
- **Worker dibuat secara lazy.** DuckDB-WASM baru diunduh dan diinisialisasi setelah pengguna memilih file. Pengunjung yang hanya melihat landing page tidak memicu unduhan WASM.
- **Pembatalan.** Setiap event `filter.changed` membawa `queryId` yang bertambah. Query lama dibatalkan lewat interrupt DuckDB jika masih berjalan. Hasil dengan `queryId` usang diabaikan.
- **Hanya hitung yang berubah.** Override tipe kolom hanya menghitung ulang kolom itu. Ganti mode tampilan tidak menyentuh worker sama sekali.
- **Render lazy.** Kartu kolom di luar layar tidak dirender dan tidak dihitung ulang saat filter berubah, sampai kartu itu terlihat (IntersectionObserver). Hasilnya ditandai *stale* dan dihitung saat masuk layar.
- **Batch query.** Statistik semua kolom numerik dihitung dalam satu query agregat, bukan satu query per kolom.

---

## 7. Model data

```ts
// packages/core/src/types.ts

export type ColumnType =
  | "numeric" | "categorical" | "datetime" | "time"
  | "boolean" | "text" | "id";

export type ColumnRole = "measure" | "code" | "id" | "attribute";

export interface NumericStats {
  min: number; max: number; mean: number; median: number;
  std: number; q1: number; q3: number; p90: number;
  skewness: number; outlierCount: number; upperFence: number;
  histogram: { binStart: number; binEnd: number; count: number }[];
}

export interface CategoricalStats {
  uniqueCount: number;
  topN: { value: string; count: number }[];
  otherCount: number;
  naturalOrder?: string[];          // FR-36: urutan hari/bulan/segmen
}

export interface DatetimeStats {
  min: string; max: string;
  granularity: "day" | "week" | "month" | "year";
  dateOnly: boolean;                // jam selalu 00:00:00
  missingPeriods: number;           // FR-11
  series: { period: string; count: number; days: number }[];
}

export interface TimeStats {
  earliest: string; latest: string;
  byHour: { hour: number; count: number }[];
  peakHour: number;
}

export interface ColumnProfile {
  name: string;
  detectedType: ColumnType;
  overrideType?: ColumnType;        // FR-10
  role: ColumnRole;                 // FR-35
  isPII: boolean;
  piiKind?: "email" | "phone" | "nik" | "person_name";
  missingCount: number;
  uniqueCount: number;
  whitespaceCount: number;          // FR-33
  numeric?: NumericStats;
  categorical?: CategoricalStats;
  datetime?: DatetimeStats;
  time?: TimeStats;
  insight?: Insight;                // FR-29
}

export type CheckId =
  | "constant" | "high_missing" | "exact_duplicates" | "duplicates_excl_id"
  | "whitespace" | "skewed" | "high_cardinality" | "imbalanced"
  | "redundant_numeric" | "redundant_categorical" | "key_conflict" | "id_gaps";

export interface CheckResult {
  id: CheckId;
  status: "passed" | "attention" | "info";
  columns: string[];
  value?: number;                   // mis. 398 baris, skewness 8.46
  title: string;                    // bahasa awam (FR-28)
  why: string;
  action: string;
  technicalDetail?: string;         // untuk mode Analyst
}

export interface Insight {
  key: string;                      // id template, mis. "cat.balanced"
  score: number;                    // prioritas untuk dipilih ke Summary
  text: string;                     // kalimat yang sudah dirender
  params: Record<string, string | number>;
  targetColumn?: string;
}

export type HealthStatus = "good" | "attention" | "poor";

export interface DatasetProfile {
  source: { fileName: string; fileSizeBytes: number; format: "csv" | "xlsx"; sheet?: string };
  rowCount: number;
  filteredRowCount: number;
  columnCount: number;
  columns: ColumnProfile[];
  correlation?: { columns: string[]; matrix: number[][] };
  checks: CheckResult[];
  health: HealthStatus;
  summary: Insight[];               // FR-25
}

export type FilterClause =
  | { column: string; op: "eq"; value: string | number | boolean }
  | { column: string; op: "in"; values: (string | number)[] }
  | { column: string; op: "between"; min: number; max: number };

export interface FilterState { clauses: FilterClause[] }

export interface ChartSpec {
  id: string;
  kind: "histogram" | "boxplot" | "bar" | "line" | "heatmap"
      | "scatter" | "missing" | "hourly";
  columns: string[];
  data: unknown;                    // hasil agregasi siap render
}
```

---

## 8. Profiling engine

### 8.1 Ingest

**CSV**
- File didaftarkan ke DuckDB sebagai *file handle*, lalu dibaca dengan `read_csv(..., auto_detect = true)`. Data tidak disalin ke main thread.

**Excel (`.xlsx`)**

1. **Daftar sheet tanpa parsing penuh.** Baca nama sheet saja, plus definisi tabel Excel dari `xl/tables/*.xml` (unzip ringan, mis. fflate, jika parser tidak menyediakannya).
2. **Skor "kemiripan tabel data" per sheet.** Ada tabel Excel → skor tertinggi. Baris pertama berisi teks unik semua → kemungkinan header. Jumlah baris besar, dan jumlah kolom per baris konsisten → kemungkinan data. Sel berisi kalimat panjang di kolom A → kemungkinan sheet laporan.
3. **Parse hanya sheet yang dipilih.** Gunakan nilai tersimpan (cached value) untuk sel berisi rumus. Pivot cache, chart, slicer, dan sheet lain tidak dimuat.
4. **Konversi ke DuckDB.** Baris dikonversi ke CSV atau Arrow memakai nilai mentah. Tanggal ditulis dalam format ISO 8601 oleh kode kita sendiri, bukan format tampilan Excel, agar tidak tertukar format `dd/mm` dan `mm/dd`. Jam-saja ditulis `HH:MM:SS`.
5. **Bebaskan memori parser.** Buffer file dan objek workbook dilepas begitu data masuk ke DuckDB.

Catatan ukuran: file Maven Roasters berukuran 25 MB, tetapi XML sheet `Transactions` berukuran ±142 MB setelah diekstrak, ditambah dua pivot cache ±82 MB. Karena itu batas ukuran Excel lebih kecil dari CSV, dan workbook ini menjadi kasus benchmark utama (TEST-PLAN TC-PRF-03).

### 8.2 Deteksi tipe kolom

Deteksi dijalankan pada sampel (maksimal 10.000 baris non-kosong per kolom), lalu divalidasi pada seluruh kolom dengan `TRY_CAST`. Urutan pengecekan:

1. **Boolean** — himpunan nilai unik (setelah lowercase dan trim) adalah subset dari `{true,false}`, `{ya,tidak}`, `{yes,no}`, `{y,n}`, atau `{0,1}`.
2. **Waktu** — ≥ 95% nilai cocok dengan `^\d{1,2}:\d{2}(:\d{2})?$` → `time`.
3. **Datetime** — ≥ 95% nilai lolos parsing tanggal (ISO, `dd/mm/yyyy`, `dd-mm-yyyy`, periode `yyyy-mm`). Jika semua jamnya `00:00:00`, maka `dateOnly = true`.
4. **Teks dengan nol di depan** — ada nilai yang cocok dengan `^0\d+$` → tetap string.
5. **Kolom kode (FR-35)** — nama cocok dengan `(^|[_\s])(id|kode|kd|code)([_\s]|$)` atau berakhiran `Id`. Jika rasio unik > 0,95 → `id`; selain itu `categorical` dengan `role = "code"`. Kolom kode tidak masuk korelasi.
6. **Numerik** — ≥ 95% nilai lolos `TRY_CAST(x AS DOUBLE)`. Mendukung format angka Indonesia (`1.234,56`) jika delimiter file adalah `;`.
7. **ID** — rasio unik > 0,95 dan bukan numerik desimal.
8. **Teks vs kategorikal** — rata-rata panjang > 50 karakter → teks; selain itu kategorikal.
9. **Numerik berkardinalitas rendah** — numerik dengan ≤ 10 nilai unik → ditampilkan sebagai kategorikal, statistik numerik tetap dihitung.

**Urutan alami (FR-36).** Kamus urutan di `core/src/detect/ordinal.ts` mencakup:
- nama hari (Senin–Minggu, Monday–Sunday),
- nama bulan (lengkap dan singkat, Indonesia dan Inggris),
- segmen waktu (Pagi, Siang, Sore, Malam).

Kolom kategorikal yang semua nilainya ada di satu kamus diberi `naturalOrder`.

### 8.3 Query statistik

Statistik dihitung dengan SQL. Statistik semua kolom numerik digabung dalam satu query. Contoh untuk satu kolom:

```sql
SELECT
  min(x), max(x), avg(x), median(x), stddev_samp(x),
  quantile_cont(x, 0.25) AS q1,
  quantile_cont(x, 0.75) AS q3,
  quantile_cont(x, 0.90) AS p90,
  skewness(x),
  count(*) FILTER (WHERE x IS NULL) AS missing
FROM data
WHERE <filter>;
```

Lain-lain:

- **Histogram** memakai lebar bin tetap (aturan Freedman–Diaconis, dibatasi 10–50 bin).
- **Top-N kategorikal** — `GROUP BY` + `ORDER BY count DESC LIMIT 10`, atau mengikuti `naturalOrder` jika ada.
- **Waktu** — `GROUP BY hour(x)`.
- **Datetime** — `GROUP BY date_trunc(granularity, x)`. Jumlah hari per periode juga dihitung, supaya tren bisa dinormalisasi per hari (Februari punya 28 hari).
- **Korelasi** — `corr(a, b)` untuk setiap pasangan kolom numerik dengan `role = "measure"` (maksimal 30 kolom).
- **Overview cepat** — `SUMMARIZE data` untuk tampilan awal sebelum statistik lengkap selesai.

### 8.4 Pemeriksaan kualitas data

Ambang batas mengikuti PRD bagian 6.8, disimpan sebagai konstanta di `core/src/checks/thresholds.ts`.

```sql
-- Duplikat persis
SELECT (SELECT count(*) FROM data)
     - (SELECT count(*) FROM (SELECT DISTINCT * FROM data));

-- Duplikat tanpa kolom ID (FR-32): kolom dengan role = 'id' dikeluarkan
SELECT (SELECT count(*) FROM data)
     - (SELECT count(*) FROM (SELECT DISTINCT c1, c2, ..., cn FROM data));

-- Spasi berlebih (FR-33), per kolom string
SELECT count(*) FILTER (WHERE col <> trim(col)) FROM data;

-- Kolom identik (FR-34), hanya untuk pasangan dengan uniqueCount sama
SELECT count(*) FILTER (WHERE a IS DISTINCT FROM b) = 0 FROM data;

-- Hubungan satu-satu (FR-34): uniq(a) = uniq(b) = uniq(a, b)
SELECT count(*) FROM (SELECT DISTINCT a, b FROM data);

-- Konflik kunci (FR-37): kolom kode × kolom atribut
SELECT count(*) FROM (
  SELECT key FROM data GROUP BY key HAVING count(DISTINCT attr) > 1
);

-- Celah ID (FR-38), kolom ID bilangan bulat
SELECT max(id) - min(id) + 1 - count(DISTINCT id) FROM data;
```

Untuk menghindari ledakan jumlah pasangan kolom, pemeriksaan pasangan (FR-34, FR-37) hanya dijalankan pada kandidat yang lolos prefilter dari profil, misalnya `uniqueCount` sama atau kolom berperan `code`, dengan batas 200 pasangan.

**Status kesehatan (FR-26):**
- **Baik** — 0 temuan berstatus *attention*.
- **Perlu perhatian** — 1–3 temuan *attention*.
- **Buruk** — > 3 temuan *attention*, atau duplikat > 5% baris, atau > 25% kolom memiliki missing > 50%.

### 8.5 Pemilihan chart (rule engine)

| Tipe kolom | Chart di kartu kolom |
|---|---|
| Numerik | Histogram + boxplot |
| Numerik berkardinalitas rendah | Bar chart frekuensi |
| Kategorikal | Bar chart horizontal top-10 + "Lainnya" (atau urutan alami) |
| Kode (`role = code`) | Bar chart top-10, tanpa statistik numerik |
| Datetime | Line chart jumlah baris per periode |
| Waktu | Bar chart jumlah baris per jam (0–23) |
| Boolean | Bar dua batang (proporsi) |
| Teks | Histogram panjang teks |
| ID | Tanpa chart; badge "kemungkinan ID" |

### 8.6 Generator insight (FR-25, FR-29)

Insight dibuat oleh aturan deterministik di `core/src/insight/`, bukan AI (ADR-008). Cara kerjanya:

1. Setiap aturan memeriksa satu kondisi, lalu menghasilkan `Insight` dengan skor prioritas.
2. Kartu kolom menampilkan insight dengan skor tertinggi untuk kolom itu.
3. Summary mengambil 2–3 insight dengan skor tertinggi dari seluruh kolom, ditambah kalimat status.

| Kunci | Kondisi | Template (Indonesia) |
|---|---|---|
| `cat.dominant` | Porsi teratas − porsi kedua ≥ 5 poin | "{top} mendominasi dengan {pct}% baris" |
| `cat.balanced` | Porsi top-3 berselisih < 3 poin | "{k} nilai teratas hampir setara, masing-masing {min}–{max}%" |
| `num.skewed` | skewness > 2 | "Sebagian besar nilai di bawah {p90}, tetapi ada beberapa yang jauh lebih besar (maks {max})" |
| `num.lowcard` | ≤ 10 nilai unik | "{pct}% baris bernilai {top}" |
| `dt.trend` | ≥ 3 periode | "Rata-rata baris per hari naik {ratio}× dari {first} ke {last}" (dinormalisasi per hari) |
| `dt.complete` | Tidak ada periode kosong | "Data lengkap setiap hari dari {start} sampai {end}" |
| `time.peak` | — | "Puncak pada pukul {h}; pukul {a}–{b} memuat {pct}% baris" |
| `bool.share` | — | "{pct}% baris bernilai {value}" |
| `text.sparse` | missing > 30% | "Hanya {pct}% baris yang terisi" |

Template kalimat Summary:

> "Dataset berisi {rows} baris dan {cols} kolom{, periode {start} sampai {end}}. Kualitas data {status}: {n_attention} hal perlu perhatian dan {n_info} catatan. Temuan menonjol: {insight_1}; {insight_2}."

Aturan penulisan:
- Hanya fakta terukur; tidak ada kata sebab-akibat ("karena", "akibat").
- Angka dibulatkan konsisten (1 desimal untuk persen) dan diformat sesuai locale UI.
- Semua template berada di satu file per bahasa, sehingga UI mudah diterjemahkan.

---

## 9. Crossfilter

- `FilterState` diubah menjadi klausa `WHERE` oleh `core/src/filter/buildWhere.ts`.
- **Keamanan query:** nama kolom di-quote sebagai identifier (`"` di-escape menjadi `""`), dan nilai dikirim sebagai parameter *prepared statement*. Nilai seperti `Hell's Kitchen` (mengandung `'`) harus terfilter benar tanpa merusak query.
- **Query usang:** lihat bagian 6.2.
- **Debounce:** perubahan filter beruntun (mis. brush pada histogram) di-debounce 150 ms.
- Kartu yang sedang difilter tetap menampilkan distribusi penuh dengan bagian terpilih disorot.
- Summary dan insight kartu dihitung ulang untuk subset yang terfilter.

---

## 10. Privasi dan keamanan

### 10.1 Content Security Policy

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval';
  worker-src 'self' blob:;
  connect-src 'self';
  img-src 'self' data: blob:;
  style-src 'self' 'unsafe-inline';
  object-src 'none';
  base-uri 'self';
  frame-ancestors 'none'
```

Kebijakan ini perlu diuji dengan build produksi, karena Next.js dan DuckDB-WASM bisa membutuhkan penyesuaian kecil.

### 10.2 Aturan lain

- Semua aset DuckDB-WASM di-self-host di `public/duckdb/`.
- Tidak ada analytics, error tracking, atau session replay.
- Tidak ada penulisan ke `localStorage`, `sessionStorage`, IndexedDB, maupun OPFS.
- Access log web server tidak mencatat apa pun selain request file statis, karena memang tidak ada request lain.

### 10.3 Deteksi dan penyamaran PII

| Jenis | Heuristik nama kolom | Pola nilai (≥ 80% cocok) | Contoh samaran |
|---|---|---|---|
| Email | `email`, `e_mail`, `surel` | `^[^@\s]+@[^@\s]+\.[^@\s]+$` | `dz***@gmail.com` |
| Nomor HP | `hp`, `no_hp`, `phone`, `telepon`, `wa` | `^(\+62\|62\|0)8\d{7,11}$` | `0812****7890` |
| NIK | `nik`, `ktp` | `^\d{16}$` | `3374************` |
| Nama orang | `nama`, `name`, `full_name`, `nama_lengkap`, `customer_name`, `nama_pelanggan` | — | `D*****` |

**Pengecualian nama:** kolom yang diawali `nama`/`name` lalu diikuti kata benda non-orang (`produk`, `product`, `toko`, `store`, `barang`, `item`, `kategori`) **bukan** PII. Contoh dari Maven: `Nama_Produk` dan `Nama_Toko`.

Penyamaran dilakukan di worker sebelum hasil dikirim ke main thread.

---

## 11. Hosting di VPS dan efisiensi resource

### 11.1 Prinsip

- **Build di CI, bukan di VPS.** GitHub Actions menjalankan `next build` (static export), lalu mengirim folder `out/` ke VPS dengan `rsync`.
- **VPS hanya menjalankan web server statis.** Tidak ada Node.js, PM2, Docker container aplikasi, maupun database.
- **Hampir semua request dilayani dari cache.** Aset ber-hash (`/_next/static/*`) dan file DuckDB-WASM diberi cache permanen. Setelah kunjungan pertama, browser tidak meminta ulang file besar.
- **Kompresi dilakukan saat build.** File `.br` dan `.gz` dibuat di CI, sehingga web server tidak memakai CPU untuk kompresi.
- **Opsional:** taruh Cloudflare di depan VPS. Aset statis lalu dilayani dari edge, dan VPS hampir tidak menerima request.

### 11.2 Contoh Caddyfile

```caddyfile
quickeda.example.com {
    root * /srv/quick-eda
    file_server {
        precompressed br gzip
    }

    header {
        Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "no-referrer"
        -Server
    }

    @immutable path /_next/static/* /duckdb/*
    header @immutable Cache-Control "public, max-age=31536000, immutable"

    @html path *.html /
    header @html Cache-Control "no-cache"

    try_files {path} {path}.html {path}/index.html
}
```

Pastikan nama file aset DuckDB di `/duckdb/` mengandung versi atau hash, supaya cache permanen aman saat versi diperbarui.

### 11.3 Anggaran resource

| Sumber daya | Target di VPS |
|---|---|
| Proses aplikasi | 0 (hanya Caddy/Nginx) |
| RAM web server | < 50 MB |
| CPU saat idle | ±0% |
| CPU per request | Hanya pengiriman file; tanpa kompresi on-the-fly, tanpa rendering |
| Disk | Ukuran folder `out/` (perkiraan puluhan MB, termasuk WASM) |
| Bandwidth | Dominan pada kunjungan pertama (bundle WASM); kunjungan berikutnya hampir nol karena cache |

---

## 12. Performa

| Teknik | Tujuan |
|---|---|
| File handle (tanpa salin ke JS) | Menghemat memori |
| Semua agregasi di SQL; statistik numerik dalam satu query | Main thread hanya menerima JSON kecil; overhead query minimal |
| Profiling bertahap (Summary dulu) | Hasil pertama tampil cepat |
| Excel: parse sheet terpilih saja | Pivot cache dan sheet laporan tidak memakan memori |
| Sampling scatter (≤ 5.000 titik) | Render tetap ringan |
| Render dan hitung ulang kartu secara lazy | Dataset dengan banyak kolom tetap lancar |
| Worker dan WASM dimuat setelah file dipilih | Landing page ringan |

Batas memori: DuckDB-WASM berjalan di ruang memori WebAssembly 32-bit. Batas ukuran file ditentukan setelah benchmark: CSV 50/100/200/500 MB, dan workbook Maven Roasters (25 MB) untuk Excel.

Varian bundle: mulai dengan bundle *single-thread* DuckDB-WASM agar tidak perlu header cross-origin isolation (COOP/COEP).

---

## 13. Penanganan error

| Kondisi | Perilaku |
|---|---|
| File bukan CSV/XLSX atau rusak | Pesan error + saran |
| File `.xls` (format lama) atau `.xlsx` terproteksi password | Pesan "format tidak didukung" + saran simpan ulang sebagai `.xlsx` atau CSV |
| Sheet yang dipilih tidak berisi tabel | Pesan "sheet ini tampaknya bukan tabel data" + kembali ke pemilih sheet |
| File kosong atau hanya header | Pesan error yang spesifik |
| Melebihi batas ukuran | Ditolak sebelum diproses, dengan menampilkan ukuran file dan batasnya |
| Worker kehabisan memori | Tangkap error, hentikan worker, sarankan file lebih kecil atau CSV |
| Query gagal untuk satu kolom | Kartu kolom itu menampilkan error; kolom lain tetap tampil |

---

## 14. Strategi pengujian

Rincian kasus uji, fixture, dan nilai acuan ada di `TEST-PLAN.md`. Ringkasnya:

| Level | Cakupan | Alat |
|---|---|---|
| Unit | Deteksi tipe, kolom kode, PII, urutan alami, checks, insight, `buildWhere` | Vitest |
| Integrasi | Profiler terhadap fixture Maven dengan DuckDB sungguhan; hasil dibandingkan dengan nilai acuan | Vitest + DuckDB (Node) |
| E2E | Upload → Summary → crossfilter → hapus sesi; pemilih sheet Excel | Playwright |
| Privasi | Tidak ada request keluar ke origin lain selama sesi | Playwright |
| Event-driven | Tidak ada aktivitas worker, jaringan, maupun long task saat idle | Playwright + PerformanceObserver |
| Performa | Waktu profiling CSV dan workbook Maven tercatat di CI | Skrip benchmark |

---

## 15. Architecture Decision Records (ADR)

### ADR-001 — Pemrosesan sepenuhnya di sisi klien

- **Status:** Diterima
- **Konteks:** Pengguna bisa mengunggah data sensitif. Backend berarti biaya server, antrean upload, dan tanggung jawab sebagai pemroses data.
- **Keputusan:** Semua parsing dan analisis berjalan di browser.
- **Konsekuensi:** Privasi kuat dan beban server nol. Ukuran dataset dibatasi oleh memori browser. Fitur penyimpanan dan berbagi ditunda ke Quick BI.

### ADR-002 — DuckDB-WASM sebagai engine data

- **Status:** Diterima
- **Konteks:** Alternatifnya Arquero (JavaScript murni), Pyodide (pandas di browser), atau menulis parser dan statistik sendiri.
- **Keputusan:** Memakai DuckDB-WASM.
- **Konsekuensi:** Query SQL analitik yang cepat dan fungsi statistik bawaan. Bundle relatif besar, sehingga dimuat secara lazy dan di-cache permanen.

### ADR-003 — Apache ECharts untuk visualisasi

- **Status:** Diterima
- **Konteks:** Alternatifnya Recharts, Plotly, atau D3.
- **Keputusan:** Memakai ECharts dengan import modular.
- **Konsekuensi:** Render canvas yang cepat dan dukungan event untuk crossfilter. Perlu komponen wrapper untuk React.

### ADR-004 — Monorepo dengan paket `core` terpisah

- **Status:** Diterima
- **Konteks:** Quick BI direncanakan memakai ulang logika Quick EDA.
- **Keputusan:** Logika profiling, deteksi, checks, insight, dan filter ditempatkan di `packages/core` tanpa dependensi UI.
- **Konsekuensi:** Logika mudah dites dan dipakai ulang. Ada sedikit overhead pengaturan workspace.

### ADR-005 — Tidak ada penyimpanan data secara default

- **Status:** Diterima
- **Konteks:** Menyimpan "file terakhir" di IndexedDB memudahkan pengguna, tetapi meninggalkan data di perangkat.
- **Keputusan:** Tidak ada penyimpanan apa pun pada versi ini.
- **Konsekuensi:** Pengguna mengunggah ulang file setiap sesi. Klaim privasi sederhana dan mudah diverifikasi.

### ADR-006 — Hosting statis di VPS sendiri

- **Status:** Diterima
- **Konteks:** Aplikasi akan di-hosting di VPS milik sendiri, dan resource VPS harus tetap efisien. Menjalankan `next start` berarti ada proses Node.js yang selalu hidup dan memakai RAM.
- **Keputusan:** Next.js static export, build di CI, file dikirim ke VPS, dan disajikan oleh Caddy dengan kompresi hasil build serta cache permanen. Cloudflare di depan VPS bersifat opsional.
- **Konsekuensi:** Tidak ada proses aplikasi di server, RAM dan CPU minimal, serta permukaan serangan kecil. Fitur Next.js yang membutuhkan server (API routes, SSR, image optimization) tidak bisa dipakai, tetapi memang tidak dibutuhkan.

### ADR-007 — Komputasi event-driven di browser

- **Status:** Diterima
- **Konteks:** Komputasi di browser memakai baterai dan CPU perangkat pengguna. Pola polling atau perhitungan ulang semua bagian setiap ada perubahan akan boros.
- **Keputusan:** Komputasi hanya dipicu oleh event pengguna (bagian 6.1). Worker dibuat lazy dan dihentikan saat sesi dihapus. Query usang dibatalkan. Hanya bagian yang berubah dan terlihat di layar yang dihitung ulang.
- **Konsekuensi:** Aplikasi diam total saat pengguna diam. Perlu disiplin dalam state management, misalnya penanda *stale* untuk kartu di luar layar.

### ADR-008 — Insight berbasis template, bukan LLM

- **Status:** Diterima
- **Konteks:** Lapisan tafsir dibutuhkan agar dashboard mudah dipahami. LLM bisa menghasilkan narasi yang lebih luwes, tetapi butuh mengirim data keluar atau memuat model besar, dan hasilnya bisa mengarang.
- **Keputusan:** Kalimat disusun dari aturan dan template deterministik.
- **Konsekuensi:** Kalimat selalu konsisten dengan angka, bisa dites, dan tidak melanggar privasi. Gaya bahasanya lebih kaku dan cakupannya terbatas pada pola yang sudah didefinisikan. Narasi AI ditunda ke Quick BI.

---

## 16. Pertanyaan teknis terbuka

| # | Pertanyaan | Kapan diputuskan |
|---|---|---|
| T1 | Batas ukuran file final (CSV dan Excel) | Setelah benchmark di M0/M3 |
| T2 | Perlu bundle DuckDB-WASM multi-thread? | Setelah benchmark di M1 |
| T3 | Parser Excel: SheetJS di worker, atau ekstensi Excel DuckDB jika tersedia untuk WASM dan bisa di-self-host? | Spike di M3; ukur memori puncak dengan workbook Maven |
| T4 | Apakah CSP ketat kompatibel dengan build Next.js tanpa `'unsafe-inline'` untuk script? | M0, uji di build produksi |
| T5 | Caddy atau Nginx di VPS? | M0; Caddy disarankan karena dukungan `precompressed` dan HTTPS otomatis |
