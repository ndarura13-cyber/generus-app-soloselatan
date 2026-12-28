/* ═══════════════════════════════════════════════════════════════
   generus-io.js — Parser & validasi import/export Generus
   Modul murni (tanpa DOM): dipakai dashboard-generus.js dan
   bisa diuji langsung dengan Node.
   Keputusan (2026-12-27): kunci duplikat ID_GENERUS lalu
   nama+tanggal lahir; nama+kelompok hanya kemungkinan duplikat;
   wilayah tak dikenali = INVALID; update menimpa semua field dari file.
   ═══════════════════════════════════════════════════════════════ */

export const GENERUS_IO_HEADERS = [
  'ID_GENERUS', 'NAMA LENGKAP', 'JENIS KELAMIN (L/P)', 'TEMPAT LAHIR',
  'TANGGAL LAHIR (YYYY-MM-DD)', 'KATEGORI USIA', 'JENJANG / KELAS',
  'DESA', 'KELOMPOK', 'NAMA AYAH', 'NAMA IBU', 'NO HP / WA',
  'DOMISILI', 'STATUS SAMBUNG'
];

export const GENERUS_IO_FIELDS = [
  { key: 'id_generus', label: 'ID_GENERUS' },
  { key: 'nama_lengkap', label: 'NAMA LENGKAP', required: true },
  { key: 'jenis_kelamin', label: 'JENIS KELAMIN (L/P)' },
  { key: 'tempat_lahir', label: 'TEMPAT LAHIR' },
  { key: 'tanggal_lahir', label: 'TANGGAL LAHIR' },
  { key: 'kategori_usia', label: 'KATEGORI USIA' },
  { key: 'jenjang_kelas', label: 'JENJANG / KELAS' },
  { key: 'desa', label: 'DESA' },
  { key: 'kelompok', label: 'KELOMPOK' },
  { key: 'nama_ayah', label: 'NAMA AYAH' },
  { key: 'nama_ibu', label: 'NAMA IBU' },
  { key: 'no_hp', label: 'NO HP / WA' },
  { key: 'domisili', label: 'DOMISILI' },
  { key: 'status_sambung', label: 'STATUS SAMBUNG' }
];

const cleanHeader = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function mapGenerusHeaders(headers = []) {
  const map = {};
  (headers || []).forEach((h, idx) => {
    const clean = cleanHeader(h);
    if (!clean) return;
    if (clean.includes('idgenerus') || clean.includes('idsiswa') || clean.includes('idsantri')) {
      if (map.id_generus === undefined) map.id_generus = idx;
    } else if (clean.includes('namalengkap') || clean.includes('namasiswa') || clean.includes('namasantri') || clean === 'nama' || clean === 'fullname') {
      if (map.nama_lengkap === undefined) map.nama_lengkap = idx;
    } else if (clean.includes('tempatlahir') || clean.includes('tmplahir') || clean.includes('kotalahir') || clean === 'tempat') {
      if (map.tempat_lahir === undefined) map.tempat_lahir = idx;
    } else if (clean.includes('tanggallahir') || clean.includes('tgllahir') || clean === 'tgl' || clean === 'ttl' || clean === 'dob' || clean.includes('birth')) {
      if (map.tanggal_lahir === undefined) map.tanggal_lahir = idx;
    } else if (clean.includes('jeniskelamin') || clean.includes('kelamin') || clean === 'gender' || clean === 'lp' || clean === 'jk' || clean === 'sex') {
      if (map.jenis_kelamin === undefined) map.jenis_kelamin = idx;
    } else if (clean.includes('kategori') || clean.includes('jenjangusia')) {
      if (map.kategori_usia === undefined) map.kategori_usia = idx;
    } else if (clean.includes('kelas') || clean.includes('tingkat') || clean.includes('jenjangkelas') || clean === 'jenjang') {
      if (map.jenjang_kelas === undefined) map.jenjang_kelas = idx;
    } else if (clean.includes('desa') || clean.includes('wilayahdesa')) {
      if (map.desa === undefined) map.desa = idx;
    } else if (clean.includes('kelompok') || clean.includes('daerahsambung')) {
      if (map.kelompok === undefined) map.kelompok = idx;
    } else if (clean.includes('ayah') || clean.includes('bapak') || clean.includes('namaayah')) {
      if (map.nama_ayah === undefined) map.nama_ayah = idx;
    } else if (clean.includes('ibu') || clean.includes('namaibu')) {
      if (map.nama_ibu === undefined) map.nama_ibu = idx;
    } else if (clean.includes('hp') || clean.includes('wa') || clean.includes('telepon') || clean.includes('kontak') || clean.includes('whatsapp')) {
      if (map.no_hp === undefined) map.no_hp = idx;
    } else if (clean.includes('domisili') || clean.includes('asal')) {
      if (map.domisili === undefined) map.domisili = idx;
    } else if (clean.includes('statussambung') || clean === 'status' || clean.includes('sambung')) {
      if (map.status_sambung === undefined) map.status_sambung = idx;
    }
  });
  return map;
}

export function normalizeGenerusDate(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val)) return val.toISOString().slice(0, 10);
  const str = val.toString().trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(str)) {
    const p = str.split('-');
    return `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`;
  }
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(str)) {
    const p = str.split(/[\/\-]/);
    return `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
  }
  if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(str)) {
    const p = str.split('/');
    return `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`;
  }
  const num = Number(str);
  if (!isNaN(num) && num > 20000 && num < 60000) {
    const d = new Date(Math.round((num - 25569) * 86400 * 1000));
    if (!isNaN(d)) return d.toISOString().slice(0, 10);
  }
  return str;
}

export function isValidGenerusDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || '')) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function umurTahun(tanggal, refDate = new Date()) {
  if (!isValidGenerusDate(tanggal)) return null;
  const b = new Date(tanggal + 'T00:00:00');
  let age = refDate.getFullYear() - b.getFullYear();
  const m = refDate.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && refDate.getDate() < b.getDate())) age--;
  return age;
}

function kategoriByUsia(usia) {
  return usia <= 12 ? 'caberawit' : usia <= 18 ? 'gp_reguler' : 'remaja';
}

function jenjangByUsia(usia) {
  if (usia < 5) return 'PAUD';
  if (usia === 5) return 'TK A';
  if (usia === 6) return 'TK B';
  if (usia >= 7 && usia <= 12) return `${usia - 6} SD`;
  if (usia >= 13 && usia <= 15) return `${usia - 12} SMP`;
  if (usia >= 16 && usia <= 18) return `${usia - 15} SMA`;
  if (usia > 18 && usia <= 22) return 'Pra-Nikah';
  return 'Kelas Remaja';
}

export function resolveGenerusWilayah(rawDesa, rawKelompok, { allKelompok = [], masterDesa = [] } = {}) {
  const cleanK = cleanHeader(rawKelompok);
  if (cleanK) {
    const matchedKel = allKelompok.find(k => {
      const kClean = cleanHeader(k.nama);
      return kClean === cleanK || cleanK.includes(kClean) || kClean.includes(cleanK);
    });
    if (matchedKel) {
      return { desaId: matchedKel.desaId, desaNama: matchedKel.desaNama, kelompokId: matchedKel.id, kelompokNama: matchedKel.nama, fallback: false };
    }
  }
  const cleanD = cleanHeader(rawDesa);
  if (cleanD) {
    const matchedDesa = masterDesa.find(d => {
      const dClean = cleanHeader(d.nama);
      return dClean === cleanD || cleanD.includes(dClean) || dClean.includes(cleanD);
    });
    if (matchedDesa) {
      return { desaId: matchedDesa.id, desaNama: matchedDesa.nama, kelompokId: null, kelompokNama: '-', fallback: false };
    }
  }
  return { desaId: null, desaNama: null, kelompokId: null, kelompokNama: null, fallback: true };
}

function normalizeGender(raw) {
  const v = String(raw || '').trim().toUpperCase();
  if (!v) return { value: '', warning: 'Jenis kelamin kosong' };
  if (v.includes('PEREMPUAN') || v.includes('WANITA') || v === 'P' || v.startsWith('P')) return { value: 'P', warning: null };
  if (v.includes('LAKI') || v === 'L' || v.startsWith('L')) return { value: 'L', warning: null };
  return { value: '', warning: `Jenis kelamin tidak jelas: ${raw}` };
}

function normalizeDomisili(raw, warnings) {
  const v = String(raw || '').trim();
  if (!v) return 'Pribumi';
  const l = v.toLowerCase();
  if (l.includes('pendatang') || l.includes('non')) return 'Pendatang';
  if (l.includes('pribumi')) return 'Pribumi';
  warnings.push(`Domisili tidak dikenal: ${v}`);
  return v;
}

function normalizeStatusSambung(raw, warnings) {
  const v = String(raw || '').trim();
  if (!v) return 'Sambung';
  const l = v.toLowerCase();
  if (l.includes('pindah')) return 'Pindah Sambung';
  if (l.includes('menikah')) return 'Menikah';
  if (l.includes('sambung')) return 'Sambung';
  warnings.push(`Status sambung tidak dikenal: ${v}`);
  return v;
}

// Parser CSV kecil: tahan kutip, escaped quote ("") , newline dalam kutip, delimiter ; atau ,
export function parseCsvText(text) {
  const s = String(text || '');
  const firstLine = s.split(/\r\n|\n|\r/, 1)[0] || '';
  const delim = (firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',';
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field.length || row.length) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter(r => r.some(c => String(c || '').trim()));
}

export function evaluateGenerusRows(rawRows = [], ctx = {}, colMapOverride = null) {
  const existingSiswa = ctx.existingSiswa || [];
  const allKelompok = ctx.allKelompok || [];
  const masterDesa = ctx.masterDesa || [];
  const refDate = ctx.refDate || new Date();

  let headerIndex = 0;
  for (let r = 0; r < Math.min(5, (rawRows || []).length); r++) {
    const rowStr = ((rawRows[r] || []).join(' ')).toLowerCase();
    if (rowStr.includes('nama') || rowStr.includes('name') || rowStr.includes('santri')) { headerIndex = r; break; }
  }

  const headers = ((rawRows || [])[headerIndex] || []).map(h => String(h || '').trim());
  const autoMap = mapGenerusHeaders(headers);
  const colMap = { ...autoMap };
  if (colMapOverride) {
    Object.entries(colMapOverride).forEach(([k, v]) => { if (v !== undefined && v !== '') colMap[k] = v; });
  }
  const missingRequired = GENERUS_IO_FIELDS.filter(f => f.required && colMap[f.key] === undefined).map(f => f.key);

  const items = [];
  const seenKeys = new Map();

  for (let r = headerIndex + 1; r < (rawRows || []).length; r++) {
    const row = rawRows[r] || [];
    if (!row.length || row.every(c => !String(c || '').trim())) continue;

    const getVal = (field) => {
      const idx = colMap[field];
      if (idx === undefined || idx >= row.length) return '';
      return String(row[idx] ?? '').trim();
    };
    const raw = {};
    GENERUS_IO_FIELDS.forEach(f => { raw[f.key] = getVal(f.key); });

    const reasons = [];
    const warnings = [];

    const namaLengkap = raw.nama_lengkap;
    if (!namaLengkap) reasons.push('Nama lengkap kosong');

    const jkResult = normalizeGender(raw.jenis_kelamin);
    if (jkResult.warning) warnings.push(jkResult.warning);

    let tanggalLahir = normalizeGenerusDate(raw.tanggal_lahir);
    if (raw.tanggal_lahir && !isValidGenerusDate(tanggalLahir)) {
      warnings.push(`Tanggal lahir tidak valid: ${raw.tanggal_lahir}`);
      tanggalLahir = '';
    }
    const usia = tanggalLahir ? umurTahun(tanggalLahir, refDate) : null;

    const resolved = resolveGenerusWilayah(raw.desa, raw.kelompok, { allKelompok, masterDesa });
    if (resolved.fallback) {
      reasons.push(`Desa/kelompok tidak dikenali: ${raw.desa || '-'} / ${raw.kelompok || '-'}`);
    }

    const rawKat = (raw.kategori_usia || '').toLowerCase();
    let kategoriUsia;
    if (rawKat.includes('gp') || rawKat.includes('reguler') || rawKat.includes('smp')) kategoriUsia = 'gp_reguler';
    else if (rawKat.includes('remaja') || rawKat.includes('mandiri') || rawKat.includes('nikah')) kategoriUsia = 'remaja';
    else if (rawKat.includes('caberawit') || rawKat.includes('paud') || rawKat.includes('sd')) kategoriUsia = 'caberawit';
    else if (usia !== null) kategoriUsia = kategoriByUsia(usia);
    else {
      kategoriUsia = 'caberawit';
      if (rawKat) warnings.push(`Kategori usia tidak dikenali: ${raw.kategori_usia}`);
    }

    const jenjangKelas = raw.jenjang_kelas || (usia !== null ? jenjangByUsia(usia) : '');

    const data = {
      nama_lengkap: namaLengkap,
      tempat_lahir: raw.tempat_lahir || '-',
      tanggal_lahir: tanggalLahir || '',
      jenis_kelamin: jkResult.value,
      kategori_usia: kategoriUsia,
      jenjang_kelas: jenjangKelas || '-',
      desa_id: resolved.desaId,
      desa_nama: resolved.desaNama,
      kelompok_id: resolved.kelompokId,
      kelompok_nama: resolved.kelompokNama,
      nama_ayah: raw.nama_ayah || '-',
      nama_ibu: raw.nama_ibu || '-',
      no_hp: raw.no_hp || '-',
      domisili: normalizeDomisili(raw.domisili, warnings),
      status_sambung: normalizeStatusSambung(raw.status_sambung, warnings)
    };

    let status = 'NEW';
    let existingId = null;

    if (reasons.length) {
      status = 'INVALID';
    } else {
      const namaLower = namaLengkap.toLowerCase();
      const idVal = raw.id_generus;
      let strong = null;
      let possible = null;
      if (idVal) {
        strong = existingSiswa.find(s => String(s.id) === idVal) || null;
        if (strong) warnings.push('Duplikat: ID sama dengan data existing');
      }
      if (!strong) {
        const sameName = existingSiswa.filter(s => (s.nama_lengkap || '').trim().toLowerCase() === namaLower);
        if (tanggalLahir) strong = sameName.find(s => s.tanggal_lahir && s.tanggal_lahir === tanggalLahir) || null;
        if (strong) warnings.push('Duplikat: nama dan tanggal lahir sama dengan data existing');
        else if (resolved.kelompokId) {
          possible = sameName.find(s => s.kelompok_id && s.kelompok_id === resolved.kelompokId) || null;
          if (possible) warnings.push('Mungkin duplikat: nama sama pada kelompok yang sama');
        }
      }
      if (strong) { status = 'DUPLICATE'; existingId = strong.id; }
      else if (possible) { status = 'POSSIBLE_DUPLICATE'; existingId = possible.id; }

      const seenKey = idVal ? `id:${idVal}` : (tanggalLahir ? `nt:${namaLower}|${tanggalLahir}` : null);
      if (seenKey && seenKeys.has(seenKey)) {
        status = 'SKIPPED';
        existingId = null;
        reasons.push(`Duplikat dalam file dengan baris ${seenKeys.get(seenKey)}`);
      } else if (seenKey) {
        seenKeys.set(seenKey, r + 1);
      }
    }

    items.push({
      rowNumber: r + 1,
      raw,
      data,
      status,
      existingId,
      wilayahFallback: !!resolved.fallback,
      reasons,
      warnings
    });
  }

  return { headerIndex, headers, colMap, missingRequired, items };
}
