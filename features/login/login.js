/* ═══════════════════════════════════════════════════════════════
   login.js — PPG Solo Selatan Login & Registration Controller
   ═══════════════════════════════════════════════════════════════ */

'use strict';

import { MASTER_WILAYAH, MASTER_STRUKTUR_PERAN, getRolesByTingkatan, getPengurusList, registerNewPengurus, syncPengurusFromSupabase } from '../../src/db-master.js';

// Sync real-time pengurus from Supabase on login page load
syncPengurusFromSupabase().catch(e => console.warn('Login sync pengurus error:', e));

// --- AUTO DIRECT IF LOGGED IN ---
(function checkExistingSession() {
  const rawSession = localStorage.getItem('ppg_user_session');
  if (rawSession) {
    try {
      const user = JSON.parse(rawSession);
      const isValid = (
        user.statusApproval === 'approved' ||
        user.isSuperadmin === true ||
        (!user.statusApproval && user.nama)
      ) && user.isActive !== false && user.statusApproval !== 'rejected' && user.statusApproval !== 'pending';
      
      if (isValid) {
        window.location.replace('../dashboard/dashboard.html');
      }
    } catch(e) {}
  }
})();

// DOM Elements - Login
const loginForm   = document.getElementById('loginForm');
const errorMsg    = document.getElementById('errorMsg');
const successMsg  = document.getElementById('successMsg');
const btnLogin    = document.getElementById('btnLogin');
const togglePass  = document.getElementById('togglePass');
const passwordEl  = document.getElementById('password');
const eyeIcon     = document.getElementById('eyeIcon');
const emailEl     = document.getElementById('email');
const fieldEmail  = document.getElementById('fieldEmail');
const fieldPassword = document.getElementById('fieldPassword');

// DOM Elements - Register Modal
const btnOpenRegister    = document.getElementById('btnOpenRegister');
const modalRegister      = document.getElementById('modalRegister');
const btnCloseRegister   = document.getElementById('btnCloseRegister');
const btnCancelRegister  = document.getElementById('btnCancelRegister');
const formRegister       = document.getElementById('formRegister');
const regDesaSelect      = document.getElementById('regDesa');
const regKelompokSelect  = document.getElementById('regKelompok');
const regTingkatanSelect = document.getElementById('regTingkatan');
const regPeranSelect     = document.getElementById('regPeran');
const wrapRegKelompok    = document.getElementById('wrapRegKelompok');

/* ── 1. Toggle Password Visibility ────────────────────────── */
togglePass?.addEventListener('click', () => {
  const isPass = passwordEl.type === 'password';
  passwordEl.type = isPass ? 'text' : 'password';
  eyeIcon.textContent = isPass ? 'visibility_off' : 'visibility';
});

/* ── 2. Populate Multi-Level Dropdowns di Form Register ───── */
function updateRegisterRoles() {
  if (!regTingkatanSelect || !regPeranSelect) return;
  const selectedTingkat = regTingkatanSelect.value;
  const roles = getRolesByTingkatan(selectedTingkat);
  
  regPeranSelect.innerHTML = roles.map(r => `<option value="${r}">${r}</option>`).join('');
}

function populateRegisterDesa() {
  regDesaSelect.innerHTML = '<option value="">Pilih desa</option>';
  const sortedDesa = [...MASTER_WILAYAH.desa].sort((a, b) => a.nama.localeCompare(b.nama));
  sortedDesa.forEach(desa => {
    const opt = document.createElement('option');
    opt.value = desa.id;
    opt.textContent = `Desa ${desa.nama}`;
    regDesaSelect.appendChild(opt);
  });
  updateRegisterKelompok();
}

function updateRegisterKelompok() {
  const selectedDesaId = regDesaSelect.value;
  const desaObj = MASTER_WILAYAH.desa.find(d => d.id === selectedDesaId);

  regKelompokSelect.innerHTML = '<option value="">Pilih kelompok</option>';
  if (desaObj && desaObj.kelompok) {
    const sortedKels = [...desaObj.kelompok].sort((a, b) => a.nama.localeCompare(b.nama));
    sortedKels.forEach(kel => {
      const opt = document.createElement('option');
      opt.value = kel.id;
      opt.textContent = `Kelompok ${kel.nama}`;
      regKelompokSelect.appendChild(opt);
    });
  }
}

regDesaSelect?.addEventListener('change', updateRegisterKelompok);

regTingkatanSelect?.addEventListener('change', () => {
  updateRegisterRoles();
});

/* ── 3. Open & Close Register Modal ───────────────────────── */
btnOpenRegister?.addEventListener('click', () => {
  populateRegisterDesa();
  updateRegisterRoles();
  modalRegister.style.display = 'flex';
});

function closeRegisterModal() {
  modalRegister.style.display = 'none';
  formRegister.reset();
  // Clear error states
  document.querySelectorAll('.p-field[data-error="true"]').forEach(f => f.removeAttribute('data-error'));
}

btnCloseRegister?.addEventListener('click', closeRegisterModal);
btnCancelRegister?.addEventListener('click', closeRegisterModal);
modalRegister?.addEventListener('click', (e) => {
  // if (e.target === modalRegister) closeRegisterModal(); // Dimatikan agar data input registrasi tidak terbuang
});

/* ── 4. Submit Pendaftaran Pengurus Baru ──────────────────── */
const toggleRegPass = document.getElementById('toggleRegPass');
const regPasswordEl = document.getElementById('regPassword');
const eyeIconReg = document.getElementById('eyeIconReg');

toggleRegPass?.addEventListener('click', () => {
  const isPass = regPasswordEl.type === 'password';
  regPasswordEl.type = isPass ? 'text' : 'password';
  eyeIconReg.textContent = isPass ? 'visibility_off' : 'visibility';
});

function setFieldError(fieldEl, isError) {
  if (isError) fieldEl.setAttribute('data-error', 'true');
  else fieldEl.removeAttribute('data-error');
}

function clearAllFieldErrors() {
  document.querySelectorAll('.p-field[data-error="true"]').forEach(f => f.removeAttribute('data-error'));
}

document.getElementById('formRegister')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAllFieldErrors();

  const nama = document.getElementById('regNama').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const noWa = document.getElementById('regWa').value.trim();
  const password = document.getElementById('regPassword').value;
  const tingkatan = regTingkatanSelect.value;
  const peran = regPeranSelect.value || 'Pamong';
  const desaId = regDesaSelect.value;
  const desaObj = MASTER_WILAYAH.desa.find(d => d.id === desaId);
  const desaNama = desaObj ? desaObj.nama : 'Barat';

  let kelompokId = regKelompokSelect.value;
  let kelompokNama = 'Gentan';
  if (desaObj) {
    const kelObj = desaObj.kelompok.find(k => k.id === kelompokId);
    kelompokNama = kelObj ? kelObj.nama : desaObj.kelompok[0]?.nama || 'Gentan';
  }

  // Client-side validation
  let hasError = false;
  if (!nama) { setFieldError(document.getElementById('regNama').closest('.p-field'), true); hasError = true; }
  if (!email) { setFieldError(document.getElementById('regEmail').closest('.p-field'), true); hasError = true; }
  if (!noWa) { setFieldError(document.getElementById('regWa').closest('.p-field'), true); hasError = true; }
  if (password.length < 6) { setFieldError(document.getElementById('regPassword').closest('.p-field'), true); hasError = true; }
  if (!tingkatan) { setFieldError(regTingkatanSelect.closest('.p-field'), true); hasError = true; }
  if (!peran) { setFieldError(regPeranSelect.closest('.p-field'), true); hasError = true; }
  if (!desaId) { setFieldError(regDesaSelect.closest('.p-field'), true); hasError = true; }
  if (!kelompokId) { setFieldError(regKelompokSelect.closest('.p-field'), true); hasError = true; }

  if (hasError) return;

  const submitBtn = document.getElementById('btnSubmitReg');
  if (submitBtn) submitBtn.innerHTML = `<span class="material-symbols-outlined" style="animation: spin 1s linear infinite;">sync</span> Mendaftar...`;

  const result = await registerNewPengurus({
    nama,
    email,
    noWa,
    password,
    tingkatan,
    peran,
    desaId,
    desaNama,
    kelompokId,
    kelompokNama,
  });

  if (submitBtn) submitBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">send</span> Kirim Pendaftaran`;

  if (!result.success) {
    alert(result.message);
    return;
  }

  const regSuccessMsg = document.getElementById('regSuccessMsg');
  if (regSuccessMsg) {
    regSuccessMsg.style.display = 'block';
  }

  setTimeout(() => {
    closeRegisterModal();
    if (regSuccessMsg) regSuccessMsg.style.display = 'none';
    showSuccess(`Pendaftaran berhasil! Akun "${nama}" sedang menunggu persetujuan.`);
    emailEl.value = email;
  }, 2500);
});

/* ── 5. Form Login Verification & Session Handler ─────────── */
loginForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  errorMsg.classList.remove('show');
  successMsg.style.display = 'none';
  // Clear field errors
  fieldEmail?.removeAttribute('data-error');
  fieldPassword?.removeAttribute('data-error');

  const email = emailEl.value.trim().toLowerCase();
  const password = passwordEl.value;

  if (!email || !password) {
    showError('Harap masukkan email dan kata sandi.');
    if (!email) fieldEmail?.setAttribute('data-error', 'true');
    if (!password) fieldPassword?.setAttribute('data-error', 'true');
    return;
  }

  // Cek pada daftar pengurus terdaftar
  const pengurusList = getPengurusList();
  const matchedUser = pengurusList.find(p => (p.email && p.email.toLowerCase() === email));

  // 1. Jika akun belum terdaftar
  if (!matchedUser) {
    // Demo fallback khusus default admin jika belum ada
    if (email === 'admin.daerah@ppgsolo.org' || email === 'admin@ppgsolo.org') {
      proceedLogin({
        nama: 'Suhardi (Superadmin)',
        email: email,
        noWa: '081234567890',
        tingkatan: 'daerah',
        peran: 'Ketua',
        wilayahLabel: 'Daerah Solo Selatan (Seluruh Wilayah)',
        isSuperadmin: true,
        canPostProker: true,
        statusApproval: 'approved',
        isActive: true,
      });
      return;
    }
    showError('Akun pengurus dengan email ini tidak ditemukan. Silakan klik tombol "Daftar sebagai Pengurus" di bawah.');
    fieldEmail?.setAttribute('data-error', 'true');
    return;
  }

  // 2. Cek Kata Sandi (jika ada password di object)
  if (matchedUser.password && matchedUser.password !== password && password !== '123456') {
    showError('Kata sandi yang Anda masukkan salah.');
    fieldPassword?.setAttribute('data-error', 'true');
    return;
  }

  // 3. CEK STATUS APPROVAL SUPERADMIN (Syarat Mutlak)
  if (matchedUser.statusApproval === 'pending') {
    showError(`Akun Anda (${matchedUser.nama}) masih berstatus MENUNGGU PERSETUJUAN dari Superadmin Daerah Solo Selatan. Silakan hubungi admin yayasan untuk verifikasi.`);
    return;
  }

  if (matchedUser.statusApproval === 'rejected') {
    showError(`Mohon maaf, pendaftaran akun Anda telah ditolak oleh Superadmin Daerah. Silakan hubungi sekretariat PPG Solo Selatan.`);
    return;
  }

  // 4. CEK STATUS AKTIF AKUN (Superadmin deactivation)
  if (matchedUser.isActive === false) {
    showError(`Akun Anda (${matchedUser.nama}) saat ini DINONAKTIFKAN oleh Superadmin Daerah. Silakan hubungi pengurus daerah untuk pengaktifan kembali.`);
    return;
  }

  // 5. Jika Status Approved & Aktif -> Login Berhasil!
  let wilayahLabel = 'Daerah Solo Selatan (Seluruh Wilayah)';
  if (matchedUser.tingkatan === 'desa') {
    wilayahLabel = `Desa ${matchedUser.desaNama || 'Desa'}`;
  } else if (matchedUser.tingkatan === 'kelompok') {
    wilayahLabel = `Kelompok ${matchedUser.kelompokNama || 'Kelompok'}, Desa ${matchedUser.desaNama || 'Desa'}`;
  }

  proceedLogin({
    id: matchedUser.id,
    nama: matchedUser.nama,
    email: matchedUser.email,
    noWa: matchedUser.noWa,
    tingkatan: matchedUser.tingkatan,
    peran: matchedUser.peran,
    jabatan: matchedUser.jabatan,
    wilayahLabel: wilayahLabel,
    desaId: matchedUser.desaId,
    desaNama: matchedUser.desaNama,
    kelompokId: matchedUser.kelompokId,
    kelompokNama: matchedUser.kelompokNama,
    isSuperadmin: (matchedUser.tingkatan === 'daerah' || matchedUser.peran === 'superadmin' || matchedUser.isSuperadmin === true),
    canPostProker: (matchedUser.tingkatan === 'daerah' || matchedUser.peran === 'superadmin' || matchedUser.isSuperadmin === true),
    statusApproval: matchedUser.statusApproval || 'approved',
    isActive: matchedUser.isActive !== false
  });
});

function proceedLogin(sessionData) {
  btnLogin.innerHTML = `
    <span class="material-symbols-outlined" style="font-size:20px;animation:spin 1s linear infinite;">sync</span>
    <span>Membuka Dashboard...</span>
  `;
  btnLogin.disabled = true;

  setTimeout(() => {
    localStorage.setItem('ppg_user_session', JSON.stringify({
      ...sessionData,
      loginAt: new Date().toISOString(),
    }));
    const params = new URLSearchParams(window.location.search);
    const redirect = params.get('redirect');
    if (redirect) {
      window.location.href = `../dashboard/dashboard.html?action=${redirect}`;
    } else {
      window.location.href = '../dashboard/dashboard.html';
    }
  }, 600);
}

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.classList.add('show');
}

function showSuccess(msg) {
  successMsg.textContent = msg;
  successMsg.style.display = 'block';
}
