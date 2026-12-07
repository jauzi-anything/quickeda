# Quick EDA — Test Plan

| | |
|---|---|
| **Versi** | 0.1 (draft) |
| **Tanggal** | 6 Desember 2026 |
| **Pemilik** | Dzikri |
| **Dokumen terkait** | `PRD.md` v0.2, `TDD.md` v0.2 |

---

## 1. Tujuan dan cakupan

Test plan ini memastikan Quick EDA:

1. membaca file CSV dan Excel dengan benar,
2. menghitung statistik dan mendeteksi tipe kolom secara akurat,
3. menemukan masalah kualitas data yang **sama** dengan yang ditemukan analis secara manual,
4. menyusun kalimat insight yang sesuai angka,
5. menjaga privasi,
6. hemat resource, baik di browser (event-driven) maupun di VPS.

Dataset uji utama adalah **Maven Roasters Coffee Shop Sales (Jan–Jun 2023)**, yang sudah dianalisis secara manual di workbook `Maven_Roastery_Intelijen_Bisnis.xlsx` (sheet UK1_Kamus, UK2_EDA, dan UK3_Validasi). Hasil manual itu dipakai sebagai **nilai acuan (oracle)**: Quick EDA harus mencapai angka dan temuan yang sama secara otomatis.

---

## 2. Fixture dataset

### 2.1 Fixture Maven Roasters

| ID | Isi | Ukuran | Kegunaan |
|---|---|---|---|
| **MAV-RAW** | Sheet `Transactions` kolom A–K (11 kolom asli), diekspor ke CSV | 149.116 baris × 11 kolom, ±15,2 MB | Uji utama: deteksi tipe, statistik, checks, insight |
| **MAV-FULL** | Sheet `Transactions` semua kolom (11 asli + 14 kolom bantu), diekspor ke CSV | 149.116 baris × 25 kolom, ±31,9 MB | Uji kolom redundan, kolom kode, urutan alami, boolean berbahasa Indonesia |
| **MAV-XLSX** | Workbook asli tanpa diubah | 25,2 MB; 14 sheet, 9 PivotTable, 2 pivot cache, 1 tabel Excel (`Penjualan`) | Uji pemilih sheet dan performa ingest Excel |
| **MAV-MINI** | Sampel acak 5.000 baris dari MAV-RAW dengan seed tetap, **ditambah** semua baris dobel dan semua baris `Scottish Cream Scone ` | ±1 MB | Unit/integration test cepat di CI |

> **Catatan lisensi:** periksa syarat penggunaan dataset Maven Analytics sebelum menaruh fixture di repo publik (PRD Q8). Jika ragu, simpan MAV-RAW, MAV-FULL, dan MAV-XLSX di luar repo (mis. diunduh oleh CI dari storage pribadi), dan commit hanya MAV-MINI atau dataset sintetis.

### 2.2 Fixture sintetis

| ID | Isi | Kegunaan |
|---|---|---|
| SYN-SEMICOLON | CSV dengan pemisah `;` dan angka format Indonesia (`1.234,56`) | FR-02 |
| SYN-NOHEADER | CSV tanpa baris header | FR-02 |
| SYN-BOM | CSV UTF-8 dengan BOM | FR-02 |
| SYN-LEADZERO | Kolom nomor HP `0812…` dan kode pos `05123` | FR-07 |
| SYN-PII | Kolom email, nomor HP, NIK, dan nama palsu, ditambah kolom `Nama_Produk` | FR-22, FR-23 |
| SYN-EMPTY | File 0 byte | FR-04 |
| SYN-HEADERONLY | Hanya baris header | FR-04 |
| SYN-RAGGED | Jumlah kolom per baris tidak konsisten | FR-04 |
| SYN-MISSING | Satu kolom dengan 45% nilai kosong, satu kolom konstan | FR-15 |
| SYN-BIG-100 | CSV acak ±100 MB | NFR-02 |

---

## 3. Nilai acuan (oracle) dari Maven Roasters

Nilai di bawah sudah diverifikasi ulang dengan pandas dari data mentah, dan cocok dengan sheet UK1–UK3 kecuali yang diberi catatan.

### 3.1 Dataset

| Ukuran | Nilai acuan | Sumber manual |
|---|---|---|
| Jumlah baris | 149.116 | UK2 §1 |
| Kolom (MAV-RAW / MAV-FULL) | 11 / 25 | UK2 §1 |
| Sel kosong | 0 | UK3 langkah 2 |
| Periode `transaction_date` | 2023-01-01 s.d. 2023-06-30, 181 tanggal berbeda, tanpa hari kosong | UK2 §1 |
| Rentang `transaction_time` | 06:00:00 s.d. 20:59:32 | UK1 |
| Total `Omzet` (MAV-FULL) | 698.812,33 | UK2 §1 |

### 3.2 Statistik kolom

| Kolom | Nilai acuan |
|---|---|
| `transaction_qty` | 6 nilai unik; sebaran 1 = 87.159, 2 = 58.642, 3 = 3.279, 4 = 23, 6 = 3, 8 = 10; mean 1,4383; std 0,5425 |
| `unit_price` | min 0,80; max 45; mean 3,3822; median 3,00; std 2,6587; Q1 2,50; Q3 3,75; batas atas IQR 5,625; 4.212 baris di atas batas; skewness ±8,46 |
| `Omzet` | median 3,75; max 360; Q1 3,00; Q3 6,00; batas atas 10,5; 3.273 baris di atas batas; skewness ±41,7 |
| `store_location` | 3 nilai: Hell's Kitchen 50.735 (34,0%), Astoria 50.599 (33,9%), Lower Manhattan 47.782 (32,0%) |
| `product_category` | 9 nilai; Coffee 58.416 (39,2%), Tea 45.449 (30,5%) |
| `product_detail` | 80 nilai unik |
| `transaction_id` | unik di semua baris; rentang 1 s.d. 149.456 |
| Per jam (dari `transaction_time`) | puncak pukul 10 = 18.545; pukul 07–10 = 67.391 (45,2%) |
| Per bulan (`Bulan`) | Jan 17.314; Feb 16.359; Mar 21.229; Apr 25.335; Mei 33.527; Jun 35.352 |
| Per hari (`Hari`) | Jumat 21.701 (tertinggi) s.d. Sabtu 20.510 (terendah) |

### 3.3 Temuan kualitas data

| Temuan | Nilai acuan | Catatan perbedaan dengan UK3 |
|---|---|---|
| Duplikat persis | 0 | Sama |
| Duplikat tanpa kolom ID | **398** baris ekstra | UK3 mencatat 402 karena memakai kunci 5 kolom (tanggal, jam, toko, produk, jumlah) tanpa `unit_price`. Quick EDA memakai semua kolom kecuali ID, sehingga 4 pasangan yang harganya berbeda tidak dihitung. Perbedaan ini harus dijelaskan di case study |
| Spasi berlebih | `product_detail`: 1.952 baris, 1 nilai (`"Scottish Cream Scone "`) | Sama |
| Konflik kunci | 15 `product_id` dengan > 1 `unit_price` | Sama |
| Celah ID | 340 nomor `transaction_id` tidak muncul | Sama |
| Korelasi semu | `transaction_id` × `Minggu_Ke` = 0,911 | Tidak ada di UK3. Harus **tidak** muncul, karena kolom ID dikeluarkan dari korelasi |

### 3.4 Toleransi

- Kuartil dan persentil boleh berbeda dari Excel ±0,01, karena metode interpolasi berbeda (`quantile_cont` vs `QUARTILE`/`PERCENTILE`).
- Skewness ±0,05 (perbedaan rumus sampel vs populasi).
- Bilangan desimal lain: ±0,001 relatif.
- Hitungan (jumlah baris, nilai unik, temuan): harus **sama persis**.

---

## 4. Kasus uji

Kolom **Level**: U = unit, I = integrasi (DuckDB sungguhan), E = end-to-end (Playwright).

### 4.1 Ingest

| ID | Req | Fixture | Langkah | Hasil yang diharapkan | Level |
|---|---|---|---|---|---|
| TC-ING-01 | FR-01 | MAV-RAW | Drop file ke dropzone | 149.116 baris × 11 kolom terbaca; nama kolom sesuai header | E |
| TC-ING-02 | FR-02 | SYN-SEMICOLON | Upload | Kolom terpisah benar; `1.234,56` terbaca sebagai 1234,56 | I |
| TC-ING-03 | FR-02 | SYN-NOHEADER, SYN-BOM | Upload | Nama kolom `column_1…`; tidak ada karakter BOM di nama kolom pertama | I |
| TC-ING-04 | FR-04 | SYN-EMPTY, SYN-HEADERONLY, SYN-RAGGED | Upload | Pesan error spesifik per kasus; aplikasi tidak crash | E |
| TC-ING-05 | FR-05 | MAV-XLSX | Upload | Pemilih sheet muncul; `Transactions` (tabel `Penjualan`) disarankan di urutan pertama; `UK2_EDA` dan sheet laporan lain berlabel "kemungkinan bukan tabel data" | E |
| TC-ING-06 | FR-05 | MAV-XLSX | Pilih `Transactions` | 149.116 baris × 25 kolom; `transaction_date` berupa tanggal (bukan angka serial); `transaction_time` berupa `HH:MM:SS`; nilai kolom bantu berisi rumus (mis. `Omzet`) sama dengan MAV-FULL | E |
| TC-ING-07 | FR-05 | MAV-XLSX | Pilih `UK2_EDA` | Pesan "sheet ini tampaknya bukan tabel data" dan kembali ke pemilih sheet | E |
| TC-ING-08 | FR-05 | MAV-XLSX | Bandingkan profil hasil Excel dengan MAV-FULL | Semua nilai acuan di bagian 3 identik antara kedua sumber | I |

### 4.2 Deteksi tipe kolom (FR-07, FR-35, FR-36)

**TC-TYP-01** (I) — Upload MAV-FULL. Tipe setiap kolom harus sesuai tabel berikut. Akurasi minimal untuk lulus: 23 dari 25 kolom (≥ 90%). Kolom bertanda ★ wajib benar.

| Kolom | Tipe | Peran / catatan |
|---|---|---|
| ★ `transaction_id` | id | unik 100% |
| ★ `transaction_date` | datetime | `dateOnly = true`, granularitas hari |
| ★ `transaction_time` | time | puncak pukul 10 |
| ★ `transaction_qty` | numeric | ≤ 10 nilai unik → tampil sebagai kategorikal |
| ★ `store_id` | categorical | `role = code`; tanpa mean |
| `store_location` | categorical | — |
| ★ `product_id` | categorical | `role = code`; 80 nilai |
| ★ `unit_price` | numeric | `role = measure` |
| `product_category` | categorical | — |
| `product_type` | categorical | 29 nilai |
| `product_detail` | categorical | tanpa peringatan kardinalitas tinggi |
| ★ `Omzet` | numeric | `role = measure` |
| ★ `Bulan` | datetime | periode bulan (`2023-01`) |
| ★ `Hari` | categorical | urutan alami Senin–Minggu |
| `No_Hari` | numeric | ≤ 10 nilai unik → tampil sebagai kategorikal |
| `Jam` | numeric | 15 nilai unik |
| `Segmen_Waktu` | categorical | urutan alami Pagi–Siang–Sore–Malam |
| `Tipe_Hari` | categorical | 2 nilai, **bukan** boolean |
| `Produk_Rapi` | categorical | — |
| `Tanda_Dobel` | categorical | 2 nilai (`Tidak`/`Dobel`), **bukan** boolean |
| ★ `Tanda_Harga_Ganda` | boolean | `Ya`/`Tidak` |
| `Kategori_Produk` | categorical | — |
| `Nama_Produk` | categorical | **bukan** PII |
| `Nama_Toko` | categorical | **bukan** PII |
| `Minggu_Ke` | numeric | — |

| ID | Req | Fixture | Langkah | Hasil yang diharapkan | Level |
|---|---|---|---|---|---|
| TC-TYP-02 | FR-07 | SYN-LEADZERO | Upload | Nomor HP dan kode pos tetap string dengan nol di depan | U |
| TC-TYP-03 | FR-36 | MAV-FULL | Buka kartu `Hari` | Urutan bar: Senin, Selasa, Rabu, Kamis, Jumat, Sabtu, Minggu (bukan urutan frekuensi) | E |
| TC-TYP-04 | FR-10 | MAV-RAW | Ubah tipe `store_id` menjadi numeric | Statistik numerik muncul; hanya kartu `store_id` yang dihitung ulang (diverifikasi dari jumlah query worker) | E |

### 4.3 Statistik (FR-06, FR-08, FR-09, FR-11)

| ID | Req | Fixture | Hasil yang diharapkan | Level |
|---|---|---|---|---|
| TC-STA-01 | FR-06 | MAV-RAW | Overview: 149.116 baris, 11 kolom, missing 0%, duplikat persis 0 | I |
| TC-STA-02 | FR-08 | MAV-RAW | Statistik `unit_price` sesuai bagian 3.2 (dengan toleransi 3.4) | I |
| TC-STA-03 | FR-08 | MAV-FULL | Statistik `Omzet` sesuai bagian 3.2 | I |
| TC-STA-04 | FR-09 | MAV-RAW | `store_location` dan `product_category` top-N sesuai bagian 3.2 | I |
| TC-STA-05 | FR-11 | MAV-RAW | `transaction_date`: 181 hari, 0 periode kosong | I |
| TC-STA-06 | — | MAV-RAW | Statistik per jam `transaction_time` sesuai bagian 3.2 | I |
| TC-STA-07 | FR-13 | MAV-FULL | Heatmap tidak memuat `transaction_id`, `store_id`, `product_id`; pasangan terkuat `unit_price` × `Omzet` ≈ 0,686; korelasi 0,911 `transaction_id` × `Minggu_Ke` **tidak** tampil | I |

### 4.4 Checklist kualitas data (FR-15, FR-26, FR-28, FR-32–FR-38)

| ID | Req | Fixture | Hasil yang diharapkan | Level |
|---|---|---|---|---|
| TC-DQ-01 | FR-32 | MAV-RAW | Temuan "duplikat tanpa kolom ID" = 398, status *attention* | I |
| TC-DQ-02 | FR-33 | MAV-RAW | Temuan spasi berlebih di `product_detail` = 1.952 baris, contoh nilai `"Scottish Cream Scone "`, status *attention* | I |
| TC-DQ-03 | FR-37 | MAV-RAW | Konflik kunci `product_id` → `unit_price` = 15 kode, status *info* | I |
| TC-DQ-04 | FR-38 | MAV-RAW | Celah ID `transaction_id` = 340, status *info* | I |
| TC-DQ-05 | FR-15 | MAV-RAW | Distribusi miring: `unit_price` (*info*). Tidak ada temuan missing, konstan, atau kardinalitas tinggi | I |
| TC-DQ-06 | FR-34 | MAV-FULL | Kelompok kolom redundan terdeteksi: {`product_category`, `Kategori_Produk`} identik; {`store_location`, `Nama_Toko`} identik; {`Produk_Rapi`, `Nama_Produk`} identik; {`store_id` ↔ `store_location`}, {`product_id` ↔ `product_detail`}, {`Hari` ↔ `No_Hari`} satu-satu | I |
| TC-DQ-07 | FR-15 | MAV-FULL | Kelas tidak seimbang: `Tanda_Dobel` (`Tidak` = 99,5%) | I |
| TC-DQ-08 | FR-26 | MAV-RAW | Status kesehatan = **Perlu perhatian** (2 temuan *attention*: duplikat tanpa ID, spasi berlebih) | U + I |
| TC-DQ-09 | FR-28 | MAV-RAW | Setiap item checklist punya judul berbahasa awam, alasan, saran tindakan, dan tautan ke kolom. Pemeriksaan yang lulus (mis. "Tidak ada sel kosong") tampil di bagian terlipat | E |
| TC-DQ-10 | FR-15 | SYN-MISSING | Missing tinggi (45%) dan kolom konstan terdeteksi | I |

### 4.5 Insight dan Summary (FR-25, FR-27, FR-29)

| ID | Req | Fixture | Hasil yang diharapkan | Level |
|---|---|---|---|---|
| TC-INS-01 | FR-25 | MAV-RAW | Summary menyebut 149.116 baris, 11 kolom, periode 1 Jan–30 Jun 2023, status "perlu perhatian", 2 hal perlu perhatian | I |
| TC-INS-02 | FR-29 | MAV-RAW | Kartu `store_location` memakai template `cat.balanced` ("3 nilai teratas hampir setara, masing-masing 32,0–34,0%"), **bukan** `cat.dominant` | U + I |
| TC-INS-03 | FR-29 | MAV-RAW | Kartu `product_category` memakai `cat.dominant` ("Coffee mendominasi dengan 39,2% baris") | U + I |
| TC-INS-04 | FR-29 | MAV-RAW | Kartu `transaction_qty`: "58,5% baris bernilai 1" | U + I |
| TC-INS-05 | FR-29 | MAV-RAW | Kartu `transaction_date`: rata-rata baris per hari naik ±2,11× dari Jan ke Jun (dinormalisasi per hari) | I |
| TC-INS-06 | FR-29 | MAV-RAW | Kartu `transaction_time`: "Puncak pada pukul 10; pukul 07–10 memuat 45,2% baris" | I |
| TC-INS-07 | FR-25 | semua | Setiap angka dalam kalimat sama dengan angka di KPI/kartu (cek otomatis: parse angka dari teks, bandingkan dengan `params`) | U |
| TC-INS-08 | FR-25 | semua | Tidak ada kata sebab-akibat ("karena", "akibat", "disebabkan") di output template | U |
| TC-INS-09 | FR-27 | MAV-RAW | KPI missing berlabel "Rendah"; KPI duplikat persis 0 tanpa peringatan | E |

### 4.6 Crossfilter (FR-19, FR-20)

| ID | Req | Fixture | Langkah | Hasil yang diharapkan | Level |
|---|---|---|---|---|---|
| TC-FIL-01 | FR-19 | MAV-RAW | Klik bar `Hell's Kitchen` | Baris terfilter = 50.735; tidak ada error SQL akibat tanda `'` | E |
| TC-FIL-02 | FR-19 | MAV-RAW | Tambah filter `product_category = Coffee` | Baris = 20.187 | E |
| TC-FIL-03 | FR-19 | MAV-RAW | Brush histogram `unit_price` 3,00–4,00 (tanpa filter lain) | Baris = 80.347 | E |
| TC-FIL-04 | FR-20 | MAV-RAW | Hapus chip satu per satu, lalu "Clear all" | Jumlah baris kembali ke 149.116 | E |
| TC-FIL-05 | FR-25 | MAV-RAW | Filter `Hell's Kitchen` aktif | Summary menyebut "50.735 dari 149.116 baris" | E |
| TC-FIL-06 | FR-19 | MAV-RAW | Ukur waktu dari klik sampai semua chart di layar diperbarui | < 1 detik | E |

### 4.7 Privasi (FR-22–FR-24, NFR-01)

| ID | Req | Fixture | Hasil yang diharapkan | Level |
|---|---|---|---|---|
| TC-PRV-01 | FR-22 | MAV-FULL | Tidak ada kolom yang ditandai PII (uji false positive; `Nama_Produk` dan `Nama_Toko` bukan PII) | U + I |
| TC-PRV-02 | FR-22, FR-23 | SYN-PII | Email, HP, NIK, dan nama orang terdeteksi dan tersamarkan di top-N, preview, dan tooltip | E |
| TC-PRV-03 | NFR-01 | MAV-RAW | Dari upload sampai crossfilter, semua request jaringan hanya ke origin sendiri, dan tidak ada request setelah worker siap | E |
| TC-PRV-04 | FR-24 | MAV-RAW | Setelah "Hapus sesi": worker dihentikan; `localStorage`, `sessionStorage`, dan IndexedDB kosong | E |
| TC-PRV-05 | NFR-01 | — | Header respons dari VPS memuat CSP dengan `connect-src 'self'` | E |

### 4.8 Event-driven dan resource (NFR-09, NFR-10)

| ID | Req | Langkah | Hasil yang diharapkan | Level |
|---|---|---|---|---|
| TC-RES-01 | NFR-10 | Buka landing page tanpa memilih file | Tidak ada request ke file DuckDB-WASM; worker belum dibuat | E |
| TC-RES-02 | NFR-10 | Setelah dashboard MAV-RAW tampil, diamkan 60 detik | 0 pesan worker, 0 request jaringan, 0 long task (PerformanceObserver) | E |
| TC-RES-03 | NFR-10 | Klik 5 bar berbeda dengan cepat (< 1 detik) | Hanya hasil klik terakhir yang dirender; query usang dibatalkan atau diabaikan | E |
| TC-RES-04 | NFR-10 | Toggle mode Summary ↔ Analyst | 0 query ke worker | E |
| TC-RES-05 | NFR-10 | Filter berubah saat hanya 6 kartu yang terlihat dari 25 | Hanya kartu yang terlihat yang dihitung ulang; sisanya ditandai *stale* | E |
| TC-RES-06 | NFR-09 | Kunjungan kedua ke situs | Aset `/_next/static/*` dan `/duckdb/*` dilayani dari cache browser (tanpa unduh ulang) | E |
| TC-RES-07 | NFR-09 | Di VPS: cek proses dan memori setelah deploy | Hanya proses web server; RAM < 50 MB; tidak ada proses Node.js | Manual |
| TC-RES-08 | NFR-09 | Request file `.wasm` dan `.js` dengan `Accept-Encoding: br` | Server mengirim file `.br` hasil build (bukan kompresi on-the-fly); `Content-Type: application/wasm` untuk WASM | Manual |

### 4.9 Performa (NFR-02)

| ID | Fixture | Ukuran yang dicatat | Target |
|---|---|---|---|
| TC-PRF-01 | MAV-RAW (15 MB) | Waktu upload → Summary tampil | < 5 detik |
| TC-PRF-02 | SYN-BIG-100 | Waktu upload → profiling selesai | < 30 detik |
| TC-PRF-03 | MAV-XLSX (25 MB) | Waktu pilih sheet → Summary tampil; memori puncak tab | Dicatat sebagai dasar penetapan batas Excel (TDD T1, T3) |

---

## 5. Benchmark: Quick EDA vs EDA manual

Tujuan: membuktikan bahwa Quick EDA menemukan secara otomatis temuan-temuan yang sebelumnya dikerjakan manual di Excel. Hasil benchmark ini menjadi bahan utama case study portofolio.

**Kriteria lulus PRD:** minimal 8 dari 10 temuan acuan muncul di Summary, checklist, atau kalimat insight kartu, tanpa pengguna perlu membuka drawer.

| # | Temuan acuan (EDA manual) | Sumber | Muncul di Quick EDA sebagai | Kasus uji |
|---|---|---|---|---|
| 1 | 149.116 transaksi, 1 Jan–30 Jun 2023, 181 hari tanpa celah | UK2 §1 | Summary + insight `dt.complete` | TC-INS-01, TC-STA-05 |
| 2 | Tidak ada sel kosong | UK3 A | Checklist "lulus" + KPI missing "Rendah" | TC-DQ-09, TC-INS-09 |
| 3 | Baris dobel dengan ID berbeda (402 menurut UK3) | UK3 A | Checklist "duplikat tanpa kolom ID" (398; selisih dijelaskan di 3.3) | TC-DQ-01 |
| 4 | Spasi berlebih pada Scottish Cream Scone (1.952 baris) | UK3 A | Checklist "spasi berlebih" | TC-DQ-02 |
| 5 | 58,5% transaksi berisi 1 item; ≥ 4 item hanya 36 transaksi | UK2 §2 | Insight kartu `transaction_qty` | TC-INS-04 |
| 6 | Harga satuan punya outlier (batas atas 5,63; 4.212 baris) | UK2 §3 | Checklist skewness + statistik kartu `unit_price` | TC-DQ-05, TC-STA-02 |
| 7 | Tiga toko hampir setara | UK2 §5 | Insight `cat.balanced` di kartu `store_location` | TC-INS-02 |
| 8 | Tren naik ±2× dari Januari ke Juni (per hari 2,11×) | UK2 §6 | Insight `dt.trend` di kartu tanggal | TC-INS-05 |
| 9 | Puncak pukul 10; pukul 07–10 memuat 45,2% transaksi | UK2 §7 | Insight `time.peak` | TC-INS-06 |
| 10 | Pola per hari datar (selisih ±2,9%) | UK2 §9 | Insight `cat.balanced` di kartu `Hari` (MAV-FULL) | TC-INS-02 (varian) |

**Temuan bonus** (requirement *Could*): 15 produk dengan harga ganda (TC-DQ-03), dan 340 nomor transaksi hilang (TC-DQ-04).

**Perbedaan yang wajar dan perlu dijelaskan di case study:**
- Analisis manual mengukur porsi kategori berdasarkan **omzet** (Coffee 38,6%). Quick EDA menghitung berdasarkan **jumlah baris** (Coffee 39,2%), karena tidak tahu kolom mana yang merupakan ukuran bisnis. Memilih kolom ukuran adalah fitur Quick BI.
- Analisis manual menghasilkan kesimpulan bisnis (mis. jadwal karyawan per toko). Quick EDA berhenti di fakta terukur, sesuai ADR-008.

---

## 6. Lingkungan dan alur pengujian

| Tahap | Dijalankan | Fixture |
|---|---|---|
| Setiap push | Unit test `core` | Sintetis + MAV-MINI |
| Setiap pull request | Integrasi + E2E inti | MAV-MINI, SYN-* |
| Sebelum rilis (M2–M4) | Integrasi oracle penuh, benchmark, performa | MAV-RAW, MAV-FULL, MAV-XLSX, SYN-BIG-100 |
| Setelah deploy ke VPS | TC-PRV-05, TC-RES-06–TC-RES-08 | — |

Browser E2E: Chrome, Edge, dan Firefox versi terbaru (desktop).

---

## Lampiran A — Membuat fixture Maven dari workbook

```python
# make_fixtures.py — jalankan sekali secara lokal
import csv
import openpyxl

wb = openpyxl.load_workbook("Maven_Roastery_Intelijen_Bisnis.xlsx",
                            read_only=True, data_only=True)
ws = wb["Transactions"]

with open("maven_full.csv", "w", newline="", encoding="utf-8") as f_full, \
     open("maven_raw.csv", "w", newline="", encoding="utf-8") as f_raw:
    full, raw = csv.writer(f_full), csv.writer(f_raw)
    for row in ws.iter_rows(values_only=True):
        full.writerow(row)        # 25 kolom
        raw.writerow(row[:11])    # kolom A–K
```

`read_only=True` penting: membuka workbook ini dalam mode normal memakan waktu dan memori jauh lebih besar karena pivot cache.

## Lampiran B — Verifikasi ulang oracle

Nilai di bagian 3 dihitung ulang dengan pandas dari `maven_full.csv`. Contoh:

```python
import pandas as pd
df = pd.read_csv("maven_full.csv")
raw = df.iloc[:, :11]
assert len(df) == 149_116
assert raw.drop(columns=["transaction_id"]).duplicated().sum() == 398
assert (df.product_detail != df.product_detail.str.strip()).sum() == 1_952
assert (df.groupby("product_id").unit_price.nunique() > 1).sum() == 15
ids = df.transaction_id
assert ids.max() - ids.min() + 1 - ids.nunique() == 340
```
