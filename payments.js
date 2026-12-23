import * as C from './calc.js';
import { toPaise, fromPaise, lineTotalPaise } from './money.js';
import { esc, uuid } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, chart, palette, askReason, avatar } from './dom.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, workerOptions, csvButton, bindCsv, kpi, today, nameOf, modeBadge, confirmDelete, undoToast, walletField, bindWallet, walletBadge, defaultWallet } from './common.js';
import { celebrate } from './tracker.js';
import { receiptModel, receiptCanvas, downloadReceipt, printReceipt, shareWhatsApp, shareNative } from './receipts.js';

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'payments', { tab: 'accounts', workerId: '', mode: '', ...monthRange() });
  v.innerHTML = tabs(st, [['accounts', t('accounts')], ['dash', `${t('payments')} ${t('dashboard')}`], ['history', t('history')], ['ledger', t('ledger')]]) +
    `<div class="card"><div class="toolbar" id="payTools"></div><div id="payBody"></div></div>`;
  bindTabs(v, st, ctx.rerender);
  ({ accounts, dash, history, ledger })[st.tab](v.querySelector('#payBody'), ctx, st, v.querySelector('#payTools'));
}
const addBtn = () => `<div class="spacer"></div><button class="btn primary" id="addPay">${icon('plus')} ${t('recordPayment')}</button>`;
const bindAdd = (root, ctx, workerId) => root.querySelector('#addPay')?.addEventListener('click', () => paymentForm(ctx, { workerId }));

/** Payment · Salary 2026-12 */
const salTag = (p) => (p.salaryMonth ? ` <span class="badge info">👷 ${t({ base: 'salMonthly', bonus: 'salBonus', deduction: 'salDeduct' }[p.salaryKind] || 'salary')} ${esc(p.salaryMonth)}</span>` : '');

function accounts(body, ctx, st, tools) {
  const { S } = ctx;
  tools.innerHTML = `<div class="field" style="flex:1 1 220px"><label>${t('search')}</label><input type="search" data-f="q" value="${esc(st.q || '')}"></div>${addBtn()}`;
  bindFilters(tools, st, ctx.rerender); bindAdd(tools, ctx);
  const q = (st.q || '').toLowerCase();
  const pp = C.pendingPayables(S.data.workers, S.data.production, S.data.payments);
  const rows = pp.rows.filter((r) => !q || `${r.worker.code} ${r.worker.name}`.toLowerCase().includes(q)).sort((a, b) => b.remaining - a.remaining);
  body.innerHTML = `<div class="kpis">${kpi(t('outstanding'), money(pp.payable), 'liability, not an expense', 'warn')}${kpi(t('receivable'), money(pp.receivable))}${kpi(t('totalEarned'), money(rows.reduce((s, r) => s + r.earned, 0)))}${kpi(t('netPaid'), money(rows.reduce((s, r) => s + r.netPaid, 0)))}</div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>${t('worker')}</th><th class="num">${t('totalEarned')}</th><th class="num hide-mobile">${t('paid')}</th><th class="num hide-mobile">${t('advances')}</th><th class="num">${t('remaining')}</th><th></th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><div class="person">${avatar(r.worker.name, r.worker.id)}<div style="min-width:0"><b>${esc(r.worker.name)}</b><small>${esc(r.worker.code)}${r.worker.active === false ? ' · inactive' : ''}</small></div></div></td><td class="num">${money(r.earned)}</td><td class="num hide-mobile">${money(r.paid)}</td><td class="num hide-mobile">${money(r.advances)}</td>
      <td class="num"><b style="color:${r.remaining > 0 ? 'var(--warn)' : r.remaining < 0 ? 'var(--info)' : 'inherit'}">${money(r.remaining)}</b></td>
      <td><div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm primary" data-pay="${r.worker.id}">${t('payment')}</button><button class="btn sm" data-led="${r.worker.id}" aria-label="${t('ledger')}">${icon('book')}</button></div></td></tr>`).join('')}</tbody></table></div>`
    : emptyState('No workers yet', '<a class="btn primary" href="#/workers">Add workers</a>')}`;
  body.querySelectorAll('[data-pay]').forEach((b) => b.onclick = () => paymentForm(ctx, { workerId: b.dataset.pay }));
  body.querySelectorAll('[data-led]').forEach((b) => b.onclick = () => { st.tab = 'ledger'; st.workerId = b.dataset.led; ctx.rerender(); });
}

function dash(body, ctx, st, tools) {
  const { S } = ctx;
  tools.innerHTML = rangeFields(st) + addBtn(); bindFilters(tools, st, ctx.rerender); bindAdd(tools, ctx);
  const list = S.data.payments.filter((p) => C.activePay(p) && p.type !== 'adjustment' && p.date >= st.from && p.date <= st.to);
  const by = (fn) => Object.entries(list.reduce((m, p) => { const k = fn(p); m[k] = (m[k] || 0) + p.amountPaise; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((s, p) => s + p.amountPaise, 0);
  const adv = list.filter((p) => p.type === 'advance').reduce((s, p) => s + p.amountPaise, 0);
  const reversed = S.data.payments.filter((p) => p.status === 'reversed' && p.date >= st.from && p.date <= st.to);
  const byMode = by((p) => p.mode); const byWorker = by((p) => p.workerId); const byDay = by((p) => p.date).sort((a, b) => a[0].localeCompare(b[0]));
  body.innerHTML = `<div class="kpis">${kpi(t('totalPaid'), money(total), `${list.length} payments`, 'accent')}${kpi(t('advances'), money(adv))}${kpi('Regular payments', money(total - adv))}${kpi(t('reversed'), reversed.length, money(reversed.reduce((s, p) => s + p.amountPaise, 0)), reversed.length ? 'bad' : '')}
    ${byMode.map(([m, a]) => kpi(m, money(a))).join('')}</div>
    ${list.length ? `<div class="grid two"><div class="chart-box"><canvas id="pdMode"></canvas></div><div class="chart-box"><canvas id="pdDay"></canvas></div></div>
    <h3 style="margin-top:16px">By worker</h3><div class="table-wrap"><table><tbody>${byWorker.map(([w, a]) => `<tr><td>${esc(nameOf(S, w))}</td><td class="num">${money(a)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('No payments in this range')}`;
  if (list.length) {
    chart('pdMode', { type: 'doughnut', data: { labels: byMode.map((x) => x[0]), datasets: [{ data: byMode.map((x) => x[1] / 100), backgroundColor: palette() }] } });
    chart('pdDay', { type: 'bar', data: { labels: byDay.map((x) => x[0].slice(5)), datasets: [{ label: 'Paid ₹', data: byDay.map((x) => x[1] / 100), backgroundColor: palette()[0] }] } });
  }
}

function history(body, ctx, st, tools) {
  const { S } = ctx;
  tools.innerHTML = rangeFields(st) + `<div class="field" style="flex:1 1 200px"><label>${t('worker')}</label><select data-f="workerId">${workerOptions(S.data.workers, st.workerId, { allLabel: t('all') })}</select></div>
    <div class="field"><label>${t('mode')}</label><select data-f="mode">${opt('', t('all'), st.mode)}${[...C.PAYMENT_MODES, 'Adjustment'].map((m) => opt(m, m, st.mode)).join('')}</select></div>${addBtn()}`;
  bindFilters(tools, st, ctx.rerender); bindAdd(tools, ctx, st.workerId);
  const list = S.data.payments.filter((p) => p.date >= st.from && p.date <= st.to && (!st.workerId || p.workerId === st.workerId) && (!st.mode || p.mode === st.mode))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  body.innerHTML = `<div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('ph')}</div>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>${t('receipt')}</th><th>${t('worker')}</th><th>${t('type')}</th><th>${t('mode')}</th><th class="num">${t('amount')}</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr class="${p.status === 'reversed' ? 'is-void' : ''}"><td>${p.date}</td><td class="small" style="font-family:var(--mono)">${esc(p.receiptNo)}</td><td>${esc(nameOf(S, p.workerId))}</td>
      <td>${t(p.type)}${salTag(p)}${p.forWork?.length ? `<div class="small muted">🧺 ${esc(p.forWork.map((l) => `${l.category} × ${l.qty}`).join(', '))}</div>` : ''}${p.status === 'reversed' ? ` <span class="badge bad" title="${esc(p.reversal?.reason)}">${t('reversed')}</span>` : ''}${p.history?.length ? ' <span class="badge warn">edited</span>' : ''}</td><td>${modeBadge(p.mode)}${p.type !== 'adjustment' ? ` ${walletBadge(p)}` : ''}</td><td class="num"><b>${money(p.amountPaise)}</b></td>
      <td><div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm" data-rcpt="${p.id}" aria-label="${t('receipt')}">${icon('receipt')}</button>${p.status !== 'reversed' ? `<button class="btn sm" data-editp="${p.id}" aria-label="${t('edit')}">${icon('edit')}</button><button class="btn sm danger" data-rev="${p.id}" aria-label="${t('reverse')}" title="${t('reverse')}">${icon('undo')}</button>` : ''}<button class="btn sm icon del" data-delpay="${p.id}" aria-label="${t('deletePayment')}" title="${t('deletePayment')}">${icon('trash')}</button></div></td></tr>`).join('')}
    </tbody></table></div>` : emptyState('No payments in this range')}`;
  bindRowActions(body, ctx);
  bindCsv(body, 'ph', `payments_${st.from}_${st.to}.csv`, ['Date', 'Receipt', 'Worker ID', 'Worker', 'Type', 'Mode', 'Amount', 'Status', 'Period from', 'Period to', 'Notes', 'Paid for (work)', 'Reversal reason', 'Txn ID', 'Paid from'],
    () => list.map((p) => [p.date, p.receiptNo, p.workerCode, p.workerName, p.type, p.mode, fromPaise(p.amountPaise), p.status, p.periodFrom, p.periodTo, p.notes, (p.forWork || []).map((l) => `${l.category} x ${l.qty} ${l.unit} @ ${fromPaise(l.ratePaise)}`).join('; '), p.reversal?.reason || '', p.txnId, p.type === 'adjustment' ? '' : p.paidFrom === 'owner' ? 'Owner funds' : 'Business']));
}

function bindRowActions(body, ctx) {
  const { S } = ctx; const find = (id) => S.data.payments.find((p) => p.id === id);
  body.querySelectorAll('[data-rcpt]').forEach((b) => b.onclick = () => receiptModal(ctx, find(b.dataset.rcpt)));
  body.querySelectorAll('[data-editp]').forEach((b) => b.onclick = () => editPaymentForm(ctx, find(b.dataset.editp)));
  body.querySelectorAll('[data-delpay]').forEach((b) => b.onclick = async () => {
    const p = find(b.dataset.delpay);
    const reason = await confirmDelete(t('deletePayment'), `Delete <b>${esc(p.receiptNo)}</b> — ${money(p.amountPaise)} to ${esc(p.workerName)} (${esc(p.mode)}, ${p.date})?<br><br>Its linked factory expense is deleted too, so totals stay correct. <b>Tip:</b> if the money was really paid and later returned, use <b>${t('reverse')}</b> instead — that keeps a record of both.`);
    if (reason === null) return;
    const g = await S.repo.deletePayment(p.id, reason);
    undoToast(ctx, `${t('deletedMsg')} · ${p.receiptNo}`, g);
  });
  body.querySelectorAll('[data-rev]').forEach((b) => b.onclick = async () => {
    const p = find(b.dataset.rev);
    const reason = await askReason(`${t('reverse')} ${p.receiptNo}`, `Reverses ${money(p.amountPaise)} to ${p.workerName}. The payment is kept (marked reversed) and its linked factory expense is reversed too. This cannot be undone — record a new payment if needed.`);
    if (!reason) return;
    try { await S.repo.reversePayment(p.id, reason); toast('Payment reversed', 'good'); } catch (e) { toast(e.message, 'bad'); }
  });
}

function ledger(body, ctx, st, tools) {
  const { S } = ctx;
  tools.innerHTML = `<div class="field" style="flex:1 1 260px"><label>${t('worker')}</label><select data-f="workerId">${opt('', t('selectWorker'))}${workerOptions(S.data.workers, st.workerId)}</select></div>${addBtn()}`;
  bindFilters(tools, st, ctx.rerender); bindAdd(tools, ctx, st.workerId);
  const w = S.workerMap[st.workerId];
  if (!w) { body.innerHTML = emptyState('Select a worker to see their full ledger'); return; }
  const s = C.workerSummary(w.id, S.data.production, S.data.payments);
  const rows = C.workerLedger(w.id, S.data.production, S.data.payments);
  body.innerHTML = `<div class="kpis">${kpi(t('totalEarned'), money(s.earned), s.adjustments ? `incl. adjustments ${money(s.adjustments)}` : '')}${kpi(t('paid'), money(s.paid))}${kpi(t('advances'), money(s.advances))}${kpi(t('remaining'), money(s.remaining), '', s.remaining > 0 ? 'warn' : 'good')}</div>
    <div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('led')}</div>
    ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>Particulars</th><th class="num">Earned (Cr)</th><th class="num">Paid (Dr)</th><th class="num">${t('balance')}</th><th></th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${r.date}</td><td>${r.kind === 'work' ? `${esc(r.ref.category)} · ${r.ref.qty} ${esc(r.ref.unit)} × ${money(r.ref.ratePaise)}` : `${t(r.kind)} · ${esc(r.ref.mode)}${salTag(r.ref)} <span class="small muted">${esc(r.ref.receiptNo)}</span>`}</td>
      <td class="num">${r.credit ? money(r.credit) : ''}</td><td class="num">${r.debit ? money(r.debit) : ''}</td><td class="num"><b>${money(r.balance)}</b></td>
      <td>${r.kind !== 'work' ? `<button class="btn sm" data-rcpt="${r.ref.id}" aria-label="${t('receipt')}">${icon('receipt')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : emptyState('No entries for this worker yet')}`;
  bindRowActions(body, ctx);
  bindCsv(body, 'led', `ledger_${w.code}.csv`, ['Date', 'Type', 'Details', 'Earned', 'Paid', 'Balance'], () => rows.map((r) => [r.date, r.kind, r.kind === 'work' ? `${r.ref.category} ${r.ref.qty} ${r.ref.unit} @ ${fromPaise(r.ref.ratePaise)}` : `${r.ref.mode} ${r.ref.receiptNo}`, fromPaise(r.credit), fromPaise(r.debit), fromPaise(r.balance)]));
}

export function paymentForm(ctx, { workerId = '' } = {}) {
  const { S } = ctx;
  const txnId = uuid(); // fixed for the life of this form → double taps / retries can never create two payments
  modal({
    title: t('recordPayment'), wide: true,
    body: `<div class="form">
      ${field(t('worker') + ' *', `<select name="workerId" required>${opt('', t('selectWorker'))}${workerOptions(S.data.workers, workerId)}</select>`, 'full')}
      <div class="full" id="sumBox"></div>
      ${field(t('type'), `<select name="type">${opt('payment', t('payment'))}${opt('advance', t('advance'))}${opt('adjustment', `${t('adjustment')} (bonus + / deduction −)`)}</select>`)}
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${today()}">`)}
      <div class="full" id="forWrap"><label class="lbl-strong">${t('payFor')}</label>
        <div class="seg2" role="radiogroup"><button type="button" data-for="other" class="on" role="radio" aria-checked="true">💵 ${t('payOther')}</button><button type="button" data-for="work" role="radio" aria-checked="false">🧺 ${t('payWork')}</button></div>
        <p class="hint" id="forHint" style="margin:6px 0 0"></p>
        <div id="workPick" hidden></div></div>
      ${field(t('amount') + ' (₹) *', `<input name="amount" inputmode="decimal" required><button type="button" class="btn sm" id="payFull" style="margin-top:6px">${t('payFullRemaining')}</button>`)}
      ${field(t('mode') + ' *', `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m)).join('')}</select>`)}
      ${walletField('paidFrom', defaultWallet(S), 'pay')}
      ${field(t('workPeriod') + ' — ' + t('from'), `<input type="date" name="periodFrom">`)}
      ${field(t('workPeriod') + ' — ' + t('to'), `<input type="date" name="periodTo" value="${today()}">`)}
      ${field(t('notes'), `<textarea name="notes" placeholder="${esc(t('payNotesPh'))}"></textarea>`, 'full')}
      <p class="hint full">Payments and advances automatically create ONE linked “${C.LABOUR_CATEGORY}” factory expense (cash basis). Adjustments are non-cash and only change the worker’s balance.</p>
    </div>`,
    onOpen: (f) => {
      f._for = 'other';
      const pick = f.querySelector('#workPick');
      const groups = () => (S.workerMap[f.workerId.value] ? C.workerWorkBalance(f.workerId.value, S.data.production, S.data.payments).filter((g) => g.due > 0 && g.ratePaise > 0) : []);
      const sumWork = () => {
        let tot = 0;
        pick.querySelectorAll('[data-g]').forEach((inp) => {
          const g = f._groups[+inp.dataset.g]; const q = Number(String(inp.value).replace(/,/g, ''));
          const amt = q > 0 ? lineTotalPaise(q, g.ratePaise) : 0; tot += amt;
          inp.closest('tr').querySelector('[data-amt]').textContent = amt ? money(amt) : '—';
          inp.closest('tr').classList.toggle('picked', q > 0);
          inp.classList.toggle('bad', q > g.dueQty + 0.0005);
        });
        f.amount.value = tot ? fromPaise(tot) : '';
        pick.querySelector('#wpTot').textContent = money(tot);
      };
      const drawPick = () => {
        f._groups = groups();
        if (!f._groups.length) { pick.innerHTML = `<p class="hint">${t('noUnpaidWork')}</p>`; return; }
        pick.innerHTML = `<div class="table-wrap"><table class="pick-table"><thead><tr><th>${t('workItem')}</th><th class="num">${t('unpaidQty')}</th><th class="num">${t('payingFor')}</th><th class="num">${t('amount')}</th></tr></thead><tbody>
          ${f._groups.map((g, i) => `<tr><td><b>${esc(g.category)}</b><div class="small muted">${t('done')} ${g.doneQty} ${esc(g.unit)} @ ${money(g.ratePaise)} · ${g.from}${g.to !== g.from ? ` → ${g.to}` : ''}</div></td>
            <td class="num"><button type="button" class="btn sm soft" data-all="${i}" title="${t('payAllOfThis')}">${g.dueQty} ${esc(g.unit)}</button></td>
            <td class="num"><input data-g="${i}" inputmode="decimal" placeholder="0" aria-label="${esc(g.category)} ${t('qty')}" class="qty-in"></td><td class="num" data-amt>—</td></tr>`).join('')}
          </tbody><tfoot><tr><td colspan="3">${t('total')}</td><td class="num"><b id="wpTot">₹0.00</b></td></tr></tfoot></table></div>`;
        pick.querySelectorAll('[data-g]').forEach((inp) => inp.addEventListener('input', sumWork));
        pick.querySelectorAll('[data-all]').forEach((b) => { b.onclick = () => { const g = f._groups[+b.dataset.all]; pick.querySelector(`[data-g="${b.dataset.all}"]`).value = g.dueQty; sumWork(); }; });
        sumWork();
      };
      const setFor = (k) => {
        f._for = k;
        f.querySelectorAll('[data-for]').forEach((b) => { const on = b.dataset.for === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
        pick.hidden = k !== 'work'; f.amount.readOnly = k === 'work'; f.amount.classList.toggle('readonly', k === 'work');
        f.querySelector('#payFull').hidden = k === 'work' || f.type.value !== 'payment';
        f.querySelector('#forHint').textContent = k === 'work' ? t('payWorkHint') : t('payOtherHint');
        if (k === 'work') drawPick(); else if (f.amount.readOnly === false && pick.querySelector('[data-g]')) { /* keep typed amount */ }
      };
      const showSum = () => {
        const w = S.workerMap[f.workerId.value]; const box = f.querySelector('#sumBox');
        if (!w) { box.innerHTML = ''; return; }
        const s = C.workerSummary(w.id, S.data.production, S.data.payments);
        const last = S.data.payments.filter((p) => p.workerId === w.id && C.activePay(p)).sort((a, b) => b.date.localeCompare(a.date))[0];
        if (last?.periodTo && !f.periodFrom.value) f.periodFrom.value = last.periodTo;
        box.innerHTML = `<div class="kpis" style="margin:0">${kpi(t('totalEarned'), money(s.earned))}${kpi(t('netPaid'), money(s.netPaid))}${kpi(t('remaining'), money(s.remaining), '', s.remaining > 0 ? 'warn' : 'good')}</div>`;
        f._remaining = s.remaining;
        if (f._for === 'work') drawPick();
      };
      const typeChange = () => {
        const adj = f.type.value === 'adjustment'; const pay = f.type.value === 'payment';
        f.mode.disabled = adj; f.querySelector('.wallet-field').hidden = adj;
        f.querySelector('#forWrap').hidden = !pay; if (!pay && f._for === 'work') { setFor('other'); f.amount.value = ''; }
        f.querySelector('#payFull').hidden = !pay || f._for === 'work'; f.amount.placeholder = adj ? 'e.g. 200 or -150' : '';
      };
      f.querySelectorAll('[data-for]').forEach((b) => { b.onclick = () => { if (b.dataset.for === 'other' && f._for === 'work') f.amount.value = ''; setFor(b.dataset.for); }; });
      f.workerId.addEventListener('change', showSum); f.type.addEventListener('change', typeChange);
      f.querySelector('#payFull').onclick = () => { if (f._remaining > 0) f.amount.value = fromPaise(f._remaining); else toast('Nothing pending for this worker'); };
      setFor('other'); showSum(); typeChange(); bindWallet(f);
    },
    onSubmit: async (f) => {
      if (f.periodFrom.value && f.periodTo.value && f.periodFrom.value > f.periodTo.value) throw new Error('Work period “from” is after “to”');
      let forWork = [];
      if (f.type.value === 'payment' && f._for === 'work') {
        forWork = [...f.querySelectorAll('#workPick [data-g]')].map((inp) => ({ g: f._groups[+inp.dataset.g], qty: Number(String(inp.value).replace(/,/g, '')) }))
          .filter((x) => x.qty > 0).map(({ g, qty }) => ({ category: g.category, unit: g.unit, ratePaise: g.ratePaise, qty }));
        if (!forWork.length) throw new Error(t('pickWorkFirst'));
      }
      const amountPaise = toPaise(f.amount.value);
      if (!Number.isFinite(amountPaise)) throw new Error('Enter a valid amount');
      const p = await S.repo.recordPayment({ txnId, workerId: f.workerId.value, type: f.type.value, date: f.date.value, amountPaise, mode: f.mode.value, paidFrom: f.paidFrom.value, periodFrom: f.periodFrom.value, periodTo: f.periodTo.value, notes: f.notes.value, forWork });
      celebrate(); toast(`${t(p.type)} saved · ${p.receiptNo}`, 'money');
      setTimeout(() => receiptModal(ctx, p), 50);
    },
  });
}

function editPaymentForm(ctx, p) {
  const { S } = ctx;
  modal({
    title: `${t('edit')} · ${p.receiptNo}`,
    body: `<div class="banner warn">Edits are audited and the linked factory expense is updated to match — never duplicated.</div>${p.forWork?.length ? `<p class="hint">${t('editForWorkHint')}</p>` : ''}<div class="form">
      ${field(t('date'), `<input type="date" name="date" value="${p.date}">`)}
      ${field(t('amount') + ' (₹)', `<input name="amount" inputmode="decimal" value="${fromPaise(p.amountPaise)}">`)}
      ${p.type !== 'adjustment' ? field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, p.mode)).join('')}</select>`) + walletField('paidFrom', p.paidFrom === 'owner' ? 'owner' : 'factory', 'pay') : ''}
      ${field(t('workPeriod') + ' — ' + t('from'), `<input type="date" name="periodFrom" value="${p.periodFrom || ''}">`)}
      ${field(t('workPeriod') + ' — ' + t('to'), `<input type="date" name="periodTo" value="${p.periodTo || ''}">`)}
      ${field(t('notes'), `<textarea name="notes">${esc(p.notes)}</textarea>`, 'full')}
      ${field(t('reason') + ' *', `<input name="reason" required minlength="3">`, 'full')}</div>`,
    onOpen: (f) => bindWallet(f),
    onSubmit: async (f) => {
      const amountPaise = toPaise(f.amount.value); if (!Number.isFinite(amountPaise)) throw new Error('Enter a valid amount');
      await S.repo.editPayment(p.id, { date: f.date.value, amountPaise, mode: f.mode ? f.mode.value : p.mode, paidFrom: f.paidFrom ? f.paidFrom.value : p.paidFrom, periodFrom: f.periodFrom.value, periodTo: f.periodTo.value, notes: f.notes.value }, f.reason.value.trim());
      toast('Payment updated', 'good');
    },
  });
}

export async function receiptModal(ctx, p) {
  const { S } = ctx;
  const m = receiptModel(p, S.workerMap[p.workerId], S.settings, { production: S.data.production });
  const md = modal({
    title: `${t('receipt')} · ${p.receiptNo}`,
    body: `<div style="text-align:center"><img class="receipt-preview" id="rcImg" alt="Receipt preview" style="width:100%;max-width:420px"></div>`,
    foot: `<button type="button" class="btn" data-a="pdf">${icon('download')} ${t('downloadPdf')}</button><button type="button" class="btn" data-a="png">${icon('download')} PNG</button><button type="button" class="btn" data-a="jpg">JPG</button>
      <button type="button" class="btn" data-a="print">${icon('print')} ${t('print')}</button><button type="button" class="btn accent" data-a="wa">${t('whatsapp')}</button><button type="button" class="btn primary" data-a="share">${icon('share')} ${t('shareBtn')}</button>`,
  });
  const c = await receiptCanvas(m, 1.5); md.el.querySelector('#rcImg').src = c.toDataURL('image/png');
  md.el.querySelector('.modal-foot').addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    try {
      if (a === 'pdf' || a === 'png' || a === 'jpg') await downloadReceipt(m, a);
      if (a === 'print') await printReceipt(m);
      if (a === 'wa') { await downloadReceipt(m, 'png'); shareWhatsApp(m); }
      if (a === 'share') await shareNative(m, 'pdf');
    } catch (err) { toast(err.message, 'bad'); }
  });
}
