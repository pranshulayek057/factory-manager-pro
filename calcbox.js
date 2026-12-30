// Calculator for every amount, rate and quantity field.
// Keyboard: type 250+180 and press Enter. Phone: + − × ÷ buttons under the field. Both: the calculator button opens a full keypad.
import { esc } from './util.js';
import { t } from './i18n.js';
import { modal, icon } from './dom.js';
import { fx } from './feedback.js';
import { isSum, workOut } from './sums.js';

const isAmt = (n) => n?.tagName === 'INPUT' && n.getAttribute('inputmode') === 'decimal' && !n.readOnly && !n.disabled;
const hasIcon = (n) => isAmt(n) && getComputedStyle(n).getPropertyValue('--cx').trim() === '1';
const isQty = (n) => /qty|reorder/i.test(n.name || n.dataset.l || '') || 'g' in n.dataset;
const mayMinus = (n) => /-\d/.test(n.placeholder); // stock correction and adjustment fields say "e.g. -5"
const touch = () => matchMedia('(pointer: coarse)').matches;
const round = (v, n) => { const p = isQty(n) ? 3 : 2; return Number(`${Math.round(Number(`${Math.abs(v).toFixed(8)}e${p}`))}e-${p}`) * (v < 0 ? -1 : 1) || 0; };
const show = (v, n) => `${isQty(n) ? '' : '₹'}${v.toLocaleString('en-IN', { maximumFractionDigits: 3 })}`;
const plain = (v) => String(v);
let settings = () => ({}); let strip = null; let own = false; let bye = 0; let down = false;

/** The answer for a field, or a message when the sum cannot be used. */
function answer(n, s = n.value) {
  const v = workOut(s); if (!Number.isFinite(v)) return { err: t('cxBad') }; const r = round(v, n);
  return r < 0 && !mayMinus(n) ? { err: t('cxMinus') } : { v: r };
}
const fire = (n, types) => { own = true; try { types.forEach((x) => n.dispatchEvent(new Event(x, { bubbles: true }))); } finally { own = false; } };
/** Writes the sum into Notes, when that is switched on in Settings. */
function toNotes(n, sum, v) {
  if (!settings().calcNotes || n.name !== 'amount' || !n.form) return; const box = n.form.elements.notes || n.form.elements.note; if (!box || box.readOnly) return;
  const line = `${String(sum).replace(/\s+/g, '').replace(/[xX*×]/g, ' × ').replace(/[/÷]/g, ' ÷ ').replace(/\+/g, ' + ').replace(/(?!^)[-−–]/g, ' − ')} = ${plain(v)}`; const old = n._cxLine;
  box.value = old && box.value.includes(old) ? box.value.replace(old, line) : [box.value.trim(), line].filter(Boolean).join('; '); n._cxLine = line;
}
function put(n, v, sum, types) { n.value = plain(v); toNotes(n, sum, v); fire(n, types); n.classList.remove('cx-bad', 'cx-ok'); void n.offsetWidth; n.classList.add('cx-ok'); setTimeout(() => n.classList.remove('cx-ok'), 700); }
/** Replaces the typed sum with its answer. False when the sum is not complete. */
function settle(n, types = ['input', 'change']) {
  if (!isAmt(n) || !isSum(n.value)) return true; const a = answer(n);
  if (a.err) { n.classList.add('cx-bad'); if (strip?.n !== n) openStrip(n); if (strip) paint(a.err); return false; }
  put(n, a.v, n.value, types); if (strip?.n === n) paint(); return true;
}

// ---------------------------------------------------------------- the row under the field
function place(n, el) {
  const td = n.closest('td'); if (td) { const tr = document.createElement('tr'); tr.className = 'cx-tr'; tr.innerHTML = '<td colspan="99"></td>'; tr.firstChild.appendChild(el); td.parentElement.after(tr); return tr; }
  let host = n.closest('.amount-in') || n.closest('.field') || n;
  if (host.classList.contains('field') && host.clientWidth >= 250) { n.after(el); return el; }
  while (host.parentElement && host.parentElement.clientWidth < 250 && !host.parentElement.matches('form,.modal-body')) host = host.parentElement;
  const y = host.offsetTop + host.offsetHeight / 2; let last = host; for (let s = host.nextElementSibling; s && s.offsetHeight && s.offsetTop < y; s = s.nextElementSibling) last = s; // below the whole line, so nothing beside the field moves
  last.after(el); return el;
}
/** Runs a layout change a little later, and never while a finger or the mouse is down: a button must not move under it. */
function later(fn) { clearTimeout(bye); bye = setTimeout(() => (down ? later(fn) : fn()), 260); }
function closeStrip() { clearTimeout(bye); strip?.root.remove(); strip = null; }
function openStrip(n) {
  closeStrip(); const el = document.createElement('div'); const tch = touch(); el.className = `cx-row ${tch ? 'tch' : ''}`; el.setAttribute('role', 'group'); el.setAttribute('aria-label', t('cxTitle'));
  el.innerHTML = `${tch ? [['+', '+', 'cxPlus'], ['-', '−', 'cxSub'], ['*', '×', 'cxTimes'], ['/', '÷', 'cxDiv']].map(([o, s, l]) => `<button type="button" tabindex="-1" data-co="${o}" aria-label="${esc(t(l))}">${s}</button>`).join('') : ''}<button type="button" tabindex="-1" class="cx-eq" data-ceq></button>${tch && !hasIcon(n) ? `<button type="button" tabindex="-1" data-cop aria-label="${esc(t('cxOpen'))}">${icon('calc')}</button>` : ''}<span class="cx-msg" role="status"></span>`;
  // the field keeps its cursor and the phone keyboard stays open while these buttons are used
  for (const x of ['pointerdown', 'mousedown']) el.addEventListener(x, (e) => { if (x === 'mousedown' || e.pointerType === 'mouse') e.preventDefault(); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; if (document.activeElement !== n) n.focus({ preventScroll: true });
    if (b.dataset.co) type(n, { '*': '×', '/': '÷' }[b.dataset.co] || b.dataset.co); else if ('cop' in b.dataset) openCalc(n); else settle(n);
  });
  strip = { n, el, root: place(n, el) }; paint();
  setTimeout(() => { if (strip?.el === el) el.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, tch ? 320 : 0); // after the phone keyboard has opened
}
function paint(err = '') {
  const { n, el } = strip; const sum = isSum(n.value); const a = sum ? answer(n) : null; const eq = el.querySelector('.cx-eq'); const ok = Boolean(a && !a.err);
  eq.hidden = !ok && !touch(); eq.disabled = !ok; eq.innerHTML = ok ? `= ${esc(show(a.v, n))}${touch() ? '' : ` <kbd>Enter</kbd>`}` : '='; el.querySelector('.cx-msg').textContent = err;
  if (!err) n.classList.remove('cx-bad'); el.style.visibility = !touch() && !sum && !err ? 'hidden' : ''; if (el.style.visibility) later(() => { if (strip?.n === n && !isSum(n.value) && !touch()) closeStrip(); });
}
/** Adds a sign where the cursor is. A second sign replaces the first one. */
function type(n, s) {
  let a = n.selectionStart ?? n.value.length; const b = n.selectionEnd ?? a; if (!n.value.slice(0, a).trim() && s !== '-') return;
  if (a === b && /[-+×÷*/xX−–]/.test(n.value[a - 1] || '')) a--; n.setRangeText(s, a, b, 'end'); fire(n, ['input']); if (strip) paint();
}

// ---------------------------------------------------------------- the full calculator
export function openCalc(n) {
  if (document.querySelector('.cxm')) return; closeStrip(); if (touch()) n.blur();
  let x = String(n.value || '').replace(/[*xX]/g, '×').replace(/\//g, '÷').replace(/[,\s]/g, ''); let fresh = Boolean(x) && !isSum(x); const name = (n.labels?.[0]?.textContent || n.getAttribute('aria-label') || t('amount')).replace(/\s*\*\s*$/, '').trim();
  const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '⌫', '+', 'C', '(', ')', '%']; const words = { '÷': 'cxDiv', '×': 'cxTimes', '-': 'cxSub', '+': 'cxPlus', '⌫': 'cxBack', C: 'cxClear', '%': 'cxPct' };
  const md = modal({ title: `${t('cxTitle')} · ${name}`, body: `<div class="cx-scr"><div class="cx-sum" dir="ltr"></div><div class="cx-ans" aria-live="polite"></div></div><div class="cx-pad">${keys.map((k) => `<button type="button" data-ck="${k}" class="${/[÷×+-]/.test(k) ? 'op' : /[C⌫()%]/.test(k) ? 'fn' : ''}" ${words[k] ? `aria-label="${esc(t(words[k]))}"` : ''}>${k === '-' ? '−' : k}</button>`).join('')}</div>`,
    foot: `<button type="button" class="btn" data-close>${esc(t('cancel'))}</button><button type="button" class="btn primary" data-cuse></button>` });
  md.el.classList.add('cxm'); const use = md.el.querySelector('[data-cuse]'); const val = () => (x ? answer(n, x) : { v: 0, none: true });
  const draw = () => {
    const a = val(); const done = isSum(x); md.el.querySelector('.cx-sum').textContent = (x || '0').replace(/([+×÷]|(?!^)-)/g, ' $1 ').replace(/-/g, '−').replace(/\s+/g, ' '); const s = md.el.querySelector('.cx-sum'); s.scrollLeft = s.scrollWidth;
    md.el.querySelector('.cx-ans').textContent = a.err ? (/[-+×÷(.]$/.test(x) ? '…' : a.err) : `${done ? '= ' : ''}${show(a.v, n)}`; use.textContent = a.err || a.none ? t('cxUse0') : `${t('cxUse0')} ${show(a.v, n)}`; use.disabled = Boolean(a.err || a.none);
  };
  const key = (k) => {
    if (k === 'C') x = ''; else if (k === '⌫') x = x.slice(0, -1);
    else if (/[+×÷-]/.test(k)) { if (!x && k !== '-') return; x = /[+×÷-]$/.test(x) ? x.slice(0, -1) + k : x + k; }
    else if (k === '%') { if (!/[\d)]$/.test(x)) return; x += k; }
    else if (k === '.') { if (fresh) x = ''; if (/\d*\.\d*$/.test(x.match(/[\d.]*$/)[0]) ) return; x += /\d$/.test(x) ? '.' : '0.'; }
    else { if (fresh && /[\d(]/.test(k)) x = ''; if (/\d/.test(k) && /[%)]$/.test(x)) x += '×'; if (k === '(' && /[\d%).]$/.test(x)) x += '×'; if (x.length < 60) x += k; }
    fresh = false; draw();
  };
  const finish = () => { const a = val(); if (a.err || a.none) return; const live = n.isConnected; if (live) { if (isSum(x)) put(n, a.v, x, ['input', 'change']); else { n.value = plain(a.v); fire(n, ['input', 'change']); } } off(); md.close(); if (live && !touch()) setTimeout(() => { n.focus({ preventScroll: true }); }, 210); };
  const onKey = (e) => {
    if (!md.el.isConnected) { off(); return; } if ([...document.querySelectorAll('.modal-bg:not(.closing)')].pop() !== md.el.parentElement || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = { '*': '×', x: '×', X: '×', '/': '÷', Backspace: '⌫', Delete: 'C', ',': '.' }[e.key] || e.key;
    if (e.key === 'Enter' || e.key === '=') { if (e.key === 'Enter' && document.activeElement?.closest?.('[data-close]')) return; e.preventDefault(); e.stopPropagation(); finish(); } else if (keys.includes(k)) { e.preventDefault(); e.stopPropagation(); key(k); }
  };
  const off = () => document.removeEventListener('keydown', onKey, true); document.addEventListener('keydown', onKey, true);
  md.el.querySelector('.cx-pad').addEventListener('click', (e) => { const b = e.target.closest('[data-ck]'); if (b) { key(b.dataset.ck); } });
  use.onclick = finish; md.el.addEventListener('submit', (e) => { e.preventDefault(); }); draw();
}

/** Switches the calculator on for the whole app. getSettings gives the current settings. */
export function installCalcBox(getSettings) {
  settings = getSettings; document.addEventListener('pointerdown', () => { down = true; }, true); for (const x of ['pointerup', 'pointercancel']) document.addEventListener(x, () => { down = false; }, true);
  const onIcon = (e) => { const n = e.target; if (!hasIcon(n)) return false; const r = n.getBoundingClientRect(); return e.clientX > r.right - (n.offsetWidth < 180 ? 32 : 42) && e.clientX <= r.right + 1 && (e.clientX || e.clientY); };
  document.addEventListener('mousedown', (e) => { if (onIcon(e)) e.preventDefault(); }, true); // the calculator opens without the phone keyboard
  document.addEventListener('mousemove', (e) => { if (isAmt(e.target)) e.target.style.cursor = onIcon(e) ? 'pointer' : ''; }, { passive: true });
  document.addEventListener('click', (e) => { if (onIcon(e)) { e.preventDefault(); openCalc(e.target); } }, true);
  document.addEventListener('focusin', (e) => { const n = e.target; if (strip && strip.n !== n && !strip.el.contains(n)) { const old = strip; later(() => { if (strip === old && !old.n.classList.contains('cx-bad')) closeStrip(); if (isAmt(document.activeElement) && touch() && strip?.n !== document.activeElement) openStrip(document.activeElement); }); } else if (isAmt(n) && !strip && touch()) openStrip(n); else if (strip?.n === n) clearTimeout(bye); });
  document.addEventListener('focusout', (e) => { const n = e.target; if (!isAmt(n)) return; settle(n); if (strip?.n === n && !n.classList.contains('cx-bad')) later(() => { if (strip?.n === n && document.activeElement !== n) closeStrip(); }); });
  document.addEventListener('input', (e) => { const n = e.target; if (own || !isAmt(n)) return; if (strip && !strip.root.isConnected) strip = null; if (isSum(n.value) || touch()) { if (strip?.n !== n) openStrip(n); else paint(); } else if (strip?.n === n) { n.classList.remove('cx-bad'); paint(); } else n.classList.remove('cx-bad'); });
  document.addEventListener('change', (e) => { if (!own && isAmt(e.target) && isSum(e.target.value) && !settle(e.target, ['input'])) e.stopImmediatePropagation(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && isAmt(e.target) && isSum(e.target.value)) { e.preventDefault(); e.stopImmediatePropagation(); settle(e.target); } }, true); // the first Enter works out the sum, the next one saves
  document.addEventListener('submit', (e) => { for (const n of e.target.querySelectorAll('input[inputmode="decimal"]')) if (!settle(n)) { e.preventDefault(); e.stopImmediatePropagation(); n.focus(); n.scrollIntoView({ block: 'center' }); fx.error(); return; } }, true); // an unfinished sum is never saved
}
