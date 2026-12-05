// Back Pocket — shared UI helpers: escaping, icons, sheets, dialogs, toasts.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const icon = {
  back: '<svg width="13" height="21" viewBox="0 0 13 21" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 2L2.5 10.5 11 19"/></svg>',
  chev: '<svg class="chev" width="8" height="13" viewBox="0 0 8 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 1.5l5 5-5 5"/></svg>',
  plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>',
  gear: '<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h.1a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1z"/></svg>',
  heart: '<svg width="22" height="20" viewBox="0 0 24 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5S2 14.4 2 7.6A5.1 5.1 0 0 1 12 5.4a5.1 5.1 0 0 1 10 2.2c0 6.8-10 12.9-10 12.9z"/></svg>',
  heartFill: '<svg width="15" height="14" viewBox="0 0 24 22" fill="currentColor" aria-hidden="true"><path d="M12 20.5S2 14.4 2 7.6A5.1 5.1 0 0 1 12 5.4a5.1 5.1 0 0 1 10 2.2c0 6.8-10 12.9-10 12.9z"/></svg>',
  play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
  pause: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg>',
  share: '<svg width="21" height="23" viewBox="0 0 22 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 15V2M6.5 6.5 11 2l4.5 4.5M7 10H4.5A1.5 1.5 0 0 0 3 11.5v9A1.5 1.5 0 0 0 4.5 22h13a1.5 1.5 0 0 0 1.5-1.5v-9a1.5 1.5 0 0 0-1.5-1.5H15"/></svg>',
  stage: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4"/></svg>',
  sidebar: '<svg width="24" height="20" viewBox="0 0 24 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="1" y="1" width="22" height="18" rx="3"/><path d="M9 1v18"/></svg>',
  x: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" style="color:var(--secondary)"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  undo: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
  trash: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  left: '<svg width="9" height="15" viewBox="0 0 9 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 1.5l-6 6 6 6"/></svg>',
  right: '<svg width="9" height="15" viewBox="0 0 9 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 1.5l6 6-6 6"/></svg>',
  handle: '<svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M1 1h16M1 6h16M1 11h16"/></svg>',
  minusCircle: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7 12h10" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>',
  warn: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l10 18H2z" fill="var(--warn)"/><path d="M12 9v5M12 16.8v.2" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  check: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--ok)"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tick: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  up: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  down: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>'
};

const overlay = () => document.getElementById('overlay');

// Bottom sheet (phone) / centered panel (iPad). Returns {el, close}.
export function sheet(html, { onClose, className = '' } = {}) {
  const root = overlay();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const el = document.createElement('div');
  el.className = 'sheet ' + className;
  el.setAttribute('role', 'dialog');
  el.innerHTML = html;
  root.append(scrim, el);
  requestAnimationFrame(() => { scrim.classList.add('show'); el.classList.add('show'); });
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    scrim.classList.remove('show'); el.classList.remove('show');
    setTimeout(() => { scrim.remove(); el.remove(); }, 260);
    onClose && onClose();
  };
  scrim.addEventListener('click', close);
  el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  swipeToClose(el, scrim, close);
  return { el, close };
}

// Drag a sheet down to dismiss it: from the grabber or header, or from the content when it's
// scrolled to the top. Let go past ~110px (or flick) and it closes; otherwise it springs back.
function swipeToClose(el, scrim, close) {
  let d = null;
  const body = () => el.querySelector('.sheet-b');
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('input, textarea, select')) { d = null; return; }
    const b = body(), onHandle = !!e.target.closest('.grabber, .sheet-h');
    if (!onHandle && b && b.contains(e.target) && b.scrollTop > 0) { d = null; return; }
    d = { y: e.touches[0].clientY, t: Date.now(), dy: 0, moving: false };
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (!d) return;
    const dy = e.touches[0].clientY - d.y;
    if (!d.moving) { if (dy < -4) { d = null; return; } if (dy < 8) return; d.moving = true; }
    e.preventDefault();
    d.dy = Math.max(0, dy);
    el.style.transition = 'none'; el.style.transform = `translateY(${d.dy}px)`;
    scrim.style.opacity = String(Math.max(0, 1 - d.dy / 400));
  }, { passive: false });
  const end = () => {
    if (!d || !d.moving) { d = null; return; }
    const fast = d.dy / Math.max(1, Date.now() - d.t) > 0.6, far = d.dy > 110;
    d = null;
    el.style.transition = ''; scrim.style.opacity = '';
    if (far || fast) { el.style.transform = 'translateY(100%)'; close(); }
    else el.style.transform = '';
  };
  el.addEventListener('touchend', end, { passive: true });
  el.addEventListener('touchcancel', end, { passive: true });
}

// iOS-style alert. buttons: [{text, value, style:'cancel'|'danger'|'strong'}]. Resolves with value.
export function dialog(title, message, buttons) {
  return new Promise(resolve => {
    const root = overlay();
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    const el = document.createElement('div');
    el.className = 'dialog';
    el.setAttribute('role', 'alertdialog');
    el.innerHTML = `<div class="dm"><h4>${esc(title)}</h4>${message ? `<p>${esc(message)}</p>` : ''}</div><div class="db">${buttons.map((b, i) => `<button data-i="${i}" class="${b.style || ''}">${esc(b.text)}</button>`).join('')}</div>`;
    root.append(scrim, el);
    requestAnimationFrame(() => { scrim.classList.add('show'); el.classList.add('show'); });
    el.addEventListener('click', e => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      scrim.remove(); el.remove(); resolve(buttons[Number(b.dataset.i)].value);
    });
  });
}

export const confirmDanger = (title, message, action) => dialog(title, message, [{ text: 'Cancel', value: false }, { text: action, value: true, style: 'danger strong' }]);

let toastTimer;
export function toast(text, ms = 2200) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = text; el.setAttribute('role', 'status');
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), ms);
}

export function fmtDate(iso, opts = { month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!iso) return '';
  const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
  return d.toLocaleDateString(undefined, opts);
}

export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const isLandscapeTablet = () => window.matchMedia('(min-width: 1000px) and (orientation: landscape)').matches;
export const isTablet = () => window.matchMedia('(min-width: 700px)').matches;
