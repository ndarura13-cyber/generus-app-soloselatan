/* ═══════════════════════════════════════════════════════════════
   proker-io.js — Parser & validasi import/export Program Kerja
   Modul murni (tanpa DOM): dipakai dashboard-proker-io.js dan
   bisa diuji langsung dengan Node.
   ═══════════════════════════════════════════════════════════════ */

import { getProkerExplicitYear } from './proker-status.js';

// Salinan DAFTAR_SUB_BIDANG_KMM dari db-master.js — dijaga sama agar modul ini tetap murni (Node-testable).
export const DAFTAR_SUB_BIDANG_KMM_IO = [
  'Umum', 'Sekretaris', 'Bendahara', 'Keilmuan', 'Kemandirian',
  'Keputrian', 'Olahraga', 'Kemahasiswaan', 'Taman Media'
];

// 14 peran struktural resmi (nama kanonik mengikuti dropdown form proker)
export const PIC_BIDANG_PPG_IO = [
  'Ketua', 'Wakil Ketua', 'Sekretaris', 'Bendahara', 'Kurikulum',
  'Tenaga Pendidik', 'Penggalang Dana', 'Sarana Prasarana', 'KMM',
  'Seni dan Olahraga', 'Kemandirian', 'Keputrian', 'BK', 'Tahfidz'
];

export const PROKER_IO_HEADERS = [
  'KEGIATAN', 'WAKTU', 'TAHUN', 'KATEGORI', 'SUB-BIDANG KMM', 'PIC / BIDANG',
  'SASARAN/PESERTA', 'TUJUAN KEGIATAN', 'TEMPAT PELAKSANAAN', 'RINCIAN BIAYA',
  'EST. BIAYA (RP)', 'STATUS', 'REALISASI PROKER', 'DESKRIPSI REALISASI PROKER',
  'REALISASI PENGGUNAAN DANA (RP)', 'TGL REALISASI', 'ID_PROKER'
];

export const PROKER_IO_FIELDS = [
  { key: 'kegiatan', label: 'KEGIATAN', required: true },
  { key: 'waktu', label: 'WAKTU', required: true },
  { key: 'penanggungJawab', label: 'PIC / BIDANG', required: true },
  { key: 'tahun', label: 'TAHUN' },
  { key: 'kategori', label: 'KATEGORI' },
  { key: 'subBidang', label: 'SUB-BIDANG KMM' },
  { key: 'sasaran', label: 'SASARAN/PESERTA' },
  { key: 'tujuan', label: 'TUJUAN KEGIATAN' },
  { key: 'tempat', label: 'TEMPAT PELAKSANAAN' },
  { key: 'rincianBiaya', label: 'RINCIAN BIAYA' },
  { key: 'estBiaya', label: 'EST. BIAYA (RP)' },
  { key: 'status', label: 'STATUS' },
  { key: 'realisasiStatus', label: 'REALISASI PROKER' },
  { key: 'deskripsiRealisasi', label: 'DESKRIPSI REALISASI PROKER' },
  { key: 'realisasiBiaya', label: 'REALISASI PENGGUNAAN DANA (RP)' },
  { key: 'tglRealisasi', label: 'TGL REALISASI' },
  { key: 'idProker', label: 'ID_PROKER' }
];

// Alias header (setelah dibersihkan: huruf kecil, hanya a-z0-9). Urutan = prioritas.
const HEADER_ALIASES = [
  ['deskripsiRealisasi', ['deskripsirealisasiproker', 'deskripsirealisasi', 'catatanrealisasi', 'laporanrealisasi', 'deskripsilpj']],
  ['realisasiBiaya', ['realisasipenggunaandana', 'realisasibiaya', 'danarealisasi', 'biayarealisasi', 'penggunaandana']],
  ['tglRealisasi', ['tglrealisasi', 'tanggalrealisasi', 'tglpelaksanaanrealisasi']],
  ['realisasiStatus', ['realisasiproker', 'statusrealisasi', 'realisasi']],
  ['rincianBiaya', ['rincianbiaya', 'rincian', 'uraianbiaya']],
  ['estBiaya', ['estbiayarp', 'estbiaya', 'estimasi', 'estimasiBiayaRp', 'anggaran', 'biaya', 'pagu', 'kebutuhandana', 'estimasianggaran']],
  ['penanggungJawab', ['penanggungjawab', 'picbidang', 'bidangpic', 'pic', 'bidang', 'penanggungjawabpic', 'pj', 'koordinatorbidang', 'divisi']],
  ['subBidang', ['subbidangkmm', 'subbidang', 'subdivisi', 'divisiKmm']],
  ['sasaran', ['sasaranpeserta', 'sasarankegiatan', 'sasaran', 'peserta', 'targetpeserta']],
  ['tujuan', ['tujuankegiatan', 'tujuan', 'manfaat']],
  ['tempat', ['tempatpelaksanaan', 'tempat', 'lokasi', 'venue']],
  ['waktu', ['waktupelaksanaan', 'waktu', 'jadwalkegiatan', 'jadwal', 'tanggalpelaksanaan']],
  ['kegiatan', ['namakegiatan', 'judulprogram', 'kegiatan', 'namaprogram', 'judul', 'nama', 'program']],
  ['tahun', ['tahunanggaran', 'tahun', 'year', 'th']],
  ['kategori', ['kategoriprogramkerja', 'kategoriproker', 'kategoriprogram', 'kategori']],
  ['status', ['statuskegiatan', 'statusproker', 'statusagenda', 'status']],
  ['idProker', ['idproker', 'idprogram', 'id', 'uuid']]
];

export function cleanHeader(h) {
  return String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function buildAliasMap() {
  const map = new Map();
  HEADER_ALIASES.forEach(([field, aliases]) => {
    aliases.forEach(a => {
      const key = cleanHeader(a);
      if (key && !map.has(key)) map.set(key, field);
    });
  });
  return map;
}
const ALIAS_MAP = buildAliasMap();

export function mapHeaders(headers) {
  const cleaned = (headers || []).map(cleanHeader);
  const map = {};
  // Pass 1: kecocokan persis
  cleaned.forEach((c, idx) => {
    if (!c) return;
    const field = ALIAS_MAP.get(c);
    if (field && map[field] === undefined) map[field] = idx;
  });
  // Pass 2: kolom belum terpetakan dicocokkan sebagai substring alias terpanjang
  cleaned.forEach((c, idx) => {
    if (!c || Object.values(map).includes(idx)) return;
    let bestField = null, bestLen = 0;
    ALIAS_MAP.forEach((field, alias) => {
      if (map[field] !== undefined) return;
      if ((c.includes(alias) || alias.includes(c)) && alias.length > bestLen) {
        bestField = field; bestLen = alias.length;
      }
    });
    if (bestField) map[bestField] = idx;
  });
  return map;
}

export function cleanCell(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  let s = String(v).replace(/^\uFEFF/, '').trim();
  s = s.replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim();
  return s;
}

/** Parse nilai uang: 1500000 | "1.500.000" | "Rp 1.500.000" | "1,5 jt" | "500 rb". Null bila tidak terbaca. */
export function parseRupiah(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? Math.round(v) : null;
  let s = String(v).toLowerCase().replace(/rp/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s === '-') return null;
  let multiplier = 1;
  if (/(juta|jt)\b/.test(s)) multiplier = 1000000;
  else if (/(ribu|rb)\b/.test(s)) multiplier = 1000;
  const m = s.match(/-?\d[\d.,]*/);
  if (!m) return null;
  let num = m[0];
  const hasDot = num.includes('.'), hasComma = num.includes(',');
  if (hasDot && hasComma) {
    num = num.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    const parts = num.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      num = num.replace(/,/g, ''); // format ribuan ala Excel (150,000)
    } else {
      num = num.replace(',', '.');
    }
  } else if (hasDot) {
    const parts = num.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      num = num.replace(/\./g, ''); // format ribuan Indonesia (1.500.000 / 1.500)
    }
  }
  const n = parseFloat(num);
  return isFinite(n) ? Math.round(n * multiplier) : null;
}

export function parseYearValue(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return v.getFullYear();
  if (typeof v === 'number' && v >= 1900 && v <= 2100) return Math.round(v);
  const m = String(v).match(/\b(19|20)\d\d\b/);
  return m ? parseInt(m[0], 10) : null;
}

export function normalizeDateLoose(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s || null;
}

// ── PIC / Bidang ────────────────────────────────────────────────
const PIC_ALIASES = new Map([
  ['saranadanprasarana', 'Sarana Prasarana'],
  ['sarpras', 'Sarana Prasarana'],
  ['bimbingankonseling', 'BK'],
  ['bimbangankonseling', 'BK'],
  ['bk', 'BK'],
  ['tendik', 'Tenaga Pendidik'],
  ['guru', 'Tenaga Pendidik'],
  ['seniolahraga', 'Seni dan Olahraga'],
  ['senidanolahraga', 'Seni dan Olahraga'],
  ['penggalangan', 'Penggalang Dana'],
  ['penggalangandana', 'Penggalang Dana'],
  ['kegiatanmudamudi', 'KMM'],
  ['mudamudi', 'KMM']
]);

function findInList(cleanedRaw, list) {
  if (!cleanedRaw) return null;
  let hit = list.find(item => cleanHeader(item) === cleanedRaw);
  if (hit) return hit;
  hit = list.find(item => {
    const c = cleanHeader(item);
    return cleanedRaw.includes(c) || c.includes(cleanedRaw);
  });
  return hit || null;
}

function stripPicPrefix(text) {
  return String(text || '')
    .replace(/^\s*(bidang|divisi|sub[-\s]?bidang|sub[-\s]?divisi|sie)\s+/i, '')
    .replace(/\s+(ppg|daerah)$/i, '')
    .trim();
}

function bestTokenSuggestion(cleanedRaw, list) {
  if (!cleanedRaw) return null;
  let best = null, bestScore = 0;
  list.forEach(item => {
    const c = cleanHeader(item);
    let score = 0;
    const len = Math.min(c.length, cleanedRaw.length);
    for (let i = 0; i < len; i++) if (c[i] === cleanedRaw[i]) score++;
    if (score > bestScore && score >= 3) { bestScore = score; best = item; }
  });
  return best;
}

/**
 * Normalisasi teks PIC menjadi {kategori, subBidang, penanggungJawab, known, suggestion}.
 * known=false bila teks tidak cocok dengan daftar resmi mana pun.
 */
export function resolvePic(rawPic, kategoriHint = '', subBidangRaw = '') {
  const rawTrim = cleanCell(rawPic);
  const subTrim = cleanCell(subBidangRaw);
  const hint = String(kategoriHint || '').trim().toUpperCase();
  const hintKategori = hint.startsWith('KMM') ? 'KMM' : (hint.startsWith('PPG') ? 'PPG' : '');

  const kmmPrefixMatch = rawTrim.match(/^kmm\s*[-–—:]\s*(.+)$/i);
  const looksKmm = Boolean(kmmPrefixMatch) || hintKategori === 'KMM' || Boolean(subTrim);

  if (looksKmm) {
    const candidate = stripPicPrefix(kmmPrefixMatch ? kmmPrefixMatch[1] : (rawTrim || subTrim));
    const candidateFromSub = subTrim || candidate;
    const matched = findInList(cleanHeader(candidateFromSub), DAFTAR_SUB_BIDANG_KMM_IO)
      || findInList(cleanHeader(candidate), DAFTAR_SUB_BIDANG_KMM_IO);
    const subBidang = matched || stripPicPrefix(candidateFromSub) || 'Umum';
    const known = Boolean(matched) || (!candidateFromSub && Boolean(subTrim));
    return {
      kategori: 'KMM',
      subBidang,
      penanggungJawab: `KMM - ${subBidang}`,
      known,
      suggestion: known ? null : (findInList(cleanHeader(candidateFromSub), DAFTAR_SUB_BIDANG_KMM_IO) || bestTokenSuggestion(cleanHeader(candidateFromSub), DAFTAR_SUB_BIDANG_KMM_IO) || 'Umum')
    };
  }

  const cleaned = cleanHeader(stripPicPrefix(rawTrim));
  let matched = PIC_BIDANG_PPG_IO.find(item => cleanHeader(item) === cleaned) || null;
  if (!matched && PIC_ALIASES.has(cleaned)) matched = PIC_ALIASES.get(cleaned);
  if (!matched) matched = findInList(cleaned, PIC_BIDANG_PPG_IO);
  if (!matched && cleaned) {
    // cek alias sebagai substring
    for (const [alias, canonical] of PIC_ALIASES.entries()) {
      if (cleaned.includes(alias)) { matched = canonical; break; }
    }
  }
  if (matched) {
    return { kategori: 'PPG', subBidang: '', penanggungJawab: matched, known: true, suggestion: null };
  }
  return {
    kategori: hintKategori || 'PPG',
    subBidang: '',
    penanggungJawab: rawTrim || 'Pengurus PPG',
    known: false,
    suggestion: bestTokenSuggestion(cleaned, PIC_BIDANG_PPG_IO)
  };
}

// ── Status ──────────────────────────────────────────────────────
export function normalizeProkerStatus(raw) {
  const s = cleanCell(raw).toLowerCase();
  if (!s) return { value: 'planned', recognized: true };
  if (/selesai|done|tuntas/.test(s)) return { value: 'done', recognized: true };
  if (/berjalan|ongoing|sedang berlangsung|aktif/.test(s)) return { value: 'ongoing', recognized: true };
  if (/akan datang|upcoming/.test(s)) return { value: 'upcoming', recognized: true };
  if (/direncana|planned|baru/.test(s)) return { value: 'planned', recognized: true };
  return { value: 'planned', recognized: false };
}

export function normalizeRealisasiStatus(raw) {
  const s = cleanCell(raw).toLowerCase();
  if (!s) return null;
  if (/belum/.test(s)) return 'belum_terlaksana';
  if (/terlaksana|sudah|done|selesai/.test(s)) return 'terlaksana';
  return null;
}

// ── Baca baris lembar kerja ─────────────────────────────────────
function scoreHeaderRow(row) {
  const headers = (row || []).map(h => cleanCell(h));
  const map = mapHeaders(headers);
  const knownFields = Object.keys(map).length;
  let score = knownFields * 10;
  if (map.kegiatan !== undefined) score += 5;
  if (map.penanggungJawab !== undefined) score += 5;
  if (map.waktu !== undefined) score += 3;
  return { score, map, headers };
}

/**
 * Terima baris mentah (array of array, seperti sheet_to_json header:1),
 * cari baris header dalam 10 baris pertama, kembalikan baris ter-parse.
 * colMapOverride: {field: colIndex} dari pemetaan manual wizard.
 */
export function parseProkerSheetRows(rawRows, colMapOverride = null) {
  const rows = Array.isArray(rawRows) ? rawRows : [];
  let best = null;
  const limit = Math.min(10, rows.length);
  for (let r = 0; r < limit; r++) {
    const scored = scoreHeaderRow(rows[r]);
    const adjusted = scored.score - r; // prioritaskan baris atas bila seri
    if (!best || adjusted > best.adjusted) best = { ...scored, adjusted, headerIndex: r };
  }
  if (!best || Object.keys(best.map).length < 3) {
    return { headerIndex: -1, headers: [], colMap: {}, missingRequired: ['kegiatan', 'waktu', 'penanggungJawab'], rows: [] };
  }
  const colMap = colMapOverride && Object.keys(colMapOverride).length ? { ...colMapOverride } : best.map;
  const missingRequired = PROKER_IO_FIELDS
    .filter(f => f.required && colMap[f.key] === undefined)
    .map(f => f.key);

  const parsed = [];
  for (let r = best.headerIndex + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const raw = {};
    PROKER_IO_FIELDS.forEach(f => {
      const idx = colMap[f.key];
      raw[f.key] = idx === undefined || idx >= row.length ? '' : cleanCell(row[idx]);
    });
    parsed.push({ rowNumber: r + 1, raw });
  }
  return { headerIndex: best.headerIndex, headers: best.headers, colMap, missingRequired, rows: parsed };
}

// ── Evaluasi baris terhadap data existing ───────────────────────
function dupKey(kegiatan, tahun, waktu, kategori) {
  const norm = s => cleanCell(s).toLowerCase().replace(/\s+/g, ' ');
  return [norm(kegiatan), norm(tahun), norm(waktu), norm(kategori)].join('|');
}

export function evaluateProkerRows(parsedRows, existingList = [], options = {}) {
  const currentYear = options.currentYear || new Date().getFullYear();
  const defaultYear = options.defaultYear || currentYear;
  const defaultKategori = options.defaultKategori || 'AUTO';

  const byId = new Map();
  const byKey = new Map();
  (existingList || []).forEach(p => {
    if (p.id) byId.set(String(p.id), p);
    const key = dupKey(p.kegiatan, p.tahun || '', p.waktu, p.kategori || 'PPG');
    if (!byKey.has(key)) byKey.set(key, p);
  });
  const seenInFile = new Map();

  return (parsedRows || []).map(({ rowNumber, raw }) => {
    const reasons = [];
    const warnings = [];
    const build = (status, data, extra = {}) => ({
      rowNumber, status, reasons, warnings, raw,
      existingId: extra.existingId || null,
      existingStatus: extra.existingStatus || null,
      data: data || null
    });

    const allEmpty = PROKER_IO_FIELDS.every(f => !raw[f.key]);
    if (allEmpty) { reasons.push('Baris kosong'); return build('SKIPPED', null); }
    if (/\[CONTOH\]/i.test(raw.kegiatan || '')) { reasons.push('Baris contoh (template)'); return build('SKIPPED', null); }

    const kegiatan = raw.kegiatan || '';
    const waktu = raw.waktu || '';
    let invalid = false;
    if (!kegiatan) { reasons.push('Nama kegiatan kosong'); invalid = true; }
    if (!waktu) { reasons.push('Waktu pelaksanaan kosong'); invalid = true; }

    const explicitKategori = /kmm/i.test(raw.kategori || '') ? 'KMM'
      : (/ppg/i.test(raw.kategori || '') ? 'PPG' : '');
    const hintKategori = explicitKategori || (defaultKategori === 'KMM' || defaultKategori === 'PPG' ? defaultKategori : '');

    if (!cleanCell(raw.penanggungJawab) && !cleanCell(raw.subBidang)) {
      reasons.push('PIC/Bidang kosong'); invalid = true;
    }
    const pic = resolvePic(raw.penanggungJawab, hintKategori, raw.subBidang);
    if (!pic.known && (cleanCell(raw.penanggungJawab) || cleanCell(raw.subBidang))) {
      reasons.push(`PIC "${cleanCell(raw.penanggungJawab) || cleanCell(raw.subBidang)}" tidak dikenali di daftar resmi${pic.suggestion ? ` — mungkin maksudnya: ${pic.suggestion}` : ''}`);
      invalid = true;
    }

    let kategori = pic.kategori;
    let subBidang = pic.subBidang;
    if (explicitKategori === 'KMM' && kategori !== 'KMM') {
      const sub = cleanCell(raw.subBidang) || pic.subBidang || 'Umum';
      const matchedSub = findInList(cleanHeader(sub), DAFTAR_SUB_BIDANG_KMM_IO) || sub;
      kategori = 'KMM'; subBidang = matchedSub;
    } else if (explicitKategori === 'PPG' && kategori === 'KMM' && !/kmm/i.test(raw.penanggungJawab || '')) {
      kategori = 'PPG'; subBidang = '';
    }
    if (kategori === 'KMM' && cleanCell(raw.subBidang)) {
      subBidang = findInList(cleanHeader(raw.subBidang), DAFTAR_SUB_BIDANG_KMM_IO) || cleanCell(raw.subBidang);
    }
    const penanggungJawab = kategori === 'KMM'
      ? `KMM - ${subBidang || 'Umum'}`
      : pic.penanggungJawab;

    const explicitYear = parseYearValue(raw.tahun)
      ?? getProkerExplicitYear({ waktu, tglRealisasi: raw.tglRealisasi });
    const tahun = explicitYear !== null ? explicitYear : (parseInt(defaultYear, 10) || currentYear);
    if (!parseYearValue(raw.tahun) && explicitYear === null) {
      warnings.push(`Tahun tidak tertulis — dipakai tahun default ${tahun}`);
    }
    if (tahun < currentYear) {
      warnings.push(`Tahun lampau (${tahun}): akan tersimpan sebagai Selesai + diarsipkan`);
    }

    const estBiayaParsed = raw.estBiaya ? parseRupiah(raw.estBiaya) : 0;
    if (raw.estBiaya && estBiayaParsed === null) { reasons.push(`Estimasi biaya tidak terbaca: "${raw.estBiaya}"`); invalid = true; }
    const realisasiBiayaParsed = raw.realisasiBiaya ? parseRupiah(raw.realisasiBiaya) : null;
    if (raw.realisasiBiaya && realisasiBiayaParsed === null) { reasons.push(`Realisasi biaya tidak terbaca: "${raw.realisasiBiaya}"`); invalid = true; }

    const statusNorm = normalizeProkerStatus(raw.status);
    if (raw.status && !statusNorm.recognized) {
      reasons.push(`Status "${raw.status}" tidak dikenali (pilihan: Direncanakan, Berjalan, Akan Datang, Selesai)`);
      invalid = true;
    }
    const realisasiStatus = normalizeRealisasiStatus(raw.realisasiStatus);
    if (raw.realisasiStatus && realisasiStatus === null) {
      reasons.push(`Realisasi proker "${raw.realisasiStatus}" tidak dikenali (pilihan: Terlaksana, Belum Terlaksana)`);
      invalid = true;
    }

    const data = {
      kegiatan,
      waktu,
      tahun: String(tahun),
      kategori,
      subBidang: kategori === 'KMM' ? (subBidang || 'Umum') : '',
      penanggungJawab,
      sasaran: raw.sasaran || '',
      tujuan: raw.tujuan || '',
      tempat: raw.tempat || '',
      rincianBiaya: raw.rincianBiaya || '',
      estBiaya: estBiayaParsed || 0,
      status: statusNorm.value,
      targetWilayah: 'Daerah Solo Selatan'
    };
    if (realisasiStatus !== null) data.realisasiStatus = realisasiStatus;
    if (raw.deskripsiRealisasi) data.deskripsiRealisasi = cleanCell(raw.deskripsiRealisasi);
    if (realisasiBiayaParsed !== null) data.realisasiBiaya = realisasiBiayaParsed;
    if (raw.tglRealisasi) data.tglRealisasi = normalizeDateLoose(raw.tglRealisasi);

    if (invalid) return build('INVALID', data);

    // Cek duplikat: ID → kunci isi → sesama file
    const rawId = cleanCell(raw.idProker);
    if (rawId && byId.has(rawId)) {
      const existing = byId.get(rawId);
      reasons.push(`Sudah ada di database (ID cocok): "${existing.kegiatan}"`);
      return build('DUPLICATE', data, { existingId: existing.id, existingStatus: existing.status });
    }
    const key = dupKey(kegiatan, tahun, waktu, kategori);
    if (byKey.has(key)) {
      const existing = byKey.get(key);
      reasons.push(`Kemungkinan duplikat dengan data yang sudah ada: "${existing.kegiatan}"`);
      return build('DUPLICATE', data, { existingId: existing.id, existingStatus: existing.status });
    }
    if (seenInFile.has(key)) {
      reasons.push(`Duplikat di dalam file (baris ${seenInFile.get(key)})`);
      return build('DUPLICATE', data, {});
    }
    seenInFile.set(key, rowNumber);
    return build('NEW', data);
  });
}

// ── Baris export DATA_PROKER ────────────────────────────────────
const STATUS_LABELS_IO = {
  done: 'Selesai', ongoing: 'Berjalan', upcoming: 'Akan Datang', planned: 'Direncanakan'
};

export function prokerToIoRow(p, tahunOf) {
  const statusLabel = STATUS_LABELS_IO[p.status] || 'Direncanakan';
  const realisasiLabel = p.realisasiStatus === 'terlaksana' ? 'Terlaksana' : 'Belum Terlaksana';
  return [
    p.kegiatan || '',
    p.waktu || '',
    tahunOf ? tahunOf(p) : (p.tahun || ''),
    p.kategori || 'PPG',
    p.subBidang || '',
    p.penanggungJawab || '',
    p.sasaran || '',
    p.tujuan || '',
    p.tempat || '',
    p.rincianBiaya || '',
    Number(p.estBiaya) || 0,
    statusLabel,
    realisasiLabel,
    p.deskripsiRealisasi || '',
    Number(p.realisasiBiaya) || 0,
    p.tglRealisasi || '',
    p.id || ''
  ];
}
