// DOM helpers: icons, modals, toasts, prompts, charts, downloads.
import { esc } from './util.js';
import { t } from './i18n.js';
import { fx } from './feedback.js';

const P = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.5c2 .7 3.2 2.6 3.6 5.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  book: '<path d="M4 4h12a4 4 0 014 4v12H8a4 4 0 01-4-4z"/><path d="M8 8h8M8 12h6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 13A9 9 0 1111 3a7 7 0 0010 10z"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>', upload: '<path d="M12 20V8M7 13l5-5 5 5M5 4h14"/>', share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 11l7.6-3.8M8.2 13l7.6 3.8"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>', sync: '<path d="M20 11a8 8 0 00-14.6-4.4L4 8M4 13a8 8 0 0014.6 4.4L20 16"/><path d="M4 4v4h4M20 20v-4h-4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  install: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 7v7M9 11l3 3 3-3M10 18h4"/>',
  check: '<path d="M5 12l5 5L20 7"/>', alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  rupee: '<path d="M6 4h12M6 9h12M14 4c3 0 4 2 4 5s-2 5-5 5H7l8 7"/>', trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  palette: '<path d="M12 3a9 9 0 100 18c1 0 1.5-.8 1.5-1.6 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 005-5c0-4-4-7.4-9-7.4z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  sparkle: '<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>', cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9v.01M18 15v.01"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 018 0v3"/><path d="M12 15v2"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
  truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/>', layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', ledger: '<path d="M6 3h11a2 2 0 012 2v16H8a2 2 0 01-2-2z"/><path d="M6 19a2 2 0 012-2h11M10 8h6M10 12h6"/>',
  bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 016 0v2"/>', swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>', pocket: '<path d="M4 4h16v6a8 8 0 01-16 0z"/><path d="M8 10l4 4 4-4"/>',
  calc: '<rect x="4" y="2.500" width="16" height="19" rx="3"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16.500h.01M12 16.500h.01M16 16.500h.01"/>', bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', cart: '<path d="M3 4h2l2.500 11h10L20 7H6"/><circle cx="9" cy="19.500" r="1.200"/><circle cx="17" cy="19.500" r="1.200"/>', tool: '<path d="M14 6a4 4 0 015-3l-2.500 3 2 2 3-2.500a4 4 0 01-6 4L8 17a2.500 2.500 0 11-3-3z"/>',
  cup: '<path d="M4 9h13v6a5 5 0 01-5 5H9a5 5 0 01-5-5zM17 10h2a2 2 0 010 5h-2M8 3v3M12 3v3"/>', plug: '<path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 01-12 0zM12 17v5"/>', med: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M9 7V4h6v3M12 10.500v6M9 13.500h6"/>',
  heart: '<path d="M12 20S3 14 3 8.500A4.500 4.500 0 0112 6a4.500 4.500 0 019 2.500C21 14 12 20 12 20z"/>', thread: '<path d="M7 3h10M7 21h10M8 3v18M16 3v18M8 8l8-2M8 12l8-2M8 16l8-2"/>', film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>', tag: '<path d="M3 12V4h8l10 10-7 7z"/><path d="M7.500 8.500h.01"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>', bars: '<path d="M5 20v-8M12 20V4M19 20v-11" stroke-width="3.4"/>', line: '<path d="M3 17l5-6 5 3 8-9"/><path d="M3 21h18"/>', donut: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.500"/><path d="M12 3v5.500M15 14l4 3.500"/>', table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M10 4v16"/>',
  down: '<path d="M6 9l6 6 6-6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>', pie: '<path d="M12 3v9h9A9 9 0 1112 3z"/><path d="M16 3.900A9 9 0 0120.500 8.500"/>', left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', up: '<path d="M5 15l7-7 7 7"/>', down: '<path d="M5 9l7 7 7-7"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
};
export const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** toast(msg, kind, {action, onAction, ms}) — optional action button (e.g. Undo). */
export function toast(msg, kind = '', opts = {}) {
  const box = $('#toasts');
  const el = document.createElement('div');
  const cls = kind === 'money' ? 'good' : kind;
  el.className = `toast ${cls}`; el.setAttribute('role', 'status');
  el.innerHTML = `${cls === 'good' ? `<span class="t-ico">${icon('check')}</span>` : cls === 'bad' ? `<span class="t-ico">${icon('alert')}</span>` : ''}<span>${esc(msg)}</span>`;
  if (kind === 'money') fx.money(); else if (kind === 'good') fx.success(); else if (kind === 'bad') fx.error();
  box.appendChild(el);
  const hide = () => { el.classList.add('out'); setTimeout(() => el.remove(), 260); };
  if (opts.action) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = opts.action;
    b.onclick = async () => { b.disabled = true; hide(); await opts.onAction?.(); };
    el.appendChild(b);
  }
  setTimeout(hide, opts.ms || (opts.action ? 7000 : kind === 'bad' ? 6000 : 3200));
}

/* Swipe a bottom sheet down (or a side menu left) to close it. It follows the finger, springs back if the swipe is short,
   and never starts while the content is scrolled, while text is being selected, or from a slider or drawing area. */
export function swipeClose(panel, o) {
  var g = null, left = !!o.left, ax = left ? 'X' : 'Y';
  function move(d) { panel.style.transform = 'translate' + ax + '(' + (left ? -d : d) + 'px)'; }
  function scrolled(n) { for (; n && n !== panel.parentNode; n = n.parentNode) if (n.scrollTop > 0) return true; return false; }
  function size() { return (left ? panel.offsetWidth : panel.offsetHeight) || 1; }
  panel.addEventListener('touchstart', function (e) {
    if (g && g.on) { back(); return; }
    g = null;
    if (e.touches.length !== 1 || (o.on && !o.on())) return;
    var n = e.target, t = e.touches[0], ed = /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName);
    if ((ed && n === document.activeElement) || n.type === 'range' || (n.closest && n.closest('canvas,video,[data-noswipe]'))) return;
    var head = !!(o.head && n.closest && n.closest(o.head));
    if (!head && o.locked && o.locked()) return;
    g = { x: t.clientX, y: t.clientY, n: n, head: head, on: false, s: 0, d: 0, v: 0, p: 0, t: e.timeStamp };
  }, { passive: true });
  panel.addEventListener('touchmove', function (e) {
    if (!g) return;
    if (e.touches.length !== 1) { if (g.on) back(); g = null; return; }
    var t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y, d = left ? -dx : dy, c = Math.abs(left ? dy : dx);
    if (!g.on) {
      if (Math.abs(d) < 3 && c < 3) return;
      if (d <= 0 || c > d || !e.cancelable || (!left && !g.head && scrolled(g.n))) { g = null; return; }
      g.on = true; g.s = d; panel.style.animation = 'none'; panel.style.transition = 'none'; panel.style.willChange = 'transform';
    }
    e.preventDefault();
    var q = Math.max(0, d - g.s), dt = e.timeStamp - g.t;
    if (dt > 0) g.v = 0.6 * (q - g.p) / dt + 0.4 * g.v;
    g.p = g.d = q; g.t = e.timeStamp; move(q); if (o.fade) o.fade(Math.min(1, q / size()));
  }, { passive: false });
  function end(e) {
    if (!g || !g.on) { g = null; return; }
    var d = g.d, v = e.timeStamp - g.t > 90 ? 0 : g.v, h = size();
    if (e.type === 'touchend' && v > -0.1 && (d > Math.min(h * 0.33, 170) || (v > 0.45 && d > 18))) {
      g = null;
      var ms = Math.round(Math.max(130, Math.min(260, (h - d) / Math.max(v, 1.6))));
      var ae = document.activeElement; if (ae && panel.contains(ae) && ae.blur) ae.blur();
      panel.style.transition = 'transform ' + ms + 'ms cubic-bezier(.3,.6,.4,1)'; panel.style.pointerEvents = 'none'; move(h + 24);
      if (o.fade) o.fade(1, ms);
      setTimeout(function () { o.close(); }, ms);
    } else back();
  }
  function back() {
    g = null; panel.style.transition = 'transform 240ms cubic-bezier(.2,.9,.3,1)'; move(0); if (o.fade) o.fade(0, 240);
    setTimeout(function () { if (!g && panel.style.pointerEvents !== 'none') { panel.style.transition = panel.style.transform = panel.style.willChange = ''; } }, 260);
  }
  panel.addEventListener('touchend', end); panel.addEventListener('touchcancel', end);
}

/* Phone "Back" closes the open sheet or menu first, instead of changing the page behind it. */
let backGuard = false, guardHash = '';
export function guardBack() { if (!backGuard) { backGuard = true; guardHash = location.hash; try { history.pushState({ fmpSheet: 1 }, ''); } catch { backGuard = false; } } }
addEventListener('hashchange', () => { backGuard = Boolean(history.state?.fmpSheet); guardHash = location.hash; pageHash = location.hash; });
/* History is kept as [Home, page], so Back from any page opens Home, and Back on Home asks once before the app closes. */
const HOME = '#/overview'; const isHome = (h) => !h || h === '#' || h === '#/' || h.split('?')[0] === HOME;
let pageHash = location.hash, quiet = null, askTimer = 0;
/** Opens a page without piling up history. */
export function goTo(h) {
  const go = () => { if (location.hash !== h) location.replace(h); };
  if (history.state?.fmpBase) { clearTimeout(askTimer); location.hash = h; } // keep the Home entry under the page
  else if (history.state?.fmpSheet) { quiet = go; history.back(); } // a closed sheet left its entry: drop it first
  else go();
}
export function installBack({ fresh = false } = {}) {
  const how = performance.getEntriesByType?.('navigation')?.[0]?.type || 'navigate'; // a reload or a return keeps the entries made before
  if (fresh || how === 'navigate' || how === 'prerender') { const here = location.href; history.replaceState({ fmpBase: 1 }, '', location.href.split('#')[0] + HOME); history.pushState(null, '', here); }
  else if (history.state?.fmpBase) history.pushState(null, '', location.href);
  pageHash = location.hash;
  document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="#/"]'); if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target) return; e.preventDefault(); goTo(a.getAttribute('href')); });
}
function atHome(e) { // Back reached the Home entry at the bottom
  backGuard = false; guardHash = location.hash; const from = pageHash;
  const open = [...document.querySelectorAll('.modal-bg:not(.closing), .drawer-bg:not(.closing)')];
  if (open.length) { open.pop().dispatchEvent(new Event('sheet-close')); history.pushState(null, '', from ? location.href.split('#')[0] + from : location.href); pageHash = from; return; }
  if (!isHome(from)) { history.pushState(null, '', location.href); pageHash = location.hash; return; } // the hashchange that follows shows Home
  toast(t('backAgain'));
  clearTimeout(askTimer); askTimer = setTimeout(() => { if (history.state?.fmpBase) history.pushState(null, '', location.href); }, 2000);
}
addEventListener('popstate', (e) => {
  if (quiet) { const f = quiet; quiet = null; backGuard = Boolean(e.state?.fmpSheet); guardHash = location.hash; f(); return; }
  if (e.state?.fmpBase) { atHome(e); return; }
  if (backGuard && location.hash === guardHash) {
    backGuard = false;
    const open = [...document.querySelectorAll('.modal-bg:not(.closing), .drawer-bg:not(.closing)')];
    if (open.length) { open.pop().dispatchEvent(new Event('sheet-close')); if (open.length) guardBack(); } else history.back();
  } else { backGuard = Boolean(e.state?.fmpSheet); guardHash = location.hash; }
});
/* Link each visible label to its box: tapping the label opens the box, and screen readers read its name. */
let labelN = 0;
export function linkLabels(root) {
  root.querySelectorAll('.field > label:not([for])').forEach((l) => {
    if (l.querySelector('input,select,textarea')) return;
    const c = l.parentNode.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea');
    if (!c) return; if (!c.id) c.id = `fld${++labelN}`; l.htmlFor = c.id;
  });
}

/** Opens a modal; returns {el, close}. `onSubmit(form)` may throw to show an inline error. */
export function modal({ title, body, foot = '', wide = false, onSubmit, submitLabel = t('save'), onOpen }) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<form class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate>
    <span class="grabber" aria-hidden="true"></span><div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="btn icon ghost" data-close aria-label="${t('close')}">${icon('x')}</button></div>
    <div class="modal-body">${body}<p class="err" data-err role="alert"></p></div>
    <div class="modal-foot">${foot}${onSubmit ? `<button type="button" class="btn" data-close>${t('cancel')}</button><button type="submit" class="btn primary">${esc(submitLabel)}</button>` : ''}</div></form>`;
  document.body.appendChild(bg);
  const form = bg.querySelector('form');
  let closed = false;
  const close = () => {
    if (closed) return; closed = true; document.removeEventListener('keydown', onKey);
    if (!swiped) form.style.animation = '';
    bg.classList.add('closing'); setTimeout(() => bg.remove(), swiped ? 0 : 190);
  };
  let swiped = false, typed = false;
  form.addEventListener('input', () => { typed = true; });
  swipeClose(form, {
    head: '.grabber,.modal-head', on: () => getComputedStyle(form.querySelector('.grabber')).display !== 'none',
    locked: () => typed, // something is typed: only the top bar closes it, so a scroll never loses the entry
    close: () => { swiped = true; close(); },
    fade: (p, ms) => { bg.style.transition = ms ? `background-color ${ms}ms` : 'none'; bg.style.backgroundColor = `rgba(8,12,24,${(0.5 * (1 - p)).toFixed(3)})`; },
  });
  bg.addEventListener('sheet-close', () => close()); guardBack();
  const onKey = (e) => { if (e.key === 'Escape' && [...document.querySelectorAll('.modal-bg')].pop() === bg) close(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('click', (e) => { if ((e.target === bg && !typed) || e.target.closest('[data-close]')?.closest('.modal-bg') === bg) close(); });
  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit || busy) return;
    busy = true; const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try { const r = await onSubmit(form); if (r !== false) close(); } catch (err) {
      form.querySelector('[data-err]').textContent = err.message || String(err); fx.error();
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    } finally { busy = false; btn.disabled = false; }
  });
  fx.open();
  onOpen?.(form, close); linkLabels(form);
  // Autofocus only on PCs (no surprise keyboard on phones) and never steal focus from a field the user already picked.
  if (!matchMedia('(pointer: coarse)').matches) {
    requestAnimationFrame(() => { if (!form.contains(document.activeElement)) form.querySelector('input:not([type=hidden]):not([readonly]),select,textarea')?.focus({ preventScroll: true }); });
  }
  return { el: form, close };
}

/** Prompt for a mandatory reason (edits / reversals). Resolves to string or null. */
export function askReason(title, help = '') {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title, body: `${help ? `<p class="muted">${esc(help)}</p>` : ''}<div class="field"><label>${t('reason')} *</label><textarea name="reason" required minlength="3"></textarea></div>`,
      onSubmit: (f) => { const r = f.reason.value.trim(); if (r.length < 3) throw new Error('Please enter a reason (min 3 characters)'); done = true; resolve(r); },
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) resolve(null); } });
    obs.observe(document.body, { childList: true });
  });
}
export function confirmBox(title, msg, okLabel = 'OK') {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({ title, body: `<p>${esc(msg)}</p>`, submitLabel: okLabel, onSubmit: () => { done = true; resolve(true); } });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) resolve(false); } });
    obs.observe(document.body, { childList: true });
  });
}

export const emptyState = (msg, actionHtml = '', ic = 'sparkle') => `<div class="empty"><div class="e-ico">${icon(ic)}</div><p>${esc(msg)}</p>${actionHtml}</div>`;

/** Bottom sheet / dialog without a form (menus, info). Returns {el, close}. */
export function sheet(title, body) {
  return modal({ title, body });
}

const AV = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#64748b'];
export const avatar = (name = '', key = '') => {
  const ini = String(name).trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase() || '?';
  let h = 0; for (const c of String(key || name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="avatar" style="background:${AV[h % AV.length]}" aria-hidden="true">${esc(ini)}</span>`;
};

export function download(filename, data, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---- lazily loaded local libraries (precached by the service worker, so they work offline) ----
const libs = {};
export function loadScript(src) {
  return (libs[src] ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = res; s.onerror = () => { delete libs[src]; rej(new Error(`Could not load ${src}`)); };
    document.head.appendChild(s);
  }));
}
export const ensureChart = () => (globalThis.Chart ? Promise.resolve() : loadScript('./chart.umd.min.js'));
export const ensureJsPdf = () => (globalThis.jspdf?.jsPDF ? Promise.resolve() : loadScript('./jspdf.umd.min.js'));

// ---- charts (Chart.js UMD loaded locally) ----
const charts = new Map();
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export const palette = () => [css('--a-600'), css('--a-400'), '#10b981', '#0ea5e9', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#94a3b8'];
/** Drop-down that shows the chosen graph and lists the others. kinds: [[key, text key, icon]] */
export function graphMenu(kinds, cur, { attr = 'vt', raw = false, label = 'vwPick' } = {}) {
  const c = kinds.find(([k]) => k === cur) || kinds[0]; if (!menuOn) installMenus(); const tx = (l) => (raw ? l : t(l));
  return `<div class="vw-dd"><button type="button" class="vw-btn" data-vdd aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t(label))}: ${esc(tx(c[1]))}">${icon(c[2])}<span>${esc(tx(c[1]))}</span>${icon('down')}</button><div class="vw-menu" role="menu" aria-label="${esc(t(label))}" hidden>${kinds.map(([k, l, i]) => `<button type="button" role="menuitemradio" aria-checked="${k === cur}" data-${attr}="${k}">${icon(i)}<span>${esc(tx(l))}</span>${k === cur ? icon('check') : ''}</button>`).join('')}</div></div>`;
}
let menuOn = false;
function installMenus() {
  menuOn = true; const open = () => document.querySelector('.vw-menu:not([hidden])');
  const shut = (focus) => { const m = open(); if (!m) return; m.hidden = true; const b = m.previousElementSibling; b.setAttribute('aria-expanded', 'false'); if (focus) b.focus({ preventScroll: true }); };
  document.addEventListener('click', (e) => { // capture: a tap outside only closes the list
    const b = e.target.closest('[data-vdd]'); const m = b?.nextElementSibling; const was = open(); if (was && !was.contains(e.target)) { shut(); if (!b) { e.preventDefault(); e.stopPropagation(); } }
    if (!m || m === was) return; m.hidden = false; b.setAttribute('aria-expanded', 'true'); m.classList.remove('l'); const r = m.getBoundingClientRect(); if (r.left < 8) m.classList.add('l'); m.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true }); m.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, true);
  document.addEventListener('keydown', (e) => { const m = open(); if (!m) return; if (e.key === 'Escape') { e.stopPropagation(); shut(true); } else if (e.key === 'Tab') shut(); else if (/Arrow(Up|Down)/.test(e.key)) { e.preventDefault(); const L = [...m.children]; L[(L.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length].focus(); } }, true);
}
/** Every graph gets a small drop-down above it: bar, line, pie or table. The choice is remembered on this device. */
const isTime = (l) => l.length > 1 && l.every((x) => /^\d{2}[-/]\d{2}$|^\d{4}-\d{2}$|^\p{L}{3,4}\.? \d{2}$|^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)$/u.test(x));
export function chart(canvasId, src) {
  const el = document.getElementById(canvasId); const box = el?.closest('.chart-box'); if (!box) { drawChart(canvasId, src); return; }
  const labels = src.data.labels.map(String); const sets = src.data.datasets; const base = src.type === 'doughnut' ? 'pie' : src.type; const time = isTime(labels);
  const kinds = [['bar', 'vwBar', 'bars'], ...(time ? [['line', 'vwLine', 'line']] : []), ...(base === 'pie' || (sets.length === 1 && !time && labels.length <= 12) ? [['pie', 'vwPie', 'donut']] : []), ['table', 'vwTable', 'table']];
  const key = `fmp.view.${canvasId}`; let cur = base; try { const v = localStorage.getItem(key); if (kinds.some(([k]) => k === v)) cur = v; } catch { /* private mode */ }
  const paint = (animate) => {
    box.previousElementSibling?.classList.contains('vw-mini') && box.previousElementSibling.remove(); box.nextElementSibling?.classList.contains('vw-tb') && box.nextElementSibling.remove();
    box.insertAdjacentHTML('beforebegin', `<div class="vw-mini">${graphMenu(kinds, cur)}</div>`);
    const bar = box.previousElementSibling; bar.onclick = (e) => { const b = e.target.closest('[data-vt]'); if (!b) return; cur = b.dataset.vt; try { localStorage.setItem(key, cur); } catch { /* private mode */ } paint(true); box.previousElementSibling.querySelector('[data-vdd]').focus({ preventScroll: true }); };
    box.hidden = cur === 'table'; if (cur === 'table') { charts.get(canvasId)?.destroy(); charts.delete(canvasId); box.insertAdjacentHTML('afterend', chartTable(labels, sets)); return; }
    if (cur === base) { drawChart(canvasId, { ...src, options: { ...src.options } }); return; }
    const pal = palette(); const one = (d, i) => (Array.isArray(d.backgroundColor) ? pal[i] : d.backgroundColor || d.borderColor || pal[i]);
    if (cur === 'pie') drawChart(canvasId, { type: 'doughnut', data: { labels, datasets: [{ label: sets[0].label, data: sets[0].data.map((v) => Math.max(0, v)), backgroundColor: labels.map((_, i) => pal[i % pal.length]) }] }, options: { cutout: '62%' } });
    else drawChart(canvasId, { type: cur, data: { labels, datasets: sets.map((d, i) => (cur === 'line' ? { label: d.label, data: d.data, yAxisID: d.yAxisID, borderColor: one(d, i), backgroundColor: one(d, i), pointRadius: labels.length < 3 ? 5 : 0, fill: false } : { label: d.label, data: d.data, yAxisID: d.yAxisID, backgroundColor: base === 'pie' ? labels.map((_, j) => (Array.isArray(d.backgroundColor) ? d.backgroundColor[j % d.backgroundColor.length] : pal[j % pal.length])) : one(d, i) })) },
      options: { scales: base === 'pie' ? { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: 'transparent' } } } : src.options?.scales, plugins: base === 'pie' ? { legend: { display: false } } : src.options?.plugins } });
  };
  paint();
}
function chartTable(labels, sets) {
  const f = (v, rs) => `${rs ? '₹' : ''}${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`; const rs = sets.map((d) => /₹/.test(d.label || '') || d.rupee); const nm = (d) => esc(String(d.label || '').replace(/\s*₹\s*/g, '').trim() || t(d.rupee || /₹/.test(d.label || '') ? 'amount' : 'total'));
  const add = sets.map((d) => !d.avg); return `<div class="table-wrap vw-tb"><table class="vw-t"><thead><tr><th></th>${sets.map((d) => `<th class="num">${nm(d)}</th>`).join('')}</tr></thead><tbody>${labels.map((l, i) => (sets.some((d) => d.data[i]) ? `<tr><td>${esc(l)}</td>${sets.map((d, j) => `<td class="num">${f(d.data[i], rs[j])}</td>`).join('')}</tr>` : '')).join('')}</tbody>${add.every(Boolean) ? `<tfoot><tr><td>${esc(t('total'))}</td>${sets.map((d, j) => `<td class="num">${f(d.data.reduce((s, v) => s + (Number(v) || 0), 0), rs[j])}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
}
function drawChart(canvasId, config) {
  if (!globalThis.Chart) { ensureChart().then(() => drawChart(canvasId, config)).catch((e) => console.warn(e)); return; }
  const el = document.getElementById(canvasId);
  if (!el) return;
  charts.get(canvasId)?.destroy();
  const ink = css('--ink-2'); const line = css('--line');
  Chart.defaults.color = ink; Chart.defaults.borderColor = line; Chart.defaults.font.family = 'Inter, "Noto Deva", system-ui, sans-serif'; Chart.defaults.font.size = 12;
  Chart.defaults.elements.bar.borderRadius = 6; Chart.defaults.elements.bar.borderSkipped = false;
  Chart.defaults.elements.line.borderWidth = 2.5; Chart.defaults.elements.line.tension = 0.35; Chart.defaults.elements.line.cubicInterpolationMode = 'monotone';
  Chart.defaults.elements.point.radius = 0; Chart.defaults.elements.point.hoverRadius = 5;
  Chart.defaults.elements.arc.borderWidth = 0; Chart.defaults.plugins.tooltip.padding = 10; Chart.defaults.plugins.tooltip.cornerRadius = 10;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  config.options = { responsive: true, maintainAspectRatio: false, animation: { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, ...(config.options?.plugins || {}) }, ...config.options };
  charts.set(canvasId, new Chart(el, config));
}
export const destroyCharts = () => { for (const c of charts.values()) c.destroy(); charts.clear(); };

/** Read a picked image, downscale & JPEG-compress it (bill photos, logo). */
export function compressImage(file, maxSide = 1280, quality = 0.62) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image')); };
    img.src = url;
  });
}

export const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(label ?? v)}</option>`;
export const field = (label, inner, cls = '') => `<div class="field ${cls}"><label>${esc(label)}</label>${inner}</div>`;


/** Animate numbers (₹ amounts and counts) from 0 to their value — used on dashboards. */
export function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const txt = el.textContent;
    const m = txt.match(/^(-?)(₹?)([\d,]+(?:\.\d+)?)$/);
    if (!m) return;
    const target = parseFloat(m[3].replace(/,/g, ''));
    if (!target) return;
    const dec = (m[3].split('.')[1] || '').length;
    const fmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const t0 = performance.now(); const dur = 700;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      el.textContent = `${m[1]}${m[2]}${fmt.format(target * e)}`;
      if (k < 1) requestAnimationFrame(step); else el.textContent = txt;
    };
    requestAnimationFrame(step);
  });
}

export const CAT_COLORS = ['#6366f1', '#10b981', '#f43f5e', '#f59e0b', '#8b5cf6', '#0ea5e9', '#ec4899', '#14b8a6', '#f97316', '#84cc16', '#06b6d4', '#a855f7'];
export const catColor = (name = '') => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return CAT_COLORS[h % CAT_COLORS.length]; };

// ---------------------------------------------------------------- scrollable tab rows: ‹ › arrows
// Any row of tabs / chips that is wider than the screen gets arrow buttons (needed on a PC with a mouse;
// on phones you can also swipe). The mouse wheel scrolls the row sideways too.
const SCROLLERS = '.tabs, .dues-chips, .period-chips, .pills.scroll';
function updateArrows(wrap) {
  const sc = wrap.querySelector(':scope > .hs-track'); if (!sc) return;
  const over = sc.scrollWidth - sc.clientWidth > 2;
  wrap.classList.toggle('overflowing', over);
  const left = over && sc.scrollLeft > 2; const right = over && sc.scrollLeft < sc.scrollWidth - sc.clientWidth - 2;
  wrap.querySelector('.hs-prev').hidden = !left; wrap.querySelector('.hs-next').hidden = !right;
  wrap.classList.toggle('can-left', left); wrap.classList.toggle('can-right', right);
}
const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((es) => es.forEach((e) => { const w = e.target.closest('.hs-wrap'); if (w) updateArrows(w); })) : null;
export function enhanceScrollers(root = document) {
  root.querySelectorAll(SCROLLERS).forEach((sc) => {
    if (sc.closest('.hs-wrap') || sc.closest('.modal-foot')) return;
    const wrap = document.createElement('div'); wrap.className = `hs-wrap ${sc.classList.contains('tabs') ? 'is-tabs' : ''}`;
    sc.parentNode.insertBefore(wrap, sc); wrap.appendChild(sc); sc.classList.add('hs-track');
    const mk = (cls, label, dir) => { const b = document.createElement('button'); b.type = 'button'; b.className = `hs-arrow ${cls}`; b.setAttribute('aria-label', label); b.title = label; b.hidden = true;
      b.innerHTML = dir < 0 ? '‹' : '›'; b.onclick = () => sc.scrollBy({ left: dir * Math.max(160, sc.clientWidth * 0.7), behavior: 'smooth' }); return b; };
    wrap.prepend(mk('hs-prev', 'Scroll left', -1)); wrap.append(mk('hs-next', 'Scroll right', 1));
    sc.addEventListener('scroll', () => updateArrows(wrap), { passive: true });
    sc.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && sc.scrollWidth > sc.clientWidth + 2) { const before = sc.scrollLeft; sc.scrollLeft += e.deltaY; if (sc.scrollLeft !== before) e.preventDefault(); } }, { passive: false });
    ro?.observe(sc);
    const act = sc.querySelector('.active, .on, [aria-selected="true"]');
    if (act && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = Math.max(0, act.offsetLeft - (sc.clientWidth - act.offsetWidth) / 2);
    updateArrows(wrap);
  });
}
let hsQueued = false;
export function watchScrollers() {
  const run = () => { hsQueued = false; enhanceScrollers(); };
  new MutationObserver(() => { if (!hsQueued) { hsQueued = true; requestAnimationFrame(run); } }).observe(document.body, { childList: true, subtree: true });
  run();
}
