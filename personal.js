import * as C from './calc.js';
import { toPaise, fromPaise } from './money.js';
import { esc, localDateTime, weekStart, groupBy } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, chart, palette, compressImage, confirmBox } from './dom.js';
import { itemForm } from './lists.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, csvButton, bindCsv, kpi, modeBadge, confirmDelete, undoToast } from './common.js';

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'personal', { tab: 'list', q: '', category: '', mode: '', ...monthRange() });
  v.innerHTML = `<div class="banner">${t('personalExpenses')} are kept completely separate from factory P&amp;L and the factory cashbook.</div>` +
    tabs(st, [['list', t('list')], ['dash', t('dashboard')], ['cmp', t('comparison')]]) + `<div class="card"><div class="toolbar">${rangeFields(st)}
    <div class="field"><label>${t('category')}</label><select data-f="category">${opt('', t('all'), st.category)}${S.settings.personalExpenseCategories.map((c) => opt(c, c, st.category)).join('')}</select></div>
    <div class="field"><label>${t('mode')}</label><select data-f="mode">${opt('', t('all'), st.mode)}${C.PAYMENT_MODES.map((m) => opt(m, m, st.mode)).join('')}</select></div>
    <div class="field" style="flex:1 1 180px"><label>${t('search')}</label><input type="search" data-f="q" value="${esc(st.q)}" placeholder="Merchant, tag, note"></div>
    <div class="spacer"></div><button class="btn primary" id="addPe">${icon('plus')} ${t('addExpense')}</button></div><div id="peBody"></div></div>`;
  bindTabs(v, st, ctx.rerender); bindFilters(v, st, ctx.rerender);
  v.querySelector('#addPe').onclick = () => personalForm(ctx);
  const q = st.q.toLowerCase();
  const list = S.data.expenses_personal.filter((e) => C.activeExp(e) && e.date.slice(0, 10) >= st.from && e.date.slice(0, 10) <= st.to && (!st.category || e.category === st.category) && (!st.mode || e.mode === st.mode) &&
    (!q || `${e.merchant} ${e.notes} ${(e.tags || []).join(' ')} ${e.subcategory}`.toLowerCase().includes(q))).sort((a, b) => b.date.localeCompare(a.date));
  const stats = C.expenseStats(list);
  const body = v.querySelector('#peBody');
  body.innerHTML = `<div class="kpis">${kpi(t('total'), money(stats.total), `${stats.count} entries`, 'accent')}${stats.byCategory.slice(0, 3).map((c) => kpi(c.key, money(c.total))).join('')}</div><div id="peIn"></div>`;
  const inner = body.querySelector('#peIn');
  if (st.tab === 'list') {
    inner.innerHTML = `<div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('pe')}</div>${list.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>${t('category')}</th><th>${t('merchant')}</th><th>${t('mode')}</th><th class="num">${t('amount')}</th><th></th></tr></thead><tbody>
      ${list.map((e) => `<tr><td>${esc(e.date.replace('T', ' '))}</td><td>${esc(e.category)}<div class="small muted">${esc(e.subcategory)}</div></td><td>${esc(e.merchant)}<div class="small muted">${(e.tags || []).map((x) => `#${esc(x)}`).join(' ')} ${esc(e.notes)}</div></td><td>${modeBadge(e.mode)}</td><td class="num"><b>${money(e.amountPaise)}</b></td>
        <td><div class="btn-row" style="flex-wrap:nowrap">${e.hasPhoto ? `<button class="btn sm" data-photo="${e.id}" aria-label="${t('billPhoto')}">${icon('camera')}</button>` : ''}<button class="btn sm" data-edit="${e.id}" aria-label="${t('edit')}">${icon('edit')}</button><button class="btn sm icon del" data-del="${e.id}" aria-label="${t('delete')}" title="${t('delete')}">${icon('trash')}</button></div></td></tr>`).join('')}
      </tbody></table></div>` : emptyState('No personal expenses in this range')}`;
    inner.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => personalForm(ctx, list.find((e) => e.id === b.dataset.edit)));
    inner.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      const e = list.find((x) => x.id === b.dataset.del);
      const reason = await confirmDelete(t('delete'), `Delete <b>${esc(e.category)}</b> — ${money(e.amountPaise)} (${esc(e.date.replace('T', ' '))})?`, { reason: false });
      if (reason === null) return;
      const g = await S.repo.deletePersonalExpense(e.id); undoToast(ctx, `${t('deletedMsg')} · ${money(e.amountPaise)}`, g);
    });
    inner.querySelectorAll('[data-photo]').forEach((b) => b.onclick = async () => {
      const data = await S.repo.store.getBlob(S.ns, `bill_${b.dataset.photo}`);
      modal({ title: t('billPhoto'), body: data ? `<img src="${data}" alt="Bill" style="width:100%;border-radius:8px">` : '<p class="muted">The photo is stored only on the device where it was captured (and in that device’s JSON backups).</p>' });
    });
    bindCsv(inner, 'pe', `personal_expenses_${st.from}_${st.to}.csv`, ['Date & time', 'Category', 'Subcategory', 'Merchant', 'Mode', 'Amount', 'Tags', 'Notes'], () => list.map((e) => [e.date, e.category, e.subcategory, e.merchant, e.mode, fromPaise(e.amountPaise), (e.tags || []).join(' '), e.notes]));
  } else if (st.tab === 'dash') {
    const weekly = Object.entries(groupBy(list, (e) => weekStart(e.date.slice(0, 10)))).map(([k, arr]) => [k, arr.reduce((s, e) => s + e.amountPaise, 0)]).sort((a, b) => a[0].localeCompare(b[0]));
    inner.innerHTML = list.length ? `<div class="grid two"><div class="chart-box"><canvas id="peCat"></canvas></div><div class="chart-box"><canvas id="peMode"></canvas></div></div>
      <div class="grid two" style="margin-top:16px"><div><h3>Daily</h3><div class="chart-box"><canvas id="peDay"></canvas></div></div><div><h3>Weekly (Mon start)</h3><div class="chart-box"><canvas id="peWeek"></canvas></div></div></div>
      <h3 style="margin-top:16px">${t('subcategory')}</h3><div class="table-wrap"><table><tbody>${stats.bySub.map((s) => `<tr><td>${esc(s.key)}</td><td class="num">${money(s.total)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('No data in this range');
    if (list.length) {
      chart('peCat', { type: 'doughnut', data: { labels: stats.byCategory.map((c) => c.key), datasets: [{ data: stats.byCategory.map((c) => c.total / 100), backgroundColor: palette() }] } });
      chart('peMode', { type: 'bar', data: { labels: stats.byMode.map((c) => c.key), datasets: [{ label: '₹ by mode', data: stats.byMode.map((c) => c.total / 100), backgroundColor: palette()[3] }] } });
      chart('peDay', { type: 'bar', data: { labels: stats.byDay.map((c) => c.key.slice(5)), datasets: [{ label: '₹', data: stats.byDay.map((c) => c.total / 100), backgroundColor: palette()[1] }] }, options: { plugins: { legend: { display: false } } } });
      chart('peWeek', { type: 'bar', data: { labels: weekly.map((w) => w[0].slice(5)), datasets: [{ label: '₹', data: weekly.map((w) => w[1] / 100), backgroundColor: palette()[0] }] }, options: { plugins: { legend: { display: false } } } });
    }
  } else {
    const fac = C.expenseStats(S.data.expenses_factory, { from: st.from, to: st.to });
    const allPers = C.expenseStats(S.data.expenses_personal, { from: st.from, to: st.to });
    const months = [...new Set([...fac.byMonth.map((m) => m.key), ...allPers.byMonth.map((m) => m.key)])].sort();
    inner.innerHTML = `<p class="hint">Optional view for your own overview only. The two books are never mixed in factory reports.</p>
      <div class="kpis">${kpi(t('factoryExpenses'), money(fac.total))}${kpi(t('personalExpenses'), money(allPers.total))}${kpi('Combined cash outflow', money(fac.total + allPers.total), '', 'accent')}</div>
      ${months.length ? '<div class="chart-box"><canvas id="cmp"></canvas></div>' : emptyState('No data in this range')}`;
    if (months.length) chart('cmp', { type: 'bar', data: { labels: months, datasets: [{ label: t('factoryExpenses'), data: months.map((m) => (fac.byMonth.find((x) => x.key === m)?.total || 0) / 100), backgroundColor: palette()[0] }, { label: t('personalExpenses'), data: months.map((m) => (allPers.byMonth.find((x) => x.key === m)?.total || 0) / 100), backgroundColor: palette()[1] }] } });
  }
}

export function personalForm(ctx, e = null) {
  const { S } = ctx; let photo = null;
  modal({
    title: e ? `${t('edit')} · ${t('personalExpenses')}` : `${t('addExpense')} · ${t('personalExpenses')}`,
    body: `<div class="form">
      ${field(t('amount') + ' (₹) *', `<input name="amount" inputmode="decimal" required value="${e ? fromPaise(e.amountPaise) : ''}">`)}
      ${field(t('date') + ' *', `<input type="datetime-local" name="date" required value="${esc(e?.date || localDateTime())}">`)}
      ${field(t('category') + ' *', `<div class="sel-add"><select name="category">${S.settings.personalExpenseCategories.map((c) => opt(c, c, e?.category)).join('')}</select><button type="button" class="btn icon soft" data-newcat aria-label="${t('newCategory')}" title="${t('newCategory')}">${icon('plus')}</button></div>`)}
      ${field(t('subcategory'), `<input name="subcategory" value="${esc(e?.subcategory || '')}">`)}
      ${field(t('mode') + ' *', `<select name="mode">${C.PAYMENT_MODES.map((m) => opt(m, m, e?.mode)).join('')}</select>`)}
      ${field(t('merchant'), `<input name="merchant" value="${esc(e?.merchant || '')}">`)}
      ${field(t('tags'), `<input name="tags" placeholder="comma separated" value="${esc((e?.tags || []).join(', '))}">`, 'full')}
      ${field(t('notes'), `<textarea name="notes">${esc(e?.notes || '')}</textarea>`, 'full')}
      ${field(t('billPhoto'), `<input type="file" name="photo" accept="image/*" capture="environment"><span class="hint">Compressed to a small JPEG and kept on this device + in backups (not uploaded, to stay within the free quota).</span><img id="phPrev" alt="" style="max-width:160px;margin-top:6px;border-radius:6px" hidden>`, 'full')}
    </div>`,
    onOpen: (f) => { f.querySelector('[data-newcat]').onclick = () => itemForm(ctx, 'pcats', null, (name) => { f.category.insertAdjacentHTML('beforeend', opt(name, name)); f.category.value = name; }); f.photo.addEventListener('change', async () => {
      const file = f.photo.files[0]; if (!file) return;
      try { photo = await compressImage(file); const im = f.querySelector('#phPrev'); im.src = photo; im.hidden = false; } catch (err) { toast(err.message, 'bad'); }
    }); },
    onSubmit: async (f) => {
      const amountPaise = toPaise(f.amount.value); if (!Number.isFinite(amountPaise)) throw new Error('Enter a valid amount');
      await S.repo.savePersonalExpense({ id: e?.id, amountPaise, date: f.date.value, category: f.category.value, subcategory: f.subcategory.value, mode: f.mode.value, merchant: f.merchant.value, tags: f.tags.value.split(',').map((x) => x.trim()), notes: f.notes.value }, photo);
      toast('Saved', 'good');
    },
  });
}
