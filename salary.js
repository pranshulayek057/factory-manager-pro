// Salary: one screen per month. Shows what each worker earned, what was already given and what is left,
// records the salary payment (which adds itself to Factory Expenses) and makes the salary slip as PDF, PNG or JPG.
import * as C from './calc.js';
import { toPaise, fromPaise } from './money.js';
import { esc, isoMonth, uuid, addDays } from './util.js';
import { t, getLang, statusLabel } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, avatar } from './dom.js';
import { money, ui, bindFilters, monthRange, csvButton, bindCsv, kpi, today, walletField, bindWallet, defaultWallet } from './common.js';
import { slipModel, slipCanvas, downloadSlip, downloadAllSlips, printSlip, slipWhatsApp, shareSlip } from './slip.js';
import { celebrate } from './tracker.js';

export const monthLabel = (ym) => new Date(`${ym}-01T00:00`).toLocaleDateString(getLang() === 'hi' ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' });
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return isoMonth(new Date(y, m - 1 + n, 1)); };
const inactive = (w) => w.active === false;

function rowsFor(S, ym) {
  const end = monthRange(ym).to;
  return S.data.workers.map((w) => ({ w, s: C.salaryMonth(w, ym, S.data, { now: isoMonth() }) }))
    .filter(({ w, s }) => s.touched || (!inactive(w) && (!w.joiningDate || w.joiningDate <= end)))
    .sort((a, b) => b.s.balance - a.s.balance || a.w.code.localeCompare(b.w.code));
}
const statusOf = (s) => (s.balance <= 0 ? (s.gross || s.given ? 'paid' : 'none') : s.given ? 'part' : 'due');
const badge = (k) => (k === 'none' ? `<span class="badge">${t('salNoWork')}</span>` : `<span class="badge ${k === 'paid' ? 'good' : k === 'part' ? 'warn' : 'bad'}">${t({ paid: 'salPaid', part: 'salPart', due: 'salDue' }[k])}</span>`);

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'salary', { month: isoMonth(), q: '' });
  if (!/^\d{4}-\d{2}$/.test(st.month || '')) st.month = isoMonth();
  const ym = st.month; const all = rowsFor(S, ym);
  const q = (st.q || '').toLowerCase();
  const rows = all.filter(({ w }) => !q || `${w.code} ${w.name}`.toLowerCase().includes(q));
  const sum = (fn) => all.reduce((a, r) => a + fn(r.s), 0);
  const ids = new Set(all.flatMap(({ s }) => s.payments.map((p) => p.id)));
  const inExp = S.data.expenses_factory.filter((e) => e.linkedPaymentId && ids.has(e.linkedPaymentId) && C.activeExp(e)).reduce((a, e) => a + e.amountPaise, 0);
  const withWork = all.filter(({ s }) => statusOf(s) !== 'none');
  const prev = shift(ym, -1); const missed = S.data.workers.filter((w) => C.pendingSalary(w, prev, S.data.payments, isoMonth()) > 0);
  v.innerHTML = `<div class="card">
    <div class="toolbar">
      <div class="field sal-mf"><label>${t('month')}</label><div class="sal-month"><button type="button" class="btn icon" data-mv="-1" aria-label="${t('salPrevMonth')}">‹</button><input type="month" data-f="month" value="${ym}" max="${isoMonth()}" aria-label="${t('month')}"><button type="button" class="btn icon" data-mv="1" aria-label="${t('salNextMonth')}" ${ym >= isoMonth() ? 'disabled' : ''}>›</button></div></div>
      <div class="field" style="flex:1 1 200px"><label>${t('search')}</label><input type="search" data-f="q" value="${esc(st.q)}"></div>
      <div class="spacer"></div><div class="btn-row">${csvButton('sal')}<button class="btn" id="allSlips" type="button" ${withWork.length ? '' : 'disabled'}>${icon('download')} ${t('salAllSlips')}</button></div>
    </div>
    ${missed.length && ym === isoMonth() ? `<div class="banner warn">${esc(t('salMissed').replace('{n}', missed.length).replace('{m}', monthLabel(prev)))} <button type="button" class="btn sm" id="goPrev">${esc(monthLabel(prev))}</button></div>` : ''}
    <div class="kpis">${kpi(t('salNet'), money(sum((s) => s.net)), `${withWork.length} ${t('workers').toLowerCase()}`, 'accent')}${kpi(t('salGiven'), money(sum((s) => s.given)), `${t('advances')}: ${money(sum((s) => s.advances))}`, 'good')}${kpi(t('salLeft'), money(all.reduce((a, r) => a + Math.max(0, r.s.balance), 0)), `${all.filter((r) => r.s.balance > 0).length} ${t('workers').toLowerCase()}`, 'warn')}${kpi('🏭 ' + t('salInExp'), money(inExp), t('salAuto'), 'info', 'receipt')}</div>
    ${rows.length ? `<div class="table-wrap sal-table"><table><thead><tr><th>${t('worker')}</th><th class="num hide-mobile">${t('salDays')}</th><th class="num hide-mobile">${t('salNet')}</th><th class="num hide-mobile">${t('salGiven')}</th><th class="num">${t('salLeft')}</th><th class="hide-mobile">${t('status')}</th><th></th></tr></thead><tbody>
    ${rows.map(({ w, s }) => { const k = statusOf(s); return `<tr><td><div class="person">${avatar(w.name, w.id)}<div style="min-width:0"><b>${esc(w.name)}</b><small>${esc(w.code)}${inactive(w) ? ` · ${t('inactive')}` : ''}</small><span class="only-mobile">${badge(k)}</span></div></div></td>
      <td class="num hide-mobile">${s.att.marked ? s.att.present : '—'}</td><td class="num hide-mobile">${money(s.net)}${s.pending ? `<div class="small muted">${t('salNotAdded')}</div>` : ''}</td><td class="num hide-mobile">${money(s.given)}</td>
      <td class="num"><b style="color:${s.balance > 0 ? 'var(--warn)' : s.balance < 0 ? 'var(--info)' : 'inherit'}">${money(s.balance)}</b>${s.balance < 0 ? `<div class="small muted">${t('advance')}</div>` : ''}</td><td class="hide-mobile">${badge(k)}</td>
      <td><div class="btn-row sal-act"><button type="button" class="btn sm primary" data-pay="${w.id}">${t('salPay')}</button><button type="button" class="btn sm" data-slip="${w.id}">${icon('receipt')} ${t('salSlipShort')}</button></div></td></tr>`; }).join('')}</tbody></table></div>
      <p class="hint">${t('salHint')} <a href="#/payments" id="toHist">${t('payments')} → ${t('history')}</a></p>` : emptyState(S.data.workers.length ? t('salNoMatch') : t('salNoWorkers'), S.data.workers.length ? '' : `<a class="btn primary" href="#/workers">${t('addWorker')}</a>`)}
  </div>`;
  bindFilters(v, st, ctx.rerender);
  v.querySelectorAll('[data-mv]').forEach((b) => { b.onclick = () => { st.month = shift(ym, +b.dataset.mv); ctx.rerender(); }; });
  const gp = v.querySelector('#goPrev'); if (gp) gp.onclick = () => { st.month = prev; ctx.rerender(); };
  const th = v.querySelector('#toHist'); if (th) th.onclick = () => { S.ui.payments = { ...(S.ui.payments || { workerId: '', mode: '', ...monthRange() }), tab: 'history' }; };
  v.querySelectorAll('[data-pay]').forEach((b) => { b.onclick = () => payForm(ctx, S.workerMap[b.dataset.pay], ym); });
  v.querySelectorAll('[data-slip]').forEach((b) => { b.onclick = () => slipModal(ctx, S.workerMap[b.dataset.slip], ym); });
  v.querySelector('#allSlips').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await downloadAllSlips(withWork.map(({ w, s }) => slipModel(w, ym, s, S.settings, monthLabel(ym))), ym); toast(t('salAllDone').replace('{n}', withWork.length), 'good'); } catch (err) { toast(err.message, 'bad'); } finally { b.disabled = false; }
  };
  bindCsv(v, 'sal', `salary_${ym}.csv`, ['Month', 'Worker ID', 'Worker', 'Present days', 'Earnings', 'Deductions', 'Net salary', 'Previous balance', 'Advance', 'Paid', 'Left to pay'],
    () => rows.map(({ w, s }) => [ym, w.code, w.name, s.att.present, fromPaise(s.gross), fromPaise(s.deductions), fromPaise(s.net), fromPaise(s.opening), fromPaise(s.advances), fromPaise(s.paid), fromPaise(s.balance)]));
}

function payForm(ctx, w, ym) {
  const { S } = ctx; if (!w) return;
  const s = C.salaryMonth(w, ym, S.data, { now: isoMonth() });
  const range = monthRange(ym); const txnId = uuid(); // one id per open form: a double tap can never pay twice
  const base = s.pending; const showBase = !s.baseAdded && (w.monthlySalaryPaise > 0);
  const line = (k, val, cls = '') => `<div class="sal-line ${cls}"><span>${k}</span><b>${val}</b></div>`;
  const att = S.settings.attendanceStatuses.filter((x) => s.att.counts[x.code]).map((x) => `${esc(statusLabel(x))} ${s.att.counts[x.code]}`).join(' · ');
  const off = (s.att.counts.A || 0) + (s.att.counts.H || 0) * 0.5;
  modal({
    title: `${t('salPay')} · ${w.name}`, submitLabel: t('salSave'),
    body: `<div class="sal-box"><h3>${esc(monthLabel(ym))}</h3>
        ${s.opening ? line(s.opening > 0 ? t('salPrevDue') : t('salPrevAdv'), money(s.opening)) : ''}
        ${s.work.map((x) => line(`${esc(x.category)} <small>${x.qty} ${esc(x.unit)} × ${money(x.ratePaise)}</small>`, money(x.amount))).join('')}
        ${s.base ? line(t('salMonthly'), money(s.base)) : ''}${s.bonus ? line(t('salBonus'), money(s.bonus)) : ''}${s.deductions ? line(t('salDeduct'), `− ${money(s.deductions)}`) : ''}
        ${s.advances ? line(t('salAdvGiven'), `− ${money(s.advances)}`) : ''}${s.paid ? line(t('salPaidAlready'), `− ${money(s.paid)}`) : ''}
        ${att ? `<p class="hint" style="margin:8px 0 0">📅 ${t('attendance')}: ${att}</p>` : ''}
        ${line(t('salToPay'), '<span id="slNet"></span>', 'tot')}</div>
      <div class="form">
      ${showBase ? field(`${t('salMonthly')} (₹)`, `<input name="base" inputmode="decimal" value="${fromPaise(base)}">${off > 0 ? `<button type="button" class="btn sm" id="cutAbs" style="margin-top:6px">${esc(t('salCutAbsent').replace('{n}', off))}</button>` : ''}`, 'full') : ''}
      ${field(`${t('salBonus')} (₹)`, '<input name="bonus" inputmode="decimal" placeholder="0">')}
      ${field(t('salWhyB'), `<input name="whyb" maxlength="60" placeholder="${esc(t('salWhyPh'))}" autocomplete="off">`)}
      ${field(`${t('salDeduct')} (₹)`, '<input name="cut" inputmode="decimal" placeholder="0">')}
      ${field(t('salWhyC'), '<input name="whyc" maxlength="60" autocomplete="off">')}
      ${field(`${t('salPayNow')} (₹)`, '<input name="amount" inputmode="decimal">')}
      ${field(t('mode'), `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m)).join('')}</select>`)}
      ${field(t('salPayDate'), `<input type="date" name="date" required min="${range.from}" max="${addDays(today(), 1)}" value="${today()}">`)}
      ${walletField('paidFrom', defaultWallet(S), 'pay')}
      <p class="hint full" id="slNote"></p></div>`,
    onOpen: (f) => {
      bindWallet(f); let own = false;
      const val = (n) => { const x = f[n] ? toPaise(f[n].value) : 0; return Number.isFinite(x) ? x : 0; };
      const calc = () => {
        const net = s.balance - s.pending + (showBase ? val('base') : 0) + val('bonus') - val('cut');
        f.querySelector('#slNet').textContent = money(net);
        if (!own) f.amount.value = net > 0 ? fromPaise(net) : '0';
        const pay = val('amount');
        f.querySelector('#slNote').textContent = pay > Math.max(0, net) ? t('salExtra').replace('{a}', money(pay - Math.max(0, net))) : pay > 0 ? `🏭 ${t('salAutoNote').replace('{a}', money(pay))}` : t('salNoPayNote');
      };
      f.amount.addEventListener('input', () => { own = true; });
      f.addEventListener('input', calc);
      const cb = f.querySelector('#cutAbs');
      if (cb) cb.onclick = () => { const days = Number(range.to.slice(8)); f.cut.value = fromPaise(Math.round((val('base') * off) / days)); if (!f.whyc.value) f.whyc.value = `${t('absent')}: ${off}`; f.cut.dispatchEvent(new Event('input', { bubbles: true })); };
      calc();
    },
    onSubmit: async (f) => {
      const get = (n) => { const x = f[n] ? toPaise(f[n].value) : 0; if (!Number.isFinite(x) || x < 0) throw new Error(t('salBadAmount')); return x; };
      const amountPaise = get('amount');
      await S.repo.paySalary({ txnId, workerId: w.id, month: ym, basePaise: showBase ? get('base') : 0, bonusPaise: get('bonus'), deductionPaise: get('cut'), bonusWhy: f.whyb.value.trim(), cutWhy: f.whyc.value.trim(), amountPaise, mode: f.mode.value, date: f.date.value, paidFrom: f.paidFrom.value });
      if (amountPaise) celebrate();
      toast(amountPaise ? t('salSaved').replace('{a}', money(amountPaise)) : 'Saved', amountPaise ? 'money' : 'good');
      await ctx.reload(); setTimeout(() => slipModal(ctx, S.workerMap[w.id] || w, ym), 230);
    },
  });
}

export async function slipModal(ctx, w, ym) {
  const { S } = ctx; if (!w) return;
  const m = slipModel(w, ym, C.salaryMonth(w, ym, S.data, { now: isoMonth() }), S.settings, monthLabel(ym));
  const md = modal({
    title: `${t('salSlip')} · ${w.name}`,
    body: `<div style="text-align:center"><img class="receipt-preview" id="slImg" alt="${esc(t('salSlip'))}" style="width:100%;max-width:460px"></div>`,
    foot: `<button type="button" class="btn" data-a="pdf">${icon('download')} PDF</button><button type="button" class="btn" data-a="png">${icon('download')} PNG</button><button type="button" class="btn" data-a="jpg">${icon('download')} JPG</button>
      <button type="button" class="btn" data-a="print">${icon('print')} ${t('print')}</button><button type="button" class="btn accent" data-a="wa">${t('whatsapp')}</button><button type="button" class="btn primary" data-a="share">${icon('share')} ${t('shareBtn')}</button>`,
  });
  md.el.querySelector('#slImg').src = (await slipCanvas(m, 1.6)).toDataURL('image/png');
  let busy = false;
  md.el.querySelector('.modal-foot').addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a || busy) return; busy = true;
    try {
      if (a === 'pdf' || a === 'png' || a === 'jpg') await downloadSlip(m, a);
      if (a === 'print') await printSlip(m);
      if (a === 'wa') { await downloadSlip(m, 'png'); slipWhatsApp(m); toast(t('salWaNote')); }
      if (a === 'share') await shareSlip(m);
    } catch (err) { toast(err.message, 'bad'); } finally { busy = false; }
  });
}
