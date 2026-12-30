// The app's own date box. It opens for every date and date-time field, in forms and in filters.
// Date only: tap a date and it closes. Date and time: choose both, then OK. Cancel keeps the old value.
import { esc, isoDate, addDays } from './util.js';
import { t, getLang } from './i18n.js';
import { modal, icon } from './dom.js';

const pad = (n) => String(n).padStart(2, '0');
const isDateField = (n) => n?.tagName === 'INPUT' && (n.type === 'date' || n.type === 'datetime-local') && !n.disabled;
const loc = () => (getLang() === 'hi' ? 'hi-IN' : 'en-IN');

export function openDateBox(el) {
  if (document.querySelector('.dbox')) return;
  const time = el.type === 'datetime-local'; const min = (el.min || '').slice(0, 10), max = (el.max || '').slice(0, 10); const td = isoDate();
  const now = new Date(); let day = (el.value || '').slice(0, 10); let hm = time ? (el.value.slice(11, 16) || `${pad(now.getHours())}:${pad(now.getMinutes())}`) : '';
  const start = day || (max && max < td ? max : min && min > td ? min : td); if (time && !day) day = start; let y = +start.slice(0, 4), m = +start.slice(5, 7);
  const lab = (el.labels?.[0]?.textContent || el.getAttribute('aria-label') || t('date')).replace(/\s*\*\s*$/, '');
  const okDay = (d) => (!min || d >= min) && (!max || d <= max);
  const months = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString(loc(), { month: 'short' })); const wk = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc(), { weekday: 'narrow' }));
  const y0 = Math.min(y, +td.slice(0, 4) - 60), y1 = Math.max(y, +td.slice(0, 4) + 5);
  const put = (v) => { if (v !== el.value) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } md.close(); };
  const md = modal({ title: lab, body: '<div id="dbBody"></div>', foot: `${!el.required && !el.dataset.f ? `<button type="button" class="btn" data-dclr>${esc(t('dbClear'))}</button><div class="spacer"></div>` : ''}<button type="button" class="btn" data-close>${esc(t('cancel'))}</button><button type="button" class="btn primary" data-dok>${esc(t('dbOk'))}</button>` });
  md.el.classList.add('dbox', ...(time ? ['has-time'] : [])); const body = md.el.querySelector('#dbBody');
  const draw = () => {
    const n = new Date(y, m, 0).getDate(); const off = (new Date(y, m - 1, 1).getDay() + 6) % 7; const [H, M] = hm.split(':').map(Number); const f = document.activeElement?.dataset?.dk;
    body.innerHTML = `<div class="db-top"><button type="button" class="btn icon" data-dm="-1" data-dk="p" aria-label="${esc(t('dbPrev'))}">${icon('left')}</button>
        <select data-dk="mo" aria-label="${esc(t('month'))}">${months.map((x, i) => `<option value="${i + 1}" ${i + 1 === m ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <select data-dk="yr" aria-label="${esc(t('dbYear'))}">${Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i).map((x) => `<option ${x === y ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <button type="button" class="btn icon" data-dm="1" data-dk="n" aria-label="${esc(t('dbNext'))}">${icon('right')}</button></div>
      <div class="db-quick">${[[t('today'), td], [t('dbYest'), addDays(td, -1)]].filter(([, d]) => okDay(d)).map(([l, d]) => `<button type="button" class="chip ${d === day ? 'on' : ''}" data-dd="${d}">${esc(l)}</button>`).join('')}</div>
      <div class="db-cal">${wk.map((x) => `<span>${esc(x)}</span>`).join('')}${'<i></i>'.repeat(off)}${Array.from({ length: n }, (_, i) => { const d = `${y}-${pad(m)}-${pad(i + 1)}`; return `<button type="button" data-dd="${d}" ${okDay(d) ? '' : 'disabled'} class="${d === day ? 'on' : ''} ${d === td ? 'now' : ''}" aria-pressed="${d === day}" aria-label="${new Date(`${d}T00:00`).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' })}">${i + 1}</button>`; }).join('')}</div>
      ${time ? `<div class="db-time" role="group" aria-label="${esc(t('dbTime'))}">${[['h', H % 12 || 12, t('dbHour')], ['m', pad(M), t('dbMin')]].map(([k, v, l]) => `<div><button type="button" data-dt="${k}1" data-dk="${k}u" aria-label="${esc(l)} +">${icon('up')}</button><input inputmode="numeric" maxlength="2" data-ti="${k}" data-dk="${k}i" value="${v}" aria-label="${esc(l)}"><button type="button" data-dt="${k}-1" data-dk="${k}d" aria-label="${esc(l)} −">${icon('down')}</button></div>`).join('<b>:</b>')}<button type="button" class="chip on" data-dt="ap" data-dk="ap">${H < 12 ? 'AM' : 'PM'}</button></div>` : ''}`;
    if (f) body.querySelector(`[data-dk="${f}"]`)?.focus({ preventScroll: true });
  };
  const step = (d) => { m += d; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } };
  const setT = (h, mi) => { hm = `${pad((h + 24) % 24)}:${pad((mi + 60) % 60)}`; };
  const readT = () => { if (!time) return; const [H] = hm.split(':').map(Number); let h = parseInt(body.querySelector('[data-ti=h]').value, 10), mi = parseInt(body.querySelector('[data-ti=m]').value, 10); if (!(h >= 0 && h <= 23)) h = H % 12 || 12; if (!(mi >= 0 && mi <= 59)) mi = +hm.slice(3); setT(h > 12 || h === 0 ? h : (h % 12) + (H >= 12 ? 12 : 0), mi); };
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.dm) { readT(); step(+d.dm); draw(); }
    if (d.dd) { readT(); day = d.dd; if (!time) { draw(); setTimeout(() => put(day), 110); return; } y = +day.slice(0, 4); m = +day.slice(5, 7); draw(); }
    if (d.dt) { readT(); const [H, M] = hm.split(':').map(Number); if (d.dt === 'ap') setT(H + 12, M); else if (d.dt[0] === 'h') setT(H + Number(d.dt.slice(1)), M); else setT(H, M + Number(d.dt.slice(1))); draw(); }
  });
  body.addEventListener('change', (e) => { const k = e.target.dataset.dk; if (k === 'mo') { readT(); m = +e.target.value; draw(); } if (k === 'yr') { readT(); y = +e.target.value; draw(); } if (e.target.dataset.ti) { readT(); const [H, M] = hm.split(':').map(Number); e.target.value = e.target.dataset.ti === 'h' ? H % 12 || 12 : pad(M); body.querySelector('[data-dt=ap]').textContent = H < 12 ? 'AM' : 'PM'; } });
  const ok = () => { readT(); if (!day) { md.el.querySelector('[data-err]').textContent = t('dbPick'); return; } put(time ? `${day}T${hm}` : day); };
  md.el.querySelector('[data-dok]').onclick = ok; md.el.addEventListener('submit', (e) => { e.preventDefault(); ok(); });
  const c = md.el.querySelector('[data-dclr]'); if (c) c.onclick = () => put('');
  draw();
}

/** Opens the box for every date field in the app, in place of the browser's own calendar. */
export function installDateBox() {
  let ro = null; const free = () => { if (ro) { ro.readOnly = false; ro = null; } };
  // on a phone the field is read-only for a moment, so the phone's own keyboard or calendar does not open as well
  document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && isDateField(e.target) && !e.target.readOnly) { free(); ro = e.target; ro.readOnly = true; setTimeout(free, 1500); } }, true);
  document.addEventListener('click', (e) => { const n = isDateField(e.target) ? e.target : null; if (!n || (n.readOnly && n !== ro)) return; e.preventDefault(); const touch = n === ro; if (touch) n.blur(); openDateBox(n); }, true);
  document.addEventListener('keydown', (e) => { if (isDateField(e.target) && !e.target.readOnly && (e.key === 'Enter' && !e.target.form || e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown'))) { e.preventDefault(); openDateBox(e.target); } }, true);
}
