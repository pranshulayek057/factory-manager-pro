// Inventory: stock items (raw material, finished goods…), purchases from suppliers (stock in),
// produced / used / adjusted stock, supplier dues and a profit dashboard (bought vs sold).
import { openReceipt } from './expdash.js';
import * as C from './calc.js';
import { toPaise, fromPaise, fmtQty } from './money.js';
import { esc, uuid } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, chart, palette, avatar, catColor } from './dom.js';
import { itemForm as listItemForm } from './lists.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, csvButton, bindCsv, kpi, today, confirmDelete, undoToast,
  walletField, bindWallet, walletBadge, defaultWallet } from './common.js';
import { dataView, seriesOf, listBody, dayName } from './graphs.js';
import { billModal } from './sales.js';
import { celebrate } from './tracker.js';
import { entryList, timeIf } from './entries.js';
import { openWhatsApp } from './receipts.js';
import { statementModal } from './dues.js';

const D = (S) => ({ items: S.data.stock_items || [], moves: S.data.stock_moves || [], sales: S.data.sales || [], exps: S.data.expenses_factory || [] });
const pct = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `${x.toFixed(1)} %`);
const qtyU = (q, u) => `${fmtQty(q)} <span class="small muted">${esc(u || '')}</span>`;
const TYPE_LABEL = () => ({ purchase: `🧾 ${t('purchases')}`, produced: `🏭 ${t('produced')}`, used: `⚙️ ${t('used')}`, adjust: `🔧 ${t('adjust')}`, sale: `🛍️ ${t('sales')}`, opening: `📦 ${t('openingStock')}` });
const statusBadge = (s) => `<span class="badge ${s === 'paid' ? 'good' : s === 'partial' ? 'warn' : 'bad'}">${esc(t({ paid: 'statusPaid', partial: 'statusPartial', due: 'statusDue' }[s]))}</span>`;

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'inventory', { tab: 'stock', cat: '', status: '', ...monthRange() });
  v.innerHTML = tabs(st, [['stock', `📦 ${t('stock')}`], ['purchases', `🧾 ${t('purchases')}`], ['suppliers', `🚚 ${t('suppliers')}`], ['dash', `📊 ${t('profitDash')}`]]) +
    '<div class="card"><div class="toolbar" id="iTools"></div><div id="iBody"></div></div>';
  bindTabs(v, st, ctx.rerender);
  ({ stock: stockTab, purchases: purchasesTab, suppliers: suppliersTab, dash: dashTab })[st.tab](v.querySelector('#iBody'), ctx, st, v.querySelector('#iTools'));
  if (st.tab === 'dash') listIn(v.querySelector('#iBody'), ctx);
}
/** Last 5 days and every purchase and stock change of a month. */
function listIn(body, ctx) {
  const { S } = ctx; const L = TYPE_LABEL(); const box = document.createElement('div'); box.className = 'el-box'; body.append(box);
  entryList(box, S, { key: 'stock', title: t('elStockT'), open: (id) => { const m = D(S).moves.find((x) => x.id === id); if (m) (m.type === 'purchase' ? purchaseModal(ctx, id) : itemModal(ctx, m.itemId)); },
    rows: D(S).moves.filter(C.activeMove).map((m) => { const buy = m.type === 'purchase'; const q = Number(m.qty) || 0; const sign = m.type === 'used' ? '−' : m.type === 'adjust' ? (q < 0 ? '−' : '+') : '+';
      return { id: m.id, date: m.date, at: m.createdAt || '', time: timeIf(m.createdAt, m.date), title: m.itemName, sub: L[m.type] || m.type, note: [buy ? `${fmtQty(Math.abs(q))} ${m.unit}` : '', m.supplier, m.billRef, m.notes].filter(Boolean).join(' · '), amount: buy ? (m.amountPaise || 0) : null, right: buy ? undefined : `${sign}${fmtQty(Math.abs(q))} ${m.unit}`, icon: buy ? 'truck' : 'box' }; }) });
}
const searchBox = (id, ph) => `<div class="field" style="flex:1 1 200px"><label>${t('search')}</label><input type="search" id="${id}" placeholder="${esc(ph)}" autocomplete="off"></div>`;
function liveSearch(input, body, empty) {
  const apply = () => { const q = input.value.trim().toLowerCase(); let n = 0; body.querySelectorAll('[data-row]').forEach((r) => { const ok = !q || r.dataset.row.includes(q); r.hidden = !ok; if (ok) n++; }); if (empty) empty.hidden = n > 0; };
  input.addEventListener('input', apply); apply();
}

// ---------------------------------------------------------------- stock tab
function stockTab(body, ctx, st, tools) {
  const { S } = ctx; const d = D(S);
  const cats = [...new Set([...(S.settings.stockCategories || []), ...d.items.map((i) => i.category)])];
  tools.innerHTML = `<div class="field"><label>${t('itemCategory')}</label><select data-f="cat">${opt('', t('all'), st.cat)}${cats.map((c) => opt(c, c, st.cat)).join('')}</select></div>
    ${searchBox('iSearch', `${t('item')} / ITM-…`)}<div class="spacer"></div>
    <div class="btn-row"><button class="btn" id="newItem">${icon('plus')} ${t('newItem')}</button><button class="btn primary" id="newPur">${icon('truck')} ${t('addPurchase')}</button></div>`;
  bindFilters(tools, st, ctx.rerender);
  tools.querySelector('#newItem').onclick = () => stockItemForm(ctx);
  tools.querySelector('#newPur').onclick = () => purchaseForm(ctx);
  const sum = C.stockSummary(d.items, d.moves, d.sales, { to: today() });
  const rows = sum.rows.filter((r) => !st.cat || r.category === st.cat);
  const sup = C.supplierDues(d.moves, d.exps);
  const low = sum.rows.filter((r) => r.low || r.negative);
  body.innerHTML = `<div class="kpis">${kpi(t('stockValue'), money(sum.totals.stockValue), `${sum.totals.items} ${t('items').toLowerCase()} · at ${t('avgCost').toLowerCase()}`, 'accent', 'box')}
      ${kpi(t('lowStock'), String(sum.totals.lowCount), sum.totals.negativeCount ? `⚠️ ${sum.totals.negativeCount} below zero` : 'items at or below alert level', sum.totals.lowCount ? 'warn' : 'good', 'clock')}
      ${kpi(t('payableSuppliers'), money(sup.totalDue), `${sup.rows.filter((r) => r.due > 0).length} ${t('suppliers').toLowerCase()}`, sup.totalDue ? 'bad' : 'good', 'truck')}</div>
    ${low.length ? `<div class="banner warn" style="margin-bottom:12px">⚠️ <b>${t('lowStock')}:</b> ${low.map((r) => `${esc(r.name)} (${fmtQty(r.onHand)} ${esc(r.unit)})`).join(', ')}</div>` : ''}
    ${rows.length ? `<div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('stk')}</div>
    <div class="table-wrap"><table><thead><tr><th>${t('item')}</th><th class="num">${t('onHand')}</th><th class="num hide-mobile">${t('avgCost')}</th><th class="num">${t('stockValue')}</th><th class="num hide-mobile">${t('sellRate')}</th><th></th></tr></thead><tbody>
    ${rows.map((r) => `<tr data-row="${esc(`${r.item.code} ${r.name} ${r.category}`.toLowerCase())}">
      <td><button type="button" class="linkish" data-hist="${r.id}"><b>${esc(r.name)}</b></button><div class="small muted"><span class="cat-dot" style="background:${catColor(r.category)}"></span>${esc(r.item.code)} · ${esc(r.category)}</div></td>
      <td class="num"><b style="${r.negative ? 'color:var(--bad)' : r.low ? 'color:var(--warn)' : ''}">${fmtQty(r.onHand)}</b> <span class="small muted">${esc(r.unit)}</span>${r.negative ? `<div><span class="badge bad">check stock</span></div>` : r.low ? `<div><span class="badge warn">${t('lowStock')}</span></div>` : ''}</td>
      <td class="num hide-mobile">${r.avgCost === null ? '<span class="muted">—</span>' : money(r.avgCost)}</td>
      <td class="num">${money(r.stockValue)}</td>
      <td class="num hide-mobile">${r.item.sellRatePaise ? money(r.item.sellRatePaise) : '—'}</td>
      <td><div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm primary" data-buy="${r.id}" title="${esc(t('addPurchase'))}">+ ${t('stockIn')}</button><button class="btn sm" data-hist="${r.id}" aria-label="${esc(t('stockMoves'))}" title="${esc(t('stockMoves'))}">${icon('layers')}</button></div></td></tr>`).join('')}
    </tbody></table></div><p class="hint" id="iNone" hidden>No items match your search.</p>
    <p class="hint">Stock goes down automatically when a sale bill has an item with the same name. ${t('avgCost')} = weighted average of opening stock, purchases and costed production.</p>`
    : emptyState(d.items.length ? 'No items in this category' : 'Add your raw materials and finished goods to start tracking stock', `<button class="btn primary" id="newItem2">${icon('plus')} ${t('newItem')}</button>`, 'box')}`;
  body.querySelector('#newItem2')?.addEventListener('click', () => stockItemForm(ctx));
  liveSearch(tools.querySelector('#iSearch'), body, body.querySelector('#iNone'));
  body.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => purchaseForm(ctx, { itemId: b.dataset.buy }); });
  body.querySelectorAll('[data-hist]').forEach((b) => { b.onclick = () => itemModal(ctx, b.dataset.hist); });
  bindCsv(body, 'stk', 'stock.csv', ['Code', 'Item', 'Category', 'Unit', 'In stock', 'Avg cost', 'Stock value', 'Low-stock alert at', 'Selling rate'],
    () => rows.map((r) => [r.item.code, r.name, r.category, r.unit, r.onHand, r.avgCost === null ? '' : fromPaise(r.avgCost), fromPaise(r.stockValue), r.item.reorderLevel || '', fromPaise(r.item.sellRatePaise || 0)]));
}

// ---------------------------------------------------------------- item form
export function stockItemForm(ctx, it = null, onSaved) {
  const { S } = ctx;
  const cats = [...new Set([...(S.settings.stockCategories || []), ...(it ? [it.category] : [])])];
  const units = S.settings.units || ['pieces'];
  modal({
    title: it ? `${t('edit')} · ${it.code}` : `📦 ${t('newItem')}`,
    body: `<div class="form">
      ${field(t('item') + ' *', `<input name="name" required maxlength="60" value="${esc(it?.name || '')}" placeholder="e.g. Cotton fabric, Shirt, Buttons">`, 'full')}
      ${field(t('itemCategory'), `<div class="sel-add"><select name="category">${cats.map((c) => opt(c, c, it?.category || cats[0])).join('')}</select><button type="button" class="btn icon" data-newcat aria-label="${esc(t('stockCats'))}" title="${esc(t('stockCats'))}">${icon('plus')}</button></div>`)}
      ${field(t('unit') + ' *', `<select name="unit">${units.map((u) => opt(u, u, it?.unit || units[0])).join('')}</select>`)}
      ${field(t('openingStock'), `<input name="openingQty" inputmode="decimal" value="${it?.openingQty || ''}" placeholder="0">`)}
      ${field(t('openingRate') + ' (₹)', `<input name="openingRate" inputmode="decimal" value="${it?.openingRatePaise ? fromPaise(it.openingRatePaise) : ''}" placeholder="0">`)}
      ${field(t('reorderLevel'), `<input name="reorderLevel" inputmode="decimal" value="${it?.reorderLevel || ''}" placeholder="e.g. 50">`)}
      ${field(t('sellRate') + ' (₹)', `<input name="sellRate" inputmode="decimal" value="${it?.sellRatePaise ? fromPaise(it.sellRatePaise) : ''}" placeholder="for finished goods">`)}
      ${field('HSN / SKU', `<input name="hsn" maxlength="20" value="${esc(it?.hsn || '')}" placeholder="optional">`)}
      ${field(t('notes'), `<input name="notes" value="${esc(it?.notes || '')}">`)}
      <p class="hint full">Use the <b>same name</b> on sale bills (e.g. “Shirt”) and the stock goes down automatically.</p></div>`,
    onOpen: (f) => { f.querySelector('[data-newcat]').onclick = () => listItemForm(ctx, 'stockcats', null, (name) => { f.category.insertAdjacentHTML('beforeend', opt(name, name)); f.category.value = name; }); },
    onSubmit: async (f) => {
      const r = (x) => (x.value.trim() === '' ? 0 : toPaise(x.value));
      const openingRatePaise = r(f.openingRate); const sellRatePaise = r(f.sellRate);
      if (!Number.isFinite(openingRatePaise) || !Number.isFinite(sellRatePaise)) throw new Error('Enter valid rates');
      const saved = await S.repo.saveStockItem({ id: it?.id, name: f.name.value, category: f.category.value, unit: f.unit.value, openingQty: f.openingQty.value.replace(/,/g, ''),
        openingRatePaise, reorderLevel: f.reorderLevel.value.replace(/,/g, ''), sellRatePaise, hsn: f.hsn.value, notes: f.notes.value });
      toast(`📦 ${saved.name} ${it ? 'updated' : 'added'}`, 'good');
      onSaved?.(saved);
    },
  });
}

// ---------------------------------------------------------------- item history modal
export function itemModal(ctx, itemId) {
  const { S } = ctx; const d = D(S);
  const it = d.items.find((x) => x.id === itemId); if (!it) return;
  const r = C.stockSummary([it], d.moves, d.sales, { to: today() }).rows[0];
  const hist = [];
  if (Number(it.openingQty)) hist.push({ date: '', type: 'opening', qty: Number(it.openingQty), rate: it.openingRatePaise || 0, party: '', id: '' });
  for (const m of d.moves.filter((x) => x.itemId === itemId && C.activeMove(x))) hist.push({ date: m.date, at: m.createdAt, type: m.type, qty: m.type === 'used' ? -Number(m.qty) : Number(m.qty), rate: m.ratePaise || 0, party: m.supplier || m.notes || '', id: m.id });
  for (const l of C.soldLines(d.sales).filter((x) => x.itemId === itemId)) hist.push({ date: l.date, at: '', type: 'sale', qty: -Number(l.stockQty ?? l.qty), rate: 0, party: `${l.billNo} · ${l.customerName}`, id: '' });
  hist.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.at || '').localeCompare(b.at || ''));
  let bal = 0; for (const h of hist) { bal = Math.round((bal + h.qty) * 1000) / 1000; h.bal = bal; }
  const dlg = modal({
    title: `📦 ${it.name}`, wide: true,
    body: `<div class="bill-head"><div><div class="small muted">${esc(it.code)} · ${esc(it.category)} · ${esc(it.unit)}${it.hsn ? ` · HSN ${esc(it.hsn)}` : ''}</div></div>${r.low ? `<span class="badge warn">${t('lowStock')}</span>` : ''}</div>
      <div class="kpis">${kpi(t('onHand'), `${fmtQty(r.onHand)} ${esc(it.unit)}`, it.reorderLevel ? `alert at ${fmtQty(it.reorderLevel)}` : '', r.negative ? 'bad' : r.low ? 'warn' : 'good', 'box')}
        ${kpi(t('avgCost'), r.avgCost === null ? '—' : money(r.avgCost), 'per ' + esc(it.unit), '', 'rupee')}${kpi(t('stockValue'), money(r.stockValue), '', 'accent', 'wallet')}</div>
      <div class="btn-row" style="margin:6px 0 14px"><button type="button" class="btn primary" data-a="buy">${icon('truck')} ${t('addPurchase')}</button><button type="button" class="btn" data-a="produced">🏭 ${t('produced')}</button><button type="button" class="btn" data-a="used">⚙️ ${t('used')}</button><button type="button" class="btn" data-a="adjust">🔧 ${t('adjust')}</button>
        <div class="spacer"></div><button type="button" class="btn" data-a="edit">${icon('edit')} ${t('edit')}</button><button type="button" class="btn danger" data-a="del">${icon('trash')} ${t('delete')}</button></div>
      <h3 style="margin-bottom:6px">${t('stockMoves')}</h3>
      ${hist.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>Type</th><th class="num">${t('stockIn')}</th><th class="num">${t('stockOut')}</th><th class="num">Balance</th><th class="hide-mobile">Details</th><th></th></tr></thead><tbody>
        ${hist.slice().reverse().map((h) => `<tr><td>${h.date || '—'}</td><td>${TYPE_LABEL()[h.type]}</td><td class="num">${h.qty > 0 ? fmtQty(h.qty) : ''}</td><td class="num">${h.qty < 0 ? fmtQty(-h.qty) : ''}</td><td class="num"><b>${fmtQty(h.bal)}</b></td>
          <td class="hide-mobile small">${esc(h.party)}${h.rate ? ` · ${money(h.rate)}/${esc(it.unit)}` : ''}</td><td>${h.id ? `<button type="button" class="btn sm icon del" data-delm="${h.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted small">No stock movements yet.</p>'}`,
  });
  const go = (fn) => { dlg.close(); setTimeout(fn, 200); };
  dlg.el.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'buy') go(() => purchaseForm(ctx, { itemId }));
    if (['produced', 'used', 'adjust'].includes(a)) go(() => stockMoveForm(ctx, itemId, a));
    if (a === 'edit') go(() => stockItemForm(ctx, it));
    if (a === 'del') go(() => deleteItemFlow(ctx, it));
  }; });
  dlg.el.querySelectorAll('[data-delm]').forEach((b) => { b.onclick = () => go(() => deleteMoveFlow(ctx, d.moves.find((m) => m.id === b.dataset.delm))); });
}

async function deleteItemFlow(ctx, it) {
  const { S } = ctx;
  const rec = await S.repo.stockItemRecords(it.id);
  const msg = rec.total ? `<b>${esc(it.name)}</b> has ${rec.total} stock entr${rec.total === 1 ? 'y' : 'ies'}${rec.payments.length ? ` and ${rec.payments.length} supplier payment(s)` : ''}. They will be deleted with it (you can restore from the Recycle bin).${rec.saleLines ? `<br><br>${rec.saleLines} sale bill(s) mention this item — the bills stay as they are.` : ''}` : `Delete <b>${esc(it.name)}</b>?`;
  const reason = await confirmDelete(t('delete'), msg);
  if (reason === null) return;
  try { const g = await S.repo.deleteStockItem(it.id, { withRecords: true, reason }); undoToast(ctx, `${t('deletedMsg')} · ${it.name}`, g); } catch (e) { toast(e.message, 'bad'); }
}
async function deleteMoveFlow(ctx, m) {
  const { S } = ctx; if (!m) return;
  const pays = m.type === 'purchase' ? C.purchaseStatus(m, S.data.expenses_factory || []).payments : [];
  const reason = await confirmDelete(t('delete'), `Delete this entry: <b>${esc(TYPE_LABEL()[m.type])}</b> · ${esc(m.itemName)} · ${fmtQty(m.qty)} ${esc(m.unit)} on ${m.date}?${pays.length ? `<br><br>Its ${pays.length} supplier payment(s) (${money(pays.reduce((s, e) => s + e.amountPaise, 0))}) are deleted with it so your expenses stay correct.` : ''}`);
  if (reason === null) return;
  try { const g = await S.repo.deleteStockMove(m.id, reason); undoToast(ctx, `${t('deletedMsg')} · ${m.itemName}`, g); } catch (e) { toast(e.message, 'bad'); }
}

// ---------------------------------------------------------------- produced / used / adjust
export function stockMoveForm(ctx, itemId, type = 'used') {
  const { S } = ctx; const d = D(S);
  const txnId = uuid();
  const live = d.items.filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name));
  if (!live.length) { toast('Add a stock item first', 'bad'); return; }
  const onHand = Object.fromEntries(C.stockSummary(live, d.moves, d.sales, { to: today() }).rows.map((r) => [r.id, r]));
  modal({
    title: `${TYPE_LABEL()[type]}`,
    body: `<div class="form">
      ${field(t('item') + ' *', `<select name="itemId">${live.map((i) => opt(i.id, `${i.name} (${i.unit})`, itemId || live[0].id)).join('')}</select>`, 'full')}
      <div class="full hint" id="mvInfo"></div>
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${today()}">`)}
      ${field(`${t('qty')} *${type === 'adjust' ? ' (+ more / − less)' : ''}`, `<input name="qty" inputmode="decimal" required placeholder="${type === 'adjust' ? 'e.g. -5' : '0'}">`)}
      ${type === 'produced' ? field('Cost per unit (₹, optional)', '<input name="rate" inputmode="decimal" placeholder="material + labour per unit">') : ''}
      ${field(t('notes') + (type === 'adjust' ? ' *' : ''), `<input name="notes" placeholder="${type === 'adjust' ? 'e.g. physical count, damaged' : type === 'used' ? 'e.g. lot 14, shirts' : 'e.g. lot 14'}">`, 'full')}
      <p class="hint full">${type === 'used' ? 'Raw material issued to production — it leaves stock.' : type === 'produced' ? 'Finished goods made in your factory — they come into stock. Add a cost per unit to get profit on them.' : 'Correct the stock after a physical count, damage or loss.'}</p></div>`,
    onOpen: (f) => {
      const info = () => { const r = onHand[f.itemId.value]; f.querySelector('#mvInfo').innerHTML = r ? `${t('onHand')}: <b>${fmtQty(r.onHand)} ${esc(r.unit)}</b>${r.avgCost !== null ? ` · ${t('avgCost')} ${money(r.avgCost)}` : ''}` : ''; };
      f.itemId.addEventListener('change', info); info();
    },
    onSubmit: async (f) => {
      const qty = String(f.qty.value).replace(/,/g, '').trim(); if (!qty || !Number.isFinite(Number(qty))) throw new Error('Enter a valid quantity');
      const ratePaise = f.rate && f.rate.value.trim() ? toPaise(f.rate.value) : 0; if (!Number.isFinite(ratePaise)) throw new Error('Enter a valid cost');
      const m = await S.repo.addStockMove({ txnId, itemId: f.itemId.value, type, date: f.date.value, qty, ratePaise, notes: f.notes.value });
      toast(`${TYPE_LABEL()[type]} · ${m.itemName} ${fmtQty(m.qty)} ${m.unit}`, 'good');
    },
  });
}

// ---------------------------------------------------------------- purchase form
export function purchaseForm(ctx, { itemId = '', move = null } = {}) {
  const { S } = ctx; const d = D(S);
  const txnId = uuid();
  const live = d.items.filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name));
  if (!live.length && !move) { toast('Add the item first (e.g. Cotton fabric), then record its purchase', 'bad'); stockItemForm(ctx, null, (it) => setTimeout(() => purchaseForm(ctx, { itemId: it.id }), 250)); return; }
  const sups = {}; for (const m of d.moves.filter((x) => x.type === 'purchase' && x.supplier)) sups[C.supplierKey(m.supplier)] = { name: m.supplier, phone: m.supplierPhone };
  const lastRate = {}; for (const m of d.moves.filter((x) => x.type === 'purchase' && C.activeMove(x)).sort((a, b) => a.date.localeCompare(b.date))) lastRate[m.itemId] = m.ratePaise;
  const paidSoFar = move ? C.purchaseStatus(move, d.exps).paid : 0;
  modal({
    title: move ? `${t('edit')} · ${t('addPurchase')}` : `🚚 ${t('addPurchase')}`, wide: true,
    body: `<datalist id="supList">${Object.values(sups).map((s) => `<option value="${esc(s.name)}">`).join('')}</datalist><div class="form">
      ${field(t('item') + ' *', move ? `<input value="${esc(move.itemName)} (${esc(move.unit)})" disabled>` : `<div class="sel-add"><select name="itemId">${live.map((i) => opt(i.id, `${i.name} (${i.unit})`, itemId || live[0].id)).join('')}</select><button type="button" class="btn icon" data-newitem aria-label="${esc(t('newItem'))}" title="${esc(t('newItem'))}">${icon('plus')}</button></div>`, 'full')}
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${move?.date || today()}">`)}
      ${field(t('billRef'), `<input name="billRef" value="${esc(move?.billRef || '')}" placeholder="optional">`)}
      ${field(`${t('qty')} *`, `<input name="qty" inputmode="decimal" required value="${move ? move.qty : ''}" placeholder="0">`)}
      ${field(`${t('rate')} (₹ / unit) *`, `<input name="rate" inputmode="decimal" required value="${move ? fromPaise(move.ratePaise) : ''}" placeholder="0">`)}
      ${field(t('extraCharges') + ' (₹)', `<input name="extra" inputmode="decimal" value="${move?.extraPaise ? fromPaise(move.extraPaise) : ''}" placeholder="0">`)}
      <div class="field"></div>
      ${field(t('supplier'), `<input name="supplier" list="supList" autocomplete="off" value="${esc(move?.supplier || '')}" placeholder="e.g. Ramesh Textiles">`)}
      ${field(t('mobile'), `<input name="supplierPhone" inputmode="tel" maxlength="14" value="${esc(move?.supplierPhone || '')}">`)}
      ${move ? `<p class="hint full">Already paid to the supplier: <b>${money(paidSoFar)}</b>. To pay more, use <b>${t('paySupplier')}</b>.</p>` : `
      <div class="field"><label>${t('paidNow')} (₹)</label><input name="paid" inputmode="decimal" placeholder="0"><div class="quick-amts"><button type="button" class="btn sm" data-amt="full">✓ ${t('fullAmount')}</button><button type="button" class="btn sm" data-amt="none">${t('nothingNow')}</button></div></div>
      ${field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, 'Cash')).join('')}</select>`)}
      ${walletField('paidFrom', defaultWallet(S), 'pay')}`}
      ${field(t('notes'), `<input name="notes" value="${esc(move?.notes || '')}" placeholder="e.g. 60-inch width, lot no.">`, 'full')}
      <div class="bill-sum full" id="purSum" aria-live="polite"></div></div>`,
    submitLabel: t('save'),
    onOpen: (f) => {
      bindWallet(f);
      const total = () => {
        const q = Number(String(f.qty.value).replace(/,/g, '')); const r = toPaise(f.rate.value || 0); const x = toPaise(f.extra.value || 0) || 0;
        const amt = Number.isFinite(q) && q > 0 && Number.isFinite(r) ? Math.round(q * 1000) * r / 1000 : 0;
        const tot = Math.round(amt) + (Number.isFinite(x) ? x : 0);
        const paid = f.paid ? (toPaise(f.paid.value || 0) || 0) : paidSoFar; const due = tot - paid;
        f.querySelector('#purSum').innerHTML = `<div class="r big"><span>${t('purchaseAmount')}</span><b>${money(tot)}</b></div><div class="r"><span>${t('paidNow')}</span><b>${money(paid)}</b></div>
          <div class="r big ${due > 0 ? 'due' : 'ok'}"><span>${due > 0 ? `${t('stillDue')} → ${t('payableSuppliers').toLowerCase()}` : due < 0 ? '⚠️ More than the purchase' : '✅ ' + t('statusPaid')}</span><b>${money(Math.abs(due))}</b></div>`;
        return tot;
      };
      ['qty', 'rate', 'extra', 'paid'].forEach((n) => f[n]?.addEventListener('input', total));
      f.querySelectorAll('[data-amt]').forEach((b) => { b.onclick = () => { f.paid.value = b.dataset.amt === 'full' ? fromPaise(total()) : ''; total(); ctx.fx.select(); }; });
      f.itemId?.addEventListener('change', () => { if (!f.rate.value && lastRate[f.itemId.value]) { f.rate.value = fromPaise(lastRate[f.itemId.value]); total(); } });
      if (f.itemId && !f.rate.value && lastRate[f.itemId.value]) f.rate.value = fromPaise(lastRate[f.itemId.value]);
      f.supplier.addEventListener('change', () => { const s = sups[C.supplierKey(f.supplier.value)]; if (s && !f.supplierPhone.value && s.phone) f.supplierPhone.value = s.phone; });
      f.querySelector('[data-newitem]')?.addEventListener('click', () => stockItemForm(ctx, null, (it) => { f.itemId.insertAdjacentHTML('beforeend', opt(it.id, `${it.name} (${it.unit})`)); f.itemId.value = it.id; }));
      total();
    },
    onSubmit: async (f) => {
      const ratePaise = toPaise(f.rate.value); if (!Number.isFinite(ratePaise)) throw new Error('Enter a valid rate');
      const extraPaise = f.extra.value.trim() ? toPaise(f.extra.value) : 0; if (!Number.isFinite(extraPaise)) throw new Error('Enter valid extra charges');
      const base = { date: f.date.value, qty: String(f.qty.value).replace(/,/g, ''), ratePaise, extraPaise, supplier: f.supplier.value, supplierPhone: f.supplierPhone.value, billRef: f.billRef.value, notes: f.notes.value };
      if (move) { await S.repo.editPurchase(move.id, base); toast(`${move.itemName} purchase updated`, 'good'); return; }
      const paid = f.paid.value.trim() ? toPaise(f.paid.value) : 0; if (!Number.isFinite(paid) || paid < 0) throw new Error('Enter a valid amount paid');
      const m = await S.repo.addPurchase({ ...base, txnId, itemId: f.itemId.value, paid: paid ? { amountPaise: paid, mode: f.mode.value, paidFrom: f.paidFrom.value } : null });
      celebrate(); toast(`🚚 ${m.itemName} +${fmtQty(m.qty)} ${m.unit} · ${money(m.amountPaise)}`, 'money');
    },
  });
}

// ---------------------------------------------------------------- purchases tab
function purchasesTab(body, ctx, st, tools) {
  const { S } = ctx; const d = D(S);
  tools.innerHTML = `${rangeFields(st)}<div class="field"><label>${t('status')}</label><select data-f="status">${opt('', t('all'), st.status)}${opt('open', `${t('statusDue')} / ${t('statusPartial')}`, st.status)}${opt('paid', t('statusPaid'), st.status)}</select></div>
    ${searchBox('pSearch', `${t('item')} / ${t('supplier')}`)}<div class="spacer"></div><button class="btn primary" id="newPur">${icon('truck')} ${t('addPurchase')}</button>`;
  bindFilters(tools, st, ctx.rerender);
  tools.querySelector('#newPur').onclick = () => purchaseForm(ctx);
  const inR = (x) => x.date >= st.from && x.date <= st.to;
  const list = d.moves.filter((m) => C.activeMove(m) && m.type === 'purchase' && inR(m)).map((m) => ({ m, s: C.purchaseStatus(m, d.exps) }))
    .filter(({ s }) => !st.status || (st.status === 'paid' ? s.status === 'paid' : s.status !== 'paid'))
    .sort((a, b) => b.m.date.localeCompare(a.m.date) || (b.m.createdAt || '').localeCompare(a.m.createdAt || ''));
  const tot = list.reduce((s, x) => s + x.m.amountPaise, 0); const paid = list.reduce((s, x) => s + x.s.paid, 0);
  const sup = C.supplierDues(d.moves, d.exps);
  body.innerHTML = `<div class="kpis">${kpi(t('purchases'), money(tot), `${list.length} ${t('entriesWord')}`, 'accent', 'truck')}${kpi(t('paidNow'), money(paid), '', 'good', 'cash')}
      ${kpi(t('stillDue'), money(tot - paid), 'on these purchases', tot - paid ? 'warn' : '', 'clock')}${kpi(t('payableSuppliers'), money(sup.totalDue), 'all time', sup.totalDue ? 'bad' : 'good', 'users')}</div>
    ${list.length ? `<div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('pur')}</div><div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>${t('item')}</th><th class="hide-mobile">${t('supplier')}</th><th class="num">${t('amount')}</th><th class="num">${t('due')}</th><th></th></tr></thead><tbody>
    ${list.map(({ m, s }) => `<tr data-row="${esc(`${m.itemName} ${m.supplier} ${m.billRef}`.toLowerCase())}"><td>${m.date}</td>
      <td><button type="button" class="linkish" data-pview="${m.id}"><b>${esc(m.itemName)}</b></button><div class="small muted">${fmtQty(m.qty)} ${esc(m.unit)} × ${money(m.ratePaise)}${m.extraPaise ? ` + ${money(m.extraPaise)}` : ''}</div></td>
      <td class="hide-mobile">${esc(m.supplier || '—')}${m.billRef ? `<div class="small muted">${esc(m.billRef)}</div>` : ''}</td>
      <td class="num"><b>${money(m.amountPaise)}</b></td><td class="num">${s.due > 0 ? `<b style="color:var(--warn)">${money(s.due)}</b>` : ''}<div>${statusBadge(s.status)}</div></td>
      <td><div class="btn-row" style="flex-wrap:nowrap">${s.due > 0 ? `<button class="btn sm primary" data-pay="${m.id}">${t('paySupplier').split(' ')[0]}</button>` : ''}<button class="btn sm" data-pview="${m.id}" aria-label="${t('view')}" title="${t('view')}">${icon('receipt')}</button><button class="btn sm icon del" data-pdel="${m.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button></div></td></tr>`).join('')}
    </tbody></table></div><p class="hint" id="pNone" hidden>No purchases match your search.</p>` : emptyState('No purchases in this period', `<button class="btn primary" id="newPur2">${icon('truck')} ${t('addPurchase')}</button>`, 'truck')}`;
  body.querySelector('#newPur2')?.addEventListener('click', () => purchaseForm(ctx));
  liveSearch(tools.querySelector('#pSearch'), body, body.querySelector('#pNone'));
  const find = (id) => d.moves.find((m) => m.id === id);
  body.querySelectorAll('[data-pay]').forEach((b) => { b.onclick = () => payForm(ctx, { moveId: b.dataset.pay }); });
  body.querySelectorAll('[data-pview]').forEach((b) => { b.onclick = () => purchaseModal(ctx, b.dataset.pview); });
  body.querySelectorAll('[data-pdel]').forEach((b) => { b.onclick = () => deleteMoveFlow(ctx, find(b.dataset.pdel)); });
  bindCsv(body, 'pur', `purchases_${st.from}_${st.to}.csv`, ['Date', 'Item', 'Qty', 'Unit', 'Rate', 'Extra', 'Amount', 'Paid', 'Due', 'Supplier', 'Mobile', 'Bill ref', 'Notes'],
    () => list.map(({ m, s }) => [m.date, m.itemName, m.qty, m.unit, fromPaise(m.ratePaise), fromPaise(m.extraPaise || 0), fromPaise(m.amountPaise), fromPaise(s.paid), fromPaise(Math.max(0, s.due)), m.supplier, m.supplierPhone, m.billRef, m.notes]));
}

export function purchaseModal(ctx, moveId) {
  const { S } = ctx; const d = D(S);
  const m = d.moves.find((x) => x.id === moveId); if (!m || m.deleted) { toast('Purchase not found', 'bad'); return; }
  const s = C.purchaseStatus(m, d.exps);
  const dlg = modal({
    title: `🚚 ${m.itemName}`, wide: true,
    body: `<div class="bill-head"><div><h3>${esc(m.supplier || '—')}</h3><div class="small muted">${m.date}${m.billRef ? ` · ${esc(m.billRef)}` : ''}${m.supplierPhone ? ` · ${esc(m.supplierPhone)}` : ''}</div></div><div>${statusBadge(s.status)}</div></div>
      <div class="bill-sum"><div class="r"><span>${fmtQty(m.qty)} ${esc(m.unit)} × ${money(m.ratePaise)}</span><b>${money(m.amountPaise - (m.extraPaise || 0))}</b></div>${m.extraPaise ? `<div class="r"><span>${t('extraCharges')}</span><b>${money(m.extraPaise)}</b></div>` : ''}
        <div class="r big"><span>${t('purchaseAmount')}</span><b>${money(m.amountPaise)}</b></div><div class="r"><span>${t('paidNow')}</span><b>${money(s.paid)}</b></div>
        <div class="r big ${s.due > 0 ? 'due' : 'ok'}"><span>${s.due > 0 ? t('stillDue') : '✅ ' + t('statusPaid')}</span><b>${money(Math.max(0, s.due))}</b></div></div>
      ${m.notes ? `<p class="hint" style="margin-top:8px">${esc(m.notes)}</p>` : ''}
      <h3 style="margin:16px 0 6px">${t('paySupplier')}</h3>
      ${s.payments.length ? `<div class="mini-list">${s.payments.map((e) => `<div class="row"><span style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--bad-soft)">💸</span><div style="flex:1;min-width:0"><b>${money(e.amountPaise)}</b><div class="small muted">${e.date} · ${esc(e.mode)} ${walletBadge(e)}</div></div><button type="button" class="btn sm" data-rs="${e.id}" aria-label="${t('xdReceipt')}" title="${t('xdReceipt')}">${icon('receipt')}</button><button type="button" class="btn sm icon del" data-dele="${e.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button></div>`).join('')}</div>` : '<p class="muted small">Nothing paid yet.</p>'}
      <div class="btn-row" style="margin-top:16px">${s.due > 0 ? `<button type="button" class="btn primary" data-a="pay">💸 ${t('paySupplier')}</button>` : ''}${m.supplierPhone ? `<button type="button" class="btn" data-a="wa">💬 ${t('whatsapp')}</button>` : ''}
        <div class="spacer"></div><button type="button" class="btn" data-a="edit">${icon('edit')} ${t('edit')}</button><button type="button" class="btn danger" data-a="del">${icon('trash')} ${t('delete')}</button></div>`,
  });
  const go = (fn) => { dlg.close(); setTimeout(fn, 200); };
  dlg.el.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'pay') go(() => payForm(ctx, { moveId }));
    if (a === 'edit') go(() => purchaseForm(ctx, { move: m }));
    if (a === 'del') go(() => deleteMoveFlow(ctx, m));
    if (a === 'wa') openWhatsApp(m.supplierPhone, `Namaste ${m.supplier} 🙏\nPurchase ${m.billRef || ''} on ${m.date}: ${m.itemName} ${fmtQty(m.qty)} ${m.unit} = ${money(m.amountPaise)}\nPaid: ${money(s.paid)}${s.due > 0 ? `\nBalance: ${money(s.due)}` : ''}`);
  }; });
  dlg.el.querySelectorAll('[data-rs]').forEach((b) => { b.onclick = () => openReceipt(ctx, s.payments.find((x) => x.id === b.dataset.rs)); });
  dlg.el.querySelectorAll('[data-dele]').forEach((b) => { b.onclick = () => go(async () => {
    const e = s.payments.find((x) => x.id === b.dataset.dele);
    const reason = await confirmDelete(t('delete'), `Delete the ${money(e.amountPaise)} paid on ${e.date} to ${esc(m.supplier || 'the supplier')}? The purchase will show it as due again.`);
    if (reason !== null) { try { const g = await S.repo.deleteSupplierPayment(e.id, reason); undoToast(ctx, `${t('deletedMsg')} · ${money(e.amountPaise)}`, g); } catch (err) { toast(err.message, 'bad'); } }
  }); });
}

export function payForm(ctx, { moveId, supplier } = {}) {
  const { S } = ctx; const d = D(S);
  const txnId = uuid();
  let due = 0; let title = t('paySupplier'); let info = '';
  if (moveId) { const m = d.moves.find((x) => x.id === moveId); const s = C.purchaseStatus(m, d.exps); due = s.due; title = `${t('paySupplier')} · ${m.itemName}`; info = `<b>${esc(m.supplier || '')}</b> · ${t('purchaseAmount')} ${money(m.amountPaise)} · ${t('paidNow')} ${money(s.paid)}`; }
  else { const r = C.supplierDues(d.moves, d.exps).rows.find((x) => x.key === C.supplierKey(supplier)); due = r?.due || 0; title = `${t('paySupplier')} · ${r?.name || supplier}`; info = `${r?.dueBills.length || 0} purchase(s) due — the money settles the <b>oldest purchase first</b>.`; }
  modal({
    title,
    body: `<div class="banner">${info}<br>${t('stillDue')}: <b>${money(due)}</b></div><div class="form" style="margin-top:12px">
      ${field(t('amount') + ' (₹) *', `<input name="amount" inputmode="decimal" required value="${fromPaise(Math.max(0, due))}"><div class="quick-amts"><button type="button" class="btn sm" data-full>✓ ${t('fullAmount')} ${money(due)}</button></div>`)}
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${today()}">`)}
      ${field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, 'Cash')).join('')}</select>`)}
      <div class="field"></div>
      ${walletField('paidFrom', defaultWallet(S), 'pay')}
      ${field(t('notes'), '<input name="notes">', 'full')}</div>`,
    submitLabel: t('paySupplier'),
    onOpen: (f) => { bindWallet(f); f.querySelector('[data-full]').onclick = () => { f.amount.value = fromPaise(due); }; },
    onSubmit: async (f) => {
      const amountPaise = toPaise(f.amount.value); if (!Number.isFinite(amountPaise)) throw new Error('Enter a valid amount');
      const saved = await S.repo.paySupplier({ txnId, moveId, supplier, date: f.date.value, amountPaise, mode: f.mode.value, paidFrom: f.paidFrom.value, notes: f.notes.value });
      celebrate(); toast(`💸 ${money(amountPaise)} paid to supplier`, 'money', saved.length ? { action: t('xdReceipt'), onAction: () => openReceipt(ctx, saved[0]) } : {});
    },
  });
}

// ---------------------------------------------------------------- suppliers tab
function suppliersTab(body, ctx, st, tools) {
  const { S } = ctx; const d = D(S);
  tools.innerHTML = `${searchBox('sSearch', t('supplier'))}<div class="spacer"></div><button class="btn primary" id="newPur">${icon('truck')} ${t('addPurchase')}</button>`;
  tools.querySelector('#newPur').onclick = () => purchaseForm(ctx);
  const sd = C.supplierDues(d.moves, d.exps);
  body.innerHTML = `<div class="kpis">${kpi(t('payableSuppliers'), money(sd.totalDue), `${sd.rows.filter((r) => r.due > 0).length} of ${sd.rows.length} ${t('suppliers').toLowerCase()}`, sd.totalDue ? 'bad' : 'good', 'truck')}
      ${kpi(t('purchases'), money(sd.rows.reduce((s, r) => s + r.billed, 0)), 'all time', 'accent', 'box')}${kpi(t('paidNow'), money(sd.rows.reduce((s, r) => s + r.paid, 0)), 'all time', 'good', 'cash')}</div>
    ${sd.rows.length ? `<div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('sup')}</div><div class="table-wrap"><table><thead><tr><th>${t('supplier')}</th><th class="num hide-mobile">${t('purchases')}</th><th class="num hide-mobile">${t('total')}</th><th class="num hide-mobile">${t('paidNow')}</th><th class="num">${t('due')}</th><th></th></tr></thead><tbody>
    ${sd.rows.map((r, i) => `<tr data-row="${esc(`${r.name} ${r.phone}`.toLowerCase())}"><td><div class="person">${avatar(r.name, r.key)}<div style="min-width:0"><b>${esc(r.name)}</b><small>${esc(r.phone || '')}${r.phone ? ' · ' : ''}last ${r.lastDate}</small></div></div></td>
      <td class="num hide-mobile">${r.purchases}</td><td class="num hide-mobile">${money(r.billed)}</td><td class="num hide-mobile">${money(r.paid)}</td>
      <td class="num">${r.due > 0 ? `<b style="color:var(--bad)">${money(r.due)}</b>` : `<span class="badge good">${t('statusPaid')}</span>`}</td>
      <td><div class="btn-row" style="flex-wrap:nowrap">${r.due > 0 ? `<button class="btn sm primary" data-spay="${i}">${t('paySupplier').split(' ')[0]}</button>` : ''}<button class="btn sm" data-sstmt="${i}" aria-label="${t('statement')}" title="${t('statement')}">📄</button></div></td></tr>`).join('')}
    </tbody></table></div><p class="hint" id="sNone" hidden>No suppliers match your search.</p>` : emptyState('Suppliers appear here when you record a stock purchase', `<button class="btn primary" id="newPur2">${icon('truck')} ${t('addPurchase')}</button>`, 'truck')}`;
  body.querySelector('#newPur2')?.addEventListener('click', () => purchaseForm(ctx));
  liveSearch(tools.querySelector('#sSearch'), body, body.querySelector('#sNone'));
  body.querySelectorAll('[data-sstmt]').forEach((b) => { b.onclick = () => statementModal(ctx, { kind: 'supplier', name: sd.rows[+b.dataset.sstmt].name }); });
  body.querySelectorAll('[data-spay]').forEach((b) => { b.onclick = () => payForm(ctx, { supplier: sd.rows[+b.dataset.spay].name }); });
  bindCsv(body, 'sup', 'supplier_dues.csv', ['Supplier', 'Mobile', 'Purchases', 'Total', 'Paid', 'Due', 'Last purchase'], () => sd.rows.map((r) => [r.name, r.phone, r.purchases, fromPaise(r.billed), fromPaise(r.paid), fromPaise(r.due), r.lastDate]));
}

// ---------------------------------------------------------------- profit dashboard (bought vs sold)
function dashTab(body, ctx, st, tools) {
  const { S } = ctx; const d = D(S);
  tools.innerHTML = rangeFields(st) + `<div class="spacer"></div>${csvButton('dash')}`;
  bindFilters(tools, st, ctx.rerender);
  const sum = C.stockSummary(d.items, d.moves, d.sales, { from: st.from, to: st.to });
  const T = sum.totals;
  const ss = C.salesStats(d.sales, S.data.sale_receipts || [], { from: st.from, to: st.to });
  const exp = C.expenseStats(d.exps, { from: st.from, to: st.to });
  const net = ss.billed - exp.total;
  const active = sum.rows.filter((r) => r.purchasedValue || r.soldValue || r.usedQty);
  body.innerHTML = `
    <section class="profit-hero">
      <div class="ph-title">📊 ${t('profitDash')} <span>${st.from} → ${st.to}</span></div>
      <div class="ph-grid">
        <div><small>🛒 ${t('purchases')}</small><b>${money(T.purchasedValue)}</b></div>
        <div><small>🛍️ ${t('sales')} (stock items)</small><b>${money(T.soldValue)}</b></div>
        <div><small>📦 ${t('cogs')}</small><b>${money(T.cogs)}</b></div>
        <div class="hl"><small>💰 ${t('grossProfit')}</small><b>${money(T.grossProfit)}</b></div>
        <div><small>${t('marginPct')}</small><b>${pct(T.margin)}</b></div>
        <div><small>${t('markupPct')}</small><b>${pct(T.markup)}</b></div>
      </div>
      <p>${t('grossProfit')} = sales value − cost of the same goods (${t('avgCost').toLowerCase()} × qty sold). ${T.untrackedSales ? `Sales of items not kept in Inventory: <b>${money(T.untrackedSales)}</b>.` : ''}</p>
    </section>
    <div class="kpis">${kpi(t('stockValue'), money(T.stockValue), 'now, at average cost', 'accent', 'box')}${kpi(t('used'), money(T.usedValue), 'material value used', '', 'layers')}
      ${kpi(t('salesBilled'), money(ss.billed), `${ss.count} ${t('bills').toLowerCase()} (all items)`, 'good', 'bag')}${kpi('Business expenses paid', money(exp.total), 'salaries, supplier payments & bills', 'bad', 'receipt')}
      ${kpi(t('netProfit'), money(net), ss.billed ? `${pct((net / ss.billed) * 100)} of sales` : 'sales − business expenses', net >= 0 ? 'good' : 'bad', 'trend')}</div>
    ${active.length ? `<h3 style="margin:18px 0 10px">${t('vwItems')}</h3><div id="pdView"></div>
    <h3 style="margin:18px 0 8px">Item-wise: bought vs sold</h3>
    <div class="table-wrap"><table><thead><tr><th>${t('item')}</th><th class="num">Bought</th><th class="num">Sold</th><th class="num hide-mobile">${t('cogs')}</th><th class="num">${t('grossProfit')}</th><th class="num">Margin</th><th class="num hide-mobile">Markup</th><th class="num hide-mobile">${t('onHand')}</th></tr></thead><tbody>
    ${active.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.category)}</div></td>
      <td class="num">${r.purchasedQty ? `${qtyU(r.purchasedQty, r.unit)}<div class="small">${money(r.purchasedValue)}</div>` : '—'}</td>
      <td class="num">${r.soldQty ? `${qtyU(r.soldQty, r.unit)}<div class="small">${money(r.soldValue)}</div>` : '—'}</td>
      <td class="num hide-mobile">${!r.soldQty ? '—' : r.cogs === null ? '<span class="muted" title="no purchase cost yet">no cost</span>' : money(r.cogs)}</td>
      <td class="num">${!r.soldQty || r.grossProfit === null ? '—' : `<b style="color:${r.grossProfit >= 0 ? 'var(--good)' : 'var(--bad)'}">${money(r.grossProfit)}</b>`}</td>
      <td class="num">${pct(r.margin)}</td><td class="num hide-mobile">${pct(r.markup)}</td><td class="num hide-mobile">${qtyU(r.onHand, r.unit)}</td></tr>`).join('')}
    </tbody></table></div>
    <h3 style="margin:18px 0 8px">Category-wise</h3>
    <div class="chart-box" style="height:260px"><canvas id="dCats"></canvas></div>
    <div class="table-wrap"><table><thead><tr><th>${t('itemCategory')}</th><th class="num">${t('purchases')}</th><th class="num">${t('sales')}</th><th class="num">${t('grossProfit')}</th><th class="num">${t('stockValue')}</th></tr></thead><tbody>
    ${sum.byCategory.map((c) => `<tr><td><span class="cat-dot" style="background:${catColor(c.key)}"></span>${esc(c.key)} <span class="small muted">(${c.items})</span></td><td class="num">${money(c.purchasedValue)}</td><td class="num">${c.soldValue ? money(c.soldValue) : '—'}</td><td class="num">${c.soldValue ? money(c.grossProfit) : '—'}</td><td class="num">${money(c.stockValue)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="hint">${t('marginPct')} = profit ÷ sales. ${t('markupPct')} = profit ÷ cost. Items made in your own factory show profit once you enter a cost per unit when you add them as “${t('produced')}”. ${t('netProfit')} = all sale bills − all business expenses paid (salaries, supplier payments, bills) in this period.</p>`
    : emptyState('Record purchases and sales of stock items to see profit here', `<button class="btn primary" id="dPur">${icon('truck')} ${t('addPurchase')}</button>`, 'chart')}`;
  body.querySelector('#dPur')?.addEventListener('click', () => purchaseForm(ctx));
  bindCsv(tools, 'dash', `profit_${st.from}_${st.to}.csv`, ['Item', 'Category', 'Unit', 'Bought qty', 'Bought value', 'Sold qty', 'Sold value', 'COGS', 'Gross profit', 'Margin %', 'Markup %', 'In stock', 'Avg cost'],
    () => sum.rows.map((r) => [r.name, r.category, r.unit, r.purchasedQty, fromPaise(r.purchasedValue), r.soldQty, fromPaise(r.soldValue), r.cogs === null ? '' : fromPaise(r.cogs), r.grossProfit === null ? '' : fromPaise(r.grossProfit), r.margin === null ? '' : r.margin.toFixed(2), r.markup === null ? '' : r.markup.toFixed(2), r.onHand, r.avgCost === null ? '' : fromPaise(r.avgCost)]));
  if (!active.length) return;
  // the same items as cards, bar graph, line graph, pie or table: profit, sales or purchases
  const by = st.by || 'profit'; const F = { profit: 'grossProfit', sales: 'soldValue', buy: 'purchasedValue' }[by]; const inP = (x) => (!st.from || x >= st.from) && (!st.to || x <= st.to); const rowOf = Object.fromEntries(sum.rows.map((r) => [r.id, r])); const days = {};
  const lines = C.soldLines(d.sales).filter((l) => l.itemId && rowOf[l.itemId] && inP(l.date) && (by !== 'profit' || rowOf[l.itemId].avgCost !== null)); const buys = d.moves.filter((m) => C.activeMove(m) && m.type === 'purchase' && rowOf[m.itemId] && inP(m.date));
  const worth = (l) => (by === 'profit' ? l.net - Math.round(Number(l.stockQty ?? l.qty) * rowOf[l.itemId].avgCost) : l.net);
  if (by === 'buy') for (const m of buys) days[m.date] = (days[m.date] || 0) + (m.amountPaise || 0); else for (const l of lines) days[l.date] = (days[l.date] || 0) + worth(l);
  const rows = active.filter((r) => (by === 'profit' ? r.soldQty && r.grossProfit !== null : r[F])).map((r) => ({ id: r.id, name: r.name, value: r[F], icon: 'box', sub: by === 'profit' ? `${t('marginPct')} ${pct(r.margin)}` : qtyU(by === 'sales' ? r.soldQty : r.purchasedQty, r.unit).replace(/<[^>]*>/g, '') }));
  const ks = Object.keys(days); if (ks.length) days[ks.sort().at(-1)] += rows.reduce((s, r) => s + r.value, 0) - ks.reduce((s, k) => s + days[k], 0); // rounding to the paisa
  dataView(body.querySelector('#pdView'), { key: 'profit', head: t('item'), sort: true, rows, sets: [['profit', t('grossProfit')], ['sales', t('sales')], ['buy', t('purchases')]], set: by, onSet: (x) => { st.by = x; ctx.rerender(); }, series: seriesOf(days, st.from, st.to, today()), open: (id) => itemModal(ctx, id),
    openDay: (k) => { const A = by === 'buy' ? buys.filter((m) => m.date.startsWith(k)).map((m) => ({ id: m.id, name: rowOf[m.itemId].name, sub: `${dayName(m.date)}, ${m.supplier || ''}`, value: m.amountPaise || 0, icon: 'truck' })) : lines.filter((l) => l.date.startsWith(k)).map((l) => ({ id: l.saleId, name: l.name, sub: `${dayName(l.date)}, ${l.billNo}, ${l.customerName}`, value: worth(l) }));
      const w = modal({ title: dayName(k, true), body: listBody(A), foot: `<button type="button" class="btn" data-close>${esc(t('xdBack'))}</button>` }); w.el.classList.add('xd', 'xd-modal'); w.el.addEventListener('click', (e) => { const id = e.target.closest('[data-vl]')?.dataset.vl; if (id) { w.close(); setTimeout(() => (by === 'buy' ? purchaseModal : billModal)(ctx, id), 200); } }); } });
  const cats = sum.byCategory.filter((c) => c.stockValue > 0);
  if (cats.length) chart('dCats', { type: 'doughnut', data: { labels: cats.map((c) => c.key), datasets: [{ rupee: true, data: cats.map((c) => c.stockValue / 100), backgroundColor: cats.map((c) => catColor(c.key)) }] },
    options: { plugins: { title: { display: true, text: `${t('stockValue')} by category` }, legend: { position: 'bottom' } }, cutout: '62%' } });
}
