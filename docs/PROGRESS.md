# Quick EDA — Catatan progres

Terakhir diperbarui: 7 Desember 2026 (sesi dihentikan atas permintaan pemilik).

## Ringkasan status per milestone (PRD bagian 11)

| Milestone | Status |
|---|---|
| M0 — Fondasi | Selesai: monorepo pnpm, Next.js 16 static export, DuckDB-WASM di Web Worker, CSP berbasis hash, precompress .br/.gz, workflow CI dan deploy, template Caddy + `deploy/deploy.sh`. **Belum dijalankan** di GitHub maupun VPS. |
| M1 — Profiling inti | Selesai. |
| M2 — Dashboard dan tafsir | Selesai. |
| M3 — Interaktivitas, privasi, Excel | Selesai. |
| M4 — Rilis portofolio | README dan ADR 009–011 selesai. **Belum:** deploy live, case study (butuh hasil oracle Maven asli). |
| M5 — Opsional | Belum: PWA offline (NFR-07), unduh PNG (FR-18), uji Firefox/Edge. |

## Hasil uji terakhir (7 Desember 2026)

- `packages/core`: 123 test lulus (termasuk 18 test format tanggal), 13 di-skip (oracle Maven, butuh `MAVEN_DIR`).
- E2E Playwright (Chromium, build produksi): 25 dari 25 lulus, termasuk TC-RES-02 dengan jeda idle 60 detik penuh.
- Benchmark (`BENCH=1`), setelah optimasi `dateExpr()`:
  - TC-PRF-01, CSV ±12 MB / 154 ribu baris: 4,1 detik (target < 5 detik) — lulus.
  - TC-PRF-02, CSV 100 MB / 2,6 juta baris: 17,8 detik (target < 30 detik) — lulus.

## Perbaikan setelah critique dan audit desain (7 Desember 2026)

- Hasil awal critique dan audit: heuristik 25/40, audit teknis 12/20. Laporannya tersimpan di `.impeccable/critique/`.
- Ke-16 temuan sudah diperbaiki:
  - **P0, kebenaran data:** ringkasan saat filter kini menyebut jumlah kolom penuh. Ada tes regresinya.
  - **Insight:** kolom yang nilainya hampir semua unik (email, nomor HP, NIK) tidak lagi masuk Key findings.
  - **Pesan error:** CSV rusak menampilkan pesan yang bisa ditindaklanjuti. Pesan mentah dari engine dipindah ke "Technical detail".
  - **Aksesibilitas:**
    - focus trap di drawer dan menu;
    - skip link dan h1;
    - nama tombol dan link memuat nama kolom;
    - tabel preview diberi `caption` dan `scope`;
    - segmented control bisa digeser dengan tombol panah;
    - chart punya teks alternatif yang memuat data;
    - status filter diumumkan lewat live region yang selalu terpasang;
    - kontras teks detail checklist diperbaiki.
  - **Mobile:** header selalu satu baris. Di bawah breakpoint `xl`, kontrol pindah ke menu sheet yang juga memuat navigasi kolom. Filter bar tetap terlihat. Target sentuh minimal 44 px pada pointer kasar.
  - **Layout:** overview berbentuk antrean triase (headline vonis, lalu item yang perlu perhatian). Kartu kolom diurutkan menurut skor insight. Kolom identifier diringkas jadi satu baris.
  - **Konfirmasi:** "New file" meminta konfirmasi lalu menampilkan notice "data wiped".
  - **Performa:** `Dashboard` dimuat lazy, jadi ECharts tidak lagi termuat di landing. JS landing turun ke sekitar 127 KB br.
  - **Token:** palet chart dan border membaca token; warna chart mengikuti tipe kolom.
- Diverifikasi ulang: typecheck bersih, core 125 tes lulus, E2E 25/25, detektor Impeccable 0 temuan.

## Langkah berikutnya

1. Oracle Maven: buat `maven_raw.csv` dan `maven_full.csv` (TEST-PLAN lampiran A), jalankan
   `MAVEN_DIR=<folder> pnpm test`, lalu uji workbook Maven asli di pemilih sheet (TC-ING-05/06, TC-PRF-03).
2. Commit pertama dan push ke GitHub (menunggu persetujuan pemilik), lalu pastikan workflow CI hijau.
3. Siapkan VPS sesuai komentar di `deploy/deploy.sh`, isi secrets di GitHub, jalankan workflow Deploy.
   Setelah itu jalankan TC-RES-07 (cek proses dan RAM di VPS) secara manual.
4. Tulis case study setelah angka oracle Maven tersedia.
5. Opsional: `ALL_BROWSERS=1 npx playwright test` (perlu `npx playwright install firefox msedge`), PWA, unduh PNG.

## Keputusan yang diambil selama implementasi

- **Fixture:** data Maven tidak ada di repo (PRD Q8). Dipakai dataset sintetis `syn-coffee.csv`
  (17.162 baris, cacat ditanam: 25 duplikat tanpa ID, 363 baris spasi berlebih, 3 konflik harga, 37 celah ID).
  Nilai acuan dihitung oleh generator (`scripts/make-synthetic-fixtures.mjs`) di `syn-coffee.expected.json`.
  Fixture besar (`--big`) ada di `fixtures-private/` dan di-gitignore.
- **Bahasa:** UI berbahasa Inggris (PRD Q2). Kalimat insight dan checklist tersedia dalam EN dan ID,
  bisa diganti lewat toggle "EN/ID" di top bar. Test oracle memakai template ID sesuai TEST-PLAN.
- **Kolom kode (FR-07 vs TDD 8.2):** dipakai aturan PRD — kolom bernama kode menjadi kategorikal jika
  rasio unik ≤ 5%, selain itu ID.
- **CSP tanpa `'unsafe-inline'` untuk script (TDD T4):** `scripts/postbuild.mjs` menghitung hash SHA-256
  semua inline script, menyisipkan `<meta>` CSP, dan menulis header ke `out/_headers/csp.txt`.
- **DuckDB-WASM:** versi `1.33.1-dev57.0` (tag `latest` di npm), di-self-host di `public/duckdb/<versi>/`.
  Worker DuckDB dibuat dari dalam engine worker (nested worker).
- **Excel:** SheetJS 0.20.3 dari CDN resmi; daftar sheet dan tabel dibaca dengan fflate tanpa parse penuh.
- **UI:** komponen ditulis langsung dengan Tailwind v4 sesuai design system Stitch (tanpa shadcn/ui);
  ikon lucide-react (tanpa Google Material Symbols, demi NFR-01).
- **Recompute saat filter:** setiap kolom mengabaikan klausa filternya sendiri (gaya crossfilter), bin
  histogram tetap dari data penuh. Checklist tetap dihitung pada dataset penuh.
- Dokumen PRD/TDD/TEST-PLAN dipindah ke `docs/`, zip desain ke `docs/design/`.

## Cara menjalankan

```bash
pnpm install
pnpm test                                   # core: unit + integration
pnpm --filter @quick-eda/web build          # static export ke apps/web/out
cd apps/web && npx playwright test          # E2E (Chromium)
pnpm --filter @quick-eda/web serve          # pratinjau lokal http://localhost:4173
```
