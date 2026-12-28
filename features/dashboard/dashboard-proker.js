/* ═══════════════════════════════════════════════════════════════
   dashboard-proker.js — Program Kerja Tahunan PPG Solo Selatan
   ═══════════════════════════════════════════════════════════════ */

'use strict';

import {
  getProkerList,
  addProker,
  updateProker,
  updateRealisasiProker,
  deleteProker,
  deleteProkerBatch,
  resetDatabase,
  duplicateProkerToYear,
  archiveProker,
  restoreProker,
  getProkerStats,
  syncProkerFromSupabase,
  DAFTAR_SUB_BIDANG_KMM
} from '../../src/db-master.js';

import {
  isProkerRoutine,
  isProkerMatchingMonth,
  isProkerMatchingCurrentMonth,
  getProkerYear,
  getEffectiveProkerStatus,
  getNextMonthPeriod,
  getProkerAvailableYears,
  getDuplicateTargetYear
} from '../../src/proker-status.js';

// API lama tetap diekspor (implementasi kini di src/proker-status.js)
export {
  isProkerRoutine,
  isProkerMatchingMonth,
  isProkerMatchingCurrentMonth,
  getProkerYear,
  getEffectiveProkerStatus,
  getNextMonthPeriod,
  getProkerAvailableYears,
  getDuplicateTargetYear
};

import {
  currentUser,
  openModal,
  closeModal,
  showToast,
  showConfirmModal,
  modalBody,
  showDatabaseLoading,
  hideDatabaseLoading,
  renderPaginationBar,
  showDashboardView,
  showDashboardHomePage,
  initCompactInputs,
  refocusSearchInput
} from './dashboard-common.js';
import { enhanceSelects, refreshSelect } from '../../src/custom-select.js';

import {
  setProkerIoHooks,
  exportProkerXlsx,
  downloadProkerImportTemplate,
  openProkerImportWizard
} from './dashboard-proker-io.js';

// Hook export/import Excel: sumber daftar laporan + refresh sesudah import
setProkerIoHooks({
  getReportList: (kategori) => {
    const isKmm = kategori === 'KMM';
    return prokerListForReport().filter(p => isKmm ? p.kategori === 'KMM' : (p.kategori || 'PPG') === 'PPG');
  },
  getActiveYear: () => prokerActiveYearFilter,
  refreshAfterImport: (year) => {
    renderProkerModal('all', 'all', '', 'timeline', 1, false, currentActiveKategori, String(year));
    renderInlineProkerWidget();
    appHooks.renderUserProfile();
  }
});

let appHooks = {
  renderUserProfile: () => { }
};

let prokerShowArchived = false;
let prokerArchiveOnly = false;
// Tahun filter terakhir di modal — dipakai export CSV & print agar ikut tahun aktif
let prokerActiveYearFilter = String(new Date().getFullYear());
// Filter terakhir untuk pulih sesudah edit/simpan. Reset hanya dari jalur masuk
// halaman proker (panggilan default) atau bila tersimpan >30 menit.
let lastProkerFilter = null;
const PROKER_FILTER_TTL_MS = 30 * 60 * 1000;
function rememberProkerFilter(f) { lastProkerFilter = { ...f, savedAt: Date.now() }; }
function renderProkerModalPreserved(kategoriFallback = currentActiveKategori) {
  const f = lastProkerFilter;
  if (!f || f.activeKategori !== kategoriFallback || Date.now() - f.savedAt > PROKER_FILTER_TTL_MS) {
    renderProkerModal('all', 'all', '', 'timeline', 1, false, kategoriFallback);
    return;
  }
  renderProkerModal(f.filterBidang, f.filterStatus, f.searchQuery, f.activeTab, f.currentPage, false, f.activeKategori, f.filterTahun, f.showArchived, f.archiveOnly);
}

function prokerListForReport() {
  const year = prokerActiveYearFilter;
  return getProkerList().filter(p => {
    if (year !== 'all' && getProkerYear(p) !== String(year)) return false;
    // Terarsip tidak pernah ikut tercetak/export, meski sedang ditampilkan di layar
    if (p.is_archived) return false;
    return true;
  });
}
let prokerSelectedIds = new Set();

// Helper utilities for print/export formatting
function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function fmtRp(n) {
  return 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
}
function fmtPct(n) {
  return (Number(n) || 0).toFixed(1) + '%';
}

/* Reset database TANPA tombol UI — sengaja tersembunyi dari admin.
   Jalankan dari Console (F12) saat login superadmin:
     await window.resetDatabasePPG()
   Wajib ketik RESET. Session ikut terhapus → halaman reload ke login. */
if (typeof window !== 'undefined') {
  window.resetDatabasePPG = async () => {
    const isSuperUser = Boolean(currentUser && (currentUser.isSuperadmin || currentUser.tingkatan === 'daerah'));
    if (!isSuperUser) {
      console.warn('[resetDatabasePPG] Ditolak: hanya superadmin.');
      return false;
    }
    const typed = window.prompt('RESET DATABASE akan menghapus SEMUA data (lokal + Supabase) permanen.\nKetik RESET (huruf besar) untuk melanjutkan:');
    if (typed !== 'RESET') {
      console.log('[resetDatabasePPG] Dibatalkan.');
      return false;
    }
    const result = await resetDatabase();
    console.log('[resetDatabasePPG] Database dikosongkan.', result);
    window.location.reload();
    return result;
  };
}

export function setProkerHooks(hooks) {
  appHooks = { ...appHooks, ...hooks };
}

export const DAFTAR_BIDANG_PPG = [
  'Bendahara',
  'Sekretaris',
  'Kurikulum',
  'Tenaga Pendidik',
  'Penggalang Dana',
  'Sarana Prasarana',
  'KMM',
  'Seni dan Olahraga',
  'Kemandirian',
  'Keputrian',
  'BK',
  'Tahfidz'
];

export function getPpgBidangOrderIndex(name) {
  if (!name) return 99;
  const n = String(name).toLowerCase();
  if (n.includes('bendahara')) return 1;
  if (n.includes('sekretaris')) return 2;
  if (n.includes('kurikulum')) return 3;
  if (n.includes('tenaga pendidik') || n.includes('tendik') || n.includes('guru')) return 4;
  if (n.includes('penggalang dana') || n.includes('dana') || n.includes('penggalangan')) return 5;
  if (n.includes('sarana') || n.includes('prasarana') || n.includes('sarpras')) return 6;
  if (n.includes('kmm') || n.includes('muda mudi') || n.includes('muda-mudi')) return 7;
  if (n.includes('seni') || n.includes('olah raga') || n.includes('olahraga')) return 8;
  if (n.includes('kemandirian')) return 9;
  if (n.includes('keputrian')) return 10;
  if (n.includes('bk') || n.includes('bimbingan') || n.includes('konseling')) return 11;
  if (n.includes('tahfidz') || n.includes('tahfiz')) return 12;
  return 90;
}

export { DAFTAR_SUB_BIDANG_KMM };

// State aktif kategori tab: 'PPG' | 'KMM'
export let currentActiveKategori = 'PPG';

export function setCurrentActiveKategori(cat) {
  currentActiveKategori = cat === 'KMM' ? 'KMM' : 'PPG';
}

function confirmDuplicateProker(prokerItem) {
  const targetYear = getDuplicateTargetYear(prokerItem);
  showConfirmModal({
    title: 'Duplikat Program Kerja',
    message: `Salin "${prokerItem.kegiatan}" ke tahun ${targetYear} sebagai program baru? Status menjadi Direncanakan dan realisasi/LPJ dikosongkan. Program asal tidak berubah.`,
    icon: 'content_copy',
    iconBg: 'var(--blue-light, #dbeafe)',
    iconColor: 'var(--blue)',
    confirmText: `Ya, Duplikat ke ${targetYear}`,
    confirmBtnColor: 'var(--blue)',
    onConfirm: async () => {
      const res = duplicateProkerToYear(prokerItem.id, targetYear);
      if (res?.success === false) {
        showToast(res.message || 'Gagal menduplikat program kerja.', 'danger');
        return;
      }
      showToast(`Program kerja "${prokerItem.kegiatan}" berhasil diduplikat ke tahun ${targetYear}`, 'success');
      renderProkerModal('all', 'all', '', 'timeline', 1, false, prokerItem.kategori || currentActiveKategori, String(targetYear));
      renderInlineProkerWidget();
      appHooks.renderUserProfile();
    }
  });
}

// ── TABEL REKAPAN UMUM BIDANG KMM (9 DIVISI) SESUAI FORMAT RESMI EXCEL (GAMBAR 2) ──
export function generateKmmRekapanUmumTableHtml(kmmItems = []) {
  const SUB_BIDANG_MAP = [
    { key: 'Umum', label: 'UMUM' },
    { key: 'Sekretaris', label: 'SEKRETARIS' },
    { key: 'Bendahara', label: 'BENDAHARA' },
    { key: 'Keilmuan', label: 'SIE KEILMUAN' },
    { key: 'Kemandirian', label: 'KEMANDIRIAN' },
    { key: 'Keputrian', label: 'SIE KEPUTRIAN' },
    { key: 'Olahraga', label: 'SIE OLAHRAGA' },
    { key: 'Kemahasiswaan', label: 'KEMAHASISWAAN' },
    { key: 'Taman Media', label: 'TAMAN MEDIA' }
  ];

  let totalKmmEst = 0;

  const rows = SUB_BIDANG_MAP.map((item, idx) => {
    const matchingProker = kmmItems.filter(p => {
      const sub = (p.subBidang || '').toLowerCase();
      const pj = (p.penanggungJawab || '').toLowerCase();
      const k = item.key.toLowerCase();
      return sub === k || pj.includes(k);
    });

    const estSum = matchingProker.reduce((sum, p) => sum + (Number(p.estBiaya) || 0), 0);
    totalKmmEst += estSum;

    const formattedEst = estSum > 0 ? `Rp ${estSum.toLocaleString('id-ID')}` : 'Rp -';

    // Rincian Biaya: Terlampir with rowspan=9 on the first row
    const rincianCell = (idx === 0)
      ? `<td rowspan="9" style="text-align:center;vertical-align:middle;padding:10px 6px;border:1px solid #94a3b8;font-weight:bold;color:#0b386b;font-size:12px;letter-spacing:0.3px;">Terlampir</td>`
      : '';

    return `
      <tr style="height:26px;">
        <td style="text-align:center;padding:5px 4px;border:1px solid #cbd5e1;font-weight:bold;font-size:11px;">${idx + 1}</td>
        <td style="padding:5px 8px;border:1px solid #cbd5e1;font-weight:bold;font-size:11px;letter-spacing:0.3px;">${item.label}</td>
        <td style="border:1px solid #cbd5e1;width:80px;"></td>
        <td style="border:1px solid #cbd5e1;width:110px;"></td>
        <td style="border:1px solid #cbd5e1;width:140px;"></td>
        ${rincianCell}
        <td style="text-align:right;padding:5px 8px;border:1px solid #cbd5e1;font-weight:bold;font-size:11px;white-space:nowrap;color:#0e7039;">
          ${formattedEst}
        </td>
        <td style="text-align:center;padding:5px 6px;border:1px solid #cbd5e1;font-size:11px;font-weight:600;">Daerah</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="kmm-rekapan-section" style="margin-bottom:20px;">
      <table style="width:100%;border-collapse:collapse;font-size:10.5px;border:1.5px solid #94a3b8;margin-top:6px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="width:35px;text-align:center;border:1px solid #94a3b8;padding:6px 4px;font-weight:800;font-size:9.5px;color:#334155;">NO</th>
            <th style="min-width:180px;text-align:center;border:1px solid #94a3b8;padding:6px 8px;font-weight:800;font-size:9.5px;color:#334155;">KEGIATAN</th>
            <th style="width:80px;text-align:center;border:1px solid #94a3b8;padding:6px 4px;font-weight:800;font-size:9.5px;color:#334155;">WAKTU</th>
            <th style="width:110px;text-align:center;border:1px solid #94a3b8;padding:6px 4px;font-weight:800;font-size:9.5px;color:#334155;">SASARAN/<br/>PESERTA</th>
            <th style="width:140px;text-align:center;border:1px solid #94a3b8;padding:6px 4px;font-weight:800;font-size:9.5px;color:#334155;">TUJUAN KEGIATAN</th>
            <th style="width:110px;text-align:center;border:1px solid #94a3b8;padding:6px 4px;font-weight:800;font-size:9.5px;color:#334155;">RINCIAN BIAYA</th>
            <th style="width:125px;text-align:center;border:1px solid #94a3b8;padding:6px 8px;font-weight:800;font-size:9.5px;color:#334155;">EST. BIAYA</th>
            <th style="width:100px;text-align:center;border:1px solid #94a3b8;padding:6px 6px;font-weight:800;font-size:9.5px;color:#334155;">TEMPAT<br/>PELAKSANAAN</th>
          </tr>
          <tr style="background:#cfe2f3;color:#0b386b;">
            <td colspan="8" style="padding:7px 10px;border:1px solid #94a3b8;font-weight:900;font-size:12px;letter-spacing:0.5px;color:#0b386b;">
              G. KEGIATAN MUDA MUDI (${prokerActiveYearFilter})
            </td>
          </tr>
        </thead>
        <tbody>
          ${rows}
          <tr style="background:#f8fafc;font-weight:bold;border-top:1.5px solid #64748b;border-bottom:1.5px solid #64748b;height:28px;">
            <td colspan="6" style="text-align:right;padding:6px 8px;border:1px solid #94a3b8;font-weight:900;font-size:11px;letter-spacing:0.5px;color:#1e293b;">
              SUB TOTAL
            </td>
            <td style="text-align:right;padding:6px 8px;border:1px solid #94a3b8;font-weight:900;font-size:11.5px;white-space:nowrap;color:#0e7039;">
              Rp ${totalKmmEst.toLocaleString('id-ID')}
            </td>
            <td style="border:1px solid #94a3b8;"></td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

function generatePrintRows(items, isKmm) {
  const grouped = items.reduce((acc, curr) => {
    let pic = isKmm
      ? (curr.subBidang ? `DIVISI ${curr.subBidang.toUpperCase()}` : (curr.penanggungJawab || 'DIVISI UMUM'))
      : (curr.penanggungJawab || 'Tanpa Bidang');
    if (!acc[pic]) acc[pic] = [];
    acc[pic].push(curr);
    return acc;
  }, {});

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let letterIdx = 0;
  let rowsHtml = '';
  let catTotalEst = 0;
  let catTotalReal = 0;

  const sortedKeys = isKmm
    ? Object.keys(grouped).sort((a, b) => {
      const idxA = DAFTAR_SUB_BIDANG_KMM.findIndex(sb => a.includes(sb.toUpperCase()));
      const idxB = DAFTAR_SUB_BIDANG_KMM.findIndex(sb => b.includes(sb.toUpperCase()));
      return (idxA !== -1 ? idxA : 99) - (idxB !== -1 ? idxB : 99);
    })
    : Object.keys(grouped).sort((a, b) => {
      const orderA = getPpgBidangOrderIndex(a);
      const orderB = getPpgBidangOrderIndex(b);
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b);
    });

  sortedKeys.forEach(pic => {
    const letter = alphabet[letterIdx % alphabet.length] || '';
    letterIdx++;
    let subtotalEst = 0;
    let subtotalReal = 0;

    rowsHtml += `
      <tr style="background:#cfe2f3;">
        <td style="text-align:center;padding:7px 5px;border:1px solid #94a3b8;font-weight:900;font-size:12px;color:#0b386b;">${letter}.</td>
        <td colspan="10" style="padding:7px 8px;border:1px solid #94a3b8;font-weight:900;font-size:12px;color:#0b386b;letter-spacing:0.5px;">
          ${pic.toUpperCase()}
        </td>
      </tr>
    `;

    grouped[pic].forEach((p, idx) => {
      const isTerlaksana = p.realisasiStatus === 'terlaksana';
      const est = p.estBiaya || 0;
      const real = p.realisasiBiaya || 0;
      subtotalEst += est;
      subtotalReal += real;
      catTotalEst += est;
      catTotalReal += real;

      const estText = est > 0 ? `Rp ${est.toLocaleString('id-ID')}` : 'Rp -';
      const realText = real > 0 ? `Rp ${real.toLocaleString('id-ID')}` : (isTerlaksana ? 'Rp -' : '');

      rowsHtml += `
        <tr>
          <td style="text-align:center;padding:6px 4px;border:1px solid #cbd5e1;font-weight:bold;font-size:11px;">${p.no || (idx + 1)}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;font-size:11px;font-weight:600;">${p.kegiatan}</td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;font-size:10.5px;white-space:nowrap;">${p.waktu || ''}</td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;font-size:10.5px;">${p.sasaran || ''}</td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;font-size:10.5px;line-height:1.3;">${p.tujuan || ''}</td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;font-size:10px;font-style:italic;line-height:1.3;">${p.rincianBiaya || '-'}</td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;text-align:right;font-size:11px;font-weight:bold;color:#0e7039;white-space:nowrap;">${estText}</td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;font-size:10.5px;">${p.tempat || ''}</td>
          <td style="padding:6px 4px;border:1px solid #cbd5e1;text-align:center;">
            <span style="display:inline-block;padding:3px 8px;border-radius:12px;font-size:9.5px;font-weight:bold;color:#ffffff;background:${isTerlaksana ? '#0e7039' : '#991b1b'};white-space:nowrap;">
              ${isTerlaksana ? 'Terlaksana' : 'Belum Terlaksana'}
            </span>
          </td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;font-size:10px;line-height:1.3;">${p.deskripsiRealisasi || ''}</td>
          <td style="padding:6px 6px;border:1px solid #cbd5e1;text-align:right;font-size:11px;font-weight:bold;color:#1e40af;white-space:nowrap;">${realText}</td>
        </tr>
      `;
    });

    rowsHtml += `
      <tr style="background:#f8fafc;font-weight:bold;border-top:1.5px solid #64748b;border-bottom:1.5px solid #64748b;">
        <td colspan="6" style="text-align:right;padding:6px 8px;border:1px solid #cbd5e1;font-size:10.5px;font-weight:900;">
          SUB TOTAL ${pic.toUpperCase()}
        </td>
        <td style="text-align:right;padding:6px 6px;border:1px solid #cbd5e1;font-size:11px;font-weight:900;color:#0e7039;white-space:nowrap;">
          Rp ${subtotalEst.toLocaleString('id-ID')}
        </td>
        <td colspan="3" style="border:1px solid #cbd5e1;"></td>
        <td style="text-align:right;padding:6px 6px;border:1px solid #cbd5e1;font-size:11px;font-weight:900;color:#1e40af;white-space:nowrap;">
          Rp ${subtotalReal.toLocaleString('id-ID')}
        </td>
      </tr>
    `;
  });

  return { rowsHtml, catTotalEst, catTotalReal };
}

export async function printProkerTable(kategori = currentActiveKategori) {
  const isKmm = (kategori || currentActiveKategori) === 'KMM';
  const allProker = prokerListForReport();
  const prokerList = allProker.filter(p => isKmm ? p.kategori === 'KMM' : (p.kategori || 'PPG') === 'PPG');
  const kmmList = allProker.filter(p => p.kategori === 'KMM');
  const stats = getProkerStats(isKmm ? 'KMM' : 'PPG', { tahun: prokerActiveYearFilter, includeArchived: false });
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  const { rowsHtml, catTotalEst, catTotalReal } = generatePrintRows(prokerList, isKmm);
  const kmmTotalEst = kmmList.reduce((sum, p) => sum + (Number(p.estBiaya) || 0), 0);
  const rekapanUmumHtml = generateKmmRekapanUmumTableHtml(kmmList);

  const titleText = isKmm
    ? 'PROGRAM KERJA & LAPORAN REALISASI ANGGARAN BIDANG KEGIATAN MUDA-MUDI (KMM)'
    : 'PROGRAM KERJA & LAPORAN REALISASI ANGGARAN PPG SOLO SELATAN';
  const subtitleText = isKmm
    ? `9 Sub-Bidang / Divisi Resmi KMM &bull; Tahun Anggaran ${prokerActiveYearFilter} &bull; Format Resmi LPJ`
    : `Bidang-Bidang Pengurus Daerah &bull; Tahun Anggaran ${prokerActiveYearFilter} &bull; Format Resmi LPJ`;
  const totalLabel = isKmm ? 'TOTAL KESELURUHAN BIDANG KMM' : 'SUB TOTAL PROGRAM BIDANG PPG';

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>${titleText} ${prokerActiveYearFilter}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 16px; color:#1e293b; }
        h2 { margin: 0 0 2px 0; color: #0b386b; font-size: 16px; font-weight: 800; }
        h3 { margin: 16px 0 6px 0; color: #0b386b; font-size: 13px; font-weight: 800; border-bottom: 1.5px solid #94a3b8; padding-bottom: 4px; }
        p { margin: 2px 0 12px 0; font-size: 11px; color:#64748b; }
        table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 10px; }
        th { background: #f1f5f9; padding: 7px 5px; border:1px solid #94a3b8; text-align: left; font-size: 9.5px; font-weight: 800; color:#334155; }
        .summary-box { display: flex; gap: 16px; font-size: 11px; padding: 8px 12px; background:#f8fafc; border:1px solid #cbd5e1; border-radius: 6px; margin-bottom: 10px; flex-wrap: wrap; }
        @media print {
          button { display: none; }
          body { margin: 8px; }
          @page { size: landscape; margin: 8mm; }
          .page-break { page-break-before: always; }
        }
      </style>
    </head>
    <body>
      <h2>${titleText}</h2>
      <p>${subtitleText} &bull; Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</p>
      <div class="summary-box">
        <div><strong>Total Program ${isKmm ? 'KMM' : 'PPG'}:</strong> ${stats.total} Prog</div>
        <div><strong>Est. Anggaran (RAB):</strong> Rp ${stats.totalAnggaran.toLocaleString('id-ID')}</div>
        ${!isKmm ? `<div><strong>Alokasi KMM (9 Divisi):</strong> Rp ${kmmTotalEst.toLocaleString('id-ID')}</div>` : ''}
        ${!isKmm ? `<div><strong>Total Konsolidasi:</strong> Rp ${(stats.totalAnggaran + kmmTotalEst).toLocaleString('id-ID')}</div>` : ''}
        <div><strong>Realisasi Dana:</strong> Rp ${stats.totalRealisasiDana.toLocaleString('id-ID')}</div>
        <div><strong>Penyerapan:</strong> ${stats.persenRealisasiDana}%</div>
        <div><strong>Ketercapaian:</strong> ${stats.totalTerlaksana} Terlaksana &bull; ${stats.totalBelumTerlaksana} Belum</div>
      </div>

      ${isKmm ? `
        <h3 style="margin:16px 0 6px 0; color:#0b386b; font-size:13.5px; font-weight:900;">I. REKAPAN UMUM BIDANG KEGIATAN MUDA MUDI (9 SUB-BIDANG)</h3>
        ${rekapanUmumHtml}
        <h3 style="margin:22px 0 6px 0; color:#0b386b; font-size:13px; font-weight:800;">II. LAMPIRAN: RINCIAN PROGRAM KERJA &amp; REALISASI LPJ KMM PER SUB-BIDANG</h3>
      ` : `
        <h3 style="margin:16px 0 6px 0; color:#0b386b; font-size:13px; font-weight:800;">BAGIAN I: PROGRAM KERJA BIDANG-BIDANG PENGURUS PPG DAERAH</h3>
      `}

      <table>
        <thead>
          <tr>
            <th style="width:25px;text-align:center;">NO</th>
            <th style="min-width:180px;">KEGIATAN</th>
            <th style="min-width:90px;">WAKTU</th>
            <th style="min-width:110px;">SASARAN/ PESERTA</th>
            <th style="min-width:150px;">TUJUAN KEGIATAN</th>
            <th style="min-width:140px;">RINCIAN BIAYA</th>
            <th style="min-width:95px;text-align:right;">EST. BIAYA</th>
            <th style="min-width:90px;">TEMPAT PELAKSANAAN</th>
            <th style="min-width:110px;text-align:center;">REALISASI PROKER<br/>(TERLAKSANA/BELUM)</th>
            <th style="min-width:140px;">DESKRIPSI REALISASI PROKER</th>
            <th style="min-width:95px;text-align:right;">REALISASI PENGGUNAAN</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr style="background:#cfe2f3;font-weight:900;border-top:2px solid #0b386b;border-bottom:2px solid #0b386b;">
            <td colspan="6" style="text-align:right;padding:8px 8px;border:1px solid #94a3b8;font-size:11.5px;color:#0b386b;">
              ${totalLabel}
            </td>
            <td style="text-align:right;padding:8px 6px;border:1px solid #94a3b8;font-size:12px;color:#0e7039;white-space:nowrap;">
              Rp ${catTotalEst.toLocaleString('id-ID')}
            </td>
            <td colspan="3" style="border:1px solid #94a3b8;"></td>
            <td style="text-align:right;padding:8px 6px;border:1px solid #94a3b8;font-size:12px;color:#1e40af;white-space:nowrap;">
              Rp ${catTotalReal.toLocaleString('id-ID')}
            </td>
          </tr>
        </tbody>
      </table>

      ${!isKmm ? `
        <div class="page-break"></div>
        <h3 style="margin:24px 0 6px 0; color:#0b386b; font-size:13.5px; font-weight:800; border-bottom:1.5px solid #94a3b8; padding-bottom:4px;">
          BAGIAN II: REKAPAN UMUM BIDANG KEGIATAN MUDA-MUDI (KMM - 9 DIVISI)
        </h3>
        <p style="margin:2px 0 8px 0; font-size:11px; color:#64748b;">
          Rekapan pagu alokasi anggaran 9 divisi KMM Daerah Solo Selatan tahun ${prokerActiveYearFilter} (Detail rincian lampiran program kerja terlampir pada dokumen pleno tersendiri).
        </p>
        ${rekapanUmumHtml}

        <div style="margin-top:16px; padding:10px 14px; background:#cfe2f3; border:2px solid #0b386b; border-radius:6px; display:flex; justify-content:space-between; align-items:center; font-weight:900; font-size:12px; color:#0b386b;">
          <span>TOTAL ESTIMASI ANGGARAN KONSOLIDASI DAERAH (PPG + 9 DIVISI KMM)</span>
          <span style="font-size:13.5px; color:#0e7039;">Rp ${(catTotalEst + kmmTotalEst).toLocaleString('id-ID')}</span>
        </div>
      ` : ''}

      <script>window.onload = function() { window.print(); };<\/script>
    </body>
    </html>
  `);
  printWindow.document.close();
}

export async function printProkerLpjTahunan(kategori = currentActiveKategori) {
  // Parameter kategori diabaikan: LPJ selalu gabungan, sama seperti versi publik.
  const allProker = prokerListForReport();
  const ppgList = allProker.filter(p => (p.kategori || 'PPG') === 'PPG');
  const kmmList = allProker.filter(p => p.kategori === 'KMM');
  const stats = getProkerStats('ALL', { tahun: prokerActiveYearFilter, includeArchived: false });

  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  // Kolom TARGET: label penyerapan dana terhadap RAB per bidang/divisi.
  const targetBadge = (estTotal, realTotal) => {
    const persen = estTotal > 0 ? Number(((realTotal / estTotal) * 100).toFixed(1)) : 0;
    const [label, cls] = estTotal <= 0
      ? (realTotal > 0 ? ['Di Atas Target RAB', 't-atas'] : ['Tanpa Anggaran', 't-tanpa'])
      : persen > 100 ? ['Di Atas Target RAB', 't-atas']
      : persen === 100 ? ['Sesuai Target RAB', 't-sesuai']
      : ['Di Bawah Target RAB', 't-bawah'];
    return `<span class="badge-status ${cls}">${label}</span>`;
  };

  // Builder rekapan per bidang/divisi. Di tab PPG, insertRow (LPJ KMM Global)
  // disisipkan sebagai baris tabel tepat sebelum Sarana Prasarana.
  const buildLpjRows = (list, asKmm, insertRow = null) => {
    const grouped = list.reduce((acc, curr) => {
      let bidang = asKmm
        ? (curr.subBidang ? `DIVISI ${curr.subBidang.toUpperCase()}` : (curr.penanggungJawab || 'DIVISI UMUM'))
        : (curr.penanggungJawab || 'Tanpa Bidang');
      if (!acc[bidang]) acc[bidang] = [];
      acc[bidang].push(curr);
      return acc;
    }, {});

    const sortedKeys = Object.keys(grouped).sort((a, b) => {
      const orderA = getPpgBidangOrderIndex(a);
      const orderB = getPpgBidangOrderIndex(b);
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b);
    });

    const rowHtmlFor = (no, label, count, estTotal, realTotal, highlight = false) => {
      const persen = estTotal > 0 ? Number(((realTotal / estTotal) * 100).toFixed(1)) : 0;
      return `
        <tr${highlight ? ' style="background:#f0f9ff;font-weight:bold;"' : ''}>
          <td class="ctr">${no}</td>
          <td>${escHtml(label)}</td>
          <td class="ctr">${count}</td>
          <td class="num">${fmtRp(estTotal)}</td>
          <td class="num">${fmtRp(realTotal)}</td>
          <td class="ctr">${fmtPct(persen)}</td>
          <td class="ctr">${targetBadge(estTotal, realTotal)}</td>
        </tr>
      `;
    };

    const rows = [];
    let inserted = false;
    const pushInsertRow = () => {
      rows.push(rowHtmlFor(rows.length + 1, 'KMM (Global)', insertRow.count, insertRow.est, insertRow.real, true));
      inserted = true;
    };
    sortedKeys.forEach((bidang) => {
      if (insertRow && !inserted && getPpgBidangOrderIndex(bidang) === 6) pushInsertRow();
      const items = grouped[bidang];
      const estTotal = items.reduce((a, p) => a + (Number(p.estBiaya) || 0), 0);
      const realTotal = items.reduce((a, p) => a + (Number(p.realisasiBiaya) || 0), 0);
      rows.push(rowHtmlFor(rows.length + 1, asKmm ? bidang.replace('DIVISI ', '') : bidang, items.length, estTotal, realTotal));
    });
    if (insertRow && !inserted) pushInsertRow();
    const html = rows.join('');

    const est = list.reduce((a, p) => a + (Number(p.estBiaya) || 0), 0);
    const real = list.reduce((a, p) => a + (Number(p.realisasiBiaya) || 0), 0);
    return { html, est, real, pct: est > 0 ? Number(((real / est) * 100).toFixed(1)) : 0 };
  };

  // Sama seperti LPJ publik: Bagian I = PPG + baris KMM (Global) sebelum Sarana
  // Prasarana; Bagian II = KMM per divisi. Dokumen 2 halaman (page break di antara).
  const kmmGlobal = (() => {
    if (!kmmList.length) return null;
    return {
      count: kmmList.length,
      est: kmmList.reduce((a, p) => a + (Number(p.estBiaya) || 0), 0),
      real: kmmList.reduce((a, p) => a + (Number(p.realisasiBiaya) || 0), 0)
    };
  })();

  const ppgPart = buildLpjRows(ppgList, false, kmmGlobal);
  const kmmPart = buildLpjRows(kmmList, true, null);
  const grandEst = ppgPart.est + (kmmGlobal ? kmmGlobal.est : 0);
  const grandReal = ppgPart.real + (kmmGlobal ? kmmGlobal.real : 0);
  const grandPct = grandEst > 0 ? Number(((grandReal / grandEst) * 100).toFixed(1)) : 0;
  const grandCount = allProker.length;
  const grandTerlaksana = stats.totalTerlaksana;
  const grandBelum = stats.totalBelumTerlaksana;
  const emptyRow = '<tr><td colspan="7" class="ctr">Tidak ada data program kerja pada tahun ini.</td></tr>';
  const lpjHead = '<thead><tr>' +
    '<th style="width:28px;text-align:center;">NO</th>' +
    '<th>KATEGORI / BIDANG</th>' +
    '<th class="ctr">JUMLAH PROGRAM</th>' +
    '<th class="num">EST. BIAYA (RP)</th>' +
    '<th class="num">REALISASI PENGGUNAAN (RP)</th>' +
    '<th class="ctr">%</th>' +
    '<th class="ctr">TARGET</th>' +
    '</tr></thead>';

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <title>LPJ Tahunan PPG Solo Selatan ${prokerActiveYearFilter}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 16px; color:#1e293b; }
        h2 { margin: 0 0 2px 0; color: #0b386b; font-size: 17px; font-weight: 900; }
        h3 { margin: 16px 0 6px 0; color: #1a56c4; font-size: 13px; font-weight: 800; border-bottom: 1.5px solid #94a3b8; padding-bottom: 4px; }
        p { margin: 2px 0 12px 0; font-size: 11px; color:#64748b; }
        table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 10px; }
        th { background: #f1f5f9; padding: 7px 5px; border:1px solid #94a3b8; text-align: left; font-size: 9.5px; font-weight: 800; color:#334155; }
        th.ctr, td.ctr { text-align:center; }
        th.num, td.num { text-align:right; font-variant-numeric: tabular-nums; }
        td { padding:6px 8px; border:1px solid #cbd5e1; font-size:10.5px; vertical-align:top; }
        .summary-box { display:flex; gap:16px; font-size:11px; padding:8px 12px; background:#f0f9ff; border:1.5px solid #bae6fd; border-radius:6px; margin-bottom:14px; flex-wrap:wrap; }
        .summary-box div { white-space:nowrap; }
        .badge-status { display:inline-block; padding:3px 8px; border-radius:12px; font-size:9px; font-weight:bold; color:#fff; }
        .badge-status.t-atas { background:#991b1b; } .badge-status.t-sesuai { background:#0e7039; }
        .badge-status.t-bawah { background:#b45309; } .badge-status.t-tanpa { background:#64748b; }
        @media print { button { display:none; } body { margin:8px; } @page { size:landscape; margin:8mm; } .page-break { page-break-before: always; } }
      </style>
    </head>
    <body>
      <h2>LAPORAN PERTANGGUNGJAWABAN (LPJ) TAHUNAN</h2>
      <p>PPG Solo Selatan &bull; Tahun Anggaran ${prokerActiveYearFilter} &bull; Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</p>
      <div class="summary-box">
        <div><strong>Total Program:</strong> ${grandCount} Prog</div>
        <div><strong>Est. Anggaran (RAB):</strong> Rp ${grandEst.toLocaleString('id-ID')}</div>
        <div><strong>Realisasi Dana:</strong> Rp ${grandReal.toLocaleString('id-ID')}</div>
        <div><strong>Penyerapan:</strong> ${fmtPct(grandPct)}%</div>
        <div><strong>Terlaksana:</strong> ${grandTerlaksana} &bull; <strong>Belum:</strong> ${grandBelum}</div>
      </div>
      <h3>BAGIAN I: REKAPAN BIDANG-BIDANG PENGURUS PPG DAERAH</h3>
      <table>
        ${lpjHead}
        <tbody>${ppgPart.html || emptyRow}</tbody>
        <tfoot><tr class="subtotal">
          <td colspan="3" style="text-align:right;">TOTAL KESELURUHAN${kmmGlobal ? ' (PPG + KMM GLOBAL)' : ''}</td>
          <td class="num">${fmtRp(grandEst)}</td>
          <td class="num">${fmtRp(grandReal)}</td>
          <td class="ctr">${fmtPct(grandPct)}%</td>
          <td class="ctr">${targetBadge(grandEst, grandReal)}</td>
        </tr></tfoot>
      </table>

      <div class="page-break"></div>
      <h3>BAGIAN II: REKAPAN BIDANG KEGIATAN MUDA-MUDI (KMM)</h3>
      <table>
        ${lpjHead}
        <tbody>${kmmPart.html || emptyRow}</tbody>
        <tfoot><tr class="subtotal">
          <td colspan="3" style="text-align:right;">TOTAL KESELURUHAN BIDANG KMM</td>
          <td class="num">${fmtRp(kmmPart.est)}</td>
          <td class="num">${fmtRp(kmmPart.real)}</td>
          <td class="ctr">${fmtPct(kmmPart.pct)}%</td>
          <td class="ctr">${targetBadge(kmmPart.est, kmmPart.real)}</td>
        </tr></tfoot>
      </table>
      <p style="margin-top:12px; font-size:10.5px; color:#64748b;">Catatan: Versi publik LPJ hanya memuat rekap per bidang/divisi. Rincian per kegiatan tersedia pada Buku Pleno Lengkap.</p>
      <script>window.onload = function() { window.print(); };<\/script>
    </body>
    </html>
  `);
  printWindow.document.close();
}

export async function printProkerBukuPlenoLengkap() {
  const allProker = prokerListForReport();
  const ppgList = allProker.filter(p => (p.kategori || 'PPG') === 'PPG');
  const kmmList = allProker.filter(p => p.kategori === 'KMM');
  const statsConsolidated = getProkerStats('ALL', { tahun: prokerActiveYearFilter, includeArchived: false });

  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  const ppgSection = generatePrintRows(ppgList, false);
  const kmmSection = generatePrintRows(kmmList, true);

  const grandEst = ppgSection.catTotalEst + kmmSection.catTotalEst;
  const grandReal = ppgSection.catTotalReal + kmmSection.catTotalReal;

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Buku Pleno Lengkap Program Kerja & LPJ PPG Solo Selatan ${prokerActiveYearFilter}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 16px; color:#1e293b; }
        h2 { margin: 0 0 2px 0; color: #0b386b; font-size: 17px; font-weight: 900; }
        h3 { margin: 20px 0 6px 0; color: #1e40af; font-size: 13.5px; font-weight: 800; border-bottom: 2px solid #93c5fd; padding-bottom: 4px; }
        p { margin: 2px 0 12px 0; font-size: 11px; color:#64748b; }
        table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 8px; margin-bottom: 16px; }
        th { background: #f1f5f9; padding: 7px 5px; border:1px solid #94a3b8; text-align: left; font-size: 9.5px; font-weight: 800; color:#334155; }
        .summary-box { display: flex; gap: 16px; font-size: 11px; padding: 8px 12px; background:#f0f9ff; border:1.5px solid #bae6fd; border-radius: 6px; margin-bottom: 14px; flex-wrap: wrap; }
        @media print {
          button { display: none; }
          body { margin: 8px; }
          @page { size: landscape; margin: 8mm; }
          .page-break { page-break-before: always; }
        }
      </style>
    </head>
    <body>
      <h2>BUKU PLENO GABUNGAN: PROGRAM KERJA &amp; LAPORAN REALISASI DANA (LPJ)</h2>
      <p>PENGURUS DAERAH PPG SOLO SELATAN &amp; BIDANG KEGIATAN MUDA-MUDI (KMM) &bull; TAHUN ANGGARAN ${prokerActiveYearFilter} &bull; Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</p>

      <div class="summary-box">
        <div><strong>Total Program Se-Daerah:</strong> ${allProker.length} Program (${ppgList.length} PPG + ${kmmList.length} KMM)</div>
        <div><strong>Total Anggaran RAB Konsolidasi:</strong> Rp ${grandEst.toLocaleString('id-ID')}</div>
        <div><strong>Total Realisasi Dana LPJ:</strong> Rp ${grandReal.toLocaleString('id-ID')}</div>
        <div><strong>Rasio Penyerapan:</strong> ${statsConsolidated.persenRealisasiDana}%</div>
        <div><strong>Ketercapaian:</strong> ${statsConsolidated.totalTerlaksana} Terlaksana &bull; ${statsConsolidated.totalBelumTerlaksana} Belum</div>
      </div>

      <h3>BAGIAN I: PROGRAM KERJA BIDANG-BIDANG PENGURUS PPG DAERAH</h3>
      <table>
        <thead>
          <tr>
            <th style="width:25px;text-align:center;">NO</th>
            <th style="min-width:180px;">KEGIATAN</th>
            <th style="min-width:90px;">WAKTU</th>
            <th style="min-width:110px;">SASARAN/ PESERTA</th>
            <th style="min-width:150px;">TUJUAN KEGIATAN</th>
            <th style="min-width:140px;">RINCIAN BIAYA</th>
            <th style="min-width:95px;text-align:right;">EST. BIAYA</th>
            <th style="min-width:90px;">TEMPAT PELAKSANAAN</th>
            <th style="min-width:110px;text-align:center;">REALISASI PROKER<br/>(TERLAKSANA/BELUM)</th>
            <th style="min-width:140px;">DESKRIPSI REALISASI PROKER</th>
            <th style="min-width:95px;text-align:right;">REALISASI PENGGUNAAN</th>
          </tr>
        </thead>
        <tbody>
          ${ppgSection.rowsHtml}
          <tr style="background:#e2e8f0;font-weight:900;">
            <td colspan="6" style="text-align:right;padding:8px;border:1px solid #94a3b8;font-size:11px;color:#1e293b;">
              SUB TOTAL BAGIAN I (BIDANG PPG)
            </td>
            <td style="text-align:right;padding:8px 6px;border:1px solid #94a3b8;font-size:11.5px;color:#0e7039;white-space:nowrap;">
              Rp ${ppgSection.catTotalEst.toLocaleString('id-ID')}
            </td>
            <td colspan="3" style="border:1px solid #94a3b8;"></td>
            <td style="text-align:right;padding:8px 6px;border:1px solid #94a3b8;font-size:11.5px;color:#1e40af;white-space:nowrap;">
              Rp ${ppgSection.catTotalReal.toLocaleString('id-ID')}
            </td>
          </tr>
        </tbody>
      </table>

      <div class="page-break"></div>

      <h3>BAGIAN II: PROGRAM KERJA 9 DIVISI BIDANG KEGIATAN MUDA-MUDI (KMM)</h3>
      <h4 style="margin:12px 0 6px 0; color:#0b386b; font-size:12.5px; font-weight:800;">A. REKAPAN UMUM BIDANG KMM (9 DIVISI)</h4>
      ${generateKmmRekapanUmumTableHtml(kmmList)}

      <h4 style="margin:20px 0 6px 0; color:#0b386b; font-size:12.5px; font-weight:800;">B. LAMPIRAN: RINCIAN PROGRAM KERJA &amp; REALISASI LPJ KMM PER SUB-BIDANG</h4>
      <table>
        <thead>
          <tr>
            <th style="width:25px;text-align:center;">NO</th>
            <th style="min-width:180px;">KEGIATAN</th>
            <th style="min-width:90px;">WAKTU</th>
            <th style="min-width:110px;">SASARAN/ PESERTA</th>
            <th style="min-width:150px;">TUJUAN KEGIATAN</th>
            <th style="min-width:140px;">RINCIAN BIAYA</th>
            <th style="min-width:95px;text-align:right;">EST. BIAYA</th>
            <th style="min-width:90px;">TEMPAT PELAKSANAAN</th>
            <th style="min-width:110px;text-align:center;">REALISASI PROKER<br/>(TERLAKSANA/BELUM)</th>
            <th style="min-width:140px;">DESKRIPSI REALISASI PROKER</th>
            <th style="min-width:95px;text-align:right;">REALISASI PENGGUNAAN</th>
          </tr>
        </thead>
        <tbody>
          ${kmmSection.rowsHtml}
          <tr style="background:#fce7f3;font-weight:900;">
            <td colspan="6" style="text-align:right;padding:8px;border:1px solid #f472b6;font-size:11px;color:#831843;">
              SUB TOTAL BAGIAN II (9 DIVISI KMM)
            </td>
            <td style="text-align:right;padding:8px 6px;border:1px solid #f472b6;font-size:11.5px;color:#0e7039;white-space:nowrap;">
              Rp ${kmmSection.catTotalEst.toLocaleString('id-ID')}
            </td>
            <td colspan="3" style="border:1px solid #f472b6;"></td>
            <td style="text-align:right;padding:8px 6px;border:1px solid #f472b6;font-size:11.5px;color:#1e40af;white-space:nowrap;">
              Rp ${kmmSection.catTotalReal.toLocaleString('id-ID')}
            </td>
          </tr>
          <tr style="background:#cfe2f3;font-weight:900;border-top:2.5px solid #0b386b;border-bottom:2.5px solid #0b386b;">
            <td colspan="6" style="text-align:right;padding:9px;border:1.5px solid #0b386b;font-size:12px;color:#0b386b;">
              GRAND TOTAL KONSOLIDASI DAERAH (PPG + KMM)
            </td>
            <td style="text-align:right;padding:9px 6px;border:1.5px solid #0b386b;font-size:12.5px;color:#0e7039;white-space:nowrap;">
              Rp ${grandEst.toLocaleString('id-ID')}
            </td>
            <td colspan="3" style="border:1.5px solid #0b386b;"></td>
            <td style="text-align:right;padding:9px 6px;border:1.5px solid #0b386b;font-size:12.5px;color:#1e40af;white-space:nowrap;">
              Rp ${grandReal.toLocaleString('id-ID')}
            </td>
          </tr>
        </tbody>
      </table>
      <script>window.onload = function() { window.print(); };<\/script>
    </body>
    </html>
  `);
  printWindow.document.close();
}

export function formatDateRange(startDateStr, endDateStr) {
  if (!startDateStr && !endDateStr) return '';
  const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  if (startDateStr && !endDateStr) {
    const s = new Date(startDateStr);
    return `${s.getDate()} ${monthNames[s.getMonth()]} ${s.getFullYear()}`;
  }

  if (!startDateStr && endDateStr) {
    const e = new Date(endDateStr);
    return `${e.getDate()} ${monthNames[e.getMonth()]} ${e.getFullYear()}`;
  }

  const s = new Date(startDateStr);
  const e = new Date(endDateStr);

  const isSameDay = s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth() && s.getDate() === e.getDate();
  if (isSameDay) {
    return `${s.getDate()} ${monthNames[s.getMonth()]} ${s.getFullYear()}`;
  }

  const isSameMonthAndYear = s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth();
  if (isSameMonthAndYear) {
    const lastDayOfMonth = new Date(s.getFullYear(), s.getMonth() + 1, 0).getDate();
    if (s.getDate() === 1 && e.getDate() === lastDayOfMonth) {
      return `${monthNames[s.getMonth()]} ${s.getFullYear()}`;
    }
    return `${s.getDate()} – ${e.getDate()} ${monthNames[s.getMonth()]} ${s.getFullYear()}`;
  }

  const isSameYear = s.getFullYear() === e.getFullYear();
  if (isSameYear) {
    return `${s.getDate()} ${monthNames[s.getMonth()]} – ${e.getDate()} ${monthNames[e.getMonth()]} ${s.getFullYear()}`;
  }

  return `${s.getDate()} ${monthNames[s.getMonth()]} ${s.getFullYear()} – ${e.getDate()} ${monthNames[e.getMonth()]} ${e.getFullYear()}`;
}

let prokerModalPageSize = 10;

export function toggleProkerFilterDrawer(open) {
  const desktopDrawer = document.getElementById('filterProkerDesktopDrawer');
  const mobileSheet = document.getElementById('filterProkerMobileBottomSheet');
  const backdrop = document.getElementById('filterProkerOverlayBackdrop');
  if (desktopDrawer) desktopDrawer.classList.toggle('active', open);
  if (mobileSheet) mobileSheet.classList.toggle('active', open);
  if (backdrop) backdrop.classList.toggle('active', open);
  if (open) {
    document.body.classList.add('filter-drawer-open');
  } else {
    document.body.classList.remove('filter-drawer-open');
  }
}

/**
 * Konten Form Filter Proker (Accordion Kategori, Tahun, Status, Bidang)
 */
function buildProkerDrawerContentHtml(prefix, filterTahun, filterStatus, filterBidang, activeKategori, availableYears) {
  const isKmm = activeKategori === 'KMM';
  const bidangList = isKmm ? DAFTAR_SUB_BIDANG_KMM : DAFTAR_BIDANG_PPG;

  return `
    <div class="p-4 space-y-4 text-xs">
      <!-- 1. KATEGORI PROGRAM KERJA -->
      <div class="filter-accordion-item open" id="accordionProkerKategori_${prefix}">
        <button type="button" class="filter-accordion-header" data-toggle-accordion>
          <span class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[18px] text-blue-600 dark:text-blue-400">category</span>
            <span>1. Kategori Program Kerja</span>
          </span>
          <span class="material-symbols-outlined text-[18px] text-slate-400 arrow-icon">expand_more</span>
        </button>
        <div class="filter-accordion-content space-y-2">
          <label class="flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${!isKmm ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/30 font-bold' : 'border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800'}">
            <div class="flex items-center gap-2.5">
              <input type="radio" name="prokerKategoriRadio_${prefix}" value="PPG" ${!isKmm ? 'checked' : ''} class="w-4 h-4 text-blue-600 cursor-pointer" />
              <div>
                <div class="font-bold text-slate-800 dark:text-white">Program Kerja PPG</div>
                <div class="text-[10.5px] text-slate-500 dark:text-slate-400">12 Bidang PPG Solo Selatan</div>
              </div>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">PPG</span>
          </label>

          <label class="flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${isKmm ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/30 font-bold' : 'border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800'}">
            <div class="flex items-center gap-2.5">
              <input type="radio" name="prokerKategoriRadio_${prefix}" value="KMM" ${isKmm ? 'checked' : ''} class="w-4 h-4 text-blue-600 cursor-pointer" />
              <div>
                <div class="font-bold text-slate-800 dark:text-white">Bidang KMM (Muda-Mudi)</div>
                <div class="text-[10.5px] text-slate-500 dark:text-slate-400">9 Divisi Komunitas Muda-Mudi</div>
              </div>
            </div>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200">KMM</span>
          </label>
        </div>
      </div>

      <!-- 2. TAHUN PELAKSANAAN -->
      <div class="filter-accordion-item open" id="accordionProkerTahun_${prefix}">
        <button type="button" class="filter-accordion-header" data-toggle-accordion>
          <span class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[18px] text-amber-600 dark:text-amber-400">calendar_today</span>
            <span>2. Tahun Pelaksanaan</span>
          </span>
          <span class="material-symbols-outlined text-[18px] text-slate-400 arrow-icon">expand_more</span>
        </button>
        <div class="filter-accordion-content">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" class="filter-radio-pill ${filterTahun === 'all' ? 'selected' : ''}" data-proker-tahun="all">Semua Tahun</button>
            ${availableYears.map(y => `
              <button type="button" class="filter-radio-pill ${String(filterTahun) === String(y) ? 'selected' : ''}" data-proker-tahun="${y}">Tahun ${y}</button>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- 3. STATUS PROGRAM KERJA -->
      <div class="filter-accordion-item open" id="accordionProkerStatus_${prefix}">
        <button type="button" class="filter-accordion-header" data-toggle-accordion>
          <span class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[18px] text-emerald-600 dark:text-emerald-400">flag</span>
            <span>3. Status Program Kerja</span>
          </span>
          <span class="material-symbols-outlined text-[18px] text-slate-400 arrow-icon">expand_more</span>
        </button>
        <div class="filter-accordion-content">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" class="filter-radio-pill ${filterStatus === 'all' ? 'selected' : ''}" data-proker-status="all">Semua Status</button>
            <button type="button" class="filter-radio-pill ${filterStatus === 'ongoing' ? 'selected' : ''}" data-proker-status="ongoing">Sedang Berlangsung</button>
            <button type="button" class="filter-radio-pill ${filterStatus === 'upcoming' ? 'selected' : ''}" data-proker-status="upcoming">Akan Datang</button>
            <button type="button" class="filter-radio-pill ${filterStatus === 'planned' ? 'selected' : ''}" data-proker-status="planned">Direncanakan</button>
            <button type="button" class="filter-radio-pill ${filterStatus === 'done' ? 'selected' : ''}" data-proker-status="done">Selesai</button>
            <button type="button" class="filter-radio-pill ${filterStatus === 'terlaksana' ? 'selected' : ''}" data-proker-status="terlaksana">Terlaksana (LPJ)</button>
            <button type="button" class="filter-radio-pill ${filterStatus === 'belum_terlaksana' ? 'selected' : ''}" data-proker-status="belum_terlaksana">Belum Terlaksana</button>
          </div>
        </div>
      </div>

      <!-- 4. BIDANG / PENANGGUNG JAWAB -->
      <div class="filter-accordion-item open" id="accordionProkerBidang_${prefix}">
        <button type="button" class="filter-accordion-header" data-toggle-accordion>
          <span class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[18px] text-purple-600 dark:text-purple-400">group_work</span>
            <span>4. ${isKmm ? 'Divisi KMM' : 'Bidang PPG'}</span>
          </span>
          <span class="material-symbols-outlined text-[18px] text-slate-400 arrow-icon">expand_more</span>
        </button>
        <div class="filter-accordion-content space-y-2">
          <div class="p-field">
            <div class="p-field__box p-field__select-wrapper">
              <label class="p-field__float-label" for="selectProkerDrawerBidang_${prefix}">${isKmm ? 'Divisi KMM' : 'Bidang PPG'}</label>
              <select id="selectProkerDrawerBidang_${prefix}" class="p-field__select">
                <option value="all" ${filterBidang === 'all' ? 'selected' : ''}>-- Semua ${isKmm ? 'Divisi KMM' : 'Bidang PPG'} --</option>
                ${bidangList.map(b => `
                  <option value="${b}" ${filterBidang === b ? 'selected' : ''}>${isKmm ? 'Divisi ' : 'Bidang '}${b}</option>
                `).join('')}
              </select>
              <span class="p-field__select-arrow material-symbols-outlined">expand_more</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

let _rabOpenedFromInlineModal = false;

function renderRabComparisonModal(tahun1, tahun2, fromInlineModal = false) {
  _rabOpenedFromInlineModal = !!fromInlineModal;
  const baseYear = prokerActiveYearFilter !== 'all' && /^\d{4}$/.test(prokerActiveYearFilter)
    ? parseInt(prokerActiveYearFilter, 10)
    : new Date().getFullYear();
  const th2 = Number.isFinite(tahun2) ? tahun2 : baseYear;
  const th1 = Number.isFinite(tahun1) ? tahun1 : baseYear - 1;
  const isKmm = currentActiveKategori === 'KMM';

  const active = getProkerList().filter(p => !p.is_archived);
  const sumYear = (items, year) => items.filter(p => getProkerYear(p) === String(year)).reduce((a, p) => a + (Number(p.estBiaya) || 0), 0);
  const ppgItems = active.filter(p => (p.kategori || 'PPG') === 'PPG');
  const kmmItems = active.filter(p => p.kategori === 'KMM');

  const sumPpgByOrder = (year) => {
    const m = new Map();
    ppgItems.filter(p => getProkerYear(p) === String(year)).forEach(p => {
      const idx = getPpgBidangOrderIndex(p.penanggungJawab || '');
      m.set(idx, (m.get(idx) || 0) + (Number(p.estBiaya) || 0));
    });
    return m;
  };
  const pp1 = sumPpgByOrder(th1);
  const pp2 = sumPpgByOrder(th2);
  const kmmGlobalOf = (year, ppMap) => sumYear(kmmItems, year) + (ppMap.get(7) || 0);

  const rows = [];
  if (isKmm) {
    DAFTAR_SUB_BIDANG_KMM.forEach(sub => {
      const sumSub = (year) => kmmItems.filter(p => getProkerYear(p) === String(year)).filter(p => {
        const sb = (p.subBidang || '').toLowerCase();
        const pj = (p.penanggungJawab || '').toLowerCase();
        const k = sub.toLowerCase();
        return sb === k || pj.includes(k);
      }).reduce((a, p) => a + (Number(p.estBiaya) || 0), 0);
      rows.push({ nama: `Divisi ${sub}`, r1: sumSub(th1), r2: sumSub(th2) });
    });
  } else {
    DAFTAR_BIDANG_PPG.forEach(bidang => {
      const idx = getPpgBidangOrderIndex(bidang);
      if (idx === 6) rows.push({ nama: 'KMM (Global)', r1: kmmGlobalOf(th1, pp1), r2: kmmGlobalOf(th2, pp2) });
      if (idx === 7) return;
      rows.push({ nama: bidang, r1: pp1.get(idx) || 0, r2: pp2.get(idx) || 0 });
    });
  }

  const pctInfo = (r1, r2) => {
    if (r1 === 0 && r2 === 0) return ['—', 'Tetap', 'background:#e2e8f0;color:#475569;'];
    if (r1 === 0) return ['—', 'Baru', 'background:#d1fae5;color:#047857;'];
    const pct = ((r2 - r1) / r1) * 100;
    if (pct === 0) return [fmtPct(pct), 'Tetap', 'background:#e2e8f0;color:#475569;'];
    return pct > 0
      ? [fmtPct(pct), 'Naik', 'background:#dbeafe;color:#1d4ed8;']
      : [fmtPct(pct), 'Turun', 'background:#fef3c7;color:#92400e;'];
  };
  const fmtRab = (n) => n > 0 ? fmtRp(n) : 'Rp -';

  const total1 = rows.reduce((a, r) => a + r.r1, 0);
  const total2 = rows.reduce((a, r) => a + r.r2, 0);
  const [totalPct, totalKet, totalStyle] = pctInfo(total1, total2);
  const thCell = 'padding:8px 10px;text-align:left;font-size:11px;font-weight:800;color:#334155;border-bottom:1.5px solid #94a3b8;';
  const tdCell = 'padding:7px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;';
  const tdNum = tdCell + 'text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;';
  const rowsHtml = rows.map((r, i) => {
    const [pct, ket, style] = pctInfo(r.r1, r.r2);
    return `<tr>
      <td style="${tdCell}text-align:center;font-weight:700;">${i + 1}</td>
      <td style="${tdCell}font-weight:600;">${escHtml(r.nama)}</td>
      <td style="${tdNum}color:#0e7039;font-weight:700;">${fmtRab(r.r1)}</td>
      <td style="${tdNum}color:#1e40af;font-weight:700;">${fmtRab(r.r2)}</td>
      <td style="${tdNum}font-weight:700;">${pct}</td>
      <td style="${tdCell}text-align:center;"><span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:800;${style}">${ket}</span></td>
    </tr>`;
  }).join('');

  const yearOptions = [...new Set([...getProkerAvailableYears(active), String(th1), String(th2)])].sort((a, b) => b - a);
  const optionsHtml = (sel) => yearOptions.map(y => `<option value="${y}" ${String(y) === String(sel) ? 'selected' : ''}>${y}</option>`).join('');
  const selectStyle = 'padding:6px 8px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);font-size:13px;font-weight:600;';

  const html = `
    <div style="display:flex;flex-direction:column;gap:12px;">
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:end;">
        <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:var(--text-muted);">Tahun 1
          <select id="rabTahun1" style="${selectStyle}">${optionsHtml(th1)}</select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:var(--text-muted);">Tahun 2
          <select id="rabTahun2" style="${selectStyle}">${optionsHtml(th2)}</select>
        </label>
      </div>
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr>
            <th style="${thCell}text-align:center;width:38px;">NO</th>
            <th style="${thCell}">NAMA BIDANG</th>
            <th style="${thCell}text-align:right;">RAB ${th1}</th>
            <th style="${thCell}text-align:right;">RAB ${th2}</th>
            <th style="${thCell}text-align:right;">% KENAIKAN</th>
            <th style="${thCell}text-align:center;">KETERANGAN</th>
          </tr></thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot><tr style="background:#f8fafc;font-weight:800;">
            <td colspan="2" style="${tdCell}text-align:right;border-top:2px solid #64748b;">TOTAL</td>
            <td style="${tdNum}color:#0e7039;border-top:2px solid #64748b;">${fmtRab(total1)}</td>
            <td style="${tdNum}color:#1e40af;border-top:2px solid #64748b;">${fmtRab(total2)}</td>
            <td style="${tdNum}border-top:2px solid #64748b;">${totalPct}</td>
            <td style="${tdCell}text-align:center;border-top:2px solid #64748b;"><span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:800;${totalStyle}">${totalKet}</span></td>
          </tr></tfoot>
        </table>
      </div>
      <p style="font-size:11px;color:var(--text-muted);margin:0;">Hanya proker aktif (belum terarsip) ${isKmm ? 'kategori KMM' : 'kategori PPG + KMM global'}.</p>
    </div>`;

  openModal('Perbandingan RAB antar Tahun', 'compare_arrows', html, 'wide');
  // shortcut: pulihkan modal proker hanya via tombol X; klik backdrop tidak memulihkan.
  const closeBtn = document.getElementById('btnCloseModal');
  if (closeBtn && !closeBtn.dataset.rabRestoreBound) {
    closeBtn.dataset.rabRestoreBound = '1';
    closeBtn.addEventListener('click', () => {
      if (_rabOpenedFromInlineModal) {
        _rabOpenedFromInlineModal = false;
        setTimeout(() => renderProkerModalPreserved(), 350);
      }
    });
  }
  ['rabTahun1', 'rabTahun2'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      const s1 = document.getElementById('rabTahun1');
      const s2 = document.getElementById('rabTahun2');
      if (!s1 || !s2) return;
      renderRabComparisonModal(parseInt(s1.value, 10), parseInt(s2.value, 10), _rabOpenedFromInlineModal);
    });
  });
}

export async function renderProkerModal(filterBidang = 'all', filterStatus = 'all', searchQuery = '', activeTab = 'timeline', currentPage = 1, shouldSync = true, activeKategori = currentActiveKategori, filterTahun = String(new Date().getFullYear()), showArchived = prokerShowArchived, archiveOnly = prokerArchiveOnly) {
  // Update state kategori aktif
  currentActiveKategori = activeKategori === 'KMM' ? 'KMM' : 'PPG';
  const isKmmActive = currentActiveKategori === 'KMM';
  rememberProkerFilter({ filterBidang, filterStatus, searchQuery, activeTab, currentPage, activeKategori: currentActiveKategori, filterTahun: String(filterTahun), showArchived, archiveOnly });

  // Synchronize with Supabase if requested (e.g. on initial modal open)
  if (shouldSync) {
    showDatabaseLoading('Loading Database', 'Mengambil data program kerja...');
    try {
      await syncProkerFromSupabase();
    } catch (err) {
      console.warn('Sync Supabase Proker warning:', err);
    } finally {
      hideDatabaseLoading();
    }
  }

  const isSuper = Boolean(currentUser && (currentUser.isSuperadmin || currentUser.tingkatan === 'daerah'));
  let prokerList = getProkerList();

  // Mode arsip: archiveOnly = hanya terarsip; showArchived = semua; selain itu hanya aktif
  const effectiveShowArchived = showArchived || archiveOnly;
  prokerActiveYearFilter = String(filterTahun);

  const stats = getProkerStats(currentActiveKategori, { tahun: filterTahun, includeArchived: effectiveShowArchived, onlyArchived: archiveOnly });

  const archivedCount = prokerList.filter(p => p.is_archived).length;
  const countPredicate = archiveOnly ? (p => p.is_archived) : (p => !p.is_archived);
  const ppgCount = prokerList.filter(p => (p.kategori || 'PPG') === 'PPG' && countPredicate(p)).length;
  const kmmCount = prokerList.filter(p => p.kategori === 'KMM' && countPredicate(p)).length;

  // Sinkronkan state arsip ke variabel modul agar tombol global sinkron
  prokerShowArchived = showArchived;
  prokerArchiveOnly = archiveOnly;

  // Daftar tahun dari SELURUH data (sebelum filter arsip)
  const availableYears = getProkerAvailableYears(prokerList);
  // Pills tahun di baris kontrol: hanya tahun yang benar-benar ada datanya (+ tahun terpilih bila sedang aktif).
  const toolbarYears = [...new Set(prokerList.map(p => getProkerYear(p)))].filter(y => /^\d{4}$/.test(y)).sort((a, b) => b - a);
  if (filterTahun !== 'all' && !toolbarYears.includes(String(filterTahun))) {
    toolbarYears.push(String(filterTahun));
    toolbarYears.sort((a, b) => b - a);
  }

  // Filter arsip sesuai mode
  if (archiveOnly) {
    prokerList = prokerList.filter(p => p.is_archived);
  } else if (!effectiveShowArchived) {
    prokerList = prokerList.filter(p => !p.is_archived);
  }

  // Filter proker berdasarkan kategori aktif (PPG vs KMM)
  const categoryItems = prokerList.filter(p => isKmmActive ? p.kategori === 'KMM' : (p.kategori || 'PPG') === 'PPG');

  // Filter proker data: Tahun, Status, Bidang Penanggung Jawab / Sub-bidang, Search
  let filtered = categoryItems.filter(p => {
    // 1. Filter Tahun
    if (filterTahun !== 'all') {
      const pYear = getProkerYear(p);
      if (pYear !== String(filterTahun)) return false;
    }

    // 2. Filter Bidang / Sub-bidang
    if (filterBidang !== 'all') {
      if (isKmmActive) {
        const sub = (p.subBidang || '').toLowerCase();
        const pic = (p.penanggungJawab || '').toLowerCase();
        const fb = filterBidang.toLowerCase();
        if (sub !== fb && !pic.includes(fb)) return false;
      } else {
        const picText = (p.penanggungJawab || '').toLowerCase();
        if (!picText.includes(filterBidang.toLowerCase())) return false;
      }
    }

    // 3. Filter Status Proker Presisi — pakai status efektif sadar-tahun
    if (filterStatus !== 'all') {
      const effStatus = getEffectiveProkerStatus(p);
      if (filterStatus === 'ongoing') {
        if (effStatus !== 'ongoing') return false;
      } else if (filterStatus === 'upcoming') {
        if (effStatus !== 'upcoming') return false;
      } else if (filterStatus === 'planned') {
        if (effStatus !== 'planned') return false;
      } else if (filterStatus === 'done') {
        if (effStatus !== 'done') return false;
      } else if (filterStatus === 'terlaksana') {
        if (p.realisasiStatus !== 'terlaksana') return false;
      } else if (filterStatus === 'belum_terlaksana') {
        if (p.realisasiStatus === 'terlaksana') return false;
      }
    }

    // 4. Search Query
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchKegiatan = (p.kegiatan || '').toLowerCase().includes(q);
      const matchTempat = (p.tempat || '').toLowerCase().includes(q);
      const matchTujuan = (p.tujuan || '').toLowerCase().includes(q);
      const matchSasaran = (p.sasaran || '').toLowerCase().includes(q);
      const matchPic = (p.penanggungJawab || '').toLowerCase().includes(q);
      const matchSub = (p.subBidang || '').toLowerCase().includes(q);
      if (!matchKegiatan && !matchTempat && !matchTujuan && !matchSasaran && !matchPic && !matchSub) return false;
    }
    return true;
  });

  // Sort by 'no' ascending
  filtered.sort((a, b) => (a.no || 0) - (b.no || 0));

  // Category Tab Switcher
  const categoryTabsHtml = `
    <div class="proker-category-nav-wrap">
      <div class="proker-category-tabs">
        <button type="button" class="proker-cat-btn ${!isKmmActive ? 'active' : ''}" id="catTabPpg" data-cat="PPG">
          <span class="material-symbols-outlined proker-cat-icon">assignment</span>
          <div class="proker-cat-text">
            <span class="proker-cat-title">Program Kerja PPG</span>
            <span class="proker-cat-subtitle">14 Bidang Pengurus Daerah</span>
          </div>
          <span class="proker-cat-badge">${ppgCount} Prog</span>
        </button>
        <button type="button" class="proker-cat-btn ${isKmmActive ? 'active' : ''}" id="catTabKmm" data-cat="KMM">
          <span class="material-symbols-outlined proker-cat-icon">diversity_3</span>
          <div class="proker-cat-text">
            <span class="proker-cat-title">Bidang KMM (Muda-Mudi)</span>
            <span class="proker-cat-subtitle">9 Sub-Bidang / Divisi</span>
          </div>
          <span class="proker-cat-badge kmm">${kmmCount} Prog</span>
        </button>
      </div>
    </div>
  `;

  // Role Header Banner (Tombol tambah kini terintegrasi di Ultra-Compact Header)
  let bannerNoticeHtml = '';

  // Summary Stat Strip (Streamlined 1-Row Compact on Desktop)
  const statsHtml = `
    <div class="proker-stats-container">
      <!-- DESKTOP / TABLET RESPONSIVE CONSOLIDATED SUMMARY BAR -->
      <div class="hidden md:grid grid-cols-2 md:grid-cols-3 xl:flex xl:items-center xl:justify-between gap-3 p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs rab-compare-trigger" style="cursor:pointer" tabindex="0" role="button" aria-label="Buka perbandingan RAB antar tahun" title="Klik untuk membandingkan RAB antar tahun">
        <!-- Metric 1: Total Program -->
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">inventory_2</span>
          </div>
          <div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Total Program ${isKmmActive ? 'KMM' : 'PPG'}</div>
            <div class="font-extrabold text-slate-900 dark:text-white text-sm">${stats.total} <span class="text-[11px] font-normal text-slate-500">Prog</span></div>
          </div>
        </div>

        <div class="hidden xl:block h-6 w-px bg-slate-200 dark:bg-slate-700"></div>

        <!-- Metric 2: Terlaksana LPJ -->
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">check_circle</span>
          </div>
          <div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Terlaksana (LPJ)</div>
            <div class="font-extrabold text-emerald-600 dark:text-emerald-400 text-sm">${stats.totalTerlaksana} <span class="text-[11px] font-normal text-slate-500">Prog</span></div>
          </div>
        </div>

        <div class="hidden xl:block h-6 w-px bg-slate-200 dark:bg-slate-700"></div>

        <!-- Metric 3: Belum Terlaksana -->
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">pending_actions</span>
          </div>
          <div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Belum Terlaksana</div>
            <div class="font-extrabold text-rose-600 dark:text-rose-400 text-sm">${stats.totalBelumTerlaksana} <span class="text-[11px] font-normal text-slate-500">Prog</span></div>
          </div>
        </div>

        <div class="hidden xl:block h-6 w-px bg-slate-200 dark:bg-slate-700"></div>

        <!-- Metric 4: RAB -->
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">payments</span>
          </div>
          <div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Estimasi RAB</div>
            <div class="font-extrabold text-slate-900 dark:text-white text-sm">Rp ${stats.totalAnggaran.toLocaleString('id-ID')}</div>
          </div>
        </div>

        <div class="hidden xl:block h-6 w-px bg-slate-200 dark:bg-slate-700"></div>

        <!-- Metric 5: Realisasi Dana -->
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">account_balance_wallet</span>
          </div>
          <div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Realisasi Dana</div>
            <div class="font-extrabold text-teal-600 dark:text-teal-400 text-sm">Rp ${stats.totalRealisasiDana.toLocaleString('id-ID')}</div>
          </div>
        </div>

        <div class="hidden xl:block h-6 w-px bg-slate-200 dark:bg-slate-700"></div>

        <!-- Metric 6: Penyerapan Dana -->
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">pie_chart</span>
          </div>
          <div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">Serapan (${stats.persenRealisasiDana}%)</div>
            <div class="font-extrabold ${stats.selisihDana < 0 ? 'text-rose-600' : 'text-emerald-600'} text-sm">
              ${stats.selisihDana < 0 ? 'Over Rp ' + Math.abs(stats.selisihDana).toLocaleString('id-ID') : (stats.selisihDana > 0 ? 'Sisa Rp ' + stats.selisihDana.toLocaleString('id-ID') : 'Rp 0')}
            </div>
          </div>
        </div>
      </div>

      <!-- RINGKASAN ANGGARAN MOBILE (CHIP PILL RAMPING, TIDAK MEMAKAN RUANG) -->
      <div class="md:hidden flex items-center justify-between gap-2 p-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 text-xs rab-compare-trigger" style="cursor:pointer" tabindex="0" role="button" aria-label="Buka perbandingan RAB antar tahun" title="Klik untuk membandingkan RAB antar tahun">
        <div class="flex items-center gap-1.5 min-w-0 truncate text-slate-600 dark:text-slate-300">
          <span class="material-symbols-outlined text-[16px] text-blue-600 dark:text-blue-400 shrink-0">payments</span>
          <span class="truncate">RAB: <strong>Rp ${(stats.totalAnggaran / 1000000).toFixed(0)}Jt</strong></span>
          <span class="text-slate-300 dark:text-slate-600">&bull;</span>
          <span class="truncate text-emerald-600 dark:text-emerald-400">Realisasi: <strong>Rp ${(stats.totalRealisasiDana / 1000000).toFixed(0)}Jt</strong></span>
        </div>
        <span class="px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-extrabold text-[10.5px] shrink-0">
          ${stats.persenRealisasiDana}%
        </span>
      </div>
    </div>
  `;

  // Active Filter Count & Tags
  const activeChips = [];
  if (filterTahun !== 'all') {
    activeChips.push(`
      <span class="filter-active-chip">
        <span>Tahun: <strong>${filterTahun}</strong></span>
        <button type="button" data-remove-proker-filter="tahun" title="Hapus filter tahun">
          <span class="material-symbols-outlined text-[13px]">close</span>
        </button>
      </span>
    `);
  }
  if (filterStatus !== 'all') {
    const statusLabels = {
      ongoing: 'Sedang Berlangsung',
      upcoming: 'Akan Datang',
      planned: 'Direncanakan',
      done: 'Selesai',
      terlaksana: 'Terlaksana (LPJ)',
      belum_terlaksana: 'Belum Terlaksana'
    };
    activeChips.push(`
      <span class="filter-active-chip">
        <span>Status: <strong>${statusLabels[filterStatus] || filterStatus}</strong></span>
        <button type="button" data-remove-proker-filter="status" title="Hapus filter status">
          <span class="material-symbols-outlined text-[13px]">close</span>
        </button>
      </span>
    `);
  }
  if (filterBidang !== 'all') {
    activeChips.push(`
      <span class="filter-active-chip">
        <span>${isKmmActive ? 'Divisi' : 'Bidang'}: <strong>${filterBidang}</strong></span>
        <button type="button" data-remove-proker-filter="bidang" title="Hapus filter bidang">
          <span class="material-symbols-outlined text-[13px]">close</span>
        </button>
      </span>
    `);
  }

  const activeFilterCount = (filterTahun !== 'all' ? 1 : 0) + (filterStatus !== 'all' ? 1 : 0) + (filterBidang !== 'all' ? 1 : 0);

  const filterHtml = `
    <!-- PROKER OVERLAY BACKDROP -->
    <div id="filterProkerOverlayBackdrop" class="filter-overlay-backdrop"></div>

    <!-- PROKER DESKTOP OVERLAY DRAWER (MD UP) -->
    <aside id="filterProkerDesktopDrawer" class="filter-drawer-desktop hidden md:flex">
      <div class="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <span class="material-symbols-outlined text-[18px]">tune</span>
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-800 dark:text-white">Filter Program Kerja</h3>
            <p class="text-[10px] text-slate-500 dark:text-slate-400">Saring proker berdasarkan tahun, status, &amp; bidang</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" class="btnCloseFilterProkerDrawer p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer" title="Tutup Filter">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
      </div>

      <div id="prokerDesktopDrawerBody" class="flex-1 overflow-y-auto">
        ${buildProkerDrawerContentHtml('desktop', filterTahun, filterStatus, filterBidang, currentActiveKategori, availableYears)}
      </div>

      <div class="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between gap-3">
        <button type="button" class="btnResetFilterProkerDrawer filter-reset-link">
          <span class="material-symbols-outlined text-[16px]">restart_alt</span>
          <span>Reset Semua</span>
        </button>
        <button type="button" class="btnApplyFilterProkerDrawer flex-1 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5">
          <span class="material-symbols-outlined text-[16px]">check</span>
          <span>${activeFilterCount > 0 ? `Terapkan Filter (${activeFilterCount})` : 'Terapkan Filter'}</span>
        </button>
      </div>
    </aside>

    <!-- PROKER MOBILE BOTTOM SHEET (MAX-MD) -->
    <div id="filterProkerMobileBottomSheet" class="filter-bottom-sheet-mobile md:hidden">
      <div class="pt-3 pb-1 flex justify-center">
        <div class="w-12 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700"></div>
      </div>

      <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div class="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
          <span class="material-symbols-outlined text-[18px] text-blue-600 dark:text-blue-400">tune</span>
          <span>Filter Program Kerja</span>
        </div>
        <button type="button" class="btnCloseFilterProkerDrawer text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer">
          <span class="material-symbols-outlined text-[18px]">close</span>
          <span>Tutup</span>
        </button>
      </div>

      <div id="prokerMobileSheetBody" class="flex-1 overflow-y-auto">
        ${buildProkerDrawerContentHtml('mobile', filterTahun, filterStatus, filterBidang, currentActiveKategori, availableYears)}
      </div>

      <div class="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between gap-3 pb-safe">
        <button type="button" class="btnResetFilterProkerDrawer filter-reset-link">
          <span class="material-symbols-outlined text-[16px]">restart_alt</span>
          <span>Reset</span>
        </button>
        <button type="button" class="btnApplyFilterProkerDrawer flex-1 px-4 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5">
          <span class="material-symbols-outlined text-[16px]">check</span>
          <span>${activeFilterCount > 0 ? `Terapkan Filter (${activeFilterCount})` : 'Terapkan Filter'}</span>
        </button>
      </div>
    </div>

    <!-- PROKER MOBILE FLOATING ACTION PILL -->
    <button type="button" id="btnFloatingFilterProkerMobile" class="filter-floating-pill md:hidden" title="Buka Filter Program Kerja">
      <span class="material-symbols-outlined text-[18px]">tune</span>
      <span>Filter Proker</span>
      <span class="filter-badge">${activeFilterCount}</span>
    </button>

    <div class="proker-filter-bar w-full space-y-2.5">
      <!-- BARIS KONTROL & PENCARIAN (sama seperti halaman Generus) -->
      <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <div class="flex items-center gap-2 flex-1 w-full max-w-xl">
          <div class="proker-search-wrap relative flex-1 w-full">
          <div class="relative w-full">
            <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">search</span>
            <input type="text" id="inputProkerSearch" value="${searchQuery}" placeholder="Cari kegiatan, tempat, tujuan, PIC..." class="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder-slate-400 text-xs font-medium focus:ring-2 focus:ring-blue-500 outline-none transition-all shadow-xs" />
          </div>
        </div>

          <div class="filter-btn-group shrink-0 hidden md:flex">
            <button type="button" id="btnOpenFilterProker" class="filter-btn-group-btn ${activeFilterCount > 0 ? 'has-active' : ''}" title="Buka Filter Program Kerja">
              <span class="material-symbols-outlined text-[17px]">tune</span>
              <span>Filter</span>
              <span id="filterProkerActiveBadge" class="filter-badge ${activeFilterCount > 0 ? '' : 'hidden'}">${activeFilterCount}</span>
            </button>
            <div class="filter-btn-group-divider"></div>
            <button type="button" id="btnResetProkerFilters" class="filter-btn-group-reset" title="Reset Semua Filter">
              <span class="material-symbols-outlined text-[17px]">restart_alt</span>
            </button>
          </div>
        </div>

        <div class="proker-view-controls-bar w-full xl:w-auto shrink-0">
          <button type="button" id="tabViewTimeline" class="proker-control-tab ${activeTab === 'timeline' ? 'active' : ''}">
            <span class="material-symbols-outlined" style="font-size:16px;">view_timeline</span>
            <span>Timeline</span>
          </button>
          <button type="button" id="tabViewTable" class="proker-control-tab ${activeTab === 'table' ? 'active' : ''}">
            <span class="material-symbols-outlined" style="font-size:16px;">table_chart</span>
            <span>Tabel</span>
          </button>
          <div class="proker-dropdown-container">
            <button type="button" id="btnProkerDownloadDropdown" class="proker-control-tab proker-dropdown-trigger" aria-haspopup="true" aria-expanded="false" title="Download & Cetak Program Kerja">
              <span class="material-symbols-outlined" style="font-size:16px;">file_download</span>
              <span>Download</span>
              <span class="material-symbols-outlined dropdown-arrow" style="font-size:16px;">expand_more</span>
            </button>
            <div id="prokerDownloadMenu" class="proker-dropdown-menu hidden">
              <button type="button" id="btnPrintPlenoGabungan" class="proker-dropdown-item">
                <span class="material-symbols-outlined" style="color:#7c3aed;font-size:18px;">menu_book</span>
                <div class="dropdown-item-text">
                  <div class="item-title">Buku Pleno Lengkap</div>
                  <div class="item-desc">PDF — Program Kerja &amp; LPJ Konsolidasi (Versi Penuh)</div>
                </div>
              </button>
              <button type="button" id="btnPrintLpjTahunan" class="proker-dropdown-item">
                <span class="material-symbols-outlined" style="color:#1d4ed8;font-size:18px;">description</span>
                <div class="dropdown-item-text">
                  <div class="item-title">LPJ Tahunan</div>
                  <div class="item-desc">PDF — Laporan Pertanggungjawaban Ringkas per Bidang</div>
                </div>
              </button>
              <button type="button" id="btnExportXlsx" class="proker-dropdown-item">
                <span class="material-symbols-outlined" style="color:#15803d;font-size:18px;">table_view</span>
                <div class="dropdown-item-text">
                  <div class="item-title">RAB Ringkas (Excel)</div>
                  <div class="item-desc">Excel — Anggaran &amp; Realisasi per Bidang (Versi Publik)</div>
                </div>
              </button>
              <button type="button" id="btnPrintTable" class="proker-dropdown-item">
                <span class="material-symbols-outlined" style="color:#1d4ed8;font-size:18px;">print</span>
                <div class="dropdown-item-text">
                  <div class="item-title">Cetak Proker ${isKmmActive ? 'KMM' : 'PPG'}</div>
                  <div class="item-desc">${isKmmActive ? '9 Divisi Resmi KMM' : 'Bidang PPG + Rekapan Umum KMM'}</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ROW 2: MODE ARSIP + TAHUN + FILTER AKTIF + BULK (satu baris) -->
      <div class="flex flex-wrap items-center gap-2 w-full min-w-0">
          <button type="button" id="btnToggleProkerArchive" class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all ${archiveOnly ? 'bg-amber-500 dark:bg-amber-600 border-amber-400 dark:border-amber-500 text-white' : effectiveShowArchived ? 'bg-amber-100 dark:bg-amber-900/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'}" title="Klik untuk ganti mode arsip: Aktif → Semua → Hanya Arsip">
            <span class="material-symbols-outlined" style="font-size:16px;color:${archiveOnly ? '#fff' : effectiveShowArchived ? '#ca8a04' : '#64748b'};">${archiveOnly ? 'filter_alt' : effectiveShowArchived ? 'unarchive' : 'archive'}</span>
            <span class="text-xs font-bold">${archiveOnly ? 'Hanya Terarsip' : effectiveShowArchived ? 'Sembunyikan Arsip' : 'Tampilkan Arsip'}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${archiveOnly ? 'bg-white/25 text-white' : effectiveShowArchived ? 'bg-amber-200 text-amber-800' : 'bg-slate-200 text-slate-600'}" id="prokerArchiveCountBadge">${archivedCount}</span>
          </button>
        <div class="flex items-center gap-1.5 flex-wrap" id="prokerYearPills">
          ${toolbarYears.map(y => `<button type="button" class="filter-radio-pill ${String(filterTahun) === String(y) ? 'selected' : ''}" data-proker-year-toolbar="${y}">${y}</button>`).join('')}
        </div>
        <div class="flex items-center gap-2 w-full lg:w-auto" id="prokerBulkActionBar" style="display:none;">
          <button type="button" id="btnProkerBulkArchive" class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-bold text-xs hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all">
            <span id="prokerBulkActionIcon" class="material-symbols-outlined" style="font-size:16px;">archive</span>
            <span id="prokerBulkActionText">Arsipkan Terpilih</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-800" id="prokerBulkCountBadge">0</span>
          </button>
          <button type="button" id="btnProkerBulkCancel" class="px-2 py-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors" title="Batal Seleksi">
            <span class="material-symbols-outlined" style="font-size:16px;">close</span>
          </button>
          <button type="button" id="btnProkerBulkDelete" class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 font-bold text-xs hover:bg-red-100 dark:hover:bg-red-900/50 transition-all">
            <span class="material-symbols-outlined" style="font-size:16px;">delete</span>
            <span id="prokerBulkDeleteText">Hapus Terpilih</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-200 text-red-800" id="prokerBulkDeleteBadge">0</span>
          </button>
        </div>

      <div id="filterProkerActiveChipsContainer" class="flex items-center gap-1.5 flex-wrap ${activeChips.length > 0 ? '' : 'hidden'}">
        <span class="text-[11px] font-bold text-slate-400 dark:text-slate-500 mr-1">Filter Aktif:</span>
        ${activeChips.join('')}
      </div>
      </div>
    </div>
  `;

  // Pagination Calculation
  const itemsPerPage = prokerModalPageSize;
  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedItems = filtered.slice(startIndex, startIndex + itemsPerPage);

  // Standar Default Reusable Pagination Container
  const paginationHtml = totalItems > 0 ? `<div id="prokerModalPaginationWrap" style="margin-top:14px;"></div>` : '';

  // Content rendering based on activeTab
  let contentHtml = '';

  if (activeTab === 'table') {
    let rowsHtml = paginatedItems.map((p, idx) => {
      const isTerlaksana = p.realisasiStatus === 'terlaksana';
      const estVal = p.estBiaya || 0;
      const realVal = p.realisasiBiaya || 0;
      const diffVal = estVal - realVal;

      let realisasiSelectOrBadge = isSuper ? `
        <select class="proker-realisasi-quick-select ${isTerlaksana ? 'terlaksana' : 'belum_terlaksana'}" data-id="${p.id}" title="Klik untuk cepat ubah status realisasi LPJ">
          <option value="terlaksana" ${isTerlaksana ? 'selected' : ''}>Terlaksana</option>
          <option value="belum_terlaksana" ${!isTerlaksana ? 'selected' : ''}>Belum Terlaksana</option>
        </select>
      ` : `
        <span class="proker-realisasi-badge ${isTerlaksana ? 'terlaksana' : 'belum_terlaksana'}">
          ${isTerlaksana ? 'Terlaksana' : 'Belum Terlaksana'}
        </span>
      `;

      let actionsCell = `
        <td style="white-space:nowrap;text-align:right;">
          <div class="proker-table-action-wrap">
            <button type="button" class="btn-proker-action-dots" data-id="${p.id}" title="Menu Aksi Program" style="width:32px;height:32px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--text);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:all 0.15s ease;">
              <span class="material-symbols-outlined" style="font-size:18px;">more_vert</span>
            </button>
            <div class="proker-table-action-menu hidden" data-id="${p.id}">
              <button type="button" class="btn-table-action-preview" data-id="${p.id}" style="display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border-radius:6px;border:none;background:transparent;color:var(--text);font-size:12px;font-weight:600;cursor:pointer;text-align:left;">
                <span class="material-symbols-outlined" style="font-size:16px;color:var(--blue);">visibility</span>
                <span>Detail &amp; Pleno</span>
              </button>
              <button type="button" class="btn-table-action-edit" data-id="${p.id}" style="display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border-radius:6px;border:none;background:transparent;color:var(--text);font-size:12px;font-weight:600;cursor:pointer;text-align:left;">
                <span class="material-symbols-outlined" style="font-size:16px;color:#2563eb;">edit_note</span>
                <span>Edit Program</span>
              </button>
              <button type="button" class="btn-table-action-lpj" data-id="${p.id}" style="display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border-radius:6px;border:none;background:transparent;color:var(--text);font-size:12px;font-weight:600;cursor:pointer;text-align:left;">
                <span class="material-symbols-outlined" style="font-size:16px;color:#059669;">fact_check</span>
                <span>Lapor LPJ</span>
              </button>
              <button type="button" class="btn-table-action-duplicate" data-id="${p.id}" data-name="${p.kegiatan}" style="display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border-radius:6px;border:none;background:transparent;color:var(--text);font-size:12px;font-weight:600;cursor:pointer;text-align:left;">
                <span class="material-symbols-outlined" style="font-size:16px;color:#4f46e5;">content_copy</span>
                <span>Duplikat ke ${getDuplicateTargetYear(p)}</span>
              </button>
              <button type="button" class="btn-table-action-archive" data-id="${p.id}" data-archived="${p.is_archived}" style="display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border-radius:6px;border:none;background:transparent;color:${p.is_archived ? '#059669' : '#ca8a04'};font-size:12px;font-weight:600;cursor:pointer;text-align:left;">
                <span class="material-symbols-outlined" style="font-size:16px;color:${p.is_archived ? '#059669' : '#ca8a04'};">${p.is_archived ? 'unarchive' : 'archive'}</span>
                <span>${p.is_archived ? 'Kembalikan dari Arsip' : 'Arsipkan'}</span>
              </button>
              <div style="height:1px;background:var(--border);margin:2px 0;"></div>
              <button type="button" class="btn-table-action-delete" data-id="${p.id}" data-name="${p.kegiatan}" style="display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border-radius:6px;border:none;background:transparent;color:#dc2626;font-size:12px;font-weight:600;cursor:pointer;text-align:left;">
                <span class="material-symbols-outlined" style="font-size:16px;color:#dc2626;">delete</span>
                <span>Hapus</span>
              </button>
            </div>
          </div>
        </td>
      `;

      const isChecked = prokerSelectedIds.has(p.id);
      return `
        <tr>
          <td style="text-align:center;">
            <input type="checkbox" class="chkProkerRow" data-id="${p.id}" style="width:16px;height:16px;accent-color:#2563eb;" ${isChecked ? 'checked' : ''} />
          </td>
          <td style="font-weight:800;text-align:center;color:var(--blue);">${p.no || (startIndex + idx + 1)}</td>
          <td>
            <div style="font-weight:800;font-size:13px;color:var(--text);">${p.kegiatan}</div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px;display:flex;align-items:center;flex-wrap:wrap;gap:4px;">
              ${p.kategori === 'KMM' ? `
                <span class="proker-sub-badge-kmm">
                  <span class="material-symbols-outlined" style="font-size:12px;">diversity_3</span>
                  Divisi ${p.subBidang || 'Umum'}
                </span>
              ` : `
                <span style="background:rgba(37,99,235,0.08);color:#1d4ed8;padding:2px 7px;border-radius:4px;font-weight:700;font-size:10.5px;">
                  ${p.penanggungJawab || 'Pengurus PPG'}
                </span>
              `}
              ${isProkerRoutine(p) ? `
                <span style="background:#eef2ff;color:#4338ca;padding:1px 6px;border-radius:4px;font-weight:800;font-size:10px;border:1px solid #c7d2fe;">
                  Rutin
                </span>
              ` : (isProkerMatchingCurrentMonth(p, new Date().getMonth(), new Date().getFullYear()) && p.status !== 'done' && p.realisasiStatus !== 'terlaksana' ? `
                <span style="background:#ecfdf5;color:#047857;padding:1px 6px;border-radius:4px;font-weight:800;font-size:10px;border:1px solid #a7f3d0;">
                  Bulan Ini
                </span>
              ` : '')}
            </div>
          </td>
          <td style="white-space:nowrap;">
            <div style="font-weight:700;color:var(--text);display:flex;align-items:center;gap:4px;font-size:11.5px;">
              <span class="material-symbols-outlined" style="font-size:14px;color:var(--blue);">calendar_today</span>
              ${p.waktu || '-'}
            </div>
          </td>
          <td>
            <div style="font-weight:600;color:var(--blue-dark);display:flex;align-items:center;gap:4px;font-size:11px;">
              <span class="material-symbols-outlined" style="font-size:14px;">group</span>
              ${p.sasaran || '-'}
            </div>
          </td>
          <td>
            <div style="font-size:11px;color:var(--text);max-width:180px;line-height:1.4;">${p.tujuan || '-'}</div>
          </td>
          <td>
            <div style="font-size:10.5px;color:var(--text-muted);font-style:italic;max-width:160px;line-height:1.3;">${p.rincianBiaya || '-'}</div>
          </td>
          <td style="white-space:nowrap;text-align:right;">
            <strong style="color:var(--green-dark);font-size:12px;">Rp ${estVal.toLocaleString('id-ID')}</strong>
          </td>
          <td>
            <div style="font-weight:600;color:var(--text);display:flex;align-items:center;gap:4px;font-size:11px;">
              <span class="material-symbols-outlined" style="font-size:14px;color:var(--blue);">location_on</span>
              ${p.tempat || '-'}
            </div>
          </td>
          <td style="text-align:center;">
            ${realisasiSelectOrBadge}
          </td>
          <td>
            ${p.deskripsiRealisasi ? `<div style="font-size:11px;color:var(--text);max-width:180px;line-height:1.35;">${p.deskripsiRealisasi}</div>` : '<span style="color:var(--text-muted);font-style:italic;font-size:10.5px;">-</span>'}
          </td>
          <td style="white-space:nowrap;text-align:right;">
            <strong style="color:#1e40af;font-size:12px;">Rp ${realVal.toLocaleString('id-ID')}</strong>
            ${realVal > 0 ? `
              <div style="font-size:10px;margin-top:2px;font-weight:700;color:${diffVal >= 0 ? '#057a55' : '#c81e1e'};">
                ${diffVal >= 0 ? `+Rp ${diffVal.toLocaleString('id-ID')} (Hemat)` : `-Rp ${Math.abs(diffVal).toLocaleString('id-ID')} (Lebih)`}
              </div>
            ` : ''}
          </td>
          ${actionsCell}
        </tr>
      `;
    }).join('');

    if (filtered.length === 0) {
      rowsHtml = `
        <tr>
          <td colspan="13" style="text-align:center;padding:32px;color:var(--text-muted);">
            <span class="material-symbols-outlined" style="font-size:36px;color:var(--border);margin-bottom:6px;">event_busy</span>
            <div style="font-weight:700;font-size:13px;color:var(--text);">Tidak Ada Program Kerja Sesuai Filter</div>
            <div style="font-size:12px;margin-top:2px;">Silakan sesuaikan kata kunci pencarian atau pilihan bidang.</div>
          </td>
        </tr>
      `;
    }

    const pageSubtotalEst = paginatedItems.reduce((acc, c) => acc + (c.estBiaya || 0), 0);
    const pageSubtotalReal = paginatedItems.reduce((acc, c) => acc + (c.realisasiBiaya || 0), 0);
    const totalEstAll = filtered.reduce((acc, c) => acc + (c.estBiaya || 0), 0);
    const totalRealAll = filtered.reduce((acc, c) => acc + (c.realisasiBiaya || 0), 0);

    contentHtml = `
      <div style="display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--text-muted);">
          <span style="display:inline-flex;align-items:center;gap:4px;"><span class="material-symbols-outlined" style="font-size:16px;">swipe</span> Geser tabel ke samping untuk melihat seluruh 11 kolom format resmi pelaporan LPJ & realisasi RAB</span>
          <span style="font-weight:700;">Halaman ${currentPage} dari ${totalPages} (${totalItems} Total Program)</span>
        </div>
        <div class="proker-table-wrap">
          <table class="proker-table">
            <thead>
              <tr>
                <th style="width:30px;text-align:center;padding:8px 4px;">
                  <input type="checkbox" id="chkProkerSelectAll" style="width:16px;height:16px;accent-color:#2563eb;" />
                </th>
                <th style="width:35px;text-align:center;">NO</th>
                <th style="min-width:200px;">KEGIATAN</th>
                <th style="min-width:115px;">WAKTU</th>
                <th style="min-width:130px;">SASARAN/ PESERTA</th>
                <th style="min-width:170px;">TUJUAN KEGIATAN</th>
                <th style="min-width:160px;">RINCIAN BIAYA</th>
                <th style="min-width:115px;text-align:right;">EST. BIAYA</th>
                <th style="min-width:120px;">TEMPAT</th>
                <th style="min-width:140px;text-align:center;">REALISASI PROKER<br/>(TERLAKSANA/BELUM)</th>
                <th style="min-width:170px;">DESKRIPSI REALISASI PROKER</th>
                <th style="min-width:125px;text-align:right;">REALISASI PENGGUNAAN</th>
                <th style="width:130px;text-align:right;">AKSI</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
            <tfoot>
              <tr class="proker-subtotal-row">
                <td colspan="7" style="text-align:right;padding:8px 10px;font-size:11px;color:var(--text);font-weight:800;">
                  SUB TOTAL (HALAMAN INI):
                </td>
                <td style="text-align:right;padding:8px 10px;color:var(--green-dark);font-size:12px;white-space:nowrap;font-weight:800;">
                  Rp ${pageSubtotalEst.toLocaleString('id-ID')}
                </td>
                <td colspan="3" style="text-align:right;padding:8px 10px;font-size:11px;color:var(--text-muted);font-weight:700;">
                  Realisasi Halaman Ini:
                </td>
                <td style="text-align:right;padding:8px 10px;color:#1e40af;font-size:12px;white-space:nowrap;font-weight:800;">
                  Rp ${pageSubtotalReal.toLocaleString('id-ID')}
                </td>
                <td></td>
              </tr>
              <tr class="proker-total-row bg-blue-50/80 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100 font-extrabold border-t-2 border-brandBlue">
                <td colspan="7" style="text-align:right;padding:10px 12px;font-size:11.5px;color:var(--brandBlue, #1a56c4);" class="font-extrabold">
                  TOTAL KESELURUHAN (${filtered.length} PROGRAM):
                </td>
                <td style="text-align:right;padding:10px 12px;color:#057a55;font-size:12.5px;white-space:nowrap;" class="font-black">
                  Rp ${totalEstAll.toLocaleString('id-ID')}
                </td>
                <td colspan="3" style="text-align:right;padding:10px 12px;font-size:11.5px;color:var(--brandBlue, #1a56c4);" class="font-extrabold">
                  Total Realisasi LPJ:
                </td>
                <td style="text-align:right;padding:10px 12px;color:#1e40af;font-size:12.5px;white-space:nowrap;" class="font-black">
                  Rp ${totalRealAll.toLocaleString('id-ID')}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
        ${paginationHtml}
      </div>
    `;
  } else {
    // Timeline / Semester View (Pinned by Default)
    if (filtered.length === 0) {
      contentHtml = `
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div style="font-size:12.5px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
              <span class="material-symbols-outlined" style="font-size:17px;color:var(--blue);">view_timeline</span>
              Timeline kronologis agenda kegiatan program kerja tahunan.
            </div>
            <span style="font-size:12px;font-weight:700;color:var(--text-muted);">
              Halaman 1 dari 1 (0 Total)
            </span>
          </div>
          <div style="text-align:center;padding:48px 24px;color:var(--text-muted);">
            <span class="material-symbols-outlined" style="font-size:48px;color:var(--border);margin-bottom:12px;">event_busy</span>
            <div style="font-weight:700;font-size:14px;color:var(--text);">Tidak Ada Program Kerja Sesuai Filter</div>
            <div style="font-size:12px;margin-top:4px;">Silakan sesuaikan kata kunci pencarian, bidang, status, atau tahun.</div>
          </div>
        </div>
      `;
    } else {
      contentHtml = `
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div style="font-size:12.5px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
              <span class="material-symbols-outlined" style="font-size:17px;color:var(--blue);">view_timeline</span>
              Timeline kronologis agenda kegiatan program kerja tahunan.
            </div>
            <span style="font-size:12px;font-weight:700;color:var(--text-muted);">
              Halaman ${currentPage} dari ${totalPages} (${totalItems} Total)
            </span>
          </div>
          <div style="display:flex;flex-direction:column;gap:12px;">
            ${paginatedItems.map((p, idx) => {
      let statusClass = getEffectiveProkerStatus(p);
      let statusLabel = 'Direncanakan';
      if (statusClass === 'done') statusLabel = 'Selesai';
      else if (statusClass === 'ongoing') statusLabel = 'Berlangsung';
      else if (statusClass === 'upcoming') statusLabel = 'Akan Datang';

      const isTerlaksana = p.realisasiStatus === 'terlaksana';
      let realisasiBadge = isTerlaksana ? `
        <span class="proker-realisasi-badge terlaksana" style="font-size:10px;padding:2px 8px;">
          <span class="material-symbols-outlined" style="font-size:12px;">check_circle</span> Terlaksana
        </span>
      ` : `
        <span class="proker-realisasi-badge belum_terlaksana" style="font-size:10px;padding:2px 8px;">
          <span class="material-symbols-outlined" style="font-size:12px;">cancel</span> Belum Terlaksana
        </span>
      `;

      return `
              <div class="proker-card-item rounded-2xl bg-white dark:bg-slate-850 border border-slate-200/90 dark:border-slate-750 p-4 shadow-2xs hover:shadow-sm hover:border-blue-300 dark:hover:border-blue-600/50 transition-all" data-id="${p.id}">
                <!-- MOBILE VIEW: KARTU PROKER ELEGAN & INFORMATIF -->
                <div class="flex flex-col gap-2.5 md:hidden w-full">
                  <!-- Header Mobile: Badge & Status Realisasi -->
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                      ${p.kategori === 'KMM' ? `
                        <span class="proker-sub-badge-kmm text-[10px] py-0.5 px-2 rounded-full font-bold">
                          Divisi ${p.subBidang || 'Umum'}
                        </span>
                      ` : `
                        <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-brandBlue dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/50">
                          ${p.penanggungJawab || 'Pengurus PPG'}
                        </span>
                      `}
                      ${isProkerRoutine(p) ? `
                        <span class="text-[10px] font-extrabold px-1.5 py-0.2 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                          Rutin
                        </span>
                      ` : (isProkerMatchingCurrentMonth(p, new Date().getMonth(), new Date().getFullYear()) && p.status !== 'done' && p.realisasiStatus !== 'terlaksana' ? `
                        <span class="text-[10px] font-extrabold px-1.5 py-0.2 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          Bulan Ini
                        </span>
                      ` : '')}
                    </div>
                    <div class="shrink-0">
                      ${realisasiBadge}
                    </div>
                  </div>

                  <!-- Judul Kegiatan Mobile -->
                  <h4 class="font-extrabold text-[13.5px] text-slate-800 dark:text-white leading-snug">
                    ${p.kegiatan}
                  </h4>

                  <!-- Waktu & Tempat Mobile -->
                  <div class="grid grid-cols-2 gap-2 text-[11px] text-slate-500 dark:text-slate-400 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="material-symbols-outlined text-[14px] text-brandBlue shrink-0">calendar_today</span>
                      <span class="truncate font-medium">${p.waktu || '-'}</span>
                    </div>
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="material-symbols-outlined text-[14px] text-rose-500 shrink-0">location_on</span>
                      <span class="truncate font-medium">${p.tempat || '-'}</span>
                    </div>
                  </div>

                  <!-- Footer Mobile: Estimasi RAB & Tombol Aksi -->
                  <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div class="text-xs">
                      <span class="text-[10px] text-slate-400 uppercase font-bold block">Est. Anggaran</span>
                      <strong class="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">Rp ${(p.estBiaya || 0).toLocaleString('id-ID')}</strong>
                    </div>
                    <div class="proker-card-action-split inline-flex items-center shrink-0 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/50 overflow-hidden shadow-2xs">
                      <button type="button" class="btn-proker-preview px-3 py-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-brandBlue dark:text-blue-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors" data-id="${p.id}" title="Buka Detail Program">
                        <span class="material-symbols-outlined text-[15px]">visibility</span>
                        <span>Detail</span>
                      </button>
                      ${isSuper ? `
                        <span class="w-px self-stretch bg-blue-200 dark:bg-blue-800/70"></span>
                        <button type="button" class="btn-proker-card-dots px-2 py-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-brandBlue dark:text-blue-300 flex items-center justify-center cursor-pointer transition-colors" data-id="${p.id}" title="Opsi Program">
                          <span class="material-symbols-outlined text-[17px]">more_vert</span>
                        </button>
                      ` : ''}
                    </div>
                  </div>
                </div>

                <!-- DESKTOP VIEW: HEADER LENGKAP DENGAN BADGE REALISASI & TOMBOL DETAIL -->
                <div class="hidden md:flex proker-card-header" role="button" tabindex="0" aria-expanded="false" title="Klik untuk menampilkan / menyembunyikan detail program">
                  <div class="proker-card-title-wrap">
                    <strong class="proker-card-title">${p.kegiatan}</strong>
                  </div>
                  <div class="proker-card-actions">
                    ${realisasiBadge}
                    <div class="proker-card-action-split inline-flex items-center shrink-0 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/50 overflow-hidden shadow-2xs">
                      <button type="button" class="btn-proker-preview px-3 py-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-brandBlue dark:text-blue-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors" data-id="${p.id}" title="Mode Detail / Pleno">
                        <span class="material-symbols-outlined text-[15px]">visibility</span>
                        <span>Detail</span>
                      </button>
                      ${isSuper ? `
                        <span class="w-px self-stretch bg-blue-200 dark:bg-blue-800/70"></span>
                        <button type="button" class="btn-proker-card-dots px-2 py-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-brandBlue dark:text-blue-300 flex items-center justify-center cursor-pointer transition-colors" data-id="${p.id}" title="Opsi Program">
                          <span class="material-symbols-outlined text-[17px]">more_vert</span>
                        </button>
                      ` : ''}
                    </div>
                  </div>
                </div>

                <!-- DETAIL PANEL: DESKTOP ONLY (DI MOBILE LANGSUNG DIBUKA VIA DETAIL PLENO) -->
                <div class="proker-card-detail-panel hidden md:block">
                  <div class="proker-card-meta">
                    ${isProkerRoutine(p) ? `
                      <span class="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800" title="Kegiatan Rutin Bulanan">
                        <span class="material-symbols-outlined" style="font-size:12px;">autorenew</span> Rutin
                      </span>
                      <span class="proker-meta-bullet">&bull;</span>
                    ` : (isProkerMatchingCurrentMonth(p, new Date().getMonth(), new Date().getFullYear()) && p.status !== 'done' && p.realisasiStatus !== 'terlaksana' ? `
                      <span class="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" title="Terjadwal di Bulan Berjalan">
                        <span class="material-symbols-outlined" style="font-size:12px;">alarm</span> Bulan Ini
                      </span>
                      <span class="proker-meta-bullet">&bull;</span>
                    ` : '')}
                    ${p.kategori === 'KMM' ? `
                      <span class="proker-sub-badge-kmm" style="font-size:11px;padding:2px 8px;">
                        <span class="material-symbols-outlined" style="font-size:13px;">diversity_3</span>
                        Divisi: ${p.subBidang || 'Umum'}
                      </span>
                    ` : `
                      <span class="proker-pic-pill">PIC: ${p.penanggungJawab || 'Pengurus PPG'}</span>
                    `}
                    <span class="proker-meta-item">
                      <span class="material-symbols-outlined" style="font-size:15px;color:#94a3b8;">calendar_today</span>
                      ${p.waktu}
                    </span>
                    <span class="proker-meta-bullet">&bull;</span>
                    <span class="proker-meta-item">
                      <span class="material-symbols-outlined loc-icon" style="font-size:15px;">location_on</span>
                      ${p.tempat}
                    </span>
                    <span class="proker-meta-bullet">&bull;</span>
                    <span class="proker-meta-item">
                      <span class="material-symbols-outlined group-icon" style="font-size:15px;">group</span>
                      ${p.sasaran}
                    </span>
                  </div>

                  <div class="proker-tujuan-box">
                    <strong>Tujuan:</strong> ${p.tujuan}
                  </div>

                  ${p.deskripsiRealisasi ? `
                    <div style="background:#f0fdf4;border-left:3px solid #057a55;padding:8px 12px;font-size:11.5px;color:#065f46;border-radius:4px;margin-top:6px;">
                      <strong>Catatan LPJ:</strong> ${p.deskripsiRealisasi}
                    </div>
                  ` : ''}

                  <div class="proker-card-footer">
                    <div class="proker-rincian">Rincian: <em>${p.rincianBiaya || '-'}</em></div>
                    <div class="proker-footer-right">
                      <div class="proker-est-biaya">
                        Est. RAB: Rp ${(p.estBiaya || 0).toLocaleString('id-ID')}
                        ${p.realisasiBiaya ? ` &bull; <span style="color:#1e40af;">Realisasi: Rp ${(p.realisasiBiaya || 0).toLocaleString('id-ID')}</span>` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            `;
    }).join('')}
        </div>
        ${paginationHtml}
      </div>
    `;
  }
  } // Close outer timeline view else block

  const viewContainer = document.getElementById('viewProker');
  if (viewContainer) {
    viewContainer.innerHTML = `
      <!-- ULTRA-COMPACT HEADER BAR (HEMAT RUANG VERTIKAL) -->
      <div class="flex items-center justify-between gap-2.5 bg-white dark:bg-slate-800/80 p-3 sm:p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-xs">
        <!-- Sisi Kiri: Tombol Back + Judul + Badge Angka -->
        <div class="flex items-center gap-2 sm:gap-3 min-w-0">
          <button type="button" class="btnBackToDashboardBreadcrumb p-1.5 -ml-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0" title="Kembali ke Dashboard">
            <span class="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div class="flex items-center gap-2 min-w-0">
            <div class="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-200/50 dark:border-blue-800/50">
              <span class="material-symbols-outlined text-[19px]">event_note</span>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h1 class="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate">Program Kerja</h1>
                <span class="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-[11px] border border-blue-200 dark:border-blue-800/50 shrink-0">
                  ${stats.total} Agenda <span class="hidden sm:inline font-normal text-slate-400 dark:text-slate-500">(${stats.totalTerlaksana} Selesai)</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- Sisi Kanan: Tombol Tambah Proker Ramping -->
        ${isSuper ? `
          <button type="button" id="btnTambahProkerBaru" class="shrink-0 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer" title="${isKmmActive ? 'Tambah Program Kerja KMM' : 'Tambah Program Kerja'}">
            <span class="material-symbols-outlined text-[17px]">add_circle</span>
            <span>Tambah</span>
          </button>
        ` : ''}
      </div>

      <!-- Main Card Body -->
      <div class="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5 shadow-sm space-y-4">
        <div style="display:flex;flex-direction:column;gap:14px;">
          ${categoryTabsHtml}
          ${statsHtml}
          ${filterHtml}
          ${contentHtml}
        </div>
      </div>
    `;

    viewContainer.querySelectorAll('.btnBackToDashboardBreadcrumb').forEach(b => {
      b.addEventListener('click', showDashboardHomePage);
    });
  } else {
    openModal('Program Kerja Tahunan PPG Solo Selatan', 'event_note', `
      <div style="display:flex;flex-direction:column;gap:16px;">
        ${isSuper ? `
          <div class="flex justify-end gap-2">
            <button type="button" id="btnTambahProkerBaru" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer" title="${isKmmActive ? 'Tambah Program Kerja KMM' : 'Tambah Program Kerja'}">
              <span class="material-symbols-outlined text-[17px]">add_circle</span>
              <span>Tambah</span>
            </button>
          </div>
        ` : ''}
        ${categoryTabsHtml}
        ${statsHtml}
        ${filterHtml}
        ${contentHtml}
      </div>
    `, 'wide');
  }

  const prokerContainer = viewContainer || modalBody;

  // Fase 2: dropdown custom pada filter drawer Bidang (desktop + mobile sheet)
  if (prokerContainer?.querySelectorAll) {
    enhanceSelects(prokerContainer, '[id^="selectProkerDrawerBidang_"]');
  }

  // Event Listeners
  // 1. Kategori Switcher (PPG vs KMM)
  document.getElementById('catTabPpg')?.addEventListener('click', () => {
    currentActiveKategori = 'PPG';
    renderProkerModal('all', 'all', '', activeTab, 1, false, 'PPG', filterTahun);
  });

  document.getElementById('catTabKmm')?.addEventListener('click', () => {
    currentActiveKategori = 'KMM';
    renderProkerModal('all', 'all', '', activeTab, 1, false, 'KMM', filterTahun);
  });

  // Auto-scroll tab aktif ke posisi terlihat pada tampilan mobile
  const activeCatBtn = isKmmActive ? document.getElementById('catTabKmm') : document.getElementById('catTabPpg');
  if (activeCatBtn && typeof window !== 'undefined' && window.innerWidth <= 768) {
    try {
      activeCatBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    } catch (e) { }
  }

  // 2. Pencarian & Filter (Dengan debounce 300ms & Enter key agar mulus)
  const searchInput = document.getElementById('inputProkerSearch');
  if (searchInput) {
    if (searchQuery && window.innerWidth >= 768) {
      searchInput.focus();
      const val = searchInput.value;
      searchInput.value = '';
      searchInput.value = val;
    }
    let prokerSearchTimer = null;
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value;
      clearTimeout(prokerSearchTimer);
      prokerSearchTimer = setTimeout(async () => {
        await renderProkerModal(filterBidang, filterStatus, q, activeTab, 1, false, currentActiveKategori, filterTahun);
        refocusSearchInput('inputProkerSearch');
      }, 300);
    });
    searchInput.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter') {
        clearTimeout(prokerSearchTimer);
        await renderProkerModal(filterBidang, filterStatus, e.target.value, activeTab, 1, false, currentActiveKategori, filterTahun);
        refocusSearchInput('inputProkerSearch');
      }
    });
  }

  // Pills tahun di baris kontrol: klik untuk filter tahun itu, klik lagi untuk semua tahun.
  document.querySelectorAll('[data-proker-year-toolbar]').forEach(btn => {
    btn.addEventListener('click', () => {
      const y = btn.dataset.prokerYearToolbar;
      const nextTahun = String(filterTahun) === String(y) ? 'all' : y;
      renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, 1, false, currentActiveKategori, nextTahun);
    });
  });

  // Summary bar klik untuk perbandingan RAB antar tahun (desktop + chip mobile).
  document.querySelectorAll('.rab-compare-trigger').forEach(el => {
    const openRabModal = () => renderRabComparisonModal(undefined, undefined, !!el.closest('#modalBody'));
    el.addEventListener('click', openRabModal);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRabModal(); }
    });
  });

  // 3. Multi-Level Filter Drawer & Popup Event Listeners
  document.getElementById('btnOpenFilterProker')?.addEventListener('click', () => {
    toggleProkerFilterDrawer(true);
  });
  document.getElementById('btnFloatingFilterProkerMobile')?.addEventListener('click', () => {
    toggleProkerFilterDrawer(true);
  });
  document.querySelectorAll('.btnCloseFilterProkerDrawer').forEach(btn => {
    btn.addEventListener('click', () => toggleProkerFilterDrawer(false));
  });
  document.getElementById('filterProkerOverlayBackdrop')?.addEventListener('click', () => {
    toggleProkerFilterDrawer(false);
  });

  // Reset Button Group (Icon panah berputar di sebelah Filter button)
  document.getElementById('btnResetProkerFilters')?.addEventListener('click', () => {
    toggleProkerFilterDrawer(false);
    renderProkerModal('all', 'all', '', activeTab, 1, false, currentActiveKategori, 'all');
  });
  document.querySelectorAll('.btnResetFilterProkerDrawer').forEach(btn => {
    btn.addEventListener('click', () => {
      toggleProkerFilterDrawer(false);
      renderProkerModal('all', 'all', '', activeTab, 1, false, currentActiveKategori, 'all');
    });
  });

  // Chip remove triggers
  document.querySelectorAll('[data-remove-proker-filter]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const fType = btn.dataset.removeProkerFilter;
      let newTahun = filterTahun;
      let newStatus = filterStatus;
      let newBidang = filterBidang;
      if (fType === 'tahun') newTahun = 'all';
      if (fType === 'status') newStatus = 'all';
      if (fType === 'bidang') newBidang = 'all';
      const showArchArg = fType === 'tahun' ? false : prokerShowArchived;
      const onlyArchArg = fType === 'tahun' ? false : prokerArchiveOnly;
      renderProkerModal(newBidang, newStatus, searchQuery, activeTab, 1, false, currentActiveKategori, newTahun, showArchArg, onlyArchArg);
    });
  });

  // Drawer Draft Filters State
  let draftTahun = filterTahun;
  let draftStatus = filterStatus;
  let draftBidang = filterBidang;
  let draftKategori = currentActiveKategori;

  // Accordion Toggle inside Proker Drawers
  document.querySelectorAll('#filterProkerDesktopDrawer [data-toggle-accordion], #filterProkerMobileBottomSheet [data-toggle-accordion]').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.filter-accordion-item');
      if (item) item.classList.toggle('open');
    });
  });

  // Radio Kategori
  document.querySelectorAll('input[name^="prokerKategoriRadio_"]').forEach(r => {
    r.addEventListener('change', (e) => {
      draftKategori = e.target.value;
      document.querySelectorAll(`input[name^="prokerKategoriRadio_"][value="${draftKategori}"]`).forEach(el => el.checked = true);
    });
  });

  // Pills Tahun
  document.querySelectorAll('[data-proker-tahun]').forEach(btn => {
    btn.addEventListener('click', () => {
      draftTahun = btn.dataset.prokerTahun;
      document.querySelectorAll('[data-proker-tahun]').forEach(b => {
        b.classList.toggle('selected', b.dataset.prokerTahun === draftTahun);
      });
    });
  });

  // Pills Status
  document.querySelectorAll('[data-proker-status]').forEach(btn => {
    btn.addEventListener('click', () => {
      draftStatus = btn.dataset.prokerStatus;
      document.querySelectorAll('[data-proker-status]').forEach(b => {
        b.classList.toggle('selected', b.dataset.prokerStatus === draftStatus);
      });
    });
  });

  // Select Bidang (native + custom dropdown sinkron dua arah)
  document.querySelectorAll('[id^="selectProkerDrawerBidang_"]').forEach(sel => {
    sel.addEventListener('change', (e) => {
      draftBidang = e.target.value;
      document.querySelectorAll('[id^="selectProkerDrawerBidang_"]').forEach(s => {
        if (s !== e.target) {
          s.value = draftBidang;
          refreshSelect(s);
        }
      });
      refreshSelect(sel);
    });
  });

  // Apply Buttons
  document.querySelectorAll('.btnApplyFilterProkerDrawer').forEach(btn => {
    btn.addEventListener('click', () => {
      toggleProkerFilterDrawer(false);
      renderProkerModal(draftBidang, draftStatus, searchQuery, activeTab, 1, false, draftKategori, draftTahun, prokerShowArchived, prokerArchiveOnly);
    });
  });

  // Dropdown Download & Ekspor
  const btnDownloadDropdown = document.getElementById('btnProkerDownloadDropdown');
  const prokerDownloadMenu = document.getElementById('prokerDownloadMenu');
  if (btnDownloadDropdown && prokerDownloadMenu) {
    btnDownloadDropdown.addEventListener('click', (e) => {
      e.stopPropagation();
      const isExpanded = btnDownloadDropdown.getAttribute('aria-expanded') === 'true';
      btnDownloadDropdown.setAttribute('aria-expanded', !isExpanded);
      prokerDownloadMenu.classList.toggle('hidden', isExpanded);
    });

    prokerDownloadMenu.addEventListener('click', () => {
      prokerDownloadMenu.classList.add('hidden');
      btnDownloadDropdown.setAttribute('aria-expanded', 'false');
    });

    document.addEventListener('click', (e) => {
      if (!prokerDownloadMenu.contains(e.target) && e.target !== btnDownloadDropdown) {
        prokerDownloadMenu.classList.add('hidden');
        btnDownloadDropdown.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // 3. Tombol Ekspor Excel/CSV, Import Wizard & Cetak Dokumen
  document.getElementById('btnExportXlsx')?.addEventListener('click', () => {
    exportProkerXlsx(currentActiveKategori);
  });

  document.getElementById('btnPrintLpjTahunan')?.addEventListener('click', () => {
    printProkerLpjTahunan(currentActiveKategori);
  });

  document.getElementById('btnPrintTable')?.addEventListener('click', () => {
    printProkerTable(currentActiveKategori);
  });

  document.getElementById('btnPrintPlenoGabungan')?.addEventListener('click', () => {
    printProkerBukuPlenoLengkap();
  });

  // 4. View Switcher (Tabel vs Timeline)
  document.getElementById('tabViewTable')?.addEventListener('click', () => {
    renderProkerModal(filterBidang, filterStatus, searchQuery, 'table', currentPage, false, currentActiveKategori, filterTahun);
  });

  document.getElementById('tabViewTimeline')?.addEventListener('click', () => {
    renderProkerModal(filterBidang, filterStatus, searchQuery, 'timeline', currentPage, false, currentActiveKategori, filterTahun);
  });

  // 5. Standar Default Pagination Bar
  const modalPaginWrap = prokerContainer.querySelector('#prokerModalPaginationWrap');
  if (modalPaginWrap) {
    renderPaginationBar({
      container: modalPaginWrap,
      currentPage: currentPage,
      totalItems: totalItems,
      pageSize: prokerModalPageSize,
      pageSizeOptions: [10, 25, 50, 100],
      itemName: 'program',
      maxVisiblePages: 5,
      showPageSize: true,
      showInfo: true,
      onPageChange: (newPage) => {
        renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, newPage, false, currentActiveKategori, filterTahun);
      },
      onPageSizeChange: (newSize) => {
        prokerModalPageSize = newSize;
        renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, 1, false, currentActiveKategori, filterTahun);
      }
    });
  }

  // 6. Tambah Program Kerja Baru
  document.getElementById('btnTambahProkerBaru')?.addEventListener('click', () => {
    renderAddEditProkerForm(null, currentActiveKategori);
  });

  // Fase 10: quick select realisasi per baris tabel (select plain).
  enhanceSelects(prokerContainer, '.proker-realisasi-quick-select', { plain: true });

  // Aksi Cepat Pergantian Realisasi Proker (Terlaksana / Belum Terlaksana) Langsung Tersimpan
  prokerContainer.querySelectorAll('.proker-realisasi-quick-select').forEach(select => {
    select.addEventListener('change', async (e) => {
      const pId = select.dataset.id;
      const newStatus = select.value;
      await updateRealisasiProker(pId, { realisasiStatus: newStatus });
      showToast(`Realisasi program diubah menjadi "${newStatus === 'terlaksana' ? 'Terlaksana' : 'Belum Terlaksana'}"`, 'info');
      renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, currentPage, false, currentActiveKategori, filterTahun);
      renderInlineProkerWidget();
      appHooks.renderUserProfile();
    });
  });

  // Tombol Detail / Mode Pleno (Menayangkan Agenda Terpilih)
  prokerContainer.querySelectorAll('.btn-proker-preview').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pId = btn.dataset.id;
      renderProkerPresentationModal(pId, filtered);
    });
  });

  // Menu Titik 3 Kolom Aksi Tabel Proker (Detail, Edit, Lapor LPJ, Delete)
  prokerContainer.querySelectorAll('.btn-proker-action-dots').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pId = btn.dataset.id;
      const targetMenu = prokerContainer.querySelector(`.proker-table-action-menu[data-id="${pId}"]`);

      // Tutup menu lain yang terbuka
      prokerContainer.querySelectorAll('.proker-table-action-menu').forEach(m => {
        if (m !== targetMenu) m.classList.add('hidden');
      });

      if (targetMenu) {
        // Cek posisi apakah di dekat batas bawah viewport agar menu tidak terpotong
        const rect = btn.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        if (spaceBelow < 185) {
          targetMenu.classList.add('drop-up');
        } else {
          targetMenu.classList.remove('drop-up');
        }
        targetMenu.classList.toggle('hidden');
      }
    });
  });

  // Tutup menu aksi saat klik di luar (gunakan global guard agar tidak stacking)
  if (!window._prokerMenuCloseListenerBound) {
    window._prokerMenuCloseListenerBound = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.proker-table-action-wrap')) {
        document.querySelectorAll('.proker-table-action-menu').forEach(m => m.classList.add('hidden'));
      }
    });
  }

  // Aksi Tabel: Detail & Pleno
  prokerContainer.querySelectorAll('.btn-table-action-preview').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      prokerContainer.querySelectorAll('.proker-table-action-menu').forEach(m => m.classList.add('hidden'));
      const pId = btn.dataset.id;
      renderProkerPresentationModal(pId, filtered);
    });
  });

  // Aksi Tabel: Edit Program
  prokerContainer.querySelectorAll('.btn-table-action-edit').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      prokerContainer.querySelectorAll('.proker-table-action-menu').forEach(m => m.classList.add('hidden'));
      const pId = btn.dataset.id;
      const prokerItem = prokerList.find(p => p.id === pId);
      if (prokerItem) renderAddEditProkerForm(prokerItem, currentActiveKategori);
    });
  });

  // Aksi Tabel: Lapor LPJ
  prokerContainer.querySelectorAll('.btn-table-action-lpj').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      prokerContainer.querySelectorAll('.proker-table-action-menu').forEach(m => m.classList.add('hidden'));
      const pId = btn.dataset.id;
      const prokerItem = prokerList.find(p => p.id === pId);
      if (prokerItem) renderLaporRealisasiModal(prokerItem);
    });
  });

  // Aksi Tabel: Duplikat ke tahun berikutnya
  prokerContainer.querySelectorAll('.btn-table-action-duplicate').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      prokerContainer.querySelectorAll('.proker-table-action-menu').forEach(m => m.classList.add('hidden'));
      const pId = btn.dataset.id;
      const prokerItem = prokerList.find(p => p.id === pId);
      if (prokerItem) confirmDuplicateProker(prokerItem);
    });
  });

  // Aksi Tabel: Hapus Program
  prokerContainer.querySelectorAll('.btn-table-action-delete').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      prokerContainer.querySelectorAll('.proker-table-action-menu').forEach(m => m.classList.add('hidden'));
      const pId = btn.dataset.id;
      const pTitle = btn.dataset.name || 'Program Kerja';

      showConfirmModal({
        title: 'Hapus Program Kerja',
        message: `Apakah Anda yakin ingin menghapus kegiatan "${pTitle}"? Tindakan ini tidak dapat dibatalkan.`,
        icon: 'delete',
        iconBg: 'var(--red-light)',
        iconColor: 'var(--red)',
        confirmText: 'Ya, Hapus',
        confirmBtnColor: 'var(--red)',
        onConfirm: async () => {
          await deleteProker(pId);
          showToast(`Program kerja "${pTitle}" berhasil dihapus`, 'success');
          renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, currentPage, false, currentActiveKategori, filterTahun);
          renderInlineProkerWidget();
          appHooks.renderUserProfile();
        }
      });
    });
  });

  // Aksi Tabel: Arsipkan / Kembalikan dari Arsip
  prokerContainer.querySelectorAll('.btn-table-action-archive').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      prokerContainer.querySelectorAll('.proker-table-action-menu').forEach(m => m.classList.add('hidden'));
      const pId = btn.dataset.id;
      const isArchived = btn.dataset.archived === 'true';
      const prokerItem = prokerList.find(p => p.id === pId);
      const pTitle = prokerItem ? prokerItem.kegiatan : 'Program Kerja';

      showConfirmModal({
        title: isArchived ? 'Kembalikan dari Arsip' : 'Arsipkan Program Kerja',
        message: isArchived
          ? `Program kerja "${pTitle}" akan dikembalikan ke daftar aktif.`
          : `Program kerja "${pTitle}" akan diarsipkan dan disembunyikan dari tampilan utama. Data masih dapat diakses melalui filter arsip.`,
        icon: isArchived ? 'unarchive' : 'archive',
        iconBg: isArchived ? 'var(--green-light)' : 'var(--amber-light)',
        iconColor: isArchived ? 'var(--green)' : 'var(--amber)',
        confirmText: isArchived ? 'Ya, Kembalikan' : 'Ya, Arsipkan',
        confirmBtnColor: isArchived ? 'var(--green)' : 'var(--amber)',
        onConfirm: async () => {
          if (isArchived) {
            await restoreProker(pId);
            showToast(`Program kerja "${pTitle}" dikembalikan dari arsip`, 'success');
          } else {
            await archiveProker(pId);
            showToast(`Program kerja "${pTitle}" diarsipkan`, 'success');
          }
          renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, currentPage, false, currentActiveKategori, filterTahun, showArchived);
          renderInlineProkerWidget();
          appHooks.renderUserProfile();
        }
      });
    });
  });

  // Update UI untuk bulk action bar
  function updateBulkActionUI() {
    const bar = document.getElementById('prokerBulkActionBar');
    const btnArchive = document.getElementById('btnProkerBulkArchive');
    const btnDelete = document.getElementById('btnProkerBulkDelete');
    const badgeArchive = document.getElementById('prokerBulkCountBadge');
    const badgeDelete = document.getElementById('prokerBulkDeleteBadge');
    const iconArchive = document.getElementById('prokerBulkActionIcon');
    const textArchive = document.getElementById('prokerBulkActionText');
    const chkAll = document.getElementById('chkProkerSelectAll');

    if (!bar || !btnArchive || !badgeArchive) return;

    const count = prokerSelectedIds.size;
    if (count > 0) {
      bar.style.display = 'flex';
      badgeArchive.textContent = count;
      badgeDelete.textContent = count;

      const anyArchived = Array.from(prokerSelectedIds).some(id => {
        const p = paginatedItems.find(x => x.id === id);
        return p && p.is_archived;
      });
      if (anyArchived) {
        btnArchive.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 text-green-800 dark:text-green-200 font-bold text-xs hover:bg-green-100 dark:hover:bg-green-900/50 transition-all';
        iconArchive.textContent = 'unarchive';
        iconArchive.style.color = '#059669';
        textArchive.textContent = 'Kembalikan Terpilih';
      } else {
        btnArchive.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-bold text-xs hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all';
        iconArchive.textContent = 'archive';
        iconArchive.style.color = '#ca8a04';
        textArchive.textContent = 'Arsipkan Terpilih';
      }
    } else {
      bar.style.display = 'none';
    }

    if (chkAll) {
      chkAll.checked = count > 0 && count === paginatedItems.length;
    }
  }

  // Global Archive Toggle Button — siklus: Aktif → Semua → Hanya Arsip → Aktif
  const btnToggleArchive = document.getElementById('btnToggleProkerArchive');
  if (btnToggleArchive) {
    btnToggleArchive.addEventListener('click', () => {
      let nextShow = true;
      let nextOnly = false;
      if (prokerArchiveOnly) {
        nextShow = false; nextOnly = false;
      } else if (prokerShowArchived) {
        nextShow = true; nextOnly = true;
      }
      prokerShowArchived = nextShow;
      prokerArchiveOnly = nextOnly;
      renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, 1, false, currentActiveKategori, filterTahun, nextShow, nextOnly);
    });
  }

  // Select All Checkbox
  const chkSelectAll = document.getElementById('chkProkerSelectAll');
  if (chkSelectAll) {
    chkSelectAll.addEventListener('change', (e) => {
      const checked = e.target.checked;
      prokerSelectedIds = new Set();
      if (checked) {
        paginatedItems.forEach(p => prokerSelectedIds.add(p.id));
      }
      updateBulkActionUI();
      renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, currentPage, false, currentActiveKategori, filterTahun, showArchived);
    });
  }

  // Individual Row Checkboxes
  prokerContainer.querySelectorAll('.chkProkerRow').forEach(chk => {
    chk.addEventListener('change', (e) => {
      const id = e.target.dataset.id;
      if (e.target.checked) {
        prokerSelectedIds.add(id);
      } else {
        prokerSelectedIds.delete(id);
        if (chkSelectAll) chkSelectAll.checked = false;
      }
      updateBulkActionUI();
    });
  });

  // Bulk Archive Button
  const btnBulkArchive = document.getElementById('btnProkerBulkArchive');
  const btnBulkCancel = document.getElementById('btnProkerBulkCancel');
  if (btnBulkArchive) {
    btnBulkArchive.addEventListener('click', async () => {
      const selectedItems = paginatedItems.filter(p => prokerSelectedIds.has(p.id));
      if (selectedItems.length === 0) return;

      const anyArchived = selectedItems.some(p => p.is_archived);
      const action = anyArchived ? 'Kembalikan dari Arsip' : 'Arsipkan';
      const icon = anyArchived ? 'unarchive' : 'archive';

      showConfirmModal({
        title: `Bulk ${action}`,
        message: `Yakin ingin ${action.toLowerCase()} ${selectedItems.length} program kerja terpilih sekaligus?`,
        icon: icon,
        iconBg: anyArchived ? 'var(--green-light)' : 'var(--amber-light)',
        iconColor: anyArchived ? 'var(--green)' : 'var(--amber)',
        confirmText: `Ya, ${action}`,
        confirmBtnColor: anyArchived ? 'var(--green)' : 'var(--amber)',
        onConfirm: async () => {
          for (const p of selectedItems) {
            if (p.is_archived) {
              await restoreProker(p.id);
            } else {
              await archiveProker(p.id);
            }
          }
          prokerSelectedIds.clear();
          updateBulkActionUI();
          renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, 1, false, currentActiveKategori, filterTahun, showArchived);
          renderInlineProkerWidget();
          appHooks.renderUserProfile();
          showToast(`${selectedItems.length} program kerja berhasil ${anyArchived ? 'dikembalikan' : 'diarsipkan'}`, 'success');
        }
      });
    });
  }

  if (btnBulkCancel) {
    btnBulkCancel.addEventListener('click', () => {
      prokerSelectedIds.clear();
      updateBulkActionUI();
      renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, currentPage, false, currentActiveKategori, filterTahun, showArchived);
    });
  }

  // BULK DELETE — superadmin only
  const btnBulkDelete = document.getElementById('btnProkerBulkDelete');
  if (btnBulkDelete) {
    btnBulkDelete.addEventListener('click', async () => {
      const selectedItems = prokerList.filter(p => prokerSelectedIds.has(p.id));
      if (selectedItems.length === 0) return;

      showConfirmModal({
        title: `Hapus Permanen ${selectedItems.length} Program`,
        message: `Yakin ingin menghapus ${selectedItems.length} program kerja terpilih? Tindakan ini permanen dan tidak dapat dibatalkan. Data juga akan dihapus dari Supabase.`,
        icon: 'delete',
        iconBg: 'var(--red-light)',
        iconColor: 'var(--red)',
        confirmText: 'Ya, Hapus Permanen',
        confirmBtnColor: 'var(--red)',
        onConfirm: async () => {
          const result = deleteProkerBatch(selectedItems.map(p => p.id));
          prokerSelectedIds.clear();
          updateBulkActionUI();
          renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, 1, false, currentActiveKategori, filterTahun, showArchived);
          renderInlineProkerWidget();
          appHooks.renderUserProfile();
          showToast(`${selectedItems.length} program kerja berhasil dihapus permanen`, 'success');
        }
      });
    });
  }

  // Tombol Pelaporan LPJ & Realisasi Dana Khusus
  prokerContainer.querySelectorAll('.btn-proker-lpj').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pId = btn.dataset.id;
      const prokerItem = prokerList.find(p => p.id === pId);
      if (prokerItem) renderLaporRealisasiModal(prokerItem);
    });
  });

  // Mobile View: Menjadikan seluruh baris proker tombol nyaman di jari yang langsung masuk ke mode pleno
  prokerContainer.querySelectorAll('.proker-card-item').forEach(card => {
    card.addEventListener('click', (e) => {
      if (window.innerWidth <= 768) {
        if (e.target.closest('.btn-proker-edit') || e.target.closest('.btn-proker-del') || e.target.closest('.proker-card-action-split')) {
          return;
        }
        const pId = card.dataset.id;
        if (pId) {
          renderProkerPresentationModal(pId, filtered);
        }
      }
    });
  });

  // Menu Titik 3 Vertikal pada Kartu Timeline (Desktop & Mobile): Edit Program, Lapor LPJ, Hapus
  const removeCardDotsMenu = () => document.getElementById('prokerCardFloatingMenu')?.remove();
  removeCardDotsMenu();

  prokerContainer.querySelectorAll('.btn-proker-card-dots').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pId = btn.dataset.id;
      const existing = document.getElementById('prokerCardFloatingMenu');
      if (existing && existing.dataset.id === pId) {
        removeCardDotsMenu();
        return;
      }
      removeCardDotsMenu();

      const prokerItem = prokerList.find(item => item.id === pId);
      if (!prokerItem) return;

      const menu = document.createElement('div');
      menu.id = 'prokerCardFloatingMenu';
      menu.dataset.id = pId;
      menu.className = 'fixed z-[99999] min-w-[175px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 flex flex-col gap-0.5';
      menu.innerHTML = `
        <button type="button" data-act="edit" class="flex items-center gap-2 w-full px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer">
          <span class="material-symbols-outlined text-[16px] text-blue-600 dark:text-blue-400">edit_note</span>
          <span>Edit Program</span>
        </button>
        <button type="button" data-act="lpj" class="flex items-center gap-2 w-full px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer">
          <span class="material-symbols-outlined text-[16px] text-emerald-600 dark:text-emerald-400">fact_check</span>
          <span>Lapor LPJ</span>
        </button>
        <button type="button" data-act="duplicate" class="flex items-center gap-2 w-full px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer">
          <span class="material-symbols-outlined text-[16px] text-indigo-600 dark:text-indigo-400">content_copy</span>
          <span>Duplikat ke ${getDuplicateTargetYear(prokerItem)}</span>
        </button>
        <div class="h-px bg-slate-200 dark:bg-slate-700 my-0.5"></div>
        <button type="button" data-act="delete" class="flex items-center gap-2 w-full px-2.5 py-2 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-left cursor-pointer">
          <span class="material-symbols-outlined text-[16px]">delete</span>
          <span>Hapus</span>
        </button>
      `;
      document.body.appendChild(menu);

      const rect = btn.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const top = (rect.bottom + menuRect.height + 10 > window.innerHeight)
        ? Math.max(8, rect.top - menuRect.height - 6)
        : rect.bottom + 6;
      const left = Math.min(window.innerWidth - menuRect.width - 8, Math.max(8, rect.right - menuRect.width));
      menu.style.top = `${top}px`;
      menu.style.left = `${left}px`;

      menu.querySelector('[data-act="edit"]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeCardDotsMenu();
        renderAddEditProkerForm(prokerItem, currentActiveKategori);
      });
      menu.querySelector('[data-act="lpj"]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeCardDotsMenu();
        renderLaporRealisasiModal(prokerItem);
      });
      menu.querySelector('[data-act="duplicate"]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeCardDotsMenu();
        confirmDuplicateProker(prokerItem);
      });
      menu.querySelector('[data-act="delete"]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeCardDotsMenu();
        showConfirmModal({
          title: 'Hapus Program Kerja',
          message: `Apakah Anda yakin ingin menghapus kegiatan "${prokerItem.kegiatan}"? Tindakan ini tidak dapat dibatalkan.`,
          icon: 'delete',
          iconBg: 'var(--red-light)',
          iconColor: 'var(--red)',
          confirmText: 'Ya, Hapus',
          confirmBtnColor: 'var(--red)',
          onConfirm: async () => {
            await deleteProker(prokerItem.id);
            showToast(`Program kerja "${prokerItem.kegiatan}" berhasil dihapus`, 'success');
            renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, currentPage, false, currentActiveKategori, filterTahun);
            renderInlineProkerWidget();
            appHooks.renderUserProfile();
          }
        });
      });

      const closeMenuOutside = (evOut) => {
        if (!menu.contains(evOut.target) && !btn.contains(evOut.target)) {
          removeCardDotsMenu();
          document.removeEventListener('click', closeMenuOutside);
        }
      };
      setTimeout(() => document.addEventListener('click', closeMenuOutside), 0);
    });
  });

  prokerContainer.querySelectorAll('.proker-card-header').forEach(header => {
    header.addEventListener('click', (e) => {
      if (e.target.closest('.btn-proker-edit') || e.target.closest('.btn-proker-del') || e.target.closest('.btn-proker-lpj') || e.target.closest('.btn-proker-preview') || e.target.closest('.proker-card-action-split')) {
        return;
      }
      const card = header.closest('.proker-card-item');
      if (!card) return;

      if (window.innerWidth <= 768) {
        const pId = card.dataset.id;
        if (pId) {
          renderProkerPresentationModal(pId, filtered);
        }
      } else {
        card.classList.toggle('is-collapsed');
        const isCol = card.classList.contains('is-collapsed');
        header.setAttribute('aria-expanded', isCol ? 'false' : 'true');
      }
    });

    header.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        header.click();
      }
    });
  });

  prokerContainer.querySelectorAll('.btn-proker-edit').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const pId = btn.dataset.id;
      const prokerItem = prokerList.find(p => p.id === pId);
      if (prokerItem) renderAddEditProkerForm(prokerItem, currentActiveKategori);
    });
  });

  prokerContainer.querySelectorAll('.btn-proker-del').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const pId = btn.dataset.id;
      const pTitle = btn.dataset.title;

      showConfirmModal({
        title: 'Hapus Program Kerja',
        message: `Apakah Anda yakin ingin menghapus program "${pTitle}" dari agenda tahunan?`,
        icon: 'delete_forever',
        iconBg: 'var(--red-light)',
        iconColor: 'var(--red)',
        confirmText: 'Ya, Hapus',
        confirmBtnColor: 'var(--red)',
        onConfirm: async () => {
          await deleteProker(pId);
          showToast(`Program kerja "${pTitle}" berhasil dihapus`, 'success');
          renderProkerModal(filterBidang, filterStatus, searchQuery, activeTab, currentPage, false, currentActiveKategori, filterTahun);
          renderInlineProkerWidget();
          appHooks.renderUserProfile();
        }
      });
    });
  });
}


export function renderProkerPresentationModal(prokerId, contextList = null) {
  let list = contextList && contextList.length > 0 ? contextList : getProkerList();
  list = [...list].sort((a, b) => (a.no || 0) - (b.no || 0));
  if (list.length === 0) return;

  const currIdx = list.findIndex(item => String(item.id) === String(prokerId));
  const currentIndex = currIdx !== -1 ? currIdx : 0;
  const currentItem = list[currentIndex];
  if (!currentItem) return;

  const prevItem = currentIndex > 0 ? list[currentIndex - 1] : null;
  const nextItem = currentIndex < list.length - 1 ? list[currentIndex + 1] : null;

  const isSuper = Boolean(currentUser && (currentUser.isSuperadmin || currentUser.tingkatan === 'daerah'));
  const isTerlaksana = currentItem.realisasiStatus === 'terlaksana';
  const estVal = currentItem.estBiaya || 0;
  const realVal = currentItem.realisasiBiaya || 0;
  const diffVal = estVal - realVal;

  let efficiencyHtml = '';
  let trendIcon = 'trending_down';
  if (realVal === 0 && !isTerlaksana) {
    efficiencyHtml = `<span style="color:var(--text-muted);font-weight:700;">Belum Terealisasi</span>`;
    trendIcon = 'savings';
  } else if (diffVal > 0) {
    const pct = estVal > 0 ? Math.round((diffVal / estVal) * 100) : 0;
    efficiencyHtml = `<span style="color:#057a55;font-weight:800;">+Rp ${diffVal.toLocaleString('id-ID')} (hemat ${pct}%)</span>`;
    trendIcon = 'trending_down';
  } else if (diffVal < 0) {
    const pct = estVal > 0 ? Math.round((Math.abs(diffVal) / estVal) * 100) : 0;
    efficiencyHtml = `<span style="color:#c81e1e;font-weight:800;">-Rp ${Math.abs(diffVal).toLocaleString('id-ID')} (lebih ${pct}%)</span>`;
    trendIcon = 'trending_up';
  } else if (diffVal === 0 && realVal > 0) {
    efficiencyHtml = `<span style="color:#0284c7;font-weight:800;">Tepat Sesuai RAB (Rp 0)</span>`;
    trendIcon = 'check_circle';
  } else {
    efficiencyHtml = `<span style="color:var(--text-muted);font-weight:700;">Tanpa Anggaran (Rp 0)</span>`;
    trendIcon = 'savings';
  }

  const statusLabels = {
    'planned': 'Direncanakan',
    'ongoing': 'Sedang Berlangsung',
    'upcoming': 'Akan Datang',
    'done': 'Selesai'
  };
  let currentStatusKey = currentItem.status || 'planned';
  if (currentStatusKey === 'berjalan' || currentStatusKey === 'sedang_berlangsung') currentStatusKey = 'ongoing';
  else if (currentStatusKey === 'akan_datang') currentStatusKey = 'upcoming';
  else if (currentStatusKey === 'selesai') currentStatusKey = 'done';
  else if (!statusLabels[currentStatusKey]) currentStatusKey = 'planned';

  const statusLabel = statusLabels[currentStatusKey] || 'Direncanakan';

  const picText = currentItem.kategori === 'KMM'
    ? `Divisi ${currentItem.subBidang || 'Umum'}`
    : (currentItem.penanggungJawab || 'Sekretaris');

  const realisasiBadgeHtml = isTerlaksana
    ? `<span class="pleno-hero-badge is-terlaksana">
        <span class="material-symbols-outlined" style="font-size:16px;">check_circle</span>
        <span>TERLAKSANA</span>
      </span>`
    : `<span class="pleno-hero-badge is-belum">
        <span class="material-symbols-outlined" style="font-size:16px;">priority_high</span>
        <span>BELUM TERLAKSANA</span>
      </span>`;

  let overlay = document.getElementById('prokerPresentationOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'prokerPresentationOverlay';
    overlay.className = 'proker-presentation-backdrop';
    document.body.appendChild(overlay);
  }

  // Cleanup old global listeners
  if (window._plenoDocClickHandler) {
    document.removeEventListener('click', window._plenoDocClickHandler);
    window._plenoDocClickHandler = null;
  }

  function closePlenoPresentation() {
    if (overlay) {
      overlay.classList.remove('show');
      setTimeout(() => {
        if (overlay && overlay.parentNode && !overlay.classList.contains('show')) {
          overlay.innerHTML = '';
        }
      }, 250);
    }
    if (window._plenoKeyHandler) {
      window.removeEventListener('keydown', window._plenoKeyHandler);
      window._plenoKeyHandler = null;
    }
    if (window._plenoDocClickHandler) {
      document.removeEventListener('click', window._plenoDocClickHandler);
      window._plenoDocClickHandler = null;
    }
  }

  overlay.innerHTML = `
    <div class="proker-presentation-modal" role="dialog" aria-modal="true" aria-label="Mode Presentasi Program Kerja">
      <!-- HEADER PLENO (Pill Dropdown Status & Meatball di Kiri, Tombol Tutup di Kanan) -->
      <div class="proker-presentation-header">
        <div class="pleno-top-pill-container">
          <div class="pleno-unified-pill">
            <button type="button" class="pleno-pill-status-btn" id="btnPlenoStatusDrop" title="${isSuper ? 'Ubah Status Agenda' : 'Status Agenda'}">
              <span>${statusLabel.toUpperCase()}</span>
              ${isSuper ? '<span class="material-symbols-outlined" style="font-size:16px;">arrow_drop_down</span>' : ''}
            </button>
            ${isSuper ? `
              <div class="pleno-pill-divider"></div>
              <button type="button" class="pleno-pill-meatball-btn" id="btnPlenoMeatball" title="Menu Opsi Agenda (Edit, LPJ, Hapus)">
                <span class="material-symbols-outlined" style="font-size:18px;">more_horiz</span>
              </button>
            ` : ''}
          </div>

          <!-- Dropdown Ubah Status (Khusus Superadmin) -->
          ${isSuper ? `
            <div id="plenoStatusDropdownMenu" class="pleno-dropdown-panel hidden">
              <div class="pleno-dropdown-header">Ubah Status Agenda</div>
              <button type="button" class="pleno-dropdown-item ${currentStatusKey === 'planned' ? 'active' : ''}" data-status="planned">
                <span class="pleno-drop-dot" style="background:#6366f1;"></span>
                <span style="flex:1;">Direncanakan</span>
                ${currentStatusKey === 'planned' ? '<span class="material-symbols-outlined" style="font-size:16px;color:#6366f1;">check</span>' : ''}
              </button>
              <button type="button" class="pleno-dropdown-item ${currentStatusKey === 'ongoing' ? 'active' : ''}" data-status="ongoing">
                <span class="pleno-drop-dot" style="background:#10b981;"></span>
                <span style="flex:1;">Sedang Berlangsung</span>
                ${currentStatusKey === 'ongoing' ? '<span class="material-symbols-outlined" style="font-size:16px;color:#10b981;">check</span>' : ''}
              </button>
              <button type="button" class="pleno-dropdown-item ${currentStatusKey === 'upcoming' ? 'active' : ''}" data-status="upcoming">
                <span class="pleno-drop-dot" style="background:#f59e0b;"></span>
                <span style="flex:1;">Akan Datang</span>
                ${currentStatusKey === 'upcoming' ? '<span class="material-symbols-outlined" style="font-size:16px;color:#f59e0b;">check</span>' : ''}
              </button>
              <button type="button" class="pleno-dropdown-item ${currentStatusKey === 'done' ? 'active' : ''}" data-status="done">
                <span class="pleno-drop-dot" style="background:#64748b;"></span>
                <span style="flex:1;">Selesai</span>
                ${currentStatusKey === 'done' ? '<span class="material-symbols-outlined" style="font-size:16px;color:#64748b;">check</span>' : ''}
              </button>
            </div>

            <!-- Dropdown Meatball Menu (Edit, LPJ, Hapus) -->
            <div id="plenoMeatballDropdownMenu" class="pleno-dropdown-panel hidden" style="left: 60px;">
              <div class="pleno-dropdown-header">Aksi Agenda</div>
              <button type="button" class="pleno-dropdown-item" id="btnPlenoMenuEdit">
                <span class="material-symbols-outlined" style="font-size:18px;color:#2563eb;">edit</span>
                <span>Edit Program Kerja</span>
              </button>
              <button type="button" class="pleno-dropdown-item" id="btnPlenoMenuLpj">
                <span class="material-symbols-outlined" style="font-size:18px;color:#059669;">assignment_turned_in</span>
                <span>Lapor Realisasi (LPJ)</span>
              </button>
              <div style="border-top:1px solid var(--border);margin:4px 0;"></div>
              <button type="button" class="pleno-dropdown-item is-danger" id="btnPlenoMenuDel">
                <span class="material-symbols-outlined" style="font-size:18px;color:#dc2626;">delete</span>
                <span style="color:#dc2626;font-weight:700;">Hapus Program Kerja</span>
              </button>
            </div>
          ` : ''}
        </div>

        <button type="button" class="btn-pleno-close" id="btnPlenoClose" aria-label="Tutup Pleno" title="Tutup Mode Presentasi (Esc)">
          <span class="material-symbols-outlined" style="font-size:20px;">close</span>
        </button>
      </div>

      <!-- BODY PRESENTASI PROKER -->
      <div class="proker-presentation-body">
        <!-- HERO STATUS & JUDUL AGENDA (Tengah) -->
        <div class="pleno-hero-section">
          <div class="pleno-hero-tracker">PROGRAM KERJA</div>
          <h2 class="pleno-hero-title">${currentItem.kegiatan}</h2>
          <div class="pleno-hero-badge-wrap">
            ${realisasiBadgeHtml}
          </div>
          <div class="pleno-hero-meta">
            <span>Tingkat: <strong style="color:var(--text);">Daerah Solo Selatan</strong></span>
            <span>&bull;</span>
            <span>PIC: <strong style="color:var(--text);">${picText}</strong></span>
          </div>
        </div>

        <!-- MIDDLE SECTION: 2 KOLOM (Maksud & Tujuan, dan Waktu/Tempat/Sasaran) -->
        <div class="pleno-cards-grid">
          <!-- CARD KIRI: MAKSUD & TUJUAN KEGIATAN -->
          <div class="pleno-info-card">
            <div class="pleno-info-card-header">
              <span class="material-symbols-outlined" style="font-size:22px;color:#1e3a8a;">track_changes</span>
              <span>MAKSUD &amp; TUJUAN KEGIATAN</span>
            </div>
            <div class="pleno-info-card-body">
              ${currentItem.tujuan || currentItem.deskripsi || '<span style="color:var(--text-muted);font-style:italic;">Belum ada deskripsi maksud dan tujuan kegiatan.</span>'}
            </div>
          </div>

          <!-- CARD KANAN: WAKTU, TEMPAT & SASARAN -->
          <div class="pleno-info-card">
            <div class="pleno-agenda-list">
              <div class="pleno-agenda-item">
                <span class="material-symbols-outlined">calendar_today</span>
                <div class="pleno-agenda-text"><strong>Waktu:</strong> ${currentItem.waktu || '-'}</div>
              </div>
              <div class="pleno-agenda-item">
                <span class="material-symbols-outlined">location_on</span>
                <div class="pleno-agenda-text"><strong>Tempat:</strong> ${currentItem.tempat || '-'}</div>
              </div>
              <div class="pleno-agenda-item">
                <span class="material-symbols-outlined">group</span>
                <div class="pleno-agenda-text"><strong>Sasaran:</strong> ${currentItem.sasaran || '-'}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- BOTTOM SECTION: FULL-WIDTH KEUANGAN & RAB -->
        <div class="pleno-info-card pleno-finance-card">
          <div class="pleno-info-card-header">
            <span class="material-symbols-outlined" style="font-size:22px;color:#1e3a8a;">account_balance_wallet</span>
            <span>RENCANA ANGGARAN BIAYA (RAB) &amp; REALISASI KEUANGAN</span>
          </div>

          <div class="pleno-metric-boxes-grid">
            <!-- Box 1: Estimasi RAB -->
            <div class="pleno-metric-box mint-box">
              <div class="pleno-metric-icon mint-icon">
                <span class="material-symbols-outlined" style="font-size:20px;">receipt_long</span>
              </div>
              <div class="pleno-metric-content">
                <div class="pleno-metric-label">ESTIMASI (RAB)</div>
                <div class="pleno-metric-value">Rp ${estVal.toLocaleString('id-ID')}</div>
              </div>
            </div>

            <!-- Box 2: Realisasi -->
            <div class="pleno-metric-box blue-box">
              <div class="pleno-metric-icon blue-icon">
                <span class="material-symbols-outlined" style="font-size:20px;">account_balance_wallet</span>
              </div>
              <div class="pleno-metric-content">
                <div class="pleno-metric-label">REALISASI</div>
                <div class="pleno-metric-value">Rp ${realVal.toLocaleString('id-ID')}</div>
              </div>
            </div>

            <!-- Box 3: Efisiensi Dana -->
            <div class="pleno-metric-box gray-box">
              <div class="pleno-metric-icon gray-icon">
                <span class="material-symbols-outlined" style="font-size:26px;">${trendIcon}</span>
              </div>
              <div class="pleno-metric-content">
                <div class="pleno-metric-label">EFISIENSI DANA</div>
                <div class="pleno-metric-value" style="font-size:13.5px;">${efficiencyHtml}</div>
              </div>
            </div>
          </div>

          <div class="pleno-rincian-biaya-row">
            <div class="pleno-rincian-lbl">RINCIAN KOMPONEN BIAYA:</div>
            <div class="pleno-rincian-txt">${currentItem.rincianBiaya || '-'}</div>
          </div>
        </div>

        <!-- CARD 4: CATATAN EVALUASI & REALISASI LPJ (JIKA ADA) -->
        ${currentItem.deskripsiRealisasi ? `
          <div class="pleno-info-card pleno-lpj-card">
            <div class="pleno-info-card-header" style="color:#166534;">
              <span class="material-symbols-outlined" style="font-size:20px;color:#166534;">rate_review</span>
              <span>CATATAN EVALUASI &amp; REALISASI LPJ (HASIL FORUM)</span>
            </div>
            <div class="pleno-info-card-body" style="color:#065f46;">
              ${currentItem.deskripsiRealisasi}
            </div>
            ${currentItem.tglRealisasi ? `
              <div class="pleno-lpj-tgl">
                <span class="material-symbols-outlined" style="font-size:15px;">event_available</span>
                <span>Tanggal Pelaporan LPJ: ${currentItem.tglRealisasi}</span>
              </div>
            ` : ''}
          </div>
        ` : ''}
      </div>

      <!-- FOOTER SLIDE NAVIGATION -->
      <div class="proker-presentation-footer">
        <button type="button" class="btn-pleno-nav-dark" id="btnPlenoPrev" ${!prevItem ? 'disabled' : ''} title="Agenda Sebelumnya (Tombol Panah Kiri ←)">
          <span class="material-symbols-outlined" style="font-size:18px;">arrow_back</span>
          <span>Prev</span>
        </button>

        <div class="proker-pleno-counter-pill">
          <span class="counter-icon-box">
            <span class="material-symbols-outlined" style="font-size:15px;">slideshow</span>
          </span>
          <span>Agenda <strong>${currentIndex + 1}</strong> dari ${list.length}</span>
        </div>

        <button type="button" class="btn-pleno-nav-dark" id="btnPlenoNext" ${!nextItem ? 'disabled' : ''} title="Agenda Selanjutnya (Tombol Panah Kanan →)">
          <span>Next</span>
          <span class="material-symbols-outlined" style="font-size:18px;">arrow_forward</span>
        </button>
      </div>
    </div>
  `;

  requestAnimationFrame(() => {
    overlay.classList.add('show');
  });

  // Attach event handlers
  document.getElementById('btnPlenoClose')?.addEventListener('click', closePlenoPresentation);

  overlay.onclick = (e) => {
    if (e.target === overlay) {
      closePlenoPresentation();
    }
  };

  document.getElementById('btnPlenoPrev')?.addEventListener('click', () => {
    if (prevItem) {
      renderProkerPresentationModal(prevItem.id, list);
    }
  });

  document.getElementById('btnPlenoNext')?.addEventListener('click', () => {
    if (nextItem) {
      renderProkerPresentationModal(nextItem.id, list);
    }
  });

  // Dropdown controls
  const statusMenu = document.getElementById('plenoStatusDropdownMenu');
  const meatballMenu = document.getElementById('plenoMeatballDropdownMenu');

  const closeDropdowns = () => {
    statusMenu?.classList.add('hidden');
    meatballMenu?.classList.add('hidden');
  };

  window._plenoDocClickHandler = (e) => {
    if (!e.target.closest('.pleno-top-pill-container')) {
      closeDropdowns();
    }
  };
  document.addEventListener('click', window._plenoDocClickHandler);

  document.getElementById('btnPlenoStatusDrop')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!isSuper) {
      showToast('Hanya Superadmin / Pengurus Daerah yang memiliki akses mengubah status agenda.', 'warning');
      return;
    }
    meatballMenu?.classList.add('hidden');
    statusMenu?.classList.toggle('hidden');
  });

  document.getElementById('btnPlenoMeatball')?.addEventListener('click', (e) => {
    e.stopPropagation();
    statusMenu?.classList.add('hidden');
    meatballMenu?.classList.toggle('hidden');
  });

  // Status option items click
  const statusItems = overlay.querySelectorAll('#plenoStatusDropdownMenu .pleno-dropdown-item');
  statusItems.forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const targetStatus = btn.getAttribute('data-status');
      closeDropdowns();
      if (targetStatus && targetStatus !== currentStatusKey) {
        showDatabaseLoading();
        try {
          const res = await updateProker(currentItem.id, { status: targetStatus });
          hideDatabaseLoading();
          if (res && res.success) {
            showToast(`Status agenda diubah menjadi "${statusLabels[targetStatus] || targetStatus}"`, 'success');
            currentItem.status = targetStatus;
            if (contextList) {
              const idx = contextList.findIndex(x => String(x.id) === String(currentItem.id));
              if (idx !== -1) contextList[idx].status = targetStatus;
            }
            renderProkerPresentationModal(currentItem.id, list);
            renderInlineProkerWidget();
            try {
              renderProkerModalPreserved(currentItem.kategori || currentActiveKategori);
            } catch (err) { }
          } else {
            showToast('Gagal mengubah status: ' + (res?.message || 'Terjadi kesalahan'), 'danger');
          }
        } catch (err) {
          hideDatabaseLoading();
          showToast('Gagal mengubah status: ' + err.message, 'danger');
        }
      }
    });
  });

  // Meatball Actions (Edit, LPJ, Hapus)
  if (isSuper) {
    document.getElementById('btnPlenoMenuEdit')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closePlenoPresentation();
      renderAddEditProkerForm(currentItem, currentItem.kategori || currentActiveKategori);
    });

    document.getElementById('btnPlenoMenuLpj')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closePlenoPresentation();
      renderLaporRealisasiModal(currentItem);
    });

    document.getElementById('btnPlenoMenuDel')?.addEventListener('click', (e) => {
      e.stopPropagation();
      closeDropdowns();
      showConfirmModal({
        title: 'Hapus Program Kerja',
        message: `Apakah Anda yakin ingin menghapus program "${currentItem.kegiatan}" dari agenda tahunan?`,
        icon: 'delete_forever',
        iconBg: 'var(--red-light)',
        iconColor: 'var(--red)',
        confirmText: 'Ya, Hapus',
        confirmBtnColor: 'var(--red)',
        onConfirm: async () => {
          await deleteProker(currentItem.id);
          closePlenoPresentation();
          showToast(`Program kerja "${currentItem.kegiatan}" berhasil dihapus`, 'success');
          renderProkerModalPreserved(currentItem.kategori || currentActiveKategori);
          renderInlineProkerWidget();
          appHooks.renderUserProfile();
        }
      });
    });
  }

  // Keyboard navigation
  if (window._plenoKeyHandler) {
    window.removeEventListener('keydown', window._plenoKeyHandler);
  }
  window._plenoKeyHandler = (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
    if (e.key === 'ArrowLeft' && prevItem) {
      e.preventDefault();
      renderProkerPresentationModal(prevItem.id, list);
    } else if (e.key === 'ArrowRight' && nextItem) {
      e.preventDefault();
      renderProkerPresentationModal(nextItem.id, list);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePlenoPresentation();
    }
  };
  window.addEventListener('keydown', window._plenoKeyHandler);
}

export function renderLaporRealisasiModal(p) {
  if (!p) return;
  const isSuper = Boolean(currentUser && (currentUser.isSuperadmin || currentUser.tingkatan === 'daerah'));
  if (!isSuper) {
    showToast('Akses ditolak: Hanya Superadmin Daerah yang memiliki izin melaporkan realisasi program kerja.', 'danger');
    return;
  }
  const isTerlaksana = p.realisasiStatus === 'terlaksana';
  const estBiaya = p.estBiaya || 0;
  const initialRealBiaya = p.realisasiBiaya !== undefined && p.realisasiBiaya !== null ? p.realisasiBiaya : (isTerlaksana ? estBiaya : 0);
  const initialTgl = p.tglRealisasi || new Date().toISOString().slice(0, 10);
  const deskripsi = p.deskripsiRealisasi || '';

  openModal(`Pelaporan Realisasi & LPJ: ${p.kegiatan}`, 'assignment_turned_in', `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <!-- Ringkasan Info Proker -->
      <div style="background:var(--bg);padding:14px;border:1px solid var(--border);border-radius:10px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
          <div>
            <span style="font-size:11px;font-weight:700;background:${p.kategori === 'KMM' ? '#f3e8ff' : '#dbeafe'};color:${p.kategori === 'KMM' ? '#7e22ce' : '#1e40af'};padding:2px 8px;border-radius:4px;">
              ${p.kategori === 'KMM' ? `KMM - DIVISI ${(p.subBidang || 'Umum').toUpperCase()}` : `BIDANG: ${(p.penanggungJawab || 'Pengurus PPG').toUpperCase()}`}
            </span>
            <h4 style="margin:6px 0 2px;font-size:15px;color:var(--text);font-weight:800;">${p.kegiatan}</h4>
          </div>
          <div style="text-align:right;">
            <span style="font-size:11px;color:var(--text-muted);display:block;">Estimasi Biaya (RAB):</span>
            <strong style="font-size:15px;color:var(--green-dark);">Rp ${estBiaya.toLocaleString('id-ID')}</strong>
          </div>
        </div>
        <div style="font-size:12px;color:var(--text-muted);display:flex;gap:12px;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:8px;margin-top:4px;">
          <span style="display:inline-flex;align-items:center;gap:3px;"><span class="material-symbols-outlined" style="font-size:15px;">calendar_month</span> Waktu: <strong style="color:var(--text);">${p.waktu || '-'}</strong></span>
          <span style="display:inline-flex;align-items:center;gap:3px;"><span class="material-symbols-outlined" style="font-size:15px;">location_on</span> Tempat: <strong style="color:var(--text);">${p.tempat || '-'}</strong></span>
          <span style="display:inline-flex;align-items:center;gap:3px;"><span class="material-symbols-outlined" style="font-size:15px;">group</span> Sasaran: <strong style="color:var(--text);">${p.sasaran || '-'}</strong></span>
        </div>
      </div>

      <form id="formLaporLpj" style="display:flex;flex-direction:column;gap:14px;">
        <!-- Status Realisasi Proker -->
        <div class="p-field" style="background:var(--surface);padding:14px;border:1.5px solid var(--border);border-radius:10px;">
          <label style="font-size:12px;font-weight:800;color:var(--text);margin-bottom:8px;display:block;">
            STATUS REALISASI KEGIATAN *
          </label>
          <div style="display:flex;gap:12px;flex-wrap:wrap;">
            <label style="display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:8px;border:1.5px solid ${isTerlaksana ? '#057a55' : 'var(--border)'};background:${isTerlaksana ? '#f0fdf4' : 'var(--bg)'};cursor:pointer;font-weight:700;font-size:13px;color:${isTerlaksana ? '#057a55' : 'var(--text)'};">
              <input type="radio" name="radioStatusRealisasi" value="terlaksana" ${isTerlaksana ? 'checked' : ''} style="accent-color:#057a55;" />
              <span class="material-symbols-outlined" style="font-size:18px;">check_circle</span>
              Terlaksana
            </label>
            <label style="display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:8px;border:1.5px solid ${!isTerlaksana ? '#c81e1e' : 'var(--border)'};background:${!isTerlaksana ? '#fef2f2' : 'var(--bg)'};cursor:pointer;font-weight:700;font-size:13px;color:${!isTerlaksana ? '#c81e1e' : 'var(--text)'};">
              <input type="radio" name="radioStatusRealisasi" value="belum_terlaksana" ${!isTerlaksana ? 'checked' : ''} style="accent-color:#c81e1e;" />
              <span class="material-symbols-outlined" style="font-size:18px;">cancel</span>
              Belum Terlaksana
            </label>
          </div>
        </div>

        <!-- Realisasi Penggunaan Dana & Tanggal Pelaksanaan -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div class="p-field">
            <label style="font-size:11.5px;font-weight:700;color:var(--text);margin-bottom:4px;display:block;">
              REALISASI PENGGUNAAN DANA (RP) *
            </label>
            <div class="p-field__box">
              <span class="p-field__prefix material-symbols-outlined" aria-hidden="true">payments</span>
              <label class="p-field__float-label" for="lpjInputBiaya">Realisasi Penggunaan Dana (Rp)</label>
              <input type="number" id="lpjInputBiaya" class="p-field__input" value="${initialRealBiaya}" min="0" step="any" required />
            </div>
            <div id="lpjDiffCalc" class="p-field__helper" style="font-size:11.5px;margin-top:4px;font-weight:700;"></div>
          </div>
          <div class="p-field">
            <label style="font-size:11.5px;font-weight:700;color:var(--text);margin-bottom:4px;display:block;">
              TANGGAL REALISASI / PELAPORAN *
            </label>
            <div class="p-field__box">
              <span class="p-field__prefix material-symbols-outlined" aria-hidden="true">calendar_today</span>
              <label class="p-field__float-label" for="lpjInputTanggal">Tanggal Realisasi / Pelaporan</label>
              <input type="date" id="lpjInputTanggal" class="p-field__input" value="${initialTgl}" required />
            </div>
          </div>
        </div>

        <!-- Deskripsi Realisasi Proker / Ringkasan LPJ -->
        <div class="p-field">
          <label style="font-size:11.5px;font-weight:700;color:var(--text);margin-bottom:4px;display:block;">
            DESKRIPSI REALISASI PROKER & RINGKASAN LPJ
          </label>
          <div class="p-field__box">
            <label class="p-field__float-label" for="lpjInputDeskripsi">Deskripsi Realisasi Proker & Ringkasan LPJ</label>
            <textarea id="lpjInputDeskripsi" class="p-field__textarea" rows="4" placeholder="Uraikan laporan hasil pelaksanaan kegiatan, jumlah peserta hadir, evaluasi/kendala, atau catatan pertanggungjawaban dana...">${deskripsi}</textarea>
          </div>
        </div>

        <!-- Sticky Footer -->
        <div class="modal-sticky-footer">
          <button type="button" class="btn-sticky-back btn-back-to-proker-modal" title="Kembali ke Daftar Program">
            <span class="material-symbols-outlined">arrow_back</span>
            <span class="btn-text">Kembali</span>
          </button>
          <button type="submit" class="btn-sticky-save" title="Simpan Laporan LPJ">
            <span class="material-symbols-outlined">save</span>
            <span class="btn-text">Simpan Laporan LPJ</span>
          </button>
        </div>
      </form>
    </div>
  `);

  // Floating label handler for modal content
  function initModalFloatingLabels() {
    modalBody.querySelectorAll('.p-field').forEach(field => {
      const input = field.querySelector('.p-field__input, .p-field__textarea, .p-field__select');
      const customTrigger = field.querySelector('.cselect-trigger');

      function update() {
        const hasInputValue = input ? (input.tagName === 'SELECT' ? input.value !== '' : input.value !== '') : false;
        const hasRadioValue = field.querySelector('.proker-radio-group input:checked') !== null;
        const isFocused = (input ? document.activeElement === input : false)
          || (customTrigger ? (document.activeElement === customTrigger || field.classList.contains('cselect-open')) : false);

        if (hasInputValue || hasRadioValue || isFocused) {
          field.classList.add('p-field--floating');
        } else {
          field.classList.remove('p-field--floating');
        }
      }

      update();
      if (input) {
        input.addEventListener('input', update);
        input.addEventListener('focus', update);
        input.addEventListener('blur', update);
        input.addEventListener('change', update);
      }
      if (customTrigger) {
        customTrigger.addEventListener('focus', update);
        customTrigger.addEventListener('blur', update);
        customTrigger.addEventListener('click', () => setTimeout(update, 0));
      }
      field.querySelectorAll('.proker-radio-group input[type="radio"]').forEach(radio => {
        radio.addEventListener('change', update);
      });
    });
  }

  // Initialize floating labels after modal content is rendered
  setTimeout(initModalFloatingLabels, 0);

  // Diff calculator logic
  const lpjInputBiaya = document.getElementById('lpjInputBiaya');
  const lpjDiffCalc = document.getElementById('lpjDiffCalc');

  function updateDiff() {
    const val = parseFloat(lpjInputBiaya?.value) || 0;
    const selisih = estBiaya - val;
    if (lpjDiffCalc) {
      if (val === 0 && estBiaya === 0) {
        lpjDiffCalc.innerHTML = '<span style="color:var(--text-muted);">Sesuai Estimasi Rp 0</span>';
      } else if (selisih > 0) {
        lpjDiffCalc.innerHTML = `<span style="color:#057a55;display:inline-flex;align-items:center;gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">check_circle</span> Hemat Rp ${selisih.toLocaleString('id-ID')} dari RAB Awal</span>`;
      } else if (selisih < 0) {
        lpjDiffCalc.innerHTML = `<span style="color:#c81e1e;display:inline-flex;align-items:center;gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">warning</span> Over Budget Rp ${Math.abs(selisih).toLocaleString('id-ID')} dari RAB Awal</span>`;
      } else {
        lpjDiffCalc.innerHTML = `<span style="color:#2563eb;display:inline-flex;align-items:center;gap:3px;"><span class="material-symbols-outlined" style="font-size:14px;">verified</span> Tepat 100% Sesuai Estimasi RAB</span>`;
      }
    }
  }

  lpjInputBiaya?.addEventListener('input', updateDiff);
  updateDiff();

  // Radio button color change
  const radioLabels = modalBody.querySelectorAll('input[name="radioStatusRealisasi"]');
  radioLabels.forEach(r => {
    r.addEventListener('change', () => {
      const selected = document.querySelector('input[name="radioStatusRealisasi"]:checked')?.value;
      if (selected === 'terlaksana' && parseFloat(lpjInputBiaya.value) === 0 && estBiaya > 0) {
        lpjInputBiaya.value = estBiaya;
        updateDiff();
      }
    });
  });

  document.querySelector('.btn-back-to-proker-modal')?.addEventListener('click', () => {
    closeModal();
    renderProkerModalPreserved(p.kategori || currentActiveKategori);
  });

  document.getElementById('formLaporLpj')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const realStatus = document.querySelector('input[name="radioStatusRealisasi"]:checked')?.value || 'belum_terlaksana';
    const realBiaya = parseFloat(document.getElementById('lpjInputBiaya')?.value) || 0;
    const tgl = document.getElementById('lpjInputTanggal')?.value;
    const deskripsiText = document.getElementById('lpjInputDeskripsi')?.value.trim();

    await updateRealisasiProker(p.id, {
      realisasiStatus: realStatus,
      realisasiBiaya: realBiaya,
      tglRealisasi: tgl,
      deskripsiRealisasi: deskripsiText
    });

    closeModal();
    showToast(`Laporan Realisasi & LPJ "${p.kegiatan}" berhasil disimpan!`, 'success');
    renderProkerModalPreserved(p.kategori || currentActiveKategori);
    renderInlineProkerWidget();
    appHooks.renderUserProfile();
  });
}

export async function renderAddEditProkerForm(p = null, defaultKategori = currentActiveKategori) {
  const isSuper = Boolean(currentUser && (currentUser.isSuperadmin || currentUser.tingkatan === 'daerah'));
  if (!isSuper) {
    showToast('Akses ditolak: Hanya Superadmin Daerah yang memiliki izin mengedit program kerja.', 'danger');
    return;
  }
  const isEdit = !!p;
  let formKategori = p?.kategori || defaultKategori || currentActiveKategori || 'PPG';
  const prokerList = getProkerList();

  const getNextNoForCat = (cat) => {
    const catList = prokerList.filter(item => (item.kategori || 'PPG') === cat);
    return catList.length > 0 ? Math.max(...catList.map(item => item.no || 0)) + 1 : 1;
  };

  let autoNo = isEdit ? p.no : getNextNoForCat(formKategori);

  const modalTitleText = isEdit
    ? `Edit Program Kerja ${formKategori === 'KMM' ? 'Bidang KMM' : 'PPG'}: ${p.kegiatan}`
    : `Tambah Program Kerja Baru (${formKategori === 'KMM' ? 'Bidang KMM' : 'PPG Daerah'})`;

  // Helper untuk generate opsi PIC dropdown
  function getPicOptionsHtml(cat, selectedVal = '') {
    if (cat === 'KMM') {
      const matchSub = p?.subBidang || selectedVal;
      return `
        <option value="">-- Pilih Salah Satu dari 9 Divisi KMM --</option>
        ${DAFTAR_SUB_BIDANG_KMM.map(sb => {
        const isSel = (matchSub === sb || (selectedVal && selectedVal.includes(sb)));
        return `<option value="${sb}" ${isSel ? 'selected' : ''}>Divisi ${sb}</option>`;
      }).join('')}
      `;
    } else {
      const matchPj = p?.penanggungJawab || selectedVal;
      return `
        <option value="">-- Pilih Salah Satu dari 14 Bidang Pengurus PPG --</option>
        ${DAFTAR_BIDANG_PPG.map(b => {
        const isSel = (matchPj === b || (matchPj && matchPj.includes(b)));
        return `<option value="${b}" ${isSel ? 'selected' : ''}>Bidang ${b}</option>`;
      }).join('')}
      `;
    }
  }

  const initialPicOptions = getPicOptionsHtml(formKategori, p?.subBidang || p?.penanggungJawab || '');

  // Field Tahun wajib: acuan status sadar-tahun & filter tahun.
  // Tambah baru di bulan Desember → default tahun depan (persiapan tahun berikutnya)
  const formTahun = isEdit ? getProkerYear(p) : String(new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0));
  const currentFormYear = new Date().getFullYear();
  const tahunOptions = Array.from({ length: 7 }, (_, i) => currentFormYear - 2 + i)
    .map(y => `<option value="${y}" ${String(y) === String(formTahun) ? 'selected' : ''}>${y}</option>`).join('');

  openModal(modalTitleText, isEdit ? 'edit_note' : 'add_task', `
    ${!isEdit ? `
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:14px;background:var(--bg);padding:10px;border-radius:8px;border:1px dashed var(--border);">
      <span style="font-size:11px;color:var(--text-muted);margin-right:auto;display:flex;align-items:center;">Punya banyak data? Gunakan format Excel (.xlsx).</span>
      <button type="button" id="btnDownloadFormatExcel" style="padding:6px 12px;background:var(--surface);border:1px solid var(--border);color:var(--blue);border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
        <span class="material-symbols-outlined" style="font-size:14px;">download</span> Unduh Template Excel
      </button>
      <button type="button" id="btnTriggerImport" style="padding:6px 12px;background:var(--green-pastel);border:1px solid var(--green);color:var(--green-dark);border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
        <span class="material-symbols-outlined" style="font-size:14px;">upload</span> Import Data
      </button>
    </div>
    ` : ''}
    <form id="formAddEditProker" style="display:flex;flex-direction:column;gap:8px;">
      <input type="hidden" id="prokerInputNo" value="${autoNo}" />

      <!-- 0. Kategori Switcher (PPG vs KMM) -->
      <div class="p-field">
        <div class="p-field__box">
          <label class="p-field__float-label">KATEGORI PROGRAM KERJA <span style="color:red">*</span></label>
          <div class="proker-radio-group">
            <label class="proker-radio-option">
              <input type="radio" name="prokerInputKategori" value="PPG" ${formKategori === 'PPG' ? 'checked' : ''} />
              <span class="proker-radio-label">
                <span class="material-symbols-outlined text-[16px]">assignment</span>
                <span>Program PPG</span>
              </span>
            </label>
            <label class="proker-radio-option">
              <input type="radio" name="prokerInputKategori" value="KMM" ${formKategori === 'KMM' ? 'checked' : ''} />
              <span class="proker-radio-label">
                <span class="material-symbols-outlined text-[16px]">diversity_3</span>
                <span>Bidang KMM</span>
              </span>
            </label>
          </div>
        </div>
        <p class="p-field__helper">14 Bidang PPG atau 9 Divisi KMM</p>
      </div>

      <!-- 1. PIC Bidang Penanggung Jawab di Atas -->
      <div class="p-field">
        <div class="p-field__box p-field__select-wrapper">
          <label class="p-field__float-label" id="lblProkerPicText" for="prokerInputPic">${formKategori === 'KMM' ? 'SUB-BIDANG / DIVISI KMM *' : 'BIDANG PENANGGUNG JAWAB (PIC) *'}</label>
          <select id="prokerInputPic" class="p-field__select" required>
            ${initialPicOptions}
          </select>
          <span class="p-field__select-arrow material-symbols-outlined">expand_more</span>
        </div>
      </div>

      <!-- 2. Nama / Judul Kegiatan -->
      <div class="p-field">
        <div class="p-field__box">
          <span class="p-field__prefix material-symbols-outlined" aria-hidden="true">event_note</span>
          <label class="p-field__float-label" for="prokerInputKegiatan">Nama / Judul Kegiatan</label>
          <input type="text" id="prokerInputKegiatan" class="p-field__input" value="${isEdit ? p.kegiatan : ''}" required placeholder=" " />
        </div>
        <p class="p-field__helper">Judul singkat dan jelas kegiatan</p>
      </div>

      <!-- 3. Waktu Pelaksanaan -->
      <div class="p-field">
        <div class="p-field__box">
          <span class="p-field__prefix material-symbols-outlined" aria-hidden="true">schedule</span>
          <label class="p-field__float-label" for="prokerInputWaktu">Waktu Pelaksanaan</label>
          <input type="text" id="prokerInputWaktu" class="p-field__input" value="${isEdit ? p.waktu : ''}" required placeholder=" " />
        </div>
        <p class="p-field__helper">Format teks bebas — sertakan tahun, mis. "Desember 2026"</p>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 0.7fr;gap:8px;">
        <div class="p-field">
          <div class="p-field__box">
            <label class="p-field__float-label" for="prokerPickerStart">Tanggal Mulai</label>
            <input type="date" id="prokerPickerStart" class="p-field__input" style="border:none;background:transparent;padding:0;" />
          </div>
        </div>
        <div class="p-field">
          <div class="p-field__box">
            <label class="p-field__float-label" for="prokerPickerEnd">Tanggal Selesai</label>
            <input type="date" id="prokerPickerEnd" class="p-field__input" style="border:none;background:transparent;padding:0;" />
          </div>
        </div>
        <div class="p-field">
          <div class="p-field__box p-field__select-wrapper">
            <label class="p-field__float-label" for="prokerInputTahun">Tahun *</label>
            <select id="prokerInputTahun" class="p-field__select" required>
              ${tahunOptions}
            </select>
            <span class="p-field__select-arrow material-symbols-outlined">expand_more</span>
          </div>
          <p class="p-field__helper">Acuan status & filter</p>
        </div>
      </div>

      <!-- 4. Tempat Pelaksanaan & Sasaran -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="p-field">
          <div class="p-field__box">
            <span class="p-field__prefix material-symbols-outlined" aria-hidden="true">location_on</span>
            <label class="p-field__float-label" for="prokerInputTempat">Tempat Pelaksanaan</label>
            <input type="text" id="prokerInputTempat" class="p-field__input" value="${isEdit ? p.tempat : ''}" required placeholder=" " />
          </div>
        </div>
        <div class="p-field">
          <div class="p-field__box">
            <span class="p-field__prefix material-symbols-outlined" aria-hidden="true">people</span>
            <label class="p-field__float-label" for="prokerInputSasaran">Sasaran / Peserta</label>
            <input type="text" id="prokerInputSasaran" class="p-field__input" value="${isEdit ? p.sasaran : ''}" required placeholder=" " />
          </div>
        </div>
      </div>

      <!-- 5. Status & Estimasi Anggaran -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="p-field">
          <div class="p-field__box p-field__select-wrapper">
            <label class="p-field__float-label" for="prokerInputStatus">Status Kegiatan</label>
            <select id="prokerInputStatus" class="p-field__select">
              <option value="planned" ${isEdit && p.status === 'planned' ? 'selected' : ''}>Direncanakan</option>
              <option value="upcoming" ${isEdit && p.status === 'upcoming' ? 'selected' : ''}>Akan Datang</option>
              <option value="ongoing" ${isEdit && p.status === 'ongoing' ? 'selected' : ''}>Sedang Berlangsung</option>
              <option value="done" ${isEdit && p.status === 'done' ? 'selected' : ''}>Selesai</option>
            </select>
            <span class="p-field__select-arrow material-symbols-outlined">expand_more</span>
          </div>
        </div>
        <div class="p-field">
          <div class="p-field__box">
            <span class="p-field__prefix material-symbols-outlined" aria-hidden="true">payments</span>
            <span class="p-field__prefix" style="font-weight:600;color:var(--c-on-surface-variant);margin-left:4px;">Rp</span>
            <label class="p-field__float-label" for="prokerInputEstBiaya">Est. Total Biaya</label>
            <input type="number" id="prokerInputEstBiaya" class="p-field__input" value="${isEdit ? (p.estBiaya || 0) : ''}" min="0" step="any" required placeholder=" " />
          </div>
        </div>
      </div>

      <!-- 6. Tujuan Kegiatan -->
      <div class="p-field">
        <div class="p-field__box">
          <label class="p-field__float-label" for="prokerInputTujuan">Tujuan Kegiatan</label>
          <textarea id="prokerInputTujuan" class="p-field__textarea" rows="3" required placeholder=" ">${isEdit ? p.tujuan : ''}</textarea>
        </div>
      </div>

      <!-- 7. Rincian Biaya -->
      <div class="p-field">
        <div class="p-field__box">
          <label class="p-field__float-label" for="prokerInputRincianBiaya">Rincian Komponen Biaya</label>
          <textarea id="prokerInputRincianBiaya" class="p-field__textarea" rows="3" placeholder=" ">${isEdit ? (p.rincianBiaya || '') : ''}</textarea>
        </div>
        <p class="p-field__helper">Opsional, bisa dikosongkan jika tidak ada biaya</p>
      </div>

      <!-- Sticky Actions Footer (Fixed docked at modal bottom) -->
      <div class="modal-sticky-footer">
        <button type="button" class="btn-sticky-back btn-cancel-proker-form" title="Kembali ke Tabel">
          <span class="material-symbols-outlined">arrow_back</span>
          <span class="btn-text">Kembali ke Tabel</span>
        </button>
        <button type="submit" class="btn-sticky-save" title="${isEdit ? 'Simpan Perubahan' : 'Simpan Program'}">
          <span class="material-symbols-outlined">save</span>
          <span class="btn-text">${isEdit ? 'Simpan Perubahan' : 'Simpan Program'}</span>
        </button>
      </div>
    </form>
  `);

  // Floating label handler for modal content
  function initModalFloatingLabels() {
    modalBody.querySelectorAll('.p-field').forEach(field => {
      const input = field.querySelector('.p-field__input, .p-field__textarea, .p-field__select');
      const customTrigger = field.querySelector('.cselect-trigger');

      function update() {
        const hasInputValue = input ? (input.tagName === 'SELECT' ? input.value !== '' : input.value !== '') : false;
        const hasRadioValue = field.querySelector('.proker-radio-group input:checked') !== null;
        const isFocused = (input ? document.activeElement === input : false)
          || (customTrigger ? (document.activeElement === customTrigger || field.classList.contains('cselect-open')) : false);

        if (hasInputValue || hasRadioValue || isFocused) {
          field.classList.add('p-field--floating');
        } else {
          field.classList.remove('p-field--floating');
        }
      }

      update();
      if (input) {
        input.addEventListener('input', update);
        input.addEventListener('focus', update);
        input.addEventListener('blur', update);
        input.addEventListener('change', update);
      }
      if (customTrigger) {
        customTrigger.addEventListener('focus', update);
        customTrigger.addEventListener('blur', update);
        customTrigger.addEventListener('click', () => setTimeout(update, 0));
      }
      field.querySelectorAll('.proker-radio-group input[type="radio"]').forEach(radio => {
        radio.addEventListener('change', update);
      });
    });
  }

  function enhanceModalSelects() {
    // Fase 1: hanya 3 select form Proker
    enhanceSelects(modalBody, '#prokerInputPic, #prokerInputTahun, #prokerInputStatus');
  }

  enhanceModalSelects();
  // Initialize floating labels after modal content is rendered
  setTimeout(() => { enhanceModalSelects(); initModalFloatingLabels(); }, 0);

  // Dinamis: Ketika user mengubah kategori PPG / KMM di form modal
  const catRadios = modalBody.querySelectorAll('input[name="prokerInputKategori"]');
  catRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      const selectedCat = e.target.value;
      const selectPic = document.getElementById('prokerInputPic');
      const lblPic = document.getElementById('lblProkerPicText');
      const inputNo = document.getElementById('prokerInputNo');

      if (selectPic && lblPic) {
        lblPic.innerHTML = `<span class="material-symbols-outlined" style="font-size:16px;">badge</span> ${selectedCat === 'KMM' ? 'SUB-BIDANG / DIVISI KMM *' : 'BIDANG PENANGGUNG JAWAB (PIC) *'}`;
        selectPic.innerHTML = getPicOptionsHtml(selectedCat);
        refreshSelect(selectPic);
      }

      if (!isEdit && inputNo) {
        inputNo.value = getNextNoForCat(selectedCat);
      }
      initModalFloatingLabels();
    });
  });

  // Auto Format Date Picker
  const pStart = document.getElementById('prokerPickerStart');
  const pEnd = document.getElementById('prokerPickerEnd');
  const pWaktu = document.getElementById('prokerInputWaktu');

  function syncDateRangeText() {
    if (pStart.value || pEnd.value) {
      const sVal = pStart.value;
      const eVal = pEnd.value || sVal;
      const formatted = formatDateRange(sVal, eVal);
      if (formatted) pWaktu.value = formatted;
      // Tahun ikut tanggal mulai
      const pTahun = document.getElementById('prokerInputTahun');
      const y = (sVal || eVal).slice(0, 4);
      if (pTahun && y && !Array.from(pTahun.options).some(o => o.value === y)) {
        pTahun.add(new Option(y, y));
      }
      if (pTahun && y) pTahun.value = y;
      refreshSelect(pTahun);
      initModalFloatingLabels();
    }
  }

  pStart?.addEventListener('change', () => {
    if (!pEnd.value && pStart.value) {
      pEnd.value = pStart.value;
    }
    syncDateRangeText();
  });

  pEnd?.addEventListener('change', () => {
    if (!pStart.value && pEnd.value) {
      pStart.value = pEnd.value;
    }
    syncDateRangeText();
  });

  document.querySelector('.btn-cancel-proker-form')?.addEventListener('click', () => {
    closeModal();
    renderProkerModalPreserved(currentActiveKategori);
  });

  if (!isEdit) {
    document.getElementById('btnDownloadFormatExcel')?.addEventListener('click', downloadProkerImportTemplate);

    document.getElementById('btnTriggerImport')?.addEventListener('click', openProkerImportWizard);
  }

  document.getElementById('formAddEditProker')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const selectPic = document.getElementById('prokerInputPic');
    const selectTahun = document.getElementById('prokerInputTahun');
    if (selectPic?.dataset.cselectRequired === 'true' && !selectPic.value) {
      showToast('Pilih Bidang/PIC dulu ya.', 'error');
      selectPic.closest('.p-field')?.querySelector('.cselect-trigger')?.focus();
      return;
    }
    if (selectTahun?.dataset.cselectRequired === 'true' && !selectTahun.value) {
      showToast('Pilih Tahun dulu ya.', 'error');
      selectTahun.closest('.p-field')?.querySelector('.cselect-trigger')?.focus();
      return;
    }

    const selectedKategori = document.querySelector('input[name="prokerInputKategori"]:checked')?.value || formKategori;
    const rawPic = (selectPic?.value || '').trim();
    let subBidang = '';
    let penanggungJawab = rawPic;

    if (selectedKategori === 'KMM') {
      subBidang = rawPic;
      penanggungJawab = `KMM - ${rawPic}`;
    }

    const prokerDataPayload = {
      no: document.getElementById('prokerInputNo').value,
      kategori: selectedKategori,
      subBidang,
      penanggungJawab,
      kegiatan: document.getElementById('prokerInputKegiatan').value.trim(),
      waktu: document.getElementById('prokerInputWaktu').value.trim(),
      tahun: document.getElementById('prokerInputTahun')?.value || getProkerYear({ waktu: document.getElementById('prokerInputWaktu').value }),
      tempat: document.getElementById('prokerInputTempat').value.trim(),
      sasaran: document.getElementById('prokerInputSasaran').value.trim(),
      tujuan: document.getElementById('prokerInputTujuan').value.trim(),
      rincianBiaya: document.getElementById('prokerInputRincianBiaya').value.trim(),
      estBiaya: document.getElementById('prokerInputEstBiaya').value,
      status: document.getElementById('prokerInputStatus').value,
      targetWilayah: 'Daerah Solo Selatan',
      realisasiStatus: isEdit ? (p.realisasiStatus || 'belum_terlaksana') : 'belum_terlaksana',
      realisasiBiaya: isEdit ? (p.realisasiBiaya || 0) : 0,
      tglRealisasi: isEdit ? (p.tglRealisasi || '') : '',
      deskripsiRealisasi: isEdit ? (p.deskripsiRealisasi || '') : ''
    };

    if (isEdit) {
      await updateProker(p.id, prokerDataPayload);
      showToast(`Program Kerja "${prokerDataPayload.kegiatan}" berhasil diperbarui!`, 'success');
    } else {
      await addProker(prokerDataPayload);
      showToast(`Program Kerja "${prokerDataPayload.kegiatan}" berhasil ditambahkan!`, 'success');
    }

    closeModal();
    currentActiveKategori = selectedKategori;
    if (isEdit) renderProkerModalPreserved(selectedKategori);
    else renderProkerModal('all', 'all', '', 'timeline', 1, false, selectedKategori);
    renderInlineProkerWidget();
    appHooks.renderUserProfile();
  });
}

/* ═══════════════════════════════════════════════════════════════
   INLINE PROGRAM KERJA WIDGET (DASHBOARD)
   Komponen agenda bulanan di dashboard admin serupa landing page
   ═══════════════════════════════════════════════════════════════ */

let currentDashProkerFilter = 'ongoing'; // Default: Tampilkan Agenda Berjalan (Ongoing) Bulan Ini
let currentDashProkerSegment = 'event'; // 'event' (Agenda Utama) atau 'routine' (Rutin Bulanan)
let currentDashProkerPage = 1;
let dashProkerItemsPerPage = 4;

const dashShortMonthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
const dashFullMonthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function getProkerStatusLabel(status) {
  if (status === 'done' || status === 'selesai') return 'Selesai';
  if (status === 'ongoing' || status === 'berjalan' || status === 'sedang_berlangsung') return 'Berjalan';
  if (status === 'upcoming' || status === 'akan_datang') return 'Akan Datang';
  if (status === 'planned' || status === 'direncanakan') return 'Direncanakan';
  return 'Direncanakan';
}

function getProkerStatusClass(status) {
  if (status === 'done' || status === 'selesai') return 'done';
  if (status === 'ongoing' || status === 'berjalan' || status === 'sedang_berlangsung') return 'ongoing';
  if (status === 'upcoming' || status === 'akan_datang') return 'upcoming';
  if (status === 'planned' || status === 'direncanakan') return 'planned';
  return 'planned';
}

export function renderInlineProkerWidget() {
  const listEl = document.getElementById('dashProkerList');
  if (!listEl) return;

  const now = new Date();
  const currentMonthIdx = now.getMonth();
  const currentYearVal = now.getFullYear();

  const monthEl = document.getElementById('currentMonth');
  const yearEl = document.getElementById('currentYear');
  const headerTitleEl = document.getElementById('dashProkerHeaderTitle');
  const paginationContainer = document.getElementById('dashProkerPagination');

  if (monthEl) monthEl.textContent = dashShortMonthNames[currentMonthIdx];
  if (yearEl) yearEl.textContent = currentYearVal;
  if (headerTitleEl) headerTitleEl.textContent = `${dashFullMonthNames[currentMonthIdx]} ${currentYearVal}`;

  // Update visual state tombol segment (Event Utama vs Rutin Bulanan)
  const segmentBtns = document.querySelectorAll('.dash-proker-segment-btn');
  segmentBtns.forEach(btn => {
    const s = btn.dataset.segment;
    if (s === currentDashProkerSegment) {
      btn.className = 'dash-proker-segment-btn w-full flex items-center justify-center text-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg transition-all active bg-white dark:bg-slate-800 text-brandBlue dark:text-blue-400 shadow-sm font-bold cursor-pointer';
    } else {
      btn.className = 'dash-proker-segment-btn w-full flex items-center justify-center text-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg transition-all text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white font-medium cursor-pointer';
    }
  });

  const segmentDescEl = document.getElementById('dashProkerSegmentDesc');
  if (segmentDescEl) {
    segmentDescEl.textContent = currentDashProkerSegment === 'event'
      ? 'Menampilkan agenda event & milestone terjadwal'
      : 'Menampilkan kegiatan berkala bulanan (musyawarah, shadaqoh, operasional pokja, dll.)';
  }

  // Update visual state tombol filter status (Kelas seragam, zero height discrepancy)
  const filterBtns = document.querySelectorAll('.dash-proker-filter-btn');
  filterBtns.forEach(btn => {
    const f = btn.dataset.filter;
    btn.classList.remove('active-ongoing', 'active-upcoming', 'active-planned', 'active-done', 'active-all');
    if (f === currentDashProkerFilter) {
      btn.classList.add(`active-${f}`);
    }
  });

  const allProker = getProkerList().filter(p => !p.is_archived);
  const routineList = allProker.filter(isProkerRoutine);
  const eventList = allProker.filter(p => !isProkerRoutine(p));

  const routineCountEl = document.getElementById('dashProkerRoutineCount');
  if (routineCountEl) routineCountEl.textContent = routineList.length;

  const baseList = currentDashProkerSegment === 'routine' ? routineList : eventList;

  // Status efektif sadar-tahun (bulan depan ikut naik tahunnya saat Des → Jan)
  const nextPeriod = getNextMonthPeriod(now);

  const enrichedList = baseList.map(item => {
    const effectiveStatus = getEffectiveProkerStatus(item, now);
    const isDone = effectiveStatus === 'done';
    const isMatchedMonth = !isDone && isProkerMatchingCurrentMonth(item, currentMonthIdx, currentYearVal);
    const isNextMonth = !isDone && !isMatchedMonth && isProkerMatchingMonth(item, nextPeriod.monthIdx, nextPeriod.year);

    return {
      ...item,
      effectiveStatus,
      isAutoCurrentMonth: !isDone && isMatchedMonth,
      isAutoNextMonth: !isDone && !isMatchedMonth && isNextMonth
    };
  });

  let filteredData = enrichedList;
  if (currentDashProkerFilter === 'ongoing') {
    filteredData = enrichedList.filter(p => p.effectiveStatus === 'ongoing');
  } else if (currentDashProkerFilter === 'upcoming') {
    filteredData = enrichedList.filter(p => p.effectiveStatus === 'upcoming');
  } else if (currentDashProkerFilter === 'planned') {
    filteredData = enrichedList.filter(p => p.effectiveStatus === 'planned');
  } else if (currentDashProkerFilter === 'done') {
    filteredData = enrichedList.filter(p => p.effectiveStatus === 'done');
  }

  if (filteredData.length === 0) {
    listEl.innerHTML = `
      <div class="text-center py-12 text-slate-500 dark:text-slate-400">
        <span class="material-symbols-outlined text-4xl mb-2 text-slate-400">event_busy</span>
        <p class="font-medium text-sm">Tidak ada program kerja pada kategori/status ini.</p>
      </div>
    `;
    if (paginationContainer) paginationContainer.innerHTML = '';
    return;
  }

  const totalPages = Math.ceil(filteredData.length / dashProkerItemsPerPage);
  if (currentDashProkerPage > totalPages) currentDashProkerPage = totalPages;
  if (currentDashProkerPage < 1) currentDashProkerPage = 1;

  const startIndex = (currentDashProkerPage - 1) * dashProkerItemsPerPage;
  const endIndex = startIndex + dashProkerItemsPerPage;
  const currentData = filteredData.slice(startIndex, endIndex);

  listEl.innerHTML = currentData.map((item, index) => {
    const globalIndex = startIndex + index + 1;
    const rawStatus = item.effectiveStatus || item.status || 'planned';
    const statusClass = getProkerStatusClass(rawStatus);
    const statusLabel = getProkerStatusLabel(rawStatus);
    const isTerlaksana = item.realisasiStatus === 'terlaksana';
    const realisasiBadge = isTerlaksana ? `
      <span class="proker-realisasi-badge terlaksana" style="font-size:10px;padding:2px 7px;">
        Terlaksana
      </span>
    ` : '';
    const tempatHtml = item.tempat ? `
      <span class="proker-meta-sep">&bull;</span>
      <span class="proker-meta-item">
        <span class="material-symbols-outlined ms-proker-ic">location_on</span>
        <span>${item.tempat}</span>
      </span>
    ` : '';
    const tujuanHtml = item.tujuan ? `
      <div class="proker-tujuan-box">
        <strong>Tujuan:</strong> ${item.tujuan}
      </div>
    ` : '';

    const isRoutine = isProkerRoutine(item);
    const routinePill = isRoutine ? `
      <span class="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800" title="Kegiatan Rutin Bulanan">
        <span class="material-symbols-outlined text-[13px]">autorenew</span> Rutin
      </span>
      <span class="proker-meta-sep">&bull;</span>
    ` : (item.isAutoCurrentMonth ? `
      <span class="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" title="Terjadwal di Bulan Berjalan">
        <span class="material-symbols-outlined text-[13px]">alarm</span> Bulan Ini
      </span>
      <span class="proker-meta-sep">&bull;</span>
    ` : (item.isAutoNextMonth ? `
      <span class="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800" title="Terjadwal di 1 Bulan Mendatang">
        <span class="material-symbols-outlined text-[13px]">upcoming</span> Bulan Depan
      </span>
      <span class="proker-meta-sep">&bull;</span>
    ` : ''));

    return `
      <div class="proker-item group/proker" data-expanded="false">
        <div class="proker-dot-badge ${statusClass}">
          <div class="proker-dot-inner ${statusClass}"></div>
        </div>
        <div class="proker-content">
          <div class="proker-row-header cursor-pointer md:cursor-default flex items-center justify-between" onclick="if(window.innerWidth < 768) { this.closest('.proker-item').dataset.expanded = this.closest('.proker-item').dataset.expanded === 'true' ? 'false' : 'true'; }">
            <div class="proker-title flex-1 min-w-0 pr-2">
              ${item.kegiatan}
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <!-- Desktop Header Badges -->
              <div class="hidden md:inline-flex items-center gap-2">
                ${realisasiBadge}
                <span class="proker-status-badge ${statusClass}">
                  <span class="dot ${statusClass}"></span>
                  <span>${statusLabel}</span>
                </span>
              </div>
              <!-- Mobile Dropdown Chevron (Preview Bersih) -->
              <span class="material-symbols-outlined text-slate-400 md:hidden transition-transform duration-200 chevron-icon" style="font-size: 22px;">
                chevron_right
              </span>
            </div>
          </div>
          <div class="proker-details hidden md:block mt-2.5">
            <!-- Status Proker Khusus Mobile di dalam Menu Dropdown -->
            <div class="flex md:hidden items-center flex-wrap gap-2 mb-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
              <span class="proker-status-badge ${statusClass}">
                <span class="dot ${statusClass}"></span>
                <span>${statusLabel}</span>
              </span>
              ${isTerlaksana ? `
                <span class="proker-realisasi-badge terlaksana" style="font-size:10px;padding:2px 8px;">
                  <span class="material-symbols-outlined" style="font-size:12px;">check_circle</span> Terlaksana
                </span>
              ` : `
                <span class="proker-realisasi-badge belum_terlaksana" style="font-size:10px;padding:2px 8px;">
                  <span class="material-symbols-outlined" style="font-size:12px;">schedule</span> Belum Terlaksana
                </span>
              `}
            </div>
            <div class="proker-meta">
              ${routinePill}
              ${item.kategori === 'KMM' ? `
                <span class="proker-sub-badge-kmm" style="font-size:10px;padding:2px 7px;">
                  <span class="material-symbols-outlined" style="font-size:12px;">diversity_3</span>
                  Divisi ${item.subBidang || 'Umum'}
                </span>
                <span class="proker-meta-sep">&bull;</span>
              ` : `
                <span class="proker-pic-pill" style="font-size:10px;padding:2px 7px;">
                  ${item.penanggungJawab || 'PPG'}
                </span>
                <span class="proker-meta-sep">&bull;</span>
              `}
              <span class="proker-meta-item">
                <span class="material-symbols-outlined ms-proker-ic">calendar_today</span>
                <span>${item.waktu}</span>
              </span>
              ${tempatHtml}
              <span class="proker-meta-sep">&bull;</span>
              <span class="proker-meta-item">
                <span class="material-symbols-outlined ms-proker-ic">group</span>
                <span>${item.sasaran}</span>
              </span>
              ${(item.estBiaya || 0) > 0 ? `
                <span class="proker-meta-sep">&bull;</span>
                <span class="proker-meta-item" style="color:#057a55;font-weight:700;">
                  <span class="material-symbols-outlined ms-proker-ic" style="color:#057a55;">payments</span>
                  <span>RAB: Rp ${(item.estBiaya || 0).toLocaleString('id-ID')}</span>
                </span>
              ` : ''}
            </div>
            ${tujuanHtml}
          </div>
        </div>
      </div>
    `;
  }).join('');

  if (paginationContainer) {
    if (totalPages > 1 || filteredData.length > 5) {
      renderPaginationBar({
        container: paginationContainer,
        currentPage: currentDashProkerPage,
        totalItems: filteredData.length,
        pageSize: dashProkerItemsPerPage,
        pageSizeOptions: [5, 10, 25],
        itemName: 'program',
        maxVisiblePages: 5,
        showPageSize: true,
        showInfo: true,
        compact: true,
        onPageChange: (newPage) => {
          currentDashProkerPage = newPage;
          renderInlineProkerWidget();
        },
        onPageSizeChange: (newSize) => {
          dashProkerItemsPerPage = newSize;
          currentDashProkerPage = 1;
          renderInlineProkerWidget();
        }
      });
    } else {
      paginationContainer.innerHTML = '';
    }
  }
}

export function initInlineProkerWidget() {
  const segmentBar = document.getElementById('dashProkerSegmentBar');
  if (segmentBar && !segmentBar.dataset.bound) {
    segmentBar.dataset.bound = 'true';
    segmentBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.dash-proker-segment-btn');
      if (!btn) return;
      const seg = btn.dataset.segment;
      if (seg && seg !== currentDashProkerSegment) {
        currentDashProkerSegment = seg;
        currentDashProkerPage = 1;
        renderInlineProkerWidget();
      }
    });
  }

  const filterBar = document.getElementById('dashProkerFilterBar');
  if (filterBar && !filterBar.dataset.bound) {
    filterBar.dataset.bound = 'true';
    filterBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.dash-proker-filter-btn');
      if (!btn) return;
      const filterVal = btn.dataset.filter;
      currentDashProkerFilter = (currentDashProkerFilter === filterVal) ? 'all' : filterVal;
      currentDashProkerPage = 1;
      renderInlineProkerWidget();
    });
  }

  const btnKelola = document.getElementById('btnKelolaProkerDashboard');
  if (btnKelola && !btnKelola.dataset.bound) {
    btnKelola.dataset.bound = 'true';
    btnKelola.addEventListener('click', () => {
      renderProkerModal();
    });
  }

  renderInlineProkerWidget();
}