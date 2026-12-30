// Expense Ledger: every expense in one register — business bills, salaries & wages, stock purchases
// and personal / household spending — with a timeline, category classification and monthly trend.
import * as C from './calc.js';
import { fromPaise } from './money.js';
import { esc, isoMonth, isoDate, addDays } from './util.js';
import { t } from './i18n.js';
import { icon, emptyState, chart, palette, opt, download, ensureJsPdf, catColor, toast } from './dom.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, csvButton, bindCsv, kpi, tablePdf, walletBadge, modeBadge, walletOn } from './common.js';
import { expenseForm } from './expenses.js';
import { personalForm } from './personal.js';
import { purchaseModal } from './inventory.js';
import { expDash } from './expdash.js';

/** Quick periods: [key, label, from, to] */
function periods() {
  const td = isoDate(); const d = new Date(td + 'T00:00'); const dow = (d.getDay() + 6) % 7; // Monday = 0
  const ym = td.slice(0, 7); const [y, m] = ym.split('-').map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return [
    ['today', t('today'), td, td], ['week', t('thisWeek'), addDays(td, -dow), td],
    ['month', t('thisMonth'), monthRange(ym).from, monthRange(ym).to], ['lastmonth', t('lastMonth'), monthRange(prev).from, monthRange(prev).to],
    ['year', t('thisYear'), `${y}-01-01`, `${y}-12-31`], ['all', t('allTime'), '2000-01-01', td],
  ];
}
/** What the money was for, in plain words (salary instead of the internal category name). */
const purpose = (r) => (r.source === 'payroll' || r.key === C.LABOUR_CATEGORY || r.category === C.LABOUR_CATEGORY ? t('payroll') : (r.category || r.key));
const SRC = () => ({ expense: ['🧾', ''], payroll: ['👷', t('payroll')], purchase: ['🚚', t('purchases')], personal: ['🏠', ''] });
const monthName = (ym) => new Date(`${ym}-01T00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'ledger', { view: 'dash', tab: 'timeline', kind: '', cat: '', wallet: '', ...monthRange() });
  if (!walletOn()) st.wallet = '';
  const sw = `<div class="tabs" role="tablist">${[['dash', t('dashboard')], ['all', t('xdAllEntries')]].map(([k, l]) => `<button role="tab" type="button" data-lv="${k}" class="${st.view === k ? 'active' : ''}" aria-selected="${st.view === k}">${esc(l)}</button>`).join('')}</div>`;
  const bindSw = () => v.querySelectorAll('[data-lv]').forEach((b) => { b.onclick = () => { st.view = b.dataset.lv; ctx.rerender(); }; });
  if (st.view === 'dash') { v.innerHTML = `${sw}<div id="xdash"></div>`; bindSw(); expDash(v.querySelector('#xdash'), ctx, ''); return; }
  const L = C.expenseLedger(S.data, { from: st.from, to: st.to, kind: st.kind, category: st.cat, wallet: st.wallet });
  const T = L.totals;
  v.innerHTML = `${sw}
    <div class="card">
      <div class="period-chips" role="group" aria-label="Period">${periods().map(([k, label, from, to]) => `<button type="button" class="chip ${st.from === from && st.to === to ? 'on' : ''}" data-period="${k}">${esc(label)}</button>`).join('')}</div>
      <div class="toolbar">${rangeFields(st)}
        <div class="field"><label>Type</label><select data-f="kind">${opt('', t('allExpenses'), st.kind)}${opt('business', '🏭 ' + t('businessExp'), st.kind)}${opt('personal', '🏠 ' + t('personalExp'), st.kind)}</select></div>
        <div class="field"><label>${t('category')}</label><select data-f="cat">${opt('', t('all'), st.cat)}${L.categories.map((c) => opt(c, c, st.cat)).join('')}</select></div>
        ${walletOn() ? `<div class="field"><label>${t('paidFrom')}</label><select data-f="wallet">${opt('', t('all'), st.wallet)}${opt('owner', '👤 ' + t('myPocket'), st.wallet)}${opt('factory', '🏭 ' + t('factoryCash'), st.wallet)}</select></div>` : ''}
        <div class="field" style="flex:1 1 180px"><label>${t('search')}</label><input type="search" id="lgSearch" placeholder="vendor, worker, note…" autocomplete="off"></div>
        <div class="spacer"></div>
        <div class="btn-row"><button class="btn" id="lgBiz">${icon('plus')} ${t('addBusinessExp')}</button><button class="btn" id="lgPers">${icon('plus')} ${t('addPersonalExp')}</button></div>
      </div>
      <div class="kpis six">
        ${kpi(t('totalSpent'), money(T.total), `${T.count} ${t('entriesWord')} · ${t('avgPerDay').toLowerCase()} ${money(T.avgPerDay)}`, 'bad', 'receipt')}
        ${kpi('🏭 ' + t('businessExp'), money(T.business), T.total ? `${Math.round((T.business / T.total) * 100)} % of total` : '', 'accent', 'box')}
        ${kpi('🏠 ' + t('personalExp'), money(T.personal), T.total ? `${Math.round((T.personal / T.total) * 100)} % of total` : '', '', 'user')}
        ${kpi('👷 ' + t('payroll'), money(T.payroll), '', 'warn', 'users')}
        ${kpi('🚚 ' + t('purchases'), money(T.purchases), 'paid to suppliers', '', 'truck')}
        ${walletOn() ? kpi('👤 ' + t('fromMyPocket'), money(T.ownerFunds), `🏭 ${money(T.businessFunds)} from business`, '', 'wallet')
          : kpi(t('topCategory'), L.byCategory[0] ? money(L.byCategory[0].total) : '—', L.byCategory[0] ? `${esc(purpose(L.byCategory[0]))} · ${L.byCategory[0].share.toFixed(0)} %` : '', '', 'chart')}
      </div>
      ${tabs(st, [['timeline', `🕒 ${t('timeline')}`], ['cats', `🗂️ ${t('byCategory')}`], ['trend', `📈 ${t('trend')}`]])}
      <div id="lgBody"></div>
    </div>`;
  bindSw(); bindTabs(v, st, ctx.rerender); bindFilters(v, st, ctx.rerender);
  v.querySelectorAll('[data-period]').forEach((b) => { b.onclick = () => { const p = periods().find((x) => x[0] === b.dataset.period); st.from = p[2]; st.to = p[3]; ctx.fx?.select?.(); ctx.rerender(); }; });
  v.querySelector('#lgBiz').onclick = () => expenseForm(ctx);
  v.querySelector('#lgPers').onclick = () => personalForm(ctx);
  const body = v.querySelector('#lgBody');
  ({ timeline, cats, trend })[st.tab](body, ctx, st, L);
  // live search over the timeline rows (keeps the keyboard open)
  const search = v.querySelector('#lgSearch');
  const apply = () => {
    const q = search.value.trim().toLowerCase();
    body.querySelectorAll('.ledger-day-group').forEach((g) => {
      let n = 0; g.querySelectorAll('[data-row]').forEach((r) => { const ok = !q || r.dataset.row.includes(q); r.hidden = !ok; if (ok) n++; });
      g.hidden = n === 0;
    });
  };
  search.addEventListener('input', apply);
  if (st.tab !== 'timeline') search.closest('.field').hidden = true;
  const header = ['Date', 'Type', 'Category', 'Source', 'Paid to', 'Mode', 'Paid from', 'Notes', 'Amount'];
  const rowsFn = () => L.list.map((r) => [r.date, r.kind === 'business' ? 'Business' : 'Personal', r.category, { expense: 'Expense', payroll: 'Salary / wages', purchase: 'Stock purchase', personal: 'Personal' }[r.source], r.party, r.mode, r.wallet === 'owner' ? 'Owner funds' : 'Business cash/bank', r.notes, fromPaise(r.amount)]);
  bindCsv(v, 'lg', `expense_ledger_${st.from}_${st.to}.csv`, header, rowsFn);
  v.querySelector('#lgPdf')?.addEventListener('click', async () => {
    await ensureJsPdf();
    const summary = [['', '', 'TOTAL SPENT', '', '', '', '', '', fromPaise(T.total)], ['', '', 'Business', '', '', '', '', '', fromPaise(T.business)], ['', '', 'Personal', '', '', '', '', '', fromPaise(T.personal)],
      ...L.byCategory.map((c) => ['', c.kind === 'business' ? 'Business' : 'Personal', c.key, `${c.count} entries`, `${c.share.toFixed(1)} %`, '', '', '', fromPaise(c.total)]), ['', '', '', '', '', '', '', '', '']];
    download(`expense_ledger_${st.from}_${st.to}.pdf`, tablePdf('Expense Ledger', `${st.from} to ${st.to}`, header, [...summary, ...rowsFn()], S.settings.factoryName).output('blob'));
  });
}

/** Who / what the expense was for: worker, item bought, shop or vendor. */
const whatFor = (r) => (r.source === 'payroll' ? r.party : r.source === 'purchase' ? `${r.ref.itemName || ''}${r.party ? ` (${r.party})` : ''}` : r.party);
const noteOf = (r) => (r.source === 'purchase' ? '' : r.source === 'payroll' ? (/^Advance/.test(r.notes) ? t('advance') : '') : [r.ref.subcategory, r.notes].filter(Boolean).join(' · '));
const exportRow = () => `<div class="btn-row" style="margin:4px 0 8px"><div class="spacer"></div>${csvButton('lg')}<button class="btn sm" id="lgPdf">${icon('print')} PDF</button></div>`;

// ---------------------------------------------------------------- timeline
function timeline(body, ctx, st, L) {
  const { S } = ctx;
  const rows = L.list.slice(0, 500);
  const byDay = rows.reduce((m, r) => { (m[r.date] ||= []).push(r); return m; }, {});
  const monthTot = rows.reduce((m, r) => { const k = r.date.slice(0, 7); m[k] = (m[k] || 0) + r.amount; return m; }, {});
  let lastMonth = '';
  const monthHead = (d) => { const k = d.slice(0, 7); if (k === lastMonth) return ''; lastMonth = k; return `<div class="ledger-month"><span>${esc(new Date(k + '-01T00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }))}</span><b>− ${money(monthTot[k])}</b></div>`; };
  body.innerHTML = rows.length ? `${exportRow()}<div class="ledger-list">${Object.entries(byDay).map(([d, arr]) => `${monthHead(d)}<div class="ledger-day-group">
      <div class="ledger-day"><span>${esc(new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</span><span>− ${money(arr.reduce((s, r) => s + r.amount, 0))}</span></div>
      ${arr.map((r) => { const [emo, tag] = SRC()[r.source]; return `<button type="button" class="ledger-row as-btn" data-open="${r.source}:${r.id}" data-row="${esc(`${r.category} ${r.party} ${r.notes} ${r.mode}`.toLowerCase())}">
        <span class="l-ico out" style="background:color-mix(in srgb, ${catColor(r.category)} 16%, transparent)" aria-hidden="true">${emo}</span>
        <span class="l-main"><b>${esc(purpose(r))}${whatFor(r) ? ` — ${esc(whatFor(r))}` : ''}</b>
          <small><span class="badge ${r.kind === 'business' ? 'info' : ''}">${r.kind === 'business' ? '🏭 ' + esc(t('businessExp')) : '🏠 ' + esc(t('personalExp'))}</span>${tag ? `<span class="badge warn">${esc(tag)}</span>` : ''}${modeBadge(r.mode)} ${walletBadge(r.ref.paidFrom ? r.ref : { paidFrom: r.wallet })}</small>${noteOf(r) ? `<span class="l-note">📝 ${esc(noteOf(r))}</span>` : ''}</span>
        <span class="l-amt out">− ${money(r.amount)}</span></button>`; }).join('')}</div>`).join('')}</div>
      ${L.list.length > rows.length ? `<p class="hint">Showing the latest ${rows.length} of ${L.list.length} — narrow the dates or export CSV for all.</p>` : ''}
      <p class="hint">Tap an entry to edit it. Salaries open in Payments and stock purchases in Inventory, because they are linked records.</p>`
    : emptyState('No expenses in this period', '', 'receipt');
  body.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => {
    const [src, id] = b.dataset.open.split(':');
    if (src === 'expense') { const e = S.data.expenses_factory.find((x) => x.id === id); if (e) expenseForm(ctx, e); }
    else if (src === 'personal') { const e = S.data.expenses_personal.find((x) => x.id === id); if (e) personalForm(ctx, e); }
    else if (src === 'payroll') { location.hash = '#/payments'; toast('Salary entries are edited from Payments → History'); }
    else if (src === 'purchase') { const e = S.data.expenses_factory.find((x) => x.id === id); if (e) purchaseModal(ctx, e.linkedPurchaseId); }
  }; });
}

// ---------------------------------------------------------------- by category
function cats(body, ctx, st, L) {
  const groups = [['business', '🏭 ' + t('businessExp')], ['personal', '🏠 ' + t('personalExp')]].map(([k, label]) => [k, label, L.byCategory.filter((c) => c.kind === k)]).filter(([, , arr]) => arr.length);
  const max = Math.max(1, ...L.byCategory.map((c) => c.total));
  body.innerHTML = L.byCategory.length ? `${exportRow()}<div class="grid two"><div class="chart-box" style="height:300px"><canvas id="lgDonut"></canvas></div>
    <div>${groups.map(([, label, arr]) => `<h3 style="margin:4px 0 8px">${label} · ${money(arr.reduce((s, c) => s + c.total, 0))}</h3>
      <div class="cat-table">${arr.map((c) => `<div class="ct-row"><span class="cat-dot" style="background:${catColor(c.key)}"></span><div class="ct-main"><div class="ct-top"><b>${esc(purpose(c))}</b><b class="num">${money(c.total)}</b></div>
        <div class="bar"><i style="width:${Math.max(2, Math.round((c.total / max) * 100))}%;background:${catColor(c.key)}"></i></div><small>${c.count} ${t('entriesWord')} · ${c.share.toFixed(1)} % ${t('share').toLowerCase()} · last ${c.last}</small></div></div>`).join('')}</div>`).join('')}</div></div>`
    : emptyState('No expenses in this period', '', 'receipt');
  if (!L.byCategory.length) return;
  const top = L.byCategory.slice(0, 10);
  chart('lgDonut', { type: 'doughnut', data: { labels: top.map((c) => `${purpose(c)}${c.kind === 'personal' ? ' (personal)' : ''}`), datasets: [{ rupee: true, data: top.map((c) => c.total / 100), backgroundColor: top.map((c) => catColor(c.key)) }] },
    options: { cutout: '60%', plugins: { legend: { position: 'bottom' }, title: { display: true, text: 'Where the money went' } } } });
}

// ---------------------------------------------------------------- monthly trend (last 12 months up to the end date)
function trend(body, ctx, st, L) {
  const { S } = ctx;
  const end = (st.to || '').slice(0, 7) || isoMonth();
  const months = []; let [y, m] = end.split('-').map(Number);
  for (let i = 0; i < 12; i++) { months.unshift(`${y}-${String(m).padStart(2, '0')}`); m--; if (!m) { m = 12; y--; } }
  const all = C.expenseLedger(S.data, { from: `${months[0]}-01`, to: `${end}-31`, kind: st.kind, category: st.cat, wallet: st.wallet });
  const get = (k) => all.byMonth.find((x) => x.key === k) || { business: 0, personal: 0, total: 0 };
  const has = months.some((k) => get(k).total);
  body.innerHTML = has ? `${exportRow()}<div class="chart-box" style="height:300px"><canvas id="lgTrend"></canvas></div>
    <div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Month</th><th class="num">🏭 ${t('businessExp')}</th><th class="num">🏠 ${t('personalExp')}</th><th class="num">${t('total')}</th><th class="num hide-mobile">vs previous</th></tr></thead><tbody>
    ${months.slice().reverse().map((k, i, arr) => { const g = get(k); const prev = get(arr[i + 1] || ''); const diff = prev.total ? ((g.total - prev.total) / prev.total) * 100 : null;
      return `<tr><td>${monthName(k)}</td><td class="num">${money(g.business)}</td><td class="num">${money(g.personal)}</td><td class="num"><b>${money(g.total)}</b></td><td class="num hide-mobile">${diff === null ? '—' : `<span style="color:${diff > 0 ? 'var(--bad)' : 'var(--good)'}">${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(0)} %</span>`}</td></tr>`; }).join('')}
    </tbody></table></div><p class="hint">The chart always shows the 12 months up to the “${t('to')}” date, using the same type / category / paid-from filters.</p>`
    : emptyState('No expenses in the last 12 months', '', 'chart');
  if (!has) return;
  chart('lgTrend', { type: 'bar', data: { labels: months.map(monthName), datasets: [
    { label: `${t('businessExp')} ₹`, data: months.map((k) => get(k).business / 100), backgroundColor: palette()[0], borderRadius: 6, stack: 's' },
    { label: `${t('personalExp')} ₹`, data: months.map((k) => get(k).personal / 100), backgroundColor: palette()[4], borderRadius: 6, stack: 's' }] },
  options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true } } } });
}
