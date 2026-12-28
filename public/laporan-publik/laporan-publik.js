/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
   laporan-publik.js â€” Halaman Laporan Publik (Phase 1)
   Phase 1: Data layer nyata (Supabase â†’ fallback cache lokal),
   transform publik, KPI cards, tab tahun + URL hash.
   Chart (Phase 2-3), unduhan (Phase 5) menyusul.
   Halaman ini READ-ONLY: tidak ada save/update data pengguna.
   â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */

// Tanpa db-master/localStorage: ambil langsung dari Supabase ke memori halaman.
// Gagal ambil data terbaru → error state, tidak pernah tampilkan cache lama.
import {
  isSupabaseConfigured,
  fetchProkerFromSupabase,
  fetchEventPembiasaanFromSupabase,
  fetchNilaiPembiasaanFromSupabase,
  fetchAbsensiBulananFromSupabase,
  fetchKbmEventsFromSupabase,
  fetchSiswaFromSupabase
} from '/src/supabase.js';
import { getProkerYear, normalizeProkerByYear } from '/src/proker-status.js';
import { transformProkerPublic, eventYear, transformPembiasaanPublic, transformAbsensiPublic, avgKehadiranTahun, aggregateAnggaranPerBidang, buildKehadiranSeries, hitungStatsProker, hitungKbmPerTahun, ringkasanPembiasaan, hitungGenerusAktif } from './laporan-public-data.js';
import { downloadPlenoPublik, downloadLPJPuplik, downloadRABPublik } from './laporan-public-export.js';

// ===== State =====
const state = {
  tahun: String(new Date().getFullYear()),
  proker: [],
  pembiasaan: [],
  absensi: [],
  stats: null,
  avgKehadiran: 0,
  detailStatus: false,
  chart1Kategori: 'PPG',
  tableProkerKategori: 'PPG',
  // Data mentah hasil fetch terbaru sesi ini (memori saja, bukan localStorage)
  raw: null,
  kbmCount: 0,
  pembiasaanSummary: { totalEvent: 0, totalPeserta: 0, avgCapaian: 0 },
  generusAktif: 0
};
const charts = { anggaran: null, kehadiran: null };

// ===== DOM =====
const el = {};
function cacheEls() {
  [
    'skeletonLayer','publicContent','loadErrorBanner','loadErrorMsg','btnRetrySync','btnCloseLoadToast',
    'tahunTabs','kpiTotalProker','kpiTotalProkerSub','kpiTotalAnggaran','kpiTotalAnggaranSub','kpiRealisasiDana','kpiPersenRealisasi',
    'kpiAvgKehadiran','kpiAvgKehadiranSub','kpiJurnalKbm','kpiJurnalKbmSub','kpiPembiasaan','kpiPembiasaanSub','kpiGenerusAktif','kpiGenerusAktifSub',
    'chartAnggaranRealisasi','chartKehadiran','toggleDetailStatus',
    'tableProkerBody','tablePembiasaanBody','tableAbsensiBody','lastUpdated','jsonld-dataset',
    'descProker','descPembiasaan','descAbsensi','tableProkerFoot','tableAbsensiFoot',
    'btnDownloadPleno','btnDownloadLPJ','btnDownloadRAB',
    'btnDownloadMenuToggle','downloadMenuList','chart1Tabs','tableProkerTabs','btnThemeToggle'
  ].forEach(id => { el[id] = document.getElementById(id); });
  el.tabsNav = el.tahunTabs;
}

// ===== Utils =====
const fmtRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
const fmtPct = (n) => (Number(n) || 0).toFixed(1) + '%';
const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

function showSkeleton(show) {
  el.skeletonLayer.hidden = !show;
  el.publicContent.hidden = show;
  el.skeletonLayer.setAttribute('aria-busy', String(show));
}
function showLoadError(show, detail = '') {
  if (el.loadErrorBanner) el.loadErrorBanner.hidden = !show;
  if (show && el.loadErrorMsg) {
    const offline = detail === 'offline' || !navigator.onLine;
    el.loadErrorMsg.textContent = offline
      ? 'Anda sedang offline — data terbaru tidak dapat dimuat.'
      : detail && detail !== 'offline'
        ? `Gagal memuat data terbaru (${detail}).`
        : 'Gagal memuat data terbaru dari server.';
  }
}

// ===== Tabs Tahun (dari data fetch terbaru di memori, bukan localStorage) =====
function availableYears(raw) {
  const years = new Set();
  (raw?.proker || []).forEach(p => years.add(getProkerYear(p)));
  (raw?.events || []).forEach(e => years.add(eventYear(e)));
  (raw?.absensi || []).forEach(a => { if (a.tahun) years.add(String(a.tahun)); });
  const sorted = [...years].filter(y => /^\d{4}$/.test(y)).sort((a,b) => b - a);
  return sorted.length ? sorted : [String(new Date().getFullYear())];
}

function renderTabs(years) {
  years = years || availableYears(state.raw);
  if (!years.includes(state.tahun)) {
    state.tahun = years.includes(String(new Date().getFullYear())) ? String(new Date().getFullYear()) : years[0];
  }
  el.tabsNav.innerHTML = years.map(y =>
    `<button role="tab" class="tab-pill${y === state.tahun ? ' is-active' : ''}" data-tahun="${esc(y)}" aria-selected="${y === state.tahun}">${esc(y)}</button>`
  ).join('');
  updateYearDisplay();
}

function updateYearDisplay() {
  document.title = `Laporan Publik PPG Solo Selatan ${state.tahun}`;
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.setAttribute('content', `Laporan Publik Tahunan PPG Solo Selatan ${state.tahun} â€” Transparansi Program Kerja, Pembinaan, Kehadiran, dan Keuangan`);
  updateJsonLd();
}

function updateJsonLd() {
  if (!el['jsonld-dataset']) return;
  el['jsonld-dataset'].textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `Laporan Publik PPG Solo Selatan ${state.tahun}`,
    description: `Transparansi Program Kerja, Pembinaan, Kehadiran, dan Keuangan PPG Solo Selatan Tahun Anggaran ${state.tahun}`,
    publisher: { '@type': 'Organization', name: 'PPG Solo Selatan' },
    temporalCoverage: `${state.tahun}/${state.tahun}`,
    spatialCoverage: { '@type': 'Place', name: 'Solo Selatan, Jawa Tengah, Indonesia' },
    distribution: [
      { '@type': 'DataDownload', name: 'Buku Pleno Lengkap (PDF)', contentUrl: '#unduh-pleno', encodingFormat: 'application/pdf' },
      { '@type': 'DataDownload', name: 'LPJ Tahunan (PDF)', contentUrl: '#unduh-lpj', encodingFormat: 'application/pdf' },
      { '@type': 'DataDownload', name: 'RAB Ringkas (Excel)', contentUrl: '#unduh-rab', encodingFormat: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
    ],
    keywords: 'PPG, Solo Selatan, Program Kerja, Laporan Keuangan, Kehadiran, Pembinaan',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    datePublished: new Date().toISOString().split('T')[0]
  });
}

// ===== Render: KPI =====
function renderKPI() {
  const s = state.stats;
  const ppgRows = (state.proker || []).filter(r => r.kategori === 'PPG');
  const kmmRows = (state.proker || []).filter(r => r.kategori === 'KMM');
  const sumAnggaran = (rows) => rows.reduce((a, r) => a + (Number(r.anggaran) || 0), 0);
  el.kpiTotalProker.textContent = s.total.toLocaleString('id-ID');
  if (el.kpiTotalProkerSub) el.kpiTotalProkerSub.textContent = `PPG ${ppgRows.length} · KMM ${kmmRows.length}`;
  el.kpiTotalAnggaran.textContent = fmtRp(s.totalAnggaran);
  if (el.kpiTotalAnggaranSub) el.kpiTotalAnggaranSub.textContent = `PPG ${fmtRp(sumAnggaran(ppgRows))} · KMM ${fmtRp(sumAnggaran(kmmRows))}`;
  el.kpiRealisasiDana.textContent = fmtRp(s.totalRealisasiDana);
  el.kpiPersenRealisasi.textContent = `${s.persenRealisasiDana}% Penyerapan`;
  if (el.kpiJurnalKbm) el.kpiJurnalKbm.textContent = state.kbmCount.toLocaleString('id-ID');
  if (el.kpiJurnalKbmSub) el.kpiJurnalKbmSub.textContent = `sesi tahun ${state.tahun}`;
  if (el.kpiAvgKehadiranSub) el.kpiAvgKehadiranSub.textContent = state.absensi.length ? `${state.absensi.length} rekap` : 'belum ada rekap';
  const pb = state.pembiasaanSummary;
  if (el.kpiPembiasaan) el.kpiPembiasaan.textContent = pb.totalEvent.toLocaleString('id-ID');
  if (el.kpiPembiasaanSub) el.kpiPembiasaanSub.textContent = pb.totalEvent ? `${pb.totalEvent} event · ${pb.totalPeserta} peserta dinilai` : 'belum ada event';
  if (el.kpiGenerusAktif) el.kpiGenerusAktif.textContent = state.generusAktif.toLocaleString('id-ID');
  if (el.kpiGenerusAktifSub) el.kpiGenerusAktifSub.textContent = 'status Sambung • saat ini';
  el.kpiAvgKehadiran.textContent = state.avgKehadiran ? fmtPct(state.avgKehadiran) : 'â€”';
}

// ===== Render: Tabel (data nyata; polish Phase 4) =====
function statusBadge(status) {
  const map = { done: ['Selesai','badge--done'], ongoing: ['Berjalan','badge--ongoing'], upcoming: ['Akan Datang','badge--upcoming'], planned: ['Direncanakan','badge--planned'] };
  const [label, cls] = map[status] || map.planned;
  return `<span class="badge ${cls}">${label}</span>`;
}

function pctBar(pct) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  const cls = p >= 75 ? '' : (p >= 50 ? ' pct-bar__fill--fair' : ' pct-bar__fill--poor');
  return `<span class="pct-bar"><span>${fmtPct(p)}</span><span class="pct-bar__track"><span class="pct-bar__fill${cls}" style="display:block;width:${p}%"></span></span></span>`;
}

function kehadiranClass(p) {
  return p >= 85 ? 'kehadiran--good' : (p >= 70 ? 'kehadiran--fair' : 'kehadiran--poor');
}

function setDesc(elm, suffix) {
  if (!elm) return;
  const base = elm.dataset.base || elm.textContent;
  elm.textContent = suffix ? `${base} — ${suffix}` : base;
}

function renderTableProker(allRows) {
  const body = el.tableProkerBody;
  const kat = state.tableProkerKategori || 'PPG';
  // Hitungan pada tab mengikuti tahun terpilih (dari data fresh sesi ini)
  const countPpg = (allRows || []).filter(r => r.kategori === 'PPG').length;
  const countKmm = (allRows || []).filter(r => r.kategori === 'KMM').length;
  const cPpg = el.tableProkerTabs?.querySelector('[data-count-ppg]');
  const cKmm = el.tableProkerTabs?.querySelector('[data-count-kmm]');
  if (cPpg) cPpg.textContent = countPpg ? `(${countPpg})` : '';
  if (cKmm) cKmm.textContent = countKmm ? `(${countKmm})` : '';

  const rows = (allRows || []).filter(r => r.kategori === kat);
  if (!rows.length) {
    body.innerHTML = `<tr class="placeholder-row"><td colspan="9">Tidak ada program kerja kategori ${esc(kat)} pada tahun ini.</td></tr>`;
    el.tableProkerFoot.innerHTML = '';
    setDesc(el.descProker, `0 ${kat}`);
    return;
  }
  body.innerHTML = rows.map((r,i) => `<tr>
    <td>${esc(r.no)}</td><td>${esc(r.kategori)}</td><td>${esc(r.bidang)}</td>
    <td>${esc(r.kegiatan)}</td><td>${esc(r.waktu)}</td>
    <td class="text-center">${statusBadge(r.status)}</td>
    <td class="text-right">${fmtRp(r.anggaran)}</td>
    <td class="text-right">${fmtRp(r.realisasi)}</td>
    <td class="text-center">${fmtPct(r.persen)}</td></tr>`).join('');

  const totAgg = rows.reduce((a,r) => a + (Number(r.anggaran)||0), 0);
  const totReal = rows.reduce((a,r) => a + (Number(r.realisasi)||0), 0);
  const totPct = totAgg > 0 ? Number(((totReal/totAgg)*100).toFixed(1)) : 0;
  el.tableProkerFoot.innerHTML = `<tr>
    <td colspan="6">TOTAL ${esc(kat)} (${rows.length} program)</td>
    <td class="text-right">${fmtRp(totAgg)}</td>
    <td class="text-right">${fmtRp(totReal)}</td>
    <td class="text-center">${fmtPct(totPct)}</td></tr>`;
  setDesc(el.descProker, `${rows.length} ${kat}`);
}

function renderTablePembiasaan(rows) {
  const body = el.tablePembiasaanBody;
  if (!rows.length) {
    body.innerHTML = '<tr class="placeholder-row"><td colspan="6">Tidak ada kegiatan pembiasaan pada tahun ini.</td></tr>';
    setDesc(el.descPembiasaan, '0 event');
    return;
  }
  body.innerHTML = rows.map(r => `<tr>
    <td>${esc(r.judul)}</td><td>${esc(r.jenjang)}</td><td>${esc(r.tanggal)}</td>
    <td class="text-center">${r.peserta}</td>
    <td class="text-center">${r.rataPoin}</td>
    <td class="text-center">${pctBar(r.capaian)}</td></tr>`).join('');
  const totalPeserta = rows.reduce((a,r) => a + (Number(r.peserta)||0), 0);
  setDesc(el.descPembiasaan, `${rows.length} event · ${totalPeserta} peserta dinilai`);
}

function renderTableAbsensi(rows) {
  const body = el.tableAbsensiBody;
  if (!rows.length) {
    body.innerHTML = '<tr class="placeholder-row"><td colspan="7">Tidak ada rekap absensi pada tahun ini.</td></tr>';
    el.tableAbsensiFoot.innerHTML = '';
    setDesc(el.descAbsensi, '0 rekap');
    return;
  }
  body.innerHTML = rows.map(r => `<tr>
    <td>${esc(r.bulan)}</td><td>${esc(r.jenjang)}</td>
    <td class="text-center"><span class="${kehadiranClass(r.kehadiran)}">${pctBar(r.kehadiran)}</span></td>
    <td class="text-center">${fmtPct(r.hadirPct)}</td>
    <td class="text-center">${fmtPct(r.sakitPct)}</td>
    <td class="text-center">${fmtPct(r.izinPct)}</td>
    <td class="text-center">${fmtPct(r.alpaPct)}</td></tr>`).join('');

  const tot = rows.reduce((a,r) => ({
    H: a.H + (Number(r.H)||0), S: a.S + (Number(r.S)||0),
    I: a.I + (Number(r.I)||0), A: a.A + (Number(r.A)||0)
  }), { H:0, S:0, I:0, A:0 });
  const cells = tot.H + tot.S + tot.I + tot.A;
  const p = (v) => cells ? fmtPct(Number(((v/cells)*100).toFixed(1))) : '—';
  el.tableAbsensiFoot.innerHTML = `<tr>
    <td colspan="2">RATA-RATA TAHUN INI</td>
    <td class="text-center"><span class="${kehadiranClass(state.avgKehadiran)}">${fmtPct(state.avgKehadiran)}</span></td>
    <td class="text-center">${p(tot.H)}</td>
    <td class="text-center">${p(tot.S)}</td>
    <td class="text-center">${p(tot.I)}</td>
    <td class="text-center">${p(tot.A)}</td></tr>`;
  setDesc(el.descAbsensi, `${rows.length} rekap · rata-rata ${fmtPct(state.avgKehadiran)}`);
}

// ===== Chart 1: Anggaran vs Realisasi per Bidang/Divisi (Phase 2) =====
function fmtRpCompact(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e9) return 'Rp ' + (n/1e9).toFixed(1).replace('.', ',') + ' M';
  if (Math.abs(n) >= 1e6) return 'Rp ' + (n/1e6).toFixed(0) + ' jt';
  if (Math.abs(n) >= 1e3) return 'Rp ' + (n/1e3).toFixed(0) + ' rb';
  return fmtRp(n);
}

function ensureChartJs(timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (window.Chart) return resolve(true);
    const started = Date.now();
    const timer = setInterval(() => {
      if (window.Chart) { clearInterval(timer); resolve(true); }
      else if (Date.now() - started > timeoutMs) { clearInterval(timer); resolve(false); }
    }, 100);
  });
}

function setChart1Placeholder(text) {
  const canvas = el.chartAnggaranRealisasi;
  const wrap = canvas?.parentElement;
  if (!wrap) return;
  canvas.style.display = 'none';
  let p = wrap.querySelector('.chart-placeholder');
  if (!p) {
    p = document.createElement('p');
    p.className = 'chart-placeholder';
    wrap.appendChild(p);
  }
  p.textContent = text;
}

function clearChart1Placeholder() {
  const canvas = el.chartAnggaranRealisasi;
  const wrap = canvas?.parentElement;
  if (!wrap) return;
  wrap.querySelector('.chart-placeholder')?.remove();
  wrap.style.height = '';
  canvas.style.display = '';
}

async function renderChart1() {
  const allData = aggregateAnggaranPerBidang(state.proker);
  state.chart1Data = allData;
  const kat = state.chart1Kategori || 'PPG';
  const data = allData.filter(d => d.kategori === kat);
  if (!data.length) {
    if (charts.anggaran) { charts.anggaran.destroy(); charts.anggaran = null; }
    setChart1Placeholder(`Tidak ada data program kerja kategori ${kat} pada tahun ini.`);
    return;
  }
  const ready = await ensureChartJs();
  if (!ready) {
    setChart1Placeholder('Pustaka grafik gagal dimuat. Periksa koneksi lalu muat ulang halaman.');
    return;
  }
  const canvas = el.chartAnggaranRealisasi;
  const wrap = canvas.parentElement;
  clearChart1Placeholder();
  // Tinggi mengikuti jumlah bidang/divisi agar bar tidak berdesakan.
  wrap.style.height = Math.max(350, data.length * 36 + 70) + 'px';

  if (charts.anggaran) charts.anggaran.destroy();
  const dark = document.documentElement.classList.contains('dark');
  const tickColor = dark ? '#94a3b8' : '#64748b';
  const gridColor = dark ? 'rgba(148,163,184,0.12)' : 'rgba(0,0,0,0.06)';

  charts.anggaran = new window.Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: data.map(d => d.label),
      meta: data.map(d => ({ kategori: d.kategori, persen: d.persen, count: d.count })),
      datasets: [
        {
          label: 'Anggaran (RAB)',
          data: data.map(d => d.anggaran),
          backgroundColor: dark ? 'rgba(59,130,246,0.75)' : 'rgba(26,86,196,0.8)',
          borderColor: dark ? '#3b82f6' : '#1a56c4',
          borderWidth: 1,
          borderRadius: 6,
          borderSkipped: false,
          barPercentage: 0.85,
          categoryPercentage: 0.75
        },
        {
          label: 'Realisasi',
          data: data.map(d => d.realisasi),
          backgroundColor: dark ? 'rgba(34,197,94,0.75)' : 'rgba(22,101,52,0.8)',
          borderColor: dark ? '#22c55e' : '#166534',
          borderWidth: 1,
          borderRadius: 6,
          borderSkipped: false,
          barPercentage: 0.85,
          categoryPercentage: 0.75
        }
      ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { left: 8, right: 16, top: 8, bottom: 8 } },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, padding: 16, font: { size: 12 } } },
        tooltip: {
          callbacks: {
            title: (items) => {
              const meta = items[0]?.chart?.data?.meta?.[items[0].dataIndex] || {};
              const row = data[items[0].dataIndex];
              return row ? `${row.bidang} (${meta.kategori || ''})` : '';
            },
            label: (ctx) => {
              const meta = ctx.chart.data.meta?.[ctx.dataIndex] || {};
              const base = `${ctx.dataset.label}: ${fmtRp(ctx.raw)}`;
              return ctx.dataset.label === 'Realisasi' ? `${base} (${fmtPct(meta.persen)})` : base;
            },
            afterBody: (items) => {
              const meta = items[0]?.chart?.data?.meta?.[items[0].dataIndex] || {};
              return meta.count ? `\n${meta.count} program kerja` : '';
            }
          }
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: gridColor },
          ticks: { callback: (v) => fmtRpCompact(v), color: tickColor, font: { size: 11 } }
        },
        y: {
          grid: { display: false },
          ticks: { color: tickColor, font: { size: 11 } }
        }
      }
    }
  });
}

// ===== Chart 2: Tren Kehadiran (Phase 3) =====
// Mode line: % kehadiran per jenjang. Mode detail (toggle): stacked H/S/I/A gabungan per bulan.
function setChart2Placeholder(text) {
  const canvas = el.chartKehadiran;
  const wrap = canvas?.parentElement;
  if (!wrap) return;
  canvas.style.display = 'none';
  let p = wrap.querySelector('.chart-placeholder');
  if (!p) {
    p = document.createElement('p');
    p.className = 'chart-placeholder';
    wrap.appendChild(p);
  }
  p.textContent = text;
}

async function renderChart2() {
  const series = buildKehadiranSeries(state.absensi);
  state.chart2Series = series;
  if (!series.hasAnyData) {
    if (charts.kehadiran) { charts.kehadiran.destroy(); charts.kehadiran = null; }
    setChart2Placeholder('Tidak ada rekap absensi pada tahun ini.');
    return;
  }
  const ready = await ensureChartJs();
  if (!ready) {
    setChart2Placeholder('Pustaka grafik gagal dimuat. Periksa koneksi lalu muat ulang halaman.');
    return;
  }
  const canvas = el.chartKehadiran;
  const wrap = canvas.parentElement;
  wrap.querySelector('.chart-placeholder')?.remove();
  canvas.style.display = '';
  if (charts.kehadiran) charts.kehadiran.destroy();

  const dark = document.documentElement.classList.contains('dark');
  const tickColor = dark ? '#94a3b8' : '#64748b';
  const gridColor = dark ? 'rgba(148,163,184,0.12)' : 'rgba(0,0,0,0.06)';
  const detail = state.detailStatus;

  const datasets = detail ? [
    { label: 'Hadir', data: series.stacked.Hadir, backgroundColor: 'rgba(22,163,74,0.85)', borderColor: '#16a34a', borderWidth: 0 },
    { label: 'Sakit', data: series.stacked.Sakit, backgroundColor: 'rgba(245,158,11,0.85)', borderColor: '#f59e0b', borderWidth: 0 },
    { label: 'Izin', data: series.stacked.Izin, backgroundColor: 'rgba(59,130,246,0.85)', borderColor: '#3b82f6', borderWidth: 0 },
    { label: 'Alpa', data: series.stacked.Alpa, backgroundColor: 'rgba(239,68,68,0.85)', borderColor: '#ef4444', borderWidth: 0 }
  ] : [
    {
      label: 'Caberawit',
      data: series.line.caberawit,
      borderColor: dark ? '#60a5fa' : '#1a56c4',
      backgroundColor: dark ? 'rgba(96,165,250,0.15)' : 'rgba(26,86,196,0.10)',
      fill: true, tension: 0.3, spanGaps: true,
      pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: dark ? '#60a5fa' : '#1a56c4'
    },
    {
      label: 'GP Reguler',
      data: series.line.gp,
      borderColor: dark ? '#4ade80' : '#166534',
      backgroundColor: dark ? 'rgba(74,222,128,0.15)' : 'rgba(22,101,52,0.10)',
      fill: true, tension: 0.3, spanGaps: true,
      pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: dark ? '#4ade80' : '#166534'
    }
  ];

  charts.kehadiran = new window.Chart(canvas.getContext('2d'), {
    type: detail ? 'bar' : 'line',
    data: { labels: series.labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { left: 8, right: 16, top: 8, bottom: 8 } },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, padding: 16, font: { size: 12 } } },
        tooltip: {
          filter: (item) => item.raw !== null && item.raw !== undefined,
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${fmtPct(ctx.raw)}`
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          stacked: detail,
          grid: { color: gridColor },
          ticks: { callback: (v) => v + '%', color: tickColor, font: { size: 11 } }
        },
        x: {
          stacked: detail,
          grid: { display: false },
          ticks: { color: tickColor, font: { size: 11 } }
        }
      }
    }
  });
}

// ===== Data Loading: fetch langsung dari Supabase (tanpa localStorage) =====
// Semua modul WAJIB berhasil. Satu saja gagal → error state; data lama tidak ditampilkan.
async function fetchAllFresh() {
  if (!isSupabaseConfigured()) throw new Error('Supabase belum dikonfigurasi');
  if (!navigator.onLine) throw new Error('offline');

  const jobs = [
    { name: 'Program Kerja', run: () => fetchProkerFromSupabase() },
    { name: 'Pembiasaan (event)', run: () => fetchEventPembiasaanFromSupabase() },
    { name: 'Pembiasaan (nilai)', run: () => fetchNilaiPembiasaanFromSupabase() },
    { name: 'Absensi Bulanan', run: () => fetchAbsensiBulananFromSupabase() },
    { name: 'Jurnal KBM', run: () => fetchKbmEventsFromSupabase() },
    { name: 'Generus', run: () => fetchSiswaFromSupabase() }
  ];
  const results = await Promise.allSettled(jobs.map(j => j.run()));
  const failedNames = [];
  const values = results.map((r, i) => {
    if (r.status === 'rejected') {
      console.warn(`Fetch ${jobs[i].name} gagal:`, r.reason);
      failedNames.push(jobs[i].name);
      return null;
    }
    const v = r.value;
    // fetchProker mengembalikan {success,data}; sisanya {success,data} juga.
    if (v && v.success === false) {
      console.warn(`Fetch ${jobs[i].name} gagal:`, v.error || v.message || v);
      failedNames.push(jobs[i].name);
      return null;
    }
    // Proker lama bisa berupa array langsung
    const data = Array.isArray(v) ? v : (v && Array.isArray(v.data) ? v.data : null);
    if (!data) {
      failedNames.push(jobs[i].name);
      return null;
    }
    return data;
  });
  if (failedNames.length) {
    throw new Error(failedNames.join(', '));
  }
  const proker = normalizeProkerByYear(values[0]).list;
  return {
    proker,
    events: values[1],
    nilai: values[2],
    absensi: values[3],
    kbm: values[4],
    siswa: values[5]
  };
}

// Transform dari data mentah di memori untuk tahun terpilih.
export function fetchPublicData(tahun, raw) {
  const src = raw || state.raw;
  if (!src) throw new Error('Data terbaru belum diambil dari server.');
  const includeArchived = parseInt(tahun, 10) < new Date().getFullYear();
  const prokerAll = (src.proker || []).filter(p => getProkerYear(p) === String(tahun));
  const prokerRaw = includeArchived ? prokerAll : prokerAll.filter(p => !p.is_archived);
  const proker = transformProkerPublic(prokerRaw);
  const stats = hitungStatsProker(proker);
  const events = (src.events || []).filter(e => eventYear(e) === String(tahun));
  const pembiasaan = transformPembiasaanPublic(events, src.nilai || []);
  const absensiAll = (src.absensi || []).filter(a => String(a.tahun) === String(tahun));
  const absensi = transformAbsensiPublic(absensiAll, tahun);
  return {
    tahun: String(tahun),
    stats,
    proker,
    pembiasaan,
    absensi,
    avgKehadiran: avgKehadiranTahun(absensiAll, tahun),
    kbmCount: hitungKbmPerTahun(src.kbm || [], tahun),
    pembiasaanSummary: ringkasanPembiasaan(pembiasaan),
    generusAktif: hitungGenerusAktif(src.siswa || [])
  };
}

// Render dari state.raw yang sudah fresh sesi ini (dipakai juga saat ganti tahun).
async function renderFromRaw() {
  state.tahun = state.tahun || String(new Date().getFullYear());
  renderTabs();
  const data = fetchPublicData(state.tahun, state.raw);
  state.proker = data.proker;
  state.pembiasaan = data.pembiasaan;
  state.absensi = data.absensi;
  state.stats = data.stats;
  state.avgKehadiran = data.avgKehadiran;
  state.kbmCount = data.kbmCount;
  state.pembiasaanSummary = data.pembiasaanSummary;
  state.generusAktif = data.generusAktif;
  renderKPI();
  renderTableProker(state.proker);
  renderTablePembiasaan(state.pembiasaan);
  renderTableAbsensi(state.absensi);
  try { await renderChart1(); } catch (e) { console.warn('Chart 1 gagal dirender:', e); }
  try { await renderChart2(); } catch (e) { console.warn('Chart 2 gagal dirender:', e); }
  setDownloadEnabled(state.proker.length > 0);
  updateYearDisplay();
  if (el.lastUpdated) {
    el.lastUpdated.textContent = `Terakhir diperbarui: ${new Date().toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' })}`;
  }
}

async function loadData(tahun) {
  if (tahun) state.tahun = tahun;
  showSkeleton(true);
  showLoadError(false);
  closeDownloadMenu();
  el.publicContent.hidden = true;
  try {
    state.raw = await fetchAllFresh();
  } catch (e) {
    console.error('Gagal mengambil data terbaru:', e);
    state.raw = null;
    state.proker = [];
    setDownloadEnabled(false);
    showSkeleton(false);
    el.publicContent.hidden = true;
    showLoadError(true, e && e.message ? e.message : '');
    return;
  }
  try {
    await renderFromRaw();
    showLoadError(false);
  } catch (e) {
    console.error('Gagal menampilkan laporan publik:', e);
    setDownloadEnabled(false);
    showSkeleton(false);
    el.publicContent.hidden = true;
    showLoadError(true, e && e.message ? e.message : '');
    return;
  }
  showSkeleton(false);
}


async function selectTahun(tahun, pushHash = true) {
  if (!tahun || tahun === state.tahun) return;
  state.tahun = tahun;
  document.querySelectorAll('.tab-pill').forEach(btn => {
    const active = btn.dataset.tahun === tahun;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  if (pushHash) history.replaceState(null, '', `#tahun=${tahun}`);
  if (!state.raw) { loadData(tahun); return; }
  // Raw sudah fresh dari fetch sesi ini → render ulang saja, tanpa fetch ulang.
  try {
    showSkeleton(true);
    await renderFromRaw();
  } catch (e) {
    console.error('Gagal menampilkan tahun terpilih:', e);
    showLoadError(true, e && e.message ? e.message : '');
  } finally {
    if (state.raw) showSkeleton(false);
  }
}

// ===== Unduhan Publik (Phase 5) =====
function setDownloadEnabled(enabled) {
  if (el.btnDownloadMenuToggle) el.btnDownloadMenuToggle.disabled = !enabled;
  if (!enabled) closeDownloadMenu();
}

// ===== Dropdown Unduh =====
function isDownloadMenuOpen() {
  return el.btnDownloadMenuToggle?.getAttribute('aria-expanded') === 'true';
}

function openDownloadMenu() {
  if (!el.downloadMenuList || !el.btnDownloadMenuToggle || el.btnDownloadMenuToggle.disabled) return;
  el.downloadMenuList.hidden = false;
  el.btnDownloadMenuToggle.setAttribute('aria-expanded', 'true');
}

function closeDownloadMenu(restoreFocus = false) {
  if (!el.downloadMenuList || !el.btnDownloadMenuToggle) return;
  el.downloadMenuList.hidden = true;
  el.btnDownloadMenuToggle.setAttribute('aria-expanded', 'false');
  if (restoreFocus) el.btnDownloadMenuToggle.focus();
}

function publikArgs() {
  // Terarsip tetap boleh tampil di layar (tahun lampau), tapi tidak ikut terunduh
  const prokerUnduh = (state.proker || []).filter(p => !p.is_archived);
  return {
    tahun: state.tahun,
    proker: prokerUnduh,
    agregasi: aggregateAnggaranPerBidang(prokerUnduh),
    stats: hitungStatsProker(prokerUnduh)
  };
}

async function handleDownload(kind) {
  closeDownloadMenu(true);
  const args = publikArgs();
  if (!args.proker.length) return;
  try {
    let ok = true;
    if (kind === 'pleno') ok = downloadPlenoPublik(args);
    else if (kind === 'lpj') ok = downloadLPJPuplik(args);
    else if (kind === 'rab') ok = await downloadRABPublik(args);
    if (ok === false) {
      alert(kind === 'rab'
        ? 'Pustaka Excel gagal dimuat. Periksa koneksi lalu coba lagi.'
        : 'Popup cetak terblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
    }
  } catch (e) {
    console.warn('Unduhan publik gagal:', e);
    alert('Gagal membuat dokumen. Silakan coba lagi.');
  }
}

// ===== Tema Terang/Gelap =====
function syncThemeToggle() {
  const dark = document.documentElement.classList.contains('dark');
  el.btnThemeToggle?.setAttribute('aria-checked', String(dark));
  el.btnThemeToggle?.setAttribute('aria-label', dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');
}

async function toggleTheme() {
  const root = document.documentElement;
  const dark = root.classList.toggle('dark');
  try { localStorage.theme = dark ? 'dark' : 'light'; } catch (e) { /* abaikan */ }
  syncThemeToggle();
  // Gambar ulang chart agar warna mengikuti tema baru
  try { await renderChart1(); } catch (e) { console.warn('Chart 1 gagal dirender ulang:', e); }
  try { await renderChart2(); } catch (e) { console.warn('Chart 2 gagal dirender ulang:', e); }
}

// ===== Init =====
function init() {
  cacheEls();
  const hash = location.hash.match(/#tahun=([^&]+)/);
  if (hash && /^\d{4}$/.test(hash[1])) state.tahun = hash[1];

  el.tabsNav?.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-pill');
    if (btn) selectTahun(btn.dataset.tahun);
  });
  // Navigasi keyboard tab: panah kiri/kanan pindah tab, Enter/Space aktifkan
  el.tabsNav?.addEventListener('keydown', (e) => {
    const tabs = [...el.tabsNav.querySelectorAll('.tab-pill')];
    const idx = tabs.indexOf(document.activeElement);
    if (idx === -1) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = e.key === 'ArrowRight'
        ? tabs[(idx + 1) % tabs.length]
        : tabs[(idx - 1 + tabs.length) % tabs.length];
      next?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      const btn = document.activeElement;
      if (btn?.dataset?.tahun) { e.preventDefault(); selectTahun(btn.dataset.tahun); }
    }
  });
  window.addEventListener('hashchange', () => {
    const h = location.hash.match(/#tahun=([^&]+)/);
    if (h && /^\d{4}$/.test(h[1]) && h[1] !== state.tahun) selectTahun(h[1], false);
  });
  // Koneksi pulih → ambil data terbaru lagi. Offline saat memuat → error state.
  window.addEventListener('online', () => {
    loadData(state.tahun);
  });
  window.addEventListener('offline', () => {
    if (el.skeletonLayer && !el.skeletonLayer.hidden) {
      showLoadError(true, 'offline');
    }
  });
  el.btnRetrySync?.addEventListener('click', () => loadData(state.tahun));
  el.btnCloseLoadToast?.addEventListener('click', () => showLoadError(false));
  el.btnThemeToggle?.addEventListener('click', () => toggleTheme());
  syncThemeToggle();

  // Tab segmen Chart 1 (PPG/KMM)
  el.chart1Tabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-tab');
    if (!btn || btn.dataset.chart1Kat === state.chart1Kategori) return;
    state.chart1Kategori = btn.dataset.chart1Kat;
    el.chart1Tabs.querySelectorAll('.seg-tab').forEach(b => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderChart1().catch(err => console.warn('Chart 1 gagal dirender ulang:', err));
  });

  // Tab segmen Tabel Program Kerja (PPG/KMM) — independen dari tab Chart 1
  el.tableProkerTabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-tab');
    if (!btn || btn.dataset.tableKat === state.tableProkerKategori) return;
    state.tableProkerKategori = btn.dataset.tableKat;
    el.tableProkerTabs.querySelectorAll('.seg-tab').forEach(b => {
      const active = b === btn;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderTableProker(state.proker);
  });

  // Dropdown unduhan
  el.btnDownloadMenuToggle?.addEventListener('click', () => {
    if (isDownloadMenuOpen()) closeDownloadMenu();
    else openDownloadMenu();
  });
  el.downloadMenuList?.addEventListener('click', (e) => {
    if (e.target === el.downloadMenuList) closeDownloadMenu(true);
  });
  document.addEventListener('click', (e) => {
    if (!isDownloadMenuOpen()) return;
    if (!e.target.closest('#downloadMenu')) closeDownloadMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isDownloadMenuOpen()) closeDownloadMenu(true);
  });

  el.btnDownloadPleno?.addEventListener('click', () => handleDownload('pleno'));
  el.btnDownloadLPJ?.addEventListener('click', () => handleDownload('lpj'));
  el.btnDownloadRAB?.addEventListener('click', () => handleDownload('rab'));
  el.toggleDetailStatus?.addEventListener('change', (e) => {
    state.detailStatus = e.target.checked;
    renderChart2().catch(err => console.warn('Chart 2 gagal dirender ulang:', err));
  });

  loadData(state.tahun);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
