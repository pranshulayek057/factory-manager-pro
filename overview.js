import * as C from './calc.js';
import { fmtQty } from './money.js';
import { isoMonth, addDays, esc } from './util.js';
import { t } from './i18n.js';
import { chart, palette, icon, avatar, emptyState } from './dom.js';
import { money, monthRange, kpi, today } from './common.js';
import { productionForm } from './production.js';
import { paymentForm } from './payments.js';
import { expenseForm } from './expenses.js';
import { trackerHtml, bindTracker } from './tracker.js';
import { saleForm, salesView } from './sales.js';
import { expenseView } from './expdash.js';
import { randomQuote } from './quotes.js';
import { getLang } from './i18n.js';

export function render(v, ctx) {
  const { S } = ctx;
  const d = S.data; const td = today(); const mr = monthRange(isoMonth());
  const active = d.workers.filter((w) => w.active !== false);
  const att = d.attendance.filter((a) => a.date === td);
  const weight = Object.fromEntries(S.settings.attendanceStatuses.map((s) => [s.code, s.value || 0]));
  const present = att.filter((a) => weight[a.status] > 0).length;
  const absent = att.filter((a) => a.status === 'A').length;
  const prodM = C.productionStats(d.production, mr);
  const paidM = d.payments.filter((p) => C.activePay(p) && p.type !== 'adjustment' && p.date >= mr.from && p.date <= mr.to).reduce((s, p) => s + p.amountPaise, 0);
  const pp = C.pendingPayables(d.workers, d.production, d.payments);
  const expToday = C.expenseStats(d.expenses_factory, { from: td, to: td });
  const expM = C.expenseStats(d.expenses_factory, mr);
  const persToday = C.expenseStats(d.expenses_personal, { from: td, to: td });
  const persM = C.expenseStats(d.expenses_personal, mr);
  const salesT = C.salesStats(d.sales || [], d.sale_receipts || [], { from: td, to: td });
  const salesM = C.salesStats(d.sales || [], d.sale_receipts || [], mr);
  const dues = C.customerDues(d.sales || [], d.sale_receipts || []);
  const inv = C.stockSummary(d.stock_items || [], d.stock_moves || [], d.sales || [], { from: mr.from, to: td });
  const lowItems = inv.rows.filter((r) => r.low || r.negative);
  const supDue = C.supplierDues(d.stock_moves || [], d.expenses_factory || []).totalDue;
  const ledgerM = C.expenseLedger(d, { from: mr.from, to: mr.to });
  const AD = C.allDues(d, { asOf: td });
  const first = !d.workers.length && !(d.sales || []).length && !(d.stock_items || []).length;
  const h = new Date().getHours();
  const greet = h < 12 ? t('goodMorning') : h < 17 ? t('goodAfternoon') : t('goodEvening');
  const modeSum = (m) => expM.byMode.filter((x) => (m === 'Card' ? /Card/.test(x.key) : x.key === m)).reduce((s, x) => s + x.total, 0);

  const top = prodM.byWorker.slice(0, 5).map((r) => ({ w: S.workerMap[r.key], ...r })).filter((r) => r.w);
  const maxTop = Math.max(1, ...top.map((r) => r.total));
  const recent = [
    ...d.payments.map((p) => ({ at: p.createdAt, ic: 'wallet', title: `${t(p.type)} · ${p.workerName}`, sub: `${p.mode} · ${p.date}`, amt: p.status === 'reversed' ? `<s>${money(p.amountPaise)}</s>` : money(p.amountPaise) })),
    ...d.production.filter(C.activeProd).map((p) => ({ at: p.createdAt, ic: 'box', title: `${p.workerName} · ${p.category}`, sub: `${fmtQty(p.qty)} ${p.unit} · ${p.date}`, amt: money(p.totalPaise) })),
    ...d.expenses_factory.filter((e) => !e.linkedPaymentId && C.activeExp(e)).map((e) => ({ at: e.createdAt, ic: 'receipt', title: `${e.category}${C.isOwner(e) ? ' · 👤' : ''}`, sub: `${e.mode} · ${e.date}`, amt: money(e.amountPaise) })),
    ...(d.sales || []).filter(C.activeSale).map((s) => ({ at: s.createdAt, ic: 'bag', title: `${s.billNo} · ${s.customerName}`, sub: `${s.items.length} item(s) · ${s.date}`, amt: `<span style="color:var(--good)">+${money(s.totalPaise)}</span>` })),
  ].sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 6);

  v.innerHTML = `
    <section class="hero">
      <div class="fest-fx hero-fx" aria-hidden="true"></div>
      <span class="orb o1" aria-hidden="true"></span><span class="orb o2" aria-hidden="true"></span>
      ${ctx.theme.festMsg() ? `<div class="fest-pill">${esc(ctx.theme.festMsg())}</div>` : ''}
      <h2>${esc(greet)}${S.settings.factoryName ? `, ${esc(S.settings.factoryName)}` : ''} 👋</h2>
      <p>${first ? esc(t('emptyBook')) : esc(CRUMB_DATE())}</p>
      ${first ? '' : `<div class="hero-stats"><div>${t('salesToday')}<b>${money(salesT.billed)}</b></div><div>${t('toReceive')}<b>${money(dues.totalDue)}</b></div><div>${t('todayPresent')}<b>${present}/${active.length}</b></div><div>${t('todayExp')}<b>${money(expToday.total)}</b></div></div>`}
      <div class="btn-row">${first ? `<a class="btn white" href="#/settings">${icon('gear')} ${esc(t('setupFactory'))}</a><a class="btn" href="#/workers">${icon('users')} ${t('addWorker')}</a>`
        : `<button class="btn white" type="button" data-q="sale">${icon('bag')} ${t('newSale')}</button><a class="btn" href="#/attendance">${icon('calendar')} ${t('markAttendance')}</a><button class="btn" type="button" data-q="prod">${icon('box')} ${t('addProduction')}</button>`}</div>
    </section>
    <div class="glow-bar" aria-hidden="true"></div>
    <div class="quote-card" id="quote" role="button" tabindex="0" title="Tap for another">${quoteInner(randomQuote(getLang()))}</div>
    <div class="quick hide-mobile">
      <a href="#/attendance"><span class="q-ico">${icon('calendar')}</span><span>${t('markAttendance')}<small>${att.length}/${active.length} marked today</small></span></a>
      <a href="#/production" data-q="prod"><span class="q-ico">${icon('box')}</span><span>${t('addProduction')}<small>${fmtQty(prodM.totalQty)} this month</small></span></a>
      <a href="#/payments" data-q="pay"><span class="q-ico">${icon('wallet')}</span><span>${t('recordPayment')}<small>${money(pp.payable)} pending</small></span></a>
      <a href="#/sales" data-q="sale"><span class="q-ico">${icon('bag')}</span><span>${t('newSale')}<small>${money(salesM.billed)} ${t('thisMonth').toLowerCase()}</small></span></a>
      <a href="#/expenses" data-q="exp"><span class="q-ico">${icon('receipt')}</span><span>${t('addExpense')}<small>${money(expToday.total)} today</small></span></a>
    </div>
    ${lowItems.length ? `<a class="banner warn" href="#/inventory" style="text-decoration:none">⚠️ <b>${t('lowStock')}:</b> ${lowItems.slice(0, 5).map((r) => `${esc(r.name)} (${fmtQty(r.onHand)} ${esc(r.unit)})`).join(', ')}${lowItems.length > 5 ? ` +${lowItems.length - 5} more` : ''} → ${t('addPurchase')}</a>` : ''}
    ${attention(AD, active.length - new Set(att.map((a) => a.workerId)).size, active.length)}
    ${duesCard(AD)}
    ${trackerHtml(S)}
    ${ledgerM.totals.total || salesM.count ? `<section class="card" id="hvCard" style="margin-bottom:18px"><div class="card-head"><h2>${t('vwMonth')}</h2></div><div id="hv"></div></section>` : ''}
    <div class="kpis">
      ${kpi(t('salesToday'), money(salesT.billed), `${t('salesMonth')}: ${money(salesM.billed)}`, 'accent', 'bag')}
      ${kpi(t('toReceive'), money(dues.totalDue), `${dues.rows.filter((r) => r.due > 0).length} ${t('customers').toLowerCase()}`, dues.totalDue ? 'warn' : '', 'clock')}
      ${kpi(t('totalSpent'), money(ledgerM.totals.total), `${t('thisMonth')} · 🏭 ${money(ledgerM.totals.business)} · 🏠 ${money(ledgerM.totals.personal)}`, 'bad', 'ledger')}
      ${(d.stock_items || []).length ? kpi(t('stockValue'), money(inv.totals.stockValue), `${t('grossProfit')} ${t('thisMonth').toLowerCase()}: ${money(inv.totals.grossProfit)}`, 'accent', 'layers') : ''}
      ${supDue ? kpi(t('payableSuppliers'), money(supDue), '', 'warn', 'truck') : ''}
      ${kpi(t('activeWorkers'), active.length, `${d.workers.length} total`, '', 'users')}
      ${kpi(t('todayPresent'), present, `${att.length}/${active.length} marked`, 'good', 'check')}
      ${kpi(t('todayAbsent'), absent, '', absent ? 'bad' : '', 'alert')}
      ${kpi(t('prodQty'), fmtQty(prodM.totalQty), t('thisMonth'), '', 'box')}
      ${kpi(t('earnings'), money(prodM.totalPaise), t('thisMonth'), '', 'trend')}
      ${kpi(t('totalPaid'), money(paidM), t('thisMonth'), 'good', 'wallet')}
      ${kpi(t('outstanding'), money(pp.payable), pp.receivable ? `Advances to recover: ${money(pp.receivable)}` : 'owed to workers', pp.payable ? 'warn' : '', 'clock')}
      ${kpi(t('todayExp'), money(expToday.total), `${t('monthExp')}: ${money(expM.total)}`, 'info', 'receipt')}
      ${kpi(t('personalExpenses'), money(persToday.total), `${t('thisMonth')}: ${money(persM.total)}`, '', 'user')}
      ${kpi(t('split'), `<span style="font-size:.92rem;line-height:1.7;display:block">Cash ${money(modeSum('Cash'))}<br>UPI ${money(modeSum('UPI'))}<br>Card ${money(modeSum('Card'))}</span>`, t('thisMonth'), '', 'cash')}
    </div>
    <div class="grid wide-left">
      <section class="card"><div class="card-head"><h2>${t('production')} · last 30 days</h2><a class="btn sm soft" href="#/production">${t('viewAll')}</a></div>
        ${prodLast30(d) ? '<div class="chart-box"><canvas id="ovProd"></canvas></div>' : emptyState('No production in the last 30 days', '', 'box')}</section>
      <section class="card"><div class="card-head"><h2>${t('split')}</h2><span class="badge">${t('thisMonth')}</span></div>
        ${expM.count ? '<div class="chart-box" style="height:240px"><canvas id="ovSplit"></canvas></div>' : emptyState('No factory expenses this month', '', 'receipt')}</section>
    </div>
    <div class="grid two" style="margin-top:18px">
      <section class="card"><div class="card-head"><h2>${t('topEarners')}</h2><a class="btn sm soft" href="#/payments">${t('accounts')}</a></div>
        ${top.length ? `<div class="mini-list">${top.map((r) => { const s = C.workerSummary(r.w.id, d.production, d.payments); return `<div class="row">${avatar(r.w.name, r.w.id)}<div style="flex:1;min-width:0"><div class="person"><b>${esc(r.w.name)}</b></div><div class="bar"><i style="width:${Math.round((r.total / maxTop) * 100)}%"></i></div></div><div class="num"><b>${money(r.total)}</b><div class="small muted">${t('remaining')}: ${money(s.remaining)}</div></div></div>`; }).join('')}</div>`
        : emptyState('No production this month', '', 'users')}</section>
      <section class="card"><div class="card-head"><h2>${t('recent')}</h2></div>
        ${recent.length ? `<div class="mini-list">${recent.map((r) => `<div class="row"><span class="k-ico" style="width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--a-50);color:var(--a-600)">${icon(r.ic).replace('<svg', '<svg width="18" height="18"')}</span><div style="flex:1;min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.title)}</b><span class="small muted">${esc(r.sub)}</span></div><div class="num"><b>${r.amt}</b></div></div>`).join('')}</div>`
        : emptyState('Nothing recorded yet', '', 'clock')}</section>
    </div>
    <p class="thanks-note"><span class="h" aria-hidden="true">❤️</span>${esc(t('specialThanks'))}<span class="h" aria-hidden="true">❤️</span></p>`;

  bindTracker(v, ctx);
  const drawHv = (fresh) => { // this month: expenses or sales, in the graph the user picked
    let h = v.querySelector('#hv'); if (!h) return; if (fresh) { const n = document.createElement('div'); n.id = 'hv'; h.replaceWith(n); h = n; } const set = (S.ui.hv ||= ledgerM.totals.total ? 'exp' : 'sale');
    (set === 'exp' ? expenseView : salesView)(h, ctx, { key: 'home', from: mr.from, to: mr.to, sets: [['exp', t('vwExp')], ['sale', t('sales')]], set, onSet: (x) => { S.ui.hv = x; drawHv(true); } });
  }; drawHv();
  const qc = v.querySelector('#quote');
  const shuffle = () => { qc.classList.add('swap'); ctx.fx.select(); setTimeout(() => { qc.innerHTML = quoteInner(randomQuote(getLang())); qc.classList.remove('swap'); }, 220); };
  qc.onclick = shuffle; qc.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shuffle(); } };
  v.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    ({ prod: productionForm, pay: paymentForm, exp: expenseForm, sale: saleForm })[b.dataset.q](ctx);
  }));

  const days = []; for (let i = 29; i >= 0; i--) days.push(addDays(td, -i));
  const ps = C.productionStats(d.production, { from: days[0], to: td });
  if (ps.count) {
    chart('ovProd', {
      type: 'bar',
      data: { labels: days.map((x) => x.slice(8) + '/' + x.slice(5, 7)), datasets: [
        { type: 'line', label: `${t('earnings')} ₹`, data: days.map((x) => (ps.byDay.find((b) => b.key === x)?.total || 0) / 100), borderColor: palette()[1], yAxisID: 'y1', fill: false },
        { label: t('prodQty'), data: days.map((x) => ps.byDay.find((b) => b.key === x)?.qty || 0), backgroundColor: palette()[0] },
      ] },
      options: { scales: { y: { beginAtZero: true, grid: { color: 'transparent' } }, y1: { position: 'right', beginAtZero: true, grid: { display: false } }, x: { grid: { display: false } } } },
    });
  }
  if (expM.count) chart('ovSplit', { type: 'doughnut', data: { labels: expM.byMode.map((m) => m.key), datasets: [{ rupee: true, data: expM.byMode.map((m) => m.total / 100), backgroundColor: palette() }] }, options: { cutout: '68%' } });
}
const quoteInner = (q) => `<span class="q-emoji" aria-hidden="true">${q.emoji}</span><div class="q-text"><small>${esc(t('quoteOfDay'))}</small><p>${esc(q.text)}</p></div>`;
const CRUMB_DATE = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const prodLast30 = (d) => d.production.some((p) => C.activeProd(p) && p.date >= addDays(today(), -29));

// Home: what is still open today. Each line opens its page.
function attention(AD, left, n) {
  const old = (l) => l.filter((p) => p.maxAge > 30); const a = old(AD.receive); const b = old(AD.pay); const sum = (l) => money(l.reduce((s, p) => s + p.total, 0));
  const rows = [...(n && left > 0 ? [['calendar', '#f97316', t('atAtt').replace('{n}', left), '#/attendance']] : []), ...(a.length ? [['clock', '#0ea5e9', t('atRecv').replace('{n}', a.length).replace('{a}', sum(a)), '#/dues']] : []), ...(b.length ? [['wallet', '#ec4899', t('atPay').replace('{n}', b.length).replace('{a}', sum(b)), '#/dues']] : [])];
  return rows.length ? `<section class="card at-card" id="attention"><h2>${esc(t('atTitle'))}</h2>${rows.map(([i, c, x, h]) => `<a class="at-row" href="${h}" style="--c:${c}"><span class="xd-ic">${icon(i)}</span><b>${esc(x)}</b>${icon('right')}</a>`).join('')}</section>` : '';
}

// Home: who still owes you, and whom you still owe — oldest first, highlighted by age.
function duesCard(AD) {
  if (!AD.receive.length && !AD.pay.length) return '';
  const age = (a) => (a > 30 ? 'old' : a > 7 ? 'mid' : 'new');
  const KE = { customer: '🧑‍💼', advance: '↩️', worker: '👷', supplier: '🚚' };
  const rows = (list, side) => list.slice().sort((a, b) => (b.maxAge || 0) - (a.maxAge || 0) || b.total - a.total).slice(0, 4).map((p) => {
    const it = p.items[0] || {};
    return `<a class="hd-row" href="#/dues"><span>${KE[p.kind]}</span><span class="hd-main"><b>${esc(p.name)}</b><small>${esc(it.date || '')} · ${esc(it.refNo ? it.refNo + ' · ' : '')}${esc(String(it.desc || '').slice(0, 40))}${p.items.length > 1 ? ` +${p.items.length - 1}` : ''}</small></span>
      <span style="text-align:right"><span class="hd-amt" style="color:${side === 'r' ? 'var(--good)' : 'var(--bad)'}">${money(p.total)}</span><br><span class="age-pill ${age(p.maxAge)}">${p.maxAge ? `${p.maxAge} ${t('daysWord')}` : t('todayWord')}</span></span></a>`;
  }).join('') || `<p class="muted small" style="padding:8px 4px">🎉 —</p>`;
  return `<div class="card home-dues-card" id="homeDues"><div class="card-head"><h2>${icon('clock')} ${t('dues')}</h2><a class="btn sm" href="#/dues">${t('viewAll')} →</a></div>
    <div class="home-dues"><div><h3><span>💰 ${t('duesReceive')}</span><b style="color:var(--good)">${money(AD.totals.receive)}</b></h3>${rows(AD.receive, 'r')}</div>
    <div><h3><span>💸 ${t('duesPay')}</span><b style="color:var(--bad)">${money(AD.totals.pay)}</b></h3>${rows(AD.pay, 'p')}</div></div></div>`;
}
