/* ═══════════════════════════════════════════════════════════════
   laporan-public-export.js — Unduhan publik (Phase 5)
   Buku Pleno & LPJ: dokumen cetak (simpan PDF) dari data publik.
   RAB Ringkas: Excel (.xlsx) ringkasan per bidang + detail program.
   Semua sumber dari transform publik — kolom sensitif tidak ikut.
   ═══════════════════════════════════════════════════════════════ */

const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const fmtRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
const fmtPct = (n) => (Number(n) || 0).toFixed(1) + '%';
const STATUS_LABEL = { done: 'Selesai', ongoing: 'Berjalan', upcoming: 'Akan Datang', planned: 'Direncanakan' };

const PRINT_CSS = `
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 16px; color:#1e293b; }
  h2 { margin: 0 0 2px 0; color: #0b386b; font-size: 16px; font-weight: 800; }
  h3 { margin: 16px 0 6px 0; color: #0b386b; font-size: 13px; font-weight: 800; border-bottom: 1.5px solid #94a3b8; padding-bottom: 4px; }
  p { margin: 2px 0 12px 0; font-size: 11px; color:#64748b; }
  table { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 10px; }
  th { background: #f1f5f9; padding: 7px 5px; border:1px solid #94a3b8; text-align: left; font-size: 9.5px; font-weight: 800; color:#33413b; }
  .summary-box { display: flex; gap: 16px; font-size: 11px; padding: 8px 12px; background:#f8fafc; border:1px solid #cbd5e1; border-radius: 6px; margin-bottom: 10px; flex-wrap: wrap; }
  .group-row td { background:#cfe2f3; font-weight:900; font-size:12px; color:#0b386b; padding:7px 5px; border:1px solid #94a3b8; }
  td { padding:6px 6px; border:1px solid #cbd5e1; font-size:11px; vertical-align:top; }
  .num { text-align:right; font-variant-numeric: tabular-nums; white-space:nowrap; font-weight:bold; }
  .ctr { text-align:center; }
  .subtotal td { background:#f8fafc; font-weight:bold; border-top:1.5px solid #64748b; border-bottom:1.5px solid #64748b; }
  .badge { display:inline-block; padding:3px 8px; border-radius:12px; font-size:9.5px; font-weight:bold; color:#fff; white-space:nowrap; }
  .b-done { background:#0e7039; } .b-ongoing { background:#1a56c4; } .b-upcoming { background:#b45309; } .b-planned { background:#64748b; }
  @media print { button { display: none; } body { margin: 8px; } @page { size: landscape; margin: 8mm; } .page-break { page-break-before: always; } }
`;

// Kelompokkan baris publik per bidang, urutan mengikuti kemunculan pertama (agregasi Chart 1 sudah terurut).
function groupRows(rows = []) {
  const map = new Map();
  (rows || []).forEach(r => {
    const key = `${r.kategori}|${r.bidang}`;
    if (!map.has(key)) map.set(key, { kategori: r.kategori, bidang: r.bidang, items: [] });
    map.get(key).items.push(r);
  });
  return [...map.values()];
}

function detailTableHtml(rows) {
  const groups = groupRows(rows);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let html = '';
  let totalEst = 0, totalReal = 0;

  groups.forEach((g, gi) => {
    const letter = alphabet[gi % alphabet.length] || '';
    let subEst = 0, subReal = 0;
    html += `<tr class="group-row"><td class="ctr">${letter}.</td><td colspan="8">${esc(String(g.bidang).toUpperCase())} (${esc(g.kategori)})</td></tr>`;

    g.items.forEach((r, idx) => {
      const est = Number(r.anggaran) || 0, real = Number(r.realisasi) || 0;
      subEst += est; subReal += real;
      const status = r.status || 'planned';
      html += `<tr>
        <td class="ctr" style="font-weight:bold;">${esc(r.no ?? (idx+1))}</td>
        <td>${esc(r.kegiatan)}</td>
        <td style="white-space:nowrap;">${esc(r.waktu)}</td>
        <td class="ctr"><span class="badge b-${esc(status)}">${esc(STATUS_LABEL[status] || 'Direncanakan')}</span></td>
        <td class="num" style="color:#0e7039;">${est > 0 ? fmtRp(est) : 'Rp -'}</td>
        <td class="num" style="color:#1e40af;">${real > 0 ? fmtRp(real) : ''}</td>
        <td class="ctr">${fmtPct(r.persen)}</td>
      </tr>`;
    });

    html += `<tr class="subtotal"><td colspan="4" style="text-align:right;">SUB TOTAL ${esc(String(g.bidang).toUpperCase())}</td>
      <td class="num" style="color:#0e7039;">${fmtRp(subEst)}</td>
      <td class="num" style="color:#1e40af;">${fmtRp(subReal)}</td>
      <td class="ctr">${fmtPct(subEst > 0 ? Number(((subReal/subEst)*100).toFixed(1)) : 0)}</td></tr>`;
    totalEst += subEst; totalReal += subReal;
  });

  return { html, totalEst, totalReal };
}

const DETAIL_HEAD = '<tr><th style="width:28px;text-align:center;">NO</th><th>KEGIATAN</th><th>WAKTU</th><th>STATUS</th><th style="text-align:right;">EST. BIAYA</th><th style="text-align:right;">REALISASI PENGGUNAAN</th><th style="text-align:center;">%</th></tr>';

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

// ===== Buku Pleno (versi publik) =====
export function downloadPlenoPublik({ tahun, proker = [], stats } = {}) {
  const { html, totalEst, totalReal } = detailTableHtml(proker);
  const persen = totalEst > 0 ? Number(((totalReal/totalEst)*100).toFixed(1)) : 0;
  const body = `
    <h2>BUKU PLENO LENGKAP PROGRAM KERJA &amp; LPJ (VERSI PUBLIK)</h2>
    <p>PPG Solo Selatan &bull; Tahun Anggaran ${esc(tahun)} &bull; Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</p>
    <div class="summary-box">
      <div><strong>Total Program:</strong> ${proker.length} Prog</div>
      <div><strong>Est. Anggaran (RAB):</strong> ${fmtRp(totalEst)}</div>
      <div><strong>Realisasi Dana:</strong> ${fmtRp(totalReal)}</div>
      <div><strong>Penyerapan:</strong> ${fmtPct(persen)}</div>
      ${stats ? `<div><strong>Terlaksana:</strong> ${stats.totalTerlaksana} &bull; <strong>Belum:</strong> ${stats.totalBelumTerlaksana}</div>` : ''}
    </div>
    <table><thead>${DETAIL_HEAD}</thead><tbody>
      ${html || '<tr><td colspan="7" class="ctr">Tidak ada data program kerja pada tahun ini.</td></tr>'}
    </tbody></table>
    <p style="margin-top:12px;">Catatan: Versi publik tidak memuat rincian biaya dan deskripsi realisasi per kegiatan.</p>`;
  return openPrint(`Buku Pleno Publik ${tahun} — PPG Solo Selatan`, body);
}

// ===== LPJ Tahunan (versi publik, ringkas per bidang) =====
export function downloadLPJPuplik({ tahun, agregasi = [], stats } = {}) {
  const totalEst = agregasi.reduce((a,g) => a + (Number(g.anggaran)||0), 0);
  const totalReal = agregasi.reduce((a,g) => a + (Number(g.realisasi)||0), 0);
  const persen = totalEst > 0 ? Number(((totalReal/totalEst)*100).toFixed(1)) : 0;

  const rowsHtml = agregasi.length ? agregasi.map((g,i) => `<tr>
      <td class="ctr">${i+1}</td>
      <td>${esc(g.kategori)}</td>
      <td>${esc(g.bidang)}</td>
      <td class="ctr">${g.count}</td>
      <td class="num" style="color:#0e7039;">${fmtRp(g.anggaran)}</td>
      <td class="num" style="color:#1e40af;">${fmtRp(g.realisasi)}</td>
      <td class="ctr">${fmtPct(g.persen)}</td>
    </tr>`).join('')
    : '<tr><td colspan="7" class="ctr">Tidak ada data program kerja pada tahun ini.</td></tr>';

  const body = `
    <h2>LAPORAN PERTANGGUNGJAWABAN (LPJ) TAHUNAN — VERSI PUBLIK</h2>
    <p>PPG Solo Selatan &bull; Tahun Anggaran ${esc(tahun)} &bull; Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</p>
    <div class="summary-box">
      <div><strong>Total Program:</strong> ${stats ? stats.total : agregasi.reduce((a,g)=>a+g.count,0)} Prog</div>
      <div><strong>Est. Anggaran (RAB):</strong> ${fmtRp(totalEst)}</div>
      <div><strong>Realisasi Dana:</strong> ${fmtRp(totalReal)}</div>
      <div><strong>Penyerapan:</strong> ${fmtPct(persen)}</div>
    </div>
    <h3>REKAPAN PER BIDANG/DIVISI</h3>
    <table><thead><tr>
      <th style="width:28px;text-align:center;">NO</th><th>KATEGORI</th><th>BIDANG/DIVISI</th>
      <th style="text-align:center;">JUMLAH PROGRAM</th><th style="text-align:right;">EST. BIAYA</th>
      <th style="text-align:right;">REALISASI PENGGUNAAN</th><th style="text-align:center;">%</th>
    </tr></thead><tbody>${rowsHtml}</tbody>
    <tfoot><tr class="subtotal"><td colspan="4" style="text-align:right;">TOTAL KESELURUHAN</td>
      <td class="num" style="color:#0e7039;">${fmtRp(totalEst)}</td>
      <td class="num" style="color:#1e40af;">${fmtRp(totalReal)}</td>
      <td class="ctr">${fmtPct(persen)}</td></tr></tfoot></table>
    <p style="margin-top:12px;">Catatan: Versi publik hanya memuat rekap per bidang/divisi. Rincian per kegiatan tersedia pada Buku Pleno versi publik.</p>`;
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

export async function downloadRABPublik({ tahun, proker = [], agregasi = [] } = {}) {
  const ready = await ensureXlsx();
  if (!ready) return false;
  const XLSX = window.XLSX;

  // Sheet 1: Ringkasan per bidang
  const totalEst = agregasi.reduce((a,g) => a + (Number(g.anggaran)||0), 0);
  const totalReal = agregasi.reduce((a,g) => a + (Number(g.realisasi)||0), 0);
  const ringkasan = [
    [`RAB RINGKASAN (VERSI PUBLIK) — PPG SOLO SELATAN ${tahun}`],
    ['NO', 'KATEGORI', 'BIDANG/DIVISI', 'JUMLAH PROGRAM', 'EST. BIAYA (RP)', 'REALISASI PENGGUNAAN DANA (RP)', '% PENYERAPAN'],
    ...agregasi.map((g,i) => [i+1, g.kategori, g.bidang, g.count, g.anggaran, g.realisasi, g.persen]),
    [null, null, 'TOTAL KESELURUHAN', agregasi.reduce((a,g)=>a+g.count,0), totalEst, totalReal, totalEst > 0 ? Number(((totalReal/totalEst)*100).toFixed(1)) : 0]
  ];

  // Sheet 2: Detail program (tanpa rincian biaya & deskripsi realisasi)
  const detail = [
    [`DETAIL PROGRAM KERJA (VERSI PUBLIK) — TAHUN ${tahun}`],
    ['NO', 'KATEGORI', 'BIDANG/DIVISI', 'KEGIATAN', 'WAKTU', 'STATUS', 'EST. BIAYA (RP)', 'REALISASI PENGGUNAAN DANA (RP)', '% PENYERAPAN'],
    ...proker.map(r => [r.no, r.kategori, r.bidang, r.kegiatan, r.waktu, STATUS_LABEL[r.status] || 'Direncanakan', r.anggaran, r.realisasi, r.persen])
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(ringkasan);
  ws1['!cols'] = [{wch:6},{wch:12},{wch:28},{wch:16},{wch:18},{wch:30},{wch:14}];
  ws1['!merges'] = [{ s:{r:0,c:0}, e:{r:0,c:6} }];
  // Format angka rupiah pada kolom E & F (mulai baris data)
  for (let r = 2; r < ringkasan.length; r++) {
    [4,5].forEach(c => {
      const cell = ws1[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === 'number') cell.z = '#,##0';
    });
  }
  const ws2 = XLSX.utils.aoa_to_sheet(detail);
  ws2['!cols'] = [{wch:6},{wch:12},{wch:24},{wch:44},{wch:22},{wch:16},{wch:18},{wch:28},{wch:14}];
  ws2['!merges'] = [{ s:{r:0,c:0}, e:{r:0,c:8} }];
  ws2['!autofilter'] = { ref: XLSX.utils.encode_range({ s:{r:1,c:0}, e:{r:Math.max(1,detail.length-1),c:8} }) };
  for (let r = 2; r < detail.length; r++) {
    [6,7].forEach(c => {
      const cell = ws2[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === 'number') cell.z = '#,##0';
    });
  }

  XLSX.utils.book_append_sheet(wb, ws1, 'RINGKASAN_PER_BIDANG');
  XLSX.utils.book_append_sheet(wb, ws2, 'DETAIL_PROGRAM');
  XLSX.writeFile(wb, `RAB_Ringkas_Publik_PPG_Solo_Selatan_${tahun}.xlsx`);
  return true;
}
