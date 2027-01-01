// Sales: bills to customers — what was sold, to whom, at what rate, how much was received and what is still due.
import * as C from './calc.js';
import { toPaise, fromPaise, fmtQty, lineTotalPaise } from './money.js';
import { esc, uuid } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, chart, palette, avatar } from './dom.js';
import { itemForm } from './lists.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, csvButton, bindCsv, kpi, today, modeBadge, confirmDelete, undoToast, walletField, bindWallet, walletBadge, defaultWallet, saleBadge, walletOn } from './common.js';
import { dataView, seriesOf, listBody, dayName } from './graphs.js';
import { celebrate } from './tracker.js';
import { entryList, timeIf } from './entries.js';
import { statementModal } from './dues.js';
import { saleBillModel, saleWhatsappText, dueReminderText, openWhatsApp } from './receipts.js';
import { billPaper, receivedPaper, paperWindow, paperText, paperStyle, downloadPaper, sharePaper } from './paper.js';

const R = (S) => S.data.sale_receipts || [];
const SALES = (S) => S.data.sales || [];

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'sales', { tab: 'bills', q: '', status: '', ...monthRange() });
  v.innerHTML = tabs(st, [['bills', `🧾 ${t('bills')}`], ['customers', `👥 ${t('customers')}`], ['dash', `📊 ${t('dashboard')}`]]) +
    '<div class="card"><div class="toolbar" id="sTools"></div><div id="sBody"></div></div>';
  bindTabs(v, st, ctx.rerender);
  ({ bills, customers, dash })[st.tab](v.querySelector('#sBody'), ctx, st, v.querySelector('#sTools'));
  if (st.tab === 'dash') listIn(v.querySelector('#sBody'), ctx);
}
/** Last 5 days and every bill of a month. */
function listIn(body, ctx) {
  const { S } = ctx; const rc = R(S); const box = document.createElement('div'); box.className = 'el-box'; body.append(box);
  entryList(box, S, { key: 'sales', title: t('elSalesT'), open: (id) => billModal(ctx, id), rows: SALES(S).filter(C.activeSale).map((s) => { const x = C.saleStatus(s, rc); return { id: s.id, date: s.date, at: s.createdAt || '', time: timeIf(s.createdAt, s.date), title: s.customerName || '—', sub: s.billNo, note: itemsSummary(s), amount: s.totalPaise, icon: 'bag',
    tags: [[x.status === 'paid' ? t('statusPaid') : x.received > 0 ? `${t('statusPartial')} · ${t('due')} ${money(x.due)}` : `${t('statusDue')} · ${money(x.due)}`, x.status === 'paid' ? 'ok' : 'own', t('status')]] }; }) });
}
const addBtn = () => `<div class="spacer"></div><button class="btn primary" id="addSale">${icon('plus')} ${t('newSale')}</button>`;
const bindAdd = (root, ctx) => root.querySelector('#addSale')?.addEventListener('click', () => saleForm(ctx));
const itemsSummary = (s) => (s.items || []).map((i) => `${i.name} × ${fmtQty(i.qty)}${i.unit && i.unit !== 'pieces' ? ' ' + i.unit : ''}`).join(', ');

// ---------------------------------------------------------------- bills
function bills(body, ctx, st, tools) {
  const { S } = ctx;
  tools.innerHTML = `${rangeFields(st)}<div class="field"><label>${t('status')}</label><select data-f="status">${opt('', t('all'), st.status)}${opt('open', `${t('statusDue')} / ${t('statusPartial')}`, st.status)}${opt('paid', t('statusPaid'), st.status)}</select></div>
    <div class="field" style="flex:1 1 200px"><label>${t('search')}</label><input type="search" id="sSearch" value="${esc(st.q)}" placeholder="${esc(t('customer'))} / ${esc(t('billNo'))} / ${esc(t('item'))}"></div>${addBtn()}`;
  bindFilters(tools, st, ctx.rerender); bindAdd(tools, ctx);
  const rc = R(S);
  const ss = C.salesStats(SALES(S), rc, { from: st.from, to: st.to });
  const dues = C.customerDues(SALES(S), rc);
  const list = ss.list.map((s) => ({ s, x: C.saleStatus(s, rc) }))
    .filter(({ x }) => !st.status || (st.status === 'paid' ? x.status === 'paid' : x.status !== 'paid'))
    .sort((a, b) => b.s.date.localeCompare(a.s.date) || (b.s.createdAt || '').localeCompare(a.s.createdAt || ''));
  body.innerHTML = `<div class="kpis">${kpi(t('salesBilled'), money(ss.billed), `${ss.count} ${t('bills').toLowerCase()}`, 'accent', 'bag')}${kpi(t('collected'), money(ss.collected), walletOn() ? `👤 ${money(ss.intoOwner)} · 🏭 ${money(ss.intoFactory)}` : '', 'good', 'cash')}
      ${kpi(t('stillDue'), money(ss.dueOnBills), 'on these bills', ss.dueOnBills ? 'warn' : '', 'clock')}${kpi(t('toReceive'), money(dues.totalDue), `${dues.rows.filter((r) => r.due > 0).length} ${t('customers').toLowerCase()}`, dues.totalDue ? 'bad' : 'good', 'users')}</div>
    <div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('sb')}</div>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>${t('bill')}</th><th>${t('customer')}</th><th class="hide-mobile">${t('items')}</th><th class="num">${t('total')}</th><th class="num hide-mobile">${t('received')}</th><th class="num">${t('due')}</th><th></th></tr></thead><tbody>
    ${list.map(({ s, x }) => `<tr data-row="${esc(`${s.billNo} ${s.customerName} ${s.customerPhone} ${itemsSummary(s)}`.toLowerCase())}">
      <td style="white-space:nowrap"><button type="button" class="linkish" data-view="${s.id}"><b style="font-family:var(--mono)">${esc(s.billNo)}</b></button><div class="small muted">${s.date}</div></td>
      <td><div class="person">${avatar(s.customerName, C.customerKey(s.customerName))}<div style="min-width:0"><b>${esc(s.customerName)}</b><small>${esc(s.customerPhone || '')}</small></div></div></td>
      <td class="hide-mobile small" style="max-width:260px">${esc(itemsSummary(s))}</td>
      <td class="num"><b>${money(s.totalPaise)}</b></td><td class="num hide-mobile">${money(x.received)}</td>
      <td class="num">${x.due > 0 ? `<b style="color:var(--warn)">${money(x.due)}</b>` : ''}<div>${saleBadge(x.status)}</div></td>
      <td><div class="btn-row" style="flex-wrap:nowrap">${x.due > 0 ? `<button class="btn sm primary" data-recv="${s.id}">${t('receiveShort')}</button>` : ''}<button class="btn sm" data-view="${s.id}" aria-label="${t('bill')}" title="${t('bill')}">${icon('receipt')}</button><button class="btn sm" data-edits="${s.id}" aria-label="${t('edit')}" title="${t('edit')}">${icon('edit')}</button><button class="btn sm icon del" data-dels="${s.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button></div></td></tr>`).join('')}
    </tbody></table></div><p class="hint" id="sNone" hidden>No bills match your search.</p>`
    : emptyState(ss.count ? 'No bills match this filter' : 'No sales in this period yet', `<button class="btn primary" id="addSale2">${icon('plus')} ${t('newSale')}</button>`, 'bag')}`;
  body.querySelector('#addSale2')?.addEventListener('click', () => saleForm(ctx));
  // live search without re-rendering (keeps the keyboard open)
  const search = tools.querySelector('#sSearch');
  const applySearch = () => {
    st.q = search.value; const q = st.q.trim().toLowerCase(); let shown = 0;
    body.querySelectorAll('tr[data-row]').forEach((tr) => { const ok = !q || tr.dataset.row.includes(q); tr.hidden = !ok; if (ok) shown++; });
    const none = body.querySelector('#sNone'); if (none) none.hidden = shown > 0;
  };
  search.addEventListener('input', applySearch); applySearch();
  bindSaleActions(body, ctx);
  bindCsv(body, 'sb', `sales_${st.from}_${st.to}.csv`, ['Bill no', 'Date', 'Customer', 'Mobile', 'Items', 'Subtotal', 'Discount', 'Total', 'Received', 'Due', 'Status', 'Notes'],
    () => list.map(({ s, x }) => [s.billNo, s.date, s.customerName, s.customerPhone, itemsSummary(s), fromPaise(s.subtotalPaise), fromPaise(s.discountPaise), fromPaise(s.totalPaise), fromPaise(x.received), fromPaise(Math.max(0, x.due)), x.status, s.notes]));
}

function bindSaleActions(root, ctx) {
  const { S } = ctx;
  const find = (id) => SALES(S).find((s) => s.id === id);
  root.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => billModal(ctx, b.dataset.view); });
  root.querySelectorAll('[data-recv]').forEach((b) => { b.onclick = () => receiveForm(ctx, { saleId: b.dataset.recv }); });
  root.querySelectorAll('[data-edits]').forEach((b) => { b.onclick = () => saleForm(ctx, find(b.dataset.edits)); });
  root.querySelectorAll('[data-dels]').forEach((b) => { b.onclick = () => deleteSaleFlow(ctx, find(b.dataset.dels)); });
}

async function deleteSaleFlow(ctx, s) {
  const { S } = ctx;
  const x = C.saleStatus(s, R(S));
  const reason = await confirmDelete(t('delete'), `Delete bill <b>${esc(s.billNo)}</b> — ${esc(s.customerName)}, ${money(s.totalPaise)} (${s.date})?${x.receipts.length ? `<br><br>The ${x.receipts.length} payment(s) received against it (${money(x.received)}) are deleted with it, so your totals stay correct.` : ''}`);
  if (reason === null) return false;
  try { const g = await S.repo.deleteSale(s.id, reason); undoToast(ctx, `${t('deletedMsg')} · ${s.billNo}`, g); return true; } catch (e) { toast(e.message, 'bad'); return false; }
}

// ---------------------------------------------------------------- customers
function customers(body, ctx, st, tools) {
  const { S } = ctx;
  tools.innerHTML = `<div class="field" style="flex:1 1 220px"><label>${t('search')}</label><input type="search" id="cSearch" value="${esc(st.cq || '')}" placeholder="${esc(t('customerName'))}"></div>${addBtn()}`;
  bindAdd(tools, ctx);
  const d = C.customerDues(SALES(S), R(S));
  body.innerHTML = `<div class="kpis">${kpi(t('toReceive'), money(d.totalDue), `${d.rows.filter((r) => r.due > 0).length} of ${d.rows.length} ${t('customers').toLowerCase()}`, d.totalDue ? 'warn' : 'good', 'clock')}${kpi(t('salesBilled'), money(d.rows.reduce((s, r) => s + r.billed, 0)), 'all time', 'accent', 'bag')}${kpi(t('received'), money(d.rows.reduce((s, r) => s + r.received, 0)), 'all time', 'good', 'cash')}</div>
    ${d.rows.length ? `<div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('cu')}</div><div class="table-wrap"><table><thead><tr><th>${t('customer')}</th><th class="num hide-mobile">${t('bills')}</th><th class="num hide-mobile">${t('total')}</th><th class="num hide-mobile">${t('received')}</th><th class="num">${t('due')}</th><th></th></tr></thead><tbody>
    ${d.rows.map((c, i) => `<tr data-row="${esc(`${c.name} ${c.phone}`.toLowerCase())}"><td><div class="person">${avatar(c.name, c.key)}<div style="min-width:0"><b>${esc(c.name)}</b><small>${esc(c.phone || '')}${c.phone ? ' · ' : ''}last ${c.lastDate}</small></div></div></td>
      <td class="num hide-mobile">${c.bills}</td><td class="num hide-mobile">${money(c.billed)}</td><td class="num hide-mobile">${money(c.received)}</td>
      <td class="num">${c.due > 0 ? `<b style="color:var(--warn)">${money(c.due)}</b>` : `<span class="badge good">${t('statusPaid')}</span>`}</td>
      <td><div class="btn-row" style="flex-wrap:nowrap">${c.due > 0 ? `<button class="btn sm primary" data-crecv="${i}">${t('receiveShort')}</button><button class="btn sm" data-remind="${i}" title="${t('remind')} (WhatsApp)" aria-label="${t('remind')}">💬</button>` : ''}<button class="btn sm" data-cbills="${i}" aria-label="${t('bills')}" title="${t('bills')}">${icon('receipt')}</button><button class="btn sm" data-cstmt="${i}" aria-label="${t('statement')}" title="${t('statement')}">📄</button></div></td></tr>`).join('')}
    </tbody></table></div>` : emptyState('No customers yet — they appear here when you make a sale', `<button class="btn primary" id="addSale2">${icon('plus')} ${t('newSale')}</button>`, 'users')}`;
  body.querySelector('#addSale2')?.addEventListener('click', () => saleForm(ctx));
  const search = tools.querySelector('#cSearch');
  const apply = () => { st.cq = search.value; const q = st.cq.trim().toLowerCase(); body.querySelectorAll('tr[data-row]').forEach((tr) => { tr.hidden = Boolean(q) && !tr.dataset.row.includes(q); }); };
  search.addEventListener('input', apply); apply();
  body.querySelectorAll('[data-crecv]').forEach((b) => { b.onclick = () => receiveForm(ctx, { customer: d.rows[+b.dataset.crecv].name }); });
  body.querySelectorAll('[data-remind]').forEach((b) => { b.onclick = () => { const c = d.rows[+b.dataset.remind]; openWhatsApp(c.phone, dueReminderText(S.settings.factoryName, c)); }; });
  body.querySelectorAll('[data-cstmt]').forEach((b) => { b.onclick = () => statementModal(ctx, { kind: 'customer', name: d.rows[+b.dataset.cstmt].name }); });
  body.querySelectorAll('[data-cbills]').forEach((b) => { b.onclick = () => { const c = d.rows[+b.dataset.cbills]; Object.assign(st, { tab: 'bills', q: c.name, status: '', from: '2000-01-01', to: today() }); ctx.rerender(); }; });
  bindCsv(body, 'cu', 'customer_dues.csv', ['Customer', 'Mobile', 'Bills', 'Billed', 'Received', 'Due', 'Last sale'], () => d.rows.map((c) => [c.name, c.phone, c.bills, fromPaise(c.billed), fromPaise(c.received), fromPaise(c.due), c.lastDate]));
}

// ---------------------------------------------------------------- dashboard
function dash(body, ctx, st, tools) {
  const { S } = ctx;
  tools.innerHTML = rangeFields(st) + addBtn(); bindFilters(tools, st, ctx.rerender); bindAdd(tools, ctx);
  const ss = C.salesStats(SALES(S), R(S), { from: st.from, to: st.to });
  body.innerHTML = `<div class="kpis">${kpi(t('salesBilled'), money(ss.billed), `${ss.count} ${t('bills').toLowerCase()}`, 'accent', 'bag')}${kpi(t('collected'), money(ss.collected), '', 'good', 'cash')}${walletOn() ? `${kpi('👤 ' + t('intoMyPocket'), money(ss.intoOwner), '', 'warn', 'pocket')}${kpi('🏭 ' + t('factoryCash'), money(ss.intoFactory), '', 'info', 'cash')}` : ''}</div>
    ${ss.count || ss.collected ? `<div class="chart-box"><canvas id="sdDay"></canvas></div>
    <h3 style="margin:18px 0 10px">${t('vwSales')}</h3><div id="sdView"></div>` : emptyState('No sales in this period yet', '', 'bag')}`;
  if (!(ss.count || ss.collected)) return;
  const keys = [...new Set([...ss.byDay.map((d) => d.key), ...ss.recvByDay.map((d) => d.key)])].sort();
  chart('sdDay', { type: 'bar', data: { labels: keys.map((k) => k.slice(8) + '/' + k.slice(5, 7)), datasets: [
    { label: `${t('salesBilled')} ₹`, data: keys.map((k) => (ss.byDay.find((d) => d.key === k)?.total || 0) / 100), backgroundColor: palette()[0], borderRadius: 6 },
    { label: `${t('collected')} ₹`, data: keys.map((k) => (ss.recvByDay.find((d) => d.key === k)?.total || 0) / 100), backgroundColor: palette()[2], borderRadius: 6 }] } });
  salesView(body.querySelector('#sdView'), ctx, { key: 'sales', from: st.from, to: st.to, by: st.by, sets: [['cust', t('vwByCust')], ['item', t('vwByItem')]], set: st.by || 'cust', onSet: (x) => { st.by = x; ctx.rerender(); } });
}

/** Sales by customer or by item, as cards, bar graph, line graph, pie or table. A tap opens the bills. */
export function salesView(host, ctx, o) {
  const { S } = ctx; const by = o.by || 'cust'; const { list } = C.salesStats(SALES(S), R(S), { from: o.from, to: o.to }); const g = {}; const days = {};
  for (const s of list) { days[s.date] = (days[s.date] || 0) + s.totalPaise; if (by === 'cust') { const k = C.customerKey(s.customerName); const c = (g[k] ||= { id: k, name: s.customerName, value: 0, n: 0, due: 0 }); c.value += s.totalPaise; c.n++; c.due += Math.max(0, C.saleStatus(s, R(S)).due); } }
  if (by === 'item') for (const l of C.soldLines(list)) { const c = (g[l.name] ||= { id: l.name, name: l.name, value: 0, qty: {} }); c.value += l.net; c.qty[l.unit] = (c.qty[l.unit] || 0) + Number(l.qty); }
  const bills = (title, L) => { const m = modal({ title, body: listBody(L.map((s) => ({ id: s.id, name: s.customerName, sub: `${s.billNo}, ${dayName(s.date)}, ${s.items.map((i) => `${i.name} × ${fmtQty(i.qty)}`).join(', ')}`, value: s.totalPaise }))), foot: `<button type="button" class="btn" data-close>${esc(t('xdBack'))}</button>` }); m.el.classList.add('xd', 'xd-modal'); m.el.addEventListener('click', (e) => { const id = e.target.closest('[data-vl]')?.dataset.vl; if (id) { m.close(); setTimeout(() => billModal(ctx, id), 200); } }); };
  const L = [...list].sort((a, b) => b.date.localeCompare(a.date));
  dataView(host, { ...o, head: t(by === 'cust' ? 'customer' : 'item'), sort: true, series: seriesOf(days, o.from, o.to, today()), rows: Object.values(g).sort((a, b) => b.value - a.value).map((c) => ({ id: c.id, name: c.name, value: c.value, icon: by === 'cust' ? 'user' : 'bag', sub: by === 'cust' ? `${c.n} ${t('bills').toLowerCase()}${c.due ? `, ${t('due')} ${money(c.due)}` : ''}` : Object.entries(c.qty).map(([u, q]) => `${fmtQty(q)} ${u}`).join(', ') })),
    open: (id) => bills(g[id].name, L.filter((s) => (by === 'cust' ? C.customerKey(s.customerName) === id : s.items.some((i) => i.name === id)))), openDay: (k) => bills(dayName(k, true), L.filter((s) => s.date.startsWith(k))) });
}

// ---------------------------------------------------------------- new / edit sale
export function saleForm(ctx, sale = null) {
  const { S } = ctx;
  const txnId = uuid();
  const units = S.settings.units || ['pieces'];
  const past = SALES(S).slice().sort((a, b) => a.date.localeCompare(b.date));
  const lastRate = {}; const customersByKey = {};
  for (const s of past) { for (const i of s.items || []) lastRate[i.name.toLowerCase()] = { rate: i.ratePaise, unit: i.unit }; customersByKey[C.customerKey(s.customerName)] = { name: s.customerName, phone: s.customerPhone }; }
  // Inventory link: stock on hand (excluding this bill when editing) so the form can show and warn
  const stockItems = (S.data.stock_items || []).filter((x) => !x.deleted);
  const inv = C.stockSummary(stockItems, S.data.stock_moves || [], SALES(S).filter((x) => x.id !== sale?.id), { to: today() });
  const stockById = Object.fromEntries(inv.rows.map((r) => [r.id, r]));
  const stockByName = Object.fromEntries(inv.rows.map((r) => [r.name.toLowerCase(), r]));
  const itemNames = [...new Set([...stockItems.map((i) => i.name), ...(S.settings.saleItems || []), ...past.flatMap((s) => (s.items || []).map((i) => i.name))])];
  const dues = C.customerDues(SALES(S), R(S));
  const rowHtml = (it = {}) => `<div class="sale-row" data-item-id="${esc(it.itemId || '')}">
      <div class="field f-name"><label>${t('item')}</label><input name="iname" list="itemList" value="${esc(it.name || '')}" placeholder="e.g. Shirt" autocomplete="off"><small class="stock-hint" aria-live="polite"></small></div>
      <div class="field"><label>${t('qty')}</label><input name="iqty" inputmode="decimal" value="${it.qty ?? ''}" placeholder="0"></div>
      <div class="field"><label>${t('unit')}</label><select name="iunit">${units.map((u) => opt(u, u, it.unit || units[0])).join('')}</select></div>
      <div class="field"><label>${t('rate')} ₹</label><input name="irate" inputmode="decimal" value="${it.ratePaise !== undefined ? fromPaise(it.ratePaise) : ''}" placeholder="0"></div>
      <div class="line-total"><span>₹0.00</span><button type="button" class="btn icon ghost" data-rmrow aria-label="${t('delete')} ${t('item')}" title="${t('delete')}" style="color:var(--bad)">${icon('x')}</button></div></div>`;
  modal({
    title: sale ? `${t('edit')} · ${sale.billNo}` : `🛍️ ${t('newSale')}`, wide: true,
    body: `<datalist id="itemList">${itemNames.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <datalist id="custList">${Object.values(customersByKey).map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
      <div class="form">
        ${field(t('customerName') + ' *', `<input name="customerName" list="custList" required autocomplete="off" value="${esc(sale?.customerName || '')}" placeholder="e.g. Sharma Garments">`)}
        ${field(t('mobile'), `<input name="customerPhone" inputmode="tel" maxlength="14" value="${esc(sale?.customerPhone || '')}" placeholder="for WhatsApp bill">`)}
        <div class="full hint" id="custInfo"></div>
        ${field(t('date') + ' *', `<input type="date" name="date" required value="${sale?.date || today()}">`)}
        <div class="field hide-mobile"></div>
        <div class="field full"><label>${t('items')} *</label><div class="sale-items" id="saleItems">${(sale?.items?.length ? sale.items : [{}]).map(rowHtml).join('')}</div>
          <div class="btn-row" style="margin-top:8px"><button type="button" class="btn sm soft" id="addRow">${icon('plus')} ${t('addItem')}</button><button type="button" class="btn sm ghost" id="newItem">${icon('edit')} ${t('saleItems')}</button></div></div>
        ${field(t('discount') + ' (₹)', `<input name="discount" inputmode="decimal" value="${sale?.discountPaise ? fromPaise(sale.discountPaise) : ''}" placeholder="0">`)}
        ${sale ? `<p class="hint full">To record money received for this bill, use <b>${t('receivePayment')}</b> on the bill.</p>` : `
        <div class="field"><label>${t('receivedNow')} (₹)</label><input name="received" inputmode="decimal" placeholder="0">
          <div class="quick-amts"><button type="button" class="btn sm" data-amt="full">✓ ${t('fullAmount')}</button><button type="button" class="btn sm" data-amt="none">${t('nothingNow')}</button></div></div>
        ${field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, 'Cash')).join('')}</select>`)}
        <div class="field"></div>
        ${walletField('into', defaultWallet(S), 'get')}`}
        ${field(t('notes'), `<input name="notes" value="${esc(sale?.notes || '')}" placeholder="e.g. lot no., transport, design">`, 'full')}
        <div class="bill-sum full" id="billSum" aria-live="polite"></div>
      </div>`,
    submitLabel: sale ? t('save') : `${t('save')} ${t('bill').toLowerCase()}`,
    onOpen: (f) => {
      bindWallet(f);
      const box = f.querySelector('#saleItems');
      const rows = () => [...box.querySelectorAll('.sale-row')];
      const totals = () => {
        let sub = 0;
        const want = {};
        for (const r of rows()) { // stock check per item (all rows of the same item together)
          const si = stockById[r.dataset.itemId]; if (!si) continue;
          const q = Number(String(r.querySelector('[name=iqty]').value).replace(/,/g, ''));
          const cq = Number.isFinite(q) && q > 0 ? C.convertQty(q, r.querySelector('[name=iunit]').value, si.unit) : 0;
          want[si.id] = (want[si.id] || 0) + (cq || 0);
        }
        for (const r of rows()) {
          const si = stockById[r.dataset.itemId]; const hint = r.querySelector('.stock-hint');
          if (!si) { hint.textContent = ''; hint.className = 'stock-hint'; continue; }
          const short = (want[si.id] || 0) > si.onHand + 1e-9;
          hint.className = `stock-hint ${short ? 'bad' : 'ok'}`;
          hint.textContent = `📦 ${t('onHand')}: ${fmtQty(si.onHand)} ${si.unit}${short ? ` — only ${fmtQty(Math.max(0, si.onHand))} available` : ''}`;
        }
        for (const r of rows()) {
          const q = Number(String(r.querySelector('[name=iqty]').value).replace(/,/g, '')); const rate = toPaise(r.querySelector('[name=irate]').value);
          const lt = Number.isFinite(q) && q > 0 && Number.isFinite(rate) ? lineTotalPaise(q, rate) : 0;
          r.querySelector('.line-total span').textContent = money(Number.isFinite(lt) ? lt : 0); sub += Number.isFinite(lt) ? lt : 0;
        }
        const disc = toPaise(f.discount.value) || 0; const total = sub - disc;
        const got = f.received ? (toPaise(f.received.value) || 0) : (sale ? C.saleStatus(sale, R(S)).received : 0);
        const due = total - got;
        f.querySelector('#billSum').innerHTML = `${disc ? `<div class="r"><span>${t('subtotal')}</span><b>${money(sub)}</b></div><div class="r"><span>${t('discount')}</span><b>− ${money(disc)}</b></div>` : ''}
          <div class="r big"><span>${t('billTotal')}</span><b>${money(total)}</b></div><div class="r"><span>${t('received')}</span><b>${money(got)}</b></div>
          <div class="r big ${due > 0 ? 'due' : 'ok'}"><span>${due > 0 ? t('stillDue') : due < 0 ? '⚠️ More than the bill' : '✅ ' + t('statusPaid')}</span><b>${money(Math.abs(due))}</b></div>`;
        return { total };
      };
      const wire = (r) => {
        r.querySelectorAll('input,select').forEach((el) => el.addEventListener('input', totals));
        const nm = r.querySelector('[name=iname]');
        nm.addEventListener('change', () => {
          const key = nm.value.trim().toLowerCase(); const si = stockByName[key]; const rate = r.querySelector('[name=irate]'); const unit = r.querySelector('[name=iunit]');
          r.dataset.itemId = si ? si.id : '';
          if (si) { // stock item: sell in its stock unit and suggest its selling rate
            if (![...unit.options].some((o) => o.value === si.unit)) unit.insertAdjacentHTML('beforeend', opt(si.unit, si.unit));
            if (C.convertQty(1, unit.value, si.unit) === null) unit.value = si.unit;
            if (!rate.value && (si.item.sellRatePaise || lastRate[key])) rate.value = fromPaise(si.item.sellRatePaise || lastRate[key].rate);
          } else {
            const lr = lastRate[key]; if (lr && !rate.value) { rate.value = fromPaise(lr.rate); unit.value = units.includes(lr.unit) ? lr.unit : unit.value; }
          }
          totals();
        });
        r.querySelector('[data-rmrow]').onclick = () => { if (rows().length > 1) { r.remove(); totals(); } else { r.querySelectorAll('input').forEach((i) => { i.value = ''; }); totals(); } ctx.fx.select(); };
      };
      rows().forEach(wire);
      f.querySelector('#addRow').onclick = () => { box.insertAdjacentHTML('beforeend', rowHtml()); const r = rows().at(-1); wire(r); ctx.fx.tap(); setTimeout(() => r.querySelector('[name=iname]').focus(), 30); };
      f.querySelector('#newItem').onclick = () => itemForm(ctx, 'products', null, (name) => { f.querySelector('#itemList').insertAdjacentHTML('beforeend', `<option value="${esc(name)}">`); });
      f.discount.addEventListener('input', totals); f.received?.addEventListener('input', totals);
      f.querySelectorAll('[data-amt]').forEach((b) => { b.onclick = () => { f.received.value = b.dataset.amt === 'full' ? fromPaise(totals().total) : ''; totals(); ctx.fx.select(); }; });
      const custInfo = () => {
        const k = C.customerKey(f.customerName.value); const c = customersByKey[k]; const du = dues.rows.find((r) => r.key === k);
        if (c && !f.customerPhone.value && c.phone) f.customerPhone.value = c.phone;
        f.querySelector('#custInfo').innerHTML = du && du.due > 0 ? `⚠️ <b>${esc(du.name)}</b> already owes you <b>${money(du.due)}</b> from ${du.dueBills.length} earlier bill(s).` : c ? `✓ Existing customer` : '';
      };
      f.customerName.addEventListener('change', custInfo); f.customerName.addEventListener('blur', custInfo);
      if (sale) custInfo();
      totals();
    },
    onSubmit: async (f) => {
      const items = [...f.querySelectorAll('.sale-row')].map((r) => {
        const rate = toPaise(r.querySelector('[name=irate]').value);
        const name = r.querySelector('[name=iname]').value.trim();
        if (name && !Number.isFinite(rate)) throw new Error(`Enter a valid rate for “${name}”`);
        return { name, itemId: r.dataset.itemId || undefined, qty: String(r.querySelector('[name=iqty]').value).replace(/,/g, '') || 0, unit: r.querySelector('[name=iunit]').value, ratePaise: Number.isFinite(rate) ? rate : 0 };
      });
      const discountPaise = toPaise(f.discount.value || 0); if (!Number.isFinite(discountPaise)) throw new Error('Enter a valid discount');
      const data = { id: sale?.id, txnId, date: f.date.value, customerName: f.customerName.value, customerPhone: f.customerPhone.value, items, discountPaise, notes: f.notes.value };
      if (!sale) {
        const got = toPaise(f.received.value || 0); if (!Number.isFinite(got) || got < 0) throw new Error('Enter a valid amount received');
        if (got) data.received = { amountPaise: got, mode: f.mode.value, into: f.into.value, date: f.date.value };
      }
      const saved = await S.repo.saveSale(data);
      if (!sale) { celebrate(); toast(`🧾 ${saved.billNo} · ${money(saved.totalPaise)} saved`, 'money'); setTimeout(() => billModal(ctx, saved.id), 60); }
      else toast(`${saved.billNo} updated`, 'good');
    },
  });
}

// ---------------------------------------------------------------- receive money
export function receiveForm(ctx, { saleId, customer } = {}) {
  const { S } = ctx;
  const txnId = uuid();
  let due = 0; let title = t('receivePayment'); let info = '';
  if (saleId) {
    const s = SALES(S).find((x) => x.id === saleId); const x = C.saleStatus(s, R(S)); due = x.due;
    title = `${t('receivePayment')} · ${s.billNo}`; info = `<b>${esc(s.customerName)}</b> · ${t('billTotal')} ${money(s.totalPaise)} · ${t('received')} ${money(x.received)}`;
  } else {
    const c = C.customerDues(SALES(S), R(S)).rows.find((r) => r.key === C.customerKey(customer)); due = c?.due || 0;
    title = `${t('receivePayment')} · ${c?.name || customer}`; info = `${c?.dueBills.length || 0} bill(s) due — the money settles the <b>oldest bill first</b>.`;
  }
  modal({
    title,
    body: `<div class="banner">${info}<br>${t('stillDue')}: <b>${money(due)}</b></div><div class="form" style="margin-top:12px">
      ${field(t('amount') + ' (₹) *', `<input name="amount" inputmode="decimal" required value="${fromPaise(Math.max(0, due))}"><div class="quick-amts"><button type="button" class="btn sm" data-full>✓ ${t('fullAmount')} ${money(due)}</button></div>`)}
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${today()}">`)}
      ${field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, 'Cash')).join('')}</select>`)}
      <div class="field"></div>
      ${walletField('into', defaultWallet(S), 'get')}
      ${field(t('notes'), '<input name="notes">', 'full')}</div>`,
    submitLabel: t('receivePayment'),
    onOpen: (f) => { bindWallet(f); f.querySelector('[data-full]').onclick = () => { f.amount.value = fromPaise(due); }; },
    onSubmit: async (f) => {
      const amountPaise = toPaise(f.amount.value); if (!Number.isFinite(amountPaise)) throw new Error('Enter a valid amount');
      const d = { txnId, date: f.date.value, amountPaise, mode: f.mode.value, into: f.into.value, notes: f.notes.value };
      const saved = saleId ? [await S.repo.receiveSalePayment({ ...d, saleId })] : await S.repo.receiveFromCustomer({ ...d, customer });
      celebrate(); toast(`💰 ${money(amountPaise)} ${t('received').toLowerCase()}${f.into.value === 'owner' ? ' · 👤' : ''}`, 'money', { action: t('xdReceipt'), onAction: () => receivedModal(ctx, saved) });
    },
  });
}

// ---------------------------------------------------------------- receipt for money received
export async function receivedModal(ctx, list) {
  const { S } = ctx; const sales = await S.repo.all('sales'); const rcpts = await S.repo.all('sale_receipts');
  const bills = Object.fromEntries(sales.map((s) => [s.id, s])); const b = bills[list[0].saleId];
  const left = C.customerDues(sales, rcpts).rows.find((c) => c.key === C.customerKey(b?.customerName || list[0].customerName))?.due || 0;
  const paper = receivedPaper(S, list, bills, left);
  paperWindow(ctx, { paper, title: `${t('ppReceived')} · ${money(list.reduce((s, r) => s + r.amountPaise, 0))}`, text: paperText(paper), mobile: b?.customerPhone || '' });
}

// ---------------------------------------------------------------- bill view
export async function billModal(ctx, saleId) {
  const { S } = ctx;
  const sale = await S.repo.get('sales', saleId);
  if (!sale || sale.deleted) { toast('Bill not found', 'bad'); return; }
  const allR = await S.repo.all('sale_receipts');
  const x = C.saleStatus(sale, allR);
  // other unpaid bills of the same customer (shown on the bill as "previous dues")
  const otherDues = (await S.repo.all('sales')).filter((s) => s.id !== sale.id && C.activeSale(s) && C.customerKey(s.customerName) === C.customerKey(sale.customerName))
    .map((s) => ({ billNo: s.billNo, date: s.date, due: Math.max(0, C.saleStatus(s, allR).due) })).filter((o) => o.due > 0).sort((a, b) => a.date.localeCompare(b.date));
  const accountDue = Math.max(0, x.due) + otherDues.reduce((t2, o) => t2 + o.due, 0);
  const m = saleBillModel(sale, x, S.settings, { otherDues, accountDue });
  const paper = billPaper(S, m);
  const dlg = modal({
    title: `🧾 ${sale.billNo}`, wide: true,
    body: `<div class="bill-head"><div><h3>${esc(sale.customerName)}</h3><div class="small muted">${sale.date}${sale.customerPhone ? ` · ${esc(sale.customerPhone)}` : ''}</div></div><div>${saleBadge(x.status)}</div></div>
      <div class="table-wrap bill-items"><table><thead><tr><th>${t('item')}</th><th class="num">${t('qty')}</th><th class="num">${t('rate')}</th><th class="num">${t('amount')}</th></tr></thead><tbody>
      ${sale.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${fmtQty(i.qty)} <span class="small muted">${esc(i.unit)}</span></td><td class="num">${money(i.ratePaise)}</td><td class="num"><b>${money(i.totalPaise)}</b></td></tr>`).join('')}</tbody></table></div>
      <div class="bill-sum" style="margin-top:12px">${sale.discountPaise ? `<div class="r"><span>${t('subtotal')}</span><b>${money(sale.subtotalPaise)}</b></div><div class="r"><span>${t('discount')}</span><b>− ${money(sale.discountPaise)}</b></div>` : ''}
        <div class="r big"><span>${t('billTotal')}</span><b>${money(sale.totalPaise)}</b></div><div class="r"><span>${t('received')}</span><b>${money(x.received)}</b></div>
        <div class="r big ${x.due > 0 ? 'due' : 'ok'}"><span>${x.due > 0 ? t('stillDue') : '✅ ' + t('statusPaid')}</span><b>${money(Math.max(0, x.due))}</b></div></div>
      ${sale.notes ? `<p class="hint" style="margin-top:8px">${esc(sale.notes)}</p>` : ''}
      ${otherDues.length ? `<div class="prev-dues" id="prevDues"><b>⏳ ${t('previousDues')}</b>${otherDues.map((o) => `<div class="r"><span>${esc(o.billNo)} · ${o.date}</span><b>${money(o.due)}</b></div>`).join('')}
        <div class="r big"><span>${t('totalOutstanding')}</span><b>${money(accountDue)}</b></div><p class="small muted" style="margin:4px 0 0">This is also printed on the PDF / image you share.</p></div>` : ''}
      <h3 style="margin:16px 0 6px">${t('paymentsReceived')}</h3>
      ${x.receipts.length ? `<div class="mini-list">${x.receipts.map((r) => `<div class="row"><span class="l-ico" style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--good-soft)">💰</span><div style="flex:1;min-width:0"><b>${money(r.amountPaise)}</b><div class="small muted">${r.date} · ${esc(r.mode)} ${walletBadge(r)}</div></div><button type="button" class="btn sm" data-rr="${r.id}" aria-label="${t('xdReceipt')}" title="${t('xdReceipt')}">${icon('receipt')}</button><button type="button" class="btn sm icon del" data-delr="${r.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button></div>`).join('')}</div>` : `<p class="muted small">No money received yet.</p>`}
      <div class="btn-row" style="margin-top:16px">${x.due > 0 ? `<button type="button" class="btn primary" data-act="recv">💰 ${t('receivePayment')}</button>` : ''}
        <button type="button" class="btn primary" data-act="paper">${icon('print')} ${t('ppOpen')}</button><button type="button" class="btn" data-act="wa">💬 ${t('whatsapp')}</button><button type="button" class="btn" data-act="share">${icon('share')} ${t('shareBtn')}</button>
        <button type="button" class="btn" data-act="pdf">${icon('download')} PDF</button><button type="button" class="btn" data-act="png">${icon('download')} Image</button>
        <button type="button" class="btn" data-act="stmt">📄 ${t('statement')}</button>
        <div class="spacer"></div><button type="button" class="btn" data-act="edit">${icon('edit')} ${t('edit')}</button><button type="button" class="btn danger" data-act="del">${icon('trash')} ${t('delete')}</button></div>`,
  });
  const f = dlg.el;
  const reopen = () => setTimeout(() => billModal(ctx, saleId), 230);
  f.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
    const a = b.dataset.act;
    try {
      if (a === 'recv') { dlg.close(); setTimeout(() => receiveForm(ctx, { saleId }), 200); }
      if (a === 'wa') { openWhatsApp(m.mobile, saleWhatsappText(m)); }
      if (a === 'share') await sharePaper(paper, paperStyle(S.settings), saleWhatsappText(m));
      if (a === 'pdf') await downloadPaper(paper, paperStyle(S.settings), 'pdf');
      if (a === 'png') await downloadPaper(paper, paperStyle(S.settings), 'png');
      if (a === 'paper') paperWindow(ctx, { paper, title: `${t('ppBill')} · ${sale.billNo}`, text: saleWhatsappText(m), mobile: m.mobile });
      if (a === 'stmt') { dlg.close(); setTimeout(() => statementModal(ctx, { kind: 'customer', name: sale.customerName }), 200); }
      if (a === 'edit') { dlg.close(); setTimeout(() => saleForm(ctx, sale), 200); }
      if (a === 'del') { dlg.close(); setTimeout(() => deleteSaleFlow(ctx, sale), 200); }
    } catch (e) { toast(e.message, 'bad'); }
  }));
  f.querySelectorAll('[data-rr]').forEach((b) => { b.onclick = () => { const r = x.receipts.find((y) => y.id === b.dataset.rr); receivedModal(ctx, r.batch ? allR.filter((y) => y.batch === r.batch && C.activeRcpt(y)) : [r]); }; });
  f.querySelectorAll('[data-delr]').forEach((b) => { b.onclick = async () => {
    const r = x.receipts.find((y) => y.id === b.dataset.delr);
    dlg.close();
    await new Promise((res) => setTimeout(res, 200));
    const reason = await confirmDelete(t('delete'), `Delete the ${money(r.amountPaise)} received on ${r.date} (${esc(r.mode)}) for ${esc(sale.billNo)}? The bill will show it as due again.`);
    if (reason !== null) { try { const g = await S.repo.deleteSaleReceipt(r.id, reason); undoToast(ctx, `${t('deletedMsg')} · ${money(r.amountPaise)}`, g); } catch (e) { toast(e.message, 'bad'); } }
    reopen();
  }; });
}
