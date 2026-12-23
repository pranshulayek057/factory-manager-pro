import * as C from './calc.js';
import { toPaise, fromPaise } from './money.js';
import { esc } from './util.js';
import { t } from './i18n.js';
import { modal, toast, opt, field, icon, emptyState, confirmBox, avatar } from './dom.js';
import { money, ui, bindFilters, csvButton, bindCsv, today, confirmDelete, undoToast } from './common.js';

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'workers', { q: '', status: 'active', dept: '' });
  const q = st.q.toLowerCase();
  const list = S.data.workers.filter((w) => (st.status === 'all' || (st.status === 'active') === (w.active !== false)) && (!st.dept || w.department === st.dept) &&
    (!q || `${w.code} ${w.name} ${w.mobile} ${w.department}`.toLowerCase().includes(q))).sort((a, b) => a.code.localeCompare(b.code));
  v.innerHTML = `<div class="card">
    <div class="toolbar">
      <div class="field" style="flex:1 1 220px"><label>${t('search')}</label><input type="search" data-f="q" value="${esc(st.q)}" placeholder="Name, ID, mobile"></div>
      <div class="field"><label>${t('status')}</label><select data-f="status">${opt('active', t('active'), st.status)}${opt('inactive', t('inactive'), st.status)}${opt('all', t('all'), st.status)}</select></div>
      <div class="field"><label>${t('department')}</label><select data-f="dept">${opt('', t('all'), st.dept)}${S.settings.departments.map((d) => opt(d, d, st.dept)).join('')}</select></div>
      <div class="spacer"></div>${csvButton('w')}<button class="btn primary" id="addW">${icon('plus')} ${t('addWorker')}</button>
    </div>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>${t('workerId')}</th><th>${t('name')}</th><th class="hide-mobile">${t('department')}</th><th class="hide-mobile">${t('rates')}</th><th class="num">${t('totalEarned')}</th><th class="num">${t('remaining')}</th><th>${t('status')}</th><th></th></tr></thead><tbody>
      ${list.map((w) => { const s = C.workerSummary(w.id, S.data.production, S.data.payments); return `<tr>
        <td><b>${esc(w.code)}</b></td><td><div class="person">${avatar(w.name, w.id)}<div style="min-width:0"><b>${esc(w.name)}</b><small>${esc(w.mobile || '—')}</small></div></div></td><td class="hide-mobile">${esc(w.department)}</td>
        <td class="hide-mobile small">${[...(w.monthlySalaryPaise ? [`${t('salMonthly')}: <b>${money(w.monthlySalaryPaise)}</b>`] : []), ...(w.rates || []).map((r) => `${esc(r.category)}: <b>${money(r.ratePaise)}</b>/${esc(r.unit)}`)].join('<br>') || '<span class="muted">—</span>'}</td>
        <td class="num">${money(s.earned)}</td><td class="num"><b>${money(s.remaining)}</b></td>
        <td>${w.active !== false ? `<span class="badge good">${t('active')}</span>` : `<span class="badge">${t('inactive')}</span>`}</td>
        <td><div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm" data-edit="${w.id}">${icon('edit')}<span class="hide-mobile">${t('edit')}</span></button><a class="btn sm" href="#/payments" data-ledger="${w.id}" title="${t('ledger')}">${icon('wallet')}</a><button class="btn sm icon del" data-delw="${w.id}" aria-label="${t('deleteWorker')} ${esc(w.name)}" title="${t('deleteWorker')}">${icon('trash')}</button></div></td></tr>`; }).join('')}
      </tbody></table></div>` : emptyState(S.data.workers.length ? 'No workers match these filters' : 'No workers yet — add your first worker to begin.', S.data.workers.length ? '' : `<button class="btn primary" id="addW2">${icon('plus')} ${t('addWorker')}</button>`)}
  </div>`;
  bindFilters(v, st, ctx.rerender);
  v.querySelector('#addW')?.addEventListener('click', () => workerForm(ctx));
  v.querySelector('#addW2')?.addEventListener('click', () => workerForm(ctx));
  v.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => workerForm(ctx, S.workerMap[b.dataset.edit]));
  v.querySelectorAll('[data-delw]').forEach((b) => b.onclick = () => deleteWorkerFlow(ctx, S.workerMap[b.dataset.delw]));
  v.querySelectorAll('[data-ledger]').forEach((b) => b.onclick = () => { (S.ui.payments ||= {}).tab = 'ledger'; S.ui.payments.workerId = b.dataset.ledger; });
  bindCsv(v, 'w', 'workers.csv', ['Worker ID', 'Name', 'Mobile', 'Address', 'Joining date', 'Department', 'Rates', 'Status', 'Earned', 'Net paid', 'Remaining', 'Notes'], () => list.map((w) => {
    const s = C.workerSummary(w.id, S.data.production, S.data.payments);
    return [w.code, w.name, w.mobile, w.address, w.joiningDate, w.department, (w.rates || []).map((r) => `${r.category}=${fromPaise(r.ratePaise)}/${r.unit}`).join('; '), w.active !== false ? 'Active' : 'Inactive', fromPaise(s.earned), fromPaise(s.netPaid), fromPaise(s.remaining), w.notes];
  }));
}

export function workerForm(ctx, w = null) {
  const { S } = ctx; const s = S.settings;
  const rateRow = (r = {}) => `<div class="rate-row" data-rate>
    ${field(t('category'), `<select name="rcat">${opt('', '—')}${s.categories.map((c) => opt(c.name, c.name, r.category)).join('')}</select>`)}
    ${field(t('ratePerUnit') + ' (₹)', `<input name="rrate" inputmode="decimal" value="${r.ratePaise !== undefined ? fromPaise(r.ratePaise) : ''}">`)}
    ${field(t('unit'), `<select name="runit">${s.units.map((u) => opt(u, u, r.unit || 'pieces')).join('')}</select>`)}
    <button type="button" class="btn icon danger" data-delrate aria-label="Remove rate">${icon('x')}</button></div>`;
  modal({
    title: w ? `${t('editWorker')} · ${w.code}` : t('addWorker'), wide: true,
    body: `<div class="form">
      ${field(t('name') + ' *', `<input name="name" required value="${esc(w?.name || '')}" autocomplete="off">`)}
      ${field(t('workerId'), `<input name="code" value="${esc(w?.code || '')}" placeholder="Auto (WRK-001…)">`)}
      ${field(t('mobile'), `<input name="mobile" inputmode="tel" maxlength="13" value="${esc(w?.mobile || '')}">`)}
      ${field(t('joiningDate') + ' *', `<input type="date" name="joiningDate" required value="${esc(w?.joiningDate || today())}">`)}
      ${field(t('department'), `<select name="department">${s.departments.map((d) => opt(d, d, w?.department)).join('')}</select>`)}
      ${field(t('status'), `<select name="active">${opt('1', t('active'), w?.active === false ? '0' : '1')}${opt('0', t('inactive'), w?.active === false ? '0' : '1')}</select>`)}
      ${field(`${t('salMonthly')} (₹) · ${t('optional')}`, `<input name="msal" inputmode="decimal" placeholder="${esc(t('salMonthlyPh'))}" value="${w?.monthlySalaryPaise ? fromPaise(w.monthlySalaryPaise) : ''}">`)}
      ${field(t('salFrom'), `<input type="month" name="msfrom" value="${esc(w?.salaryFrom || today().slice(0, 7))}">`)}
      ${field(t('address'), `<input name="address" value="${esc(w?.address || '')}">`, 'full')}
      <div class="full"><h3 style="margin:6px 0">${t('rates')}</h3><p class="hint">Changing a rate only affects future production entries — past entries keep the rate they were recorded with.</p>
        <div id="rates" class="stack">${(w?.rates?.length ? w.rates : [{}]).map(rateRow).join('')}</div>
        <button type="button" class="btn sm" id="addRate" style="margin-top:8px">${icon('plus')} ${t('addRate')}</button></div>
      ${field(t('notes'), `<textarea name="notes">${esc(w?.notes || '')}</textarea>`, 'full')}
      ${w?.rateHistory?.length ? `<details class="full"><summary>Rate change history (${w.rateHistory.length})</summary><div class="table-wrap"><table><tbody>${w.rateHistory.map((h) => `<tr><td>${esc(h.at.slice(0, 16).replace('T', ' '))}</td><td>${esc(h.category)}</td><td class="num">${h.from === null ? '—' : money(h.from)} → ${money(h.to)}</td><td class="small muted">${esc(h.by)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    </div>`,
    foot: w ? `<button type="button" class="btn danger" id="delWorker">${icon('trash')} ${t('delete')}</button><button type="button" class="btn" id="toggleActive" style="margin-right:auto">${w.active === false ? t('active') : t('inactive')}</button>` : '',
    onOpen: (f, close) => {
      f.querySelector('#addRate').onclick = () => f.querySelector('#rates').insertAdjacentHTML('beforeend', rateRow());
      f.addEventListener('click', (e) => { const b = e.target.closest('[data-delrate]'); if (b) b.closest('[data-rate]').remove(); });
      f.querySelector('#delWorker')?.addEventListener('click', () => { close(); setTimeout(() => deleteWorkerFlow(ctx, w), 220); });
      f.querySelector('#toggleActive')?.addEventListener('click', async () => {
        if (w.active !== false && !(await confirmBox(t('inactive'), `Mark ${w.name} as inactive? History is kept; they just won't appear in daily lists.`))) return;
        await S.repo.setWorkerActive(w.id, w.active === false); toast('Saved', 'good'); close();
      });
    },
    onSubmit: async (f) => {
      const rates = [...f.querySelectorAll('[data-rate]')].map((r) => ({ category: r.querySelector('[name=rcat]').value, ratePaise: toPaise(r.querySelector('[name=rrate]').value || 0), unit: r.querySelector('[name=runit]').value })).filter((r) => r.category);
      const cats = rates.map((r) => r.category); if (new Set(cats).size !== cats.length) throw new Error('Each category can only have one rate');
      if (rates.some((r) => !Number.isFinite(r.ratePaise) || r.ratePaise < 0)) throw new Error('Enter valid rates');
      const monthlySalaryPaise = toPaise(f.msal.value); if (!Number.isFinite(monthlySalaryPaise) || monthlySalaryPaise < 0) throw new Error('Enter a valid monthly salary');
      await S.repo.saveWorker({ ...(w || {}), monthlySalaryPaise, salaryFrom: f.msfrom.value, code: f.code.value, name: f.name.value, mobile: f.mobile.value, joiningDate: f.joiningDate.value, department: f.department.value, active: f.active.value === '1', address: f.address.value, notes: f.notes.value, rates });
      toast(w ? 'Worker updated' : 'Worker added', 'good');
    },
  });
}


/** Delete a worker. With saved records, offer "mark inactive" (keeps history) or "delete with all records". */
export async function deleteWorkerFlow(ctx, w) {
  const { S } = ctx;
  if (!w) return;
  const r = await S.repo.workerRecords(w.id);
  if (!r.total) {
    const reason = await confirmDelete(t('deleteWorker'), `Delete <b>${esc(w.code)} · ${esc(w.name)}</b>? This worker has no saved attendance, production or payments.`);
    if (reason === null) return;
    const g = await S.repo.deleteWorker(w.id, { reason });
    undoToast(ctx, `${t('deletedMsg')}: ${w.name}`, g);
    return;
  }
  const parts = [r.attendance.length && `${r.attendance.length} attendance`, r.production.length && `${r.production.length} production`, r.payments.length && `${r.payments.length} payment${r.payments.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');
  modal({
    title: `🗑️ ${t('deleteWorker')} · ${w.name}`, submitLabel: t('markInactive'),
    onOpen: (f) => {
      const btn = f.querySelector('button[type=submit]');
      const sync = () => { const del = f.mode.value === 'all'; btn.textContent = del ? `${t('delete')} (${r.total + 1})` : t('markInactive'); btn.classList.toggle('danger-solid', del); btn.classList.toggle('primary', !del); };
      f.querySelectorAll('input[name=mode]').forEach((x) => x.addEventListener('change', sync)); sync();
    },
    body: `<p><b>${esc(w.name)}</b> has saved records: ${parts}.</p>
      <label class="choice"><input type="radio" name="mode" value="inactive" checked><span><b>${t('markInactive')}</b> <span class="badge good">recommended</span><small>Keeps all history and totals correct. The worker just disappears from daily lists. You can make them active again any time.</small></span></label>
      <label class="choice bad"><input type="radio" name="mode" value="all"><span><b>Delete the worker and all ${r.total} records</b><small>Their earnings, payments${r.expenses.length ? ' (and the linked labour expenses)' : ''} and attendance are removed from every report. Use this for a worker added by mistake.</small></span></label>
      <div class="field" style="margin-top:14px"><label>${t('reason')} <span class="muted">(${t('optional')})</span></label><input name="reason" maxlength="120" autocomplete="off"></div>
      <p class="hint" style="margin-top:12px">♻️ ${t('binHint')}</p>`,
    onSubmit: async (f) => {
      if (f.mode.value === 'inactive') { await S.repo.setWorkerActive(w.id, false); toast(`${w.name} → ${t('inactive')}`, 'good'); return; }
      const g = await S.repo.deleteWorker(w.id, { withRecords: true, reason: f.reason.value.trim() });
      undoToast(ctx, `${t('deletedMsg')}: ${w.name} + ${r.total} records`, g);
    },
  });
}
