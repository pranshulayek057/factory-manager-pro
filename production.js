import * as C from './calc.js';
import { toPaise, fromPaise, fmtQty, lineTotalPaise } from './money.js';
import { esc } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, chart, palette, askReason } from './dom.js';
import { itemForm } from './lists.js';
import { entryList, timeIf } from './entries.js';
import { money, ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, workerOptions, csvButton, bindCsv, kpi, today, nameOf, confirmDelete, undoToast } from './common.js';

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'production', { tab: 'entries', workerId: '', category: '', dept: '', ...monthRange() });
  v.innerHTML = tabs(st, [['entries', t('entries')], ['qty', t('qtyDashboard')], ['rate', t('rateDashboard')], ['earn', t('earningsDashboard')]]) +
    `<div class="card"><div class="toolbar">${rangeFields(st)}
      <div class="field" style="flex:1 1 200px"><label>${t('worker')}</label><select data-f="workerId">${workerOptions(S.data.workers, st.workerId, { allLabel: t('all') })}</select></div>
      <div class="field"><label>${t('category')}</label><select data-f="category">${opt('', t('all'), st.category)}${S.settings.categories.map((c) => opt(c.name, c.name, st.category)).join('')}</select></div>
      <div class="field"><label>${t('department')}</label><select data-f="dept">${opt('', t('all'), st.dept)}${S.settings.departments.map((d) => opt(d, d, st.dept)).join('')}</select></div>
      <div class="spacer"></div><button class="btn primary" id="addP">${icon('plus')} ${t('addProduction')}</button></div><div id="pBody"></div></div>`;
  bindTabs(v, st, ctx.rerender); bindFilters(v, st, ctx.rerender);
  v.querySelector('#addP').onclick = () => productionForm(ctx);
  const opts = { from: st.from, to: st.to, workerId: st.workerId || undefined, category: st.category || undefined, department: st.dept || undefined };
  ({ entries, qty, rate, earn })[st.tab](v.querySelector('#pBody'), ctx, opts, st);
  if (st.tab !== 'entries') listIn(v.querySelector('#pBody'), ctx, st);
}
/** Last 5 days and every entry of a month (worker, category and department filters apply). */
function listIn(body, ctx, st) {
  const { S } = ctx; const box = document.createElement('div'); box.className = 'el-box'; body.append(box);
  entryList(box, S, { key: 'production', title: t('elProdT'), open: (id) => { const p = S.data.production.find((x) => x.id === id); if (p) productionForm(ctx, p); },
    rows: S.data.production.filter((p) => C.activeProd(p) && (!st.workerId || p.workerId === st.workerId) && (!st.category || p.category === st.category) && (!st.dept || p.department === st.dept)).map((p) => ({ id: p.id, date: p.date, at: p.createdAt || '', time: timeIf(p.createdAt, p.date), title: p.workerName || nameOf(S, p.workerId), sub: p.category, note: [`${fmtQty(p.qty)} ${p.unit || ''} × ${money(p.ratePaise)}`, p.description].filter(Boolean).join(' · '), amount: p.totalPaise, icon: 'layers', tags: [[p.department, '', t('department')]] })) });
}

function entries(body, ctx, opts) {
  const { S } = ctx;
  const stats = C.productionStats(S.data.production, opts);
  const voided = S.data.production.filter((p) => p.status === 'void' && p.date >= (opts.from || '') && p.date <= (opts.to || '9999') && (!opts.workerId || p.workerId === opts.workerId));
  const list = [...stats.list, ...voided].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  body.innerHTML = `<div class="kpis">${kpi(t('entries'), stats.count)}${kpi(t('prodQty'), fmtQty(stats.totalQty))}${kpi(t('earnings'), money(stats.totalPaise), '', 'accent')}</div>
    <div class="btn-row" style="margin-bottom:10px"><div class="spacer"></div>${csvButton('p')}</div>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>${t('worker')}</th><th>${t('category')}</th><th class="hide-mobile">${t('description')}</th><th class="num">${t('qty')}</th><th class="num">${t('ratePerUnit')}</th><th class="num">${t('total')}</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr class="${p.status === 'void' ? 'is-void' : ''}"><td>${p.date}</td><td>${esc(nameOf(S, p.workerId))}</td><td>${esc(p.category)}<div class="small muted">${esc(p.department)}</div></td>
      <td class="hide-mobile small">${esc(p.description)}${p.batchRef ? `<div class="muted">#${esc(p.batchRef)}</div>` : ''}${p.editHistory?.length ? ' <span class="badge warn">edited</span>' : ''}</td>
      <td class="num">${fmtQty(p.qty)} <span class="muted small">${esc(p.unit)}</span></td><td class="num">${money(p.ratePaise)}</td><td class="num"><b>${money(p.totalPaise)}</b></td>
      <td>${p.status !== 'void' ? `<div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm" data-edit="${p.id}" aria-label="${t('edit')}">${icon('edit')}</button><button class="btn sm icon del" data-delp="${p.id}" aria-label="${t('deleteEntry')}" title="${t('deleteEntry')}">${icon('trash')}</button></div>` : `<span class="badge">void</span>`}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="4" class="hide-mobile">${t('total')}</td><td class="num">${fmtQty(stats.totalQty)}</td><td></td><td class="num">${money(stats.totalPaise)}</td><td></td></tr></tfoot></table></div>`
    : emptyState(S.data.workers.length ? 'No production entries in this range' : 'Add workers first, then record their production.')}`;
  body.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => productionForm(ctx, S.data.production.find((p) => p.id === b.dataset.edit)));
  body.querySelectorAll('[data-delp]').forEach((b) => b.onclick = () => deleteProductionFlow(ctx, S.data.production.find((p) => p.id === b.dataset.delp)));
  bindCsv(body, 'p', `production_${opts.from}_${opts.to}.csv`, ['Date', 'Worker ID', 'Worker', 'Department', 'Category', 'Description', 'Qty', 'Unit', 'Rate', 'Total', 'Batch', 'Status', 'Notes'],
    () => list.map((p) => [p.date, p.workerCode, p.workerName, p.department, p.category, p.description, p.qty, p.unit, fromPaise(p.ratePaise), fromPaise(p.totalPaise), p.batchRef, p.status, p.notes]));
}

function qty(body, ctx, opts) {
  const { S } = ctx; const s = C.productionStats(S.data.production, opts);
  body.innerHTML = `<div class="kpis">${kpi('Total output', fmtQty(s.totalQty))}${kpi(t('entries'), s.count)}${kpi('Workers producing', s.byWorker.length)}${kpi('Categories', s.byCategory.length)}${s.byUnit.map((u) => kpi(`Qty · ${u.key}`, fmtQty(u.qty))).join('')}</div>
    ${s.count ? `<div class="grid two"><div class="chart-box"><canvas id="qDay"></canvas></div><div class="chart-box"><canvas id="qCat"></canvas></div></div>
    <div class="grid two" style="margin-top:16px">
      <div><h3>By worker</h3><div class="table-wrap"><table><thead><tr><th>${t('worker')}</th><th class="num">${t('qty')}</th><th class="num">${t('entries')}</th></tr></thead><tbody>${s.byWorker.map((r) => `<tr><td>${esc(nameOf(S, r.key))}</td><td class="num">${fmtQty(r.qty)}</td><td class="num">${r.count}</td></tr>`).join('')}</tbody></table></div></div>
      <div><h3>By category</h3><div class="table-wrap"><table><thead><tr><th>${t('category')}</th><th class="num">${t('qty')}</th><th class="num">${t('entries')}</th></tr></thead><tbody>${s.byCategory.map((r) => `<tr><td>${esc(r.key)}</td><td class="num">${fmtQty(r.qty)}</td><td class="num">${r.count}</td></tr>`).join('')}</tbody></table></div></div>
    </div><h3 style="margin-top:16px">Monthly trend</h3><div class="chart-box"><canvas id="qMonth"></canvas></div>` : emptyState('No production in this range')}`;
  if (!s.count) return;
  chart('qDay', { type: 'bar', data: { labels: s.byDay.map((d) => d.key.slice(5)), datasets: [{ label: 'Daily output', data: s.byDay.map((d) => d.qty), backgroundColor: palette()[0] }] } });
  chart('qCat', { type: 'doughnut', data: { labels: s.byCategory.map((c) => c.key), datasets: [{ data: s.byCategory.map((c) => c.qty), backgroundColor: palette() }] } });
  const all = C.productionStats(S.data.production, { ...opts, from: undefined, to: undefined });
  chart('qMonth', { type: 'line', data: { labels: all.byMonth.map((m) => m.key), datasets: [{ label: 'Monthly output', data: all.byMonth.map((m) => m.qty), borderColor: palette()[1], tension: 0.25 }] } });
}

function rate(body, ctx, opts) {
  const { S } = ctx; const r = C.rateStats(S.data.production, S.data.workers, opts);
  body.innerHTML = `<p class="hint">Weighted average rate = total earnings ÷ total quantity, so large batches count more than small ones.</p>
    ${r.categories.length ? `<div class="chart-box"><canvas id="rCat"></canvas></div><div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>${t('category')}</th><th>${t('unit')}</th><th class="num">Weighted avg</th><th class="num">Min</th><th class="num">Max</th><th class="num">${t('entries')}</th></tr></thead><tbody>
      ${r.categories.map((c) => `<tr><td>${esc(c.category)}</td><td>${esc(c.unit)}</td><td class="num"><b>${money(c.avgRate)}</b></td><td class="num">${money(c.minRate)}</td><td class="num">${money(c.maxRate)}</td><td class="num">${c.entries}</td></tr>`).join('')}</tbody></table></div>` : emptyState('No production in this range')}
    <h3 style="margin-top:18px">Current configured rates (apply to new entries)</h3>
    ${r.configured.length ? `<div class="table-wrap"><table><thead><tr><th>${t('worker')}</th><th>${t('category')}</th><th class="num">${t('ratePerUnit')}</th></tr></thead><tbody>${r.configured.filter((c) => !opts.workerId || c.workerId === opts.workerId).map((c) => `<tr><td>${esc(c.code)} · ${esc(c.worker)}</td><td>${esc(c.category)}</td><td class="num">${money(c.ratePaise)} / ${esc(c.unit)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('No worker rates configured')}`;
  if (r.categories.length) chart('rCat', { type: 'bar', data: { labels: r.categories.map((c) => c.category), datasets: [{ avg: true, label: 'Weighted avg ₹', data: r.categories.map((c) => c.avgRate / 100), backgroundColor: palette()[1] }, { label: 'Max ₹', data: r.categories.map((c) => c.maxRate / 100), backgroundColor: palette()[3] }] } });
}

function earn(body, ctx, opts) {
  const { S } = ctx;
  const s = C.productionStats(S.data.production, opts);
  const rows = S.data.workers.filter((w) => !opts.workerId || w.id === opts.workerId).map((w) => {
    const inRange = s.byWorker.find((b) => b.key === w.id);
    return { w, rangeEarn: inRange?.total || 0, all: C.workerSummary(w.id, S.data.production, S.data.payments) };
  }).filter((r) => r.rangeEarn || r.all.earned || r.all.netPaid).sort((a, b) => b.rangeEarn - a.rangeEarn);
  const tot = rows.reduce((a, r) => ({ e: a.e + r.all.earned, p: a.p + r.all.netPaid, r: a.r + Math.max(0, r.all.remaining) }), { e: 0, p: 0, r: 0 });
  body.innerHTML = `<div class="kpis">${kpi('Earned in range', money(s.totalPaise), `${opts.from} → ${opts.to}`, 'accent')}${kpi('Total earned (all time)', money(tot.e))}${kpi(t('totalPaid'), money(tot.p))}${kpi(t('outstanding'), money(tot.r), '', 'warn')}</div>
    ${rows.length ? `<div class="chart-box"><canvas id="eW"></canvas></div><div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>${t('worker')}</th><th class="num">In range</th><th class="num">${t('totalEarned')}</th><th class="num">${t('paid')}</th><th class="num">${t('advances')}</th><th class="num">${t('remaining')}</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.w.code)} · ${esc(r.w.name)}</td><td class="num">${money(r.rangeEarn)}</td><td class="num">${money(r.all.earned)}</td><td class="num">${money(r.all.paid)}</td><td class="num">${money(r.all.advances)}</td><td class="num"><b>${money(r.all.remaining)}</b></td></tr>`).join('')}</tbody></table></div>` : emptyState('No earnings yet')}`;
  if (rows.length) chart('eW', { type: 'bar', data: { labels: rows.slice(0, 20).map((r) => r.w.code), datasets: [{ label: 'Earned ₹', data: rows.slice(0, 20).map((r) => r.all.earned / 100), backgroundColor: palette()[0] }, { label: 'Paid ₹', data: rows.slice(0, 20).map((r) => r.all.netPaid / 100), backgroundColor: palette()[2] }] } });
}

export function productionForm(ctx, p = null) {
  if (!p) return addProductionForm(ctx);
  const { S } = ctx; const s = S.settings;
  const editing = Boolean(p);
  modal({
    title: editing ? `${t('edit')} · ${t('production')}` : t('addProduction'), wide: true,
    body: `${editing ? `<div class="banner warn">Approved entry — changes need a reason and are written to the audit log.</div>` : ''}
    <div class="form">
      ${field(t('worker') + ' *', `<select name="workerId" required ${editing ? 'disabled' : ''}>${opt('', t('selectWorker'))}${workerOptions(S.data.workers, p?.workerId || S.ui.production?.workerId, { activeOnly: !editing })}</select>`)}
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${p?.date || today()}">`)}
      ${field(t('category') + ' *', `<div class="sel-add"><select name="category" required></select><button type="button" class="btn icon soft" data-newcat aria-label="${t('newCategory')}" title="${t('newCategory')}">${icon('plus')}</button></div>`)}
      ${field(t('department'), `<select name="department">${s.departments.map((d) => opt(d, d, p?.department)).join('')}</select>`)}
      ${field(t('qty') + ' *', `<input name="qty" inputmode="decimal" required value="${p?.qty ?? ''}">`)}
      ${field(t('unit'), `<select name="unit">${s.units.map((u) => opt(u, u, p?.unit || 'pieces')).join('')}</select>`)}
      ${field(t('ratePerUnit') + ' (₹) *', `<input name="rate" inputmode="decimal" required value="${p ? fromPaise(p.ratePaise) : ''}"><span class="hint" id="rateHint"></span>`)}
      ${field(t('batchRef'), `<input name="batchRef" value="${esc(p?.batchRef || '')}">`)}
      ${field(t('description'), `<input name="description" value="${esc(p?.description || '')}">`, 'full')}
      ${field(t('notes'), `<textarea name="notes">${esc(p?.notes || '')}</textarea>`, 'full')}
      <div class="calc-box full"><span>${t('total')}</span><span id="calcTotal">₹0.00</span></div>
    </div>`,
    foot: editing ? `<button type="button" class="btn danger" id="delP" style="margin-right:auto">${icon('trash')} ${t('deleteEntry')}</button>` : '',
    onOpen: (f, close) => {
      const fillCats = (keep) => {
        const w = S.workerMap[f.workerId.value];
        const mine = (w?.rates || []).map((r) => r.category);
        const others = s.categories.map((c) => c.name).filter((c) => !mine.includes(c));
        const cur = keep ?? f.category.value;
        f.category.innerHTML = opt('', '—') + (mine.length ? `<optgroup label="${esc(w.name)}'s rates">${mine.map((c) => opt(c, c, cur)).join('')}</optgroup>` : '') + `<optgroup label="Other">${others.map((c) => opt(c, c, cur)).join('')}</optgroup>`;
        if (!editing && w && !cur && mine.length === 1) f.category.value = mine[0];
        if (!editing && w?.department) f.department.value = w.department;
      };
      const autoRate = () => {
        if (editing) return;
        const w = S.workerMap[f.workerId.value]; const r = w?.rates?.find((x) => x.category === f.category.value);
        const cat = s.categories.find((c) => c.name === f.category.value);
        if (r) { f.rate.value = fromPaise(r.ratePaise); f.unit.value = r.unit; f.querySelector('#rateHint').textContent = `Default rate for ${w.name}. Editable for this batch.`; }
        else f.querySelector('#rateHint').textContent = f.category.value ? 'No default rate for this worker/category — enter one.' : '';
        if (cat?.department) f.department.value = cat.department;
      };
      const calc = () => { const tot = lineTotalPaise(Number(f.qty.value), toPaise(f.rate.value)); f.querySelector('#calcTotal').textContent = Number.isFinite(tot) ? money(tot) : '—'; };
      fillCats(p?.category); if (!editing) autoRate(); calc();
      f.querySelector('[data-newcat]').onclick = () => itemForm(ctx, 'categories', null, (name) => {
        if (!s.categories.some((c) => c.name === name)) s.categories.push({ name, department: f.department.value });
        fillCats(name); autoRate(); calc();
      });
      f.workerId.addEventListener('change', () => { fillCats(''); autoRate(); calc(); });
      f.category.addEventListener('change', () => { autoRate(); calc(); });
      f.qty.addEventListener('input', calc); f.rate.addEventListener('input', calc);
      f.querySelector('#delP')?.addEventListener('click', () => { close(); setTimeout(() => deleteProductionFlow(ctx, p), 220); });
    },
    onSubmit: async (f) => {
      const ratePaise = toPaise(f.rate.value); const q = Number(String(f.qty.value).replace(/,/g, ''));
      if (!Number.isFinite(ratePaise)) throw new Error('Enter a valid rate');
      if (!editing) {
        await S.repo.addProduction({ workerId: f.workerId.value, date: f.date.value, category: f.category.value, department: f.department.value, qty: q, unit: f.unit.value, ratePaise, batchRef: f.batchRef.value, description: f.description.value, notes: f.notes.value });
        (S.ui.production ||= {}).workerId = S.ui.production.workerId; toast('Production saved', 'good'); return;
      }
      const reason = await askReason('Reason for editing', 'Required for approved entries (audit trail).');
      if (!reason) return false;
      await S.repo.editProduction(p.id, { date: f.date.value, category: f.category.value, department: f.department.value, qty: q, unit: f.unit.value, ratePaise, batchRef: f.batchRef.value, description: f.description.value, notes: f.notes.value }, reason);
      toast('Entry updated', 'good');
    },
  });
}


export async function deleteProductionFlow(ctx, p) {
  if (!p) return;
  const reason = await confirmDelete(t('deleteEntry'), `Delete <b>${esc(p.workerName)} · ${esc(p.category)} · ${p.qty} ${esc(p.unit)}</b> (${money(p.totalPaise)}, ${p.date})? The worker’s earnings go down by ${money(p.totalPaise)}.`);
  if (reason === null) return;
  const g = await ctx.S.repo.deleteProduction(p.id, reason);
  undoToast(ctx, `${t('deletedMsg')} · ${money(p.totalPaise)}`, g);
}

/**
 * New production entry: one worker, one date, any number of items — each with its own rate
 * (e.g. Shirt press 10 × ₹5 and Kurta press 4 × ₹8). Rates come from the worker's rate card and can be remembered.
 */
function addProductionForm(ctx) {
  const { S } = ctx; const s = S.settings;
  const catOpts = (w, cur) => {
    const mine = (w?.rates || []).map((r) => r.category).filter((c, i, a) => a.indexOf(c) === i);
    const others = s.categories.map((c) => c.name).filter((c) => !mine.includes(c));
    return opt('', `— ${t('workItem')} —`) + (mine.length ? `<optgroup label="${esc(w.name)} · ${esc(t('rateCard'))}">${mine.map((c) => opt(c, c, cur)).join('')}</optgroup>` : '') + `<optgroup label="${esc(t('allItems'))}">${others.map((c) => opt(c, c, cur)).join('')}</optgroup>`;
  };
  const lineHtml = (w) => `<div class="pl-row">
      <div class="field pl-cat"><label>${t('workItem')} *</label><div class="sel-add"><select data-l="category">${catOpts(w, '')}</select><button type="button" class="btn icon soft" data-newcat aria-label="${t('newCategory')}" title="${t('newCategory')}">${icon('plus')}</button></div></div>
      <div class="field pl-qty"><label>${t('qty')} *</label><input data-l="qty" inputmode="decimal" placeholder="0"></div>
      <div class="field pl-unit"><label>${t('unit')}</label><select data-l="unit">${s.units.map((u) => opt(u, u, 'pieces')).join('')}</select></div>
      <div class="field pl-rate"><label>${t('ratePerUnit')} (₹) *</label><input data-l="rate" inputmode="decimal" placeholder="0.00"></div>
      <div class="pl-tot"><small>${t('total')}</small><b data-l="tot">₹0.00</b></div>
      <button type="button" class="btn icon del pl-del" data-rm aria-label="${t('removeItem')}" title="${t('removeItem')}">${icon('trash')}</button>
      <p class="hint pl-hint" data-l="hint"></p></div>`;
  modal({
    title: t('addProduction'), wide: true,
    body: `<div class="form">
      ${field(t('worker') + ' *', `<select name="workerId" required>${opt('', t('selectWorker'))}${workerOptions(S.data.workers, S.ui.production?.workerId, { activeOnly: true })}</select>`)}
      ${field(t('date') + ' *', `<input type="date" name="date" required value="${today()}">`)}
      <div class="full"><div class="pl-head"><b>${t('workDone')}</b><span class="hint">${t('workDoneHint')}</span></div><div id="pLines"></div>
        <button type="button" class="btn soft" id="addLine" style="margin-top:8px">${icon('plus')} ${t('addAnotherItem')}</button></div>
      ${field(t('department'), `<select name="department">${s.departments.map((d) => opt(d, d)).join('')}</select>`)}
      ${field(t('batchRef'), `<input name="batchRef">`)}
      ${field(t('description'), `<input name="description" placeholder="${esc(t('descPlaceholder'))}">`, 'full')}
      ${field(t('notes'), `<textarea name="notes"></textarea>`, 'full')}
      <label class="check full" id="remWrap" hidden><input type="checkbox" name="remember" checked> <span id="remTxt"></span></label>
      <div class="calc-box full"><span>${t('total')}</span><span id="calcTotal">₹0.00</span></div>
    </div>`,
    onOpen: (f) => {
      const box = f.querySelector('#pLines');
      const worker = () => S.workerMap[f.workerId.value];
      const rows = () => [...box.querySelectorAll('.pl-row')];
      const q = (r, k) => r.querySelector(`[data-l="${k}"]`);
      const refresh = () => {
        const w = worker(); let sum = 0; const newRates = [];
        rows().forEach((r) => {
          const tot = lineTotalPaise(Number(String(q(r, 'qty').value).replace(/,/g, '')), toPaise(q(r, 'rate').value));
          q(r, 'tot').textContent = Number.isFinite(tot) ? money(tot) : '—'; if (Number.isFinite(tot)) sum += tot;
          const card = w?.rates?.find((x) => x.category === q(r, 'category').value);
          const rp = toPaise(q(r, 'rate').value);
          if (q(r, 'category').value && Number.isFinite(rp) && rp > 0 && (!card || card.ratePaise !== rp)) newRates.push(`${q(r, 'category').value} ₹${fromPaise(rp)}`);
        });
        f.querySelector('#calcTotal').textContent = money(sum);
        rows().forEach((r) => { const card = w?.rates?.find((x) => x.category === q(r, 'category').value); if (!card && q(r, 'rate').value) q(r, 'hint').textContent = ''; });
        rows().forEach((r) => { r.querySelector('[data-rm]').hidden = rows().length === 1; });
        f.querySelector('#remWrap').hidden = !w || !newRates.length;
        f.querySelector('#remTxt').textContent = w ? `${t('rememberRates')} ${w.name}: ${newRates.join(', ')}` : '';
      };
      const autoRate = (r) => {
        const w = worker(); const c = q(r, 'category').value;
        const card = w?.rates?.find((x) => x.category === c);
        const cat = s.categories.find((x) => x.name === c);
        if (card) { q(r, 'rate').value = fromPaise(card.ratePaise); q(r, 'unit').value = card.unit || 'pieces'; q(r, 'hint').textContent = `${t('rateFromCard')} ${w.name}.`; }
        else { q(r, 'hint').textContent = c ? t('noRateYet') : ''; }
        if (cat?.department && rows()[0] === r) f.department.value = cat.department;
        refresh();
      };
      const bindRow = (r) => {
        q(r, 'category').addEventListener('change', () => autoRate(r));
        ['qty', 'rate'].forEach((k) => q(r, k).addEventListener('input', refresh)); q(r, 'unit').addEventListener('change', refresh);
        r.querySelector('[data-rm]').onclick = () => { r.remove(); refresh(); };
        r.querySelector('[data-newcat]').onclick = () => itemForm(ctx, 'categories', null, (name) => {
          if (!s.categories.some((c) => c.name === name)) s.categories.push({ name, department: f.department.value });
          rows().forEach((x) => { const cur = q(x, 'category').value; q(x, 'category').innerHTML = catOpts(worker(), cur); });
          q(r, 'category').value = name; autoRate(r);
        });
      };
      const addRow = (focus) => { box.insertAdjacentHTML('beforeend', lineHtml(worker())); const r = rows().at(-1); bindRow(r); refresh(); if (focus) q(r, 'category').focus(); return r; };
      const fillForWorker = () => {
        const w = worker();
        rows().forEach((r) => { const cur = q(r, 'category').value; q(r, 'category').innerHTML = catOpts(w, cur); });
        if (w?.department) f.department.value = w.department;
        // a fresh form for a worker with a single rate: pick it straight away
        const r0 = rows()[0]; if (w && rows().length === 1 && !q(r0, 'category').value && (w.rates || []).length === 1) { q(r0, 'category').value = w.rates[0].category; autoRate(r0); }
        else rows().forEach((r) => { if (q(r, 'category').value) autoRate(r); });
        refresh();
      };
      addRow(false); fillForWorker();
      f.workerId.addEventListener('change', fillForWorker);
      f.querySelector('#addLine').onclick = () => addRow(true);
    },
    onSubmit: async (f) => {
      const lines = [...f.querySelectorAll('.pl-row')].map((r) => ({
        category: r.querySelector('[data-l="category"]').value, qty: Number(String(r.querySelector('[data-l="qty"]').value).replace(/,/g, '')),
        unit: r.querySelector('[data-l="unit"]').value, ratePaise: toPaise(r.querySelector('[data-l="rate"]').value),
      })).filter((l) => l.category || l.qty);
      for (const l of lines) if (!Number.isFinite(l.ratePaise)) throw new Error(`${l.category || t('workItem')}: ${t('enterValidRate')}`);
      const recs = await S.repo.addProductionBatch({ workerId: f.workerId.value, date: f.date.value, department: f.department.value, batchRef: f.batchRef.value,
        description: f.description.value, notes: f.notes.value, lines, rememberRates: !f.querySelector('#remWrap').hidden && f.remember.checked });
      (S.ui.production ||= {}).workerId = f.workerId.value;
      toast(`${t('productionSaved')} · ${recs.length} ${recs.length > 1 ? t('itemsWord') : t('itemWord')} · ${money(recs.reduce((a, r) => a + r.totalPaise, 0))}`, 'good');
    },
  });
}
