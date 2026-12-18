// Home-page expense tracker: add a factory or personal expense in two taps.
import * as C from './calc.js';
import { toPaise } from './money.js';
import { esc, isoDate, isoMonth, localDateTime, weekStart, addDays } from './util.js';
import { t } from './i18n.js';
import { icon, toast, emptyState, chart } from './dom.js';
import { money, monthRange, defaultWallet, walletOn } from './common.js';

import { catColor, CAT_COLORS as COLORS } from './dom.js';
import { itemForm, arrangeList } from './lists.js';
export { catColor };
const MODE_LABEL = { Cash: 'Cash', UPI: 'UPI', 'Debit Card': 'Debit card', 'Credit Card': 'Credit card', 'Bank Transfer': 'Bank', Other: 'Other' };

export function trackerHtml(S) {
  const st = (S.ui.tracker ||= { kind: 'factory', cat: '', mode: 'Cash', wallet: defaultWallet(S) });
  if (!st.wallet) st.wallet = defaultWallet(S);
  const cats = st.kind === 'factory' ? S.settings.factoryExpenseCategories.filter((c) => c !== C.LABOUR_CATEGORY) : S.settings.personalExpenseCategories;
  if (!cats.includes(st.cat)) st.cat = cats[0] || '';
  const list = st.kind === 'factory' ? S.data.expenses_factory : S.data.expenses_personal;
  const td = isoDate();
  const sumToday = C.expenseStats(list, { from: td, to: td }).total;
  const sumWeek = C.expenseStats(list, { from: weekStart(td), to: td }).total;
  const month = C.expenseStats(list, monthRange(isoMonth()));
  const top = month.byCategory.slice(0, 5); const max = Math.max(1, ...top.map((x) => x.total));
  const latest = list.filter(C.activeExp).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 5);
  return `<div class="grid wide-left" style="margin-bottom:18px">
    <section class="card tracker" id="tracker">
      <div class="card-head"><h2>${icon('wallet').replace('<svg', '<svg width="20" height="20" style="vertical-align:-4px;margin-right:6px"')}${t('expenseTracker')}</h2>
        <div class="seg-kind" role="tablist"><button type="button" role="tab" data-kind="factory" class="${st.kind === 'factory' ? 'on' : ''}" aria-selected="${st.kind === 'factory'}">${t('factory')}</button><button type="button" role="tab" data-kind="personal" class="${st.kind === 'personal' ? 'on' : ''}" aria-selected="${st.kind === 'personal'}">${t('personalShort')}</button></div></div>
      <form id="trkForm" novalidate autocomplete="off">
        <label class="amount-in"><span aria-hidden="true">₹</span><input id="trkAmount" name="amount" inputmode="decimal" placeholder="0" aria-label="${esc(t('amount'))}"></label>
        <div class="field"><label>${t('category')}</label><div class="pills scroll" id="trkCats">${cats.map((c) => `<button type="button" class="pill-btn ${st.cat === c ? 'on' : ''}" data-cat="${esc(c)}" style="--c:${catColor(c)}"><span class="dot"></span>${esc(c)}</button>`).join('')}<button type="button" class="pill-btn add-pill" data-newcat>${icon('plus').replace('<svg', '<svg width="16" height="16"')} ${t('newCategory')}</button><button type="button" class="pill-btn add-pill" data-ordercats>↕ ${t('adjustOrder')}</button><button type="button" class="pill-btn add-pill" data-editcats>${icon('edit').replace('<svg', '<svg width="16" height="16"')} ${t('editList')}</button></div></div>
        <div class="field" style="margin-top:12px"><label>${t('mode')}</label><div class="pills" id="trkModes">${C.PAYMENT_MODES.map((m) => `<button type="button" class="pill-btn ${st.mode === m ? 'on' : ''}" data-mode="${esc(m)}">${esc(MODE_LABEL[m])}</button>`).join('')}</div></div>
        ${st.kind === 'factory' && walletOn() ? `<div class="field" style="margin-top:12px"><label>${t('paidFrom')}</label><div class="pills wallet-pills" id="trkWallet"><button type="button" class="pill-btn ${st.wallet === 'owner' ? 'on' : ''}" data-wallet="owner">👤 ${t('myPocket')}</button><button type="button" class="pill-btn ${st.wallet === 'factory' ? 'on' : ''}" data-wallet="factory">🏭 ${t('factoryCash')}</button></div></div>` : ''}
        <div class="row2"><input name="note" placeholder="${esc(t('noteOptional'))}" aria-label="${esc(t('noteOptional'))}"><button class="btn primary" type="submit">${icon('check')} ${t('saveExpense')}</button></div>
        <p class="err" id="trkErr" role="alert"></p>
      </form>
      <div class="tracker-sum"><div><small>${t('today')}</small><b>${money(sumToday)}</b></div><div><small>${t('week')}</small><b>${money(sumWeek)}</b></div><div><small>${t('thisMonth')}</small><b>${money(month.total)}</b></div></div>
      <div class="chart-box" style="height:150px;margin-top:14px"><canvas id="trk7" aria-label="Last 7 days spending"></canvas></div>
    </section>
    <section class="card"><div class="card-head"><h2>${t('whereMoney')}</h2><a class="btn sm soft" href="#/${st.kind === 'factory' ? 'expenses' : 'personal'}">${t('viewAll')}</a></div>
      ${top.length ? `<div class="cat-bars">${top.map((x) => `<div class="cb" style="--c:${catColor(x.key)}"><span>${esc(x.key)}</span><b class="num">${money(x.total)}</b><div class="bar"><i style="width:${Math.round((x.total / max) * 100)}%;background:${catColor(x.key)}"></i></div></div>`).join('')}</div>` : emptyState('No expenses this month yet', '', 'wallet')}
      ${latest.length ? `<h3 style="margin:18px 0 6px">${t('lastExpenses')}</h3><div class="mini-list">${latest.map((e) => `<div class="row"><span class="avatar" style="background:${catColor(e.category)};width:32px;height:32px">${icon(st.kind === 'factory' ? 'receipt' : 'user').replace('<svg', '<svg width="16" height="16"')}</span><div style="flex:1;min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(e.category)}${e.linkedPaymentId ? ` · ${esc(e.workerName || '')}` : ''}</b><span class="small muted">${esc(e.mode)} · ${esc(e.date.replace('T', ' '))}</span></div><b class="num">${money(e.amountPaise)}</b></div>`).join('')}</div>` : ''}
    </section></div>`;
}

export function bindTracker(root, ctx) {
  const { S } = ctx; const st = S.ui.tracker;
  const card = root.querySelector('#tracker'); if (!card) return;
  const list = st.kind === 'factory' ? S.data.expenses_factory : S.data.expenses_personal;
  const td = isoDate(); const days = []; for (let i = 6; i >= 0; i--) days.push(addDays(td, -i));
  const by = C.expenseStats(list, { from: days[0], to: td }).byDay;
  const css = getComputedStyle(document.documentElement);
  chart('trk7', { type: 'bar', data: { labels: days.map((d) => new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short' })), datasets: [{ label: '₹', data: days.map((d) => (by.find((x) => x.key === d)?.total || 0) / 100), backgroundColor: days.map((d) => (d === td ? css.getPropertyValue('--a-600').trim() : css.getPropertyValue('--a-200').trim())), borderRadius: 8 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: 'transparent' }, ticks: { maxTicksLimit: 4 } } } } });
  card.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => { st.kind = b.dataset.kind; st.cat = ''; ctx.rerender(); }; });
  const pick = (sel, attr, key) => card.querySelector(sel).addEventListener('click', (e) => {
    const b = e.target.closest(`[${attr}]`); if (!b) return;
    st[key] = b.getAttribute(attr);
    card.querySelectorAll(`${sel} [${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
  });
  pick('#trkCats', 'data-cat', 'cat'); pick('#trkModes', 'data-mode', 'mode'); if (card.querySelector('#trkWallet')) pick('#trkWallet', 'data-wallet', 'wallet');
  const kindList = st.kind === 'factory' ? 'fcats' : 'pcats';
  card.querySelector('[data-newcat]').onclick = () => itemForm(ctx, kindList, null, (name) => { st.cat = name; });
  card.querySelector('[data-editcats]').onclick = () => { S.ui.lists = { tab: kindList, scroll: true }; location.hash = '#/settings'; };
  card.querySelector('[data-ordercats]').onclick = () => arrangeList(ctx, kindList);
  const f = card.querySelector('#trkForm'); const err = card.querySelector('#trkErr');
  f.onsubmit = async (e) => {
    e.preventDefault(); err.textContent = '';
    const amountPaise = toPaise(f.amount.value);
    try {
      if (!Number.isFinite(amountPaise) || amountPaise <= 0) throw new Error(`${t('amount')}: enter a number greater than 0`);
      if (!st.cat) throw new Error('Choose a category');
      if (st.kind === 'factory') await S.repo.saveFactoryExpense({ date: isoDate(), category: st.cat, amountPaise, mode: st.mode, paidFrom: walletOn() ? st.wallet : 'factory', notes: f.note.value });
      else await S.repo.savePersonalExpense({ date: localDateTime(), category: st.cat, amountPaise, mode: st.mode, notes: f.note.value });
      celebrate();
      toast(`${money(amountPaise)} · ${st.cat}${st.kind === 'factory' && st.wallet === 'owner' ? ' · 👤' : ''} saved`, 'money');
    } catch (ex) {
      err.textContent = ex.message; ctx.fx.error();
      f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    }
  };
}

/** Success animation: tick + confetti, centred on screen. */
export function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const b = document.createElement('div');
  b.className = 'burst'; b.style.position = 'fixed';
  const bits = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2; const r = 70 + (i % 3) * 22;
    return `<i style="background:${COLORS[i % COLORS.length]};--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r)}px"></i>`;
  }).join('');
  b.innerHTML = `${bits}<div class="ok">${icon('check')}</div>`;
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 1000);
}
