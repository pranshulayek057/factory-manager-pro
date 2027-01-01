// Dues (बकाया): everything still to be received or paid — customers, workers, suppliers — with the
// date, what it was for, how much was paid and how much is left. Plus shareable account statements.
import * as C from './calc.js';
import { esc } from './util.js';
import { t } from './i18n.js';
import { modal, toast, icon, emptyState, avatar, download, ensureJsPdf } from './dom.js';
import { money, ui, tabs, bindTabs, today } from './common.js';
import { receiveForm, billModal } from './sales.js';
import { entryList, timeIf } from './entries.js';
import { openReceipt } from './expdash.js';
import { paymentForm } from './payments.js';
import { payForm } from './inventory.js';
import { statementPdf, statementWhatsappText, openWhatsApp } from './receipts.js';
import { statementPaper, paperWindow, paperStyle, downloadPaper, sharePaper } from './paper.js';

const KIND = () => ({ customer: ['🧑‍💼', t('customer')], worker: ['👷', t('workerKind')], supplier: ['🚚', t('supplier')], advance: ['↩️', t('advanceKind')] });
const ageCls = (a) => (a > 30 ? 'old' : a > 7 ? 'mid' : 'new');
const ageTxt = (a) => (a === 0 ? t('todayWord') : `${a} ${t('daysWord')}`);

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'dues', { tab: 'receive', kind: '' });
  const D = C.allDues(S.data, { asOf: today() });
  const T = D.totals;
  const list = (st.tab === 'receive' ? D.receive : D.pay).filter((p) => !st.kind || p.kind === st.kind);
  const kinds = st.tab === 'receive' ? [['', t('all')], ['customer', `🧑‍💼 ${t('customers')}`], ['advance', `↩️ ${t('advanceKind')}`]] : [['', t('all')], ['worker', `👷 ${t('workersWord')}`], ['supplier', `🚚 ${t('suppliers')}`]];
  const oldest = [...D.receive, ...D.pay].reduce((m, p) => Math.max(m, p.maxAge || 0), 0);
  v.innerHTML = `
    <div class="dues-hero">
      <button type="button" class="dh-card recv ${st.tab === 'receive' ? 'on' : ''}" data-side="receive"><small>💰 ${t('duesReceive')}</small><b>${money(T.receive)}</b>
        <span>🧑‍💼 ${money(T.customers)}${T.advances ? ` · ↩️ ${money(T.advances)}` : ''}</span></button>
      <button type="button" class="dh-card pay ${st.tab === 'pay' ? 'on' : ''}" data-side="pay"><small>💸 ${t('duesPay')}</small><b>${money(T.pay)}</b>
        <span>👷 ${money(T.workers)} · 🚚 ${money(T.suppliers)}</span></button>
      <div class="dh-card net"><small>⚖️ ${t('netPosition')}</small><b style="color:${T.net >= 0 ? 'var(--good)' : 'var(--bad)'}">${T.net < 0 ? '− ' : ''}${money(Math.abs(T.net))}</b><span>${t('oldestDue')}: ${oldest} ${t('daysWord')}</span></div>
    </div>
    <div class="card">
      <div class="toolbar"><div class="dues-chips">${kinds.map(([k, l]) => `<button type="button" class="chip ${st.kind === k ? 'on' : ''}" data-kind="${k}">${esc(l)}</button>`).join('')}</div>
        <div class="field" style="flex:1 1 200px"><label>${t('search')}</label><input type="search" id="dSearch" placeholder="${esc(t('nameWord'))}…" autocomplete="off"></div></div>
      <p class="hint" style="margin:0 0 12px">${st.tab === 'receive' ? 'Money other people still have to give you.' : 'Money you still have to give — salaries for work done, and suppliers.'} Oldest dues are on top of each person; <span class="age-pill old">30+ days</span> <span class="age-pill mid">8–30 days</span> <span class="age-pill new">this week</span></p>
      <div class="dues-list">${list.length ? list.map((p, i) => personCard(p, i, st.tab)).join('') : emptyState(st.tab === 'receive' ? 'Nobody owes you anything right now 🎉' : 'You have no pending payments 🎉', '', 'check')}</div>
      <p class="hint" id="dNone" hidden>No one matches your search.</p>
    </div>`;
  v.querySelectorAll('[data-side]').forEach((b) => { b.onclick = () => { st.tab = b.dataset.side; st.kind = ''; ctx.rerender(); }; });
  v.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => { st.kind = b.dataset.kind; ctx.rerender(); }; });
  const search = v.querySelector('#dSearch');
  search.addEventListener('input', () => { const q = search.value.trim().toLowerCase(); let n = 0; v.querySelectorAll('.due-person').forEach((c) => { const ok = !q || c.dataset.row.includes(q); c.hidden = !ok; if (ok) n++; }); v.querySelector('#dNone').hidden = n > 0 || !list.length; });
  const byKey = Object.fromEntries(list.map((p) => [p.key, p]));
  v.querySelectorAll('[data-act]').forEach((b) => { b.onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    const p = byKey[b.dataset.key]; const a = b.dataset.act;
    if (a === 'settle') {
      if (p.kind === 'customer') receiveForm(ctx, { customer: p.name });
      else if (p.kind === 'worker') paymentForm(ctx, { workerId: p.id });
      else if (p.kind === 'supplier') payForm(ctx, { supplier: p.name });
    }
    if (a === 'stmt') statementModal(ctx, p.kind === 'customer' ? { kind: 'customer', name: p.name } : p.kind === 'supplier' ? { kind: 'supplier', name: p.name } : { kind: 'worker', workerId: p.id });
    if (a === 'remind') openWhatsApp(p.phone, reminderText(S, p));
  }; });
  // money that came in from customers and went out to suppliers: last 5 days and month by month
  const box = document.createElement('div'); box.className = 'el-box'; v.append(box); const sup = C.expenseLedger(S.data, { kind: 'business' }).list.filter((x) => x.source === 'purchase');
  entryList(box, S, { key: 'dues', title: t('elDuesT'), open: (id) => { const [k, rid] = [id.slice(0, 1), id.slice(2)]; if (k === 'r') { const r = (S.data.sale_receipts || []).find((x) => x.id === rid); if (r) billModal(ctx, r.saleId); } else { const x = sup.find((y) => y.id === rid); if (x) openReceipt(ctx, x.ref, 'purchase'); } },
    rows: [...(S.data.sale_receipts || []).filter(C.activeRcpt).map((r) => ({ id: `r:${r.id}`, date: r.date, at: r.createdAt || '', time: timeIf(r.createdAt, r.date), title: r.customerName, sub: `${t('received')} · ${r.billNo}`, note: r.notes, amount: r.amountPaise, dir: 'in', icon: 'cash', tags: [[r.mode, '', t('mode')], r.into === 'owner' ? [t('myPocket'), 'own', t('receivedInto')] : null] })),
      ...sup.map((x) => ({ id: `p:${x.id}`, date: x.date, at: `${x.ref.createdAt || ''}`, time: timeIf(x.ref.createdAt, x.date), title: x.party || x.ref.itemName || '—', sub: t('elPaidSup'), note: [x.ref.itemName, x.notes].filter(Boolean).join(' · '), amount: x.amount, dir: 'out', icon: 'truck', tags: [[x.mode, '', t('mode')], x.wallet === 'owner' ? [t('myPocket'), 'own', t('paidFrom')] : null] }))] });
}

function personCard(p, i, side) {
  const [emo, label] = KIND()[p.kind];
  return `<details class="due-person age-${ageCls(p.maxAge)}" ${i < 3 ? 'open' : ''} data-row="${esc(`${p.name} ${p.code || ''} ${p.phone || ''}`.toLowerCase())}">
    <summary><span class="dp-av">${avatar(p.name, p.key)}</span>
      <span class="dp-main"><b>${esc(p.name)}</b><small><span class="badge">${emo} ${esc(label)}</span>${p.code ? ` ${esc(p.code)}` : ''}${p.phone ? ` · ${esc(p.phone)}` : ''} · ${p.items.length} ${t('itemsDue')} · ${t('since')} ${esc(p.oldest || '—')}</small></span>
      <span class="dp-amt ${side}"><b>${money(p.total)}</b><span class="age-pill ${ageCls(p.maxAge)}">${ageTxt(p.maxAge)}</span></span></summary>
    <div class="dp-body">
      <div class="table-wrap"><table class="due-table"><thead><tr><th>${t('date')}</th><th>${t('forWhat')}</th><th class="num hide-mobile">${t('amount')}</th><th class="num hide-mobile">${t('paidWord')}</th><th class="num">${t('due')}</th></tr></thead><tbody>
      ${p.items.map((it) => `<tr><td><b>${esc(it.date || '—')}</b><div><span class="age-pill ${ageCls(it.age)}">${ageTxt(it.age)}</span></div></td>
        <td>${it.refNo ? `<b>${esc(it.refNo)}</b> · ` : ''}${esc(it.desc)}<div class="small muted show-mobile">${money(it.amount)} · ${t('paidWord')} ${money(it.paid)}</div></td>
        <td class="num hide-mobile">${money(it.amount)}</td><td class="num hide-mobile">${money(it.paid)}</td><td class="num"><b class="due-amt">${money(it.due)}</b></td></tr>`).join('')}
      </tbody></table></div>
      <div class="btn-row" style="margin-top:10px">
        ${p.kind !== 'advance' ? `<button type="button" class="btn sm primary" data-act="settle" data-key="${esc(p.key)}">${p.kind === 'customer' ? '💰 ' + t('receivePayment') : p.kind === 'worker' ? '💸 ' + t('recordPayment') : '💸 ' + t('paySupplier')}</button>` : `<a class="btn sm" href="#/payments">${icon('wallet')} ${t('payments')}</a>`}
        <button type="button" class="btn sm" data-act="stmt" data-key="${esc(p.key)}">📄 ${t('statement')}</button>
        ${p.phone ? `<button type="button" class="btn sm" data-act="remind" data-key="${esc(p.key)}">💬 ${t('whatsapp')}</button>` : ''}
      </div>
    </div></details>`;
}

function reminderText(S, p) {
  const f = S.settings.factoryName || 'us';
  const lines = p.items.slice(0, 15).map((i) => `• ${i.date}${i.refNo ? ' ' + i.refNo : ''} — ${i.desc}: ${money(i.due)}${i.paid ? ` (paid ${money(i.paid)} of ${money(i.amount)})` : ''}`);
  if (p.kind === 'customer' || p.kind === 'advance') return [`Namaste ${p.name} 🙏`, `A friendly reminder from *${f}* about the pending amount:`, '', ...lines, '', `*Total due: ${money(p.total)}*`, 'Thank you!'].join('\n');
  return [`Namaste ${p.name} 🙏`, `From *${f}* — your pending amount:`, '', ...lines, '', `*Total: ${money(p.total)}*`, 'We will clear it soon. Thank you!'].join('\n');
}

// ---------------------------------------------------------------- statements
/** Builds the statement model for { kind: 'customer'|'supplier', name } or { kind: 'worker', workerId }. */
export function statementModel(S, who) {
  const s = S.settings; const d = S.data; const asOf = today();
  const base = { factory: s.factoryName || 'My Factory', address: s.factoryAddress || '', phone: s.factoryPhone || '', logo: s.logo || '', asOf };
  const D = C.allDues(d, { asOf });
  if (who.kind === 'customer') {
    const st = C.customerStatement(who.name, d.sales || [], d.sale_receipts || []);
    const p = D.receive.find((x) => x.kind === 'customer' && x.key === `c:${C.customerKey(who.name)}`);
    const last = (d.sales || []).filter((x) => C.activeSale(x) && C.customerKey(x.customerName) === C.customerKey(who.name)).sort((a, b) => b.date.localeCompare(a.date))[0];
    return { ...base, title: 'Customer account statement', party: last?.customerName || who.name, partyPhone: p?.phone || last?.customerPhone || '', partyLabel: 'Customer',
      rows: st.rows, cols: ['Bill amount', 'Paid'], totals: { billed: st.billed, paid: st.paid, balance: st.balance },
      balanceLabel: st.balance > 0 ? 'Balance due from you' : st.balance < 0 ? 'Paid in advance' : 'All settled', dueItems: p?.items || [] };
  }
  if (who.kind === 'supplier') {
    const st = C.supplierStatement(who.name, d.stock_moves || [], d.expenses_factory || []);
    const p = D.pay.find((x) => x.kind === 'supplier' && x.key === `s:${C.supplierKey(who.name)}`);
    return { ...base, title: 'Supplier account statement', party: p?.name || who.name, partyPhone: p?.phone || '', partyLabel: 'Supplier',
      rows: st.rows, cols: ['Purchased', 'Paid'], totals: { billed: st.billed, paid: st.paid, balance: st.balance },
      balanceLabel: st.balance > 0 ? 'Balance we owe you' : 'All settled', dueItems: p?.items || [] };
  }
  const w = (d.workers || []).find((x) => x.id === who.workerId) || {};
  const st = C.workerStatement(who.workerId, d.production || [], d.payments || []);
  const r = C.workerDueItems(who.workerId, d.production || [], d.payments || [], { asOf });
  return { ...base, title: 'Worker account statement', party: `${w.name || ''}${w.code ? ` (${w.code})` : ''}`, partyPhone: w.mobile || w.phone || '', partyLabel: 'Worker',
    rows: st.rows, cols: ['Work earned', 'Paid'], totals: { billed: st.billed, paid: st.paid, balance: st.balance },
    balanceLabel: st.balance > 0 ? 'Balance due to you' : st.balance < 0 ? 'Advance to recover' : 'All settled', dueItems: r.items.map((i) => ({ ...i, refNo: '' })) };
}

export function statementModal(ctx, who) {
  const { S } = ctx;
  const m = statementModel(S, who);
  if (!m.rows.length) { toast('No entries for this person yet'); return; }
  const paper = statementPaper(S, m); const long = m.rows.length + m.dueItems.length > 60; // a very long account keeps the plain table PDF, with every entry
  const pdf = async (share) => {
    const st = paperStyle(S.settings); const text = statementWhatsappText(m); if (!long) { await (share ? sharePaper(paper, st, text) : downloadPaper(paper, st, 'pdf')); return; }
    await ensureJsPdf(); const blob = statementPdf(m).output('blob'); const data = { files: [new File([blob], `${paper.file}.pdf`, { type: 'application/pdf' })], title: m.title, text };
    if (share && navigator.canShare?.(data)) { try { await navigator.share(data); } catch (e) { if (e.name !== 'AbortError') throw e; } } else { download(`${paper.file}.pdf`, blob); if (share) toast(t('salNoShare')); }
  };
  const dlg = modal({
    title: `📄 ${t('statement')} · ${m.party}`, wide: true,
    body: `<div class="stmt-sum">
        <div><small>${esc(m.cols[0])}</small><b>${money(m.totals.billed)}</b></div><div><small>${esc(m.cols[1])}</small><b>${money(m.totals.paid)}</b></div>
        <div class="${m.totals.balance > 0 ? 'due' : 'ok'}"><small>${esc(m.balanceLabel)}</small><b>${money(Math.abs(m.totals.balance))}</b></div></div>
      ${m.dueItems.length ? `<h3 style="margin:14px 0 6px">⏳ ${t('pendingItems')}</h3><div class="table-wrap"><table class="due-table"><thead><tr><th>${t('date')}</th><th>${t('forWhat')}</th><th class="num">${t('paidWord')}</th><th class="num">${t('due')}</th></tr></thead><tbody>
        ${m.dueItems.map((it) => `<tr><td><b>${esc(it.date || '—')}</b><div><span class="age-pill ${ageCls(it.age)}">${ageTxt(it.age)}</span></div></td><td>${it.refNo ? `<b>${esc(it.refNo)}</b> · ` : ''}${esc(it.desc)}</td><td class="num">${money(it.paid)} <span class="small muted">/ ${money(it.amount)}</span></td><td class="num"><b class="due-amt">${money(it.due)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
      <h3 style="margin:14px 0 6px">📒 ${t('allEntries')}</h3>
      <div class="table-wrap" style="max-height:340px;overflow:auto"><table><thead><tr><th>${t('date')}</th><th>Details</th><th class="num">${esc(m.cols[0])}</th><th class="num">${esc(m.cols[1])}</th><th class="num">Balance</th></tr></thead><tbody>
        ${m.rows.slice().reverse().map((r) => `<tr><td>${esc(r.date)}</td><td class="small">${esc(r.desc)}</td><td class="num">${r.debit ? money(r.debit) : ''}</td><td class="num" style="color:var(--good)">${r.credit ? money(r.credit) : ''}</td><td class="num"><b>${money(r.balance)}</b></td></tr>`).join('')}</tbody></table></div>
      <div class="btn-row" style="margin-top:14px">${m.partyPhone ? `<button type="button" class="btn primary" data-a="wa">💬 ${t('whatsapp')}</button>` : ''}<button type="button" class="btn" data-a="paper">${icon('print')} ${t('ppOpen')}</button><button type="button" class="btn" data-a="share">${icon('share')} ${t('shareBtn')}</button>
        <button type="button" class="btn" data-a="pdf">${icon('download')} PDF</button><button type="button" class="btn" data-a="png">${icon('download')} Image</button></div>
      <p class="hint">Share the PDF or image on WhatsApp so the person sees every date, item, payment and the balance.</p>`,
  });
  dlg.el.querySelectorAll('[data-a]').forEach((b) => { b.onclick = async () => {
    try {
      if (b.dataset.a === 'wa') openWhatsApp(m.partyPhone, statementWhatsappText(m));
      if (b.dataset.a === 'share') await pdf(true);
      if (b.dataset.a === 'pdf') await pdf(false);
      if (b.dataset.a === 'png') await downloadPaper(paper, paperStyle(S.settings), 'png');
      if (b.dataset.a === 'paper') paperWindow(ctx, { paper, title: `${t('statement')} · ${m.party}`, text: statementWhatsappText(m), mobile: m.partyPhone });
    } catch (e) { toast(e.message, 'bad'); }
  }; });
}
