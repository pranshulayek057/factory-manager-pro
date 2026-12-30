import * as C from './calc.js';
import { toPaise, fromPaise } from './money.js';
import { esc } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState } from './dom.js';
import { itemForm } from './lists.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, csvButton, bindCsv, kpi, today, modeBadge, confirmDelete, undoToast, walletField, bindWallet, walletBadge, defaultWallet, walletOn } from './common.js';
import { purchaseModal } from './inventory.js';
import { expDash, openReceipt } from './expdash.js';

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'expenses', { tab: 'dash', category: '', mode: '', wallet: '', ...monthRange() });
  if (!walletOn()) st.wallet = '';
  const cats = [...new Set([...S.settings.factoryExpenseCategories, ...S.data.expenses_factory.filter(C.activeExp).map((e) => e.category)])];
  const TABS = [['dash', t('dashboard')], ['list', t('list')]];
  if (st.tab === 'dash') { v.innerHTML = `${tabs(st, TABS)}<div id="xdash"></div>`; bindTabs(v, st, ctx.rerender); expDash(v.querySelector('#xdash'), ctx, 'business'); return; }
  v.innerHTML = tabs(st, TABS) + `<div class="card"><div class="toolbar">${rangeFields(st)}
    <div class="field"><label>${t('category')}</label><select data-f="category">${opt('', t('all'), st.category)}${cats.map((c) => opt(c, c, st.category)).join('')}</select></div>
    <div class="field"><label>${t('mode')}</label><select data-f="mode">${opt('', t('all'), st.mode)}${C.PAYMENT_MODES.map((m) => opt(m, m, st.mode)).join('')}</select></div>
    ${walletOn() ? `<div class="field"><label>${t('paidFrom')}</label><select data-f="wallet">${opt('', t('all'), st.wallet)}${opt('owner', '👤 ' + t('myPocket'), st.wallet)}${opt('factory', '🏭 ' + t('factoryCash'), st.wallet)}</select></div>` : ''}
    <div class="spacer"></div><button class="btn primary" id="addE">${icon('plus')} ${t('addExpense')}</button></div><div id="eBody"></div></div>`;
  bindTabs(v, st, ctx.rerender); bindFilters(v, st, ctx.rerender);
  v.querySelector('#addE').onclick = () => expenseForm(ctx);
  const opts = { from: st.from, to: st.to, category: st.category || undefined, mode: st.mode || undefined };
  const src = st.wallet ? S.data.expenses_factory.filter((e) => (st.wallet === 'owner') === C.isOwner(e)) : S.data.expenses_factory;
  const stats = C.expenseStats(src, opts);
  const pocket = C.expenseStats(S.data.expenses_factory.filter(C.isOwner), opts).total;
  const body = v.querySelector('#eBody');
  const labour = stats.byCategory.find((c) => c.key === C.LABOUR_CATEGORY)?.total || 0;
  body.innerHTML = `<div class="kpis">${kpi(t('cashBasis'), money(stats.total), `${stats.count} entries`, 'accent')}${kpi(`👷 ${t('salKpi')}`, money(labour), t('salAuto'))}${kpi('Other expenses', money(stats.total - labour))}${walletOn() ? kpi('👤 ' + t('fromMyPocket'), money(st.wallet === 'factory' ? 0 : pocket), '', 'warn', 'pocket') : ''}
    ${stats.byMode.slice(0, 4).map((m) => kpi(m.key, money(m.total))).join('')}</div><div id="eInner"></div>`;
  const inner = body.querySelector('#eInner');
  const all = src.filter((e) => e.date >= st.from && e.date <= st.to && (!opts.category || e.category === opts.category) && (!opts.mode || e.mode === opts.mode))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  inner.innerHTML = `<div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('fe')}</div>${all.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>${t('category')}</th><th>${t('vendor')}</th><th>${t('mode')}</th><th class="num">${t('amount')}</th><th></th></tr></thead><tbody>
    ${all.map((e) => { const off = !C.activeExp(e); return `<tr class="${off ? 'is-void' : ''}"><td>${e.date}</td><td>${esc(e.category)}${e.linkedPaymentId ? ` <span class="badge info" title="${t('linked')}">linked</span>` : ''}${e.linkedPurchaseId ? ` <span class="badge warn" title="${t('linked')}">🚚 ${esc(e.itemName || 'stock')}</span>` : ''}${off ? ` <span class="badge bad">${esc(e.status)}</span>` : ''}</td>
      <td>${esc(e.vendor || e.workerName || '')}<div class="small muted">${esc(e.notes)}</div></td><td>${modeBadge(e.mode)} ${walletBadge(e)}</td><td class="num"><b>${money(e.amountPaise)}</b></td>
      <td><div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm" data-xr="${e.id}" aria-label="${t('xdReceipt')}" title="${t('xdReceipt')}">${icon('receipt')}</button>${!off && !e.linkedPaymentId && !e.linkedPurchaseId ? `<button class="btn sm" data-edit="${e.id}" aria-label="${t('edit')}">${icon('edit')}</button><button class="btn sm icon del" data-dele="${e.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button>` : e.linkedPaymentId && !off ? `<a class="btn sm" href="${S.data.payments.find((p) => p.id === e.linkedPaymentId)?.salaryMonth ? '#/salary' : '#/payments'}" title="Change via the payment" aria-label="${t('payments')}">${icon('wallet')}</a>` : e.linkedPurchaseId && !off ? `<button class="btn sm" data-pur="${e.linkedPurchaseId}" title="Change in Inventory">${icon('truck')}</button>` : ''}</div></td></tr>`; }).join('')}
    </tbody><tfoot><tr><td colspan="4">${t('total')} (active)</td><td class="num">${money(stats.total)}</td><td></td></tr></tfoot></table></div>` : emptyState('No expenses in this range')}`;
  inner.querySelectorAll('[data-xr]').forEach((b) => { b.onclick = () => openReceipt(ctx, all.find((x) => x.id === b.dataset.xr)); });
  inner.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => expenseForm(ctx, S.data.expenses_factory.find((e) => e.id === b.dataset.edit)));
  inner.querySelectorAll('[data-pur]').forEach((b) => b.onclick = () => purchaseModal(ctx, b.dataset.pur));
  inner.querySelectorAll('[data-dele]').forEach((b) => b.onclick = async () => {
    const e = all.find((x) => x.id === b.dataset.dele);
    const reason = await confirmDelete(t('delete'), `Delete <b>${esc(e.category)}</b> — ${money(e.amountPaise)} (${esc(e.mode)}, ${e.date})?`);
    if (reason === null) return;
    try { const g = await S.repo.deleteFactoryExpense(e.id, reason); undoToast(ctx, `${t('deletedMsg')} · ${money(e.amountPaise)}`, g); } catch (err) { toast(err.message, 'bad'); }
  });
  bindCsv(inner, 'fe', `factory_expenses_${st.from}_${st.to}.csv`, ['Date', 'Category', 'Vendor/Worker', 'Mode', 'Paid from', 'Amount', 'Status', 'Linked payment', 'Notes'], () => all.map((e) => [e.date, e.category, e.vendor || e.workerName, e.mode, C.isOwner(e) ? 'Owner funds' : 'Business', fromPaise(e.amountPaise), e.status, e.linkedPaymentId || '', e.notes]));
}

export function expenseForm(ctx, e = null, cat = '') {
  const { S } = ctx;
  modal({
    title: e ? `${t('edit')} · ${t('factoryExpenses')}` : t('addExpense'),
    body: `<div class="form">
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${e?.date || today()}">`)}
      ${field(t('category') + ' *', `<div class="sel-add"><select name="category">${S.settings.factoryExpenseCategories.filter((c) => c !== C.LABOUR_CATEGORY).map((c) => opt(c, c, e?.category || cat)).join('')}</select><button type="button" class="btn icon soft" data-newcat aria-label="${t('newCategory')}" title="${t('newCategory')}">${icon('plus')}</button></div>`)}
      ${field(t('amount') + ' (₹) *', `<input name="amount" inputmode="decimal" required value="${e ? fromPaise(e.amountPaise) : ''}">`)}
      ${field(t('mode') + ' *', `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, e?.mode)).join('')}</select>`)}
      ${walletField('paidFrom', e ? (e.paidFrom === 'owner' ? 'owner' : 'factory') : defaultWallet(S), 'pay')}
      ${field(t('vendor'), `<input name="vendor" value="${esc(e?.vendor || '')}">`, 'full')}
      ${field(t('notes'), `<textarea name="notes">${esc(e?.notes || '')}</textarea>`, 'full')}
      <p class="hint full">Salary and worker payments are added here automatically from the Salary and Payments screens. Please do not enter them again.</p></div>`,
    onOpen: (f) => { bindWallet(f); f.querySelector('[data-newcat]').onclick = () => itemForm(ctx, 'fcats', null, (name) => { f.category.insertAdjacentHTML('beforeend', opt(name, name)); f.category.value = name; }); },
    onSubmit: async (f) => {
      const amountPaise = toPaise(f.amount.value); if (!Number.isFinite(amountPaise)) throw new Error('Enter a valid amount');
      const saved = await S.repo.saveFactoryExpense({ id: e?.id, date: f.date.value, category: f.category.value, amountPaise, mode: f.mode.value, paidFrom: f.paidFrom.value, vendor: f.vendor.value, notes: f.notes.value });
      toast('Expense saved', 'good', e ? {} : { action: t('xdReceipt'), onAction: () => openReceipt(ctx, saved) });
    },
  });
}
