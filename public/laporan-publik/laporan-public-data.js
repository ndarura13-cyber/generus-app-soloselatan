/* laporan-public-data.js — Transform data publik (murni, tanpa DOM).
   Bisa diuji langsung dengan Node. */
import { getProkerYear, getEffectiveProkerStatus } from '../../src/proker-status.js';

export const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

// ===== Transform: Proker (publik) =====
// Publik BOLEH: judul, PIC/bidang, waktu, anggaran, realisasi, status,
// sasaran, tujuan, tempat, realisasiStatus (terlaksana/belum).
// TIDAK: rincianBiaya, deskripsiRealisasi, ID internal.
export function transformProkerPublic(list = []) {
  return list.map(p => {
    const est = Number(p.estBiaya) || 0;
    const real = Number(p.realisasiBiaya) || 0;
    const statusEfektif = getEffectiveProkerStatus(p);
    return {
      id: p.id,
      no: p.no || '-',
      kategori: p.kategori === 'KMM' ? 'KMM' : 'PPG',
      bidang: p.kategori === 'KMM'
        ? `Divisi ${p.subBidang || 'Umum'}`
        : (p.penanggungJawab || '-'),
      kegiatan: p.kegiatan || '-',
      waktu: p.waktu || '-',
      sasaran: p.sasaran || '-',
      tujuan: p.tujuan || '-',
      tempat: p.tempat || '-',
      tahun: getProkerYear(p),
      anggaran: est,
      realisasi: real,
      persen: est > 0 ? Number(((real / est) * 100).toFixed(1)) : 0,
      status: statusEfektif,
      // Sama seperti dashboard: terlaksana bila realisasiStatus = 'terlaksana'.
      // Fallback dari status efektif untuk data lama tanpa realisasiStatus.
      realisasiStatus: p.realisasiStatus === 'terlaksana' || (!p.realisasiStatus && statusEfektif === 'done')
        ? 'terlaksana'
        : 'belum_terlaksana',
      is_archived: Boolean(p.is_archived)
    };
  });
}

// ===== Transform: Pembiasaan (publik) =====
export function eventYear(evt) {
  const fromDate = evt?.created_at ? new Date(evt.created_at).getFullYear() : NaN;
  if (!Number.isNaN(fromDate) && fromDate > 1900) return String(fromDate);
  const m = String(evt?.judul_periode || '').match(/\b(19|20)\d{2}\b/);
  return m ? m[0] : String(new Date().getFullYear());
}

export function transformPembiasaanPublic(events = [], nilaiList = []) {
  const byEvent = new Map();
  (nilaiList || []).forEach(n => {
    const arr = byEvent.get(n.event_id) || [];
    arr.push(n);
    byEvent.set(n.event_id, arr);
  });

  return (events || []).map(evt => {
    const rows = byEvent.get(evt.id) || [];
    const maxTotal = (evt.habit_max || []).reduce((a,b) => a + (Number(b)||0), 0);
    const totals = rows.map(r => (r.nilai || []).reduce((a,b) => a + (Number(b)||0), 0));
    const avgPoin = totals.length ? Number((totals.reduce((a,b)=>a+b,0) / totals.length).toFixed(1)) : 0;
    const tanggal = evt.created_at
      ? new Date(evt.created_at).toLocaleDateString('id-ID', { day:'numeric', month:'long', year:'numeric' })
      : '-';
    return {
      id: evt.id,
      judul: evt.judul_periode || '-',
      jenjang: evt.jenjang === 'gp_reguler' ? 'GP Reguler' : 'Caberawit',
      jenjangKey: evt.jenjang || 'caberawit',
      tanggal,
      tahun: eventYear(evt),
      peserta: rows.length,
      rataPoin: avgPoin,
      capaian: maxTotal > 0 ? Number(((avgPoin / maxTotal) * 100).toFixed(1)) : 0
    };
  });
}

// ===== Transform: Absensi (publik) =====
export function transformAbsensiPublic(list = [], tahun) {
  const groups = new Map();
  (list || []).forEach(item => {
    if (String(item.tahun) !== String(tahun)) return;
    const bulanIndex = Number(item.bulanIndex) || 0;
    if (!bulanIndex) return;
    const jenjangKey = item.jenjang === 'gp_reguler' ? 'gp_reguler' : 'caberawit';
    const key = `${bulanIndex}|${jenjangKey}`;
    const g = groups.get(key) || {
      bulan: MONTHS[bulanIndex-1] || '-',
      bulanIndex,
      jenjang: jenjangKey === 'gp_reguler' ? 'GP Reguler' : 'Caberawit',
      jenjangKey,
      dokumen: 0,
      totalSiswa: 0,
      weightedPct: 0,
      H: 0, S: 0, I: 0, A: 0
    };
    g.dokumen++;
    const summary = item.summary || {};
    const siswa = Number(summary.totalSiswa) || (item.records ? item.records.length : 0);
    const pct = Number(summary.rataRataKehadiran);
    if (!Number.isNaN(pct) && siswa > 0) {
      g.weightedPct += pct * siswa;
      g.totalSiswa += siswa;
    }
    (item.records || []).forEach(r => {
      g.H += Number(r.totalH) || 0;
      g.S += Number(r.totalS) || 0;
      g.I += Number(r.totalI) || 0;
      g.A += Number(r.totalA) || 0;
    });
    groups.set(key, g);
  });

  return [...groups.values()]
    .map(g => {
      const cells = g.H + g.S + g.I + g.A;
      const fromCells = cells > 0 ? Number(((g.H / cells) * 100).toFixed(1)) : 0;
      const kehadiran = g.totalSiswa > 0 ? Number((g.weightedPct / g.totalSiswa).toFixed(1)) : fromCells;
      return {
        ...g,
        kehadiran,
        hadirPct: cells ? Number(((g.H/cells)*100).toFixed(1)) : 0,
        sakitPct: cells ? Number(((g.S/cells)*100).toFixed(1)) : 0,
        izinPct: cells ? Number(((g.I/cells)*100).toFixed(1)) : 0,
        alpaPct: cells ? Number(((g.A/cells)*100).toFixed(1)) : 0,
        selKehadiran: cells
      };
    })
    .sort((a,b) => a.bulanIndex - b.bulanIndex || a.jenjangKey.localeCompare(b.jenjangKey));
}

// Urutan resmi divisi KMM (samakan dengan DAFTAR_SUB_BIDANG_KMM di db-master.js)
export const DIVISI_KMM_ORDER = ['Umum','Sekretaris','Bendahara','Keilmuan','Kemandirian','Keputrian','Olahraga','Kemahasiswaan','Taman Media'];

// ===== Agregasi Chart 1: Anggaran vs Realisasi per Bidang/Divisi =====
// Input: hasil transformProkerPublic. Urutan tampil: PPG (alfabetis), lalu KMM (urutan resmi divisi).
export function aggregateAnggaranPerBidang(prokerRows = []) {
  const groups = new Map();
  (prokerRows || []).forEach(r => {
    const key = `${r.kategori}|${r.bidang}`;
    const g = groups.get(key) || {
      kategori: r.kategori,
      bidang: r.bidang,
      label: r.bidang,
      anggaran: 0,
      realisasi: 0,
      count: 0
    };
    g.anggaran += Number(r.anggaran) || 0;
    g.realisasi += Number(r.realisasi) || 0;
    g.count++;
    groups.set(key, g);
  });

  return [...groups.values()]
    .map(g => ({
      ...g,
      persen: g.anggaran > 0 ? Number(((g.realisasi / g.anggaran) * 100).toFixed(1)) : 0
    }))
    .sort((a, b) => {
      if (a.kategori !== b.kategori) return a.kategori === 'PPG' ? -1 : 1;
      if (a.kategori === 'KMM') {
        const ia = DIVISI_KMM_ORDER.indexOf(a.bidang.replace(/^Divisi\s+/i, ''));
        const ib = DIVISI_KMM_ORDER.indexOf(b.bidang.replace(/^Divisi\s+/i, ''));
        const ra = ia === -1 ? 99 : ia, rb = ib === -1 ? 99 : ib;
        if (ra !== rb) return ra - rb;
      }
      return a.bidang.localeCompare(b.bidang, 'id');
    });
}

// ===== Seri Chart 2: Tren Kehadiran =====
// Input: hasil transformAbsensiPublic (sudah per bulan+jenjang, membawa H/S/I/A).
// Output: labels 12 bulan, line per jenjang (null bila bulan tak ada data → spanGaps),
// stacked gabungan kedua jenjang per bulan (% dari total sel kehadiran).
export const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];

export function buildKehadiranSeries(absensiRows = []) {
  const rows = absensiRows || [];
  const line = { caberawit: Array(12).fill(null), gp: Array(12).fill(null) };
  const stacked = { Hadir: Array(12).fill(0), Sakit: Array(12).fill(0), Izin: Array(12).fill(0), Alpa: Array(12).fill(0) };
  const monthHasData = Array(12).fill(false);

  // Akumulasi sel gabungan per bulan (kedua jenjang)
  const cellsByMonth = Array.from({ length: 12 }, () => ({ H:0, S:0, I:0, A:0 }));

  rows.forEach(r => {
    const idx = (Number(r.bulanIndex) || 0) - 1;
    if (idx < 0 || idx > 11) return;
    const key = r.jenjangKey === 'gp_reguler' ? 'gp' : 'caberawit';
    // Bulan hanya dianggap berdata bila ada sel kehadiran atau dokumen rekap
    if ((Number(r.selKehadiran) || 0) > 0 || (Number(r.dokumen) || 0) > 0) {
      line[key][idx] = Number(r.kehadiran) || 0;
      monthHasData[idx] = true;
    }
    cellsByMonth[idx].H += Number(r.H) || 0;
    cellsByMonth[idx].S += Number(r.S) || 0;
    cellsByMonth[idx].I += Number(r.I) || 0;
    cellsByMonth[idx].A += Number(r.A) || 0;
  });

  cellsByMonth.forEach((c, idx) => {
    const total = c.H + c.S + c.I + c.A;
    if (!total) return;
    stacked.Sakit[idx] = Number(((c.S/total)*100).toFixed(1));
    stacked.Izin[idx]  = Number(((c.I/total)*100).toFixed(1));
    stacked.Alpa[idx]  = Number(((c.A/total)*100).toFixed(1));
    // Sisa ke 100% agar total stacked tepat 100 meski ada pembulatan
    stacked.Hadir[idx] = Number((100 - stacked.Sakit[idx] - stacked.Izin[idx] - stacked.Alpa[idx]).toFixed(1));
  });

  return {
    labels: [...MONTHS_SHORT],
    line,
    stacked,
    monthHasData,
    hasAnyData: monthHasData.some(Boolean)
  };
}

// ===== KPI Baris 1: statistik Proker (dari baris transform publik) =====
export function hitungStatsProker(rows = []) {
  const list = rows || [];
  const totalAnggaran = list.reduce((a, r) => a + (Number(r.anggaran) || 0), 0);
  const totalRealisasiDana = list.reduce((a, r) => a + (Number(r.realisasi) || 0), 0);
  return {
    total: list.length,
    totalAnggaran,
    totalRealisasiDana,
    persenRealisasiDana: totalAnggaran > 0 ? Number(((totalRealisasiDana / totalAnggaran) * 100).toFixed(1)) : 0,
    totalTerlaksana: list.filter(r => r.realisasiStatus === 'terlaksana').length,
    totalBelumTerlaksana: list.filter(r => r.realisasiStatus === 'belum_terlaksana').length
  };
}

// ===== KPI Baris 2 =====
// Tahun sesi Jurnal KBM: field tahun → tanggal_iso/hari_tanggal → created_at.
export function kbmEventYear(evt) {
  if (!evt) return null;
  if (/^\d{4}$/.test(String(evt.tahun || ''))) return String(evt.tahun);
  const iso = String(evt.tanggal_iso || evt.hari_tanggal || '');
  const m = iso.match(/\b(19|20)\d{2}\b/);
  if (m) return m[0];
  const d = evt.created_at ? new Date(evt.created_at) : null;
  return d && !Number.isNaN(d.getTime()) ? String(d.getFullYear()) : null;
}

export function hitungKbmPerTahun(events = [], tahun) {
  return (events || []).filter(e => kbmEventYear(e) === String(tahun)).length;
}

// Ringkasan pembiasaan dari baris transform publik.
export function ringkasanPembiasaan(rows = []) {
  const list = rows || [];
  const totalPeserta = list.reduce((a, r) => a + (Number(r.peserta) || 0), 0);
  const avgCapaian = list.length
    ? Number((list.reduce((a, r) => a + (Number(r.capaian) || 0), 0) / list.length).toFixed(1))
    : 0;
  return { totalEvent: list.length, totalPeserta, avgCapaian };
}

// Generus aktif: status Sambung (tanpa status → dianggap Sambung, sama seperti isSiswaAktif di db-master).
export function hitungGenerusAktif(siswaList = []) {
  return (siswaList || []).filter(s => {
    const st = String(s?.status_sambung || 'Sambung').trim().toLowerCase();
    return st === 'sambung';
  }).length;
}

export function avgKehadiranTahun(absensiList = [], tahun) {
  const rows = transformAbsensiPublic(absensiList, tahun);
  let weighted = 0, siswa = 0;
  rows.forEach(r => {
    if (r.totalSiswa > 0) { weighted += r.kehadiran * r.totalSiswa; siswa += r.totalSiswa; }
  });
  if (siswa > 0) return Number((weighted / siswa).toFixed(1));
  const withData = rows.filter(r => r.selKehadiran > 0);
  if (!withData.length) return 0;
  return Number((withData.reduce((a,r)=>a+r.kehadiran,0) / withData.length).toFixed(1));
}
