# LAPORAN VALIDASI CAKUPAN, PEMETAAN PRASYARAT, DAN RELASI LINTAS SUBTES

## 1. Peta Relasi Lintas Subtes (*Cross-Subtest Relationship Map*)

Arsitektur **Knowledge Graph Ichigo** tidak memperlakukan kedelapan kategori sebagai silo yang terpisah. Berikut adalah pemetaan relasi konseptual dan prasyarat utama yang menghubungkan node kanonik lintas kategori:

### A. Rantai Prasyarat Vertikal dan Horizontal Utama (`prerequisite_of`)
1. **Rantai Fondasi Aritmetika $\rightarrow$ PK & PM:**
   - `Operasi Bilangan Bulat` $\xrightarrow{\text{prerequisite\_of}}$ `Konsep dan Operasi Pecahan` $\xrightarrow{\text{prerequisite\_of}}$ `Bilangan Desimal dan Persentase` $\xrightarrow{\text{prerequisite\_of}}$ `Konsep Rasio dan Skala` $\xrightarrow{\text{prerequisite\_of}}$ `Perbandingan Senilai dan Berbalik Nilai` $\xrightarrow{\text{applied\_in}}$ `Aplikasi Perbandingan Senilai, Berbalik Nilai, dan Laju Gabungan (PM)` & `Aritmetika Kontekstual (PU)`.
2. **Rantai Fondasi Aljabar $\rightarrow$ PK & PM:**
   - `Sifat-Sifat Aljabar Operasi Bilangan` $\xrightarrow{\text{prerequisite\_of}}$ `Unsur dan Operasi Bentuk Aljabar` $\xrightarrow{\text{prerequisite\_of}}$ `Pemfaktoran Aljabar Dasar` $\xrightarrow{\text{prerequisite\_of}}$ `Faktorisasi dan Penyederhanaan Ekspresi Rasional (PK)` & `Akar-Akar Persamaan Kuadrat (PK)` $\xrightarrow{\text{applied\_in}}$ `Optimasi Fungsi Kuadrat Kontekstual (PM)`.
3. **Rantai Fondasi Fungsi & Koordinat $\rightarrow$ PK & PM:**
   - `Sistem Koordinat Kartesius` $\xrightarrow{\text{prerequisite\_of}}$ `Konsep Pemetaan Input-Output` $\xrightarrow{\text{prerequisite\_of}}$ `Gradien dan Persamaan Garis (PK)` & `Grafik Fungsi Kuadrat (PK)` $\xrightarrow{\text{applied\_in}}$ `Pemodelan Biaya, Pendapatan, dan Titik Impas (PM)`.
4. **Rantai Fondasi Geometri $\rightarrow$ PK & PM:**
   - `Bangun Datar dan Bangun Ruang Elementer` $\xrightarrow{\text{prerequisite\_of}}$ `Teorema Pythagoras & Kesebangunan (PK)` $\xrightarrow{\text{prerequisite\_of}}$ `Volume, Luas Permukaan, dan Jarak dalam Ruang (PK)` $\xrightarrow{\text{applied\_in}}$ `Pengukuran Tidak Langsung dan Kapasitas Ruang (PM)`.
5. **Rantai Fondasi Logika $\rightarrow$ PU & PK:**
   - `Pernyataan dan Kalimat Terbuka` $\xrightarrow{\text{prerequisite\_of}}$ `Negasi, Konjungsi, dan Disjungsi` $\xrightarrow{\text{prerequisite\_of}}$ `Implikasi dan Biimplikasi` $\xrightarrow{\text{applied\_in}}$ `Penarikan Kesimpulan Kondisional (PU)` & `Analisis Kecukupan Data (PK)`.
6. **Rantai Fondasi Bahasa Indonesia $\rightarrow$ PPU, PBM, & LBI:**
   - `Fonologi dan Morfologi Dasar` $\xrightarrow{\text{prerequisite\_of}}$ `Afiksasi dan Perubahan Makna (PPU)` & `Penulisan Kata dan Kata Gabung (PBM)`.
   - `Sintaksis Dasar (S-P-O-Pel-Ket)` $\xrightarrow{\text{prerequisite\_of}}$ `Kesamaan Pola Fungsi Sintaksis (PPU)` & `Penentuan Kalimat Inti dan Keefektifan Kalimat (PBM)`.
   - `Unsur Paragraf, Kohesi, dan Koherensi` $\xrightarrow{\text{prerequisite\_of}}$ `Organisasi dan Kepaduan Paragraf (PBM)` & `Pemahaman Makna Global Teks (LBI)`.
7. **Rantai Fondasi Bahasa Inggris $\rightarrow$ LBE:**
   - `Identifikasi Parts of Speech & Word Formation` $\xrightarrow{\text{prerequisite\_of}}$ `Vocabulary in Context (LBE)`.
   - `Sentence Structure, Tenses, & Clauses` $\xrightarrow{\text{prerequisite\_of}}$ `Explicit Details & Paraphrase Recognition (LBE)` & `Antecedent Resolution (LBE)`.
8. **Rantai Fondasi Literasi Umum $\rightarrow$ PU, PPU, PBM, LBI, LBE, PM:**
   - `Ekstraksi Gagasan dan Inferensi Dasar` $\xrightarrow{\text{applied\_in}}$ `Generalisasi Empiris (PU)`, `Evaluasi Argumen (LBI)`, dan `Implicit Inference (LBE)`.
   - `Membaca Tabel dan Grafik Sederhana` $\xrightarrow{\text{applied\_in}}$ `Interpretasi Data Kuantitatif Dasar (PU)`, `Statistika Deskriptif (PK)`, `Integrasi Informasi Multimodal (LBI)`, dan `Interpretasi Data Multi-Representasi (PM)`.

---

## 2. Matriks Validasi Cakupan per Kategori

| Kategori Ichigo | Status Resmi | Status Cakupan Node (`exam_scope`) | Referensi Validasi Utama | Tingkat Verifikasi |
| :--- | :--- | :--- | :--- | :--- |
| **Fundamental (`FND`)** | Internal Ichigo (Bukan Subtes Resmi) | 100% `foundational` | Kurikulum Matematika & Bahasa Indonesia/Inggris Dasar Kemendikbudristek | `verified` |
| **Penalaran Umum (`PU`)** | Resmi TPS (30 soal / 30 menit) | `official` (domain utama) & `observed` (pola soal spesifik) | [Framework UTBK SNPMB 2026](https://snpmb.id/fr/) & Soal UTBK 2023–2025 | `verified` |
| **Pengetahuan & Pemahaman Umum (`PPU`)** | Resmi TPS (20 soal / 15 menit) | `official` & `observed` | [Framework UTBK SNPMB 2026](https://snpmb.id/fr/), KBBI Daring, TBBBI | `verified` |
| **Pemahaman Bacaan & Menulis (`PBM`)** | Resmi TPS (20 soal / 25 menit) | `official` (3 cakupan rinci SNPMB) & `observed` | [Framework UTBK SNPMB 2026](https://snpmb.id/fr/) & EYD Edisi V | `verified` |
| **Pengetahuan Kuantitatif (`PK`)** | Resmi TPS (20 soal / 20 menit) | `official` (5 domain matematika) & `observed` (format P/Q & Kecukupan Data) | [Framework UTBK SNPMB 2026](https://snpmb.id/fr/) & CP Matematika SMA | `verified` |
| **Literasi Bahasa Indonesia (`LBI`)** | Resmi Literasi (30 soal / 42,5 menit) | `official` (4 proses literasi & 3 konteks teks) & `observed` | [Framework UTBK SNPMB 2026](https://snpmb.id/fr/) & Kerangka Literasi PISA | `verified` |
| **Literasi Bahasa Inggris (`LBE`)** | Resmi Literasi (20 soal / 20 menit) | `official` (4 proses literasi & 3 konteks teks) & `observed` | [Framework UTBK SNPMB 2026](https://snpmb.id/fr/) & Kerangka Literasi PISA | `verified` |
| **Penalaran Matematika (`PM`)** | Resmi Literasi (20 soal / 42,5 menit) | `official` (siklus 3 proses & 4 konteks) & `observed` | [Framework UTBK SNPMB 2026](https://snpmb.id/fr/) & PISA Mathematics Framework | `verified` |

---

## 3. Analisis Celah (*Gaps*), Ketidakpastian, dan Materi di Luar Cakupan (*Out-of-Scope*)

Untuk menjaga akurasi kurikulum Ichigo UTBK-SNBT 2026, beberapa topik populer di bimbingan belajar sengaja **tidak** dijadikan node inti wajib atau diberi penanda kehati-hatian:
1. **Materi Matematika Tingkat Lanjut (Peminatan Saintek Lama):** Topik seperti *Integral*, *Turunan/Diferensial*, *Limit Fungsi Trigonometri*, *Vektor Ruang*, *Irisan Kerucut (Elips/Hiperbola)*, dan *Distribusi Binomial* tidak tercantum dalam Framework PK/PM SNPMB 2026 yang merujuk pada kurikulum umum SMA/sederajat. Jika dimunculkan dalam sistem latihan lanjutan, statusnya harus diklasifikasikan sebagai `enrichment`, bukan syarat wajib UTBK.
2. **Pengetahuan Hafalan Konten Saintek/Soshum pada LBI & LBE:** Meskipun Framework SNPMB 2026 secara eksplisit menyebutkan konteks bacaan *Kimia, Fisika, Biologi, Ekonomi, Sejarah, Sosiogeografi,* dan *Apresiasi Sastra*, soal-soal UTBK dirancang agar jawabannya dapat ditarik melalui literasi teks dan penalaran informasi yang tersedia di dalam bacaan, bukan hafalan rumus fisika atau tanggal sejarah semata.
3. **Pengetahuan Umum Ensiklopedis pada PPU:** PPU menguji pengetahuan leksikal dan pemahaman informasi sosial-budaya Indonesia berbasis teks bacaan, bukan kuis hafalan ibu kota negara atau daftar penemu dunia tanpa konteks teks.

---

## 4. Audit Cakupan Dataset Graph yang Dirender

Implementasi aplikasi menggunakan [`nodes.json`](./nodes.json) sebagai satu-satunya sumber node dan [`edges.json`](./edges.json) sebagai sumber relasi. Dokumen metode sumber yang tersedia secara fisik adalah [`source.md`](./source.md); laporan ini tersedia sebagai `coverage_report.md`.

Perbandingan ID kanonik dilakukan secara case-insensitive antara ID eksplisit dalam [`taxonomy.md`](./taxonomy.md) dan `id` pada `nodes.json`:

| Pemeriksaan | Hasil |
| :--- | :---: |
| ID eksplisit pada taksonomi | 334 |
| ID cocok pada `nodes.json` | 65 |
| ID taksonomi yang belum tersedia di dataset node | 269 |
| Node JSON yang tidak tercantum sebagai ID eksplisit taksonomi | 9 |
| Total node yang dirender dari `nodes.json` | 74 |

Sembilan node yang hanya tercantum di dataset JSON adalah `ichigo-root`, `cat-fnd`, `cat-pu`, `cat-ppu`, `cat-pbm`, `cat-pk`, `cat-lbi`, `cat-lbe`, dan `cat-pm`. Node-node tersebut adalah root dan kategori utama; tidak dibuat placeholder atau stub untuk ID taksonomi yang belum tersedia pada JSON.

### Anomali Hierarki yang Dipertahankan

Node `pu-ind-gen-02-a` memiliki `level: 6` dan `parent_id: "pu-ind-gen"` pada `nodes.json`, sedangkan parent tersebut memiliki level 4. `taxonomy.md` menyebut node level 5 `PU-IND-GEN-02`, tetapi node itu tidak tersedia di `nodes.json`. Sesuai aturan integrasi, renderer mempertahankan level 6 serta parent ID yang tersedia, mengizinkan lompatan level 4 ke 6, dan tidak menyisipkan node yang hilang. Parent ID tetap divalidasi terhadap node JSON.

Audit struktur JSON menemukan 74 ID dan slug node unik, seluruh parent dan endpoint edge tersedia, serta tidak menemukan siklus parent atau prasyarat. Level anak harus lebih tinggi daripada level parent, tetapi tidak diwajibkan berurutan satu tingkat agar anomali di atas dapat dipertahankan. Dataset berisi 32 edge: 8 `contains`, 16 `prerequisite_of`, 6 `applied_in`, dan 2 `related_to`.

Level dataset tersebar sebagai berikut: level 1: 1 node; level 2: 8; level 3: 32; level 4: 19; level 5: 7; level 6: 7. Status cakupan node: 43 `official`, 29 `foundational`, dan 2 `observed`.