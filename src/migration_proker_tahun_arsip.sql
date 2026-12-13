-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION: KOLOM TAHUN + ARSIP PROKER (persiapan proker 2027)
-- PPG SOLO SELATAN — jalankan sekali di Supabase SQL Editor
-- Aman diulang (IF NOT EXISTS). Tidak menghapus data apa pun.
-- Catatan: kolom ini mungkin sudah ada bila dulu menjalankan
--          import_proker_excel_2026.sql — migration ini tetap aman.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Tambah kolom tahun + arsip bila belum ada
ALTER TABLE IF EXISTS program_kerja
    ADD COLUMN IF NOT EXISTS tahun INTEGER,
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP;

-- 2. Isi tahun dari teks waktu_pelaksanaan (mis. "Agustus 2026" → 2026)
UPDATE program_kerja
SET tahun = substring(waktu_pelaksanaan from '(20[0-9]{2})')::int
WHERE tahun IS NULL
  AND waktu_pelaksanaan ~ '20[0-9]{2}';

-- 3. Sisa tanpa tahun di teks → anggap 2026 (siklus berjalan saat migration ini dibuat)
UPDATE program_kerja
SET tahun = 2026
WHERE tahun IS NULL;

COMMENT ON COLUMN program_kerja.tahun IS 'Tahun anggaran proker (2026, 2027, dst). Sumber kebenaran filter tahun.';
COMMENT ON COLUMN program_kerja.is_archived IS 'True bila proker diarsipkan (tersembunyi dari tampilan utama, tetap bisa dibuka lewat filter arsip).';
COMMENT ON COLUMN program_kerja.archived_at IS 'Waktu proker diarsipkan.';

-- ═══════════════════════════════════════════════════════════════════════════
-- OPSIONAL (silakan aktifkan bila ingin server langsung rapi tanpa menunggu
-- aplikasi menormalisasi sendiri): proker tahun lampau non-rutin yang belum
-- selesai → jadikan selesai + arsip. Realisasi/LPJ tidak diubah.
-- ═══════════════════════════════════════════════════════════════════════════
-- UPDATE program_kerja
-- SET status = 'selesai',
--     is_archived = TRUE,
--     archived_at = COALESCE(archived_at, NOW())
-- WHERE tahun < EXTRACT(YEAR FROM CURRENT_DATE)::int
--   AND COALESCE(is_archived, FALSE) = FALSE
--   AND status <> 'selesai'
--   AND lower(waktu_pelaksanaan) NOT LIKE '%tiap bulan%'
--   AND lower(waktu_pelaksanaan) NOT LIKE '%setiap bulan%'
--   AND lower(waktu_pelaksanaan) NOT LIKE '%per bulan%'
--   AND lower(waktu_pelaksanaan) NOT LIKE '%tiap minggu%'
--   AND lower(waktu_pelaksanaan) NOT LIKE '%setiap minggu%';
