/* ═══════════════════════════════════════════════════════════════
   dashboard-common.js — Shared Utilities, Session, Toast & Modal Core
   ═══════════════════════════════════════════════════════════════ */

'use strict';

import {
  MASTER_WILAYAH,
  getPengurusList,
  getPengurusById
} from '../../src/db-master.js';

export { MASTER_WILAYAH };

/* ── 1. Initial User Session & Strict Security Verification ── */
export let currentUser = null;

try {
  const sessionRaw = localStorage.getItem('ppg_user_session');
  if (sessionRaw) {
    currentUser = JSON.parse(sessionRaw);
  }
} catch (e) {
  console.error('Failed to parse user session:', e);
}

// Proteksi Keamanan: Blokir total akses langsung tanpa login
if (!currentUser || !currentUser.email) {
  localStorage.removeItem('ppg_user_session');
  window.location.replace('../login/login.html');
  throw new Error('Akses ditolak: Anda harus login terlebih dahulu.');
}

// Verifikasi silang akun dengan database pengurus
const activePengurusList = getPengurusList();
const existingAccount = activePengurusList.find(
  p => (p.email && p.email.toLowerCase() === currentUser.email.toLowerCase()) || p.id === currentUser.id
);

if (existingAccount) {
  if (existingAccount.isActive === false || existingAccount.statusApproval !== 'approved') {
    localStorage.removeItem('ppg_user_session');
    window.location.replace('../login/login.html');
    throw new Error('Akses ditolak: Akun dinonaktifkan atau belum disetujui.');
  }
  // Sinkronkan data sesi terbaru
  currentUser = {
    ...currentUser,
    nama: existingAccount.nama,
    peran: existingAccount.peran,
    jabatan: existingAccount.jabatan,
    tingkatan: existingAccount.tingkatan,
    desaId: existingAccount.desaId,
    desaNama: existingAccount.desaNama,
    kelompokId: existingAccount.kelompokId,
    kelompokNama: existingAccount.kelompokNama,
    isSuperadmin: (existingAccount.tingkatan === 'daerah' || existingAccount.isSuperadmin === true),
  };
}

export function setCurrentUser(updated) {
  currentUser = updated;
}

/* ── 2. Top Toast Notification System ───────────────────────── */
export function showToast(message, type = 'info', duration = 3000) {
  let container = document.getElementById('topToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'topToastContainer';
    container.className = 'top-toast-container';
    document.body.appendChild(container);
  }

  const lowerMsg = (message || '').toLowerCase();
  let toastType = type;
  if (toastType === 'info') {
    if (lowerMsg.includes('berhasil') || lowerMsg.includes('sukses') || lowerMsg.includes('tersimpan')) {
      toastType = 'success';
    } else if (lowerMsg.includes('gagal') || lowerMsg.includes('ditolak') || lowerMsg.includes('error')) {
      toastType = 'danger';
    } else if (lowerMsg.includes('wajib') || lowerMsg.includes('peringatan') || lowerMsg.includes('perhatian') || lowerMsg.includes('silakan')) {
      toastType = 'warning';
    }
  }

  const iconMap = {
    success: 'check_circle',
    danger: 'cancel',
    error: 'cancel',
    warning: 'warning',
    info: 'info'
  };

  const iconName = iconMap[toastType] || 'info';

  const toastEl = document.createElement('div');
  toastEl.className = `top-toast toast-${toastType}`;
  toastEl.innerHTML = `
    <div class="top-toast-icon-wrap">
      <span class="material-symbols-outlined">${iconName}</span>
    </div>
    <span class="top-toast-msg">${message}</span>
    <button type="button" class="top-toast-close" title="Tutup">
      <span class="material-symbols-outlined" style="font-size:16px;">close</span>
    </button>
  `;

  const removeToast = () => {
    if (toastEl.classList.contains('toast-exit')) return;
    toastEl.classList.add('toast-exit');
    setTimeout(() => {
      if (toastEl.parentNode) toastEl.remove();
    }, 260);
  };

  toastEl.querySelector('.top-toast-close').addEventListener('click', (e) => {
    e.stopPropagation();
    removeToast();
  });

  container.appendChild(toastEl);

  const timer = setTimeout(removeToast, duration);
  toastEl.addEventListener('mouseenter', () => clearTimeout(timer));
  toastEl.addEventListener('mouseleave', () => setTimeout(removeToast, 1200));

  return toastEl;
}

if (typeof window !== 'undefined') {
  window.showToast = showToast;
}

/* ── 2.5. Database Loading Overlay (Visual Feedback Spinner) ─── */
let dbLoadingTimer = null;
let dbLoadingRaf = null;

export function showDatabaseLoading(title = 'Loading Database', subtitle = 'Menyinkronkan data dengan server...') {
  const backdrop = document.getElementById('dbLoadingBackdrop');
  if (!backdrop) return;
  const titleEl = document.getElementById('dbLoadingTitle');
  const subEl = document.getElementById('dbLoadingSubtitle');
  if (titleEl) titleEl.textContent = title;
  if (subEl) subEl.textContent = subtitle;

  backdrop.style.display = 'flex';
  dbLoadingRaf = requestAnimationFrame(() => {
    backdrop.classList.add('show');
    dbLoadingRaf = null;
  });

  // Safety fallback: auto-hide after 12 seconds in case of extreme connection hang
  clearTimeout(dbLoadingTimer);
  dbLoadingTimer = setTimeout(() => {
    hideDatabaseLoading();
  }, 12000);
}

export function hideDatabaseLoading() {
  // shortcut: batalkan rAF yang belum jalan, kalau tidak ia menambah 'show'
  // lagi setelah hide (submit instan) dan overlay nyangkut tidak bertimer.
  if (dbLoadingRaf) { cancelAnimationFrame(dbLoadingRaf); dbLoadingRaf = null; }
  clearTimeout(dbLoadingTimer);
  const backdrop = document.getElementById('dbLoadingBackdrop');
  if (!backdrop) return;
  backdrop.classList.remove('show');
  setTimeout(() => {
    if (!backdrop.classList.contains('show')) {
      backdrop.style.display = 'none';
    }
  }, 260);
}

if (typeof window !== 'undefined') {
  window.showDatabaseLoading = showDatabaseLoading;
  window.hideDatabaseLoading = hideDatabaseLoading;
}

/* ── 3. General Modal Dialog Helpers ───────────────────────── */
export const modalBackdrop = document.getElementById('modalBackdrop');
export const modalTitle = document.getElementById('modalTitle');
export const modalIcon = document.getElementById('modalIcon');
export const modalBody = document.getElementById('modalBody');
export const btnCloseModal = document.getElementById('btnCloseModal');

export function openModal(title, icon = 'info', contentOrSize = 'default', maybeSize = 'default') {
  if (modalTitle) modalTitle.textContent = title;
  if (modalIcon) modalIcon.textContent = icon;

  let finalSize = 'default';

  if (typeof contentOrSize === 'string') {
    const isSizeKeyword = ['default', 'wide', 'large', 'medium', 'small'].includes(contentOrSize);
    if (isSizeKeyword && maybeSize === 'default') {
      // Called with 3 arguments: openModal(title, icon, size)
      finalSize = contentOrSize;
    } else {
      // Called with 4 arguments: openModal(title, icon, htmlContent, size)
      // Or 3rd argument is HTML content string
      if (modalBody) modalBody.innerHTML = contentOrSize;
      finalSize = maybeSize;
    }
  } else if (contentOrSize && typeof contentOrSize === 'object') {
    if (modalBody) {
      modalBody.innerHTML = '';
      modalBody.appendChild(contentOrSize);
    }
    finalSize = maybeSize;
  }

  const modalBox = document.querySelector('.modal-box');
  if (modalBox) {
    modalBox.classList.remove('modal-wide', 'modal-large', 'modal-medium');
    if (finalSize === 'wide') modalBox.classList.add('modal-wide');
    else if (finalSize === 'large') modalBox.classList.add('modal-large');
    else if (finalSize === 'medium') modalBox.classList.add('modal-medium');
    modalBox.scrollTop = 0;
  }
  if (modalBackdrop) {
    modalBackdrop.style.display = 'flex';
    setTimeout(() => modalBackdrop.classList.add('show'), 10);
  }
}


export function closeModal() {
  if (modalBackdrop) {
    modalBackdrop.classList.remove('show');
    setTimeout(() => { modalBackdrop.style.display = 'none'; }, 300);
  }
}

btnCloseModal?.addEventListener('click', closeModal);

/* ── 4. Central In-Dashboard Full Page View Management ─────── */
export function showDashboardView(viewId) {
  const allViews = [
    'viewDashboardHome',
    'viewDatabaseGenerus',
    'viewProker',
    'viewJurnalKbm',
    'viewStrukturPengurus'
  ];

  allViews.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      if (id === viewId) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function showDashboardHomePage() {
  showDashboardView('viewDashboardHome');
}

/**
 * Deteksi apakah modal saat ini merupakan form pembuatan / pengeditan data
 * yang melibatkan input dari pengguna. Jika ya, blokir penutupan tidak sengaja
 * via backdrop click atau tombol escape, sehingga hanya bisa ditutup via tombol silang (btnCloseModal)
 * atau tombol batal/simpan eksplisit.
 */
export function isInputFormModalActive() {
  if (!modalBackdrop || !modalBackdrop.classList.contains('show')) return false;

  // Jika ada penanda eksplisit
  if (modalBackdrop.dataset.keepOpenOnBackdrop === 'true') return true;

  // 1. Deteksi dari judul modal (tambah, edit, buat, lapor, lpj, input, dsb.)
  const title = (modalTitle?.textContent || '').toLowerCase();
  const isFormTitle = /tambah|edit|buat|input|isi nilai|lapor|lpj|import|kenaikan jenjang|profil|keamanan/i.test(title);
  if (isFormTitle) return true;

  // 2. Deteksi dari elemen form atau input yang dapat diedit di dalam modalBody
  if (modalBody) {
    if (modalBody.querySelector('form')) return true;
    const editableInputs = modalBody.querySelectorAll(
      'input:not([id*="Search"]):not([id*="search"]):not([type="search"]):not([type="hidden"]), textarea, select:not([id*="Filter"]):not([id*="filter"]):not([id*="Search"]):not([id*="search"])'
    );
    if (editableInputs.length > 0) return true;
  }

  return false;
}

function triggerFormModalLockFeedback() {
  if (modalBox) {
    modalBox.classList.remove('modal-shake');
    void modalBox.offsetWidth; // trigger reflow
    modalBox.classList.add('modal-shake');
  }
  if (btnCloseModal) {
    btnCloseModal.classList.add('ring-2', 'ring-red-500', 'scale-110');
    setTimeout(() => {
      btnCloseModal.classList.remove('ring-2', 'ring-red-500', 'scale-110');
    }, 600);
  }
}

// Backdrop tap-outside dismissal (Ditolak pada form input data)
modalBackdrop?.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) {
    if (isInputFormModalActive()) {
      triggerFormModalLockFeedback();
      return;
    }
    closeModal();
  }
});

// Escape key dismissal (Ditolak pada form input data)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalBackdrop?.classList.contains('show')) {
    if (isInputFormModalActive()) {
      triggerFormModalLockFeedback();
      return;
    }
    closeModal();
  }
});

/* ── 4. Reusable Confirmation Modal (Yes / No Question) ────── */
export const confirmModalBackdrop = document.getElementById('confirmModalBackdrop');
export const confirmIconBox = document.getElementById('confirmIconBox');
export const confirmIcon = document.getElementById('confirmIcon');
export const confirmTitle = document.getElementById('confirmTitle');
export const confirmMessage = document.getElementById('confirmMessage');
export const btnConfirmOk = document.getElementById('btnConfirmOk');
export const btnConfirmCancel = document.getElementById('btnConfirmCancel');

let currentConfirmCallback = null;

export function showConfirmModal(opts) {
  confirmTitle.textContent = opts.title || 'Konfirmasi';
  confirmMessage.textContent = opts.message || 'Apakah Anda yakin ingin melanjutkan?';

  if (opts.icon) confirmIcon.textContent = opts.icon;
  if (opts.iconBg) confirmIconBox.style.background = opts.iconBg;
  if (opts.iconColor) confirmIcon.style.color = opts.iconColor;

  btnConfirmOk.textContent = opts.confirmText || 'Ya, Lanjutkan';
  if (opts.confirmBtnColor) {
    btnConfirmOk.style.background = opts.confirmBtnColor;
  } else {
    btnConfirmOk.style.background = 'var(--blue)';
  }

  if (opts.cancelText === '') {
    btnConfirmCancel.style.display = 'none';
  } else {
    btnConfirmCancel.style.display = 'block';
    btnConfirmCancel.textContent = opts.cancelText || 'Batal';
  }

  currentConfirmCallback = opts.onConfirm || null;
  if (confirmModalBackdrop) {
    confirmModalBackdrop.style.display = 'flex';
    confirmModalBackdrop.style.zIndex = '9999';
    setTimeout(() => confirmModalBackdrop.classList.add('show'), 10);
  }
}

btnConfirmCancel?.addEventListener('click', () => {
  if (confirmModalBackdrop) {
    confirmModalBackdrop.classList.remove('show');
    setTimeout(() => { confirmModalBackdrop.style.display = 'none'; }, 300);
  }
  currentConfirmCallback = null;
});

btnConfirmOk?.addEventListener('click', () => {
  if (confirmModalBackdrop) {
    confirmModalBackdrop.classList.remove('show');
    setTimeout(() => { confirmModalBackdrop.style.display = 'none'; }, 300);
  }
  if (typeof currentConfirmCallback === 'function') {
    currentConfirmCallback();
  }
  currentConfirmCallback = null;
});

/* Kembalikan fokus ke input pencarian yang di-render ulang (mobile: keyboard virtual tidak menutup). */
export function refocusSearchInput(id, caretPos) {
  const el = document.getElementById(id);
  if (!el) return;
  el.focus({ preventScroll: true });
  const pos = typeof caretPos === 'number' ? caretPos : el.value.length;
  try { el.setSelectionRange(pos, pos); } catch (e) { /* tipe input tertentu tidak mendukung */ }
}

/* ── 5. Pop-up Kontak Pengurus Wilayah (Multi-Person) ──────── */
export function renderKontakModal(desaId, kelompokId = null) {
  const allPengurus = getPengurusList();
  const desa = MASTER_WILAYAH.desa.find(d => d.id === desaId);
  const desaNama = desa ? desa.nama : 'Wilayah';

  let filtered = allPengurus.filter(p => p.desaId === desaId && p.isActive !== false);

  let title = `Kontak Pengurus Desa ${desaNama}`;
  let subLabel = `Desa ${desaNama}`;
  if (kelompokId && desa) {
    const kel = desa.kelompok.find(k => k.id === kelompokId);
    if (kel) {
      title = `Kontak Pengurus Kel. ${kel.nama} (Desa ${desaNama})`;
      subLabel = `Kelompok ${kel.nama}, Desa ${desaNama}`;
      filtered = filtered.filter(p => p.kelompokId === kelompokId);
    }
  }

  if (filtered.length === 0) {
    openModal(title, 'badge', `
      <div class="kontak-empty-box">
        <span class="material-symbols-outlined">person_off</span>
        <h4 style="font-size:15px;font-weight:800;color:var(--text);margin-bottom:4px;">Belum Ada Pengurus Terdaftar</h4>
        <p style="font-size:12.5px;color:var(--text-muted);">Wilayah ini belum memiliki pamong atau pengurus aktif dalam database.</p>
      </div>
    `, 'medium');
    return;
  }

  const listHtml = filtered.map(p => {
    const waClean = (p.noWa || '').replace(/[^0-9]/g, '');
    const waIntl = waClean ? (waClean.startsWith('0') ? '62' + waClean.substring(1) : waClean) : '';
    const waMsg = encodeURIComponent(`Assalamu'alaikum ${p.nama}, terkait koordinasi PPG Solo Selatan...`);
    const initial = (p.nama || 'P').trim().charAt(0).toUpperCase();

    const kelTxt = p.kelompokNama || (p.kelompokId && desa ? (desa.kelompok?.find(k => k.id === p.kelompokId)?.nama || '-') : '-');
    const desaTxt = p.desaNama || desaNama;
    const asalTxt = `Kel. ${kelTxt} &bull; Desa ${desaTxt}`;

    return `
      <div class="kontak-card">
        <div class="kontak-card-left">
          <div class="kontak-avatar">
            ${initial}
          </div>
          <div class="kontak-info">
            <div class="kontak-name">${p.nama}</div>
            <div class="kontak-role">${p.peran || p.jabatan || 'Pamong'}</div>
            <div class="kontak-asal"><span class="material-symbols-outlined" style="font-size:13px;vertical-align:middle;">location_on</span> Asal: ${asalTxt}</div>
          </div>
        </div>

        <div class="kontak-card-right">
          ${waIntl ? `
            <a href="https://wa.me/${waIntl}?text=${waMsg}" target="_blank" rel="noopener" class="btn-action-wa" title="Chat WhatsApp (${p.noWa})">
              <span class="material-symbols-outlined">chat</span>
            </a>
          ` : `
            <div class="btn-action-disabled" title="Nomor WhatsApp tidak tersedia">
              <span class="material-symbols-outlined">chat</span>
            </div>
          `}
          ${p.email ? `
            <a href="mailto:${p.email}" target="_blank" rel="noopener noreferrer" class="btn-action-mail" title="Kirim Email (${p.email})">
              <span class="material-symbols-outlined">mail</span>
            </a>
          ` : `
            <div class="btn-action-disabled" title="Email tidak tersedia">
              <span class="material-symbols-outlined">mail</span>
            </div>
          `}
          <div class="kontak-status-pill">
            <span class="kontak-status-dot"></span>
            <span>Aktif</span>
          </div>
        </div>
      </div>
    `;
  }).join('');

  openModal(`${title} (${filtered.length} Pengurus)`, 'badge', `
    <div class="kontak-modal-wrap">
      <div class="kontak-header-desc">
        Daftar kontak pengurus &amp; pamong yang bertanggung jawab di wilayah <strong>${subLabel}</strong>:
      </div>
      <div class="kontak-list-container">
        ${listHtml}
      </div>
    </div>
  `, 'medium');
}

/* ── SAFE MAILTO PROTOCOL HANDLER FOR DASHBOARD ────────────── */
(function setupDashboardSafeMailto() {
  function dispatchSafeMailto(mailUrl) {
    if (!mailUrl || !mailUrl.startsWith('mailto:')) return;
    let iframe = document.getElementById('_ppg_mailto_dispatcher');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = '_ppg_mailto_dispatcher';
      iframe.style.position = 'fixed';
      iframe.style.top = '-9999px';
      iframe.style.left = '-9999px';
      iframe.style.width = '1px';
      iframe.style.height = '1px';
      iframe.style.opacity = '0';
      iframe.style.border = 'none';
      iframe.style.pointerEvents = 'none';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);
    }
    iframe.src = mailUrl;
  }

  window.addEventListener('click', function (e) {
    const mailLink = e.target.closest('a[href^="mailto:"]');
    if (mailLink) {
      e.preventDefault();
      e.stopPropagation();
      const href = mailLink.getAttribute('href');
      if (href) {
        dispatchSafeMailto(href);
      }
    }
  }, true);
})();

/* ── 8. Standard Default Reusable Pagination Component ─────────── */
/**
 * Komponen Pagination Resmi & Terpaten PPG Solo Selatan
 * Mengadopsi arsitektur pagination Database Generus:
 * - Menampilkan info range item & total item ("Menampilkan 1 - 25 dari 133 program")
 * - Dropdown pilihan jumlah item per halaman (Per halaman: 10, 25, 50, 100)
 * - Kontrol navigasi: « (Pertama), ‹ (Sebelumnya), sliding window tombol nomor halaman (max 5), › (Berikutnya), » (Terakhir)
 * - Responsif mobile: tidak membuat celah kosong/wrap panjang, rapi di layar kecil
 * - Tema konsisten: mendukung Dark Mode & Light Mode
 */
export function renderPaginationBar({
  container,
  currentPage = 1,
  totalItems = 0,
  pageSize = 10,
  pageSizeOptions = [10, 25, 50, 100],
  itemName = 'data',
  maxVisiblePages = 5,
  showPageSize = true,
  showInfo = true,
  compact = false,
  onPageChange,
  onPageSizeChange
}) {
  const targetEl = typeof container === 'string' ? document.getElementById(container) : container;
  if (!targetEl) return;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  let safePage = currentPage;
  if (safePage > totalPages) safePage = totalPages;
  if (safePage < 1) safePage = 1;

  if (totalItems === 0) {
    targetEl.innerHTML = '';
    return;
  }

  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  // Sliding window nomor halaman
  let visiblePages = maxVisiblePages;
  if (typeof window !== 'undefined' && window.innerWidth < 480 && visiblePages > 3) {
    visiblePages = 3;
  }

  let startPage = Math.max(1, safePage - Math.floor(visiblePages / 2));
  let endPage = Math.min(totalPages, startPage + visiblePages - 1);
  if (endPage - startPage < visiblePages - 1) {
    startPage = Math.max(1, endPage - visiblePages + 1);
  }

  let pagesButtonsHtml = '';
  for (let p = startPage; p <= endPage; p++) {
    pagesButtonsHtml += `
      <button type="button" class="pagination-btn ${p === safePage ? 'active' : ''}" data-page="${p}" aria-label="Halaman ${p}">
        ${p}
      </button>
    `;
  }

  // Pilihan ukuran per halaman
  let pageSizeHtml = '';
  if (showPageSize && Array.isArray(pageSizeOptions) && pageSizeOptions.length > 0) {
    const optionsHtml = pageSizeOptions.map(opt => `
      <option value="${opt}" ${opt === pageSize ? 'selected' : ''}>${opt}</option>
    `).join('');

    pageSizeHtml = `
      <label class="pagination-page-size-label">
        <span>Per halaman:</span>
        <select class="pagination-page-size-select" aria-label="Jumlah item per halaman">
          ${optionsHtml}
        </select>
      </label>
    `;
  }

  // Info label
  const infoHtml = showInfo ? `
    <div class="pagination-info-group">
      <span>Menampilkan <strong>${totalItems > 0 ? startIndex + 1 : 0} – ${endIndex}</strong> dari <strong>${totalItems}</strong> ${itemName}</span>
      ${pageSizeHtml}
    </div>
  ` : (pageSizeHtml ? `<div class="pagination-info-group">${pageSizeHtml}</div>` : '');

  targetEl.innerHTML = `
    <div class="pagination-wrap ${compact ? 'pagination-compact' : ''}">
      ${infoHtml}
      <div class="pagination-controls">
        <button type="button" class="pagination-btn btn-first" ${safePage === 1 ? 'disabled' : ''} title="Halaman Pertama" aria-label="Halaman Pertama">«</button>
        <button type="button" class="pagination-btn btn-prev" ${safePage === 1 ? 'disabled' : ''} title="Halaman Sebelumnya" aria-label="Halaman Sebelumnya">‹</button>
        ${pagesButtonsHtml}
        <button type="button" class="pagination-btn btn-next" ${safePage === totalPages ? 'disabled' : ''} title="Halaman Berikutnya" aria-label="Halaman Berikutnya">›</button>
        <button type="button" class="pagination-btn btn-last" ${safePage === totalPages ? 'disabled' : ''} title="Halaman Terakhir" aria-label="Halaman Terakhir">»</button>
      </div>
    </div>
  `;

  // Pasang Event Listeners
  const btnFirst = targetEl.querySelector('.btn-first');
  const btnPrev = targetEl.querySelector('.btn-prev');
  const btnNext = targetEl.querySelector('.btn-next');
  const btnLast = targetEl.querySelector('.btn-last');
  const sizeSelect = targetEl.querySelector('.pagination-page-size-select');

  btnFirst?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (safePage !== 1 && typeof onPageChange === 'function') {
      onPageChange(1);
    }
  });

  btnPrev?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (safePage > 1 && typeof onPageChange === 'function') {
      onPageChange(safePage - 1);
    }
  });

  btnNext?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (safePage < totalPages && typeof onPageChange === 'function') {
      onPageChange(safePage + 1);
    }
  });

  btnLast?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (safePage !== totalPages && typeof onPageChange === 'function') {
      onPageChange(totalPages);
    }
  });

  targetEl.querySelectorAll('.pagination-btn[data-page]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const p = parseInt(btn.dataset.page, 10);
      if (p && p !== safePage && typeof onPageChange === 'function') {
        onPageChange(p);
      }
    });
  });

  sizeSelect?.addEventListener('change', (e) => {
    e.stopPropagation();
    const newSize = parseInt(e.target.value, 10);
    if (newSize && typeof onPageSizeChange === 'function') {
      onPageSizeChange(newSize);
    }
  });
}

/* ── 9. KOMPAK INPUT HELPER ──
   Membuat HTML input dengan pola referensi src/image/input.png:
   Label atas-kiri | Nilai tengah | Satuan kanan | Helper teks bawah
   Penggunaan: renderCompactInput({ id, label, type, placeholder, unit, helper, value, required })
   ════════════════════════════════════════════════════════════════════════════ */
export function renderCompactInput({
  id = '',
  label = '',
  type = 'text',
  placeholder = '',
  unit = '',
  helper = '',
  value = '',
  required = false,
  options = null, // untuk select: array of {value, label}
  icon = null // material symbol icon kiri input
}) {
  const reqAttr = required ? ' required' : '';
  let inputEl = '';
  if (options && Array.isArray(options)) {
    const optsHtml = options.map(o => `<option value="${o.value}" ${o.value === value ? 'selected' : ''}>${o.label}</option>`).join('');
    inputEl = `<select id="${id}"${reqAttr}>${optsHtml}</select>`;
  } else if (type === 'textarea') {
    inputEl = `<textarea id="${id}" placeholder="${placeholder}"${reqAttr}>${value}</textarea>`;
  } else {
    inputEl = `<input type="${type}" id="${id}" placeholder="${placeholder}" value="${value}"${reqAttr} />`;
  }

  const iconHtml = icon ? `<span class="material-symbols-outlined text-[16px] text-slate-400">${icon}</span>` : '';
  const unitHtml = unit ? `<span class="unit">${unit}</span>` : '';

  return `
    <div class="p-field" id="ci-${id}">
      <div class="p-field__box">
        ${iconHtml ? `<span class="p-field__prefix material-symbols-outlined" aria-hidden="true">${icon}</span>` : ''}
        ${label ? `<label class="p-field__float-label" for="${id}">${label}</label>` : ''}
        ${inputEl}
        ${unitHtml ? `<span class="p-field__suffix">${unit}</span>` : ''}
      </div>
      ${helper ? `<p class="p-field__helper">${helper}</p>` : ''}
    </div>
  `;
}

/* Inisialisasi perilaku focus pada semua .p-field dan .compact-input di halaman */
export function initCompactInputs(container = document) {
  // Handle .p-field (new system)
  container.querySelectorAll('.p-field .p-field__input, .p-field .p-field__textarea, .p-field .p-field__select').forEach(el => {
    el.addEventListener('focus', () => el.closest('.p-field').classList.add('focused'));
    el.addEventListener('blur', () => el.closest('.p-field').classList.remove('focused'));
  });
  // Handle legacy .compact-input (backward compatibility)
  container.querySelectorAll('.compact-input input, .compact-input select, .compact-input textarea').forEach(el => {
    el.addEventListener('focus', () => el.closest('.compact-input').classList.add('focused'));
    el.addEventListener('blur', () => el.closest('.compact-input').classList.remove('focused'));
  });
}


