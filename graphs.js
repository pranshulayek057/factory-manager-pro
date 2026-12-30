// One set of figures, five ways to see it: cards, bar graph, line graph, pie and table.
// Used on every dashboard. The choice is remembered on this device for each dashboard.
import { esc, addDays } from './util.js';
import { t, getLang } from './i18n.js';
import { money } from './common.js';
import { icon, catColor, CAT_COLORS, graphMenu } from './dom.js';

const TYPES = [['cards', 'vwCards', 'grid'], ['bar', 'vwBar', 'bars'], ['line', 'vwLine', 'line'], ['pie', 'vwPie', 'donut'], ['table', 'vwTable', 'table']];
export const viewOf = (key) => { try { const v = localStorage.getItem(`fmp.view.${key}`); return TYPES.some(([x]) => x === v) ? v : 'cards'; } catch { return 'cards'; } };
const keep = (key, v) => { try { localStorage.setItem(`fmp.view.${key}`, v); } catch { /* private mode */ } };
/** Short amount for graphs: ₹1.92 L, ₹54.2 k */
export const short = (p) => { const s = p < 0 ? '−' : ''; const n = Math.abs(p) / 100; const f = (x, d) => String(+x.toFixed(d)); return `${s}₹${n >= 1e7 ? `${f(n / 1e7, 2)} Cr` : n >= 1e5 ? `${f(n / 1e5, 2)} L` : n >= 1000 ? `${f(n / 1000, 1)} k` : Math.round(n)}`; };
const loc = () => (getLang() === 'hi' ? 'hi-IN' : 'en-IN');
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const pctOf = (v, T) => (T > 0 ? `${v > 0 && v / T < 0.005 ? '<1' : Math.round((v / T) * 100)}%` : '–');
export const dayName = (k, long = false) => new Date(`${k.length === 7 ? `${k}-01` : k}T00:00`).toLocaleDateString(loc(), k.length === 7 ? { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit' } : long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });

/** Turns { '2026-12-01': paise } into an unbroken row of days, or of months when the period is long. */
export function seriesOf(days, from, to, last) {
  const ks = Object.keys(days).sort(); if (!ks.length) return []; const a = from && from > '2000-01-01' ? from : ks[0]; let b = to || ks.at(-1); if (last && b > last) b = ks.at(-1) > last ? ks.at(-1) : last;
  const out = []; const n = (new Date(b) - new Date(a)) / 864e5;
  if (n <= 62) { for (let d = a; d <= b; d = addDays(d, 1)) out.push({ k: d, v: days[d] || 0 }); return out; }
  const m = {}; for (const k of ks) m[k.slice(0, 7)] = (m[k.slice(0, 7)] || 0) + days[k];
  for (let y = ks[0].slice(0, 7), z = ks.at(-1).slice(0, 7); y <= z;) { out.push({ k: y, v: m[y] || 0 }); const [p, q] = y.split('-').map(Number); y = q === 12 ? `${p + 1}-01` : `${p}-${String(q + 1).padStart(2, '0')}`; }
  return out;
}

/**
 * o.key      where the choice is remembered          o.rows   [{ id, name, value, sub, color, icon }] amounts in paise
 * o.series   [{ k: day or month, v }]                 o.open(id), o.openDay(k)   what a tap opens
 * o.head     heading of the first table column        o.cards  ready-made card HTML (optional)
 * o.sets     [[key, label]] with o.set, o.onSet: which figures to show    o.sort   show Highest / Lowest buttons
 */
export function dataView(host, o) {
  let type = viewOf(o.key); let up = false; let i0 = null; host.classList.add('vw', 'xd');
  const col = (r) => r.color || catColor(r.name); const T = o.rows.reduce((s, r) => s + r.value, 0); const neg = o.rows.some((r) => r.value < 0); const pos = T > 0 && !neg;
  const rows = () => (o.sort ? [...o.rows].sort((a, b) => (up ? a.value - b.value : b.value - a.value)) : o.rows);
  const share = (r) => (pos ? pctOf(r.value, T) : ''); const label = (r) => esc(`${r.name}: ${money(r.value)}${share(r) ? `, ${share(r)}` : ''}`);
  const cards = () => o.cards || `<section class="xd-cats">${rows().map((r) => `<button type="button" class="xd-cat" data-vo="${esc(r.id)}" style="--c:${col(r)}"><span class="xd-row"><span class="xd-ic">${icon(r.icon || 'tag')}</span><strong>${esc(r.name)}</strong></span><span class="xd-n ${r.value < 0 ? 'neg' : ''}">${money(r.value)}</span><span class="xd-tr"><i style="width:${bar(r)}%"></i></span><span class="xd-mut">${[share(r), esc(r.sub || '')].filter(Boolean).join(', ')}</span></button>`).join('')}</section>`;
  const mx = Math.max(...o.rows.map((r) => Math.abs(r.value)), 1); const bar = (r) => Math.max(1.5, (Math.abs(r.value) / mx) * 100).toFixed(1);
  const bars = () => { const R = rows(); const W = (host.clientWidth || 600) - 34;
    if (neg || R.length > 12 || W / R.length < 72) return `<div class="vw-h">${R.map((r) => `<button type="button" data-vo="${esc(r.id)}" style="--c:${r.value < 0 ? 'var(--bad)' : col(r)}" aria-label="${label(r)}"><span><b>${esc(r.name)}</b><em class="${r.value < 0 ? 'neg' : ''}">${money(r.value)}</em></span><i style="width:${bar(r)}%"></i></button>`).join('')}</div>`;
    return `<div class="vw-v" style="--n:${R.length}">${R.map((r) => `<button type="button" data-vo="${esc(r.id)}" style="--c:${col(r)}" aria-label="${label(r)}"><em>${short(r.value)}</em><i style="height:${Math.max(3, Math.round((r.value / mx) * 210))}px"></i><span>${esc(r.name)}</span></button>`).join('')}</div>`; };
  const pie = () => {
    const P = rows().filter((r) => r.value > 0).sort((a, b) => b.value - a.value); const S = P.reduce((s, r) => s + r.value, 0); if (!S) return `<p class="xd-mut">${esc(t('vwNoPie'))}</p>`;
    const top = P.length > 9 ? P.slice(0, 8) : P; const L = P.length > 9 ? [...top, { id: '', name: `+${P.length - 8} ${t('xdOther')}`, value: S - top.reduce((s, r) => s + r.value, 0), color: 'var(--ink-4)' }] : P;
    const used = new Set(); const C = L.map((r) => { let c = col(r); if (used.has(c)) c = CAT_COLORS.find((x) => !used.has(x)) || c; used.add(c); return c; }); let acc = 0; // no two parts share a colour
    return `<div class="xd-ring vw-pie"><svg viewBox="0 0 120 120" aria-hidden="true">${L.map((r, i) => { const f = (r.value / S) * 100; const s = `<circle data-vo="${esc(r.id)}" cx="60" cy="60" r="46" fill="none" stroke="${C[i]}" stroke-width="17" pathLength="100" stroke-dasharray="${Math.max(f - (L.length > 1 ? 0.8 : 0), 0.3)} 100" stroke-dashoffset="${-acc}" transform="rotate(-90 60 60)"/>`; acc += f; return s; }).join('')}<text x="60" y="57" text-anchor="middle" font-size="9">${esc(t('total'))}</text><text x="60" y="71" text-anchor="middle" font-size="13" font-weight="800">${short(S)}</text></svg>
      <div>${L.map((r, i) => `<button type="button" class="xd-lg" data-vo="${esc(r.id)}" style="--c:${C[i]}"><i></i><span>${esc(r.name)}</span><small>${money(r.value)}</small><b>${pctOf(r.value, S)}</b></button>`).join('')}</div></div>${neg ? `<p class="xd-mut">${esc(t('vwLoss'))}</p>` : ''}`;
  };
  const table = () => `<div class="table-wrap"><table class="vw-t"><thead><tr><th>${esc(o.head)}</th><th class="num">${esc(t('amount'))}</th>${pos ? `<th class="num">${esc(t('vwShare'))}</th>` : ''}</tr></thead><tbody>${rows().map((r) => `<tr data-vo="${esc(r.id)}"><td><button type="button" class="vw-a" data-vo="${esc(r.id)}"><b>${esc(r.name)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</button></td><td class="num ${r.value < 0 ? 'neg' : ''}">${money(r.value)}</td>${pos ? `<td class="num">${pctOf(r.value, T)}</td>` : ''}</tr>`).join('')}</tbody><tfoot><tr><td>${esc(t('total'))}</td><td class="num">${money(T)}</td>${pos ? '<td class="num">100%</td>' : ''}</tr></tfoot></table></div>`;
  const line = () => (o.series?.length ? `<p class="xd-mut">${esc(t('vwRun'))}</p><div class="vw-l"><svg tabindex="0" role="img"></svg></div><div class="vw-pt"><output aria-live="polite"></output><button type="button" class="btn sm soft" data-vday></button></div>` : `<p class="xd-mut">${esc(t('xdNoMonth'))}</p>`);
  const drawLine = (animate) => {
    const s = host.querySelector('.vw-l svg'); if (!s) return; const W = s.clientWidth, H = s.clientHeight; if (!W) return; const D = o.series; let q = 0; const A = D.map((d) => (q += d.v)); const n = A.length;
    const hi = Math.max(...A, 1), lo = Math.min(...A, 0); const L = 58, X = (i) => (n === 1 ? (W + L) / 2 : L + 6 + (i * (W - L - 18)) / (n - 1)), Y = (v) => 12 + ((hi - v) / (hi - lo)) * (H - 46); const p = A.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    const tick = [...new Set([0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1])];
    s.innerHTML = `${[hi, (hi + lo) / 2, lo].map((v) => `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('')}<path d="${p}L${X(n - 1)} ${Y(Math.max(lo, 0))}L${X(0)} ${Y(Math.max(lo, 0))}Z" fill="var(--a-600)" opacity=".13"/><path class="ln" d="${p}" fill="none" stroke="var(--pri-tx)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><g class="mk"></g>${tick.map((i, j) => `<text x="${X(i)}" y="${H - 8}" text-anchor="${n > 1 && j === tick.length - 1 ? 'end' : 'middle'}">${esc(dayName(D[i].k))}</text>`).join('')}`;
    s.setAttribute('aria-label', `${t('vwRun')}: ${money(A[n - 1])}`);
    if (animate && !still()) { const l = s.querySelector('.ln'); const z = l.getTotalLength(); l.animate([{ strokeDasharray: `${z} ${z}`, strokeDashoffset: z }, { strokeDasharray: `${z} ${z}`, strokeDashoffset: 0 }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    const mark = (i) => { i0 = Math.max(0, Math.min(n - 1, i)); s.querySelector('.mk').innerHTML = `<line x1="${X(i0)}" x2="${X(i0)}" y1="12" y2="${H - 34}" stroke="var(--pri-tx)" opacity=".4"/><circle cx="${X(i0)}" cy="${Y(A[i0])}" r="6" fill="var(--pri-tx)" stroke="var(--surface)" stroke-width="2"/>`; host.querySelector('.vw-pt output').textContent = `${dayName(D[i0].k, true)}: ${t('total')} ${money(A[i0])}`; const b = host.querySelector('[data-vday]'); b.textContent = D[i0].v ? `${money(D[i0].v)} · ${t('vwSee')}` : t('vwNone'); b.disabled = !D[i0].v; };
    const at = (e) => Math.round(((e.clientX - s.getBoundingClientRect().left - L - 6) / Math.max(1, W - L - 18)) * (n - 1));
    s.onpointermove = s.onpointerdown = (e) => mark(at(e)); s.onkeydown = (e) => { const m = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (m) { e.preventDefault(); mark(i0 + m); } };
    let last = n - 1; while (last > 0 && !D[last].v) last--; mark(i0 ?? last);
  };
  const draw = (animate = true) => {
    host.innerHTML = `<div class="vw-top">${o.sets ? `<div class="vw-sets" role="group" aria-label="${esc(o.head)}">${o.sets.map(([k, l]) => `<button type="button" class="chip ${k === o.set ? 'on' : ''}" data-vs="${k}" aria-pressed="${k === o.set}">${esc(l)}</button>`).join('')}</div>` : ''}${o.sort && type !== 'line' && type !== 'pie' && o.rows.length > 1 ? `<button type="button" class="chip vw-sort" data-vup>${icon('swap')} ${esc(t(up ? 'xdLo' : 'xdHi'))}</button>` : ''}${graphMenu(TYPES, type)}</div>
      <div class="vw-b ${animate ? 'in' : ''}">${!o.rows.length ? `<p class="xd-mut">${esc(t('xdNoMonth'))}</p>` : { cards, bar: bars, line, pie, table }[type]()}</div>`;
    host.querySelector('.vw-b').classList.toggle('card', type !== 'cards' || !o.rows.length); if (type === 'line') drawLine(animate); o.onType?.(type);
  };
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-vt],[data-vo],[data-vs],[data-vday],[data-vup]'); if (!b || !host.contains(b)) return; const d = b.dataset;
    if (d.vt) { type = d.vt; keep(o.key, type); draw(); host.querySelector('[data-vdd]').focus({ preventScroll: true }); }
    else if (d.vs) { if (d.vs !== o.set) o.onSet(d.vs); } else if ('vup' in d) { up = !up; draw(); host.querySelector('[data-vup]').focus({ preventScroll: true }); }
    else if ('vday' in d) o.openDay?.(o.series[i0].k); else if (d.vo) o.open?.(d.vo); else if ('vo' in d) { type = 'table'; keep(o.key, type); draw(); }
  });
  draw(); let w0 = host.clientWidth; const ro = new ResizeObserver(() => { if (!host.isConnected) { ro.disconnect(); return; } if (Math.abs(host.clientWidth - w0) > 2) { w0 = host.clientWidth; if (type === 'bar') draw(false); if (type === 'line') drawLine(false); } }); ro.observe(host);
}

/** A list of entries in a window; a tap on a line opens it. rows: [{ id, name, sub, value }] */
export function listBody(rows) {
  const T = rows.reduce((s, r) => s + r.value, 0);
  return `<div class="xd-sum"><span>${rows.length} ${esc(t(rows.length === 1 ? 'entryOne' : 'entriesWord'))}</span><b>${money(T)}</b></div>${rows.map((r) => `<button type="button" class="xd-li" data-vl="${esc(r.id)}"><span class="xd-ic" style="--c:${catColor(r.name)}">${icon(r.icon || 'bag')}</span><span class="xd-t"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span><b class="num">${money(r.value)}</b></button>`).join('')}`;
}
