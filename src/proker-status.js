/* ═══════════════════════════════════════════════════════════════
   proker-status.js — Logika status & periode program kerja
   Satu sumber kebenaran untuk landing page, dashboard, dan statistik.
   Pencocokan bulan WAJIB sadar-tahun: "Januari 2026" tidak pernah
   cocok dengan Januari 2027.
   ═══════════════════════════════════════════════════════════════ */

const ROUTINE_PATTERNS = [
  'tiap bulan', 'setiap bulan', '1x / bulan', '1x/bulan', '1x /bln',
  '1 bulan 1 kali', '1 bln 1 kali', 'per bulan', 'perbulan', 'bulanan',
  'tiap kegiatan', 'setiap kegiatan', 'rutin', 'tiap minggu', 'setiap minggu'
];

export const PROKER_MONTH_KEYWORDS = [
  ['jan', 'januari'],
  ['feb', 'februari'],
  ['mar', 'maret', 'romadhon', 'ramadhan'],
  ['apr', 'april', 'romadhon', 'ramadhan'],
  ['mei', 'may'],
  ['jun', 'juni'],
  ['jul', 'juli'],
  ['agu', 'agust', 'agustus'],
  ['sep', 'sept', 'september'],
  ['okt', 'oktober'],
  ['nov', 'november'],
  ['des', 'desember']
];

// Kata bulan ("romadhon"/"ramadhan" ambigu Maret/April → cocokkan keduanya, seperti perilaku lama)
const MONTH_TOKEN_MAP = {
  jan: [0], januari: [0],
  feb: [1], februari: [1],
  mar: [2], maret: [2],
  apr: [3], april: [3],
  mei: [4], may: [4],
  jun: [5], juni: [5],
  jul: [6], juli: [6],
  agu: [7], agust: [7], agustus: [7],
  sep: [8], sept: [8], september: [8],
  okt: [9], oktober: [9],
  nov: [10], november: [10],
  des: [11], desember: [11],
  romadhon: [2, 3], ramadhan: [2, 3]
};

const ROUTINE_REGEXES = [
  /\d+\s*x\s*\/\s*(bulan|bln)/,
  /\d+\s*x\s+sebulan/,
  /\d+\s*x\s*\/\s*(minggu|pekan)/,
  /tiap\s+\d+\s*(bulan|minggu)/,
  /setiap\s+\d+\s*(bulan|minggu)/
];

export function isProkerRoutine(item) {
  if (!item) return false;
  const waktu = String(item.waktu || item.waktuPelaksanaan || '').toLowerCase();
  const kegiatan = String(item.kegiatan || item.judulProgram || '').toLowerCase();
  const haystack = `${waktu} ${kegiatan}`;
  if (ROUTINE_REGEXES.some(re => re.test(haystack))) return true;
  return ROUTINE_PATTERNS.some(pattern => waktu.includes(pattern) || kegiatan.includes(pattern));
}

function parseExplicitYear(value) {
  if (value === null || value === undefined || value === '') return null;
  const m = String(value).match(/\b(20\d\d)\b/);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Parse teks `waktu` menjadi segmen { monthIdx, year, yearExplicit }.
 * Mendukung: "Desember 2026", "Agustus – September 2026",
 * "Desember 2026 – Januari 2027", "Februari – November 2026" (rentang diperluas),
 * "Periode 2026" (tanpa bulan), dan teks tanpa tahun ("Januari").
 * Tahun dari field `tahun` dipakai sebagai tahun segmen bila teks tak punya tahun.
 */
export function parseProkerPeriod(item) {
  const fallbackYear = parseExplicitYear(item?.tahun);
  const text = String(item?.waktu || item?.waktuPelaksanaan || '');
  const lower = text.toLowerCase();

  // Token berurutan: bulan & tahun, dengan posisi karakter untuk deteksi pemisah rentang.
  const tokens = [];
  const tokenRe = /[a-z]+|\b20\d\d\b/g;
  let m;
  while ((m = tokenRe.exec(lower)) !== null) {
    const tok = m[0];
    if (/^20\d\d$/.test(tok)) {
      tokens.push({ type: 'year', year: parseInt(tok, 10), pos: m.index });
    } else if (MONTH_TOKEN_MAP[tok]) {
      MONTH_TOKEN_MAP[tok].forEach(monthIdx => {
        tokens.push({ type: 'month', monthIdx, pos: m.index });
      });
    }
  }

  const segments = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'month') continue;
    // Tahun milik segmen ini: token tahun tepat setelahnya,
    // atau tahun segmen berikutnya (rentang "Agustus – September 2026"),
    // atau tahun sebelumnya, atau field `tahun`.
    let year = null;
    let yearExplicit = false;
    if (tokens[i + 1]?.type === 'year') {
      year = tokens[i + 1].year; yearExplicit = true;
    } else {
      // cari tahun setelah bulan berikutnya (maks 2 langkah)
      for (let j = i + 1; j < Math.min(i + 4, tokens.length); j++) {
        if (tokens[j].type === 'year') { year = tokens[j].year; yearExplicit = true; break; }
        if (tokens[j].type !== 'month') break;
      }
    }
    if (year === null) {
      for (let j = i - 1; j >= 0; j--) {
        if (tokens[j].type === 'year') { year = tokens[j].year; yearExplicit = true; break; }
        if (tokens[j].type !== 'month') break;
      }
    }
    if (year === null && fallbackYear !== null) {
      year = fallbackYear; yearExplicit = true;
    }
    segments.push({ monthIdx: t.monthIdx, year, yearExplicit, pos: t.pos });
  }

  // Rentang dua bulan dengan pemisah (–, -, s.d., sd, sampai): perluas bulan di antaranya.
  if (segments.length === 2) {
    const between = lower.slice(segments[0].pos, segments[1].pos);
    const isRange = /[–—\-]|\bs\.?d\.?\b|\bsampai\b/.test(between);
    const a = segments[0];
    const b = segments[1];
    if (isRange && a.year !== null && b.year !== null) {
      const start = a.year * 12 + a.monthIdx;
      const end = b.year * 12 + b.monthIdx;
      if (end > start && end - start <= 23) {
        const expanded = [];
        for (let p = start; p <= end; p++) {
          expanded.push({ monthIdx: p % 12, year: Math.floor(p / 12), yearExplicit: true });
        }
        return { segments: expanded, years: [...new Set(expanded.map(s => s.year))] };
      }
    }
  }

  const years = [];
  tokens.forEach(t => { if (t.type === 'year') years.push(t.year); });
  if (fallbackYear !== null && !years.includes(fallbackYear)) years.push(fallbackYear);
  segments.forEach(s => { if (s.year !== null && !years.includes(s.year)) years.push(s.year); });
  return { segments, years };
}

export function hasExplicitProkerYear(item) {
  if (!item) return false;
  if (parseExplicitYear(item.tahun) !== null) return true;
  const { years } = parseProkerPeriod(item);
  if (years.length > 0) return true;
  return parseExplicitYear(item.tglRealisasi) !== null;
}

/** Tahun eksplisit item (tanpa fallback), atau null bila teks/field tidak menyebut tahun. */
export function getProkerExplicitYear(item) {
  if (!item) return null;
  const explicit = parseExplicitYear(item.tahun);
  if (explicit !== null) return explicit;
  const { years } = parseProkerPeriod(item);
  if (years.length > 0) return Math.min(...years);
  return parseExplicitYear(item.tglRealisasi);
}

/** Tahun acuan item: `tahun` → tahun di `waktu` → `tglRealisasi` → tahun berjalan. */
export function getProkerYear(item, refYear = new Date().getFullYear()) {
  const explicit = getProkerExplicitYear(item);
  return explicit !== null ? String(explicit) : String(refYear);
}

/** Tahun tujuan duplikasi: tahun eksplisit + 1; tanpa tahun → tahun berjalan (Desember → tahun depan). */
export function getDuplicateTargetYear(item, refDate = new Date()) {
  const explicit = getProkerExplicitYear(item);
  if (explicit !== null) return explicit + 1;
  return refDate.getFullYear() + (refDate.getMonth() === 11 ? 1 : 0);
}

/** Periode (bulan+tahun) dari sebuah Date. */
export function getMonthPeriod(date = new Date()) {
  return { monthIdx: date.getMonth(), year: date.getFullYear() };
}

/** Periode 1 bulan setelah acuan. Des 2026 → { monthIdx: 0, year: 2027 }. */
export function getNextMonthPeriod(date = new Date()) {
  const total = date.getFullYear() * 12 + date.getMonth() + 1;
  return { monthIdx: total % 12, year: Math.floor(total / 12) };
}

/**
 * Cocokkan bulan+tahun item.
 * Segmen tanpa tahun (data lama) cocok dengan bulan apa pun tahunnya (perilaku lama),
 * tapi item bertahun eksplisit wajib cocok tahunnya juga.
 */
export function isProkerMatchingMonth(item, monthIdx, year = null) {
  if (!item) return false;
  const { segments } = parseProkerPeriod(item);
  return segments.some(s =>
    s.monthIdx === monthIdx && (year === null || s.year === null || s.year === year));
}

export function isProkerMatchingCurrentMonth(item, monthIdx, yearVal = null) {
  if (!item) return false;
  if (isProkerRoutine(item)) return true; // Rutin berjalan tiap bulan
  return isProkerMatchingMonth(item, monthIdx, yearVal);
}

function isRawDone(item) {
  const raw = String(item?.status || '').toLowerCase();
  return raw === 'done' || raw === 'selesai' || item?.realisasiStatus === 'terlaksana';
}

/**
 * True bila periode item sudah berakhir sebelum periode acuan
 * dan tahunnya eksplisit (field `tahun` / tertulis di `waktu`).
 * Rutin bertahun eksplisit ikut lewat (tiap tahun = item tersendiri, opsi C).
 * Rutin tanpa tahun bebas tahun: tidak pernah dianggap lewat.
 */
export function isProkerPastPeriod(item, refDate = new Date()) {
  if (!item) return false;
  const { segments } = parseProkerPeriod(item);
  const currentTotal = refDate.getFullYear() * 12 + refDate.getMonth();
  const explicitSegments = segments.filter(s => s.yearExplicit && s.year !== null);
  if (explicitSegments.length > 0) {
    const endTotal = Math.max(...explicitSegments.map(s => s.year * 12 + s.monthIdx));
    return endTotal < currentTotal;
  }
  // Tanpa bulan: hanya tahun. Lewat bila tahun eksplisit < tahun berjalan.
  const year = parseExplicitYear(item.tahun)
    ?? parseProkerPeriod(item).years[0]
    ?? null;
  return year !== null && year < refDate.getFullYear();
}

/** Item yang periodenya sudah lewat → auto Selesai. */
export function shouldAutoDoneProker(item, refDate = new Date()) {
  if (!item || isRawDone(item)) return false;
  return isProkerPastPeriod(item, refDate);
}

/**
 * Status efektif untuk tampilan & statistik:
 * done/terlaksana > periode lewat (auto done) > bulan berjalan (ongoing)
 * > bulan depan (upcoming) > status manual (hanya untuk item tanpa tahun eksplisit) > planned.
 */
export function getEffectiveProkerStatus(item, refDate = new Date()) {
  if (!item) return 'planned';
  if (isRawDone(item)) return 'done';
  if (shouldAutoDoneProker(item, refDate)) return 'done';
  const { monthIdx, year } = getMonthPeriod(refDate);
  if (isProkerMatchingCurrentMonth(item, monthIdx, year)) return 'ongoing';
  const next = getNextMonthPeriod(refDate);
  if (isProkerMatchingMonth(item, next.monthIdx, next.year)) return 'upcoming';
  if (!hasExplicitProkerYear(item)) {
    const raw = String(item.status || 'planned').toLowerCase();
    const aliasMap = {
      selesai: 'done', berjalan: 'ongoing', sedang_berlangsung: 'ongoing',
      akan_datang: 'upcoming', direncanakan: 'planned'
    };
    return aliasMap[raw] || raw;
  }
  return 'planned';
}

/**
 * Normalisasi daftar: item periode lewat non-rutin → status 'done' + auto-arsip.
 * Item yang dikembalikan user dari arsip (archiveExempt) tidak diarsipkan ulang.
 */
export function normalizeProkerByYear(list, refDate = new Date()) {
  let changed = false;
  const normalized = (list || []).map(item => {
    const past = isProkerPastPeriod(item, refDate);
    if (!past || item.archiveExempt) return item;
    const needsDone = shouldAutoDoneProker(item, refDate);
    const needsArchive = !item.is_archived;
    if (!needsDone && !needsArchive) return item;
    changed = true;
    return {
      ...item,
      status: needsDone ? 'done' : item.status,
      is_archived: true,
      archived_at: item.archived_at || refDate.toISOString()
    };
  });
  return { list: normalized, changed };
}

/** Daftar tahun unik (desc) dari daftar proker + tahun berjalan & tahun depan. */
export function getProkerAvailableYears(list, refDate = new Date()) {
  const set = new Set();
  (list || []).forEach(p => set.add(getProkerYear(p, refDate.getFullYear())));
  set.add(String(refDate.getFullYear()));
  set.add(String(refDate.getFullYear() + 1));
  return Array.from(set).sort().reverse();
}
