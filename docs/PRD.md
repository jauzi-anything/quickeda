# Quick EDA — Product Requirements Document (PRD)

| | |
|---|---|
| **Versi** | 0.2 (draft) |
| **Tanggal** | 6 Desember 2026 |
| **Pemilik** | Dzikri |
| **Status** | Draft — menunggu keputusan pada bagian *Pertanyaan terbuka* |
| **Dokumen terkait** | `TDD.md`, `TEST-PLAN.md` |

### Riwayat perubahan

| Versi | Perubahan |
|---|---|
| 0.1 | Draft awal |
| 0.2 | (1) Lapisan tafsir dari revisi desain: ringkasan otomatis, status kesehatan data, checklist kualitas, insight per kolom, mode Summary/Analyst (FR-25–FR-31). (2) Aturan deteksi baru dari uji dengan dataset nyata Maven Roasters: duplikat tanpa kolom ID, spasi berlebih, kolom redundan, konflik kunci, celah ID, kolom kode, tipe waktu, urutan hari/bulan (FR-32–FR-38). (3) Dukungan Excel naik menjadi *Must*. (4) Hosting statis di VPS dengan model komputasi event-driven (NFR-09, NFR-10). |

---

## 1. Ringkasan

Quick EDA adalah aplikasi web yang mengubah sebuah file dataset menjadi dashboard *Exploratory Data Analysis* (EDA) interaktif secara otomatis, dalam hitungan detik, tanpa instalasi, dan tanpa mengirim data ke server.

Pengguna cukup mengunggah file CSV atau Excel. Aplikasi lalu:

- mengenali tipe setiap kolom dan menghitung statistiknya,
- menafsirkan hasilnya dalam bahasa yang mudah dipahami,
- menampilkan semuanya dalam satu dashboard yang bisa difilter.

Tiga nilai utama produk:

- **Zero-install** — berjalan langsung di browser, tanpa Python, notebook, atau akun.
- **Privasi** — seluruh pemrosesan terjadi di perangkat pengguna; data tidak pernah meninggalkan browser.
- **Langsung dipahami** — dashboard menjawab "apakah data saya sehat, apa yang perlu diperbaiki, dan apa yang menarik", bukan hanya menampilkan angka.

Versi ini adalah proyek portofolio. Scope-nya dibatasi pada dashboard EDA. Pengembangan ke arah BI (Quick BI) akan menjadi produk terpisah yang memakai ulang modul inti (`core`) Quick EDA.

---

## 2. Latar belakang dan masalah

Siapa pun yang menerima dataset baru perlu memahami isinya terlebih dulu: tipe kolom, nilai yang hilang, distribusi, outlier, dan hubungan antar kolom. Saat ini pilihannya:

| Cara saat ini | Kendala |
|---|---|
| Menulis kode pandas/Polars di notebook | Butuh skill pemrograman dan waktu; diulang untuk setiap dataset |
| Library profiling Python (mis. ydata-profiling, Sweetviz) | Butuh environment Python; hasilnya laporan statis yang panjang dan teknis |
| Tool BI (mis. Power BI, Looker Studio) | Chart harus dibangun manual; sebagian mengharuskan data diunggah ke cloud |
| EDA manual di Excel | Akurat tetapi lambat. Contoh: EDA dan validasi manual dataset Maven Roasters (149.116 baris) memerlukan belasan sheet berisi rumus, pivot, dan catatan |

**Masalah yang diselesaikan:** belum ada tool yang sekaligus (1) langsung jalan di browser, (2) otomatis menyusun visualisasi yang relevan, (3) menjelaskan temuannya dalam bahasa awam, (4) interaktif, dan (5) tidak mengunggah data ke pihak mana pun.

---

## 3. Tujuan dan metrik sukses

### Tujuan produk

| ID | Tujuan |
|---|---|
| G1 | Dalam 10 detik setelah dashboard tampil, pengguna bisa menjawab: apakah data saya sehat, apa yang perlu diperbaiki, dan apa yang menarik |
| G2 | Tidak ada data pengguna yang dikirim keluar dari browser |
| G3 | Server hampir tidak memakai CPU dan RAM: semua komputasi terjadi di browser, dan hanya dipicu oleh aksi pengguna |
| G4 | Proyek mendemonstrasikan kemampuan fullstack dan data engineering untuk keperluan portofolio |

### Metrik sukses (versi portofolio)

| Metrik | Target |
|---|---|
| Waktu dari upload sampai dashboard tampil (CSV ±15 MB, mis. Maven Roasters 11 kolom) | < 5 detik |
| Waktu profiling CSV ±100 MB | < 30 detik di laptop standar (disesuaikan setelah benchmark) |
| Akurasi deteksi tipe kolom pada set dataset uji | ≥ 90% kolom terdeteksi benar |
| Temuan EDA manual Maven Roasters yang muncul otomatis | ≥ 8 dari 10 temuan acuan (lihat `TEST-PLAN.md` bagian 5) |
| Request jaringan yang membawa data pengguna | 0 (diverifikasi lewat tes E2E dan CSP) |
| Pemakaian resource VPS | Tidak ada proses aplikasi yang berjalan; hanya web server statis (lihat NFR-09) |
| Test coverage paket `core` | ≥ 80% |
| Artefak portofolio | Live demo, README, dan satu tulisan case study terbit |

---

## 4. Target pengguna dan persona

> **Asumsi:** target pengguna belum diputuskan final (lihat bagian 10). Persona di bawah adalah usulan awal. Mode Summary (default) melayani P2, dan mode Analyst melayani P1.

| Persona | Deskripsi | Kebutuhan utama |
|---|---|---|
| **P1 — Analis/mahasiswa data** (utama) | Sering menerima dataset baru untuk tugas, sertifikasi, atau pekerjaan | Cepat memahami kualitas dan karakter data sebelum analisis lanjutan; tetap bisa melihat angka teknis |
| **P2 — Profesional non-teknis** (sekunder) | Memegang file CSV/Excel dari sistem kantor, tidak bisa coding | Penjelasan dalam bahasa awam dan saran tindakan; data sensitif tidak boleh bocor |
| **P3 — Rekruter/reviewer teknis** (audiens portofolio) | Menilai proyek dalam waktu singkat | Bisa mencoba demo tanpa menyiapkan file; memahami keputusan teknis dari README |

---

## 5. User stories

| ID | Sebagai… | Saya ingin… | Agar… | Terkait |
|---|---|---|---|---|
| US-01 | P1 | mengunggah CSV atau Excel dengan drag & drop | bisa langsung mulai eksplorasi | FR-01, FR-02, FR-05 |
| US-02 | P3 | mencoba aplikasi dengan contoh dataset | bisa menilai aplikasi tanpa menyiapkan file | FR-03 |
| US-03 | P2 | membaca ringkasan kondisi data dalam beberapa kalimat | tidak perlu menafsirkan angka sendiri | FR-25, FR-26 |
| US-04 | P1, P2 | melihat daftar masalah kualitas data beserta saran tindakannya | tahu apa yang harus dibersihkan lebih dulu | FR-15, FR-28, FR-32–FR-37 |
| US-05 | P1 | melihat statistik dan chart setiap kolom, dengan satu kalimat temuan | memahami distribusi tiap variabel dengan cepat | FR-07–FR-09, FR-12, FR-29 |
| US-06 | P1 | memperbaiki tipe kolom yang salah terdeteksi | statistik dan chart-nya menjadi tepat | FR-10 |
| US-07 | P1 | melihat hubungan antar kolom | menemukan variabel yang saling terkait atau redundan | FR-13, FR-16, FR-34 |
| US-08 | P1 | mengklik sebuah chart untuk memfilter seluruh dashboard | bisa menelusuri segmen data tertentu | FR-19, FR-20 |
| US-09 | P1 | beralih ke mode Analyst | melihat semua angka teknis tanpa disederhanakan | FR-30 |
| US-10 | P2 | data pribadi di file saya disamarkan secara default | aman ketika layar dilihat orang lain | FR-22, FR-23 |
| US-11 | P2 | yakin bahwa file saya tidak diunggah ke server | berani memakai aplikasi untuk data kantor | FR-24, NFR-01 |

---

## 6. Functional requirements

Prioritas memakai **MoSCoW**: *Must* (wajib di rilis pertama), *Should* (sebaiknya ada), *Could* (bonus jika waktu cukup). ID requirement dari versi 0.1 dipertahankan.

### 6.1 Input data

| ID | Requirement | Prioritas |
|---|---|---|
| FR-01 | Pengguna dapat mengunggah file CSV melalui drag & drop atau file picker | Must |
| FR-02 | Sistem mendeteksi otomatis delimiter (`,` `;` tab), encoding, dan baris header | Must |
| FR-03 | Tersedia minimal satu contoh dataset bawaan yang bisa dibuka tanpa upload | Must |
| FR-04 | Sistem menampilkan pesan error yang jelas untuk file kosong, rusak, format tidak didukung, atau melebihi batas ukuran | Must |
| FR-05 | Pengguna dapat mengunggah file Excel `.xlsx`. Jika ada lebih dari satu sheet atau tabel, pengguna memilih salah satunya, dengan sheet/tabel yang paling mirip tabel data disarankan otomatis. Nilai rumus dibaca dari hasil terakhir yang tersimpan; pivot, chart, dan slicer diabaikan | **Must** (naik dari *Should*) |

### 6.2 Profiling

| ID | Requirement | Prioritas |
|---|---|---|
| FR-06 | Sistem menampilkan overview: jumlah baris, jumlah kolom, persentase missing, jumlah baris duplikat, ukuran file | Must |
| FR-07 | Sistem mendeteksi tipe setiap kolom: numerik, kategorikal, datetime, waktu (jam), boolean, teks, atau ID | Must |
| FR-08 | Untuk kolom numerik: min, max, mean, median, standar deviasi, kuartil, skewness, jumlah outlier (metode IQR) | Must |
| FR-09 | Untuk kolom kategorikal: jumlah nilai unik dan frekuensi top-N | Must |
| FR-10 | Pengguna dapat mengubah tipe kolom secara manual; statistik dan chart dihitung ulang | Should |
| FR-11 | Untuk kolom datetime: rentang tanggal dan deteksi celah periode | Should |

### 6.3 Visualisasi

| ID | Requirement | Prioritas |
|---|---|---|
| FR-12 | Setiap kolom ditampilkan sebagai kartu berisi chart yang dipilih otomatis sesuai tipenya | Must |
| FR-13 | Heatmap korelasi untuk kolom numerik. Kolom ID dan kolom kode tidak diikutkan | Must |
| FR-14 | Visualisasi missing value per kolom | Must |
| FR-15 | Checklist kualitas data (aturan lengkap di bagian 6.8) | Must |
| FR-16 | Scatter plot otomatis untuk pasangan kolom dengan korelasi tertinggi (maksimal 5 pasangan) | Should |
| FR-17 | Preview tabel data (100 baris pertama) | Should |
| FR-18 | Pengguna dapat mengunduh chart sebagai PNG | Could |

### 6.4 Interaktivitas

| ID | Requirement | Prioritas |
|---|---|---|
| FR-19 | Crossfilter: mengklik elemen chart (bar, rentang histogram) memfilter seluruh dashboard | Must |
| FR-20 | Filter yang aktif ditampilkan sebagai chip, masing-masing bisa dihapus, dan tersedia tombol reset semua filter | Must |
| FR-21 | Pengguna dapat mencari dan memfilter kartu kolom berdasarkan nama atau tipe | Could |

### 6.5 Privasi

| ID | Requirement | Prioritas |
|---|---|---|
| FR-22 | Sistem mendeteksi kolom yang berisi data pribadi (PII): email, nomor HP, NIK, dan nama (berdasarkan nama kolom) | Must |
| FR-23 | Nilai pada kolom PII disamarkan secara default di seluruh dashboard; pengguna bisa menampilkannya lewat toggle | Must |
| FR-24 | Tersedia tombol "Hapus sesi" yang membuang seluruh data dari memori; tidak ada data yang tersimpan setelah tab ditutup | Must |

### 6.6 Lapisan tafsir (baru di v0.2)

| ID | Requirement | Prioritas |
|---|---|---|
| FR-25 | Bagian **Summary** di paling atas berisi 2–4 kalimat ringkasan yang disusun otomatis dari template (tanpa AI): jumlah baris, periode data, status kualitas, dan 2–3 temuan menonjol | Must |
| FR-26 | Status kesehatan data: *Baik*, *Perlu perhatian*, atau *Buruk*, dihitung dari jumlah dan tingkat keparahan temuan di checklist | Must |
| FR-27 | Setiap KPI overview diberi label status dan petunjuk singkat (mis. "Missing 3,8% · Rendah") | Must |
| FR-28 | Setiap item checklist memuat judul berbahasa awam, alasan mengapa penting, saran tindakan, dan tautan ke kolom terkait. Nilai teknis ditampilkan sebagai detail kecil. Pemeriksaan yang lulus juga ditampilkan (terlipat secara default) | Must |
| FR-29 | Setiap kartu kolom menampilkan satu kalimat insight (mis. "Coffee mendominasi dengan 39,2% transaksi", atau "Tiga toko hampir setara, masing-masing 32–34%"); statistik lengkap dipindah ke drawer detail | Must |
| FR-30 | Toggle mode **Summary** (default) dan **Analyst**. Mode Analyst menampilkan semua statistik di kartu dan nilai teknis di checklist | Should |
| FR-31 | Tooltip penjelasan satu kalimat untuk istilah teknis (outlier, median, skewness, korelasi, kardinalitas) | Should |

### 6.7 Aturan deteksi tambahan (baru di v0.2, dari uji dataset Maven Roasters)

| ID | Requirement | Prioritas |
|---|---|---|
| FR-32 | Sistem mendeteksi baris duplikat **dengan mengabaikan kolom ID**, selain duplikat persis. Kolom ID yang unik membuat duplikat persis selalu 0 walaupun ada transaksi yang tercatat ganda | Must |
| FR-33 | Sistem mendeteksi nilai teks dengan spasi di awal/akhir, karena nilai seperti `"Scottish Cream Scone "` memecah satu kategori menjadi dua | Must |
| FR-34 | Sistem mendeteksi pasangan kolom redundan: isinya identik, atau berpasangan satu-satu (mis. `store_id` ↔ `store_location`) | Should |
| FR-35 | Sistem mendeteksi kolom kode berbasis nama (`*_id`, `id_*`, `kode*`, `code*`) dan memperlakukannya sebagai kategorikal atau ID, bukan numerik. Rata-rata `store_id` tidak bermakna | Must |
| FR-36 | Nilai kategorikal yang punya urutan alami (nama hari dan bulan dalam bahasa Indonesia/Inggris, segmen waktu Pagi–Siang–Sore–Malam) ditampilkan sesuai urutannya, bukan menurut frekuensi | Should |
| FR-37 | Sistem mendeteksi konflik kunci: satu nilai kode yang memiliki lebih dari satu nilai atribut (mis. satu `product_id` dengan beberapa `unit_price`) | Could |
| FR-38 | Sistem mendeteksi celah pada kolom ID berurutan (mis. nomor transaksi yang tidak muncul) | Could |

### 6.8 Acceptance criteria untuk requirement kunci

**FR-02 — Deteksi format CSV**
- File dengan pemisah `;` (umum pada ekspor Excel ber-locale Indonesia) terbaca dengan kolom yang benar.
- File tanpa header tetap terbaca; kolom diberi nama `column_1`, `column_2`, dan seterusnya.
- File UTF-8 dengan BOM tidak menghasilkan karakter aneh di nama kolom pertama.

**FR-05 — Excel**
- Workbook Maven Roasters (14 sheet, 9 pivot, 2 pivot cache) membuka pemilih sheet dengan sheet `Transactions` (tabel Excel `Penjualan`) sebagai saran pertama.
- Sheet laporan yang berisi judul, paragraf, dan tabel kecil (mis. `UK2_EDA`) diberi label "kemungkinan bukan tabel data".
- Kolom tanggal Excel terbaca sebagai tanggal, bukan angka serial (mis. 44927).
- Hanya sheet yang dipilih yang diproses; pivot cache tidak dimuat ke DuckDB.

**FR-07 — Deteksi tipe kolom**
- Kolom dengan ≥ 95% nilai non-kosong yang bisa di-parse sebagai angka → **numerik**.
- Kolom yang nilainya diawali nol (mis. `0812…`, kode pos `05123`) → **tidak** dijadikan numerik, agar nol di depan tidak hilang.
- Kolom bernama seperti kode (FR-35) → **kategorikal** jika nilai uniknya ≤ 5% jumlah baris, selain itu **ID**.
- Rasio nilai unik > 0,95 dan nilainya bukan desimal → **ID**; tidak divisualisasikan, hanya ditandai.
- Kolom numerik dengan ≤ 10 nilai unik (mis. `transaction_qty` dengan 6 nilai) → ditampilkan sebagai **kategorikal**, tetapi statistik numeriknya tetap dihitung.
- Kolom yang hanya berisi pasangan `ya/tidak`, `true/false`, atau `0/1` → **boolean**.
- Kolom dengan ≥ 95% nilai bisa di-parse sebagai tanggal → **datetime**. Termasuk nilai tanggal dengan jam `00:00:00` (dianggap tanggal saja) dan periode bulan seperti `2023-01`.
- Kolom yang hanya berisi jam (`07:06:11`) → **waktu**, divisualisasikan per jam dalam sehari.
- Kolom string dengan rata-rata panjang > 50 karakter → **teks**; selain itu **kategorikal**.

**FR-15 dan FR-32–FR-38 — Aturan checklist kualitas data**

| Pemeriksaan | Kondisi temuan | Tingkat |
|---|---|---|
| Kolom konstan | Hanya memiliki 1 nilai unik | Perlu perhatian |
| Missing tinggi | Missing > 30% | Perlu perhatian |
| Baris duplikat persis | ≥ 1 baris identik di semua kolom | Perlu perhatian |
| Duplikat tanpa kolom ID (FR-32) | ≥ 1 baris identik setelah kolom ID diabaikan | Perlu perhatian |
| Spasi berlebih (FR-33) | ≥ 1 nilai teks dengan spasi di awal/akhir | Perlu perhatian |
| Distribusi miring | \|skewness\| > 2 | Info |
| Kardinalitas tinggi | Kategorikal dengan > 50 nilai unik **dan** rasio unik > 5% | Info |
| Kelas tidak seimbang | Satu kategori mencakup > 90% baris | Info |
| Kolom redundan, numerik | Korelasi absolut > 0,95 | Info |
| Kolom redundan, kategorikal (FR-34) | Isi identik, atau hubungan satu-satu antar dua kolom | Info |
| Konflik kunci (FR-37) | Satu nilai kode memiliki > 1 nilai atribut | Info |
| Celah ID (FR-38) | Kolom ID bilangan bulat dengan nomor yang tidak muncul | Info |

Catatan: ambang kardinalitas tinggi diubah dari v0.1. Kolom `product_detail` di Maven (80 produk dari 149.116 baris) wajar dan tidak boleh memunculkan peringatan.

**FR-19 — Crossfilter**
- Klik pada sebuah bar menambahkan filter `kolom = nilai`; seluruh kartu dan chart lain diperbarui dalam < 1 detik untuk dataset ±150 ribu baris.
- Nilai dengan tanda kutip (mis. `Hell's Kitchen`) terfilter dengan benar.
- Klik pada bar yang sama sekali lagi menghapus filter tersebut.
- Overview menampilkan jumlah baris setelah filter dibandingkan total (mis. "50.735 dari 149.116 baris").

**FR-22 dan FR-23 — PII**
- Kolom bernama `email`, `nik`, `no_hp`, `phone`, `nama`, `name` (dan variasinya) ditandai sebagai PII.
- Kolom yang ≥ 80% nilainya cocok dengan pola email, nomor HP Indonesia, atau 16 digit angka ditandai sebagai PII, apa pun nama kolomnya.
- Kolom seperti `Nama_Produk` dan `Nama_Toko` **tidak** ditandai sebagai PII. Heuristik nama hanya berlaku untuk nama orang, bukan untuk kolom yang diawali "nama" tetapi diikuti benda.
- Nilai PII disamarkan di semua tempat (top-N, preview tabel, tooltip), mis. `dz***@gmail.com`, `0812****7890`.

**FR-24 — Hapus sesi**
- Setelah tombol ditekan, aplikasi kembali ke halaman upload dan worker pemrosesan dihentikan.
- Tidak ada data di `localStorage`, `sessionStorage`, maupun IndexedDB, baik sebelum maupun sesudah tombol ditekan.

**FR-25 dan FR-29 — Kalimat otomatis**
- Kalimat hanya disusun dari angka yang benar-benar dihitung; tidak ada klaim sebab-akibat.
- Setiap angka dalam kalimat sama dengan angka di KPI atau kartu terkait.
- Saat filter aktif, kalimat menyebut subset (mis. "Menampilkan 50.735 dari 149.116 transaksi").

---

## 7. Non-functional requirements

| ID | Kategori | Requirement | Prioritas |
|---|---|---|---|
| NFR-01 | Privasi | Tidak ada request jaringan yang membawa data pengguna; Content Security Policy membatasi `connect-src` ke origin sendiri; semua aset (termasuk WASM) di-self-host; tidak ada analytics atau session replay yang merekam isi data | Must |
| NFR-02 | Performa | CSV ±100 MB selesai diprofil dalam < 30 detik di laptop standar; progress indicator tampil selama proses. Batas ukuran Excel ditetapkan terpisah karena isi `.xlsx` bisa membengkak berkali lipat saat dibuka | Must |
| NFR-03 | Responsivitas | Pemrosesan data berjalan di Web Worker sehingga UI tidak pernah freeze | Must |
| NFR-04 | Skala data | Chart hanya menerima data agregasi; scatter disampling maksimal 5.000 titik; kategori di luar top-N digabung menjadi "Lainnya" | Must |
| NFR-05 | Maintainability | Monorepo dengan paket `core` (tanpa dependensi UI) dan `app`; unit test untuk `core` | Must |
| NFR-06 | Kompatibilitas | Mendukung Chrome, Edge, dan Firefox versi terbaru di desktop; di mobile cukup bisa dilihat | Should |
| NFR-07 | Offline | Aplikasi tetap berfungsi setelah halaman dimuat walaupun koneksi internet terputus (PWA) | Should |
| NFR-08 | Aksesibilitas | Palet warna aman untuk buta warna; seluruh kontrol bisa dioperasikan dengan keyboard | Should |
| NFR-09 | Efisiensi server | Aplikasi di-deploy sebagai file statis di VPS. Tidak ada proses Node.js, database, atau job latar belakang di server. Web server hanya menyajikan file dan bisa berjalan dengan RAM < 50 MB | Must |
| NFR-10 | Komputasi event-driven | Semua komputasi di browser hanya berjalan sebagai respons atas aksi pengguna (upload, pilih sheet, filter, ubah tipe, ganti mode). Tidak ada polling, timer berulang, atau perhitungan di latar belakang saat pengguna diam. Komputasi yang usang dibatalkan | Must |

---

## 8. Di luar scope

Hal-hal berikut **tidak** dikerjakan di Quick EDA dan menjadi kandidat untuk Quick BI:

- Login, akun, dan manajemen pengguna
- Penyimpanan dataset atau dashboard di server
- Insight atau narasi berbasis AI/LLM (kalimat di FR-25 dan FR-29 berbasis template, bukan AI)
- Share link dan kolaborasi
- Koneksi langsung ke database atau API
- Join atau penggabungan beberapa file atau sheet
- Pembuatan chart kustom secara manual
- Pembersihan atau perubahan data (Quick EDA hanya menyarankan tindakan)

---

## 9. Asumsi, dependensi, dan risiko

### Asumsi
- Pengguna memakai laptop/desktop dengan RAM minimal 8 GB.
- Mayoritas dataset yang diunggah berukuran di bawah 100 MB (CSV) atau 25 MB (Excel).

### Dependensi
- DuckDB-WASM untuk parsing dan query di browser.
- Parser Excel yang berjalan di Web Worker.
- Library chart (ECharts) dan framework web (Next.js, static export).
- VPS dengan web server statis (Caddy atau Nginx). Detail di `TDD.md`.

### Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Ukuran bundle DuckDB-WASM membuat muat awal lambat | Kesan pertama buruk, terutama di koneksi lambat | Muat worker secara lazy setelah halaman tampil; kompresi Brotli dan cache permanen di web server/CDN |
| Batas memori browser untuk file besar | Tab crash | Batas ukuran file yang jelas (FR-04); query agregasi, bukan memuat data ke JS |
| Excel membengkak saat dibuka (Maven: file 25 MB, isi sheet data ±142 MB XML, ditambah pivot cache ±82 MB) | Parsing lambat atau tab crash | Hanya parse sheet yang dipilih; batas ukuran Excel terpisah; benchmark dengan workbook Maven |
| Deteksi tipe kolom salah | Statistik dan chart menyesatkan | Aturan eksplisit + tes dengan dataset nyata; override manual (FR-10) |
| Kalimat otomatis terdengar meyakinkan tetapi menyesatkan | Pengguna salah mengambil kesimpulan | Template hanya menyatakan fakta terukur; tidak ada klaim sebab-akibat |
| Deteksi PII melewatkan data sensitif (false negative) | Data pribadi tampil di layar | Kombinasi heuristik nama kolom dan pola nilai; jelaskan keterbatasannya di UI |
| Scope creep | Proyek tidak selesai | Rilis pertama hanya berisi requirement *Must* |

---

## 10. Pertanyaan terbuka

| # | Pertanyaan | Usulan default / status |
|---|---|---|
| Q1 | Siapa target pengguna utama? | P1, dengan mode Summary sebagai default untuk P2 |
| Q2 | Bahasa UI dan README: Inggris, Indonesia, atau dwibahasa? | Inggris dulu (audiens rekruter); template kalimat disiapkan agar mudah diterjemahkan |
| Q3 | Berapa batas ukuran file yang ditetapkan? | CSV 200 MB, Excel 30 MB, ditinjau ulang setelah benchmark |
| Q4 | Apakah dukungan Excel masuk rilis pertama? | **Diputuskan v0.2: ya (Must)** |
| Q5 | Apakah kode dibuka sebagai open source? Lisensi apa? | Ya, lisensi MIT (mendukung klaim privasi) |
| Q6 | Nama dan domain final? | "Quick EDA", domain menyusul |
| Q7 | Di mana aplikasi di-hosting? | **Diputuskan v0.2: VPS milik sendiri, file statis** |
| Q8 | Bolehkah dataset Maven Roasters disertakan di repo publik sebagai contoh dataset? | Cek lisensi Maven Analytics dulu; jika ragu, pakai dataset contoh lain dan simpan Maven sebagai fixture lokal |

---

## 11. Rencana rilis

Estimasi durasi mengasumsikan pengerjaan paruh waktu dan bisa disesuaikan.

| Milestone | Isi | Kriteria selesai | Estimasi |
|---|---|---|---|
| **M0 — Fondasi** | Monorepo, Next.js static export, DuckDB-WASM di Web Worker, CI, deploy statis ke VPS | CSV contoh bisa dimuat dan di-query dari worker; halaman tersaji dari VPS | 1 minggu |
| **M1 — Profiling inti** | FR-01–FR-04, FR-06–FR-09, FR-32, FR-33, FR-35 | Overview, statistik, dan deteksi tipe lulus tes oracle Maven (`TEST-PLAN.md`) | 1–2 minggu |
| **M2 — Dashboard dan tafsir** | FR-12–FR-15, FR-25–FR-29 | Summary, checklist, kartu dengan insight, heatmap, dan missing tampil; ≥ 8 temuan acuan Maven muncul | 2 minggu |
| **M3 — Interaktivitas, privasi, Excel** | FR-05, FR-19, FR-20, FR-22–FR-24 | Crossfilter berfungsi; PII tersamarkan; workbook Maven terbuka lewat pemilih sheet; tes "0 request data" lulus | 2 minggu |
| **M4 — Rilis portofolio** | Polishing, NFR, dokumentasi | Live demo online, README lengkap, case study terbit | 1 minggu |
| **M5 — Opsional** | Requirement *Should* dan *Could* | Sesuai prioritas | Menyusul |
