// Entry list used in every section: the last 5 days always, then the chosen month with search and sort.
// A row: { id, date, at, time, title, sub, note, amount (paise, or null when it is not money), right, dir: 'in' | 'out', tags: [[text, class]], tagsHtml, icon, color, badge }
import { esc, isoDate, isoMonth, addDays } from './util.js';
import { t, getLang } from './i18n.js';
import { icon, catColor, modal, graphMenu } from './dom.js';
import { money } from './common.js';

const loc = () => (getLang() === 'hi' ? 'hi-IN' : 'en-IN');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const mName = (ym) => new Date(`${ym}-01T00:00`).toLocaleDateString(loc(), { month: 'long', year: 'numeric' });
export const dName = (d, o = { day: 'numeric', month: 'short' }) => new Date(`${d}T00:00`).toLocaleDateString(loc(), o);
export const timeIf = (iso, date) => (iso && isoDate(new Date(iso)) === date ? timeOf(iso) : '');
export const timeOf = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(+d) && String(iso).length > 10 ? d.toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' }) : ''; };
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const count = (n) => `${n} ${esc(t(n === 1 ? 'entryOne' : 'entriesWord'))}`;
const when = (a, b) => a.date.localeCompare(b.date) || String(a.at || '').localeCompare(String(b.at || ''));
const SORTS = { new: (a, b) => when(b, a), old: when, hi: (a, b) => (b.amount ?? -1) - (a.amount ?? -1) || when(b, a), lo: (a, b) => (a.amount ?? Infinity) - (b.amount ?? Infinity) || when(b, a) };

/** Money of a group: "₹1,200" or "+₹5,000 · −₹1,200" when money comes in and goes out. */
function totals(L) {
  const m = L.filter((r) => r.amount !== null && r.amount !== undefined); if (!m.length) return '';
  if (m.some((r) => r.dir)) { const i = m.filter((r) => r.dir === 'in').reduce((s, r) => s + r.amount, 0); const o = m.filter((r) => r.dir !== 'in').reduce((s, r) => s + r.amount, 0); return `${i ? `<span class="in">+${money(i)}</span>` : ''}${i && o ? ' · ' : ''}${o ? `<span class="out">−${money(o)}</span>` : ''}` || money(0); }
  return money(m.reduce((s, r) => s + r.amount, 0));
}
export const rowHtml = (r, showDate = false, attr = 'data-eo') => `<button type="button" class="xd-li xd-full" ${attr}="${esc(r.id)}">${r.icon ? `<span class="xd-ic" style="--c:${r.color || catColor(r.title || '')}">${icon(r.icon)}</span>` : ''}<span class="xd-t"><b>${esc(r.title || '—')}${r.badge ? ` <small class="xd-kind">${r.badge}</small>` : ''}</b><small>${esc([r.sub, showDate ? dName(r.date) : '', r.time, r.note].filter(Boolean).join(' · '))}</small><span class="xd-tags">${r.tagsHtml ?? (r.tags || []).filter((x) => x && x[0]).map(([x, c]) => `<i class="${c || ''}">${esc(x)}</i>`).join('')}</span></span><b class="num ${r.dir || ''}">${r.right ?? (r.amount === null || r.amount === undefined ? '' : `${r.dir === 'in' ? '+' : r.dir === 'out' ? '−' : r.amount < 0 ? '−' : ''}${money(Math.abs(r.amount))}`)}</b></button>`;
function byDay(L, all, attr) {
  const g = {}; for (const r of L) (g[r.date] ||= []).push(r); const D = {}; for (const r of all) (D[r.date] ||= []).push(r);
  return Object.entries(g).map(([d, a]) => `<div class="xd-day"><span>${esc(dName(d, { weekday: 'long', day: 'numeric', month: 'short' }))}${d === isoDate() ? ` <small class="xd-today">${esc(t('today'))}</small>` : ''}</span><span>${totals(D[d])}<small> · ${D[d].length}</small></span></div>${a.map((r) => rowHtml(r, false, attr)).join('')}`).join('');
}

const RANGES = [1, 3, 5, 7, 15, 30];
export const rangeOf = (key) => { try { const n = Number(localStorage.getItem(`fmp.recent.${key}`)); return RANGES.includes(n) ? n : 5; } catch { return 5; } };
export const setRange = (key, n) => { try { localStorage.setItem(`fmp.recent.${key}`, String(n)); } catch { /* private mode */ } };
const rangeName = (n) => (n === 1 ? t('today') : t('rngLast').replace('{n}', n));
/** The last few days (5 unless chosen otherwise), whatever month is chosen. */
export function recentHtml(rows, { attr = 'data-eo', all = false, key = 'x' } = {}) {
  const days = rangeOf(key); const to = isoDate(); const from = addDays(to, 1 - days); const L = rows.filter((r) => r.date >= from && r.date <= to).sort(SORTS.new); const cut = all ? L : L.slice(0, 30);
  return `<section class="card xd-all xd-recent"><div class="xd-ah"><div><h2>${icon('clock')} ${esc(rangeName(days))}</h2><p class="xd-mut">${days === 1 ? esc(dName(to, { weekday: 'long', day: 'numeric', month: 'short' })) : `${esc(dName(from))} – ${esc(dName(to))}`} · ${esc(t('elRecentHint'))}</p></div>${graphMenu(RANGES.map((n) => [String(n), rangeName(n), n === 1 ? 'calendar' : 'clock']), String(days), { attr: 'rng', raw: true, label: 'rngPick' })}</div>
    <div class="xd-sum el-rsum">${L.length ? `<span>${count(L.length)}</span><b>${totals(L)}</b>` : ''}</div>
    <div class="xd-list">${L.length ? byDay(cut, L, attr) : `<p class="xd-mut xd-none">${esc(t('elNoRecent').replace('{r}', rangeName(days).toLowerCase()))}</p>`}${L.length > cut.length ? `<button type="button" class="btn soft xd-more" data-elrall>${esc(t('xdMoreN').replace('{n}', L.length))}</button>` : ''}</div></section>`;
}

/**
 * o.key: where the month, search and order are kept · o.rows: every entry (all months) · o.open(id): what a tap opens
 * o.title: heading of the month list
 */
export function entryList(host, S, o) {
  const st = (S.ui[`el_${o.key}`] ||= { ym: isoMonth(), q: '', sort: 'new', all: false, rall: false }); const nowM = isoMonth(); if (st.ym > nowM) st.ym = nowM;
  const hay = (r) => [r.title, r.sub, r.note, r.time, dName(r.date), ...(r.tags || []).map((x) => x && x[0]), r.amount !== null && r.amount !== undefined ? [(Math.abs(r.amount) / 100).toFixed(2), String(Math.abs(r.amount) / 100)] : ''].flat().join(' ').toLowerCase();
  const month = () => o.rows.filter((r) => r.date.slice(0, 7) === st.ym);
  const found = () => { const q = st.q.trim().toLowerCase(); const M = month(); return (q ? M.filter((r) => q.split(/\s+/).every((w) => hay(r).includes(w))) : M).sort(SORTS[st.sort]); };
  const body = () => { const L = found(); if (!L.length) return `<p class="xd-mut xd-none">${esc(t(month().length ? 'xdNoMatch' : 'xdNoMonth'))}</p>`; const cut = st.all ? L : L.slice(0, 60);
    return `${st.sort === 'new' || st.sort === 'old' ? byDay(cut, L) : cut.map((r) => rowHtml(r, true)).join('')}${L.length > cut.length ? `<button type="button" class="btn soft xd-more" data-elmore>${esc(t('xdMoreN').replace('{n}', L.length))}</button>` : ''}`; };
  const sum = () => { const L = found(); return `<span>${st.q.trim() ? esc(t('xdOf').replace('{a}', L.length).replace('{b}', month().length)) : count(month().length)}</span><b>${totals(L) || ''}</b>`; };
  const draw = () => {
    host.innerHTML = `${recentHtml(o.rows, { all: st.rall, key: o.key })}<section class="card xd-all" data-elm><div class="xd-ah"><div><h2>${esc(o.title || t('xdAllT'))}</h2><p class="xd-mut">${esc(t('xdAllHint'))}</p></div>
      <div class="xd-mon el-mon"><button type="button" data-elm-go="${shift(st.ym, -1)}" aria-label="${esc(t('dbPrev'))}">${icon('left')}</button><b>${esc(mName(st.ym))}</b><button type="button" data-elm-go="${shift(st.ym, 1)}" ${st.ym >= nowM ? 'disabled' : ''} aria-label="${esc(t('dbNext'))}">${icon('right')}</button></div></div>
      <div class="xd-sum el-sum">${sum()}</div>
      <div class="xd-ac"><label class="xd-q">${icon('search')}<input type="search" data-elq value="${esc(st.q)}" placeholder="${esc(t('xdSearch'))}" aria-label="${esc(t('xdSearch'))}" autocomplete="off" enterkeyhint="search"></label><div class="xd-wrap" role="group" aria-label="${esc(t('xdSortBy'))}">${[['new', 'xdNewest'], ['old', 'xdOldest'], ['hi', 'xdHi'], ['lo', 'xdLo']].map(([a, b]) => `<button type="button" class="chip ${st.sort === a ? 'on' : ''}" data-els="${a}" aria-pressed="${st.sort === a}">${esc(t(b))}</button>`).join('')}</div></div>
      <div class="xd-list" data-elb>${body()}</div></section>`;
    host.querySelector('[data-elq]').addEventListener('input', (e) => { st.q = e.target.value; st.all = false; part(); });
  };
  const part = () => { host.querySelector('[data-elb]').innerHTML = body(); host.querySelector('.el-sum').innerHTML = sum(); host.querySelectorAll('[data-els]').forEach((x) => { const on = x.dataset.els === st.sort; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); };
  host.classList.add('el-host');
  host.onclick = (e) => {
    const b = e.target.closest('button'); if (!b || !host.contains(b)) return; const d = b.dataset;
    if (d.eo !== undefined) { const r = o.rows.find((x) => String(x.id) === d.eo); if (r) (o.open ? o.open(r.id, r) : details(r)); }
    else if (d.elmGo) { if (d.elmGo > nowM) return; const back = d.elmGo < st.ym; const y = host.querySelector('[data-elm]').getBoundingClientRect().top; st.ym = d.elmGo; st.all = false; draw(); const s = host.querySelector('[data-elm]'); scrollBy(0, s.getBoundingClientRect().top - y); const btns = s.querySelectorAll('[data-elm-go]'); (back ? btns[0] : btns[1]).focus({ preventScroll: true }); }
    else if (d.els) { st.sort = d.els; st.all = false; part(); } else if ('elmore' in d) { st.all = true; part(); } else if ('elrall' in d) { st.rall = true; draw(); } else if (d.rng) { setRange(o.key, Number(d.rng)); st.rall = false; draw(); host.querySelector('.xd-recent [data-vdd]')?.focus({ preventScroll: true }); }
  };
  draw();
}

/** Details of an entry that has no window of its own. */
export function details(r) {
  modal({ title: r.title || '—', body: `<div class="xd-row">${r.icon ? `<span class="xd-ic" style="--c:${r.color || catColor(r.title || '')}">${icon(r.icon)}</span>` : ''}<p class="xd-n" style="margin:0;font-size:1.7rem">${r.right ?? money(Math.abs(r.amount || 0))}</p></div>
    <dl class="xd-kv">${[[t('date'), `${dName(r.date, { day: 'numeric', month: 'long', year: 'numeric' })}${r.time ? `, ${r.time}` : ''}`], [t('type'), r.sub], [t('notes'), r.note], ...(r.tags || []).filter((x) => x && x[0]).map((x) => [x[2] || t('mode'), x[0]])].filter((x) => x[1]).map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`,
    foot: `<button type="button" class="btn" data-close>${esc(t('xdBack'))}</button>` }).el.classList.add('xd', 'xd-modal');
}
export const scrollToList = (host) => { const s = host.querySelector('.xd-recent'); if (s) scrollTo({ top: s.getBoundingClientRect().top + scrollY - 84, behavior: still() ? 'auto' : 'smooth' }); };
