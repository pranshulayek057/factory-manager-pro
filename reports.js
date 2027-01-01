import * as C from './calc.js';
import { toPaise, fromPaise, fmtQty } from './money.js';
import { esc } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, chart, palette, askReason, download, ensureJsPdf } from './dom.js';
import { entryList, timeIf, details } from './entries.js';
import { billModal } from './sales.js';
import { openReceipt, catIcon } from './expdash.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, csvButton, bindCsv, kpi, today, tablePdf, confirmDelete, undoToast, walletOn } from './common.js';

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'reports', { tab: 'cashbook', ...monthRange() });
  v.innerHTML = tabs(st, [['cashbook', t('cashbook')], ['recon', t('reconciliation')], ['fin', t('financial')], ['audit', t('audit')]]) +
    `<div class="card"><div class="toolbar">${rangeFields(st)}<div class="spacer"></div><div id="rTools" class="btn-row"></div></div><div id="rBody"></div></div>`;
  bindTabs(v, st, ctx.rerender); bindFilters(v, st, ctx.rerender);
  ({ cashbook, recon, fin, audit })[st.tab](v.querySelector('#rBody'), ctx, st, v.querySelector('#rTools'));
  if (st.tab === 'cashbook') listIn(v.querySelector('#rBody'), ctx);
}
/** Cash that came in and went out: last 5 days and month by month. */
function listIn(body, ctx) {
  const { S } = ctx; const box = document.createElement('div'); box.className = 'el-box'; body.append(box);
  const mv = C.cashMovements(S.data.expenses_factory, S.data.cashbook, S.data.sale_receipts || []).filter((m) => m.mode === 'Cash');
  entryList(box, S, { key: 'cash', title: t('elCashT'), open: (id, r) => { if (r.kind === 'sale') billModal(ctx, r.ref.saleId); else if (r.kind === 'expense' || r.kind === 'worker_payment') openReceipt(ctx, r.ref, 'expense'); else details(r); },
    rows: mv.map((m, i) => { const r = m.ref; const k = m.kind; const exp = k === 'expense' || k === 'worker_payment';
      return { id: `${k}:${r.id}:${i}`, kind: k, ref: r, date: m.date, at: r.createdAt || '', time: timeIf(r.createdAt, m.date), title: k === 'sale' ? r.customerName : exp ? (r.workerName || r.vendor || r.supplier || r.category) : t(k), sub: k === 'sale' ? `${t('received')} · ${r.billNo}` : exp ? r.category : r.source || '', note: r.notes, amount: Math.abs(m.amount), dir: m.amount > 0 ? 'in' : 'out', icon: k === 'sale' ? 'cash' : k === 'worker_payment' ? 'user' : exp ? catIcon(r.category || '') : 'swap' }; }) });
}

function cashbook(body, ctx, st, tools) {
  const { S } = ctx; const op = S.settings.openingCash || {};
  tools.innerHTML = `<button class="btn sm" id="setOpen">${t('opening')}</button><button class="btn sm" data-ce="income">${icon('plus')} ${t('income')}</button><button class="btn sm" data-ce="withdrawal">${t('withdrawal')}</button><button class="btn sm" data-ce="deposit">${t('deposit')}</button><button class="btn sm" data-ce="owner_in">👤→🏭 ${t('putIntoFactory')}</button><button class="btn sm" data-ce="owner_out">🏭→👤 ${t('takeFromFactory')}</button><button class="btn sm primary" data-ce="count">${t('count')}</button>`;
  tools.querySelector('#setOpen').onclick = () => openingForm(ctx);
  tools.querySelectorAll('[data-ce]').forEach((b) => b.onclick = () => cashEntryForm(ctx, b.dataset.ce));
  if (!op.date) {
    body.innerHTML = `<div class="banner warn">Set your opening cash balance (the cash physically in hand on a start date) to begin the cashbook.</div>${emptyState('Cashbook not started', `<button class="btn primary" id="setOpen2">${t('opening')}</button>`)}`;
    body.querySelector('#setOpen2').onclick = () => openingForm(ctx); return;
  }
  const upto = st.to > today() ? today() : st.to;
  const days = C.cashbook(S.data.expenses_factory, S.data.cashbook, op, st.from, upto, S.data.sale_receipts);
  const last = days.at(-1);
  const entries = S.data.cashbook.filter((c) => c.date >= st.from && c.date <= st.to).sort((a, b) => b.date.localeCompare(a.date));
  body.innerHTML = `<p class="hint">Physical cash only. Opening ${money(op.amountPaise)} on ${op.date}. Cash sales received into the factory and cash worker payments are included; UPI/card/bank never touch this book. Anything paid or received through <b>👤 owner funds</b> and personal expenses are not in the factory cash box — see <a href="#/mymoney">${t('myMoney')}</a>.</p>
    ${days.length ? `<div class="kpis">${kpi(t('opening'), money(days[0].opening), days[0].date)}${kpi('Cash in', money(days.reduce((s, d) => s + d.inflow, 0)), '', 'good')}${kpi('Cash out', money(days.reduce((s, d) => s + d.outflow, 0)), `worker: ${money(days.reduce((s, d) => s + d.workerCash, 0))}`, 'bad')}${kpi(t('expected'), money(last.expected), last.date, 'accent')}</div>
    <div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('cb')}<button class="btn sm" id="cbPdf">${icon('print')} PDF</button></div>
    <div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th class="num">${t('opening')}</th><th class="num">In</th><th class="num">Worker cash</th><th class="num">Other cash exp.</th><th class="num">${t('expected')}</th><th class="num">${t('physical')}</th><th class="num">${t('variance')}</th></tr></thead><tbody>
    ${days.filter((d) => d.inflow || d.outflow || d.physical !== null || d.date === upto).reverse().map((d) => `<tr><td>${d.date}</td><td class="num">${money(d.opening)}</td><td class="num">${d.inflow ? money(d.inflow) : ''}</td><td class="num">${d.workerCash ? money(d.workerCash) : ''}</td><td class="num">${d.otherCashExp ? money(d.otherCashExp) : ''}</td><td class="num"><b>${money(d.expected)}</b></td>
      <td class="num">${d.physical === null ? '<span class="muted">—</span>' : money(d.physical)}</td><td class="num">${d.variance === null ? '' : `<span class="badge ${d.variance === 0 ? 'good' : 'bad'}">${money(d.variance)}</span>`}</td></tr>`).join('')}
    </tbody></table></div>` : emptyState('Range is before the opening date')}
    <h3 style="margin-top:18px">Cashbook entries</h3>
    ${entries.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>${t('type')}</th><th>${t('mode')}</th><th>${t('notes')}</th><th class="num">${t('amount')}</th><th></th></tr></thead><tbody>${entries.map((c) => `<tr class="${c.status === 'void' ? 'is-void' : ''}"><td>${c.date}</td><td>${t(c.type)}</td><td>${esc(c.type === 'withdrawal' ? `${c.fromMode} → Cash` : c.type === 'deposit' ? `Cash → ${c.toMode}` : c.mode || 'Cash')}</td><td class="small">${esc(c.source)} ${esc(c.notes)}</td><td class="num">${money(c.amountPaise)}</td><td>${c.status !== 'void' ? `<button class="btn sm icon del" data-delc="${c.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : emptyState('No cash entries in this range')}`;
  body.querySelectorAll('[data-delc]').forEach((b) => b.onclick = async () => {
    const c = entries.find((x) => x.id === b.dataset.delc);
    const reason = await confirmDelete(t('delete'), `Delete this cashbook entry — <b>${esc(t(c.type))}</b> ${money(c.amountPaise)} on ${c.date}?`);
    if (reason === null) return;
    try { const g = await S.repo.deleteCashEntry(c.id, reason); undoToast(ctx, `${t('deletedMsg')} · ${money(c.amountPaise)}`, g); } catch (e) { toast(e.message, 'bad'); }
  });
  const header = ['Date', 'Opening', 'Cash in', 'Worker cash', 'Other cash exp', 'Expected closing', 'Physical', 'Variance'];
  const rows = () => days.map((d) => [d.date, fromPaise(d.opening), fromPaise(d.inflow), fromPaise(d.workerCash), fromPaise(d.otherCashExp), fromPaise(d.expected), d.physical === null ? '' : fromPaise(d.physical), d.variance === null ? '' : fromPaise(d.variance)]);
  bindCsv(body, 'cb', `cashbook_${st.from}_${st.to}.csv`, header, rows);
  body.querySelector('#cbPdf')?.addEventListener('click', async () => { await ensureJsPdf(); download(`cashbook_${st.from}_${st.to}.pdf`, tablePdf('Cashbook (physical cash)', `${st.from} to ${st.to}`, header, rows(), S.settings.factoryName).output('blob')); });
}

function recon(body, ctx, st, tools) {
  const { S } = ctx; tools.innerHTML = csvButton('rc');
  const r = C.reconciliation(S.data.expenses_factory, S.data.cashbook, { from: st.from, to: st.to }, S.data.sale_receipts);
  const modes = Object.entries(r.byMode);
  body.innerHTML = `<p class="hint">Physical <b>Cash</b> is reconciled against your counted cash box; <b>UPI / Card / Bank</b> movements should be matched against your bank and UPI statements. Withdrawals and deposits move money between the two sides.</p>
    <div class="grid two">
      <div class="card" style="border-top:3px solid var(--good)"><h2>Cash</h2><div class="kpis" style="margin:12px 0 0">${kpi('In', money(r.cash.inflow), '', 'good')}${kpi('Out', money(r.cash.outflow), `worker ${money(r.cash.workerPayments)}`, 'bad')}${kpi('Net', money(r.cash.net))}</div></div>
      <div class="card" style="border-top:3px solid var(--info)"><h2>Bank / UPI / Card</h2><div class="kpis" style="margin:12px 0 0">${kpi('In', money(r.digital.inflow), '', 'good')}${kpi('Out', money(r.digital.outflow), '', 'bad')}${kpi('Net', money(r.digital.net))}</div></div>
    </div>
    <div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>${t('mode')}</th><th class="num">In</th><th class="num">Worker payments</th><th class="num">Other expenses</th><th class="num">Total out</th><th class="num">Net</th></tr></thead><tbody>
    ${modes.map(([m, x]) => `<tr><td>${esc(m)}</td><td class="num">${money(x.inflow)}</td><td class="num">${money(x.workerPayments)}</td><td class="num">${money(x.expenses)}</td><td class="num">${money(x.outflow)}</td><td class="num"><b>${money(x.net)}</b></td></tr>`).join('')}</tbody></table></div>
    ${modes.some(([, x]) => x.outflow) ? '<div class="chart-box" style="margin-top:16px"><canvas id="rcChart"></canvas></div>' : ''}`;
  bindCsv(tools, 'rc', `reconciliation_${st.from}_${st.to}.csv`, ['Mode', 'In', 'Worker payments', 'Other expenses', 'Total out', 'Net'], () => modes.map(([m, x]) => [m, fromPaise(x.inflow), fromPaise(x.workerPayments), fromPaise(x.expenses), fromPaise(x.outflow), fromPaise(x.net)]));
  if (modes.some(([, x]) => x.outflow)) chart('rcChart', { type: 'bar', data: { labels: modes.map((m) => m[0]), datasets: [{ label: 'In ₹', data: modes.map((m) => m[1].inflow / 100), backgroundColor: palette()[2] }, { label: 'Out ₹', data: modes.map((m) => m[1].outflow / 100), backgroundColor: palette()[5] }] } });
}

function fin(body, ctx, st, tools) {
  const { S } = ctx; tools.innerHTML = `${csvButton('fin')}<button class="btn sm" id="finPdf">${icon('print')} PDF</button>`;
  const prod = C.productionStats(S.data.production, { from: st.from, to: st.to });
  const exp = C.expenseStats(S.data.expenses_factory, { from: st.from, to: st.to });
  const pers = C.expenseStats(S.data.expenses_personal, { from: st.from, to: st.to });
  const pp = C.pendingPayables(S.data.workers, S.data.production, S.data.payments);
  const ss = C.salesStats(S.data.sales || [], S.data.sale_receipts || [], { from: st.from, to: st.to });
  const dues = C.customerDues(S.data.sales || [], S.data.sale_receipts || []);
  const pocketExp = C.expenseStats(S.data.expenses_factory.filter(C.isOwner), { from: st.from, to: st.to }).total;
  const income = S.data.cashbook.filter((c) => c.type === 'income' && c.status !== 'void' && !c.deleted && c.date >= st.from && c.date <= st.to).reduce((s, c) => s + c.amountPaise, 0);
  const labour = exp.byCategory.find((c) => c.key === C.LABOUR_CATEGORY)?.total || 0;
  const profit = ss.billed + income - exp.total;
  const cashResult = ss.collected + income - exp.total;
  const lines = [
    [`${t('salesBilled')} (${ss.count} bills)`, ss.billed], [`${t('collected')} from customers`, ss.collected], ['Other income (cashbook)', income],
    [`${t('cashBasis')}`, -exp.total], ['  of which worker payments & advances', -labour], ['  of which other factory expenses', -(exp.total - labour)], ...(walletOn() ? [[`  of which paid from 👤 owner funds`, -pocketExp]] : []),
    [t('profit') + ' (sales billed + other income − expenses)', profit], ['Cash result (money received − expenses)', cashResult], ['', null],
    [`${t('toReceive')} — as of today`, dues.totalDue],
    [t('prodValue') + ' (accrual memo)', prod.totalPaise], [`${t('liabilities')} — as of today`, pp.payable], [`${t('receivable')} — as of today`, pp.receivable], ['', null],
    ['Personal expenses (separate book — not in factory figures)', pers.total],
  ];
  body.innerHTML = `<div class="banner">Accounting basis: factory expenses are <b>cash basis</b> (counted when paid). Unpaid worker earnings appear only as a <b>liability</b>, so nothing is counted twice. <b>Profit</b> counts a sale when it is billed (even if the customer still owes you) and every factory expense — including those paid from 👤 owner funds.</div>
    <div class="kpis">${kpi(t('salesBilled'), money(ss.billed), `${t('collected')}: ${money(ss.collected)}`, 'good', 'bag')}${kpi(t('cashBasis'), money(exp.total), walletOn() ? `👤 ${money(pocketExp)}` : '', 'bad')}${kpi(t('profit'), money(profit), '', profit >= 0 ? 'good' : 'bad', 'trend')}${kpi(t('toReceive'), money(dues.totalDue), '', dues.totalDue ? 'warn' : '', 'clock')}${kpi(t('liabilities'), money(pp.payable), '', 'warn')}${kpi(t('prodQty'), fmtQty(prod.totalQty))}</div>
    <div class="table-wrap"><table><tbody>${lines.map(([k, v]) => k ? `<tr><td>${esc(k)}</td><td class="num"><b>${money(v)}</b></td></tr>` : '<tr><td colspan="2" style="background:var(--surface-2);padding:4px"></td></tr>').join('')}</tbody></table></div>
    <h3 style="margin-top:16px">Expenses by category</h3><div class="table-wrap"><table><tbody>${exp.byCategory.map((c) => `<tr><td>${esc(c.key)}</td><td class="num">${money(c.total)}</td></tr>`).join('') || `<tr><td class="muted">${t('empty')}</td></tr>`}</tbody></table></div>`;
  const rows = () => [...lines.filter(([k]) => k).map(([k, v]) => [k, fromPaise(v)]), ['', ''], ...exp.byCategory.map((c) => [`Expense: ${c.key}`, fromPaise(c.total)])];
  bindCsv(tools, 'fin', `financial_${st.from}_${st.to}.csv`, ['Line', 'Amount (INR)'], rows);
  tools.querySelector('#finPdf').onclick = async () => { await ensureJsPdf(); download(`financial_${st.from}_${st.to}.pdf`, tablePdf('Financial Summary', `${st.from} to ${st.to} · cash basis`, ['Line', 'Amount (INR)'], rows(), S.settings.factoryName).output('blob')); };
}

async function audit(body, ctx, st, tools) {
  const { S } = ctx; tools.innerHTML = csvButton('au');
  const logs = (await S.repo.all('audit_logs')).filter((l) => l.at.slice(0, 10) >= st.from && l.at.slice(0, 10) <= st.to).sort((a, b) => b.at.localeCompare(a.at));
  body.innerHTML = logs.length ? `<div class="table-wrap"><table><thead><tr><th>When</th><th>Action</th><th>Details</th><th>By</th></tr></thead><tbody>${logs.slice(0, 500).map((l) => `<tr><td class="small">${esc(l.at.slice(0, 19).replace('T', ' '))}</td><td><span class="badge">${esc(l.action)}</span></td><td class="small" style="max-width:480px;overflow-wrap:anywhere">${esc(JSON.stringify(l.details))}</td><td class="small muted">${esc(l.by)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('No audit entries in this range');
  bindCsv(tools, 'au', `audit_${st.from}_${st.to}.csv`, ['At', 'Action', 'Target', 'Target ID', 'By', 'Device', 'Details'], () => logs.map((l) => [l.at, l.action, l.target, l.targetId, l.by, l.device, JSON.stringify(l.details)]));
}

function openingForm(ctx) {
  const { S } = ctx; const op = S.settings.openingCash || {};
  modal({ title: t('opening'), body: `<p class="hint">The cash physically in your cash box at the start of a date. All later cash movements are added from this point.</p><div class="form">${field(t('date'), `<input type="date" name="date" value="${op.date || today()}" required>`)}${field(t('amount') + ' (₹)', `<input name="amount" inputmode="decimal" value="${op.date ? fromPaise(op.amountPaise) : ''}" required>`)}</div>`,
    onSubmit: async (f) => { const a = toPaise(f.amount.value); if (!Number.isFinite(a)) throw new Error('Enter a valid amount'); await S.repo.setOpeningCash(f.date.value, a); toast('Opening balance saved', 'good'); } });
}
export function cashEntryForm(ctx, type) {
  const { S } = ctx; const digital = C.DIGITAL_MODES;
  modal({ title: t(type), body: `<div class="form">${field(t('date'), `<input type="date" name="date" value="${today()}" required>`)}${field(t('amount') + ' (₹)', `<input name="amount" inputmode="decimal" required>`)}
      ${type === 'owner_in' || type === 'owner_out' ? field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, 'Cash')).join('')}</select>`) + `<p class="hint full">${type === 'owner_in' ? 'Capital introduced: owner money put into the business cash box / bank. It is not income — just a transfer.' : 'Drawings: money the owner took out of the business cash box / bank. It is not an expense — just a transfer.'}</p>` : ''}
      ${type === 'income' ? field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m)).join('')}</select>`) + field('Source', '<input name="source" placeholder="e.g. job-work payment from party">') : ''}
      ${type === 'withdrawal' ? field('From', `<select name="fromMode">${digital.map((m) => opt(m, m, 'Bank Transfer')).join('')}</select>`) : ''}
      ${type === 'deposit' ? field('To', `<select name="toMode">${digital.map((m) => opt(m, m, 'Bank Transfer')).join('')}</select>`) : ''}
      ${field(t('notes'), '<input name="notes">', 'full')}${type === 'count' ? '<p class="hint full">Count the notes and coins in the cash box and enter the total. The cashbook shows the difference from the expected balance.</p>' : ''}</div>`,
    onSubmit: async (f) => { const a = toPaise(f.amount.value); if (!Number.isFinite(a)) throw new Error('Enter a valid amount');
      await S.repo.addCashEntry({ type, date: f.date.value, amountPaise: a, mode: f.mode?.value, source: f.source?.value, fromMode: f.fromMode?.value, toMode: f.toMode?.value, notes: f.notes.value }); toast('Saved', 'good'); } });
}
