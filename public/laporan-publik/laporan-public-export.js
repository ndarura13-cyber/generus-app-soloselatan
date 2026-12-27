/* ═══════════════════════════════════════════════════════════════
   laporan-public-export.js — Unduhan publik (Phase 5)
   Buku Pleno & LPJ: dokumen cetak (simpan PDF) dari data publik.
   RAB Ringkas: Excel (.xlsx) mengikuti format LAPORAN dashboard.
   Tampilan disamakan dengan dashboard, tetapi kolom sensitif
   (RINCIAN BIAYA, DESKRIPSI REALISASI PROKER) selalu kosong —
   sumbernya transform publik yang tidak membawa data tersebut.
   ═══════════════════════════════════════════════════════════════ */
import { DIVISI_KMM_ORDER } from './laporan-public-data.js';

const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const fmtRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
const fmtPct = (n) => (Number(n) || 0).toFixed(1) + '%';
const pctOf = (real, est) => est > 0 ? Number(((real / est) * 100).toFixed(1)) : 0;

// Sama dengan getPpgBidangOrderIndex di dashboard-proker.js (urutan bidang PPG).
function getPpgBidangOrderIndex(name) {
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

function kmmDivisiIndex(bidang) {
  const sub = String(bidang || '').replace(/^Divisi\s+/i, '');
  const idx = DIVISI_KMM_ORDER.indexOf(sub);
  return idx === -1 ? 99 : idx;
}

// Urutan kelompok: PPG dulu (urutan bidang resmi), lalu KMM (urutan divisi resmi).
function compareGroup(a, b) {
  if (a.kategori !== b.kategori) return a.kategori === 'PPG' ? -1 : 1;
  if (a.kategori === 'KMM') {
    const d = kmmDivisiIndex(a.bidang) - kmmDivisiIndex(b.bidang);
    if (d) return d;
  } else {
    const d = getPpgBidangOrderIndex(a.bidang) - getPpgBidangOrderIndex(b.bidang);
    if (d) return d;
  }
  return String(a.bidang).localeCompare(String(b.bidang), 'id');
}

const isTerlaksana = (r) => r?.realisasiStatus === 'terlaksana' || (!r?.realisasiStatus && r?.status === 'done');
const countTerlaksana = (rows = []) => rows.filter(isTerlaksana).length;

const PRINT_CSS = `
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 16px; color:#1e293b; }
  h2 { margin: 0 0 2px 0; color: #0b386b; font-size: 17px; font-weight: 900; }
  h3 { margin: 20px 0 6px 0; color: #1e40af; font-size: 13.5px; font-weight: 800; border-bottom: 2px solid #93c5fd; padding-bottom: 4px; }
  h4 { margin: 12px 0 6px 0; color:#0b386b; font-size:12.5px; font-weight:800; }
  p { margin: 2px 0 12px 0; font-size: 11px; color:#64748b; }
  table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 8px; margin-bottom: 16px; }
  th { background: #f1f5f9; padding: 7px 5px; border:1px solid #94a3b8; text-align: left; font-size: 9.5px; font-weight: 800; color:#334155; }
  td { padding:6px 6px; border:1px solid #cbd5e1; font-size:11px; vertical-align:top; }
  .summary-box { display: flex; gap: 16px; font-size: 11px; padding: 8px 12px; background:#f0f9ff; border:1.5px solid #bae6fd; border-radius: 6px; margin-bottom: 14px; flex-wrap: wrap; }
  .group-row td { background:#cfe2f3; font-weight:900; font-size:12px; color:#0b386b; padding:7px 5px; border:1px solid #94a3b8; }
  .num { text-align:right; font-variant-numeric: tabular-nums; white-space:nowrap; font-weight:bold; }
  .ctr { text-align:center; }
  .subtotal td { background:#f8fafc; font-weight:bold; border-top:1.5px solid #64748b; border-bottom:1.5px solid #64748b; }
  .badge { display:inline-block; padding:3px 8px; border-radius:12px; font-size:9.5px; font-weight:bold; color:#fff; white-space:nowrap; }
  .b-terlaksana { background:#0e7039; } .b-belum { background:#991b1b; }
  .badge-status { display:inline-block; padding:3px 8px; border-radius:12px; font-size:9px; font-weight:bold; color:#fff; background:#475569; white-space:nowrap; }
  .badge-status.t-atas { background:#991b1b; } .badge-status.t-sesuai { background:#0e7039; }
  .badge-status.t-bawah { background:#b45309; } .badge-status.t-tanpa { background:#64748b; }
  @media print { button { display: none; } body { margin: 8px; } @page { size: landscape; margin: 8mm; } .page-break { page-break-before: always; } }
`;

// Kelompokkan baris publik per kategori+bidang, terurut PPG lalu KMM.
function groupRows(rows = []) {
  const map = new Map();
  (rows || []).forEach(r => {
    const key = `${r.kategori}|${r.bidang}`;
    if (!map.has(key)) map.set(key, { kategori: r.kategori, bidang: r.bidang, items: [] });
    map.get(key).items.push(r);
  });
  return [...map.values()].sort(compareGroup);
}

const DETAIL_HEAD = '<tr>' +
  '<th style="width:25px;text-align:center;">NO</th>' +
  '<th style="min-width:180px;">KEGIATAN</th>' +
  '<th style="min-width:90px;">WAKTU</th>' +
  '<th style="min-width:110px;">SASARAN/ PESERTA</th>' +
  '<th style="min-width:150px;">TUJUAN KEGIATAN</th>' +
  '<th style="min-width:140px;">RINCIAN BIAYA</th>' +
  '<th style="min-width:95px;text-align:right;">EST. BIAYA</th>' +
  '<th style="min-width:90px;">TEMPAT PELAKSANAAN</th>' +
  '<th style="min-width:110px;text-align:center;">REALISASI PROKER<br/>(TERLAKSANA/BELUM)</th>' +
  '<th style="min-width:140px;">DESKRIPSI REALISASI PROKER</th>' +
  '<th style="min-width:95px;text-align:right;">REALISASI PENGGUNAAN</th>' +
  '</tr>';

// Tabel detail 11 kolom ala dashboard (generatePrintRows). Kolom sensitif dikosongkan.
function detailSectionHtml(rows = []) {
  const groups = groupRows(rows);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let html = '';
  let totalEst = 0, totalReal = 0;

  groups.forEach((g, gi) => {
    const letter = alphabet[gi % alphabet.length] || '';
    let subEst = 0, subReal = 0;
    html += `<tr class="group-row"><td class="ctr">${letter}.</td><td colspan="10">${esc(String(g.bidang).toUpperCase())}</td></tr>`;

    g.items.forEach((r, idx) => {
      const est = Number(r.anggaran) || 0, real = Number(r.realisasi) || 0;
      const terlaksana = isTerlaksana(r);
      subEst += est; subReal += real;
      html += `<tr>
        <td class="ctr" style="font-weight:bold;">${esc(r.no ?? (idx + 1))}</td>
        <td style="font-weight:600;">${esc(r.kegiatan)}</td>
        <td style="white-space:nowrap;">${esc(r.waktu)}</td>
        <td>${esc(r.sasaran || '-')}</td>
        <td>${esc(r.tujuan || '-')}</td>
        <td class="ctr">—</td>
        <td class="num" style="color:#0e7039;">${est > 0 ? fmtRp(est) : 'Rp -'}</td>
        <td>${esc(r.tempat || '-')}</td>
        <td class="ctr"><span class="badge ${terlaksana ? 'b-terlaksana' : 'b-belum'}">${terlaksana ? 'Terlaksana' : 'Belum Terlaksana'}</span></td>
        <td class="ctr">—</td>
        <td class="num" style="color:#1e40af;">${real > 0 ? fmtRp(real) : (terlaksana ? 'Rp -' : '')}</td>
      </tr>`;
    });

    html += `<tr class="subtotal"><td colspan="6" style="text-align:right;">SUB TOTAL ${esc(String(g.bidang).toUpperCase())}</td>
      <td class="num" style="color:#0e7039;">${fmtRp(subEst)}</td><td colspan="3"></td>
      <td class="num" style="color:#1e40af;">${fmtRp(subReal)}</td></tr>`;
    totalEst += subEst; totalReal += subReal;
  });

  if (!html) html = '<tr><td colspan="11" class="ctr">Tidak ada data program kerja pada tahun ini.</td></tr>';
  return { html, totalEst, totalReal };
}

function subtotalBagianHtml(label, est, real, style) {
  return `<tr style="${style}"><td colspan="6" style="text-align:right;padding:8px;">${esc(label)}</td>` +
    `<td class="num" style="font-size:11.5px;color:#0e7039;">${fmtRp(est)}</td><td colspan="3"></td>` +
    `<td class="num" style="font-size:11.5px;color:#1e40af;">${fmtRp(real)}</td></tr>`;
}

// Rekapan umum 9 divisi KMM ala dashboard (generateKmmRekapanUmumTableHtml).
const KMM_REKAPAN_MAP = [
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

function kmmRekapanHtml(kmmRows = [], tahun) {
  let totalEst = 0;
  const rows = KMM_REKAPAN_MAP.map((item, idx) => {
    const k = item.key.toLowerCase();
    const estSum = (kmmRows || []).filter(r => {
      const sub = String(r.bidang || '').replace(/^Divisi\s+/i, '').toLowerCase();
      return sub === k || String(r.bidang || '').toLowerCase().includes(k);
    }).reduce((a, r) => a + (Number(r.anggaran) || 0), 0);
    totalEst += estSum;
    const rincianCell = idx === 0
      ? '<td rowspan="9" class="ctr" style="vertical-align:middle;font-weight:bold;color:#0b386b;font-size:12px;">—</td>' : '';
    return `<tr>
      <td class="ctr" style="font-weight:bold;">${idx + 1}</td>
      <td style="font-weight:bold;">${item.label}</td><td></td><td></td><td></td>
      ${rincianCell}
      <td class="num" style="color:#0e7039;">${estSum > 0 ? fmtRp(estSum) : 'Rp -'}</td>
      <td class="ctr" style="font-weight:600;">Daerah</td></tr>`;
  }).join('');

  return `<table>
    <thead>
      <tr>
        <th class="ctr" style="width:35px;">NO</th>
        <th class="ctr" style="min-width:180px;">KEGIATAN</th>
        <th class="ctr" style="width:80px;">WAKTU</th>
        <th class="ctr" style="width:110px;">SASARAN/<br/>PESERTA</th>
        <th class="ctr" style="width:140px;">TUJUAN KEGIATAN</th>
        <th class="ctr" style="width:110px;">RINCIAN BIAYA</th>
        <th class="ctr num" style="width:125px;">EST. BIAYA</th>
        <th class="ctr" style="width:100px;">TEMPAT<br/>PELAKSANAAN</th>
      </tr>
      <tr class="group-row"><td colspan="8">G. KEGIATAN MUDA MUDI (${esc(tahun)})</td></tr>
    </thead>
    <tbody>${rows}
      <tr class="subtotal"><td colspan="6" style="text-align:right;">SUB TOTAL</td>
        <td class="num" style="color:#0e7039;">${fmtRp(totalEst)}</td><td></td></tr>
    </tbody></table>`;
}

function openPrint(title, bodyHtml) {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>
    <button onclick="window.print()" style="padding:8px 16px;background:#1a56c4;color:#fff;border:none;border-radius:6px;font-weight:bold;cursor:pointer;margin-bottom:12px;">Cetak / Simpan PDF</button>
    ${bodyHtml}
    <script>window.addEventListener('load', () => setTimeout(() => window.print(), 300));</script>
  </body></html>`);
  win.document.close();
  return true;
}

// ===== Buku Pleno (versi publik, struktur sama dengan dashboard) =====
export function downloadPlenoPublik({ tahun, proker = [], stats } = {}) {
  const ppgList = (proker || []).filter(r => r.kategori !== 'KMM');
  const kmmList = (proker || []).filter(r => r.kategori === 'KMM');
  const ppg = detailSectionHtml(ppgList);
  const kmm = detailSectionHtml(kmmList);
  const grandEst = ppg.totalEst + kmm.totalEst;
  const grandReal = ppg.totalReal + kmm.totalReal;
  const persen = pctOf(grandReal, grandEst);
  const terlaksana = stats?.totalTerlaksana ?? countTerlaksana(proker);
  const belum = stats?.totalBelumTerlaksana ?? (proker || []).length - terlaksana;

  const body = `
    <h2>BUKU PLENO GABUNGAN: PROGRAM KERJA &amp; LAPORAN REALISASI DANA (LPJ)</h2>
    <p>PENGURUS DAERAH PPG SOLO SELATAN &amp; BIDANG KEGIATAN MUDA-MUDI (KMM) &bull; TAHUN ANGGARAN ${esc(tahun)} &bull; VERSI PUBLIK &bull; Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</p>
    <div class="summary-box">
      <div><strong>Total Program Se-Daerah:</strong> ${(proker || []).length} Program (${ppgList.length} PPG + ${kmmList.length} KMM)</div>
      <div><strong>Total Anggaran RAB Konsolidasi:</strong> ${fmtRp(grandEst)}</div>
      <div><strong>Total Realisasi Dana LPJ:</strong> ${fmtRp(grandReal)}</div>
      <div><strong>Rasio Penyerapan:</strong> ${fmtPct(persen)}</div>
      <div><strong>Ketercapaian:</strong> ${terlaksana} Terlaksana &bull; ${belum} Belum</div>
    </div>

    <h3>BAGIAN I: PROGRAM KERJA BIDANG-BIDANG PENGURUS PPG DAERAH</h3>
    <table><thead>${DETAIL_HEAD}</thead><tbody>
      ${ppg.html}
      ${subtotalBagianHtml('SUB TOTAL BAGIAN I (BIDANG PPG)', ppg.totalEst, ppg.totalReal, 'background:#e2e8f0;font-weight:900;')}
    </tbody></table>

    <div class="page-break"></div>
    <h3>BAGIAN II: PROGRAM KERJA 9 DIVISI BIDANG KEGIATAN MUDA-MUDI (KMM)</h3>
    <h4>A. REKAPAN UMUM BIDANG KMM (9 DIVISI)</h4>
    ${kmmRekapanHtml(kmmList, tahun)}

    <h4>B. LAMPIRAN: RINCIAN PROGRAM KERJA &amp; REALISASI LPJ KMM PER SUB-BIDANG</h4>
    <table><thead>${DETAIL_HEAD}</thead><tbody>
      ${kmm.html}
      ${subtotalBagianHtml('SUB TOTAL BAGIAN II (9 DIVISI KMM)', kmm.totalEst, kmm.totalReal, 'background:#fce7f3;font-weight:900;')}
      ${subtotalBagianHtml('GRAND TOTAL KONSOLIDASI DAERAH (PPG + KMM)', grandEst, grandReal, 'background:#cfe2f3;font-weight:900;border-top:2.5px solid #0b386b;border-bottom:2.5px solid #0b386b;')}
    </tbody></table>
    <p style="margin-top:12px;">Catatan: Versi publik tidak memuat rincian biaya dan deskripsi realisasi per kegiatan (kolom dikosongkan).</p>`;
  return openPrint(`Buku Pleno Publik ${tahun} — PPG Solo Selatan`, body);
}

// ===== LPJ Tahunan (versi publik, format sama dengan dashboard) =====
// Kolom TARGET: label penyerapan dana terhadap RAB per bidang/divisi.
function targetBadgeHtml(est, real) {
  const persen = pctOf(real, est);
  const [label, cls] = est <= 0
    ? (real > 0 ? ['Di Atas Target RAB', 't-atas'] : ['Tanpa Anggaran', 't-tanpa'])
    : persen > 100 ? ['Di Atas Target RAB', 't-atas']
    : persen === 100 ? ['Sesuai Target RAB', 't-sesuai']
    : ['Di Bawah Target RAB', 't-bawah'];
  return `<span class="badge-status ${cls}">${label}</span>`;
}

function lpjRowHtml(no, label, count, est, real, highlight = false) {
  return `<tr${highlight ? ' style="background:#f0f9ff;font-weight:bold;"' : ''}>
    <td class="ctr">${no}</td><td>${esc(label)}</td><td class="ctr">${count}</td>
    <td class="num" style="color:#0e7039;">${fmtRp(est)}</td>
    <td class="num" style="color:#1e40af;">${fmtRp(real)}</td>
    <td class="ctr">${fmtPct(pctOf(real, est))}</td>
    <td class="ctr">${targetBadgeHtml(est, real)}</td></tr>`;
}

export function downloadLPJPuplik({ tahun, agregasi = [], proker = [], stats } = {}) {
  const sorted = [...(agregasi || [])].sort(compareGroup);
  const ppgRows = sorted.filter(g => g.kategori !== 'KMM');
  const kmmRows = sorted.filter(g => g.kategori === 'KMM');

  // LPJ PPG: baris KMM (Global) disisipkan sebelum Sarana Prasarana (urutan 6),
  // sama seperti tab PPG di dashboard. Hanya bila ada data KMM.
  const kmmGlobal = kmmRows.length ? {
    count: kmmRows.reduce((a, g) => a + (Number(g.count) || 0), 0),
    est: kmmRows.reduce((a, g) => a + (Number(g.anggaran) || 0), 0),
    real: kmmRows.reduce((a, g) => a + (Number(g.realisasi) || 0), 0)
  } : null;

  const buildRows = (rows, { globalInsert = null, stripDivisi = false } = {}) => {
    const out = [];
    let inserted = false;
    rows.forEach(g => {
      if (globalInsert && !inserted && getPpgBidangOrderIndex(g.bidang) === 6) {
        out.push(lpjRowHtml(out.length + 1, 'KMM (Global)', globalInsert.count, globalInsert.est, globalInsert.real, true));
        inserted = true;
      }
      const label = stripDivisi ? String(g.bidang).replace(/^Divisi\s+/i, '') : g.bidang;
      out.push(lpjRowHtml(out.length + 1, label, g.count, g.anggaran, g.realisasi));
    });
    if (globalInsert && !inserted) {
      out.push(lpjRowHtml(out.length + 1, 'KMM (Global)', globalInsert.count, globalInsert.est, globalInsert.real, true));
    }
    return out.join('');
  };

  const sum = (rows) => ({
    count: rows.reduce((a, g) => a + (Number(g.count) || 0), 0),
    est: rows.reduce((a, g) => a + (Number(g.anggaran) || 0), 0),
    real: rows.reduce((a, g) => a + (Number(g.realisasi) || 0), 0)
  });
  const ppgSum = sum(ppgRows), kmmSum = sum(kmmRows);
  const grandEst = ppgSum.est + kmmSum.est, grandReal = ppgSum.real + kmmSum.real;
  const grandCount = stats?.total ?? ppgSum.count + kmmSum.count;
  const terlaksana = stats?.totalTerlaksana ?? countTerlaksana(proker);
  const belum = stats?.totalBelumTerlaksana ?? (proker || []).length - terlaksana;
  const showStatus = Boolean(stats) || (proker || []).length > 0;

  const lpjHead = '<tr><th style="width:28px;text-align:center;">NO</th><th>KATEGORI / BIDANG</th>' +
    '<th class="ctr">JUMLAH PROGRAM</th><th class="num">EST. BIAYA (RP)</th>' +
    '<th class="num">REALISASI PENGGUNAAN (RP)</th><th class="ctr">%</th><th class="ctr">TARGET</th></tr>';
  const emptyRow = '<tr><td colspan="7" class="ctr">Tidak ada data program kerja pada tahun ini.</td></tr>';

  const body = `
    <h2>LAPORAN PERTANGGUNGJAWABAN (LPJ) TAHUNAN</h2>
    <p>PPG Solo Selatan &bull; Tahun Anggaran ${esc(tahun)} &bull; VERSI PUBLIK &bull; Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</p>
    <div class="summary-box">
      <div><strong>Total Program:</strong> ${grandCount} Prog</div>
      <div><strong>Est. Anggaran (RAB):</strong> ${fmtRp(grandEst)}</div>
      <div><strong>Realisasi Dana:</strong> ${fmtRp(grandReal)}</div>
      <div><strong>Penyerapan:</strong> ${fmtPct(pctOf(grandReal, grandEst))}</div>
      ${showStatus ? `<div><strong>Terlaksana:</strong> ${terlaksana} &bull; <strong>Belum:</strong> ${belum}</div>` : ''}
    </div>

    <h3>BAGIAN I: REKAPAN BIDANG-BIDANG PENGURUS PPG DAERAH</h3>
    <table><thead>${lpjHead}</thead><tbody>
      ${buildRows(ppgRows, { globalInsert: kmmGlobal }) || emptyRow}
    </tbody>
    <tfoot><tr class="subtotal"><td colspan="3" style="text-align:right;">TOTAL KESELURUHAN${kmmGlobal ? ' (PPG + KMM GLOBAL)' : ''}</td>
      <td class="num" style="color:#0e7039;">${fmtRp(grandEst)}</td>
      <td class="num" style="color:#1e40af;">${fmtRp(grandReal)}</td>
      <td class="ctr">${fmtPct(pctOf(grandReal, grandEst))}</td><td class="ctr">${targetBadgeHtml(grandEst, grandReal)}</td></tr></tfoot></table>

    <div class="page-break"></div>
    <h3>BAGIAN II: REKAPAN BIDANG KEGIATAN MUDA-MUDI (KMM)</h3>
    <table><thead>${lpjHead}</thead><tbody>
      ${buildRows(kmmRows, { stripDivisi: true }) || emptyRow}
    </tbody>
    <tfoot><tr class="subtotal"><td colspan="3" style="text-align:right;">TOTAL KESELURUHAN BIDANG KMM</td>
      <td class="num" style="color:#0e7039;">${fmtRp(kmmSum.est)}</td>
      <td class="num" style="color:#1e40af;">${fmtRp(kmmSum.real)}</td>
      <td class="ctr">${fmtPct(pctOf(kmmSum.real, kmmSum.est))}</td><td class="ctr">${targetBadgeHtml(kmmSum.est, kmmSum.real)}</td></tr></tfoot></table>
    <p style="margin-top:12px;">Catatan: Versi publik LPJ hanya memuat rekap per bidang/divisi. Rincian per kegiatan tersedia pada Buku Pleno Lengkap.</p>`;
  return openPrint(`LPJ Tahunan Publik ${tahun} — PPG Solo Selatan`, body);
}

// ===== RAB Ringkas (Excel) =====
function ensureXlsx(timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (window.XLSX) return resolve(true);
    const started = Date.now();
    const timer = setInterval(() => {
      if (window.XLSX) { clearInterval(timer); resolve(true); }
      else if (Date.now() - started > timeoutMs) { clearInterval(timer); resolve(false); }
    }, 100);
  });
}

function formatCurrencyCells(XLSX, ws, rowCount, colIndexes, fromRow = 0) {
  for (let r = fromRow; r < rowCount; r++) {
    colIndexes.forEach(c => {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === 'number') cell.z = '#,##0';
    });
  }
}

export async function downloadRABPublik({ tahun, proker = [], agregasi = [] } = {}) {
  const ready = await ensureXlsx();
  if (!ready) return false;
  const XLSX = window.XLSX;

  // Sheet LAPORAN: mengikuti format dashboard (exportProkerXlsx), tanpa
  // RINCIAN BIAYA dan DESKRIPSI REALISASI PROKER (dikosongkan untuk publik).
  const lapRows = [
    [`LAPORAN REALISASI & RAB TAHUNAN PROGRAM KERJA PPG SOLO SELATAN — VERSI PUBLIK ${tahun}`],
    ['NO', 'KEGIATAN', 'WAKTU', 'TAHUN', 'SASARAN/ PESERTA', 'TUJUAN KEGIATAN', 'RINCIAN BIAYA', 'EST. BIAYA', 'TEMPAT PELAKSANAAN', 'REALISASI PROKER', 'DESKRIPSI REALISASI PROKER', 'REALISASI PENGGUNAAN DANA']
  ];
  const totals = { PPG: { est: 0, real: 0 }, KMM: { est: 0, real: 0 } };
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  groupRows(proker).forEach((g, gi) => {
    const letter = alphabet[gi % alphabet.length] || '';
    let subEst = 0, subReal = 0;
    lapRows.push([`${letter}.`, String(g.bidang).toUpperCase()]);
    g.items.forEach(r => {
      const est = Number(r.anggaran) || 0, real = Number(r.realisasi) || 0;
      subEst += est; subReal += real;
      lapRows.push([
        r.no, r.kegiatan || '', r.waktu || '', r.tahun,
        r.sasaran || '', r.tujuan || '', '—', est,
        r.tempat || '', isTerlaksana(r) ? 'Terlaksana' : 'Belum Terlaksana',
        '—', real
      ]);
    });
    lapRows.push([null, `SUB TOTAL ${String(g.bidang).toUpperCase()}`, null, null, null, null, null, subEst, null, null, null, subReal]);
    const bucket = g.kategori === 'KMM' ? totals.KMM : totals.PPG;
    bucket.est += subEst; bucket.real += subReal;
  });
  const totalRow = (label, est, real) => [null, label, null, null, null, null, null, est, null, null, null, real];
  if (totals.PPG.est || totals.PPG.real || !(proker || []).some(r => r.kategori === 'KMM')) {
    lapRows.push(totalRow('TOTAL KESELURUHAN (PPG KONSOLIDASI)', totals.PPG.est, totals.PPG.real));
  }
  if ((proker || []).some(r => r.kategori === 'KMM')) {
    lapRows.push(totalRow('TOTAL KESELURUHAN BIDANG KMM', totals.KMM.est, totals.KMM.real));
    lapRows.push(totalRow('TOTAL KESELURUHAN (PPG + KMM)', totals.PPG.est + totals.KMM.est, totals.PPG.real + totals.KMM.real));
  }

  const wsLap = XLSX.utils.aoa_to_sheet(lapRows);
  wsLap['!cols'] = [6, 42, 26, 10, 26, 30, 26, 16, 20, 16, 30, 20].map(wch => ({ wch }));
  wsLap['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 11 } }];
  formatCurrencyCells(XLSX, wsLap, lapRows.length, [7, 11]);

  // Sheet RINGKASAN_PER_BIDANG: rekap per bidang/divisi (PPG lalu KMM).
  const sortedAgregasi = [...(agregasi || [])].sort(compareGroup);
  const totalEst = sortedAgregasi.reduce((a, g) => a + (Number(g.anggaran) || 0), 0);
  const totalReal = sortedAgregasi.reduce((a, g) => a + (Number(g.realisasi) || 0), 0);
  const ringkasan = [
    [`RAB RINGKASAN (VERSI PUBLIK) — PPG SOLO SELATAN ${tahun}`],
    ['NO', 'KATEGORI', 'BIDANG/DIVISI', 'JUMLAH PROGRAM', 'EST. BIAYA (RP)', 'REALISASI PENGGUNAAN DANA (RP)', '% PENYERAPAN'],
    ...sortedAgregasi.map((g, i) => [i + 1, g.kategori, g.bidang, g.count, g.anggaran, g.realisasi, g.persen]),
    [null, null, 'TOTAL KESELURUHAN', sortedAgregasi.reduce((a, g) => a + (Number(g.count) || 0), 0), totalEst, totalReal, pctOf(totalReal, totalEst)]
  ];

  const ws1 = XLSX.utils.aoa_to_sheet(ringkasan);
  ws1['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 30 }, { wch: 14 }];
  ws1['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }];
  formatCurrencyCells(XLSX, ws1, ringkasan.length, [4, 5], 2);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsLap, 'LAPORAN');
  XLSX.utils.book_append_sheet(wb, ws1, 'RINGKASAN_PER_BIDANG');
  XLSX.writeFile(wb, `RAB_Ringkas_Publik_PPG_Solo_Selatan_${tahun}.xlsx`);
  return true;
}
