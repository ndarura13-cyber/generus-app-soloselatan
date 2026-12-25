/* ═══════════════════════════════════════════════════════════════
   dashboard-proker-io.js — Export Excel & Import Wizard Program Kerja
   Export: Laporan (.xlsx, 3 sheet) + CSV lama tetap di dashboard-proker.js
   Import: wizard upload .xlsx/.xls/.csv → petakan kolom → pratinjau
           → validasi + cek duplikat → simpan bertahap → undo
   ═══════════════════════════════════════════════════════════════ */

'use strict';

import {
  getProkerList,
  getProkerStats,
  addProkerBatch,
  deleteProkerBatch,
  getLastProkerImportBatch,
  resetProkerImportBatch,
  updateProker,
  DAFTAR_SUB_BIDANG_KMM
} from '../../src/db-master.js';

import {
  getProkerYear,
  getEffectiveProkerStatus
} from '../../src/proker-status.js';

import {
  parseProkerSheetRows,
  evaluateProkerRows,
  PROKER_IO_HEADERS,
  PROKER_IO_FIELDS,
  prokerToIoRow,
  PIC_BIDANG_PPG_IO
} from '../../src/proker-io.js';

import {
  currentUser,
  openModal,
  closeModal,
  showToast,
  showConfirmModal
} from './dashboard-common.js';

let ioHooks = {
  getReportList: () => getProkerList(),
  getActiveYear: () => String(new Date().getFullYear()),
  refreshAfterImport: () => {}
};

export function setProkerIoHooks(hooks) {
  ioHooks = { ...ioHooks, ...(hooks || {}) };
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const fmtRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
const isSuperUser = () => Boolean(currentUser && (currentUser.isSuperadmin || currentUser.tingkatan === 'daerah'));
const xlsxReady = () => typeof window !== 'undefined' && typeof window.XLSX !== 'undefined';

function toastXlsxLoading() {
  showToast('Pustaka Excel sedang dimuat. Tunggu beberapa detik lalu coba lagi.', 'warning');
}

// ── Util lembar kerja ───────────────────────────────────────────
function setColumnWidths(ws, widths) {
  ws['!cols'] = widths.map(w => ({ wch: w }));
}

function formatCurrencyCells(ws, rowCount, colIndexes) {
  for (let r = 0; r < rowCount; r++) {
    colIndexes.forEach(c => {
      const addr = window.XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && typeof cell.v === 'number') cell.z = '#,##0';
    });
  }
}

function buildWorkbook(sheets) {
  const wb = window.XLSX.utils.book_new();
  sheets.forEach(({ name, ws }) => window.XLSX.utils.book_append_sheet(wb, ws, name));
  return wb;
}

const PETUNJUK_LINES = [
  ['PANDUAN PENGISIAN TEMPLATE PROGRAM KERJA — PPG SOLO SELATAN'],
  [''],
  ['CARA PENGGUNAAN'],
  ['1. Isi file ini di Microsoft Excel / Google Sheets. Satu baris = satu kegiatan.'],
  ['2. Jangan mengubah nama kolom di baris pertama, dan jangan menambah baris di atasnya.'],
  ['3. Hapus baris contoh yang diawali "[CONTOH]" sebelum memakai file ini.'],
  ['4. Simpan sebagai .xlsx, lalu unggah lewat tombol "Import Data" di popup Tambah Program Kerja.'],
  [''],
  ['KOLOM WAJIB'],
  ['KEGIATAN   : Nama kegiatan.'],
  ['WAKTU      : Waktu pelaksanaan. Boleh teks bebas, mis. "Agustus 2027", "Tiap Bulan",'],
  ['             "Desember 2027 - Januari 2028", "4 kali setahun".'],
  ['PIC / BIDANG: Pilih dari daftar di sheet DAFTAR_PIC (14 bidang PPG / 9 divisi KMM).'],
  [''],
  ['KOLOM OPSIONAL'],
  ['TAHUN      : Kosongkan bila tahun sudah tertulis di WAKTU. Isi untuk "Tiap Bulan" dkk.'],
  ['KATEGORI   : PPG atau KMM. Kosong = dikenali otomatis dari PIC.'],
  ['SUB-BIDANG KMM: Diisi bila KATEGORI = KMM.'],
  ['EST. BIAYA (RP): Angka saja, boleh "1.500.000" atau "Rp 1.500.000".'],
  ['STATUS     : Direncanakan / Berjalan / Akan Datang / Selesai. Kosong = Direncanakan.'],
  ['REALISASI PROKER, DESKRIPSI REALISASI PROKER, REALISASI PENGGUNAAN DANA (RP), TGL REALISASI:'],
  ['             Diisi untuk laporan realisasi/LPJ. Kosongkan untuk program baru.'],
  ['ID_PROKER  : Jangan diisi/diubah bila mengedit file hasil Unduh Excel (anti-duplikat).'],
  [''],
  ['CATATAN'],
  ['- Import ulang file hasil Unduh Excel aman: data lama dikenali dari ID_PROKER.'],
  ['- Kegiatan rutin bertahun (mis. "Tiap Bulan" tahun 2026) akan otomatis Selesai + diarsipkan.'],
  ['- Baris dengan PIC di luar daftar resmi ditandai "Perlu Diperbaiki" saat pratinjau.']
];

// ── Export Excel (.xlsx) ────────────────────────────────────────
export function exportProkerXlsx(kategori) {
  if (!xlsxReady()) { toastXlsxLoading(); return; }
  const XLSX = window.XLSX;
  const isKmm = kategori === 'KMM';
  const activeYear = String(ioHooks.getActiveYear());
  const prokerList = ioHooks.getReportList(isKmm ? 'KMM' : 'PPG');
  const stats = getProkerStats(isKmm ? 'KMM' : 'PPG', {
    tahun: activeYear,
    includeArchived: parseInt(activeYear, 10) < new Date().getFullYear()
  });

  // Sheet LAPORAN (mengikuti format CSV lama)
  const title = isKmm
    ? 'LAPORAN REALISASI & RAB BIDANG KEGIATAN MUDA-MUDI (KMM) - 9 SUB-BIDANG'
    : 'LAPORAN REALISASI & RAB TAHUNAN PROGRAM KERJA PPG SOLO SELATAN';
  const lapRows = [
    [title],
    ['NO', 'KEGIATAN', 'WAKTU', 'TAHUN', 'SASARAN/ PESERTA', 'TUJUAN KEGIATAN', 'RINCIAN BIAYA', 'EST. BIAYA', 'TEMPAT PELAKSANAAN', 'REALISASI PROKER', 'DESKRIPSI REALISASI PROKER', 'REALISASI PENGGUNAAN DANA']
  ];
  const grouped = prokerList.reduce((acc, curr) => {
    const pic = isKmm
      ? (curr.subBidang ? `DIVISI ${curr.subBidang.toUpperCase()}` : (curr.penanggungJawab || 'DIVISI UMUM'))
      : (curr.penanggungJawab || 'Tanpa Bidang');
    if (!acc[pic]) acc[pic] = [];
    acc[pic].push(curr);
    return acc;
  }, {});
  const sortedKeys = isKmm
    ? Object.keys(grouped).sort((a, b) => {
      const idxA = DAFTAR_SUB_BIDANG_KMM.findIndex(sb => a.includes(sb.toUpperCase()));
      const idxB = DAFTAR_SUB_BIDANG_KMM.findIndex(sb => b.includes(sb.toUpperCase()));
      return (idxA !== -1 ? idxA : 99) - (idxB !== -1 ? idxB : 99);
    })
    : Object.keys(grouped).sort();
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  sortedKeys.forEach((pic, gi) => {
    const letter = alphabet[gi % alphabet.length] || '';
    let subtotalEst = 0, subtotalReal = 0;
    lapRows.push([`${letter}.`, pic.toUpperCase()]);
    grouped[pic].forEach((p, idx) => {
      const est = Number(p.estBiaya) || 0;
      const real = Number(p.realisasiBiaya) || 0;
      subtotalEst += est; subtotalReal += real;
      lapRows.push([
        p.no || (idx + 1), p.kegiatan || '', p.waktu || '', getProkerYear(p),
        p.sasaran || '', p.tujuan || '', p.rincianBiaya || '', est,
        p.tempat || '', p.realisasiStatus === 'terlaksana' ? 'Terlaksana' : 'Belum Terlaksana',
        p.deskripsiRealisasi || '', real
      ]);
    });
    lapRows.push([null, `SUB TOTAL ${pic.toUpperCase()}`, null, null, null, null, null, subtotalEst, null, null, null, subtotalReal]);
  });
  const totalLabel = isKmm ? 'TOTAL KESELURUHAN BIDANG KMM' : 'TOTAL KESELURUHAN (PPG KONSOLIDASI)';
  lapRows.push([null, totalLabel, null, null, null, null, null, Number(stats.totalAnggaran) || 0, null, null, null, Number(stats.totalRealisasiDana) || 0]);

  const wsLap = XLSX.utils.aoa_to_sheet(lapRows);
  setColumnWidths(wsLap, [6, 42, 26, 10, 26, 30, 26, 16, 20, 16, 30, 20]);
  wsLap['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 11 } }];
  formatCurrencyCells(wsLap, lapRows.length, [7, 11]);

  // Sheet DATA_PROKER (datar, dapat diedit & diimport balik)
  const dataRows = [PROKER_IO_HEADERS, ...prokerList.map(p => prokerToIoRow(p, getProkerYear))];
  const wsData = XLSX.utils.aoa_to_sheet(dataRows);
  setColumnWidths(wsData, [42, 26, 10, 12, 16, 22, 26, 30, 20, 26, 16, 16, 16, 30, 20, 14, 26]);
  wsData['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: dataRows.length - 1, c: PROKER_IO_HEADERS.length - 1 } }) };
  formatCurrencyCells(wsData, dataRows.length, [10, 14]);

  const wsGuide = XLSX.utils.aoa_to_sheet(PETUNJUK_LINES);
  setColumnWidths(wsGuide, [110]);

  const wb = buildWorkbook([
    { name: 'LAPORAN', ws: wsLap },
    { name: 'DATA_PROKER', ws: wsData },
    { name: 'PETUNJUK', ws: wsGuide }
  ]);
  const filePrefix = isKmm
    ? `Laporan_RAB_LPJ_KMM_Solo_Selatan_${activeYear}_`
    : `Laporan_Realisasi_RAB_PPG_Solo_Selatan_${activeYear}_`;
  XLSX.writeFile(wb, `${filePrefix}${new Date().toISOString().slice(0, 10)}.xlsx`);
  showToast(`Berhasil mengekspor ${prokerList.length} program kerja ke Excel (.xlsx)!`, 'success');
}

// ── Template import (.xlsx) ─────────────────────────────────────
export function downloadProkerImportTemplate() {
  if (!xlsxReady()) { toastXlsxLoading(); return; }
  const XLSX = window.XLSX;
  const yearNow = new Date().getFullYear();
  const exampleYear = new Date().getMonth() === 11 ? yearNow + 1 : yearNow;
  const dataRows = [
    PROKER_IO_HEADERS,
    ['[CONTOH] Rapat Koordinasi Pengurus', `Agustus ${exampleYear}`, exampleYear, 'PPG', '', 'Sekretaris', 'Pengurus daerah', 'Konsolidasi program kerja tahun berjalan', 'Aula Daerah', 'Konsumsi dan ATK', 1500000, 'Direncanakan', '', '', 0, '', ''],
    ['[CONTOH] Pembinaan Rutin Divisi', 'Tiap Bulan', exampleYear, 'KMM', 'Keilmuan', 'KMM - Keilmuan', 'Anggota divisi', 'Pembinaan rutin anggota divisi', 'Balai warga', 'Konsumsi', 300000, 'Direncanakan', '', '', 0, '', '']
  ];
  const wsData = XLSX.utils.aoa_to_sheet(dataRows);
  setColumnWidths(wsData, [42, 26, 10, 12, 16, 22, 26, 30, 20, 26, 16, 16, 16, 30, 20, 14, 26]);
  wsData['!autofilter'] = { ref: 'A1:Q1' };
  formatCurrencyCells(wsData, dataRows.length, [10, 14]);

  const wsGuide = XLSX.utils.aoa_to_sheet(PETUNJUK_LINES);
  setColumnWidths(wsGuide, [110]);

  const picRows = [['BIDANG PPG (KATEGORI PPG)', 'DIVISI KMM (KATEGORI KMM)']];
  const maxLen = Math.max(PIC_BIDANG_PPG_IO.length, DAFTAR_SUB_BIDANG_KMM.length);
  for (let i = 0; i < maxLen; i++) picRows.push([PIC_BIDANG_PPG_IO[i] || '', DAFTAR_SUB_BIDANG_KMM[i] || '']);
  const wsPic = XLSX.utils.aoa_to_sheet(picRows);
  setColumnWidths(wsPic, [28, 28]);

  const wb = buildWorkbook([
    { name: 'DATA_PROKER', ws: wsData },
    { name: 'PETUNJUK', ws: wsGuide },
    { name: 'DAFTAR_PIC', ws: wsPic }
  ]);
  XLSX.writeFile(wb, 'Template_Import_Program_Kerja.xlsx');
  showToast('Template import program kerja berhasil diunduh. Hapus baris [CONTOH] sebelum mengisi.', 'success');
}

// ── Import wizard ───────────────────────────────────────────────
const wizardState = {
  rawRows: null,
  parsed: null,
  evaluated: [],
  fileName: '',
  batchIds: [],
  result: null
};

function wizardSettings() {
  const yearVal = document.getElementById('prokerImportDefaultYear')?.value;
  const catVal = document.getElementById('prokerImportDefaultKategori')?.value || 'AUTO';
  const updateDup = Boolean(document.getElementById('prokerImportUpdateDup')?.checked);
  return {
    defaultYear: parseInt(yearVal, 10) || new Date().getFullYear(),
    defaultKategori: catVal,
    updateDuplicates: updateDup
  };
}

function savableCount() {
  const { updateDuplicates } = wizardSettings();
  const existing = getProkerList();
  const byId = new Map(existing.map(p => [String(p.id), p]));
  return wizardState.evaluated.filter(item => {
    if (item.status === 'NEW') return true;
    if (item.status === 'DUPLICATE' && updateDuplicates && item.existingId) {
      const ex = byId.get(String(item.existingId));
      return ex && !ex.is_archived && getEffectiveProkerStatus(ex) !== 'done';
    }
    return false;
  }).length;
}

function reEvaluate() {
  if (!wizardState.parsed) return;
  const settings = wizardSettings();
  wizardState.evaluated = evaluateProkerRows(wizardState.parsed.rows, getProkerList(), settings);
  renderPreview();
}

function statusBadge(status) {
  if (status === 'NEW') return '<span class="import-badge badge-new">Siap</span>';
  if (status === 'DUPLICATE') return '<span class="import-badge badge-dup">Duplikat</span>';
  if (status === 'INVALID') return '<span class="import-badge badge-invalid">Perlu Diperbaiki</span>';
  return '<span class="import-badge" style="background:#e2e8f0;color:#475569;">Dilewati</span>';
}

function renderPreview() {
  const container = document.getElementById('prokerImportPreview');
  if (!container) return;
  const items = wizardState.evaluated;
  const count = s => items.filter(i => i.status === s).length;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('prokerStatTotal', items.length);
  set('prokerStatNew', count('NEW'));
  set('prokerStatDup', count('DUPLICATE'));
  set('prokerStatInvalid', count('INVALID') + count('SKIPPED'));

  const tbody = document.getElementById('prokerPreviewTbody');
  if (tbody) {
    let html = '';
    items.slice(0, 100).forEach((item, idx) => {
      const d = item.data || {};
      const notes = [...item.reasons, ...item.warnings.map(w => `Catatan: ${w}`)].join('; ');
      html += `
        <tr>
          <td style="text-align:center;font-weight:700;">${item.rowNumber}</td>
          <td style="text-align:center;">${statusBadge(item.status)}</td>
          <td style="font-weight:700;color:var(--text);">${esc(d.kegiatan || item.raw.kegiatan || '-')}</td>
          <td>${esc(d.waktu || item.raw.waktu || '-')}</td>
          <td style="text-align:center;">${esc(d.tahun || '-')}</td>
          <td style="text-align:center;">${esc(d.kategori || '-')}</td>
          <td>${esc(d.penanggungJawab || '-')}</td>
          <td style="text-align:right;">${d.estBiaya ? fmtRp(d.estBiaya) : '-'}</td>
          <td style="font-size:10.5px;color:${item.status === 'INVALID' ? '#dc2626' : 'var(--text-muted)'};">${esc(notes)}</td>
        </tr>`;
    });
    if (items.length > 100) {
      html += `<tr><td colspan="9" style="text-align:center;padding:8px;font-weight:700;color:var(--text-muted);background:var(--bg);">... Dan ${items.length - 100} data lainnya ...</td></tr>`;
    }
    tbody.innerHTML = html;
  }
  const submitBtn = document.getElementById('prokerImportSubmit');
  const savable = savableCount();
  if (submitBtn) {
    submitBtn.disabled = savable === 0;
    submitBtn.style.opacity = savable === 0 ? '0.5' : '1';
    const txt = document.getElementById('prokerImportSubmitText');
    if (txt) txt.textContent = savable > 0 ? `Simpan (${savable}) Data ke Database` : 'Tidak Ada Data untuk Disimpan';
  }
  container.style.display = 'block';
}

function populateMappingPanel(parsed) {
  const panel = document.getElementById('prokerColMapPanel');
  const grid = document.getElementById('prokerColMapGrid');
  if (!panel || !grid) return;
  const headers = parsed.headers || [];
  grid.innerHTML = PROKER_IO_FIELDS.map(f => {
    const selected = parsed.colMap ? parsed.colMap[f.key] : undefined;
    const options = [`<option value="">— tidak ada —</option>`]
      .concat(headers.map((h, i) => `<option value="${i}" ${selected === i ? 'selected' : ''}>${esc(h || `(kolom ${i + 1})`)}</option>`))
      .join('');
    return `
      <label style="display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:var(--text);">
        ${esc(f.label)}${f.required ? ' <span style="color:#dc2626;">*</span>' : ''}
        <select id="prokerMap_${f.key}" style="padding:7px 8px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);font-size:12px;">${options}</select>
      </label>`;
  }).join('');
  panel.style.display = 'block';
}

function applyMappingPanel() {
  if (!wizardState.rawRows) return;
  const override = {};
  PROKER_IO_FIELDS.forEach(f => {
    const sel = document.getElementById(`prokerMap_${f.key}`);
    if (sel && sel.value !== '') override[f.key] = parseInt(sel.value, 10);
  });
  wizardState.parsed = parseProkerSheetRows(wizardState.rawRows, override);
  if (wizardState.parsed.missingRequired.length) {
    showToast(`Kolom wajib masih kurang: ${wizardState.parsed.missingRequired.map(k => PROKER_IO_FIELDS.find(f => f.key === k)?.label || k).join(', ')}.`, 'warning');
    populateMappingPanel(wizardState.parsed);
    return;
  }
  document.getElementById('prokerColMapPanel').style.display = 'none';
  reEvaluate();
  showToast('Pemetaan kolom diterapkan. Silakan periksa pratinjau di bawah.', 'success');
}

function handleWizardFile(file) {
  if (!file) return;
  if (!xlsxReady()) { toastXlsxLoading(); return; }
  showToast(`Membaca berkas: ${file.name}...`, 'info');
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target.result);
      const wb = window.XLSX.read(data, { type: 'array', cellDates: true });
      let sheetName = wb.SheetNames.find(n => /data|proker/i.test(n)) || wb.SheetNames[0];
      const ws = wb.Sheets[sheetName];
      const rawRows = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', dateNF: 'yyyy-mm-dd' });
      wizardState.rawRows = rawRows;
      wizardState.fileName = file.name;
      wizardState.parsed = parseProkerSheetRows(rawRows);
      wizardState.batchIds = [];
      wizardState.result = null;
      document.getElementById('prokerImportResult').style.display = 'none';
      if (wizardState.parsed.headerIndex === -1) {
        showToast('Baris judul kolom tidak ditemukan. Pastikan baris pertama berisi nama kolom seperti pada template.', 'danger');
        return;
      }
      if (wizardState.parsed.missingRequired.length) {
        showToast('Beberapa kolom wajib tidak terdeteksi. Silakan petakan kolom secara manual di bawah.', 'warning');
        populateMappingPanel(wizardState.parsed);
        // Tetap tampilkan pratinjau evaluasi terbaik apa adanya
        reEvaluate();
        return;
      }
      document.getElementById('prokerColMapPanel').style.display = 'none';
      reEvaluate();
      document.getElementById('prokerImportPreview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      console.error('Error parsing proker import:', err);
      showToast('Gagal membaca berkas. Pastikan file tidak rusak atau terproteksi password.', 'danger');
    }
  };
  reader.readAsArrayBuffer(file);
}

function downloadProblemRows() {
  if (!xlsxReady()) { toastXlsxLoading(); return; }
  const items = wizardState.evaluated.filter(i => i.status === 'INVALID' || i.status === 'DUPLICATE');
  if (!items.length) { showToast('Tidak ada baris bermasalah untuk diunduh.', 'info'); return; }
  const rows = [['NO BARIS DI FILE', 'KEGIATAN', 'WAKTU', 'PIC / BIDANG', 'STATUS', 'ALASAN']];
  items.forEach(i => {
    rows.push([
      i.rowNumber,
      i.data?.kegiatan || i.raw.kegiatan || '',
      i.data?.waktu || i.raw.waktu || '',
      i.data?.penanggungJawab || i.raw.penanggungJawab || '',
      i.status === 'INVALID' ? 'Perlu Diperbaiki' : 'Duplikat',
      [...i.reasons, ...i.warnings].join('; ')
    ]);
  });
  const ws = window.XLSX.utils.aoa_to_sheet(rows);
  setColumnWidths(ws, [16, 42, 26, 22, 18, 70]);
  const wb = buildWorkbook([{ name: 'BARIS_BERMASALAH', ws }]);
  window.XLSX.writeFile(wb, `Laporan_Import_Proker_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

async function executeImport() {
  const { updateDuplicates } = wizardSettings();
  const existing = getProkerList();
  const byId = new Map(existing.map(p => [String(p.id), p]));
  const newItems = wizardState.evaluated.filter(i => i.status === 'NEW' && i.data);
  const dupUpdates = wizardState.evaluated.filter(i => {
    if (i.status !== 'DUPLICATE' || !i.existingId || !updateDuplicates) return false;
    const ex = byId.get(String(i.existingId));
    return ex && !ex.is_archived && getEffectiveProkerStatus(ex) !== 'done';
  });
  const skippedDup = wizardState.evaluated.filter(i => i.status === 'DUPLICATE').length - dupUpdates.length;
  const invalidCount = wizardState.evaluated.filter(i => i.status === 'INVALID').length;
  const totalSave = newItems.length + dupUpdates.length;
  if (!totalSave) { showToast('Tidak ada data yang siap disimpan.', 'warning'); return; }

  const progress = document.getElementById('prokerImportProgress');
  const progressText = document.getElementById('prokerImportProgressText');
  const submitBtn = document.getElementById('prokerImportSubmit');
  if (progress) progress.style.display = 'block';
  if (submitBtn) submitBtn.disabled = true;
  const setProgress = (done, total) => {
    if (progressText) progressText.textContent = `Menyimpan ${done}/${total} data...`;
  };
  setProgress(0, totalSave);

  let updated = 0, failed = 0;
  // Perbarui duplikat (tanpa menyentuh field realisasi/LPJ)
  dupUpdates.forEach(item => {
    const payload = { ...item.data };
    delete payload.realisasiStatus;
    delete payload.deskripsiRealisasi;
    delete payload.realisasiBiaya;
    delete payload.tglRealisasi;
    const res = updateProker(item.existingId, payload);
    if (res && res.success !== false) updated++; else failed++;
  });

  // Batch baru: undo nanti menghapus seluruh import ini, bukan potongan terakhir saja.
  if (newItems.length) resetProkerImportBatch();

  // Tambah data baru bertahap (per 10) agar ada progress
  const addedIds = [];
  let doneCount = dupUpdates.length;
  for (let i = 0; i < newItems.length; i += 10) {
    const chunk = newItems.slice(i, i + 10).map(item => item.data);
    const res = addProkerBatch(chunk);
    addedIds.push(...res.ids);
    failed += res.failed;
    doneCount += chunk.length;
    setProgress(doneCount, totalSave);
    await new Promise(resolve => setTimeout(resolve, 30));
  }

  wizardState.batchIds = getLastProkerImportBatch()?.ids || addedIds;
  const targetYear = newItems.find(i => i.data?.tahun)?.data?.tahun
    || wizardSettings().defaultYear;
  wizardState.result = { added: addedIds.length, updated, failed, skippedDup, invalidCount, targetYear };

  if (progress) progress.style.display = 'none';
  if (submitBtn) submitBtn.disabled = false;
  renderResult();
}

function renderResult() {
  const panel = document.getElementById('prokerImportResult');
  const textEl = document.getElementById('prokerImportResultText');
  const undoBtn = document.getElementById('prokerUndoImport');
  const errBtn = document.getElementById('prokerDownloadErrors');
  const r = wizardState.result;
  if (!panel || !textEl || !r) return;
  textEl.innerHTML = `Import selesai: <strong>${r.added}</strong> data baru ditambahkan`
    + (r.updated ? `, <strong>${r.updated}</strong> data lama diperbarui` : '')
    + (r.skippedDup ? `, ${r.skippedDup} duplikat dilewati` : '')
    + (r.invalidCount ? `, ${r.invalidCount} baris perlu diperbaiki` : '')
    + (r.failed ? `, ${r.failed} gagal disimpan` : '') + '.';
  const hasProblems = wizardState.evaluated.some(i => i.status === 'INVALID' || i.status === 'DUPLICATE');
  if (errBtn) errBtn.style.display = hasProblems ? '' : 'none';
  if (undoBtn) undoBtn.style.display = wizardState.batchIds.length ? '' : 'none';
  panel.style.display = 'block';
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function undoImport() {
  const batch = getLastProkerImportBatch();
  const ids = wizardState.batchIds.length ? wizardState.batchIds : (batch ? batch.ids : []);
  if (!ids.length) { showToast('Tidak ada batch import terakhir untuk dibatalkan.', 'warning'); return; }
  showConfirmModal({
    title: 'Batalkan Import Terakhir',
    message: `Hapus ${ids.length} data yang baru ditambahkan oleh import terakhir? Data yang sudah lama ada tidak ikut terhapus.`,
    icon: 'undo',
    iconBg: '#fee2e2',
    iconColor: '#dc2626',
    confirmText: 'Ya, Batalkan Import',
    confirmBtnColor: '#dc2626',
    onConfirm: () => {
      const res = deleteProkerBatch(ids);
      wizardState.batchIds = [];
      if (wizardState.result) wizardState.result.added = 0;
      const lastBar = document.getElementById('prokerLastBatchBar');
      if (lastBar) lastBar.style.display = 'none';
      const resultUndo = document.getElementById('prokerUndoImport');
      if (resultUndo) resultUndo.style.display = 'none';
      showToast(res.success
        ? `Import dibatalkan: ${res.deleted} data dihapus.`
        : 'Tidak ada data yang terhapus (batch mungkin sudah dibatalkan).', 'success');
      renderResult();
    }
  });
}

function finishWizard() {
  const targetYear = wizardState.result?.targetYear || wizardSettings().defaultYear;
  closeModal();
  ioHooks.refreshAfterImport(String(targetYear));
}

export function openProkerImportWizard() {
  if (!isSuperUser()) {
    showToast('Akses ditolak: Hanya Superadmin Daerah yang memiliki izin mengimpor program kerja.', 'danger');
    return;
  }
  const lastBatch = getLastProkerImportBatch();

  wizardState.rawRows = null;
  wizardState.parsed = null;
  wizardState.evaluated = [];
  wizardState.batchIds = lastBatch ? [...lastBatch.ids] : [];
  wizardState.result = null;

  const activeYear = String(ioHooks.getActiveYear());
  const defaultYear = /^\d{4}$/.test(activeYear)
    ? activeYear
    : String(new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0));
  const defaultKategori = wizardSettings().defaultKategori || 'AUTO';

  const modalHtml = `
    <div id="prokerImportWizardRoot" class="import-wizard-wrapper" style="padding:4px 0;">
      <div class="import-wizard-banner">
        <div class="flex flex-col gap-3">
          <div class="flex items-start gap-2.5">
            <span class="material-symbols-outlined text-emerald-600 dark:text-emerald-400 text-[24px] shrink-0 mt-0.5">lightbulb</span>
            <div class="min-w-0 flex-1">
              <div class="text-xs sm:text-[13px] font-extrabold text-slate-800 dark:text-slate-100">Import Program Kerja dari Excel</div>
              <p class="text-[11px] sm:text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed break-words">
                1) Unduh template, 2) Isi di Excel (satu baris = satu kegiatan), 3) Unggah di sini.
                Periksa pratinjaunya — tidak ada data yang tersimpan sebelum Anda menekan Simpan.
              </p>
            </div>
          </div>
          <button type="button" id="btnProkerTemplate" class="btn-download-template w-full justify-center cursor-pointer" title="Unduh Template Excel">
            <span class="material-symbols-outlined" style="font-size:16px;">download</span>
            <span>Unduh Template (.xlsx)</span>
          </button>
        </div>
      </div>

      ${lastBatch ? `
      <div id="prokerLastBatchBar" class="import-options-box" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px;padding:10px 12px;">
        <span class="material-symbols-outlined" style="font-size:18px;color:#b91c1c;">history</span>
        <span style="font-size:11.5px;color:var(--text);flex:1;min-width:180px;">
          Masih ada <strong>${lastBatch.count || lastBatch.ids.length}</strong> data dari import terakhir.
        </span>
        <button type="button" id="prokerUndoLastImport" class="btn-browse-file" style="display:inline-flex;background:#fef2f2;border-color:#fca5a5;color:#b91c1c;">
          <span class="material-symbols-outlined" style="font-size:15px;">undo</span>
          <span>Batalkan Import Terakhir</span>
        </button>
      </div>` : '<div id="prokerLastBatchBar" style="display:none;"></div>'}

      <div id="prokerImportDropZone" class="import-dropzone">
        <input type="file" id="prokerImportFile" accept=".xlsx,.xls,.csv" style="display:none;" />
        <span class="material-symbols-outlined" style="font-size:44px;color:#3b82f6;margin-bottom:6px;">cloud_upload</span>
        <div style="font-size:14px;font-weight:800;color:var(--text);">Pilih atau Tarik Berkas Excel / CSV ke Sini</div>
        <p style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">Mendukung Microsoft Excel (.xlsx, .xls) dan CSV. Kolom dikenali otomatis dari nama tajuknya.</p>
        <button type="button" id="btnProkerBrowseFile" class="btn-browse-file">
          <span class="material-symbols-outlined" style="font-size:16px;">folder_open</span>
          <span>Pilih Berkas Komputer</span>
        </button>
      </div>

      <div class="import-options-box" style="margin-top:14px;">
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;">
          <div style="flex:0 0 170px;min-width:0;">
            <label style="display:block;font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.2px;margin-bottom:4px;">Tahun default</label>
            <input type="number" id="prokerImportDefaultYear" style="width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);font-size:13px;font-weight:600;outline:none;box-sizing:border-box;" value="${esc(defaultYear)}" min="2000" max="2100" />
            <p style="font-size:10.5px;color:var(--text-muted);margin-top:3px;">Bila tahun tak tertulis</p>
          </div>
          <div style="flex:0 0 170px;min-width:0;">
            <label style="display:block;font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.2px;margin-bottom:4px;">Kategori default</label>
            <select id="prokerImportDefaultKategori" style="width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);font-size:13px;font-weight:600;outline:none;box-sizing:border-box;cursor-pointer;appearance:none;">
              <option value="AUTO" ${defaultKategori === 'AUTO' ? 'selected' : ''}>Otomatis (dari PIC)</option>
              <option value="PPG" ${defaultKategori === 'PPG' ? 'selected' : ''}>PPG</option>
              <option value="KMM" ${defaultKategori === 'KMM' ? 'selected' : ''}>KMM</option>
            </select>
          </div>
          <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;font-weight:700;color:var(--text);flex:1 1 260px;padding-top:8px;">
            <input type="checkbox" id="prokerImportUpdateDup" style="width:16px;height:16px;accent-color:#2563eb;flex-shrink:0;" />
            <span>Perbarui data duplikat yang belum selesai
              <span style="display:block;font-weight:500;color:var(--text-muted);font-size:10.5px;">Realisasi/LPJ tidak diubah. Matikan = duplikat dilewati.</span>
            </span>
          </label>
        </div>
      </div>

      <div id="prokerColMapPanel" class="import-options-box" style="display:none;margin-top:14px;">
        <div style="font-size:12px;font-weight:800;color:var(--text);">Sesuaikan Kolom</div>
        <p style="font-size:11px;color:var(--text-muted);margin:4px 0 10px;">
          Kolom wajib (KEGIATAN, WAKTU, PIC / BIDANG) belum terdeteksi otomatis. Pilih kolom yang sesuai untuk tiap field, lalu klik Terapkan.
        </p>
        <div id="prokerColMapGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;"></div>
        <button type="button" id="btnProkerApplyMapping" class="btn-browse-file" style="margin-top:12px;">
          <span class="material-symbols-outlined" style="font-size:16px;">check_circle</span>
          <span>Terapkan Pemetaan</span>
        </button>
      </div>

      <div id="prokerImportPreview" style="display:none;margin-top:16px;">
        <div class="import-stat-grid">
          <div class="import-stat-card">
            <span class="lbl">Total Terbaca</span>
            <span id="prokerStatTotal" class="val" style="color:#0284c7;">0</span>
          </div>
          <div class="import-stat-card">
            <span class="lbl">Siap Disimpan</span>
            <span id="prokerStatNew" class="val" style="color:#10b981;">0</span>
          </div>
          <div class="import-stat-card">
            <span class="lbl">Duplikat Terdeteksi</span>
            <span id="prokerStatDup" class="val" style="color:#f59e0b;">0</span>
          </div>
          <div class="import-stat-card">
            <span class="lbl">Perlu Diperbaiki</span>
            <span id="prokerStatInvalid" class="val" style="color:#ef4444;">0</span>
          </div>
        </div>

        <div class="import-table-wrap">
          <table class="import-preview-table">
            <thead>
              <tr>
                <th style="width:52px;text-align:center;">Baris</th>
                <th style="width:110px;text-align:center;">Status</th>
                <th style="min-width:170px;">Kegiatan</th>
                <th style="min-width:130px;">Waktu</th>
                <th style="width:64px;text-align:center;">Tahun</th>
                <th style="width:80px;text-align:center;">Kategori</th>
                <th style="min-width:130px;">PIC / Bidang</th>
                <th style="width:110px;text-align:right;">Est. Biaya</th>
                <th style="min-width:170px;">Keterangan</th>
              </tr>
            </thead>
            <tbody id="prokerPreviewTbody"></tbody>
          </table>
        </div>

        <div id="prokerImportProgress" style="display:none;margin-top:12px;">
          <div style="font-size:12px;font-weight:700;color:var(--text);" id="prokerImportProgressText">Menyimpan...</div>
        </div>

        <div class="import-modal-footer">
          <button type="button" id="prokerImportCancel" class="btn-cancel-import">
            <span>Batal</span>
          </button>
          <button type="button" id="prokerImportSubmit" class="btn-submit-import">
            <span class="material-symbols-outlined" style="font-size:18px;">save</span>
            <span id="prokerImportSubmitText">Simpan ke Database</span>
          </button>
        </div>
      </div>

      <div id="prokerImportResult" class="import-options-box" style="display:none;margin-top:16px;">
        <div style="font-size:12px;font-weight:800;color:var(--text);">Hasil Import</div>
        <p id="prokerImportResultText" style="font-size:12px;color:var(--text-muted);margin:6px 0 12px;line-height:1.6;"></p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" id="prokerDownloadErrors" class="btn-browse-file" style="display:none;">
            <span class="material-symbols-outlined" style="font-size:16px;">download</span>
            <span>Unduh Laporan Baris Bermasalah</span>
          </button>
          <button type="button" id="prokerUndoImport" class="btn-browse-file" style="display:none;background:#fef2f2;border-color:#fca5a5;color:#b91c1c;">
            <span class="material-symbols-outlined" style="font-size:16px;">undo</span>
            <span>Batalkan Import Ini</span>
          </button>
          <button type="button" id="prokerImportDone" class="btn-submit-import">
            <span class="material-symbols-outlined" style="font-size:18px;">check</span>
            <span>Selesai</span>
          </button>
        </div>
      </div>
    </div>
  `;

  openModal('Import Program Kerja (Excel / CSV)', 'upload_file', modalHtml, 'wide');

  // Label floating untuk field Tahun/Kategori di wizard (modal dibuat dinamis).
  const wizardRoot = document.getElementById('prokerImportWizardRoot');
  if (wizardRoot && typeof window.initFloatingLabels === 'function') {
    window.initFloatingLabels(wizardRoot);
  }

  document.getElementById('btnProkerTemplate')?.addEventListener('click', downloadProkerImportTemplate);
  const fileInput = document.getElementById('prokerImportFile');
  const dropZone = document.getElementById('prokerImportDropZone');
  document.getElementById('btnProkerBrowseFile')?.addEventListener('click', () => fileInput?.click());
  dropZone?.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('drag-active'); });
  dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('drag-active'));
  dropZone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-active');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) handleWizardFile(e.dataTransfer.files[0]);
  });
  fileInput?.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) handleWizardFile(e.target.files[0]);
    e.target.value = '';
  });
  ['prokerImportDefaultYear', 'prokerImportDefaultKategori', 'prokerImportUpdateDup'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => { if (wizardState.parsed) reEvaluate(); });
  });
  document.getElementById('btnProkerApplyMapping')?.addEventListener('click', applyMappingPanel);
  document.getElementById('prokerImportCancel')?.addEventListener('click', closeModal);
  document.getElementById('prokerImportSubmit')?.addEventListener('click', () => {
    const { updateDuplicates } = wizardSettings();
    const existing = getProkerList();
    const byId = new Map(existing.map(p => [String(p.id), p]));
    const newItems = wizardState.evaluated.filter(i => i.status === 'NEW' && i.data);
    const dupUpdates = wizardState.evaluated.filter(i => {
      if (i.status !== 'DUPLICATE' || !i.existingId || !updateDuplicates) return false;
      const ex = byId.get(String(i.existingId));
      return ex && !ex.is_archived && getEffectiveProkerStatus(ex) !== 'done';
    });
    const totalSave = newItems.length + dupUpdates.length;
    if (!totalSave) { showToast('Tidak ada data yang siap disimpan.', 'warning'); return; }

    showConfirmModal({
      title: 'Konfirmasi Simpan Import',
      message: `Yakin ingin menyimpan ${totalSave} data program kerja ke database? Tindakan ini akan menambahkan ${newItems.length} data baru${dupUpdates.length ? ` dan memperbarui ${dupUpdates.length} data` : ''}.`,
      icon: 'save',
      iconBg: '#e2e8f0',
      iconColor: '#2563eb',
      confirmText: 'Ya, Simpan',
      confirmBtnColor: '#2563eb',
      onConfirm: () => {
        executeImport();
      }
    });
  });
  document.getElementById('prokerDownloadErrors')?.addEventListener('click', downloadProblemRows);
  document.getElementById('prokerUndoImport')?.addEventListener('click', undoImport);
  document.getElementById('prokerUndoLastImport')?.addEventListener('click', undoImport);
  document.getElementById('prokerImportDone')?.addEventListener('click', finishWizard);
}
