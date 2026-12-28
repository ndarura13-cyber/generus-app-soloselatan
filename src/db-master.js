/* ═══════════════════════════════════════════════════════════════
   PPG Solo Selatan — Master Data & Pengurus Management System
   Hirarki: Daerah (Solo Selatan) > 5 Desa > 27 Kelompok (A-Z)
   ═══════════════════════════════════════════════════════════════ */

import { 
  isSupabaseConfigured, 
  fetchSiswaFromSupabase,
  upsertSiswaToSupabase, 
  deleteSiswaFromSupabase,
  fetchEventPembiasaanFromSupabase,
  upsertEventPembiasaanToSupabase,
  deleteEventPembiasaanFromSupabase,
  fetchNilaiPembiasaanFromSupabase,
  upsertNilaiPembiasaanToSupabase,
  fetchPengurusFromSupabase,
  upsertPengurusToSupabase,
  deletePengurusFromSupabase,
  fetchKbmEventsFromSupabase,
  upsertKbmEventToSupabase,
  deleteKbmEventFromSupabase,
  fetchProkerFromSupabase,
  upsertProkerToSupabase,
  deleteProkerFromSupabase,
  deleteMusyawarah5UnsurFromSupabase,
  fetchAbsensiBulananFromSupabase,
  upsertAbsensiBulananToSupabase,
  deleteAbsensiBulananFromSupabase,
  fetchWilayahFromSupabase,
  getSupabase,
  deleteAllFromSupabase,
} from "./supabase.js";

import { normalizeProkerByYear, getEffectiveProkerStatus, getProkerYear, getDuplicateTargetYear } from "./proker-status.js";

export { isSupabaseConfigured };

export let MASTER_WILAYAH = {
  daerah: {
    id: "daerah-solo-selatan",
    nama: "Solo Selatan",
    kode: "SLO-SEL",
  },
  desa: [
    {
      id: "desa-barat",
      nama: "Barat",
      kelompok: [
        { id: "kel-gentan", nama: "Gentan" },
        { id: "kel-pajang", nama: "Pajang" },
        { id: "kel-sondakan", nama: "Sondakan" },
        { id: "kel-songgalan", nama: "Songgalan" },
        { id: "kel-teposanan", nama: "Teposanan" },
      ],
    },
    {
      id: "desa-selatan",
      nama: "Selatan",
      kelompok: [
        { id: "kel-joyotakan-1", nama: "Joyotakan 1" },
        { id: "kel-joyotakan-2", nama: "Joyotakan 2" },
        { id: "kel-kaliwingko", nama: "Kaliwingko" },
        { id: "kel-solo-baru", nama: "Solo Baru" },
      ],
    },
    {
      id: "desa-tengah",
      nama: "Tengah",
      kelompok: [
        { id: "kel-baluwarti", nama: "Baluwarti" },
        { id: "kel-mojo-1", nama: "Mojo 1" },
        { id: "kel-mojo-2", nama: "Mojo 2" },
        { id: "kel-sampangan", nama: "Sampangan" },
        { id: "kel-semanggi", nama: "Semanggi" },
      ],
    },
    {
      id: "desa-timur-1",
      nama: "Timur 1",
      kelompok: [
        { id: "kel-gunung-sari", nama: "Gunung Sari" },
        { id: "kel-gunung-wijil-1", nama: "Gunung Wijil 1" },
        { id: "kel-gunung-wijil-2", nama: "Gunung Wijil 2" },
        { id: "kel-kapohan", nama: "Kapohan" },
        { id: "kel-randurejo", nama: "Randurejo" },
        { id: "kel-winong", nama: "Winong" },
      ],
    },
    {
      id: "desa-timur-2",
      nama: "Timur 2",
      kelompok: [
        { id: "kel-ngasinan", nama: "Ngasinan" },
        { id: "kel-ngoresan", nama: "Ngoresan" },
        { id: "kel-petoran", nama: "Petoran" },
        { id: "kel-pucangsawit-1", nama: "Pucangsawit 1" },
        { id: "kel-pucangsawit-2", nama: "Pucangsawit 2" },
        { id: "kel-pucangsawit-indah", nama: "Pucangsawit Indah" },
        { id: "kel-sekarpace", nama: "Sekarpace" },
      ],
    },
  ],
};

// Sinkronisasi wilayah dari Supabase saat inisialisasi aplikasi (Non-blocking)
export async function syncWilayahFromSupabase() {
  if (!isSupabaseConfigured()) return MASTER_WILAYAH;
  try {
    const supabaseWilayah = await fetchWilayahFromSupabase();
    if (supabaseWilayah) {
      MASTER_WILAYAH = supabaseWilayah;
      return MASTER_WILAYAH;
    }
  } catch (error) {
    console.warn("Gagal sinkronisasi MASTER_WILAYAH dari Supabase:", error);
  }
  return MASTER_WILAYAH;
}

// Helper: Ambil semua kelompok sebagai flat array (Terurut Alfabetis)
export function getAllKelompok() {
  const result = [];
  MASTER_WILAYAH.desa.forEach((desa) => {
    desa.kelompok.forEach((kel) => {
      result.push({
        ...kel,
        desaId: desa.id,
        desaNama: desa.nama,
      });
    });
  });
  return result.sort((a, b) => a.nama.localeCompare(b.nama));
}

// Master Kategori & Jenjang Usia
export const MASTER_JENJANG = {
  caberawit: {
    label: "Caberawit",
    tingkat: ["PAUD", "TK", "SD"],
  },
  gp_reguler: {
    label: "GP Reguler",
    tingkat: ["1 SMP", "2 SMP", "3 SMP", "1 SMA", "2 SMA", "3 SMA"],
  },
  remaja: {
    label: "Remaja",
    tingkat: ["Kelas Remaja", "Pra-Nikah"],
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// STRUKTUR PERAN & TANGGUNG JAWAB RESMI PPG (URUTAN STRUKTURAL RESMI)
// Urutan: Ketua > Wakil Ketua > Sekretaris > Bendahara > Kurikulum >
//         Tenaga Pendidik > Penggalang Dana > Sarana Prasarana >
//         Kegiatan Muda Mudi > Seni dan Olah Raga > Kemandirian >
//         Keputrian > Bimbingan Konseling > Tahfidz
// ═══════════════════════════════════════════════════════════════════════════
export const MASTER_STRUKTUR_PERAN = {
  daerah: {
    kategori: "Pengurus PPG",
    tingkatan: "daerah",
    label: "Pengurus PPG (Tingkat Daerah)",
    roles: [
      "Ketua",
      "Wakil Ketua",
      "Sekretaris",
      "Bendahara",
      "Kurikulum",
      "Tenaga Pendidik",
      "Penggalang Dana",
      "Sarana dan Prasarana",
      "Kegiatan Muda Mudi",
      "Seni dan Olahraga",
      "Kemandirian",
      "Keputrian",
      "Bimbingan Konseling",
      "Tahfidz"
    ]
  },
  desa: {
    kategori: "Koordinator Desa",
    tingkatan: "desa",
    label: "Koordinator Desa (Tingkat Desa)",
    roles: [
      "Koordinator Caberawit (Paud - SD)",
      "Koordinator GP Reguler",
      "Ketua Remaja Desa",
      "Pengurus Desa"
    ]
  },
  kelompok: {
    kategori: "Pamong Kelompok",
    tingkatan: "kelompok",
    label: "Pamong Kelompok (Tingkat Kelompok)",
    roles: [
      "Pamong Caberawit (Paud - SD)",
      "Pamong GP Reguler",
      "Ketua Remaja Kelompok",
      "Pengurus Kelompok"
    ]
  }
};

export function getRolesByTingkatan(tingkatan) {
  const cfg = MASTER_STRUKTUR_PERAN[tingkatan] || MASTER_STRUKTUR_PERAN.kelompok;
  return cfg.roles;
}

// Initial Seed Pengurus PPG Solo Selatan (Sesuai Urutan Struktural Resmi)
// Seluruh pengurus dikelola live langsung dari Supabase cloud (tidak menggunakan data lokal dummy)
const DEFAULT_PENGURUS_LIST = [];

// Helper Storage Pengurus
// Helper Storage Pengurus (Berbasis Live Supabase)
const PENGURUS_STORAGE_KEY = "ppg_registered_pengurus_v6_supabase";

export function getPengurusList() {
  try {
    const raw = localStorage.getItem(PENGURUS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(p => ({
      ...p,
      isActive: p.isActive !== false,
    }));
  } catch (e) {
    return [];
  }
}

export function savePengurusList(list) {
  localStorage.setItem(PENGURUS_STORAGE_KEY, JSON.stringify(list || []));
}

export async function syncPengurusFromSupabase() {
  if (!isSupabaseConfigured()) return getPengurusList();
  try {
    const res = await fetchPengurusFromSupabase();
    if (res && res.success && res.data) {
      savePengurusList(res.data);
      return res.data;
    }
  } catch (err) {
    console.warn("Gagal sinkronisasi pengurus dari Supabase:", err);
  }
  return getPengurusList();
}

export async function syncSiswaFromSupabase() {
  if (!isSupabaseConfigured()) return;
  const res = await fetchSiswaFromSupabase();
  if (res.success && res.data) {
    saveSiswaList(res.data);
  }
}

export async function syncKbmFromSupabase() {
  if (!isSupabaseConfigured()) return;
  const res = await fetchKbmEventsFromSupabase();
  if (res.success && Array.isArray(res.data) && res.data.length > 0) {
    localStorage.setItem(KBM_EVENTS_STORAGE_KEY, JSON.stringify(res.data));
  }
}

// Ambil pengurus berdasarkan ID
export function getPengurusById(id) {
  const list = getPengurusList();
  return list.find(p => p.id === id) || null;
}

// Ambil seluruh jajaran Struktur Pengurus PPG Solo Selatan (Tingkat Daerah)
export function getPengurusDaerahList() {
  const list = getPengurusList();
  return list.filter(p => p.tingkatan === "daerah" && p.isActive !== false && p.statusApproval === "approved");
}

// Ambil daftar pengurus aktif & approved di suatu wilayah (Desa / Kelompok)
export function getPengurusByWilayah(desaId, kelompokId = null) {
  const list = getPengurusList();
  return list.filter(p => {
    if (p.isActive === false || p.statusApproval !== "approved") return false;

    if (kelompokId) {
      // Cari pengurus yang bertugas/berasal dari kelompok tersebut
      return p.kelompokId === kelompokId;
    } else if (desaId) {
      // Cari koordinator desa atau seluruh pengurus yang berakar di desa tersebut
      return p.desaId === desaId;
    }
    return false;
  });
}

// Tambah Pendaftaran Pengurus Baru (Self-Registration)
export async function registerNewPengurus(data) {
  const list = getPengurusList();
  
  const exists = list.find(p => p.email && data.email && p.email.toLowerCase() === data.email.toLowerCase());
  if (exists) {
    return { success: false, message: "Email atau akun ini sudah pernah terdaftar!" };
  }

  let newPengurus = {
    nama: data.nama,
    email: data.email,
    password: data.password || "123456",
    noWa: data.noWa,
    tingkatan: data.tingkatan || "kelompok",
    peran: data.peran || "pamong_caberawit",
    jabatan: data.jabatan || "Pamong Kelompok",
    desaId: data.desaId || "desa-barat",
    desaNama: data.desaNama || "Barat",
    kelompokId: data.kelompokId || "kel-gentan",
    kelompokNama: data.kelompokNama || "Gentan",
    statusApproval: "pending",
    isActive: true,
    registeredAt: new Date().toISOString(),
  };

  if (isSupabaseConfigured()) {
    const res = await upsertPengurusToSupabase(newPengurus);
    if (res.success && res.data) {
      newPengurus = { ...newPengurus, ...res.data };
    } else {
      return { success: false, message: res.error || res.message };
    }
  } else {
    newPengurus.id = `pengurus-${Date.now()}`;
  }

  list.push(newPengurus);
  savePengurusList(list);

  return { 
    success: true, 
    data: newPengurus,
    message: "Pendaftaran berhasil! Akun Anda sedang menunggu persetujuan (approval) dari Superadmin Daerah Solo Selatan."
  };
}

// Approve / Tolak Pengurus oleh Superadmin
export async function approvePengurus(pengurusId, isApproved = true) {
  const list = getPengurusList();
  const idx = list.findIndex(p => p.id === pengurusId);
  if (idx === -1) return { success: false, message: "Data pengurus tidak ditemukan." };

  list[idx].statusApproval = isApproved ? "approved" : "rejected";
  list[idx].approvedAt = new Date().toISOString();
  
  if (isSupabaseConfigured()) {
    const res = await upsertPengurusToSupabase(list[idx]);
    if (res.success && res.data) {
      list[idx] = { ...list[idx], ...res.data };
    } else {
      return { success: false, message: res.error || res.message };
    }
  }

  savePengurusList(list);

  return { 
    success: true, 
    data: list[idx],
    message: isApproved ? `Akun ${list[idx].nama} berhasil disetujui!` : `Akun ${list[idx].nama} telah ditolak.` 
  };
}

// Nonaktifkan / Aktifkan kembali Pengurus oleh Superadmin Daerah
export async function togglePengurusActive(pengurusId, makeActive) {
  const list = getPengurusList();
  const idx = list.findIndex(p => p.id === pengurusId);
  if (idx === -1) return { success: false, message: "Data pengurus tidak ditemukan." };

  list[idx].isActive = makeActive;
  list[idx].updatedAt = new Date().toISOString();
  
  if (isSupabaseConfigured()) {
    const res = await upsertPengurusToSupabase(list[idx]);
    if (res.success && res.data) {
      list[idx] = { ...list[idx], ...res.data };
    } else {
      return { success: false, message: res.error || res.message };
    }
  }

  savePengurusList(list);

  return { 
    success: true, 
    data: list[idx],
    message: makeActive 
      ? `Akun ${list[idx].nama} berhasil diaktifkan kembali.` 
      : `Akun ${list[idx].nama} telah dinonaktifkan.` 
  };
}

// Update / Edit Detail Pengurus & Hak Akses (Khusus Superadmin)
export async function updatePengurus(pengurusId, updateData) {
  const list = getPengurusList();
  const idx = list.findIndex(p => p.id === pengurusId);
  if (idx === -1) return { success: false, message: "Data pengurus tidak ditemukan." };

  const roleName = updateData.peran || updateData.jabatan || list[idx].peran || list[idx].jabatan || "Pamong";

  list[idx] = {
    ...list[idx],
    nama: updateData.nama || list[idx].nama,
    email: updateData.email || list[idx].email,
    noWa: updateData.noWa || list[idx].noWa,
    tingkatan: updateData.tingkatan || list[idx].tingkatan,
    peran: roleName,
    jabatan: roleName,
    desaId: updateData.desaId ?? list[idx].desaId,
    desaNama: updateData.desaNama ?? list[idx].desaNama,
    kelompokId: updateData.kelompokId ?? list[idx].kelompokId,
    kelompokNama: updateData.kelompokNama ?? list[idx].kelompokNama,
    isActive: updateData.isActive !== undefined ? updateData.isActive : list[idx].isActive,
    updatedAt: new Date().toISOString(),
  };

  // Keamanan: Password tidak dapat diubah melalui updatePengurus (Kelola Hak Akses).
  // Perubahan password hanya dapat dilakukan mandiri oleh pengguna via updateCurrentProfile (Edit Profil).

  savePengurusList(list);

  if (isSupabaseConfigured()) {
    try {
      const dbPayload = {
        nama: list[idx].nama,
        email: list[idx].email,
        no_wa: list[idx].noWa,
        tingkatan: list[idx].tingkatan,
        peran: list[idx].peran,
        jabatan: list[idx].jabatan,
        desa_id: list[idx].desaId,
        desa_nama: list[idx].desaNama,
        kelompok_id: list[idx].kelompokId,
        kelompok_nama: list[idx].kelompokNama,
        is_active: list[idx].isActive,
        updated_at: list[idx].updatedAt
      };
      if (list[idx].password) dbPayload.password = list[idx].password; 
      
      await upsertPengurusToSupabase(list[idx]);
    } catch (e) {
      console.error('Supabase error:', e);
    }
  }

  try {
    const rawSession = localStorage.getItem("ppg_user_session");
    if (rawSession) {
      const session = JSON.parse(rawSession);
      if (session.id === pengurusId || session.email === list[idx].email) {
        localStorage.setItem("ppg_user_session", JSON.stringify({
          ...session,
          ...list[idx]
        }));
      }
    }
  } catch (e) {
    console.error(e);
  }

  return { 
    success: true, 
    data: list[idx],
    message: `Data pengurus "${list[idx].nama}" berhasil diperbarui!` 
  };
}

export async function deletePengurus(pengurusId) {
  let list = getPengurusList();
  const idx = list.findIndex(p => p.id === pengurusId);
  if (idx === -1) return { success: false, message: "Data pengurus tidak ditemukan." };
  const nama = list[idx].nama || "Pengurus";
  list = list.filter(p => p.id !== pengurusId);
  savePengurusList(list);

  if (isSupabaseConfigured()) {
    try {
      await deletePengurusFromSupabase(pengurusId);
    } catch (err) {
      console.warn("deletePengurusFromSupabase error:", err);
    }
  }

  return { success: true, message: `Data pengurus "${nama}" berhasil dihapus.` };
}

// Update Profil Pengurus yang Sedang Bertugas (Self Edit Profile)
export async function updateCurrentProfile(userId, profileData) {
  const list = getPengurusList();
  const idx = list.findIndex(p => p.id === userId || p.email === profileData.email);

  if (idx !== -1) {
    // Keamanan RBAC: Hanya boleh mengubah data pribadi mandiri (Nama, Email, No WA, Password)
    // Tingkatan, peran, jabatan, desa, dan kelompok TETAP TERKUNCI dan hanya dapat diubah oleh Superadmin di Kelola Hak Akses
    list[idx].nama = profileData.nama ? profileData.nama.trim() : list[idx].nama;
    list[idx].email = profileData.email ? profileData.email.trim() : list[idx].email;
    list[idx].noWa = profileData.noWa ? profileData.noWa.trim() : list[idx].noWa;

    if (profileData.password) {
      list[idx].password = profileData.password;
    }
    list[idx].updatedAt = new Date().toISOString();
    savePengurusList(list);

    // Sync to Supabase
    if (isSupabaseConfigured()) {
      try {
        const dbPayload = {
          nama: list[idx].nama,
          email: list[idx].email,
          no_wa: list[idx].noWa,
          tingkatan: list[idx].tingkatan,
          peran: list[idx].peran,
          jabatan: list[idx].jabatan,
          desa_id: list[idx].desaId,
          desa_nama: list[idx].desaNama,
          kelompok_id: list[idx].kelompokId,
          kelompok_nama: list[idx].kelompokNama,
          is_active: list[idx].isActive,
          updated_at: list[idx].updatedAt
        };
        if (list[idx].password) {
          dbPayload.password = list[idx].password; 
        }
        
        await upsertPengurusToSupabase(list[idx]);
      } catch (e) {
        console.error('Supabase updateCurrentProfile error:', e);
      }
    }
  }

  // Update session aktif di browser
  try {
    const rawSession = localStorage.getItem("ppg_user_session");
    if (rawSession) {
      const session = JSON.parse(rawSession);
      const updatedSession = {
        ...session,
        nama: profileData.nama ? profileData.nama.trim() : session.nama,
        email: profileData.email ? profileData.email.trim() : session.email,
        noWa: profileData.noWa ? profileData.noWa.trim() : session.noWa,
      };
      if (profileData.password) {
        updatedSession.password = profileData.password;
      }
      localStorage.setItem("ppg_user_session", JSON.stringify(updatedSession));
      return { success: true, data: updatedSession, message: "Profil Anda berhasil diperbarui!" };
    }
  } catch (e) {
    return { success: false, message: "Gagal menyimpan session profil." };
  }

  return { success: true, message: "Profil berhasil diperbarui!" };
}

// ═══════════════════════════════════════════════════════════════════════════
// PROGRAM KERJA TAHUNAN PPG SOLO SELATAN (DATA MASTER & CRUD)
// Struktur Kolom Resmi:
// NO > KEGIATAN > WAKTU > SASARAN/PESERTA > TUJUAN KEGIATAN > RINCIAN BIAYA > EST. BIAYA > TEMPAT PELAKSANAAN
// ═══════════════════════════════════════════════════════════════════════════

export const DEFAULT_PROKER_LIST = [
  // ── A. BIDANG BENDAHARA (Sesuai Format Pelaporan Resmi LPJ & RAB) ──
  {
    id: "proker-bnd-1",
    no: 1,
    kegiatan: "Membuat Administrasi Keluar Masuknya Dana Kegiatan PPG Daerah",
    waktu: "Tiap Bulan",
    sasaran: "Pengurus PPG Daerah",
    tujuan: "Ketertiban Administrasi Keuangan PPG",
    rincianBiaya: "-",
    estBiaya: 0,
    tempat: "Sekretariat PPG Solo Selatan",
    status: "done",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Bendahara",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Pembukuan kas masuk & keluar tercatat tertib setiap akhir bulan.",
    realisasiBiaya: 0,
    tglRealisasi: "2026-08-31"
  },
  {
    id: "proker-bnd-2",
    no: 2,
    kegiatan: "Membuat Rencana Anggaran Belanja Kegiatan PPG Bersama – sama Semua Bidang PPG",
    waktu: "Tiap Bulan",
    sasaran: "Seluruh Sie / Bidang PPG",
    tujuan: "Mengetahui Total Biaya yang dibutuhkan PPG selama 1 tahun",
    rincianBiaya: "-",
    estBiaya: 0,
    tempat: "Aula Gedung PPG",
    status: "planned",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Bendahara",
    semester: 1,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "Menunggu rekapitulasi usulan RAB dari 3 bidang lainnya.",
    realisasiBiaya: 0,
    tglRealisasi: null
  },
  {
    id: "proker-bnd-3",
    no: 3,
    kegiatan: "Mengontrol Penggunaan Semua Dana Kegiatan PPG",
    waktu: "Tiap Kegiatan/ tiap bulan",
    sasaran: "Sie / Bidang PPG",
    tujuan: "Laporan Pertanggungjawaban Keuangan Setiap Kegiatan PPG",
    rincianBiaya: "-",
    estBiaya: 0,
    tempat: "Daerah Solo Selatan",
    status: "ongoing",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Bendahara",
    semester: 1,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "Verifikasi nota & LPJ kegiatan berjalan secara bertahap.",
    realisasiBiaya: 0,
    tglRealisasi: null
  },
  {
    id: "proker-bnd-4",
    no: 4,
    kegiatan: "Konsumsi Musyawaroh Pleno PPG",
    waktu: "Tiap Bulan",
    sasaran: "Peserta Musyawarah PPG",
    tujuan: "Konsumsi Musyawarah PPG",
    rincianBiaya: "10 pertemuan x @ Rp. 500.000",
    estBiaya: 5000000,
    tempat: "Sampangan",
    status: "done",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Bendahara",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Konsumsi terlaksana 10x pertemuan musyawarah pleno lancar sesuai anggaran.",
    realisasiBiaya: 5000000,
    tglRealisasi: "2026-09-05"
  },
  {
    id: "proker-bnd-5",
    no: 5,
    kegiatan: "Konsumsi Buka Bersama",
    waktu: "Bulan Romadhon",
    sasaran: "Peserta Musyawarah PPG",
    tujuan: "Konsumsi acara buka bersama",
    rincianBiaya: "55 x 40.000",
    estBiaya: 2200000,
    tempat: "Gedung PPG Solo Selatan",
    status: "done",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Bendahara",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Realisasi peserta bertambah menjadi 66 porsi generus & pengurus (selisih Rp 440.000).",
    realisasiBiaya: 2640000,
    tglRealisasi: "2026-04-10"
  },
  {
    id: "proker-bnd-6",
    no: 6,
    kegiatan: "Pemberian Dana Rutin Tiap Pokja",
    waktu: "Tiap Bulan",
    sasaran: "Tiap Pokja",
    tujuan: "Dana Operasional di Tiap Pokja",
    rincianBiaya: "5 x Rp. 500.000 X 12 bln",
    estBiaya: 30000000,
    tempat: "5 Pokja Desa Se-Solo Selatan",
    status: "ongoing",
    targetWilayah: "Seluruh Wilayah (5 Desa)",
    penanggungJawab: "Bendahara",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Penyaluran dana rutin semester berjalan terealisasi penuh ke 5 pokja desa.",
    realisasiBiaya: 30000000,
    tglRealisasi: "2026-09-01"
  },

  // ── B. BIDANG KETUA & SEKRETARIS ──
  {
    id: "proker-1",
    no: 7,
    kegiatan: "Rapat Koordinasi & Evaluasi Pengurus Daerah",
    waktu: "Agustus 2026",
    sasaran: "Pengurus PPG Daerah & Koordinator 5 Desa",
    tujuan: "Penyelarasan target capaian kurikulum generus dan evaluasi kinerja pamong semester ganjil.",
    rincianBiaya: "Konsumsi (35 orang x Rp 30.000): Rp 1.050.000, Modul & Alat Tulis: Rp 450.000",
    estBiaya: 1500000,
    tempat: "Aula Gedung PPG Solo Selatan",
    status: "done",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Ketua",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Rakor terlaksana dihadiri 38 pengurus, efisiensi modul tercapai.",
    realisasiBiaya: 1450000,
    tglRealisasi: "2026-08-20"
  },

  // ── C. BIDANG KURIKULUM ──
  {
    id: "proker-2",
    no: 8,
    kegiatan: "Pendaftaran Generus Baru & Sinkronisasi Database",
    waktu: "Agustus – September 2026",
    sasaran: "Generus Baru (PAUD, SD, SMP, SMA) di 27 Kelompok",
    tujuan: "Pendataan tertib NIK, mutasi jenjang, dan penertiban nomor induk generus di seluruh 5 Desa.",
    rincianBiaya: "Cetak Formulir & Kartu Generus: Rp 1.800.000, Operasional IT & Server: Rp 700.000",
    estBiaya: 2500000,
    tempat: "27 Kelompok Se-Solo Selatan",
    status: "ongoing",
    targetWilayah: "Seluruh Wilayah (5 Desa)",
    penanggungJawab: "Kurikulum",
    semester: 1,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "Tahap sinkronisasi database sedang berjalan di 18 dari 27 kelompok.",
    realisasiBiaya: 1200000,
    tglRealisasi: null
  },

  // ── D. BIDANG TENAGA PENDIDIK ──
  {
    id: "proker-3",
    no: 9,
    kegiatan: "Pelatihan Digitalisasi Lembar Pembiasaan Caberawit",
    waktu: "Agustus – September 2026",
    sasaran: "Pamong Caberawit (PAUD & SD) & Wali Murid",
    tujuan: "Peningkatan keterampilan pamong dalam pemantauan sholat 5 waktu dan 29 karakter luhur usia dini.",
    rincianBiaya: "Konsumsi Pelatihan (50 orang): Rp 1.500.000, Banner & Panduan Buku Saku: Rp 800.000, Narasumber: Rp 700.000",
    estBiaya: 3000000,
    tempat: "Masjid Luhur Baluwarti (Desa Tengah)",
    status: "done",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Tenaga Pendidik",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Pelatihan sukses dengan kehadiran 54 pamong caberawit dari 5 desa.",
    realisasiBiaya: 3000000,
    tglRealisasi: "2026-09-02"
  },

  // ── E. BIDANG KEGIATAN MUDA MUDI & KEMANDIRIAN ──
  {
    id: "proker-4",
    no: 10,
    kegiatan: "Halaqah Akbar & Pembekalan Remaja Usia Mandiri",
    waktu: "September 2026",
    sasaran: "Remaja SMA & Usia Mandiri Se-Solo Selatan",
    tujuan: "Penguatan dalil-dalil kemandirian, adab pergaulan islami, dan kewirausahaan pemuda.",
    rincianBiaya: "Sewa Sound & Aula: Rp 2.000.000, Konsumsi Peserta (200 porsi): Rp 5.000.000, Pemateri & Doorprize: Rp 1.500.000",
    estBiaya: 8500000,
    tempat: "Gedung Pertemuan Solo Baru (Desa Selatan)",
    status: "upcoming",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Kegiatan Muda Mudi",
    semester: 1,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "Persiapan tempat & pemateri selesai, pelaksanaan minggu ketiga September.",
    realisasiBiaya: 0,
    tglRealisasi: null
  },

  // ── F. BIDANG BIMBINGAN KONSELING & KEPUTRIAN ──
  {
    id: "proker-5",
    no: 11,
    kegiatan: "Bimbingan Konseling & Sosialisasi Kelas Pra-Nikah",
    waktu: "Oktober 2026",
    sasaran: "Generus Usia Pra-Nikah & Orang Tua",
    tujuan: "Pembekalan komprehensif fikih munakahat, kesiapan mental, dan manajemen keluarga sakinah.",
    rincianBiaya: "Modul Pra-Nikah (100 eks): Rp 2.000.000, Konsumsi & Snack: Rp 2.500.000, Honorarium Konselor: Rp 1.500.000",
    estBiaya: 6000000,
    tempat: "Aula Baitul Makmur (Desa Barat)",
    status: "planned",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Bimbingan Konseling",
    semester: 1,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "",
    realisasiBiaya: 0,
    tglRealisasi: null
  },

  // ── G. BIDANG TAHFIDZ & SENI OLAHRAGA ──
  {
    id: "proker-6",
    no: 12,
    kegiatan: "Festival Tahfidz Qur'an & Seni Olahraga Generus",
    waktu: "November 2026",
    sasaran: "Caberawit & GP Reguler (PAUD s/d SMA)",
    tujuan: "Menumbuhkan motivasi hafalan Al-Qur'an, kesehatan jasmani, sportivitas, dan keakraban antar-desa.",
    rincianBiaya: "Piala & Hadiah Juara: Rp 3.500.000, Panggung & Tenda: Rp 3.000.000, Konsumsi Panitia & Juri: Rp 2.500.000, Medis & Logistik: Rp 1.000.000",
    estBiaya: 10000000,
    tempat: "Kompleks Olahraga Sekarpace (Desa Timur 2)",
    status: "planned",
    targetWilayah: "Seluruh Wilayah (5 Desa)",
    penanggungJawab: "Tahfidz",
    semester: 1,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "",
    realisasiBiaya: 0,
    tglRealisasi: null
  },

  // ── H. MUSYAWARAH AKHIR TAHUN ──
  {
    id: "proker-7",
    no: 13,
    kegiatan: "Musyawarah Evaluasi KBM Semester Ganjil & Rakor Akhir Tahun",
    waktu: "Desember 2026",
    sasaran: "Seluruh Pamong & Pengurus PPG 5 Desa",
    tujuan: "Rekapitulasi ketercapaian materi KBM, rekap presensi, dan pelaporan keuangan tahun berjalan.",
    rincianBiaya: "Laporan Cetak & Berkas: Rp 1.200.000, Konsumsi Rapat Akbar (80 orang): Rp 2.800.000",
    estBiaya: 4000000,
    tempat: "Gedung PPG Solo Selatan",
    status: "planned",
    targetWilayah: "Tingkat Daerah",
    penanggungJawab: "Sekretaris",
    semester: 1,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "",
    realisasiBiaya: 0,
    tglRealisasi: null,
    kategori: "PPG"
  }
];

export const DAFTAR_SUB_BIDANG_KMM = [
  'Umum',
  'Sekretaris',
  'Bendahara',
  'Keilmuan',
  'Kemandirian',
  'Keputrian',
  'Olahraga',
  'Kemahasiswaan',
  'Taman Media'
];

export const DEFAULT_KMM_PROKER_LIST = [
  {
    id: "proker-kmm-1",
    kategori: "KMM",
    subBidang: "Umum",
    penanggungJawab: "KMM - Umum",
    no: 1,
    kegiatan: "Konsolidasi & Rapat Koordinasi Rutin Pengurus KMM",
    waktu: "Februari – November 2026",
    sasaran: "Seluruh BPH & Koordinator Divisi KMM Solo Selatan",
    tujuan: "Penyelarasan target kerja berkala, monitoring program kerja tiap sub-bidang, dan konsolidasi pemuda.",
    rincianBiaya: "Konsumsi Rapat Pleno KMM (10 pertemuan x Rp 150.000): Rp 1.500.000",
    estBiaya: 1500000,
    tempat: "Gedung PPG Solo Selatan",
    status: "ongoing",
    targetWilayah: "Tingkat Daerah",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Rapat koordinasi terlaksana rutin setiap awal bulan berjalan tertib dan lancar.",
    realisasiBiaya: 1500000,
    tglRealisasi: "2026-03-01"
  },
  {
    id: "proker-kmm-2",
    kategori: "KMM",
    subBidang: "Sekretaris",
    penanggungJawab: "KMM - Sekretaris",
    no: 2,
    kegiatan: "Digitalisasi Database & Pemutakhiran Sensus Anggota KMM",
    waktu: "Maret – April 2026",
    sasaran: "Seluruh Generus Usia Muda-Mudi 5 Desa",
    tujuan: "Pendataan akurat profil pendidikan, keahlian, status pekerjaan, dan domisili seluruh generus muda-mudi.",
    rincianBiaya: "Formulir digital, server cloud, dan kuota pendataan: Rp 1.000.000",
    estBiaya: 1000000,
    tempat: "Sekretariat PPG Solo Selatan",
    status: "done",
    targetWilayah: "Seluruh Wilayah (5 Desa)",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Database 100% tersinkronisasi mencakup 350+ data generus muda-mudi.",
    realisasiBiaya: 950000,
    tglRealisasi: "2026-04-15"
  },
  {
    id: "proker-kmm-3",
    kategori: "KMM",
    subBidang: "Bendahara",
    penanggungJawab: "KMM - Bendahara",
    no: 3,
    kegiatan: "Tertib Pembukuan Kas & Sosialisasi Tabungan Mandiri Pemuda",
    waktu: "Mei 2026",
    sasaran: "Bendahara KMM Desa & Generus Usia Mandiri",
    tujuan: "Transparansi arus kas muda-mudi dan edukasi literasi keuangan syariah untuk persiapan mandiri.",
    rincianBiaya: "Buku kas digital & modul keuangan: Rp 800.000",
    estBiaya: 800000,
    tempat: "Aula Baitul Makmur (Desa Barat)",
    status: "done",
    targetWilayah: "Tingkat Daerah",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Laporan kas bulanan terbit tepat waktu dan SOP perbendaharaan berjalan rapi.",
    realisasiBiaya: 800000,
    tglRealisasi: "2026-05-20"
  },
  {
    id: "proker-kmm-4",
    kategori: "KMM",
    subBidang: "Keilmuan",
    penanggungJawab: "KMM - Keilmuan",
    no: 4,
    kegiatan: "Halaqah Penguatan Akidah & Kajian Kitabus Sholah Remaja",
    waktu: "Juni – Juli 2026",
    sasaran: "Remaja & Muda-Mudi Usia Mandiri",
    tujuan: "Memperdalam pemahaman dalil-dalil sholat, thoharoh, dan adab pergaulan islami benteng akhir zaman.",
    rincianBiaya: "Kitab materi, modul saku, dan narasumber: Rp 2.500.000",
    estBiaya: 2500000,
    tempat: "Masjid Luhur Baluwarti (Desa Tengah)",
    status: "done",
    targetWilayah: "Seluruh Wilayah (5 Desa)",
    semester: 1,
    realisasiStatus: "terlaksana",
    deskripsiRealisasi: "Dihadiri 180 peserta dengan antusiasme tanya-jawab tinggi.",
    realisasiBiaya: 2450000,
    tglRealisasi: "2026-07-10"
  },
  {
    id: "proker-kmm-5",
    kategori: "KMM",
    subBidang: "Kemandirian",
    penanggungJawab: "KMM - Kemandirian",
    no: 5,
    kegiatan: "Workshop Kewirausahaan & Expo Usaha Generus Mandiri",
    waktu: "Agustus 2026",
    sasaran: "Generus Usia Mandiri yang Merintis Usaha",
    tujuan: "Menciptakan ekosistem jejaring bisnis generus, pelatihan digital marketing, dan permodalan halal.",
    rincianBiaya: "Sewa booth bazar, konsumsi pelatihan, narasumber praktisi: Rp 4.000.000",
    estBiaya: 4000000,
    tempat: "Gedung Pertemuan Solo Baru (Desa Selatan)",
    status: "upcoming",
    targetWilayah: "Tingkat Daerah",
    semester: 2,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "Proposal dan kurasi produk wirausaha muda sedang berlangsung.",
    realisasiBiaya: 0,
    tglRealisasi: null
  },
  {
    id: "proker-kmm-6",
    kategori: "KMM",
    subBidang: "Keputrian",
    penanggungJawab: "KMM - Keputrian",
    no: 6,
    kegiatan: "Kelas Tata Boga & Keterampilan Pra-Nikah Keputrian",
    waktu: "September 2026",
    sasaran: "Muda-Mudi Putri & Calon Pengantin",
    tujuan: "Membekali generus putri dengan keahlian kuliner praktis, manajemen rumah tangga islami, dan parenting.",
    rincianBiaya: "Bahan praktik masak, sewa perlengkapan, modul resep: Rp 2.000.000",
    estBiaya: 2000000,
    tempat: "Dapur Utama Gedung PPG Solo Selatan",
    status: "planned",
    targetWilayah: "Tingkat Daerah",
    semester: 2,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "",
    realisasiBiaya: 0,
    tglRealisasi: null
  },
  {
    id: "proker-kmm-7",
    kategori: "KMM",
    subBidang: "Olahraga",
    penanggungJawab: "KMM - Olahraga",
    no: 7,
    kegiatan: "Turnamen Futsal & Badminton Kerukunan Muda-Mudi Daerah",
    waktu: "Oktober 2026",
    sasaran: "Kontingen Muda-Mudi 5 Desa",
    tujuan: "Menjalin kerukunan, kesehatan jasmani, jiwa sportivitas, dan kekompakan pemuda lintas kelompok.",
    rincianBiaya: "Sewa lapangan olahraga, wasit resmi, tropi & hadiah, tim medis: Rp 3.500.000",
    estBiaya: 3500000,
    tempat: "Kompleks Gelanggang Olahraga Solo Selatan",
    status: "planned",
    targetWilayah: "Seluruh Wilayah (5 Desa)",
    semester: 2,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "",
    realisasiBiaya: 0,
    tglRealisasi: null
  },
  {
    id: "proker-kmm-8",
    kategori: "KMM",
    subBidang: "Kemahasiswaan",
    penanggungJawab: "KMM - Kemahasiswaan",
    no: 8,
    kegiatan: "Forum Silaturahim & Bedah Karir Mahasiswa Solo Selatan",
    waktu: "November 2026",
    sasaran: "Mahasiswa Aktif & Calon Mahasiswa Baru",
    tujuan: "Pendampingan studi kampus, tips magang & beasiswa, serta penataan jam sambung di sela perkuliahan.",
    rincianBiaya: "Konsumsi sharing session, booklet direktori karir, cinderamata: Rp 2.200.000",
    estBiaya: 2200000,
    tempat: "Aula Sampangan (Desa Tengah)",
    status: "planned",
    targetWilayah: "Tingkat Daerah",
    semester: 2,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "",
    realisasiBiaya: 0,
    tglRealisasi: null
  },
  {
    id: "proker-kmm-9",
    kategori: "KMM",
    subBidang: "Taman Media",
    penanggungJawab: "KMM - Taman Media",
    no: 9,
    kegiatan: "Pelatihan Konten Kreatif, Videografi & Publikasi Syiar Positif",
    waktu: "Desember 2026",
    sasaran: "Tim Media Kreatif Muda-Mudi 5 Desa",
    tujuan: "Peningkatan kualitas dokumentasi kegiatan, pembuatan materi infografis KBM, dan dakwah digital santun.",
    rincianBiaya: "Peralatan lighting pendukung, lisensi aset multimedia, narasumber: Rp 1.800.000",
    estBiaya: 1800000,
    tempat: "Studio Multimedia PPG Solo Selatan",
    status: "planned",
    targetWilayah: "Tingkat Daerah",
    semester: 2,
    realisasiStatus: "belum_terlaksana",
    deskripsiRealisasi: "",
    realisasiBiaya: 0,
    tglRealisasi: null
  }
];

const PROKER_STORAGE_KEY = "ppg_program_kerja_v1";

export function getProkerList() {
  try {
    const raw = localStorage.getItem(PROKER_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    let parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [];
    }

    // Bersihkan mock dummy local proker KMM lama (hanya gunakan data nyata dari Supabase)
    const initialLen = parsed.length;
    parsed = parsed.filter(p => !String(p.id).startsWith('proker-kmm-'));
    let hasMigration = parsed.length !== initialLen;

    // Auto-migrasi data lokal agar memiliki field kategori & realisasi LPJ
    parsed = parsed.map(item => {
      let isChanged = false;
      let realisasiStatus = item.realisasiStatus;
      if (realisasiStatus === undefined) {
        realisasiStatus = item.status === 'done' ? 'terlaksana' : 'belum_terlaksana';
        isChanged = true;
      }
      let realisasiBiaya = item.realisasiBiaya;
      if (realisasiBiaya === undefined) {
        realisasiBiaya = item.status === 'done' ? (item.estBiaya || 0) : 0;
        isChanged = true;
      }
      let deskripsiRealisasi = item.deskripsiRealisasi;
      if (deskripsiRealisasi === undefined) {
        deskripsiRealisasi = '';
        isChanged = true;
      }
      let kategori = item.kategori;
      if (!kategori) {
        kategori = String(item.penanggungJawab || '').toUpperCase().startsWith('KMM') ? 'KMM' : 'PPG';
        isChanged = true;
      }
      let subBidang = item.subBidang;
      if (kategori === 'KMM' && !subBidang) {
        const pj = item.penanggungJawab || '';
        const match = DAFTAR_SUB_BIDANG_KMM.find(sb => pj.toLowerCase().includes(sb.toLowerCase()));
        subBidang = match || 'Umum';
        isChanged = true;
      }
      let isArchived = item.is_archived;
      if (isArchived === undefined) {
        isArchived = false;
        isChanged = true;
      }
      // Isi field tahun dari teks waktu bila belum ada & tahunnya eksplisit
      let tahun = item.tahun;
      if (!tahun) {
        const inferred = getProkerYear(item);
        if (String(inferred) !== String(new Date().getFullYear()) || /\b20\d\d\b/.test(String(item.waktu || ''))) {
          tahun = inferred;
          isChanged = true;
        }
      }

      if (isChanged) hasMigration = true;

      return {
        ...item,
        kategori,
        subBidang: subBidang || '',
        tahun: tahun || item.tahun || '',
        realisasiStatus,
        realisasiBiaya: Number(realisasiBiaya) || 0,
        deskripsiRealisasi,
        tglRealisasi: item.tglRealisasi || null,
        is_archived: isArchived
      };
    });

    // Auto-selesai: proker periode lampau (bertahun eksplisit) yang belum selesai
    const normalized = normalizeProkerByYear(parsed);
    if (normalized.changed) {
      parsed = normalized.list;
      hasMigration = true;
    }

    if (hasMigration) {
      localStorage.setItem(PROKER_STORAGE_KEY, JSON.stringify(parsed));
    }

    return parsed;
  } catch (e) {
    return [];
  }
}

export function saveProkerList(list) {
  localStorage.setItem(PROKER_STORAGE_KEY, JSON.stringify(list));
}

const PROKER_IMPORT_BATCH_KEY = "ppg_proker_import_batch_v1";

function makeProkerId() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch (e) { /* fallback di bawah */ }
  return `proker-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function addProker(data) {
  const list = getProkerList();
  const kategori = data.kategori === 'KMM' ? 'KMM' : 'PPG';
  const subBidang = data.subBidang || (kategori === 'KMM' ? 'Umum' : '');
  
  // Hitung nomor berikutnya khusus kategori ini agar independen
  const catList = list.filter(p => (p.kategori || 'PPG') === kategori);
  const nextNo = catList.length > 0 ? Math.max(...catList.map(p => p.no || 0)) + 1 : 1;

  let penanggungJawab = data.penanggungJawab;
  if (!penanggungJawab) {
    penanggungJawab = kategori === 'KMM' ? `KMM - ${subBidang}` : 'Pengurus PPG';
  }

  const newProker = {
    id: makeProkerId(),
    kategori,
    subBidang,
    no: data.no ? parseInt(data.no) : nextNo,
    kegiatan: data.kegiatan || "Kegiatan Baru",
    waktu: data.waktu || `Periode ${data.tahun || new Date().getFullYear()}`,
    tahun: data.tahun ? String(data.tahun) : getProkerYear({ waktu: data.waktu || '' }),
    sasaran: data.sasaran || "Semua Jenjang",
    tujuan: data.tujuan || "-",
    rincianBiaya: data.rincianBiaya || "-",
    estBiaya: typeof data.estBiaya === 'number' ? data.estBiaya : parseInt(String(data.estBiaya || '0').replace(/[^0-9]/g, '')) || 0,
    tempat: data.tempat || "Solo Selatan",
    status: data.status || "planned",
    targetWilayah: data.targetWilayah || "Tingkat Daerah",
    penanggungJawab,
    semester: data.semester ? parseInt(data.semester) : 1,
    realisasiStatus: data.realisasiStatus || (data.status === 'done' ? 'terlaksana' : 'belum_terlaksana'),
    deskripsiRealisasi: data.deskripsiRealisasi || "",
    realisasiBiaya: typeof data.realisasiBiaya === 'number' ? data.realisasiBiaya : parseInt(String(data.realisasiBiaya || '0').replace(/[^0-9]/g, '')) || 0,
    tglRealisasi: data.tglRealisasi || (data.realisasiStatus === 'terlaksana' ? new Date().toISOString().slice(0, 10) : null),
    createdAt: new Date().toISOString(),
    is_archived: false
  };

  list.push(newProker);
  saveProkerList(list);

  if (isSupabaseConfigured()) {
    upsertProkerToSupabase(newProker).catch(err => console.warn("Supabase addProker sync:", err));
  }

  return { success: true, data: newProker, message: `Program kerja "${newProker.kegiatan}" berhasil ditambahkan!` };
}

/**
 * Tambah banyak proker sekaligus (import wizard).
 * IDs ditambahkan ke batch yang sedang berjalan — potongan berikutnya
 * tidak menimpa potongan sebelumnya, sehingga undo menghapus seluruh import.
 */
export function addProkerBatch(items) {
  const list = Array.isArray(items) ? items : [];
  const ids = [];
  let failed = 0;
  list.forEach(item => {
    const res = addProker(item);
    if (res && res.success !== false && res.data && res.data.id) ids.push(res.data.id);
    else failed++;
  });
  if (ids.length > 0) {
    try {
      const prev = getLastProkerImportBatch();
      const merged = [...new Set([...(prev ? prev.ids : []), ...ids].map(String))];
      localStorage.setItem(PROKER_IMPORT_BATCH_KEY, JSON.stringify({
        ids: merged, at: new Date().toISOString(), count: merged.length
      }));
    } catch (e) { /* penyimpanan lokal penuh: undo tidak tersedia */ }
  }
  return { success: ids.length > 0, added: ids.length, failed, ids };
}

/** Mulai batch import baru. Dipanggil sebelum menyimpan data baru. */
export function resetProkerImportBatch() {
  try { localStorage.removeItem(PROKER_IMPORT_BATCH_KEY); } catch (e) { /* abaikan */ }
}

export function getLastProkerImportBatch() {
  try {
    const raw = localStorage.getItem(PROKER_IMPORT_BATCH_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && Array.isArray(parsed.ids) && parsed.ids.length ? parsed : null;
  } catch (e) {
    return null;
  }
}

/** Hapus banyak proker sekaligus (undo import). Menghapus juga di Supabase bila ada. */
export function deleteProkerBatch(ids) {
  const idSet = new Set((ids || []).map(String));
  if (!idSet.size) return { success: false, deleted: 0 };
  const list = getProkerList();
  const before = list.length;
  const remaining = list.filter(p => !idSet.has(String(p.id)));

  // Re-index nomor urut per kategori agar tidak lompat setelah hapus batch
  let catIndexPPG = 1;
  let catIndexKMM = 1;
  remaining.forEach(p => {
    const cat = p.kategori || 'PPG';
    if (cat === 'KMM') {
      p.no = catIndexKMM++;
    } else {
      p.no = catIndexPPG++;
    }
  });
  saveProkerList(remaining);
  if (isSupabaseConfigured()) {
    idSet.forEach(id => {
      deleteProkerFromSupabase(id).catch(err => console.warn("Supabase deleteProkerBatch:", err));
    });
  }
  const deleted = before - remaining.length;
  if (deleted > 0) {
    try {
      const batch = getLastProkerImportBatch();
      if (batch) {
        const left = batch.ids.filter(id => !idSet.has(String(id)));
        if (left.length) localStorage.setItem(PROKER_IMPORT_BATCH_KEY, JSON.stringify({ ...batch, ids: left, count: left.length }));
        else localStorage.removeItem(PROKER_IMPORT_BATCH_KEY);
      }
    } catch (e) { /* abaikan */ }
  }
  return { success: deleted > 0, deleted };
}

export function updateProker(id, updateData) {
  const list = getProkerList();
  const idx = list.findIndex(p => p.id === id);
  if (idx === -1) return { success: false, message: "Data program kerja tidak ditemukan." };

  const parsedBiaya = updateData.estBiaya !== undefined 
    ? (typeof updateData.estBiaya === 'number' ? updateData.estBiaya : parseInt(String(updateData.estBiaya).replace(/[^0-9]/g, '')) || 0)
    : list[idx].estBiaya;

  const parsedRealisasiBiaya = updateData.realisasiBiaya !== undefined
    ? (typeof updateData.realisasiBiaya === 'number' ? updateData.realisasiBiaya : parseInt(String(updateData.realisasiBiaya).replace(/[^0-9]/g, '')) || 0)
    : (list[idx].realisasiBiaya || 0);

  const kategori = updateData.kategori !== undefined ? updateData.kategori : (list[idx].kategori || 'PPG');
  const subBidang = updateData.subBidang !== undefined ? updateData.subBidang : (list[idx].subBidang || '');

  list[idx] = {
    ...list[idx],
    kategori,
    subBidang,
    no: updateData.no !== undefined ? parseInt(updateData.no) : list[idx].no,
    kegiatan: updateData.kegiatan || list[idx].kegiatan,
    waktu: updateData.waktu || list[idx].waktu,
    sasaran: updateData.sasaran || list[idx].sasaran,
    tujuan: updateData.tujuan || list[idx].tujuan,
    rincianBiaya: updateData.rincianBiaya || list[idx].rincianBiaya,
    estBiaya: parsedBiaya,
    tempat: updateData.tempat || list[idx].tempat,
    status: updateData.status || list[idx].status,
    targetWilayah: updateData.targetWilayah || list[idx].targetWilayah,
    penanggungJawab: updateData.penanggungJawab || list[idx].penanggungJawab,
    tahun: updateData.tahun !== undefined && updateData.tahun !== '' ? String(updateData.tahun) : (list[idx].tahun || getProkerYear({ waktu: updateData.waktu || list[idx].waktu })),
    // Tahun kini/ Depan → cabut pengecualian arsip; tahun lampau → pertahankan
    archiveExempt: (() => {
      const y = parseInt(updateData.tahun !== undefined && updateData.tahun !== '' ? updateData.tahun : (list[idx].tahun || getProkerYear({ waktu: updateData.waktu || list[idx].waktu })), 10);
      return y && y < new Date().getFullYear() ? Boolean(list[idx].archiveExempt) : false;
    })(),
    semester: updateData.semester ? parseInt(updateData.semester) : list[idx].semester,
    realisasiStatus: updateData.realisasiStatus !== undefined ? updateData.realisasiStatus : (list[idx].realisasiStatus || 'belum_terlaksana'),
    deskripsiRealisasi: updateData.deskripsiRealisasi !== undefined ? updateData.deskripsiRealisasi : (list[idx].deskripsiRealisasi || ''),
    realisasiBiaya: parsedRealisasiBiaya,
    tglRealisasi: updateData.tglRealisasi !== undefined ? updateData.tglRealisasi : (list[idx].tglRealisasi || null),
    updatedAt: new Date().toISOString()
  };

  saveProkerList(list);

  if (isSupabaseConfigured()) {
    upsertProkerToSupabase(list[idx]).catch(err => console.warn("Supabase updateProker sync:", err));
  }

  return { success: true, data: list[idx], message: `Program kerja "${list[idx].kegiatan}" berhasil diperbarui!` };
}

/**
 * Duplikat proker ke tahun berikutnya (opsi C: rutin/event tiap tahun tersendiri).
 * Realisasi dikosongkan, status 'planned', tahun di teks waktu diganti ke tahun tujuan.
 */
export function duplicateProkerToYear(id, targetYear) {
  const list = getProkerList();
  const src = list.find(p => p.id === id);
  if (!src) return { success: false, message: "Data program kerja tidak ditemukan." };
  const year = parseInt(targetYear, 10) || getDuplicateTargetYear(src);
  const srcYear = getProkerYear(src);
  let waktu = src.waktu || '';
  if (srcYear && String(year) !== String(srcYear)) {
    waktu = waktu.split(String(srcYear)).join(String(year));
  }
  return addProker({
    ...src,
    id: undefined,
    no: undefined,
    waktu,
    tahun: String(year),
    status: 'planned',
    realisasiStatus: 'belum_terlaksana',
    deskripsiRealisasi: '',
    realisasiBiaya: 0,
    tglRealisasi: null,
    is_archived: false,
    archived_at: null,
    archiveExempt: false
  });
}

export function updateRealisasiProker(id, realisasiData) {
  const list = getProkerList();
  const idx = list.findIndex(p => p.id === id);
  if (idx === -1) return { success: false, message: "Data program kerja tidak ditemukan." };

  const parsedRealisasiBiaya = realisasiData.realisasiBiaya !== undefined
    ? (typeof realisasiData.realisasiBiaya === 'number' ? realisasiData.realisasiBiaya : parseInt(String(realisasiData.realisasiBiaya).replace(/[^0-9]/g, '')) || 0)
    : (list[idx].realisasiBiaya || 0);

  const statusRealisasi = realisasiData.realisasiStatus || list[idx].realisasiStatus || 'terlaksana';

  list[idx] = {
    ...list[idx],
    realisasiStatus: statusRealisasi,
    deskripsiRealisasi: realisasiData.deskripsiRealisasi !== undefined ? realisasiData.deskripsiRealisasi : (list[idx].deskripsiRealisasi || ''),
    realisasiBiaya: parsedRealisasiBiaya,
    tglRealisasi: realisasiData.tglRealisasi || (statusRealisasi === 'terlaksana' ? new Date().toISOString().slice(0, 10) : null),
    status: statusRealisasi === 'terlaksana' ? 'done' : list[idx].status,
    updatedAt: new Date().toISOString()
  };

  saveProkerList(list);

  if (isSupabaseConfigured()) {
    upsertProkerToSupabase(list[idx]).catch(err => console.warn("Supabase updateRealisasiProker sync:", err));
  }

  return { success: true, data: list[idx], message: `Laporan realisasi "${list[idx].kegiatan}" berhasil disimpan!` };
}

export function archiveProker(id) {
  const list = getProkerList();
  const idx = list.findIndex(p => p.id === id);
  if (idx === -1) return { success: false, message: "Data program kerja tidak ditemukan." };

  list[idx] = {
    ...list[idx],
    is_archived: true,
    archived_at: new Date().toISOString(),
    archiveExempt: false
  };

  saveProkerList(list);

  if (isSupabaseConfigured()) {
    upsertProkerToSupabase(list[idx]).catch(err => console.warn("Supabase archiveProker sync:", err));
  }

  return { success: true, data: list[idx], message: `Program kerja "${list[idx].kegiatan}" diarsipkan.` };
}

export function restoreProker(id) {
  const list = getProkerList();
  const idx = list.findIndex(p => p.id === id);
  if (idx === -1) return { success: false, message: "Data program kerja tidak ditemukan." };

  list[idx] = {
    ...list[idx],
    is_archived: false,
    archived_at: null,
    // Dikembalikan manual: jangan di-auto-arsip ulang oleh normalisasi tahun
    archiveExempt: true
  };

  saveProkerList(list);

  if (isSupabaseConfigured()) {
    upsertProkerToSupabase(list[idx]).catch(err => console.warn("Supabase restoreProker sync:", err));
  }

  return { success: true, data: list[idx], message: `Program kerja "${list[idx].kegiatan}" dikembalikan dari arsip.` };
}

export function deleteProker(id) {
  let list = getProkerList();
  const item = list.find(p => p.id === id);
  if (!item) return { success: false, message: "Data program kerja tidak ditemukan." };

  const targetCategory = item.kategori || 'PPG';
  list = list.filter(p => p.id !== id);
  
  // Re-index nomor urut hanya untuk kategori terkait (independen)
  let catIndex = 1;
  list.forEach(p => {
    if ((p.kategori || 'PPG') === targetCategory) {
      p.no = catIndex++;
    }
  });
  saveProkerList(list);

  if (isSupabaseConfigured()) {
    deleteProkerFromSupabase(id).catch(err => console.warn("Supabase deleteProker sync:", err));
  }

  return { success: true, message: `Program kerja "${item.kegiatan}" berhasil dihapus.` };
}

export function getProkerStats(filterKategori = 'ALL', options = {}) {
  const { tahun = 'all', includeArchived = true, onlyArchived = false } = options || {};
  let list = getProkerList();
  if (tahun !== 'all') {
    list = list.filter(p => getProkerYear(p) === String(tahun));
  }
  if (onlyArchived) {
    list = list.filter(p => p.is_archived);
  } else if (!includeArchived) {
    list = list.filter(p => !p.is_archived);
  }
  
  const ppgList = list.filter(p => (p.kategori || 'PPG') === 'PPG');
  const kmmList = list.filter(p => p.kategori === 'KMM');

  const ppgAnggaran = ppgList.reduce((acc, p) => acc + (p.estBiaya || 0), 0);
  const ppgRealisasi = ppgList.reduce((acc, p) => acc + (p.realisasiBiaya || 0), 0);
  const kmmAnggaran = kmmList.reduce((acc, p) => acc + (p.estBiaya || 0), 0);
  const kmmRealisasi = kmmList.reduce((acc, p) => acc + (p.realisasiBiaya || 0), 0);

  // Roll-Up: Total Anggaran Konsolidasi
  const consolidatedAnggaran = ppgAnggaran + kmmAnggaran;
  const consolidatedRealisasi = ppgRealisasi + kmmRealisasi;

  let targetList;
  let targetAnggaran;
  let targetRealisasi;

  if (filterKategori === 'KMM') {
    targetList = kmmList;
    targetAnggaran = kmmAnggaran;
    targetRealisasi = kmmRealisasi;
  } else if (filterKategori === 'PPG') {
    targetList = ppgList;
    // Roll-up konsolidasi untuk dashboard PPG sesuai kesepakatan
    targetAnggaran = consolidatedAnggaran;
    targetRealisasi = consolidatedRealisasi;
  } else {
    targetList = list;
    targetAnggaran = consolidatedAnggaran;
    targetRealisasi = consolidatedRealisasi;
  }

  const total = targetList.length;
  const effOf = (p) => getEffectiveProkerStatus(p);
  const ongoing = targetList.filter(p => effOf(p) === 'ongoing').length;
  const done = targetList.filter(p => effOf(p) === 'done').length;
  const upcoming = targetList.filter(p => effOf(p) === 'upcoming').length;
  const planned = targetList.filter(p => effOf(p) === 'planned').length;

  const totalTerlaksana = targetList.filter(p => p.realisasiStatus === 'terlaksana').length;
  const totalBelumTerlaksana = targetList.filter(p => p.realisasiStatus === 'belum_terlaksana').length;
  const persenRealisasiDana = targetAnggaran > 0 ? parseFloat(((targetRealisasi / targetAnggaran) * 100).toFixed(1)) : 0;
  // Sisa Anggaran (Pagu - Realisasi). Positif = Sisa / Hemat / Efisiensi; Negatif = Over Budget / Melebihi RAB
  const selisihDana = targetAnggaran - targetRealisasi;
  const sisaAnggaran = selisihDana;
  const isOverBudget = targetRealisasi > targetAnggaran;

  // Baseline Anggaran Tahun Sebelumnya (Tahun 2025: Rp 30.000.000)
  const anggaranTahunLalu = 30000000;
  const diffAnggaran = targetAnggaran - anggaranTahunLalu;
  const percentGrowth = anggaranTahunLalu > 0 ? parseFloat(((diffAnggaran / anggaranTahunLalu) * 100).toFixed(1)) : 0;

  return {
    total,
    totalAnggaran: targetAnggaran,
    totalRealisasiDana: targetRealisasi,
    totalTerlaksana,
    totalBelumTerlaksana,
    persenRealisasiDana,
    selisihDana,
    sisaAnggaran,
    isOverBudget,
    ongoing,
    done,
    upcoming,
    planned,
    anggaranTahunLalu,
    percentGrowth,
    ppgListCount: ppgList.length,
    kmmListCount: kmmList.length,
    ppgAnggaran,
    ppgRealisasi,
    kmmAnggaran,
    kmmRealisasi
  };
}

/* ═══════════════════════════════════════════════════════════════
   MOCK DATA: SISWA (GENERUS)
   ═══════════════════════════════════════════════════════════════ */
export const MOCK_SISWA = [
  { id: "s-001", nis: "1001", nama_lengkap: "Tazkia Zhavia Mehrunissa Randika", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2018-05-10", kategori_usia: "caberawit", jenjang_kelas: "TK B", desa_id: "desa-selatan", kelompok_id: "kel-solo-baru", desa_nama: "Selatan", kelompok_nama: "Solo Baru", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-002", nis: "1002", nama_lengkap: "Satriya Yusuf Abdillah", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2017-03-12", kategori_usia: "caberawit", jenjang_kelas: "1 SD", desa_id: "desa-selatan", kelompok_id: "kel-solo-baru", desa_nama: "Selatan", kelompok_nama: "Solo Baru", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-003", nis: "1003", nama_lengkap: "Almeer ibrahim Fathurohim", jenis_kelamin: "L", tempat_lahir: "Sukoharjo", tanggal_lahir: "2016-08-20", kategori_usia: "caberawit", jenjang_kelas: "2 SD", desa_id: "desa-selatan", kelompok_id: "kel-solo-baru", desa_nama: "Selatan", kelompok_nama: "Solo Baru", no_hp: "-", domisili: "Pendatang", status_sambung: "Sambung" },
  { id: "s-004", nis: "1004", nama_lengkap: "Mahira Hasna Nur Susilo", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2016-11-05", kategori_usia: "caberawit", jenjang_kelas: "2 SD", desa_id: "desa-selatan", kelompok_id: "kel-solo-baru", desa_nama: "Selatan", kelompok_nama: "Solo Baru", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-005", nis: "1005", nama_lengkap: "FIDELA", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2019-02-15", kategori_usia: "caberawit", jenjang_kelas: "PAUD", desa_id: "desa-barat", kelompok_id: "kel-sondakan", desa_nama: "Barat", kelompok_nama: "Sondakan", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-006", nis: "1006", nama_lengkap: "KEN FATKHU AL HASANIY", jenis_kelamin: "L", tempat_lahir: "Klaten", tanggal_lahir: "2018-07-22", kategori_usia: "caberawit", jenjang_kelas: "TK A", desa_id: "desa-barat", kelompok_id: "kel-sondakan", desa_nama: "Barat", kelompok_nama: "Sondakan", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-007", nis: "1007", nama_lengkap: "FAID FI'LULKHOIR ATHOYYAR", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2018-09-30", kategori_usia: "caberawit", jenjang_kelas: "TK A", desa_id: "desa-barat", kelompok_id: "kel-sondakan", desa_nama: "Barat", kelompok_nama: "Sondakan", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-008", nis: "1008", nama_lengkap: "Budi Santoso", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2010-04-10", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-tengah", kelompok_id: "kel-semanggi", desa_nama: "Tengah", kelompok_nama: "Semanggi", no_hp: "081234567890", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-009", nis: "1009", nama_lengkap: "Siti Aminah", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2005-12-01", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-winong", desa_nama: "Timur 1", kelompok_nama: "Winong", no_hp: "085612341234", domisili: "Pendatang", status_sambung: "Sambung" },

  // ── Generus Kelompok Gunung Wijil 1 (Desa Timur 1) - Sesuai Dokumen Resmi PDF ──
  { id: "s-gw-01", nis: "2001", nama_lengkap: "Alfian Vega Mabrurie", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2004-03-15", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334401", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-02", nis: "2002", nama_lengkap: "Aris Abdi Rohman Aulia", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2003-07-22", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334402", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-03", nis: "2003", nama_lengkap: "Ichwanudin Syaifullah", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2002-11-10", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334403", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-04", nis: "2004", nama_lengkap: "Ilham Adi Yusuf", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2004-05-18", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334404", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-05", nis: "2005", nama_lengkap: "Irfansyah Nur Alfi Nugroho", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2005-01-30", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334405", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-06", nis: "2006", nama_lengkap: "Mochammad Arif Indra Permana", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2003-09-14", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334406", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-07", nis: "2007", nama_lengkap: "Muhammad Hadi Salam", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2004-12-05", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334407", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-08", nis: "2008", nama_lengkap: "Muhammad Ikhwan N F", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2003-04-19", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334408", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-09", nis: "2009", nama_lengkap: "Awan Fadhli Ramadhan", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2005-10-08", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334409", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-10", nis: "2010", nama_lengkap: "Wildan Candra Ahyari", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2004-08-25", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334410", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-11", nis: "2011", nama_lengkap: "Elsan Dave Julian", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2003-02-17", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334411", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-12", nis: "2012", nama_lengkap: "Khusnan Wildan Kholid", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2002-06-11", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334412", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-13", nis: "2013", nama_lengkap: "Rino Maulana Abdansyah", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2008-03-20", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334413", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-14", nis: "2014", nama_lengkap: "Roihan Ihsan Jaya", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2008-09-12", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334414", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-15", nis: "2015", nama_lengkap: "Fuad Arif", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2009-01-15", kategori_usia: "gp_reguler", jenjang_kelas: "1 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334415", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-16", nis: "2016", nama_lengkap: "Alfan", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2007-11-28", kategori_usia: "gp_reguler", jenjang_kelas: "3 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334416", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-17", nis: "2017", nama_lengkap: "Angger Pangestu Ihsan Jaya", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2009-04-03", kategori_usia: "gp_reguler", jenjang_kelas: "1 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334417", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-18", nis: "2018", nama_lengkap: "Allan Ridhowi", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2011-02-14", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334418", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-19", nis: "2019", nama_lengkap: "Achmad Nirwan mutaqin lubis", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2012-08-09", kategori_usia: "gp_reguler", jenjang_kelas: "1 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334419", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-20", nis: "2020", nama_lengkap: "Alfido Dafa Arfansyah (FIDO)", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2011-06-16", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334420", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-21", nis: "2021", nama_lengkap: "Alfiko Dafa Arfansyah (FIKO)", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2011-06-16", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334421", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-22", nis: "2022", nama_lengkap: "Arifan Tsiqoh Adimstya aji", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2010-10-21", kategori_usia: "gp_reguler", jenjang_kelas: "3 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334422", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-23", nis: "2023", nama_lengkap: "Arsyavin Ega Pratama", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2012-03-04", kategori_usia: "gp_reguler", jenjang_kelas: "1 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334423", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-24", nis: "2024", nama_lengkap: "Cheisa Fadhil F", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2011-12-18", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334424", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-25", nis: "2025", nama_lengkap: "Fachri Baruna", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2010-07-29", kategori_usia: "gp_reguler", jenjang_kelas: "3 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334425", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-26", nis: "2026", nama_lengkap: "Jifan Tristian Figo Orlando", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2012-05-11", kategori_usia: "gp_reguler", jenjang_kelas: "1 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334426", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-27", nis: "2027", nama_lengkap: "Kaka Rizqy Ramadhan A", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2011-09-02", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334427", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-28", nis: "2028", nama_lengkap: "Relza Fadlika Maulana Putra", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2010-01-23", kategori_usia: "gp_reguler", jenjang_kelas: "3 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334428", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-29", nis: "2029", nama_lengkap: "Revi Maulana Adi P", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2011-04-07", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334429", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-30", nis: "2030", nama_lengkap: "Muhammad Fajrun", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2001-11-30", kategori_usia: "remaja", jenjang_kelas: "Kelas Remaja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334430", domisili: "Pribumi", status_sambung: "Sambung" },

  // Generus Caberawit Gunung Wijil 1
  { id: "s-gw-cb-01", nis: "2031", nama_lengkap: "Bilal Al-Fatih", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2018-02-10", kategori_usia: "caberawit", jenjang_kelas: "TK B", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-cb-02", nis: "2032", nama_lengkap: "Fathimah Azzahra", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2017-06-15", kategori_usia: "caberawit", jenjang_kelas: "1 SD", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-cb-03", nis: "2033", nama_lengkap: "Kenzi Radhitya", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2016-09-18", kategori_usia: "caberawit", jenjang_kelas: "2 SD", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-cb-04", nis: "2034", nama_lengkap: "Nafisa Khairunisa", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2015-12-04", kategori_usia: "caberawit", jenjang_kelas: "3 SD", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-cb-05", nis: "2035", nama_lengkap: "Ziyad Muhammad", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2014-04-12", kategori_usia: "caberawit", jenjang_kelas: "4 SD", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "-", domisili: "Pribumi", status_sambung: "Sambung" },

  // Generus Remaja & GP Putri Gunung Wijil 1
  { id: "s-gw-pi-01", nis: "2041", nama_lengkap: "Annisa Nurul Aini", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2004-04-12", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334441", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-pi-02", nis: "2042", nama_lengkap: "Dhiya Ulhaq Safitri", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2003-08-20", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334442", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-pi-03", nis: "2043", nama_lengkap: "Haniifah Putri Rahmadhani", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2007-10-15", kategori_usia: "gp_reguler", jenjang_kelas: "3 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334443", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-pi-04", nis: "2044", nama_lengkap: "Zahra Nabila Firdaus", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2008-05-18", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334444", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-pi-05", nis: "2045", nama_lengkap: "Salma Khoirunnisa", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2009-02-27", kategori_usia: "gp_reguler", jenjang_kelas: "1 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334445", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-pi-06", nis: "2046", nama_lengkap: "Aisyah Humaira Azzahra", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2010-09-14", kategori_usia: "gp_reguler", jenjang_kelas: "3 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334446", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-pi-07", nis: "2047", nama_lengkap: "Naila Syarafina", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2011-03-08", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334447", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-gw-pi-08", nis: "2048", nama_lengkap: "Naura Dania Qanita", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2012-07-21", kategori_usia: "gp_reguler", jenjang_kelas: "1 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-gunung-wijil-1", desa_nama: "Timur 1", kelompok_nama: "Gunung Wijil 1", no_hp: "08122334448", domisili: "Pribumi", status_sambung: "Sambung" },

  // Generus Kelompok Winong (Desa Timur 1)
  { id: "s-wn-01", nis: "2051", nama_lengkap: "Ahmad Fauzi", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2003-05-10", kategori_usia: "remaja", jenjang_kelas: "Mahasiswa", desa_id: "desa-timur-1", kelompok_id: "kel-winong", desa_nama: "Timur 1", kelompok_nama: "Winong", no_hp: "08122334451", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-wn-02", nis: "2052", nama_lengkap: "Bagas Pratama", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2008-01-14", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-winong", desa_nama: "Timur 1", kelompok_nama: "Winong", no_hp: "08122334452", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-wn-03", nis: "2053", nama_lengkap: "Danang Setiawan", jenis_kelamin: "L", tempat_lahir: "Solo", tanggal_lahir: "2011-06-19", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", desa_id: "desa-timur-1", kelompok_id: "kel-winong", desa_nama: "Timur 1", kelompok_nama: "Winong", no_hp: "08122334453", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-wn-04", nis: "2054", nama_lengkap: "Dewi Safitri", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2004-11-22", kategori_usia: "remaja", jenjang_kelas: "Bekerja", desa_id: "desa-timur-1", kelompok_id: "kel-winong", desa_nama: "Timur 1", kelompok_nama: "Winong", no_hp: "08122334454", domisili: "Pribumi", status_sambung: "Sambung" },
  { id: "s-wn-05", nis: "2055", nama_lengkap: "Lestari Nur Indah", jenis_kelamin: "P", tempat_lahir: "Solo", tanggal_lahir: "2008-08-05", kategori_usia: "gp_reguler", jenjang_kelas: "2 SMA", desa_id: "desa-timur-1", kelompok_id: "kel-winong", desa_nama: "Timur 1", kelompok_nama: "Winong", no_hp: "08122334455", domisili: "Pribumi", status_sambung: "Sambung" },
];

/* ═══════════════════════════════════════════════════════════════
   MOCK DATA: EVENT PEMBIASAAN
   ═══════════════════════════════════════════════════════════════ */
export const MOCK_EVENT_PEMBIASAAN = [
  {
    id: "evt-001",
    judul_periode: "Periode Mei 2026",
    status: "selesai",
    habits: [
      "Tertib & Tenang Saat Pengajian",
      "Membaca PR no. 3",
      "Mencuci Piring",
      "Menjaga Adab Dalam Kamar Mandi"
    ],
    habit_max: [30, 30, 10, 10],
    created_at: "2026-05-01T00:00:00Z"
  },
  {
    id: "evt-002",
    judul_periode: "Periode Juni 2026",
    status: "berjalan",
    habits: [
      "Tertib & Tenang Saat Pengajian",
      "Membaca PR no. 3",
      "Mencuci Piring",
      "Menjaga Adab Dalam Kamar Mandi"
    ],
    habit_max: [30, 30, 10, 10],
    created_at: "2026-06-01T00:00:00Z"
  }
];

export const MOCK_NILAI_PEMBIASAAN = [
  // Data Event 001 (Mei) - Solo Baru (Skala: Penting max 30, Additional max 10)
  { event_id: "evt-001", siswa_id: "s-001", nilai: [26, 28, 9, 8] },
  { event_id: "evt-001", siswa_id: "s-002", nilai: [27, 25, 10, 9] },
  { event_id: "evt-001", siswa_id: "s-003", nilai: [24, 24, 8, 8] },
  { event_id: "evt-001", siswa_id: "s-004", nilai: [30, 30, 10, 10] },
  
  // Data Event 002 (Juni) - Sondakan (sebagian sudah dinilai)
  { event_id: "evt-002", siswa_id: "s-005", nilai: [28, 27, 9, 9] }, // Fidela
  { event_id: "evt-002", siswa_id: "s-006", nilai: [16, 8, 6, 7] },  // Ken
  { event_id: "evt-002", siswa_id: "s-007", nilai: [2, 0, 2, 8] },   // Faid
];

/* ═══════════════════════════════════════════════════════════════
   SISWA (GENERUS) CRUD FUNCTIONS
   ═══════════════════════════════════════════════════════════════ */
const SISWA_STORAGE_KEY = "ppg_siswa_v1";
const SISWA_IMPORT_BATCH_KEY = "ppg_siswa_import_batch_v1";

export function getSiswaList() {
  try {
    const raw = localStorage.getItem(SISWA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [];
    return parsed;
  } catch (e) {
    return [];
  }
}

export function saveSiswaList(list) {
  localStorage.setItem(SISWA_STORAGE_KEY, JSON.stringify(list));
}

function buildSiswaRecord(data, id) {
  const payload = { ...data };

  // ALGORITMA KATEGORI REMAJA
  // 1. Berdasarkan keadaan (Mahasiswa, Bekerja, Lainnya)
  // 2. Berdasarkan umur: 19-22 (Pra-Nikah), > 22 (Remaja)
  if (payload.kategori_usia === "remaja" && payload.tanggal_lahir) {
    const birthDate = new Date(payload.tanggal_lahir);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }

    if (!["Mahasiswa", "Bekerja", "Lainnya"].includes(payload.jenjang_kelas)) {
      if (age > 22) {
        payload.jenjang_kelas = "Kelas Remaja";
      } else {
        payload.jenjang_kelas = "Pra-Nikah";
      }
    }
  }

  return {
    id,
    nik: payload.nik || "-",
    nis: payload.nis || "-",
    nama_lengkap: payload.nama_lengkap,
    jenis_kelamin: payload.jenis_kelamin || "L",
    tempat_lahir: payload.tempat_lahir || "-",
    tanggal_lahir: payload.tanggal_lahir,
    kategori_usia: payload.kategori_usia || "caberawit",
    jenjang_kelas: payload.jenjang_kelas,
    desa_id: payload.desa_id,
    kelompok_id: payload.kelompok_id,
    desa_nama: payload.desa_nama,
    kelompok_nama: payload.kelompok_nama,
    no_hp: payload.no_hp || "-",
    domisili: payload.domisili || "Pribumi",
    status_sambung: payload.status_sambung || "Sambung",
    created_at: new Date().toISOString()
  };
}

export function addSiswa(data) {
  const list = getSiswaList();
  const newSiswa = buildSiswaRecord(data, `siswa-${Date.now()}`);
  list.push(newSiswa);
  saveSiswaList(list);

  // Background Auto-Sync ke Supabase Cloud (jika terkonfigurasi)
  if (isSupabaseConfigured()) {
    upsertSiswaToSupabase(newSiswa).then(res => {
      if (res.success && res.data && res.data[0] && res.data[0].id) {
        // Perbarui ID lokal jika Supabase menghasilkan UUID baru
        const currentList = getSiswaList();
        const idx = currentList.findIndex(s => s.id === newSiswa.id);
        if (idx !== -1) {
          currentList[idx].id = res.data[0].id;
          saveSiswaList(currentList);
        }
      }
    }).catch(err => console.warn("Background auto-sync addSiswa failed:", err));
  }

  return { success: true, data: newSiswa, message: "Data Generus berhasil ditambahkan!" };
}

export function updateSiswa(id, data) {
  const list = getSiswaList();
  const idx = list.findIndex(s => s.id === id);
  if (idx === -1) return { success: false, message: "Data tidak ditemukan." };
  
  // ALGORITMA KATEGORI REMAJA
  if (data.kategori_usia === "remaja" && data.tanggal_lahir) {
    const birthDate = new Date(data.tanggal_lahir);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    
    if (!["Mahasiswa", "Bekerja", "Lainnya"].includes(data.jenjang_kelas)) {
      if (age > 22) {
        data.jenjang_kelas = "Kelas Remaja";
      } else {
        data.jenjang_kelas = "Pra-Nikah";
      }
    }
  }

  list[idx] = { ...list[idx], ...data, updated_at: new Date().toISOString() };
  saveSiswaList(list);

  // Background Auto-Sync ke Supabase Cloud
  if (isSupabaseConfigured()) {
    upsertSiswaToSupabase(list[idx]).catch(err => console.warn("Background auto-sync updateSiswa failed:", err));
  }

  return { success: true, data: list[idx], message: "Data Generus berhasil diperbarui!" };
}

export function deleteSiswa(id) {
  let list = getSiswaList();
  const item = list.find(s => s.id === id);
  if (!item) return { success: false, message: "Data tidak ditemukan." };
  list = list.filter(s => s.id !== id);
  saveSiswaList(list);

  // Background Auto-Sync ke Supabase Cloud
  if (isSupabaseConfigured()) {
    deleteSiswaFromSupabase(id).catch(err => console.warn("Background auto-sync deleteSiswa failed:", err));
  }

  return { success: true, message: `Data "${item.nama_lengkap}" berhasil dihapus.` };
}

/* ── Batch Import Siswa: satu tulis per chunk + undo baris baru ── */
function makeSiswaImportId(idx) {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `siswa-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`;
}

function mergeSiswaImportBatch(ids) {
  if (!ids.length) return;
  try {
    const prev = getLastSiswaImportBatch();
    const merged = [...new Set([...(prev ? prev.ids : []), ...ids].map(String))];
    localStorage.setItem(SISWA_IMPORT_BATCH_KEY, JSON.stringify({
      ids: merged, at: new Date().toISOString(), count: merged.length
    }));
  } catch (e) { /* penyimpanan lokal penuh: undo tidak tersedia */ }
}

/** Mulai batch import baru. Dipanggil sebelum chunk pertama. */
export function resetSiswaImportBatch() {
  try { localStorage.removeItem(SISWA_IMPORT_BATCH_KEY); } catch (e) { /* abaikan */ }
}

export function getLastSiswaImportBatch() {
  try {
    const raw = localStorage.getItem(SISWA_IMPORT_BATCH_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && Array.isArray(parsed.ids) && parsed.ids.length ? parsed : null;
  } catch (e) {
    return null;
  }
}

/**
 * Tambah banyak siswa sekaligus (import wizard, per chunk).
 * Satu kali tulis localStorage per chunk; upsert Supabase satu request per chunk.
 * ID UUID dibuat di klien bila tersedia agar hasil upsert selalu tercocokkan.
 */
export async function addSiswaBatch(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return { success: false, added: 0, failed: 0, ids: [], records: [] };

  const records = list.map((item, i) => buildSiswaRecord(item, makeSiswaImportId(i)));
  const current = getSiswaList();
  current.push(...records);
  saveSiswaList(current);
  mergeSiswaImportBatch(records.map(r => r.id));

  let failed = 0;
  if (isSupabaseConfigured()) {
    const res = await upsertSiswaToSupabase(records);
    if (res.success && Array.isArray(res.data)) {
      const oldIds = records.map(r => String(r.id));
      const cur2 = getSiswaList();
      let changed = false;
      records.forEach((rec, idx) => {
        const up = res.data[idx];
        if (up && up.id && String(up.id) !== String(rec.id)) {
          const li = cur2.findIndex(s => String(s.id) === String(rec.id));
          if (li !== -1) { cur2[li].id = up.id; rec.id = up.id; changed = true; }
        }
      });
      if (changed) {
        saveSiswaList(cur2);
        try {
          const batch = getLastSiswaImportBatch();
          if (batch) {
            const ids = batch.ids.map(id => {
              const i = oldIds.findIndex(o => o === String(id));
              return i >= 0 ? records[i].id : id;
            });
            localStorage.setItem(SISWA_IMPORT_BATCH_KEY, JSON.stringify({ ...batch, ids, count: ids.length }));
          }
        } catch (e) { /* abaikan */ }
      }
    } else {
      failed = records.length;
    }
  }

  return { success: true, added: records.length, failed, ids: records.map(r => r.id), records };
}

/** Hapus banyak siswa sekaligus (undo import: hanya baris baru milik batch). */
export function deleteSiswaBatch(ids) {
  const idSet = new Set((ids || []).map(String));
  if (!idSet.size) return { success: false, deleted: 0 };
  const list = getSiswaList();
  const before = list.length;
  const remaining = list.filter(s => !idSet.has(String(s.id)));
  saveSiswaList(remaining);
  if (isSupabaseConfigured()) {
    idSet.forEach(id => {
      deleteSiswaFromSupabase(id).catch(err => console.warn("Supabase deleteSiswaBatch:", err));
    });
  }
  const deleted = before - remaining.length;
  if (deleted > 0) {
    try {
      const batch = getLastSiswaImportBatch();
      if (batch) {
        const left = batch.ids.filter(id => !idSet.has(String(id)));
        if (left.length) localStorage.setItem(SISWA_IMPORT_BATCH_KEY, JSON.stringify({ ...batch, ids: left, count: left.length }));
        else localStorage.removeItem(SISWA_IMPORT_BATCH_KEY);
      }
    } catch (e) { /* abaikan */ }
  }
  return { success: deleted > 0, deleted };
}

/* ── Status Sambung & Filter Generus Aktif ────────────────── */
export function isSiswaAktif(siswa) {
  if (!siswa) return false;
  const status = (siswa.status_sambung || "Sambung").trim().toLowerCase();
  return status === "sambung";
}

export function getSiswaAktifList() {
  return getSiswaList().filter(isSiswaAktif);
}

export function getUmurNumber(tanggalLahir, refDate = new Date()) {
  if (!tanggalLahir) return 0;
  const birthDate = new Date(tanggalLahir);
  if (isNaN(birthDate.getTime())) return 0;
  const target = new Date(refDate);
  let age = target.getFullYear() - birthDate.getFullYear();
  const m = target.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && target.getDate() < birthDate.getDate())) {
    age--;
  }
  return Math.max(0, age);
}

export function calculateUmur(tanggalLahir) {
  if (!tanggalLahir) return "-";
  const age = getUmurNumber(tanggalLahir);
  return `${age} Tahun`;
}

/* ── Otomatisasi Penentuan Jenjang Berdasarkan Usia & Pergantian Tahun ── */

/**
 * Menentukan kategori usia dan jenjang kelas berdasarkan tanggal lahir
 * @param {string} tanggalLahir - YYYY-MM-DD
 * @param {string|null} currentJenjang - Jenjang saat ini untuk proteksi status Mahasiswa/Bekerja
 * @param {Date} refDate - Tanggal referensi acuan (default hari ini)
 */
export function determineJenjangByAge(tanggalLahir, currentJenjang = null, refDate = new Date()) {
  const age = getUmurNumber(tanggalLahir, refDate);

  // Caberawit: Usia Dini (PAUD s.d. 6 SD)
  if (age <= 4) {
    return { kategori_usia: "caberawit", jenjang_kelas: "PAUD", umur: age };
  } else if (age === 5) {
    return { kategori_usia: "caberawit", jenjang_kelas: "TK A", umur: age };
  } else if (age === 6) {
    return { kategori_usia: "caberawit", jenjang_kelas: "TK B", umur: age };
  } else if (age === 7) {
    return { kategori_usia: "caberawit", jenjang_kelas: "1 SD", umur: age };
  } else if (age === 8) {
    return { kategori_usia: "caberawit", jenjang_kelas: "2 SD", umur: age };
  } else if (age === 9) {
    return { kategori_usia: "caberawit", jenjang_kelas: "3 SD", umur: age };
  } else if (age === 10) {
    return { kategori_usia: "caberawit", jenjang_kelas: "4 SD", umur: age };
  } else if (age === 11) {
    return { kategori_usia: "caberawit", jenjang_kelas: "5 SD", umur: age };
  } else if (age === 12) {
    return { kategori_usia: "caberawit", jenjang_kelas: "6 SD", umur: age };
  }

  // GP Reguler: Usia Sekolah (1 SMP s.d. 3 SMA)
  else if (age === 13) {
    return { kategori_usia: "gp_reguler", jenjang_kelas: "1 SMP", umur: age };
  } else if (age === 14) {
    return { kategori_usia: "gp_reguler", jenjang_kelas: "2 SMP", umur: age };
  } else if (age === 15) {
    return { kategori_usia: "gp_reguler", jenjang_kelas: "3 SMP", umur: age };
  } else if (age === 16) {
    return { kategori_usia: "gp_reguler", jenjang_kelas: "1 SMA", umur: age };
  } else if (age === 17) {
    return { kategori_usia: "gp_reguler", jenjang_kelas: "2 SMA", umur: age };
  } else if (age === 18) {
    return { kategori_usia: "gp_reguler", jenjang_kelas: "3 SMA", umur: age };
  }

  // Remaja & Pra-Nikah (19 tahun ke atas)
  else {
    // Jika generus sudah memiliki status spesifik (Mahasiswa, Bekerja, Lainnya), pertahankan statusnya
    if (["Mahasiswa", "Bekerja", "Lainnya"].includes(currentJenjang)) {
      return { kategori_usia: "remaja", jenjang_kelas: currentJenjang, umur: age };
    }
    if (age <= 22) {
      return { kategori_usia: "remaja", jenjang_kelas: "Pra-Nikah", umur: age };
    } else {
      return { kategori_usia: "remaja", jenjang_kelas: "Kelas Remaja", umur: age };
    }
  }
}

/**
 * Urutan kenaikan kelas 1 tingkat tahunan (Tahun Ajaran Baru)
 */
const JENJANG_SEQUENCE = [
  { jenjang: "PAUD", next: "TK A", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "TK A", next: "TK B", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "TK B", next: "1 SD", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "1 SD", next: "2 SD", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "2 SD", next: "3 SD", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "3 SD", next: "4 SD", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "4 SD", next: "5 SD", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "5 SD", next: "6 SD", kat: "caberawit", nextKat: "caberawit" },
  { jenjang: "6 SD", next: "1 SMP", kat: "caberawit", nextKat: "gp_reguler" },
  { jenjang: "1 SMP", next: "2 SMP", kat: "gp_reguler", nextKat: "gp_reguler" },
  { jenjang: "2 SMP", next: "3 SMP", kat: "gp_reguler", nextKat: "gp_reguler" },
  { jenjang: "3 SMP", next: "1 SMA", kat: "gp_reguler", nextKat: "gp_reguler" },
  { jenjang: "1 SMA", next: "2 SMA", kat: "gp_reguler", nextKat: "gp_reguler" },
  { jenjang: "2 SMA", next: "3 SMA", kat: "gp_reguler", nextKat: "gp_reguler" },
  { jenjang: "3 SMA", next: "Pra-Nikah", kat: "gp_reguler", nextKat: "remaja" },
  { jenjang: "Pra-Nikah", next: "Kelas Remaja", kat: "remaja", nextKat: "remaja" }
];

export function naikkanJenjangSatuTingkat(currentJenjang) {
  const found = JENJANG_SEQUENCE.find(j => j.jenjang.toLowerCase() === (currentJenjang || "").toLowerCase());
  if (found) {
    return {
      kategori_usia: found.nextKat,
      jenjang_kelas: found.next,
      berubah: true
    };
  }
  return { jenjang_kelas: currentJenjang, berubah: false };
}

/**
 * Dapatkan informasi tahun ajaran aktif dan batas cut-off bulan Agustus
 * @param {Date} refDate - Tanggal acuan (default hari ini)
 */
export function getAcademicYearInfo(refDate = new Date()) {
  const d = new Date(refDate);
  const year = d.getFullYear();
  const month = d.getMonth(); // 0 = Jan, 7 = Agu, 8 = Sep ... 11 = Des
  const isAfterAugust = month >= 8;
  
  // Jika setelah Agustus (Sep–Des): tahun ajaran dimulai tahun ini (year / year+1)
  // Jika Jan–Agu: tahun ajaran dimulai tahun lalu (year-1 / year)
  const academicStartYear = isAfterAugust ? year : year - 1;
  const academicYearLabel = `${academicStartYear}/${academicStartYear + 1}`;
  
  // Cut-off tanggal input: 31 Agustus pukul 23:59:59 pada tahun dimulainya tahun ajaran
  const cutOffDate = new Date(academicStartYear, 7, 31, 23, 59, 59, 999);

  return {
    currentYear: year,
    currentMonth: month,
    isAfterAugust,
    academicStartYear,
    academicYearLabel,
    cutOffDate
  };
}

/**
 * Hitung pratinjau Kenaikan Jenjang Massal untuk seluruh siswa aktif:
 * - Bertambah 1 tingkat ke jenjang berikutnya (PAUD s.d. SMA/Pra-Nikah)
 * - Hanya untuk generus yang diinput sebelum/pada bulan Agustus
 * - Generus yang diinput setelah Agustus pada tahun ajaran berjalan TIDAK BERTAMBAH
 * - Generus yang tinggal kelas dapat disesuaikan secara manual oleh pamong
 */
export function calculateMassPromotionPreview(refDate = new Date()) {
  const academicInfo = getAcademicYearInfo(refDate);
  const allList = getSiswaList();
  
  const eligible = [];
  const skipped = [];

  allList.forEach(siswa => {
    // 1. Filter hanya generus aktif (Sambung)
    if (!isSiswaAktif(siswa)) {
      skipped.push({
        siswa,
        reason: "Non-Aktif",
        detail: `Status: ${siswa.status_sambung || 'Bukan Sambung'}`
      });
      return;
    }

    // 2. Cek apakah sudah pernah dinaikkan untuk periode tahun ajaran ini
    if (siswa.last_promoted_academic_year === academicInfo.academicYearLabel) {
      skipped.push({
        siswa,
        reason: "Sudah Dinaikkan",
        detail: `Sudah dipromosikan pada T.A. ${academicInfo.academicYearLabel}`
      });
      return;
    }

    // 3. Cek tanggal input data (created_at)
    if (siswa.created_at) {
      const createdDate = new Date(siswa.created_at);
      if (!isNaN(createdDate.getTime()) && createdDate > academicInfo.cutOffDate) {
        skipped.push({
          siswa,
          reason: "Input Setelah Agustus",
          detail: `Diinput ${createdDate.toLocaleDateString('id-ID')} (setelah 31 Agustus ${academicInfo.academicStartYear})`
        });
        return;
      }
    }

    // 4. Cek urutan jenjang berikutnya (+1 tingkat)
    const nextStep = naikkanJenjangSatuTingkat(siswa.jenjang_kelas);
    if (!nextStep.berubah) {
      skipped.push({
        siswa,
        reason: "Jenjang Maksimal/Khusus",
        detail: `Kelas saat ini (${siswa.jenjang_kelas}) tidak memiliki jenjang otomatis`
      });
      return;
    }

    // Memenuhi semua syarat kenaikan
    eligible.push({
      siswa,
      fromKat: siswa.kategori_usia,
      fromKelas: siswa.jenjang_kelas,
      toKat: nextStep.kategori_usia,
      toKelas: nextStep.jenjang_kelas,
      createdAtStr: siswa.created_at ? new Date(siswa.created_at).toLocaleDateString('id-ID') : '-'
    });
  });

  return {
    academicInfo,
    totalSiswa: allList.length,
    eligible,
    skipped
  };
}

/**
 * Eksekusi Kenaikan Jenjang Massal untuk seluruh siswa yang memenuhi syarat
 * @param {Object} options - { refDate, selectedIds }
 */
export function autoPromoteAllSiswa(options = {}) {
  const refDate = options.refDate || new Date();
  const selectedIds = options.selectedIds || null; // Jika null, proses semua eligible
  const preview = calculateMassPromotionPreview(refDate);
  const academicLabel = preview.academicInfo.academicYearLabel;

  const list = getSiswaList();
  const promotedList = [];

  const eligibleMap = new Map();
  preview.eligible.forEach(item => {
    if (!selectedIds || selectedIds.has(item.siswa.id)) {
      eligibleMap.set(item.siswa.id, item);
    }
  });

  const updatedList = list.map(siswa => {
    if (eligibleMap.has(siswa.id)) {
      const item = eligibleMap.get(siswa.id);
      promotedList.push({
        id: siswa.id,
        nama: siswa.nama_lengkap,
        before: `${item.fromKat} - ${item.fromKelas}`,
        after: `${item.toKat} - ${item.toKelas}`,
        desa: siswa.desa_nama,
        kelompok: siswa.kelompok_nama
      });

      return {
        ...siswa,
        kategori_usia: item.toKat,
        jenjang_kelas: item.toKelas,
        last_promoted_academic_year: academicLabel,
        updated_at: new Date().toISOString()
      };
    }
    return siswa;
  });

  if (promotedList.length > 0) {
    saveSiswaList(updatedList);

    // Background Auto-Sync pembaruan massal ke Supabase Cloud
    if (isSupabaseConfigured()) {
      upsertSiswaToSupabase(updatedList).catch(err => console.warn("Background auto-sync autoPromoteAllSiswa failed:", err));
    }
  }

  return {
    success: true,
    academicYearLabel: academicLabel,
    totalDiproses: list.length,
    countChanged: promotedList.length,
    changes: promotedList,
    skippedCount: preview.skipped.length
  };
}

/* ═══════════════════════════════════════════════════════════════
   EVENT PEMBIASAAN & NILAI CRUD FUNCTIONS
   ═══════════════════════════════════════════════════════════════ */
const EVENT_PEMBIASAAN_STORAGE_KEY = "ppg_event_pembiasaan_v1";
const NILAI_PEMBIASAAN_STORAGE_KEY = "ppg_nilai_pembiasaan_v1";

export function clearPembiasaanLocalStorage() {
  localStorage.removeItem(EVENT_PEMBIASAAN_STORAGE_KEY);
  localStorage.removeItem(NILAI_PEMBIASAAN_STORAGE_KEY);
}

export function getEventPembiasaanList() {
  try {
    const raw = localStorage.getItem(EVENT_PEMBIASAAN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    if (parsed.length === 0) {
      return [];
    }
    // Jika Supabase aktif, jangan gunakan data mock bawaan (evt-001 / evt-002)
    let activeEvents = parsed;
    if (isSupabaseConfigured()) {
      const realEvents = parsed.filter(e => e.id !== 'evt-001' && e.id !== 'evt-002');
      if (realEvents.length !== parsed.length) {
        saveEventPembiasaanList(realEvents);
        activeEvents = realEvents;
      }
    }
    // Pastikan seluruh event memiliki array habit_max
    return activeEvents.map(evt => {
      const habits = Array.isArray(evt.habits) ? evt.habits : [];
      let habitMax = Array.isArray(evt.habit_max) ? evt.habit_max : [];
      if (habitMax.length !== habits.length) {
        habitMax = habits.map((_, i) => (i < 2 ? 30 : 10));
      }
      return {
        ...evt,
        habits,
        habit_max: habitMax
      };
    });
  } catch (e) {
    return [];
  }
}

export function saveEventPembiasaanList(list) {
  localStorage.setItem(EVENT_PEMBIASAAN_STORAGE_KEY, JSON.stringify(list || []));
}

// Initial Sync helper
export async function syncPembiasaanFromSupabase() {
  if (!isSupabaseConfigured()) return { success: false, message: "Supabase belum terkonfigurasi" };
  const evRes = await fetchEventPembiasaanFromSupabase();
  if (evRes.success && Array.isArray(evRes.data)) {
    saveEventPembiasaanList(evRes.data);
  }
  const nilRes = await fetchNilaiPembiasaanFromSupabase();
  if (nilRes.success && Array.isArray(nilRes.data)) {
    saveNilaiPembiasaanList(nilRes.data);
  }
  return { success: true, events: evRes.data, nilai: nilRes.data };
}

export async function addEventPembiasaan(data) {
  const habits = data.habits || [];
  let habitMax = Array.isArray(data.habit_max) && data.habit_max.length === habits.length
    ? data.habit_max
    : habits.map((_, i) => (i < 2 ? 30 : 10));

  let newEvent = {
    judul_periode: data.judul_periode || "Periode Baru",
    status: data.status || "berjalan",
    habits: habits,
    habit_max: habitMax,
    created_at: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    const res = await upsertEventPembiasaanToSupabase(newEvent);
    if (res.success && res.data) {
      newEvent = res.data;
    } else {
      return { success: false, message: res.error || res.message };
    }
  } else {
    newEvent.id = `evt-${Date.now()}`;
  }

  const list = getEventPembiasaanList();
  list.push(newEvent);
  saveEventPembiasaanList(list);
  return { success: true, data: newEvent, message: "Event Pembiasaan berhasil ditambahkan!" };
}

export async function updateEventPembiasaan(id, data) {
  const list = getEventPembiasaanList();
  const idx = list.findIndex(e => e.id === id);
  if (idx === -1) return { success: false, message: "Event tidak ditemukan." };
  
  let updatedEvent = {
    ...list[idx],
    ...data,
    updated_at: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    const res = await upsertEventPembiasaanToSupabase(updatedEvent);
    if (res.success && res.data) {
      updatedEvent = res.data;
    } else {
      return { success: false, message: res.error || res.message };
    }
  }

  list[idx] = updatedEvent;
  saveEventPembiasaanList(list);
  return { success: true, data: list[idx], message: "Event Pembiasaan berhasil diperbarui!" };
}

export async function closeEventPembiasaan(id) {
  const list = getEventPembiasaanList();
  const idx = list.findIndex(e => e.id === id);
  if (idx === -1) return { success: false, message: "Event tidak ditemukan." };
  
  let updatedEvent = {
    ...list[idx],
    status: "selesai",
    closed_at: new Date().toISOString()
  };

  if (isSupabaseConfigured()) {
    const res = await upsertEventPembiasaanToSupabase(updatedEvent);
    if (res.success && res.data) {
      updatedEvent = res.data;
    } else {
      return { success: false, message: res.error || res.message };
    }
  }

  list[idx] = updatedEvent;
  saveEventPembiasaanList(list);
  return { success: true, data: list[idx], message: "Event Pembiasaan berhasil ditutup dan diarsipkan!" };
}

export async function deleteEventPembiasaan(id) {
  if (isSupabaseConfigured()) {
    const res = await deleteEventPembiasaanFromSupabase(id);
    if (!res.success) {
      return { success: false, message: res.error || res.message };
    }
  }

  let list = getEventPembiasaanList();
  list = list.filter(e => e.id !== id);
  saveEventPembiasaanList(list);
  
  let nilaiList = getNilaiPembiasaanList();
  nilaiList = nilaiList.filter(n => n.event_id !== id);
  saveNilaiPembiasaanList(nilaiList);
  return { success: true, message: "Event Pembiasaan berhasil dihapus." };
}

export function getNilaiPembiasaanList() {
  try {
    const raw = localStorage.getItem(NILAI_PEMBIASAAN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    if (parsed.length === 0) {
      return [];
    }
    if (isSupabaseConfigured()) {
      const realNilai = parsed.filter(n => n.event_id !== 'evt-001' && n.event_id !== 'evt-002');
      if (realNilai.length !== parsed.length) {
        saveNilaiPembiasaanList(realNilai);
        return realNilai;
      }
    }
    return parsed;
  } catch (e) {
    return [];
  }
}

export function saveNilaiPembiasaanList(list) {
  localStorage.setItem(NILAI_PEMBIASAAN_STORAGE_KEY, JSON.stringify(list || []));
}

export async function saveNilaiPembiasaan(event_id, siswa_id, nilaiArray) {
  const list = getNilaiPembiasaanList();
  const idx = list.findIndex(n => n.event_id === event_id && n.siswa_id === siswa_id);
  
  let newNilaiObj = { event_id, siswa_id, nilai: nilaiArray };
  if (idx > -1) {
    newNilaiObj = { ...list[idx], ...newNilaiObj };
  }
  
  if (isSupabaseConfigured()) {
    const res = await upsertNilaiPembiasaanToSupabase(newNilaiObj);
    if (res.success && res.data) {
      newNilaiObj = res.data;
    }
  }

  if (idx > -1) {
    list[idx] = newNilaiObj;
  } else {
    list.push(newNilaiObj);
  }
  saveNilaiPembiasaanList(list);
}

/* ═══════════════════════════════════════════════════════════════
   MOCK DATA & CRUD: EVENT KBM & REKAP KEHADIRAN
   ═══════════════════════════════════════════════════════════════ */

export const MOCK_KBM_EVENTS = [
  {
    id: "kbm-evt-001",
    judul: "REKAP KEHADIRAN PENGAJIAN REMAJA",
    subjudul: "KEPENGURUSAN REMAJA DAERAH SOLO SELATAN",
    format_kbm: "remaja",
    desa_id: "all",
    kelompok_id: "all",
    gender: "gabung",
    hari_tanggal: "Selasa, 20 Januari 2026",
    jam: "19.30 – 21.00 WIB",
    bulan: "JANUARI",
    tahun: "2026",
    sesi_kelas: [
      {
        kelas: "1 SMP - DEWASA",
        tempat: "Masjid Lt. 1",
        materi: "Seminar Senkom Kota",
        penasehat: "Bp. Abdul Aziz , S.Kom., M.Cs."
      }
    ],
    rekap_kehadiran: {
      // Desa Timur 1
      "kel-gunung-sari": { hadir: 5, ijin: 1, alfa: 11 },
      "kel-gunung-wijil-1": { hadir: 22, ijin: 4, alfa: 16 },
      "kel-gunung-wijil-2": { hadir: 7, ijin: 4, alfa: 17 },
      "kel-kapohan": { hadir: 10, ijin: 3, alfa: 7 },
      "kel-randurejo": { hadir: 7, ijin: 3, alfa: 9 },
      "kel-winong": { hadir: 12, ijin: 3, alfa: 13 },

      // Desa Timur 2
      "kel-ngasinan": { hadir: 3, ijin: 1, alfa: 18 },
      "kel-ngoresan": { hadir: 11, ijin: 31, alfa: 34 },
      "kel-petoran": { hadir: 10, ijin: 11, alfa: 6 },
      "kel-pucangsawit-1": { hadir: 22, ijin: 2, alfa: 68 },
      "kel-pucangsawit-2": { hadir: 6, ijin: 8, alfa: 4 },
      "kel-pucangsawit-indah": { hadir: 16, ijin: 7, alfa: 8 },
      "kel-sekarpace": { hadir: 2, ijin: 1, alfa: 32 },

      // Desa Tengah
      "kel-baluwarti": { hadir: 10, ijin: 7, alfa: 9 },
      "kel-mojo-1": { hadir: 3, ijin: 13, alfa: 10 },
      "kel-mojo-2": { hadir: 9, ijin: 5, alfa: 12 },
      "kel-sampangan": { hadir: 17, ijin: 2, alfa: 11 },
      "kel-semanggi": { hadir: 13, ijin: 5, alfa: 12 },

      // Desa Selatan
      "kel-joyotakan-1": { hadir: 10, ijin: 11, alfa: 1 },
      "kel-joyotakan-2": { hadir: 28, ijin: 5, alfa: 10 },
      "kel-kaliwingko": { hadir: 30, ijin: 3, alfa: 6 },
      "kel-solo-baru": { hadir: 16, ijin: 21, alfa: 30 },

      // Desa Barat
      "kel-gentan": { hadir: 22, ijin: 8, alfa: 14 },
      "kel-pajang": { hadir: 19, ijin: 7, alfa: 11 },
      "kel-sondakan": { hadir: 15, ijin: 8, alfa: 16 },
      "kel-songgalan": { hadir: 5, ijin: 6, alfa: 9 },
      "kel-teposanan": { hadir: 20, ijin: 1, alfa: 14 }
    },
    created_at: "2026-01-20T19:30:00Z"
  }
];

const KBM_EVENTS_STORAGE_KEY = "ppg_kbm_events_v1";

export function getKbmEvents() {
  try {
    const raw = localStorage.getItem(KBM_EVENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [];
    let hasFixes = false;
    const sanitized = parsed.map((ev, i) => {
      if (!ev.id || ev.id === 'undefined' || ev.id === 'null') {
        hasFixes = true;
        return { ...ev, id: `kbm-evt-${Date.now()}-${i}` };
      }
      return ev;
    });
    if (hasFixes) {
      localStorage.setItem(KBM_EVENTS_STORAGE_KEY, JSON.stringify(sanitized));
    }
    return sanitized;
  } catch (e) {
    return [];
  }
}

export function getKbmEventById(id) {
  const list = getKbmEvents();
  return list.find(ev => ev.id === id) || null;
}

export async function saveKbmEvent(eventData) {
  const list = getKbmEvents();
  let savedData = { ...eventData };

  if (eventData.id) {
    const idx = list.findIndex(ev => ev.id === eventData.id);
    if (idx > -1) {
      savedData = { ...list[idx], ...eventData, updated_at: new Date().toISOString() };
    }
  } else {
    savedData = {
      ...eventData,
      id: `kbm-evt-${Date.now()}`,
      created_at: new Date().toISOString()
    };
  }

  if (isSupabaseConfigured()) {
    try {
      const res = await upsertKbmEventToSupabase(savedData);
      if (res.success && res.data) {
        savedData = { ...savedData, ...res.data };
      } else {
        console.warn("Gagal simpan KBM ke Supabase:", res.error);
      }
    } catch (err) {
      console.warn("Exception simpan KBM ke Supabase:", err);
    }
  }

  if (eventData.id) {
    const idx = list.findIndex(ev => ev.id === savedData.id);
    if (idx > -1) list[idx] = savedData;
    else list.unshift(savedData);
  } else {
    list.unshift(savedData);
  }

  localStorage.setItem(KBM_EVENTS_STORAGE_KEY, JSON.stringify(list));
  return savedData;
}

export async function deleteKbmEvent(id) {
  if (isSupabaseConfigured()) {
    await deleteKbmEventFromSupabase(id);
  }
  const list = getKbmEvents().filter(ev => ev.id !== id);
  localStorage.setItem(KBM_EVENTS_STORAGE_KEY, JSON.stringify(list));
  return true;
}


export async function syncProkerFromSupabase() {
  if (!isSupabaseConfigured()) return getProkerList();
  try {
    const res = await fetchProkerFromSupabase();
    const remoteList = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : null);
    if (remoteList && remoteList.length > 0) {
      const { list: normalized, changed } = normalizeProkerByYear(remoteList);
      saveProkerList(normalized);
      if (changed) {
        // Push balik item ternormalisasi (auto-done/arsip) agar server tidak stale
        const beforeById = new Map(remoteList.map(p => [p.id, p]));
        normalized.forEach(p => {
          const before = beforeById.get(p.id);
          if (before && (before.status !== p.status || Boolean(before.is_archived) !== Boolean(p.is_archived))) {
            upsertProkerToSupabase(p).catch(err => console.warn("Supabase normalize pushback:", err));
          }
        });
      }
      return normalized;
    }
  } catch (e) {
    console.warn("syncProkerFromSupabase error:", e);
  }
  return getProkerList();
}

/* ═══════════════════════════════════════════════════════════════════════════
   MODUL DATA: REKAP ABSENSI BULANAN PER JENJANG (CABERAWIT & GP REGULER)
   Format Presensi: H (Hadir), S (Sakit), I (Izin), A (Alpa)
   Jadwal Default:
   - Caberawit : Senin - Jumat (5 pertemuan sore hari)
   - GP        : Senin, Kamis, Jumat (3 pertemuan malam hari)
   ═══════════════════════════════════════════════════════════════════════════ */
const ABSENSI_BULANAN_STORAGE_KEY = "ppg_absensi_bulanan_v1";

/**
 * Menghasilkan daftar tanggal pertemuan default dalam 1 bulan kalender
 * @param {number} year - Tahun (misal: 2026)
 * @param {number} monthIndex - Bulan 1 - 12 (1: Januari, 7: Juli)
 * @param {string} jenjang - 'caberawit' | 'gp_reguler'
 * @returns {number[]} Array tanggal (misal: [2, 3, 4, ...])
 */
export function getDefaultMeetingDates(year, monthIndex, jenjang = 'caberawit') {
  const totalDays = new Date(year, monthIndex, 0).getDate();
  const dates = [];

  for (let d = 1; d <= totalDays; d++) {
    const dt = new Date(year, monthIndex - 1, d);
    const dayOfWeek = dt.getDay(); // 0: Min, 1: Sen, 2: Sel, 3: Rab, 4: Kam, 5: Jum, 6: Sab
    if (jenjang === 'caberawit') {
      if (dayOfWeek >= 1 && dayOfWeek <= 5) {
        dates.push(d);
      }
    } else {
      // GP (SMP - SMA): Senin, Kamis, Jumat
      if (dayOfWeek === 1 || dayOfWeek === 4 || dayOfWeek === 5) {
        dates.push(d);
      }
    }
  }
  return dates;
}

/**
 * Mengambil daftar rekap absensi bulanan dari storage
 */
export function getAbsensiBulananList(filter = {}) {
  try {
    const raw = localStorage.getItem(ABSENSI_BULANAN_STORAGE_KEY);
    let list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) list = [];

    if (filter.tahun) list = list.filter(item => String(item.tahun) === String(filter.tahun));
    if (filter.bulanIndex) list = list.filter(item => Number(item.bulanIndex) === Number(filter.bulanIndex));
    if (filter.jenjang && filter.jenjang !== 'all') list = list.filter(item => item.jenjang === filter.jenjang);
    if (filter.desaId && filter.desaId !== 'all') list = list.filter(item => item.desaId === filter.desaId);
    if (filter.kelompokId && filter.kelompokId !== 'all') list = list.filter(item => item.kelompokId === filter.kelompokId);

    return list;
  } catch (e) {
    console.error("Error reading absensi bulanan list:", e);
    return [];
  }
}

/**
 * Mengambil 1 dokumen rekap absensi bulanan berdasarkan ID
 */
export function getAbsensiBulananById(id) {
  const list = getAbsensiBulananList();
  return list.find(item => item.id === id) || null;
}

/**
 * Sinkronisasi data Rekap Absensi Bulanan dari Supabase Cloud
 * Supabase adalah single source of truth utama.
 */
export async function syncAbsensiBulananFromSupabase(filter = {}) {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Supabase belum dikonfigurasi', data: getAbsensiBulananList(filter) };
  }
  try {
    const res = await fetchAbsensiBulananFromSupabase(filter);
    if (res.success && Array.isArray(res.data)) {
      // Supabase sebagai sumber kebenaran utama
      if (!filter || Object.keys(filter).length === 0) {
        // Tanpa filter: timpa seluruh cache lokal dengan data cloud terbaru
        localStorage.setItem(ABSENSI_BULANAN_STORAGE_KEY, JSON.stringify(res.data));
      } else {
        // Dengan filter: perbarui entri yang relevan ke dalam cache lokal
        const localList = getAbsensiBulananList();
        const mergedMap = new Map();
        localList.forEach(item => mergedMap.set(item.id, item));
        res.data.forEach(item => mergedMap.set(item.id, item));
        localStorage.setItem(ABSENSI_BULANAN_STORAGE_KEY, JSON.stringify(Array.from(mergedMap.values())));
      }
      return { success: true, count: res.data.length, data: getAbsensiBulananList(filter) };
    }
    return { success: false, error: res.error || 'Tidak ada data', data: getAbsensiBulananList(filter) };
  } catch (e) {
    console.warn("syncAbsensiBulananFromSupabase warning:", e);
    return { success: false, error: e.message, data: getAbsensiBulananList(filter) };
  }
}

/**
 * Menyimpan atau memperbarui dokumen rekap absensi bulanan ke Cloud Supabase & Local Cache
 * Prioritas utama: Simpan langsung ke Supabase Cloud
 */
export async function saveAbsensiBulanan(data) {
  let saved = { ...data };

  if (!saved.id) {
    saved.id = `abs-bln-${saved.tahun}-${String(saved.bulanIndex).padStart(2, '0')}-${saved.kelompokId}-${saved.jenjang}`;
  }
  saved.updatedAt = new Date().toISOString();

  // 1. Simpan langsung ke Supabase Cloud (Primary Storage)
  if (isSupabaseConfigured()) {
    try {
      const cloudRes = await upsertAbsensiBulananToSupabase(saved);
      if (cloudRes) {
        saved = { ...saved, ...cloudRes };
      }
    } catch (e) {
      console.error("Gagal menyimpan rekap absensi ke Supabase cloud:", e);
      throw new Error(`Koneksi Supabase bermasalah: ${e.message || 'Gagal menyimpan ke cloud'}`);
    }
  }

  // 2. Perbarui cache runtime/lokal untuk respon instan UI
  const list = getAbsensiBulananList();
  const idx = list.findIndex(item => item.id === saved.id);
  if (idx > -1) {
    list[idx] = { ...list[idx], ...saved };
  } else {
    list.unshift(saved);
  }
  localStorage.setItem(ABSENSI_BULANAN_STORAGE_KEY, JSON.stringify(list));

  return saved;
}

/**
 * Menghapus dokumen rekap absensi bulanan dari Cloud Supabase & Local Cache
 */
export async function deleteAbsensiBulanan(id) {
  if (isSupabaseConfigured()) {
    try {
      await deleteAbsensiBulananFromSupabase(id);
    } catch (e) {
      console.warn("Gagal menghapus rekap absensi dari Supabase cloud:", e);
    }
  }
  const list = getAbsensiBulananList().filter(item => item.id !== id);
  localStorage.setItem(ABSENSI_BULANAN_STORAGE_KEY, JSON.stringify(list));
  return true;
}

/* ════════════════════════════════════════════════════════════════
   RESET DATABASE — Hapus semua data & mulai dari kosong
   ════════════════════════════════════════════════════════════════ */
export async function resetDatabase() {
  const localKeys = [
    PROKER_STORAGE_KEY,
    SISWA_STORAGE_KEY,
    KBM_EVENTS_STORAGE_KEY,
    PENGURUS_STORAGE_KEY,
    EVENT_PEMBIASAAN_STORAGE_KEY,
    NILAI_PEMBIASAAN_STORAGE_KEY,
    ABSENSI_BULANAN_STORAGE_KEY,
    PROKER_IMPORT_BATCH_KEY,
    SISWA_IMPORT_BATCH_KEY,
    'ppg_user_session',
    'ppg_siswa_list_v1',
    'ppg_export_filter',
    'cache_cleared_landing_v4.6_fix',
    'cache_cleared_login_v4.6_fix',
  ];
  let deletedLocal = 0;
  localKeys.forEach(k => {
    if (localStorage.getItem(k) !== null) {
      localStorage.removeItem(k);
      deletedLocal++;
    }
  });

  let supabaseResults = [];
  if (isSupabaseConfigured()) {
    const tables = [
      'program_kerja',
      'siswa',
      'kbm_events',
      'event_pembiasaan',
      'nilai_pembiasaan',
      'pengurus',
      'rekap_absensi_bulanan',
      'musyawarah_5_unsur',
      'jurnal_hub',
    ];
    for (const table of tables) {
      try {
        const res = await deleteAllFromSupabase(table);
        supabaseResults.push({ table, success: res.success, error: res.error });
      } catch (e) {
        supabaseResults.push({ table, success: false, error: e.message });
      }
    }
  }

  return {
    success: true,
    deletedLocal,
    deletedSupabase: supabaseResults,
  };
}

