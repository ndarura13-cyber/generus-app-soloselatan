# Rencana Peningkatan Import Generus dari XLS/CSV

> Status: **Fase 1–4 selesai dieksekusi (2026-12-27/28).** Semua fase rencana import generus beres.
> Tanggal penyusunan: 23 Desember 2026

## 1. Tujuan

Meningkatkan fungsi import data generus dari Excel (`.xlsx` / `.xls`) dan CSV ke web agar lebih aman (tidak menimpa data secara tidak sengaja), lebih akurat (validasi dan pelaporan per baris), dan lebih nyaman dipakai (pratinjau, peta kolom, progres, undo).

## 2. Kondisi saat ini (hasil tinjauan kode)

### 2.1 Lokasi fungsi

| File | Peran |
|---|---|
| `features/dashboard/dashboard-generus.js` | UI + parser + eksekusi import (`openImportWizardModal`, `handleWizardFileSelected`, `processRawSheetRows`, `smartMapHeaders`, `resolveDesaKelompok`, `normalizeDateString`, `renderImportPreviewResults`, `confirmAndExecuteBatchImport`), plus export & template (`exportGenerusToExcel`, `exportGenerusToPdf`, `downloadTemplateImportGenerus`). |
| `features/dashboard/dashboard.html` | Tombol/menu import-export generus dan pemuatan SheetJS (`src/vendor/xlsx.full.min.js`, fallback CDN). |
| `src/db-master.js` | Penyimpanan data siswa: `getSiswaList` / `addSiswa` / `updateSiswa` (localStorage + auto-upsert Supabase per record; belum ada batch/undo import). |
| `features/dashboard/dashboard-proker-io.js` + `src/proker-io.js` | Pola referensi import yang sudah matang (parser murni, validasi + alasan per baris, pemetaan kolom, cek duplikat, unduh baris bermasalah, simpan bertahap, undo). |

### 2.2 Alur import yang berjalan sekarang

1. Wizard dibuka → user memilih/menarik file `.xlsx`, `.xls`, atau `.csv`.
2. Excel dibaca dengan SheetJS (sheet prioritas: nama mengandung DATA/SANTRI/SISWA, fallback sheet pertama). CSV diparse manual (delimiter `;` atau `,`).
3. Baris header dideteksi dalam 5 baris pertama (cari kata `nama`/`name`/`santri`), lalu kolom dipetakan heuristik via `smartMapHeaders()`. Kolom wajib hanya: nama lengkap terdeteksi.
4. Setiap baris dinormalisasi: jenis kelamin, tanggal lahir, desa/kelompok (ke master wilayah; fallback ke filter dashboard aktif), kategori usia & jenjang kelas (infer dari usia bila kosong), default domisili/status.
5. Deteksi duplikat: nama sama (case-insensitive) **dan** (tanggal lahir sama bila keduanya ada, atau kelompok sama bila keduanya ada; bila tidak ada pembanding → dianggap duplikat).
6. Pratinjau: statistik Total / Baru / Duplikat / "Perlu diperbaiki" (baris tanpa nama) + tabel 100 baris pertama. Opsi "Perbarui data jika duplikat" (default aktif).
7. Eksekusi (loop sinkron): duplikat + update → `updateSiswa`; duplikat + skip → dilewati; baru → `addSiswa`. Toast ringkasan, modal ditutup, daftar dirender ulang.

### 2.3 Yang sudah baik

- Mendukung `.xlsx` / `.xls` / `.csv`; SheetJS lokal + fallback CDN; sudah masuk cache service worker.
- Ada template `.xlsx` resmi (sheet `DATA_SANTRI` + `PANDUAN_WILAYAH`) dan ekspor `.xlsx` (fallback CSV).
- Pemetaan kolom heuristik + normalisasi tanggal/JK/wilayah/kategori-jenjang dasar sudah ada.
- Ada pratinjau dan opsi update/skip duplikat.

## 3. Temuan / gap utama

### 3.1 Keamanan data & integritas (paling kritis)

1. **Tidak ada undo / batch import.** Import yang salah sulit dipulihkan. (Proker sudah punya `addProkerBatch` / `deleteProkerBatch` / `resetProkerImportBatch` / `getLastProkerImportBatch`.)
2. **Tidak ada API batch.** Tiap baris memanggil `addSiswa`/`updateSiswa` → tulis localStorage + upsert Supabase per baris (N request): lambat dan berisiko gagal sebagian.
3. **`addSiswa` membuat id `siswa-${Date.now()}` di dalam loop** (potensi id bentrok dalam milidetik yang sama), lalu id diganti async dari respons Supabase.
4. **Duplikat terlalu agresif:** nama sama tanpa pembanding tanggal lahir/kelompok langsung dianggap duplikat (`return true`) → bisa salah-satukan orang berbeda.
5. **Update duplikat menimpa dengan default** (`-`, kosong, Pribumi, Sambung) dari hasil parse, sehingga field yang sudah terisi bisa tertimpa kosong/default saat re-import sebagian.
6. Tidak ada konfirmasi sebelum simpan; tidak ada penanganan error per baris / gagal sebagian.

### 3.2 Validasi & pelaporan

- "Perlu diperbaiki" hanya menghitung nama kosong, tetapi baris tanpa nama justru di-skip diam-diam; tidak ada alasan per baris (wilayah tak dikenali, tanggal tidak valid, JK tidak jelas, kategori/jenjang tak cocok, kolom wajib kurang).
- Validasi format minim: tanggal tidak valid tetap lolos sebagai string mentah; no HP tidak divalidasi; status sambung & domisili tidak dinormalisasi ketat ke nilai kanonik.
- Tidak ada unduhan laporan baris bermasalah/duplikat (Proker punya fitur ini).

### 3.3 Parsing & mapping (kelengkapan)

- Tidak ada UI pemetaan kolom manual saat header tidak dikenali/ambigu (Proker punya panel mapping + `colMapOverride`).
- Tidak ada kolom ID untuk round-trip: ekspor tidak menyertakan ID, impor tidak mengenali ID → update ulang dari hasil ekspor tidak deterministik.
- Deteksi header hanya 5 baris pertama dan berbasis kata `nama`/`name`/`santri`.
- Parser CSV manual rentan kasus kutip/newline/kolom kompleks.
- `resolveDesaKelompok`: wilayah tak cocok diam-diam jatuh ke filter aktif (`currentSiswaFilter`) → risiko salah desa/kelompok tanpa peringatan.

### 3.4 UX / kejelasan

- Label tombol membingungkan: tombol pembuka wizard import berteks **"Export"** (`btnImportWizardGenerus`), sedangkan ekspor ada di menu "Download".
- Error masih memakai `alert()`, tidak konsisten dengan toast/modal aplikasi.
- Tidak ada progres saat import banyak baris; loop sinkron memblokir UI.
- Pratinjau terbatas 100 baris, tanpa filter status (baru/duplikat/bermasalah), tanpa nomor baris sumber.
- Tidak ada informasi field mana yang akan diperbarui saat "update duplikat".

### 3.5 Struktur kode

- Logika import monolitik di `dashboard-generus.js` (file besar). Belum ada modul murni ala `src/proker-io.js` yang mudah diuji dengan Node.

## 4. Rencana peningkatan (bertahap)

### Fase 1 — Perbaikan aman & cepat (risiko rendah, nilai tinggi)

1. **Label UI:** tombol pembuka import diganti dari "Export" menjadi "Import/Upload" (+ ikon/tooltip yang jelas); rapikan copy wizard.
2. **Keamanan update duplikat:** saat update, hanya timpa field yang benar-benar terisi dari file; jangan menulis `-`/default ke field yang kosong di file. Tampilkan catatan: "field kosong di file tidak menimpa data lama".
3. **Deteksi duplikat lebih aman:** aturan "nama sama saja = duplikat" diubah menjadi *kemungkinan duplikat* (perlu konfirmasi) atau wajib minimal satu pembanding kuat (tanggal lahir / ID / kelompok+desa). Tampilkan alasan duplikat.
4. **Konfirmasi sebelum simpan:** ringkasan tambah/perbarui/lewati/bermasalah + peringatan bila ada fallback wilayah.
5. **Hapus `alert()`** untuk error import; ganti dengan toast/modal yang konsisten.

### Fase 2 — Parser & validasi yang bisa dipercaya (inti kualitas import)

1. **Ekstrak modul murni `src/generus-io.js`** (gaya `src/proker-io.js`): `mapHeaders`, `parseSheetRows`, `evaluateRows`, `normalize*`, konstanta header/alias/field wajib. Bisa diuji langsung dengan Node.
2. **Pemetaan kolom + validasi baris:** deteksi header lebih toleran; panel "petakan kolom" manual bila kolom wajib kurang/ambigu; status per baris `NEW` / `DUPLICATE` / `INVALID` / `SKIPPED` + alasan (meniru pola Proker).
3. **Aturan validasi:**
   - Nama lengkap wajib.
   - JK dinormalisasi ketat (L/P) dengan warning bila tidak jelas.
   - Tanggal lahir harus valid/ter-normalisasi, atau dikosongkan + alasan.
   - Domisili & status sambung ke nilai kanonik.
   - Desa/kelompok harus terpetakan ke master wilayah; jangan silent-fallback ke filter tanpa tanda — beri status "perlu konfirmasi/perbaiki".
4. **Dukungan ID round-trip:** tambah kolom opsional `ID_GENERUS` di ekspor + template + parser; bila ID cocok, pakai ID sebagai kunci update pasti (cara paling aman).
5. **Duplikat di dalam file** terdeteksi (kunci sama muncul dua kali dalam satu berkas).
6. **Laporan masalah:** tombol unduh baris bermasalah/duplikat (`.xlsx`) untuk diperbaiki lalu diimpor ulang.

### Fase 3 — Eksekusi batch, progres, undo (menyamai standar Proker)

1. **Batch import di `src/db-master.js`:** tambah `addSiswaBatch`, `resetSiswaImportBatch`, `getLastSiswaImportBatch`, `deleteSiswaBatch` (atau mekanisme batch setara).
2. **Satu kali tulis per batch** ke localStorage; upsert Supabase di-*batch/chunk*, bukan per baris. Catat batch id untuk undo.
3. **Undo import terakhir** — minimal untuk baris *baru* milik batch tersebut (data lama yang hanya di-update tidak ikut terhapus). Undo update (snapshot sebelum-ubah) adalah keputusan yang perlu dikonfirmasi (lihat §5).
4. **Progres/chunking** saat menyimpan (mis. per 25–50 baris) agar UI tidak membeku dan progres terlihat.
5. **Ringkasan hasil akhir** (ditambah / diperbarui / dilewati / gagal) + opsi unduh laporan.

### Fase 4 — UX pratinjau & polesan

1. Filter/tabs pratinjau: Semua / Baru / Duplikat / Bermasalah; tampilkan nomor baris sumber + alasan/warning per baris.
2. Tandai duplikat mana yang akan diperbarui vs dilewati.
3. Hardening parser CSV (menangani quoted delimiter/newline), atau arahkan CSV kompleks ke jalur Excel; tetap dukung CSV sederhana.
4. Sinkronkan template / ekspor / impor (kolom & urutan konsisten, termasuk kolom ID opsional).

## 5. Keputusan yang perlu dikonfirmasi sebelum eksekusi

1. **Kunci duplikat resmi?** Usulan: `ID_GENERUS` bila ada; bila tidak, `nama + tanggal_lahir` sebagai kunci kuat; `nama + kelompok` hanya "kemungkinan duplikat" (bukan auto-merge).
2. **Kebijakan update duplikat:** timpa semua field / hanya field non-kosong dari file / hanya field tertentu? Usulan aman: hanya field non-kosong dari file; jangan menimpa dengan `-`.
3. **Undo untuk data yang "diperbarui":** undo mudah untuk baris baru (hapus by batch). Meng-undo update butuh snapshot sebelum-ubah — perlu atau cukup undo data baru saja seperti Proker?
4. **Wilayah tak cocok:** tolak baris (INVALID) / izinkan dengan warning / fallback ke filter aktif? Usulan: tandai INVALID atau warning, jangan silent-fallback.
5. **Skala data & Supabase:** apakah impor bisa ratusan–ribuan baris? (Menentukan strategi batch/upsert dan ukuran chunk.)

### Keputusan terkonfirmasi (2026-12-28)
1. Kunci duplikat: `ID_GENERUS` bila ada; else nama+tanggal lahir kuat; nama+kelompok = mungkin duplikat.
2. Update duplikat: **semua field dari file** (pilihan pengguna, menimpa usulan aman di atas).
3. Undo: baris baru saja (by batch), seperti Proker.
4. Wilayah tak cocok: INVALID (Fase 2 ditegakkan; Fase 1 hanya peringatan).
5. Skala: puluhan–ratusan baris (chunk 25–50 di Fase 3).

## 6. Urutan eksekusi yang disarankan

1. **Fase 1** — perbaiki risiko data: label tombol, aturan duplikat/overwrite default, konfirmasi, hapus `alert()`.
2. **Fase 2** — modul parser + validasi + ID round-trip + laporan masalah (fondasi).
3. **Fase 3** — batch + undo + progres (butuh penyesuaian `src/db-master.js` dan sinkron Supabase).
4. **Fase 4** — polesan UX pratinjau.

## 7. Catatan eksekusi (untuk sesi berikutnya)

- Verifikasi tiap fase dengan `node --check` pada file yang diubah dan (untuk Fase 2) uji Node pada modul murni `src/generus-io.js`.
- Pastikan SheetJS tetap dimuat dari vendor lokal (`src/vendor/xlsx.full.min.js`) dengan fallback CDN yang sudah ada di `dashboard.html`.
- Setelah perubahan aset, bump query version (`?v=`) bila diperlukan dan uji dengan hard refresh (`Ctrl+F5`).
- Titik awal kode: `features/dashboard/dashboard-generus.js` baris ±1505–2360 (blok EXPORT & SMART IMPORT WIZARD), `src/db-master.js` (`addSiswa`/`updateSiswa` ±1684, pola batch Proker ±1202).
