// My Money: every rupee that came in or went out — sales, expenses, worker payments, personal spending —
// in one list, showing which money came from / went into the owner's own pocket and which from the factory cash/bank.
import * as C from './calc.js';
import { fromPaise } from './money.js';
import { esc } from './util.js';
import { t } from './i18n.js';
import { icon, emptyState, chart, palette, opt, download, ensureJsPdf, catColor } from './dom.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, csvButton, bindCsv, kpi, tablePdf } from './common.js';
import { cashEntryForm } from './reports.js';
import { saleForm } from './sales.js';

const EMOJI = { sale: '🛍️', income: '💵', worker: '👷', factory: '🧾', personal: '🏠', owner_in: '👤', owner_out: '🏭' };
const HREF = { sale: '#/sales', income: '#/reports', worker: '#/payments', factory: '#/expenses', personal: '#/personal', owner_in: '#/reports', owner_out: '#/reports' };
const signed = (r) => (r.dir === 'in' ? `+ ${money(r.amount)}` : r.dir === 'out' ? `− ${money(r.amount)}` : `⇄ ${money(r.amount)}`);
const pm = (n) => `${n > 0 ? '+ ' : n < 0 ? '− ' : ''}${money(Math.abs(n))}`;

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'mymoney', { tab: 'all', wallet: '', ...monthRange() });
  const L = C.moneyLedger(S.data, { from: st.from, to: st.to });
  const T = L.totals;
  const dues = C.customerDues(S.data.sales || [], S.data.sale_receipts || []);
  const pp = C.pendingPayables(S.data.workers, S.data.production, S.data.payments);
  const rows = L.rows.filter((r) => (st.tab === 'all' || r.dir === st.tab)
    && (!st.wallet || r.dir === 'move' || r.wallet === st.wallet));
  const shown = rows.slice(0, 400);
  const byDay = shown.reduce((m, r) => { (m[r.date] ||= []).push(r); return m; }, {});

  v.innerHTML = `
    <section class="money-hero">
      <h2>👤 ${esc(t('myPocket'))} <span style="font-size:.8rem;font-weight:600;opacity:.85">${st.from} → ${st.to}</span></h2>
      <div class="mh-grid">
        <div><small>⬇️ ${esc(t('inPocket'))}</small><b data-count>${money(T.inOwner + T.takenOut)}</b></div>
        <div><small>⬆️ ${esc(t('outPocket'))}</small><b data-count>${money(T.outOwner + T.putIn)}</b></div>
        <div><small>${esc(t('pocketNet'))}</small><b>${pm(T.pocketNet)}</b></div>
      </div>
      <p>🏭 ${esc(t('ownMoneyIn'))}: <b>${money(Math.max(0, T.ownMoneyIntoFactory))}</b> <span style="opacity:.85">(${money(T.outOwnerFactory)} business bills & salaries paid by owner${T.putIn ? ` + ${money(T.putIn)} capital` : ''}${T.takenOut ? ` − ${money(T.takenOut)} drawings` : ''}) · 🏠 personal ${money(T.personalOut)}</span></p>
    </section>
    ${tabs(st, [['all', `🔁 ${t('allMoney')}`], ['in', `⬇️ ${t('moneyIn')}`], ['out', `⬆️ ${t('moneyOut')}`]])}
    <div class="card">
      <div class="toolbar">${rangeFields(st)}
        <div class="field"><label>${t('wholeHisab')}</label><select data-f="wallet">${opt('', t('all'), st.wallet)}${opt('owner', '👤 ' + t('myPocket'), st.wallet)}${opt('factory', '🏭 ' + t('factoryCash'), st.wallet)}</select></div>
        <div class="spacer"></div>
        <div class="btn-row"><button class="btn sm" data-ce="owner_in">👤→🏭 ${t('putIntoFactory')}</button><button class="btn sm" data-ce="owner_out">🏭→👤 ${t('takeFromFactory')}</button><button class="btn sm primary" id="mmSale">${icon('plus')} ${t('newSale')}</button></div>
      </div>
      <div class="kpis">
        ${kpi(t('moneyIn'), money(T.moneyIn), `👤 ${money(T.inOwner)} · 🏭 ${money(T.inFactory)}`, 'good', 'trend')}
        ${kpi(t('moneyOut'), money(T.moneyOut), `factory ${money(T.factoryOut)} · personal ${money(T.personalOut)}`, 'bad', 'wallet')}
        ${kpi(t('net'), pm(T.net), `${t('moneyIn')} − ${t('moneyOut')}`, T.net >= 0 ? 'accent' : 'bad', 'rupee')}
        ${kpi(t('toReceive'), money(dues.totalDue), 'as of today', dues.totalDue ? 'warn' : '', 'clock')}
        ${kpi(t('workersOwed'), money(pp.payable), 'as of today', pp.payable ? 'warn' : '', 'users')}
      </div>
      <div class="grid wide-left">
        <section>
          <div class="btn-row" style="margin-bottom:6px"><b>${rows.length} ${t('entries').toLowerCase()}</b><div class="spacer"></div>${csvButton('mm')}<button class="btn sm" id="mmPdf">${icon('print')} PDF</button></div>
          ${shown.length ? `<div class="ledger-list">${Object.entries(byDay).map(([d, arr]) => {
            const dayNet = arr.reduce((s, r) => s + (r.dir === 'in' ? r.amount : r.dir === 'out' ? -r.amount : 0), 0);
            return `<div class="ledger-day"><span>${esc(new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span>${pm(dayNet)}</span></div>` +
              arr.map((r) => `<a class="ledger-row" href="${HREF[r.kind]}"><span class="l-ico ${r.dir}" aria-hidden="true">${EMOJI[r.kind] || '•'}</span>
                <span class="l-main"><b>${esc(r.title)}</b><small>${esc(r.sub)} ${r.dir === 'move' ? `<span class="badge info">${r.kind === 'owner_in' ? '👤 → 🏭' : '🏭 → 👤'}</span>` : r.wallet === 'owner' ? `<span class="badge w-owner">👤 ${esc(r.dir === 'in' ? t('intoMyPocket') : t('fromMyPocket'))}</span>` : `<span class="badge w-factory">🏭 ${esc(t('factory'))}</span>`}</small></span>
                <span class="l-amt ${r.dir}">${signed(r)}</span></a>`).join('');
          }).join('')}</div>${rows.length > shown.length ? `<p class="hint">Showing the latest ${shown.length} — narrow the dates or export CSV for all ${rows.length}.</p>` : ''}`
            : emptyState('No money in or out in this period', '', 'wallet')}
        </section>
        <section class="stack">
          <div class="card" style="box-shadow:none"><h3 style="margin-bottom:10px">👤 ${t('pocketWhere')}</h3>
            ${L.pocketByCat.length ? `<div class="cat-bars">${L.pocketByCat.slice(0, 8).map((x) => `<div class="cb" style="--c:${catColor(x.key)}"><span>${esc(x.key)}</span><b class="num">${money(x.total)}</b><div class="bar"><i style="width:${Math.round((x.total / L.pocketByCat[0].total) * 100)}%;background:${catColor(x.key)}"></i></div></div>`).join('')}</div>` : `<p class="muted small">Nothing paid from your pocket in this period.</p>`}</div>
          ${L.byDay.length ? `<div class="card" style="box-shadow:none"><h3 style="margin-bottom:10px">${t('moneyIn')} / ${t('moneyOut')}</h3><div class="chart-box" style="height:220px"><canvas id="mmDay"></canvas></div></div>` : ''}
        </section>
      </div>
    </div>`;
  bindTabs(v, st, ctx.rerender); bindFilters(v, st, ctx.rerender);
  v.querySelectorAll('[data-ce]').forEach((b) => { b.onclick = () => cashEntryForm(ctx, b.dataset.ce); });
  v.querySelector('#mmSale').onclick = () => saleForm(ctx);
  const header = ['Date', 'In/Out', 'What', 'Details', 'Category', 'Mode', 'Whose money', 'Amount'];
  const csvRows = () => rows.map((r) => [r.date, r.dir === 'in' ? 'In' : r.dir === 'out' ? 'Out' : 'Move', r.title, r.sub, r.cat, r.mode || '',
    r.dir === 'move' ? (r.kind === 'owner_in' ? 'Owner funds -> Business (capital)' : 'Business -> Owner funds (drawings)') : r.wallet === 'owner' ? 'Owner funds' : 'Business', fromPaise(r.dir === 'out' ? -r.amount : r.amount)]);
  bindCsv(v, 'mm', `cash_flow_${st.from}_${st.to}.csv`, header, csvRows);
  v.querySelector('#mmPdf').onclick = async () => {
    await ensureJsPdf();
    const sum = [['', '', 'TOTAL money in', '', '', '', '', fromPaise(T.moneyIn)], ['', '', 'TOTAL money out', '', '', '', '', fromPaise(-T.moneyOut)], ['', '', 'Net', '', '', '', '', fromPaise(T.net)],
      ['', '', 'Came to owner funds', '', '', '', '', fromPaise(T.inOwner + T.takenOut)], ['', '', 'Paid from owner funds', '', '', '', '', fromPaise(-(T.outOwner + T.putIn))], ['', '', '', '', '', '', '', '']];
    download(`cash_flow_${st.from}_${st.to}.pdf`, tablePdf('Cash Flow - all money in & out', `${st.from} to ${st.to}`, header, [...sum, ...csvRows()], S.settings.factoryName).output('blob'));
  };
  if (L.byDay.length) {
    chart('mmDay', { type: 'bar', data: { labels: L.byDay.map((d) => d.key.slice(8) + '/' + d.key.slice(5, 7)), datasets: [
      { label: `${t('moneyIn')} ₹`, data: L.byDay.map((d) => d.in / 100), backgroundColor: palette()[2], borderRadius: 6 },
      { label: `${t('moneyOut')} ₹`, data: L.byDay.map((d) => d.out / 100), backgroundColor: palette()[5], borderRadius: 6 }] },
    options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { maxTicksLimit: 4 } } } } });
  }
}
