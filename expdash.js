// Expense dashboard: used on Total, Factory and Personal Expenses. Every card, day, month and entry opens its details.
import * as C from './calc.js';
import { esc, isoMonth, isoDate, daysInMonth } from './util.js';
import { t, getLang } from './i18n.js';
import { modal, icon, catColor, countUp, emptyState, toast, goTo } from './dom.js';
import { money, monthRange, walletOn, modeBadge } from './common.js';
import { expenseForm } from './expenses.js';
import { personalForm } from './personal.js';
import { receiptModal } from './payments.js';
import { purchaseModal } from './inventory.js';
import { dataView, seriesOf, listBody, dayName } from './graphs.js';
import { recentHtml, setRange } from './entries.js';
import { paperWindow, paperText, expensePaper, supplierPaper, monthPaper } from './paper.js';

const loc = () => (getLang() === 'hi' ? 'hi-IN' : 'en-IN');
const mName = (ym, o = { month: 'long', year: 'numeric' }) => new Date(`${ym}-01T00:00`).toLocaleDateString(loc(), o);
const dName = (d, o = { day: 'numeric', month: 'short' }) => new Date(`${d}T00:00`).toLocaleDateString(loc(), o);
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return isoMonth(new Date(y, m - 1 + n, 1)); };
const k = (p) => { const n = p / 100; const f = (x, d) => String(+x.toFixed(d)); return n >= 1e7 ? `₹${f(n / 1e7, 2)} Cr` : n >= 1e5 ? `₹${f(n / 1e5, 2)} L` : n >= 1000 ? `₹${f(n / 1000, 1)} k` : `₹${Math.round(n)}`; };
const ICONS = [[/salary|wage|labour|payroll|वेतन|मज़?दूर/i, 'users'], [/electr(?!on)|power|bijli|light|बिजली/i, 'bolt'], [/rent|kiraya|house|home|किराया|घर/i, 'home'], [/transport|travel|tempo|freight|petrol|fuel|diesel|bus|auto|cab|taxi|fare|परिवहन|यात्रा/i, 'truck'], [/raw|fabric|cloth|thread|yarn|material|कपड़ा|धागा/i, 'thread'],
  [/repair|mainten|machine|tool|मरम्मत/i, 'tool'], [/pack|carton|stock|goods/i, 'box'], [/grocer|kirana|vegetable|ration|shop|किराना|खरीद/i, 'cart'], [/food|tea|snack|lunch|dinner|chai|canteen|खाना|भोजन|चाय/i, 'cup'], [/electron|gadget|appliance/i, 'plug'],
  [/medic|health|doctor|hospital|दवा/i, 'med'], [/educat|school|book|fee|शिक्षा|पढ़ाई/i, 'book'], [/mobile|phone|recharge|internet|मोबाइल/i, 'phone'], [/bill|utilit|tax|बिल/i, 'receipt'], [/family|gift|donat|परिवार/i, 'heart'], [/entertain|movie|fun|मनोरंजन/i, 'film']];
export const catIcon = (name) => ICONS.find(([r]) => r.test(name))?.[1] || 'tag';
const label = (c) => (c === C.LABOUR_CATEGORY ? t('payroll') : c);
const en1 = (n) => `${n} ${esc(t(n === 1 ? 'entryOne' : 'entriesWord'))}`;
const tp = (key, a, m) => esc(t(key)).replace('{a}', esc(a)).replace('{m}', esc(m));
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const keyOf = (r) => `${r.kind}|${r.category}`;
const ic = (r) => `<span class="xd-ic" style="--c:${catColor(r.category)}">${icon(catIcon(r.category))}</span>`;
const who = (r) => (r.source === 'purchase' ? r.ref.itemName || r.party : r.party) || label(r.category);
const time = (r) => { const h = String(r.ref.date).slice(11, 16); return h ? new Date(`${r.date}T${h}`).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' }) : ''; };
const noteOf = (r) => [r.ref.subcategory, r.source === 'personal' || r.source === 'expense' ? r.notes : ''].filter(Boolean).join(', ');
const sum = (a) => a.reduce((s, r) => s + r.amount, 0);

const fresh = (scope = '') => ({ ym: isoMonth(), kind: scope, sort: 'hi', csort: 'new', cat: '', cats: [], mode: '', wallet: '', min: 0, back: 0, lsort: 'new', q: '', lall: false });
/** Home: this month's spending. A tap on a category opens it in Total Expenses. */
export function expenseView(host, ctx, o) {
  const { S } = ctx; const m = monthRange(isoMonth()); const L = C.expenseLedger(S.data, { from: m.from, to: m.to }).list; const g = {}; const days = {};
  for (const r of L) { const k2 = keyOf(r); const c = (g[k2] ||= { id: k2, category: r.category, kind: r.kind, value: 0, n: 0 }); c.value += r.amount; c.n++; days[r.date] = (days[r.date] || 0) + r.amount; }
  dataView(host, { ...o, head: t('category'), sort: true, rows: Object.values(g).sort((a, b) => b.value - a.value).map((c) => ({ id: c.id, name: `${label(c.category)} ${c.kind === 'business' ? '🏭' : '🏠'}`, value: c.value, sub: `${c.n} ${t(c.n === 1 ? 'entryOne' : 'entriesWord')}`, color: catColor(c.category), icon: catIcon(c.category) })), series: seriesOf(days, m.from, m.to, isoDate()),
    open: (id) => { S.ui.xd_all = { ...fresh(), cat: id }; (S.ui.ledger ||= { view: 'dash', tab: 'timeline', kind: '', cat: '', wallet: '', ...m }).view = 'dash'; goTo('#/ledger'); },
    openDay: (d) => { const A = L.filter((r) => r.date === d).sort((a, b) => b.amount - a.amount); const w = modal({ title: dayName(d, true), body: listBody(A.map((r) => ({ id: `${r.source}:${r.id}`, name: label(r.category), sub: who(r), value: r.amount, icon: catIcon(r.category) }))), foot: `<button type="button" class="btn" data-close>${esc(t('xdBack'))}</button>` }); w.el.classList.add('xd', 'xd-modal');
      w.el.addEventListener('click', (e) => { const id = e.target.closest('[data-vl]')?.dataset.vl; const r = id && A.find((x) => `${x.source}:${x.id}` === id); if (r) { w.close(); setTimeout(() => openReceipt(ctx, r.ref, r.source), 200); } }); } });
}

/** scope: 'business' | 'personal' | '' (both, with a switch) */
export function expDash(host, ctx, scope = '') {
  const { S } = ctx; const ui = (S.ui[`xd_${scope || 'all'}`] ||= fresh(scope));
  if (scope) ui.kind = scope; if (!walletOn()) ui.wallet = '';
  const all = C.expenseLedger(S.data, { kind: ui.kind }).list; const seen = new Set(all.map(keyOf)); ui.cats = ui.cats.filter((x) => seen.has(x)); if (ui.cat && !seen.has(ui.cat)) ui.cat = '';
  const base = (st) => (r) => (!st.mode || r.mode === st.mode) && (!st.wallet || r.wallet === st.wallet) && r.amount >= st.min * 100;
  const pass = (st) => (r) => base(st)(r) && (!st.cats.length || st.cats.includes(keyOf(r)));
  const rows = all.filter(pass(ui)); const by = {}; for (const r of rows) (by[r.date.slice(0, 7)] ||= []).push(r);
  const get = (ym) => by[ym] || []; const nowM = isoMonth(); const cur = get(ui.ym); const prevM = shift(ui.ym, -1); const prev = get(prevM);
  const total = sum(cur); const pTotal = sum(prev); const fCount = (ui.mode ? 1 : 0) + (ui.wallet ? 1 : 0) + (ui.min ? 1 : 0) + (ui.cats.length ? 1 : 0);
  const group = (list) => { const g = {}; for (const r of list) (g[keyOf(r)] ||= { key: keyOf(r), category: r.category, kind: r.kind, total: 0, count: 0 }).total += r.amount, g[keyOf(r)].count++; return Object.values(g).sort((a, b) => b.total - a.total); };
  const cats = group(cur); const pc = Object.fromEntries(group(prev).map((c) => [c.key, c.total])); const both = !ui.kind; const vt = Object.fromEntries([...seen].map((x, i) => [x, `xd${i}`]));
  const kindTag = (c) => (both ? `<small class="xd-kind">${c.kind === 'business' ? '🏭' : '🏠'}</small>` : '');
  const delta = (a, b) => (!b ? `<span class="xd-mut">${esc(t('xdNew'))}</span>` : a === b ? `<span class="xd-mut">${esc(t('xdSame'))}</span>` : `<span class="xd-d ${a > b ? 'up' : 'dn'}">${a > b ? '▲' : '▼'} ${Math.min(999, Math.max(1, Math.round((Math.abs(a - b) / b) * 100)))}% <span>${tp('xdVs', '', mName(prevM, { month: 'short' }))}</span></span>`);
  const mon = `<div class="xd-mon"><button type="button" data-xm="${shift(ui.ym, -1)}" aria-label="${esc(t('dbPrev'))}">${icon('left')}</button><b>${esc(mName(ui.ym))}</b><button type="button" data-xm="${shift(ui.ym, 1)}" ${ui.ym >= nowM ? 'disabled' : ''} aria-label="${esc(t('dbNext'))}">${icon('right')}</button></div>`;
  const li = (r, sub) => `<button type="button" class="xd-li" data-xe="${r.source}:${r.id}">${ic(r)}<span class="xd-t"><b>${esc(who(r))}</b><small>${esc(sub ?? `${label(r.category)}, ${dName(r.date)}`)}</small></span><b class="num">${money(r.amount)}</b></button>`;
  const end = ui.ym > shift(nowM, -6) ? nowM : ui.ym; const six = Array.from({ length: 6 }, (_, i) => shift(end, i - 5));
  const bars = (fn, h) => { const v = six.map((m) => sum(get(m).filter(fn))); const x = Math.max(...v, 1); return `<div class="xd-six" style="--bh:${h}px">${six.map((m, i) => `<button type="button" data-xm="${m}" aria-pressed="${m === ui.ym}" aria-label="${esc(mName(m))}: ${money(v[i])}"><span>${v[i] ? k(v[i]) : '–'}</span><i style="height:${v[i] ? Math.max(3, Math.round((v[i] / x) * h)) : 2}px"></i>${esc(mName(m, { month: 'short' }))}</button>`).join('')}</div>`; };
  const addBtns = (cat) => { const c = cat && cat.split('|'); if (c && c[1] === C.LABOUR_CATEGORY) return `<a class="btn primary" href="#/payments">${icon('wallet')} ${esc(t('recordPayment'))}</a>`;
    const kd = c ? c[0] : ui.kind; return `${kd !== 'personal' ? `<button type="button" class="btn primary" data-xadd="business" ${scope === 'business' ? 'id="addE"' : ''}>${icon('plus')} ${esc(both && !c ? t('addBusinessExp') : t('addExpense'))}</button>` : ''}${kd !== 'business' ? `<button type="button" class="btn primary" data-xadd="personal" ${scope === 'personal' ? 'id="addPe"' : ''}>${icon('plus')} ${esc(both && !c ? t('addPersonalExp') : t('addExpense'))}</button>` : ''}`; };
  const chips = fCount ? `<div class="xd-ap">${[...ui.cats.map((x) => [`c:${x}`, label(x.split('|')[1])]), ...(ui.mode ? [['mode', ui.mode]] : []), ...(ui.wallet ? [['wallet', t(ui.wallet === 'owner' ? 'myPocket' : 'factoryCash')]] : []), ...(ui.min ? [['min', t('xdAbove').replace('{a}', `₹${ui.min.toLocaleString('en-IN')}`)]] : [])].map(([a, b]) => `<button type="button" class="chip" data-xrm="${esc(a)}" aria-label="${esc(t('xdRemove'))}: ${esc(b)}">${esc(b)} ${icon('x')}</button>`).join('')}<button type="button" class="chip" data-xclr>${esc(t('xdClear'))}</button></div>` : '';

  const days = {}; for (const r of cur) days[r.date] = (days[r.date] || 0) + r.amount; const nd = daysInMonth(ui.ym); const td = isoDate(); const upto = ui.ym === nowM ? Number(td.slice(8)) : nd;
  let cardsHtml = ''; let shown = [];
  // ---- every entry of the month, with its details; follows the month, the filters and the search
  ui.lsort ||= 'new'; ui.q ||= '';
  const tags = (r) => [r.mode ? `<i>${esc(r.mode)}</i>` : '', r.wallet === 'owner' && (walletOn() || r.kind === 'personal') ? `<i class="own">${esc(t('myPocket'))}</i>` : '', r.ref.hasPhoto ? `<i aria-label="${esc(t('billPhoto'))}">${icon('camera')}</i>` : ''].join('');
  const full = (r, date) => `<button type="button" class="xd-li xd-full" data-xe="${r.source}:${r.id}">${ic(r)}<span class="xd-t"><b>${esc(who(r))}${both ? ` <small class="xd-kind">${r.kind === 'business' ? '🏭' : '🏠'}</small>` : ''}</b><small>${esc([who(r) !== label(r.category) ? label(r.category) : '', date ? dName(r.date) : '', time(r), noteOf(r)].filter(Boolean).join(' · '))}</small><span class="xd-tags">${tags(r)}</span></span><b class="num">${money(r.amount)}</b></button>`;
  const hay = (r) => [who(r), label(r.category), noteOf(r), r.mode, r.notes, dName(r.date), (r.amount / 100).toFixed(2), String(r.amount / 100)].join(' ').toLowerCase();
  const listRows = () => { const q = ui.q.trim().toLowerCase(); const L = q ? cur.filter((r) => q.split(/\s+/).every((w) => hay(r).includes(w))) : [...cur];
    const when = (a, b) => a.date.localeCompare(b.date) || String(a.ref.date).localeCompare(String(b.ref.date)) || (a.at || '').localeCompare(b.at || '');
    return L.sort({ new: (a, b) => when(b, a), old: when, hi: (a, b) => b.amount - a.amount || when(b, a), lo: (a, b) => a.amount - b.amount || when(b, a) }[ui.lsort]); };
  const listBody = () => {
    const L = listRows(); const LIM = 60; const cut = ui.lall ? L : L.slice(0, LIM); let h = '';
    if (!L.length) return `<p class="xd-mut xd-none">${esc(t('xdNoMatch'))}</p>`;
    if (ui.lsort === 'new' || ui.lsort === 'old') { const g = {}; for (const r of cut) (g[r.date] ||= []).push(r); const D = {}; for (const r of L) (D[r.date] ||= []).push(r);
      h = Object.entries(g).map(([d, a]) => `<div class="xd-day"><span>${esc(dName(d, { weekday: 'long', day: 'numeric', month: 'short' }))}</span><span>${money(sum(D[d]))}<small> · ${D[d].length}</small></span></div>${a.map((r) => full(r, false)).join('')}`).join(''); }
    else h = cut.map((r) => full(r, true)).join('');
    return `${h}${L.length > cut.length ? `<button type="button" class="btn soft xd-more" data-xmore>${esc(t('xdMoreN').replace('{n}', L.length))}</button>` : ''}`;
  };
  const listSum = () => { const L = listRows(); return `<span>${ui.q.trim() ? esc(t('xdOf').replace('{a}', L.length).replace('{b}', cur.length)) : en1(cur.length)}</span><b>${money(sum(L))}</b>`; };
  const listBlock = () => `<section class="card xd-all" id="xdAll"><div class="xd-ah"><div><h2>${esc(t('xdAllT'))}</h2><p class="xd-mut">${esc(mName(ui.ym))} · ${esc(t('xdAllHint'))}</p></div><div class="xd-sum" id="xdAllS">${listSum()}</div></div>
    <div class="xd-ac"><label class="xd-q">${icon('search')}<input type="search" id="xdQ" value="${esc(ui.q)}" placeholder="${esc(t('xdSearch'))}" aria-label="${esc(t('xdSearch'))}" autocomplete="off" enterkeyhint="search"></label><div class="xd-wrap" role="group" aria-label="${esc(t('xdSortBy'))}">${[['new', 'xdNewest'], ['old', 'xdOldest'], ['hi', 'xdHi'], ['lo', 'xdLo']].map(([a, b]) => `<button type="button" class="chip ${ui.lsort === a ? 'on' : ''}" data-xls="${a}" aria-pressed="${ui.lsort === a}">${esc(t(b))}</button>`).join('')}</div></div>
    <div class="xd-list" id="xdAllB">${listBody()}</div></section>`;
  const recent = () => recentHtml(rows.map((r) => ({ id: `${r.source}:${r.id}`, date: r.date, at: `${r.ref.date || ''}${r.at || ''}`, title: who(r), sub: who(r) !== label(r.category) ? label(r.category) : '', time: time(r), note: noteOf(r), amount: r.amount, icon: catIcon(r.category), color: catColor(r.category), badge: both ? (r.kind === 'business' ? '🏭' : '🏠') : '', tagsHtml: tags(r) })), { attr: 'data-xe', all: ui.rall, key: `exp_${scope || 'all'}` });
  const drawList = () => { const b = host.querySelector('#xdAllB'); if (!b) return; b.innerHTML = listBody(); host.querySelector('#xdAllS').innerHTML = listSum(); host.querySelectorAll('[data-xls]').forEach((x) => { const on = x.dataset.xls === ui.lsort; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); };
  const toList = () => { const s = host.querySelector('#xdAll'); if (s) { const y = s.getBoundingClientRect().top + scrollY - 84; scrollTo({ top: y, behavior: still() ? 'auto' : 'smooth' }); } };
  const main = () => {
    const top = Object.entries(days).sort((a, b) => b[1] - a[1])[0]; const max = top?.[1] || 1; const off = (new Date(`${ui.ym}-01T00:00`).getDay() + 6) % 7; const wk = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc(), { weekday: 'narrow' }));
    const show = [...cats].sort({ hi: (a, b) => b.total - a.total, lo: (a, b) => a.total - b.total, n: (a, b) => b.count - a.count || b.total - a.total, az: (a, b) => label(a.category).localeCompare(label(b.category)) }[ui.sort]); const pocket = sum(cur.filter((r) => r.wallet === 'owner'));
    cardsHtml = cur.length ? `<section class="xd-cats">${show.map((c) => `<button type="button" class="xd-cat" data-xc="${esc(c.key)}" style="--c:${catColor(c.category)};view-transition-name:${vt[c.key]}"><span class="xd-row">${ic(c)}<strong>${esc(label(c.category))}${kindTag(c)}</strong></span><span class="xd-n">${money(c.total)}</span><span class="xd-tr"><i style="width:${Math.max(1.5, (c.total / cats[0].total) * 100)}%"></i></span><span class="xd-mut">${Math.round((c.total / total) * 100)}%, ${en1(c.count)}</span>${delta(c.total, pc[c.key])}</button>`).join('')}</section>` : ''; shown = show;
    let acc = 0; const ring = cats.map((c) => { const f = c.total / total; const s = `<circle data-xc="${esc(c.key)}" cx="60" cy="60" r="46" fill="none" stroke="${catColor(c.category)}" stroke-width="15" pathLength="100" stroke-dasharray="${Math.max(f * 100 - (cats.length > 1 ? 0.8 : 0), 0.3)} 100" stroke-dashoffset="${-acc * 100}" transform="rotate(-90 60 60)"/>`; acc += f; return s; }).join('');
    return `<div class="xd-head">${scope ? '' : `<div class="xd-kinds" role="group">${[['', t('all')], ['business', t('businessExp')], ['personal', t('personalExp')]].map(([a, b]) => `<button type="button" class="chip ${ui.kind === a ? 'on' : ''}" data-xk="${a}" aria-pressed="${ui.kind === a}">${esc(b)}</button>`).join('')}</div>`}<div class="spacer"></div><div class="btn-row">${addBtns('')}</div></div>
    <section class="xd-hero"><div class="xd-h1">${mon}<p class="xd-big" data-count>${money(total)}</p><span class="xd-pill">${pTotal ? `${total > pTotal ? '▲' : total < pTotal ? '▼' : '='} ${tp(total >= pTotal ? 'xdMore' : 'xdLess', money(Math.abs(total - pTotal)), mName(prevM, { month: 'long' }))}` : `${en1(cur.length)}`}</span>
      <div class="xd-trio"><button type="button" ${top ? `data-xd="${top[0]}"` : 'disabled'}><small>${esc(t('xdHigh'))}</small><b>${top ? esc(dName(top[0])) : '–'}</b></button><button type="button" data-xbig ${cur.length ? '' : 'disabled'}><small>${esc(t('xdPerDay'))}</small><b>${k(Math.round(total / Math.max(1, upto)))}</b></button>${walletOn() ? `<button type="button" data-xw ${pocket ? '' : 'disabled'}><small>${esc(t('myPocket'))}</small><b>${k(pocket)}</b></button>` : `<button type="button" data-xall ${cur.length ? '' : 'disabled'}><small>${esc(t('entries'))}</small><b>${cur.length}</b></button>`}</div></div>
      <div class="xd-cum"><svg role="img" aria-label="${esc(t('xdRun'))}"></svg><output></output></div></section>
    <div class="xd-tools"><button type="button" class="chip" data-xf="">${icon('filter')} ${esc(t('filter'))}${fCount ? ` (${fCount})` : ''}</button><button type="button" class="chip" data-xf="c">${icon('pie')} ${esc(t('category'))}${ui.cats.length ? ` (${ui.cats.length})` : ''}</button>${[['hi', 'xdHi'], ['lo', 'xdLo'], ['n', 'xdMost'], ['az', 'xdAz']].map(([a, b]) => `<button type="button" class="chip ${ui.sort === a ? 'on' : ''}" data-xs="${a}" aria-pressed="${ui.sort === a}">${esc(t(b))}</button>`).join('')}${cur.length ? `<button type="button" class="chip" data-xshare>${icon('share')} ${esc(t('xdReport'))}</button>` : ''}</div>${chips}
    ${cur.length ? `<div id="xv"></div>
    <div class="xd-two"><section class="card" data-xring><h2>${esc(t('xdWhere'))}</h2><div class="xd-ring"><svg viewBox="0 0 120 120" aria-hidden="true">${ring}<text x="60" y="57" text-anchor="middle" font-size="9">${esc(t('total'))}</text><text x="60" y="71" text-anchor="middle" font-size="13" font-weight="800">${k(total)}</text></svg><div>${cats.slice(0, 7).map((c) => `<button type="button" class="xd-lg" data-xc="${esc(c.key)}" style="--c:${catColor(c.category)}"><i></i><span>${esc(label(c.category))}${kindTag(c)}</span><b>${Math.round((c.total / total) * 100)}%</b></button>`).join('')}${cats.length > 7 ? `<button type="button" class="xd-lg" data-xf="c"><i style="--c:var(--ink-4)"></i><span>+${cats.length - 7} ${esc(t('xdOther'))}</span><b>${Math.round((sum(cats.slice(7).map((c) => ({ amount: c.total }))) / total) * 100)}%</b></button>` : ''}</div></div></section>
    <section class="card"><h2>${esc(t('xdDays'))}</h2><p class="xd-mut">${esc(t('xdDaysHint'))}</p><div class="xd-heat">${wk.map((d) => `<span>${esc(d)}</span>`).join('')}${'<i></i>'.repeat(off)}${Array.from({ length: nd }, (_, i) => { const d = `${ui.ym}-${String(i + 1).padStart(2, '0')}`; const v = days[d] || 0; return `<button type="button" data-xd="${d}" ${v ? '' : 'disabled'} style="--h:${v ? Math.round(18 + Math.pow(v / max, 0.45) * 82) : 0}%" aria-label="${esc(dName(d))}: ${money(v)}">${i + 1}</button>`; }).join('')}</div></section>
    <section class="card"><h2>${esc(t('xdSix'))}</h2><p class="xd-mut">${esc(t('xdSixHint'))}</p>${bars(() => true, 150)}</section>
    <section class="card"><div class="xd-row"><h2>${esc(t('xdBig'))}</h2><div class="spacer"></div>${cur.length > 5 ? `<button type="button" class="chip" data-xsee>${esc(t('xdSeeAll'))} ${icon('right')}</button>` : ''}</div>${[...cur].sort((a, b) => b.amount - a.amount).slice(0, 5).map((r) => li(r)).join('')}</section></div>
    ${recent()}${listBlock()}`
    : `<section class="card">${fCount ? emptyState(t('xdNone'), `<button type="button" class="btn primary" data-xclr>${esc(t('xdClear'))}</button>`, 'filter') : emptyState(t('xdEmpty'), '', 'receipt')}</section>${rows.length ? recent() : ''}${rows.length ? `<section class="card" style="margin-top:14px"><h2>${esc(t('xdSix'))}</h2>${bars(() => true, 150)}</section>` : ''}`}`;
  };
  const catPage = () => {
    const [kd, name] = [ui.cat.split('|')[0], ui.cat.split('|').slice(1).join('|')]; const mine = all.filter((r) => keyOf(r) === ui.cat && base(ui)(r)); const L = mine.filter((r) => r.date.slice(0, 7) === ui.ym); const tot = sum(L); const pv = sum(mine.filter((r) => r.date.slice(0, 7) === prevM));
    const sub = (r, date) => [date ? dName(r.date) : '', time(r), noteOf(r), r.mode].filter(Boolean).join(', '); let body;
    if (!L.length) body = emptyState(t('xdNoMonth'), '', 'receipt');
    else if (ui.csort === 'new') { const g = {}; for (const r of [...L].sort((a, b) => b.date.localeCompare(a.date) || String(b.ref.date).localeCompare(String(a.ref.date)) || (b.at || '').localeCompare(a.at || ''))) (g[r.date] ||= []).push(r); body = Object.entries(g).map(([d, a]) => `<div class="xd-day"><span>${esc(dName(d, { weekday: 'long', day: 'numeric', month: 'short' }))}</span><span>${money(sum(a))}</span></div>${a.map((r) => li(r, sub(r, false))).join('')}`).join(''); }
    else body = [...L].sort((a, b) => (ui.csort === 'hi' ? b.amount - a.amount : a.amount - b.amount)).map((r) => li(r, sub(r, true))).join('');
    const v = six.map((m) => sum(mine.filter((r) => r.date.slice(0, 7) === m))); const x = Math.max(...v, 1);
    return `<div class="xd-head"><button type="button" class="btn" data-xback>${icon('left')} ${esc(t('xdAllCats'))}</button><div class="spacer"></div><div class="btn-row">${addBtns(ui.cat)}</div></div>
    <section class="xd-ch" style="--c:${catColor(name)};view-transition-name:${vt[ui.cat]}"><div class="xd-row"><span class="xd-ic">${icon(catIcon(name))}</span><h2>${esc(label(name))}${both ? ` <small>${kd === 'business' ? '🏭' : '🏠'}</small>` : ''}</h2><div class="spacer"></div>${mon}</div>
      <div class="xd-chb"><div><p class="xd-big" data-count>${money(tot)}</p><p>${en1(L.length)}${L.length ? `, ${esc(t('xdAvg'))} ${money(Math.round(tot / L.length))}` : ''}</p>${pv ? `<p>${tot > pv ? '▲' : tot < pv ? '▼' : '='} ${tp(tot >= pv ? 'xdMore' : 'xdLess', money(Math.abs(tot - pv)), mName(prevM, { month: 'long' }))}</p>` : ''}</div>
      <div class="xd-six" style="--bh:78px">${six.map((m, i) => `<button type="button" data-xm="${m}" aria-pressed="${m === ui.ym}" aria-label="${esc(mName(m))}: ${money(v[i])}"><span>${v[i] ? k(v[i]) : '–'}</span><i style="height:${v[i] ? Math.max(3, Math.round((v[i] / x) * 78)) : 2}px"></i>${esc(mName(m, { month: 'short' }))}</button>`).join('')}</div></div></section>
    <div class="xd-tools">${[['new', 'xdByDate'], ['hi', 'xdHi'], ['lo', 'xdLo']].map(([a, b]) => `<button type="button" class="chip ${ui.csort === a ? 'on' : ''}" data-xcs="${a}" aria-pressed="${ui.csort === a}">${esc(t(b))}</button>`).join('')}</div>${ui.mode || ui.wallet || ui.min ? `<div class="xd-ap"><button type="button" class="chip" data-xclr>${esc(t('xdFilterOn'))} ${icon('x')}</button></div>` : ''}
    <section class="card xd-list">${body}</section>`;
  };
  host.classList.add('xd'); host.innerHTML = ui.cat ? catPage() : main();
  host.querySelector('#xdQ')?.addEventListener('input', (e) => { ui.q = e.target.value; ui.lall = false; drawList(); });

  // ---- the same categories as cards, bar graph, line graph, pie or table
  const xv = host.querySelector('#xv');
  if (xv) dataView(xv, { key: scope || 'all', head: t('category'), cards: cardsHtml, rows: shown.map((c) => ({ id: c.key, name: `${label(c.category)}${both ? ` ${c.kind === 'business' ? '🏭' : '🏠'}` : ''}`, value: c.total, sub: `${c.count} ${t(c.count === 1 ? 'entryOne' : 'entriesWord')}`, color: catColor(c.category) })),
    series: seriesOf(days, `${ui.ym}-01`, `${ui.ym}-${nd}`, ui.ym === nowM ? td : ''), open: (id) => { ui.back = scrollY; go(() => { ui.cat = id; }, { top: true }); }, openDay: (d) => daySheet(d), onType: (x) => { host.querySelector('[data-xring]').hidden = x === 'pie'; } });

  // ---- running total line (touch it to read any day)
  const box = host.querySelector('.xd-cum'); const line = (animate) => {
    const s = box.querySelector('svg'), o = box.querySelector('output'); const W = s.clientWidth, H = s.clientHeight; if (!W) return;
    const run = (ym, n) => { const dd = {}; for (const r of get(ym)) dd[+r.date.slice(8)] = (dd[+r.date.slice(8)] || 0) + r.amount; let q = 0; return Array.from({ length: n }, (_, i) => (q += dd[i + 1] || 0)); };
    const last = Math.max(upto, ...cur.map((r) => +r.date.slice(8)), 1); const A = run(ui.ym, last), B = prev.length ? run(prevM, daysInMonth(prevM)) : []; const mx = Math.max(...A, ...B, 1); const X = (i) => 8 + (i * (W - 16)) / 30, Y = (v) => H - 24 - (v / mx) * (H - 70); const pt = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    s.innerHTML = `<path d="${pt(A)}L${X(A.length - 1)} ${H - 24}L8 ${H - 24}Z" fill="#fff" opacity=".17"/>${B.length ? `<path d="${pt(B)}" fill="none" stroke="#fff" opacity=".75" stroke-width="2" stroke-dasharray="4 5"/>` : ''}<path class="ln" d="${pt(A)}" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><g class="mk"></g><g fill="#fff" font-size="12.500"><text x="8" y="${H - 6}">1</text><text x="${X(14)}" y="${H - 6}" text-anchor="middle">15</text><text x="${W - 8}" y="${H - 6}" text-anchor="end">${nd}</text></g>`;
    const hint = B.length ? `${mName(ui.ym, { month: 'short' })} ──  ${mName(prevM, { month: 'short' })} ┄┄` : t('xdRun'); o.textContent = hint;
    if (animate && !still()) { const l = s.querySelector('.ln'); const n = l.getTotalLength(); l.animate([{ strokeDasharray: `${n} ${n}`, strokeDashoffset: n }, { strokeDasharray: `${n} ${n}`, strokeDashoffset: 0 }], { duration: 850, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    s.onpointermove = s.onpointerdown = (e) => { const i = Math.max(0, Math.min(A.length - 1, Math.round(((e.clientX - s.getBoundingClientRect().left - 8) / (W - 16)) * 30))); s.querySelector('.mk').innerHTML = `<line x1="${X(i)}" x2="${X(i)}" y1="34" y2="${H - 24}" stroke="#fff" opacity=".5"/><circle cx="${X(i)}" cy="${Y(A[i])}" r="6" fill="#fff"/>`; o.textContent = `${dName(`${ui.ym}-${String(i + 1).padStart(2, '0')}`)}: ${money(A[i])}${B[i] !== undefined ? ` (${mName(prevM, { month: 'short' })} ${k(B[i])})` : ''}`; };
    s.onpointerleave = () => { s.querySelector('.mk').innerHTML = ''; o.textContent = hint; };
  };
  if (box) { line(true); let w0 = box.clientWidth; new ResizeObserver((_, ob) => { if (!box.isConnected) { ob.disconnect(); return; } if (Math.abs(box.clientWidth - w0) > 2) { w0 = box.clientWidth; line(false); } }).observe(box); }

  // ---- actions
  let gone = false;
  const go = (fn, { top = false, y = null } = {}) => {
    if (gone) return; gone = true;
    const run = () => { fn(); host.onclick = null; expDash(host, ctx, scope); if (top) { const r = host.getBoundingClientRect().top + scrollY - 90; if (scrollY > r) scrollTo(0, Math.max(0, r)); } if (y !== null) scrollTo(0, y); };
    if (still() || !document.startViewTransition || document.hidden) run(); else { document.documentElement.classList.add('xd-vt'); const v = document.startViewTransition(run); v.ready.catch(() => {}); v.finished.catch(() => {}).then(() => document.documentElement.classList.remove('xd-vt')); }
    countUp(host);
  };
  const sheet = (title, list) => { const m = modal({ title, body: `<div class="xd-sum"><span>${en1(list.length)}</span><b>${money(sum(list))}</b></div>${list.map((r) => li(r)).join('')}`, foot: `<button type="button" class="btn" data-close>${esc(t('xdBack'))}</button>` }); m.el.classList.add('xd', 'xd-modal'); m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-xe]'); if (b) { m.close(); setTimeout(() => entry(b.dataset.xe), 200); } }); };
  function daySheet(day) { sheet(dName(day, { weekday: 'long', day: 'numeric', month: 'long' }), cur.filter((r) => r.date === day).sort((a, c) => c.amount - a.amount)); }
  const entry = (id) => {
    const [src, rid] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]; const r = all.find((x) => x.source === src && x.id === rid); if (!r) return; const pay = src === 'payroll' ? S.data.payments.find((p) => p.id === r.ref.linkedPaymentId) : null;
    const kv = [[t('ppPaidTo'), r.party || '—'], ...(r.source === 'purchase' && r.ref.itemName ? [[t('item'), r.ref.itemName]] : []), [t('date'), `${dName(r.date, { day: 'numeric', month: 'long', year: 'numeric' })}${time(r) ? `, ${time(r)}` : ''}`], [t('mode'), r.mode], ...(walletOn() || r.kind === 'personal' ? [[t('paidFrom'), t(r.wallet === 'owner' ? 'myPocket' : 'factoryCash')]] : []), ...(r.ref.subcategory ? [[t('subcategory'), r.ref.subcategory]] : []), ...(r.notes ? [[t('notes'), r.notes]] : [])];
    const m = modal({ title: label(r.category), body: `<div class="xd-row">${ic(r)}<p class="xd-n" style="margin:0;font-size:1.9rem">${money(r.amount)}</p></div><dl class="xd-kv">${kv.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`,
      foot: `<button type="button" class="btn" data-close>${esc(t('xdBack'))}</button>${ui.cat === keyOf(r) ? '' : `<button type="button" class="btn" data-xo="cat">${esc(t('xdOpenCat'))}</button>`}${r.ref.hasPhoto ? `<button type="button" class="btn" data-xo="photo">${icon('camera')} ${esc(t('billPhoto'))}</button>` : ''}<button type="button" class="btn" data-xo="edit">${icon('edit')} ${esc(t('edit'))}</button><button type="button" class="btn primary" data-xo="rcpt">${icon('receipt')} ${esc(t('xdReceipt'))}</button>` });
    m.el.classList.add('xd', 'xd-modal'); m.el.addEventListener('click', (e) => { const a = e.target.closest('[data-xo]')?.dataset.xo; if (!a) return; m.close(); setTimeout(async () => {
      if (a === 'cat') { ui.back = scrollY; go(() => { ui.cat = keyOf(r); ui.ym = r.date.slice(0, 7); }, { top: true }); }
      if (a === 'photo') { const d = await S.repo.store.getBlob(S.ns, `bill_${r.id}`); modal({ title: t('billPhoto'), body: d ? `<img src="${d}" alt="" style="width:100%;border-radius:8px">` : `<p class="muted">${esc(t('xdNoPhoto'))}</p>` }); }
      if (a === 'edit') { if (src === 'expense') expenseForm(ctx, r.ref); else if (src === 'personal') personalForm(ctx, r.ref); else if (src === 'purchase') purchaseModal(ctx, r.ref.linkedPurchaseId); else { goTo(pay?.salaryMonth ? '#/salary' : '#/payments'); toast(t('xdEditPay')); } }
      if (a === 'rcpt') openReceipt(ctx, r.ref, src);
    }, 200); });
  };
  const filter = (only) => {
    const st = { mode: ui.mode, wallet: ui.wallet, min: ui.min, cats: [...ui.cats] }; const month = all.filter((r) => r.date.slice(0, 7) === ui.ym); let topKeys = [];
    const m = modal({ title: t(only ? 'xdWhich' : 'xdFilterT'), body: '<div id="xfB"></div>', foot: `<button type="button" class="btn" data-close>${icon('left')} ${esc(t('cancel'))}</button><button type="button" class="btn primary" data-xap></button>` }); m.el.classList.add('xd', 'xd-modal'); const B = m.el.querySelector('#xfB');
    const draw = () => {
      const A = month.filter(base(st)); const G = group(A); for (const x of st.cats) if (!G.some((c) => c.key === x)) G.push({ key: x, category: x.split('|').slice(1).join('|'), kind: x.split('|')[0], total: 0, count: 0 }); const T = sum(A) || 1; const mx = G[0]?.total || 1; topKeys = G.slice(0, 3).map((c) => c.key); const L = month.filter(pass(st));
      const g = (l, key, o) => `<p class="xd-lab">${esc(l)}</p><div class="xd-wrap">${o.map(([v, x]) => `<button type="button" class="chip ${String(st[key]) === String(v) ? 'on' : ''}" data-fk="${key}" data-fv="${esc(v)}" aria-pressed="${String(st[key]) === String(v)}">${esc(x)}</button>`).join('')}</div>`; const modes = [...new Set([...all.map((r) => r.mode), st.mode].filter(Boolean))];
      B.innerHTML = `${only ? '' : g(t('mode'), 'mode', [['', t('all')], ...modes.map((x) => [x, x])]) + (walletOn() && ui.kind !== 'personal' ? g(t('paidFrom'), 'wallet', [['', t('all')], ['factory', t('factoryCash')], ['owner', t('myPocket')]]) : '') + g(t('amount'), 'min', [[0, t('all')], [500, t('xdAbove').replace('{a}', '₹500')], [2000, t('xdAbove').replace('{a}', '₹2,000')], [10000, t('xdAbove').replace('{a}', '₹10,000')]])}
        <p class="xd-lab">${esc(t('xdCatHint'))}</p><div class="xd-wrap"><button type="button" class="chip ${st.cats.length ? '' : 'on'}" data-ct="*all" aria-pressed="${!st.cats.length}">${esc(t('all'))}</button>${G.length > 3 ? `<button type="button" class="chip" data-ct="*top">${esc(t('xdTop3'))}</button>` : ''}</div>
        ${G.map((c, i) => `<button type="button" class="xd-fr" data-ct="${esc(c.key)}" aria-pressed="${st.cats.includes(c.key)}" style="--c:${catColor(c.category)}">${ic(c)}<span class="xd-t"><span class="xd-row"><b>${i + 1}. ${esc(label(c.category))}${kindTag(c)}</b><b class="num">${money(c.total)}</b></span><span class="xd-tr"><i style="width:${(c.total / mx) * 100}%"></i></span><small>${Math.round((c.total / T) * 100)}%, ${en1(c.count)}</small></span><span class="xd-ck">${icon('check')}</span></button>`).join('') || `<p class="xd-mut">${esc(t('xdNoMonth'))}</p>`}`;
      m.el.querySelector('[data-xap]').textContent = `${t('xdShow')} ${L.length} · ${money(sum(L))}`;
    }; draw();
    m.el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; const y = m.el.querySelector('.modal-body').scrollTop;
      if (d.fk) st[d.fk] = d.fk === 'min' ? Number(d.fv) : d.fv; else if (d.ct) st.cats = d.ct === '*all' ? [] : d.ct === '*top' ? [...topKeys] : st.cats.includes(d.ct) ? st.cats.filter((x) => x !== d.ct) : [...st.cats, d.ct]; else if ('xap' in d) { m.close(); setTimeout(() => go(() => Object.assign(ui, st)), 200); return; } else return;
      const fk = d.fk ? `[data-fk="${d.fk}"][data-fv="${CSS.escape(d.fv)}"]` : `[data-ct="${CSS.escape(d.ct)}"]`; draw(); m.el.querySelector('.modal-body').scrollTop = y; m.el.querySelector(fk)?.focus({ preventScroll: true }); });
  };
  host.onclick = (e) => {
    const b = e.target.closest('button,[data-xc]'); if (!b || !host.contains(b)) return; const d = b.dataset;
    if ('xm' in d) { if (d.xm <= nowM) go(() => { ui.ym = d.xm; ui.lall = false; }); } else if ('xk' in d) go(() => { ui.kind = d.xk; ui.cats = []; }); else if ('xs' in d) go(() => { ui.sort = d.xs; }); else if ('xcs' in d) go(() => { ui.csort = d.xcs; });
    else if ('xc' in d) { ui.back = scrollY; go(() => { ui.cat = d.xc; }, { top: true }); } else if ('xback' in d) go(() => { ui.cat = ''; }, { y: ui.back || 0 });
    else if ('xe' in d) entry(d.xe); else if ('xd' in d) daySheet(d.xd); else if ('xbig' in d) sheet(t('xdBig'), [...cur].sort((a, c) => c.amount - a.amount).slice(0, 15)); else if ('xw' in d) sheet(t('fromMyPocket'), cur.filter((r) => r.wallet === 'owner').sort((a, c) => c.amount - a.amount)); else if ('xall' in d) { if (ui.lsort !== 'new' || ui.q) { ui.lsort = 'new'; ui.q = ''; host.querySelector('#xdQ').value = ''; drawList(); } toList(); }
    else if ('xls' in d) { ui.lsort = d.xls; ui.lall = false; drawList(); } else if ('xmore' in d) { ui.lall = true; drawList(); } else if ('elrall' in d) { const y = scrollY; go(() => { ui.rall = true; }, { y }); } else if (d.rng) { const y = scrollY; setRange(`exp_${scope || 'all'}`, Number(d.rng)); go(() => { ui.rall = false; }, { y }); } else if ('xsee' in d) { ui.lsort = 'hi'; ui.q = ''; host.querySelector('#xdQ').value = ''; drawList(); toList(); }
    else if ('xf' in d) filter(d.xf === 'c'); else if ('xclr' in d) go(() => { ui.mode = ui.wallet = ''; ui.min = 0; ui.cats = []; }); else if ('xrm' in d) go(() => { if (d.xrm.startsWith('c:')) ui.cats = ui.cats.filter((x) => x !== d.xrm.slice(2)); else ui[d.xrm] = d.xrm === 'min' ? 0 : ''; });
    else if ('xadd' in d) { const c = ui.cat ? ui.cat.split('|').slice(1).join('|') : ''; (d.xadd === 'business' ? expenseForm : personalForm)(ctx, null, c); }
    else if ('xshare' in d) { const p = monthPaper(S, scope === 'personal' ? t('personalExpenses') : scope === 'business' ? t('factoryExpenses') : t('expenseLedger'), mName(ui.ym), cats.map((c) => ({ ...c, label: `${label(c.category)}${both && c.kind === 'personal' ? ` (${t('personalExp')})` : ''}` })), total); paperWindow(ctx, { paper: p, title: `${t('xdReport')} · ${mName(ui.ym)}`, text: paperText(p) }); }
  };
}

/** The right receipt for any expense record: worker payment, supplier payment or voucher. */
export function openReceipt(ctx, e, src) {
  const { S } = ctx;
  if (e.linkedPaymentId) { const p = S.data.payments.find((x) => x.id === e.linkedPaymentId); if (p) receiptModal(ctx, p); else toast(t('xdNoRec'), 'bad'); return; }
  let p; let phone = '';
  if (e.linkedPurchaseId) { const list = e.batch ? S.data.expenses_factory.filter((x) => x.batch === e.batch && C.activeExp(x)) : [e]; p = supplierPaper(S, list.length ? list : [e]); phone = S.data.stock_moves.find((m) => m.id === e.linkedPurchaseId)?.supplierPhone || ''; } else p = expensePaper(S, e, src === 'personal');
  paperWindow(ctx, { paper: p, title: `${p.title} · ${p.no}`, text: paperText(p), mobile: phone });
}
