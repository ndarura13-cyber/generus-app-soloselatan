/**
 * Custom select enhancer (progressive). Native <select> remains source of truth.
 * - Keeps .value / change events working for existing code.
 * - Supports dynamic option rebuilds and programmatic value changes.
 * - Handles required validation via JS-friendly hook (native required removed on enhanced selects).
 */
const ENHANCED = new WeakSet();
const OBSERVERS = new WeakMap();

function getLabelText(select) {
  const field = select.closest('.p-field');
  const label = field?.querySelector('.p-field__float-label');
  if (label?.textContent) return label.textContent.trim();
  const aria = (select.getAttribute('aria-label') || select.title || '').trim();
  if (aria) return aria;
  // fallback: first non-empty option
  const first = Array.from(select.options || []).find(o => (o.textContent || '').trim());
  return (first?.textContent || 'Pilih opsi').trim();
}

function selectedOption(select) {
  return select.options[select.selectedIndex] || Array.from(select.options).find(o => o.selected) || select.options[0] || null;
}

function optionLabel(opt) {
  if (!opt) return '';
  return (opt.textContent || '').trim();
}

function restorePanelHome(panel) {
  const home = panel._cselectHome;
  if (!home?.parent) return;
  if (panel.parentElement === home.parent) return;
  if (home.next && home.next.parentNode === home.parent) {
    home.parent.insertBefore(panel, home.next);
  } else {
    home.parent.appendChild(panel);
  }
}

function closePanel(panel) {
  if (!panel) return;
  panel.classList.remove('is-open');
  panel.style.left = '';
  panel.style.top = '';
  panel.style.bottom = '';
  panel.style.width = '';
  panel.style.maxHeight = '';
  panel.style.visibility = '';
  panel.style.display = '';
  restorePanelHome(panel);

  const field = panel._cselectField || panel.closest('.p-field');
  const trigger = panel._cselectTrigger || panel.closest('.cselect')?.querySelector('.cselect-trigger');
  const wrap = trigger?.closest?.('.cselect') || panel.closest('.cselect');
  field?.classList?.remove?.('cselect-open');
  wrap?.classList?.remove?.('cselect-open');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
  const select = (field?.querySelector?.('select.p-field__select, select.cselect-native')) || wrap?.previousElementSibling;
  if (select) syncFloating(field || wrap, select);
}

function closeAll(exceptPanel = null) {
  document.querySelectorAll('.cselect-panel.is-open').forEach(panel => {
    if (panel === exceptPanel) return;
    closePanel(panel);
  });
}

function positionPanel(trigger, panel) {
  const r = trigger.getBoundingClientRect();
  const gap = 4;
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const margin = 8;
  const width = Math.min(r.width, viewportW - margin * 2);
  const left = Math.min(Math.max(margin, r.left), Math.max(margin, viewportW - width - margin));
  const spaceBelow = viewportH - r.bottom - gap - margin;
  const spaceAbove = r.top - gap - margin;
  const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
  const maxH = Math.max(140, Math.min(280, openUp ? spaceAbove : spaceBelow));

  panel.style.display = 'block';
  panel.style.visibility = 'hidden';
  panel.style.position = 'fixed';
  panel.style.left = `${Math.round(left)}px`;
  panel.style.width = `${Math.round(width)}px`;
  panel.style.maxHeight = `${Math.round(maxH)}px`;
  panel.style.top = openUp ? '' : `${Math.round(r.bottom + gap)}px`;
  panel.style.bottom = openUp ? `${Math.round(viewportH - r.top + gap)}px` : '';
  panel.dataset.placement = openUp ? 'top' : 'bottom';

  // Penyesuaian akhir bila tinggi aktual panel lebih kecil/besar dari perkiraan.
  const panelH = panel.offsetHeight;
  if (!openUp && r.bottom + gap + panelH > viewportH - margin && spaceAbove > spaceBelow) {
    panel.style.top = '';
    panel.style.bottom = `${Math.round(viewportH - r.top + gap)}px`;
    panel.dataset.placement = 'top';
  } else if (openUp && r.top - gap - panelH < margin && spaceBelow >= spaceAbove) {
    panel.style.bottom = '';
    panel.style.top = `${Math.round(r.bottom + gap)}px`;
    panel.dataset.placement = 'bottom';
  }
  panel.style.visibility = 'visible';
}

function syncFloating(field, select) {
  if (!field) return;
  const isPField = !!field.classList?.contains?.('p-field');
  const isCompact = !!field.classList?.contains?.('compact-input');
  if (!isPField && !isCompact) return;

  const hasValue = String(select?.value || '') !== '';
  const isOpen = field.classList.contains('cselect-open') || !!field.querySelector?.('.cselect.cselect-open');
  const isFocused = field.contains(document.activeElement);
  const floated = hasValue || isOpen || isFocused;

  if (isCompact) field.classList.toggle('is-empty', !floated);
  if (floated) field.classList.add('p-field--floating');
  else field.classList.remove('p-field--floating');
}

function buildPanel(select, panel, valueEl) {
  panel.innerHTML = '';
  const opts = Array.from(select.options);
  if (opts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'cselect-empty';
    empty.textContent = 'Tidak ada pilihan';
    panel.appendChild(empty);
  } else {
    opts.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cselect-option';
      btn.setAttribute('role', 'option');
      btn.dataset.value = opt.value;
      btn.dataset.index = String(idx);
      btn.disabled = !!opt.disabled;
      const isSel = opt.selected || select.value === opt.value;
      btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
      if (isSel) btn.classList.add('is-selected');
      if (opt.value === '') btn.classList.add('is-placeholder');
      btn.textContent = optionLabel(opt) || '(kosong)';
      panel.appendChild(btn);
    });
  }
  const sel = selectedOption(select);
  const text = optionLabel(sel);
  valueEl.textContent = text || 'Pilih...';
  valueEl.classList.toggle('is-placeholder', !select.value);
  syncFloating(select.closest('.p-field') || select.closest('.compact-input'), select);
}

function emitChange(select) {
  select.dispatchEvent(new Event('change', { bubbles: true }));
  select.dispatchEvent(new Event('input', { bubbles: true }));
}

export function enhanceSelect(select, options = {}) {
  if (!select || ENHANCED.has(select)) return null;
  const field = select.closest('.p-field');
  const box = select.closest('.p-field__box') || select.parentElement;
  const isPField = select.classList.contains('p-field__select') && !!field && !!box;
  const isPlain = !isPField && (
    options.plain === true ||
    select.dataset.cselectPlain === 'true' ||
    select.classList.contains('kbm-select') ||
    select.classList.contains('proker-select') ||
    select.classList.contains('proker-realisasi-quick-select') ||
    select.id?.startsWith('selForm')
  );
  if (!isPField && !isPlain) return null;

  // Wrapper UI
  if (box) box.classList.add('cselect-host');
  const wrap = document.createElement('div');
  wrap.className = 'cselect' + (isPlain ? ' cselect--plain' : '');
  wrap.dataset.cselectFor = select.id || '';
  // Select plain tidak punya .p-field; state floating ditaruh di .compact-input
  // bila ada, kalau tidak ya di wrapper itu sendiri.
  const host = field || select.closest('.compact-input') || wrap;
  if (isPlain) {
    wrap.classList.add(select.classList.contains('proker-realisasi-quick-select') ? 'cselect-inline' : 'cselect-block');
  }

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = isPField ? 'cselect-trigger p-field__input' : 'cselect-trigger cselect-trigger--plain';
  if (isPlain) {
    // jaga ukuran/nuansa kontrol asli
    trigger.classList.add(...Array.from(select.classList).filter(c => c !== 'cselect-native'));
  }
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', getLabelText(select));
  if (select.disabled) trigger.disabled = true;
  if (select.title) trigger.title = select.title;

  const valueEl = document.createElement('span');
  valueEl.className = 'cselect-value';
  const arrow = document.createElement('span');
  arrow.className = 'cselect-arrow material-symbols-outlined';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = 'expand_more';
  trigger.append(valueEl, arrow);

  const panel = document.createElement('div');
  panel.className = 'cselect-panel';
  panel.setAttribute('role', 'listbox');
  panel.tabIndex = -1;
  panel._cselectHome = { parent: wrap, next: null };
  panel._cselectField = host;
  panel._cselectTrigger = trigger;
  panel._cselectIsPlain = isPlain;

  wrap.append(trigger, panel);

  // Keep native select as source of truth but visually hidden (not display:none)
  select.classList.add('cselect-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  if (select.required) {
    select.dataset.cselectRequired = 'true';
    select.required = false; // avoid "not focusable" native validation block
  }

  // Insert UI after native select
  select.insertAdjacentElement('afterend', wrap);
  // hide old arrow if present
  const oldArrow = box?.querySelector?.('.p-field__select-arrow');
  if (oldArrow) oldArrow.classList.add('cselect-old-arrow');

  buildPanel(select, panel, valueEl);

  function open() {
    if (trigger.disabled || select.disabled) return;
    closeAll(panel);
    buildPanel(select, panel, valueEl);

    // Portal ke body agar tidak terpengaruh transform/overflow ancestor modal.
    if (panel.parentElement !== document.body) {
      document.body.appendChild(panel);
    }

    panel.classList.add('is-open');
    host.classList.add('cselect-open');
    wrap.classList.add('cselect-open');
    trigger.setAttribute('aria-expanded', 'true');
    positionPanel(trigger, panel);
    syncFloating(host, select);
    // scroll selected into view
    const selBtn = panel.querySelector('.cselect-option.is-selected') || panel.querySelector('.cselect-option:not([disabled])');
    selBtn?.scrollIntoView?.({ block: 'nearest' });
  }
  function close() {
    closePanel(panel);
  }
  function toggle() { panel.classList.contains('is-open') ? close() : open(); }

  trigger.addEventListener('click', (e) => { e.preventDefault(); toggle(); });
  trigger.addEventListener('focus', () => syncFloating(host, select));
  trigger.addEventListener('blur', () => syncFloating(host, select));
  trigger.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      if (!panel.classList.contains('is-open')) { open(); return; }
    }
    if (e.key === 'Escape') { e.preventDefault(); close(); trigger.focus(); return; }
    if (!panel.classList.contains('is-open')) return;
    const items = Array.from(panel.querySelectorAll('.cselect-option:not([disabled])'));
    if (!items.length) return;
    const currentIdx = items.findIndex(b => b.classList.contains('is-focused') || b.classList.contains('is-selected'));
    let nextIdx = currentIdx;
    if (e.key === 'ArrowDown') nextIdx = Math.min(items.length - 1, currentIdx + 1);
    else if (e.key === 'ArrowUp') nextIdx = Math.max(0, currentIdx - 1);
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = items.length - 1;
    else if (e.key === 'Enter' || e.key === ' ') {
      const focused = panel.querySelector('.cselect-option.is-focused') || panel.querySelector('.cselect-option.is-selected');
      if (focused) { e.preventDefault(); focused.click(); }
      return;
    } else return;
    e.preventDefault();
    items.forEach(b => b.classList.remove('is-focused'));
    items[nextIdx].classList.add('is-focused');
    items[nextIdx].scrollIntoView({ block: 'nearest' });
  });

  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('.cselect-option');
    if (!btn || btn.disabled) return;
    select.value = btn.dataset.value ?? '';
    // also mark selected on native options for consistency
    Array.from(select.options).forEach(o => { o.selected = o.value === select.value; });
    buildPanel(select, panel, valueEl);
    emitChange(select);
    close();
    trigger.focus();
  });

  // Keep in sync when code changes select.value/options
  select.addEventListener('change', () => { buildPanel(select, panel, valueEl); });
  const obs = new MutationObserver(() => { buildPanel(select, panel, valueEl); });
  obs.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['selected', 'disabled', 'value', 'label'] });
  OBSERVERS.set(select, obs);

  // Close on outside click / escape / scroll resize reposition
  const onDocClick = (e) => { if (!wrap.contains(e.target) && !panel.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape' && panel.classList.contains('is-open')) { close(); trigger.focus(); } };
  const onRelayout = () => {
    if (!panel.classList.contains('is-open')) return;
    if (!trigger.isConnected) { closePanel(panel); panel.remove(); return; }
    positionPanel(trigger, panel);
  };
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onRelayout);
  window.addEventListener('scroll', onRelayout, true); // capture scroll dari container mana pun (modal body dll)
  // modal body scroll (fallback eksplisit)
  const scrollParent = host.closest('.modal-body') || host.closest('.overflow-y-auto') || host.closest('.overflow-auto');
  scrollParent?.addEventListener('scroll', onRelayout, { passive: true });

  // disabled sync
  const syncDisabled = () => { trigger.disabled = !!select.disabled; wrap.classList.toggle('is-disabled', !!select.disabled); };
  syncDisabled();
  const disObs = new MutationObserver(syncDisabled);
  disObs.observe(select, { attributes: true, attributeFilter: ['disabled'] });

  // Public-ish refresh hook
  select._cselectRefresh = () => { buildPanel(select, panel, valueEl); syncDisabled(); syncFloating(host, select); };
  select._cselectOpen = open;
  select._cselectClose = close;

  ENHANCED.add(select);
  return { select, trigger, panel, refresh: select._cselectRefresh };
}

export function enhanceSelects(container = document, selector = '.p-field__select', options = {}) {
  const root = container?.querySelectorAll ? container : document;
  return Array.from(root.querySelectorAll(selector)).map(el => enhanceSelect(el, options)).filter(Boolean);
}

export function refreshSelect(select) {
  if (typeof select === 'string') select = document.getElementById(select) || document.querySelector(select);
  if (!select) return;
  if (select._cselectRefresh) select._cselectRefresh();
  else enhanceSelect(select);
}

// expose for non-module / inline handlers safety
if (typeof window !== 'undefined') {
  window.PPGCustomSelect = { enhanceSelect, enhanceSelects, refreshSelect, closeAll };
}
