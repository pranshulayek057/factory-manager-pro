import * as C from './calc.js';
import { esc, isoMonth, daysInMonth, addDays } from './util.js';
import { t, statusLabel } from './i18n.js';
import { toast, opt, icon, emptyState, chart, palette, download, ensureJsPdf } from './dom.js';
import { ui, tabs, bindTabs, bindFilters, rangeFields, monthRange, workerOptions, csvButton, bindCsv, kpi, tablePdf, today, nameOf } from './common.js';

export function render(v, ctx) {
  const { S } = ctx;
  const st = ui(S, 'attendance', { tab: 'register', date: today(), month: isoMonth(), workerId: '', dept: '', ...monthRange() });
  v.innerHTML = tabs(st, [['register', t('register')], ['calendar', t('calendar')], ['dash', `${t('dashboard')} / ${t('summary')}`], ['history', t('history')]]) + '<div id="attBody"></div>';
  bindTabs(v, st, ctx.rerender);
  const body = v.querySelector('#attBody');
  ({ register, calendar, dash, history })[st.tab](body, ctx, st);
}

function register(body, ctx, st) {
  const { S } = ctx; const statuses = S.settings.attendanceStatuses;
  const workers = S.data.workers.filter((w) => w.active !== false && (!st.dept || w.department === st.dept) && (!w.joiningDate || w.joiningDate <= st.date)).sort((a, b) => a.code.localeCompare(b.code));
  const existing = Object.fromEntries(S.data.attendance.filter((a) => a.date === st.date).map((a) => [a.workerId, a]));
  const draft = Object.fromEntries(workers.map((w) => [w.id, existing[w.id]?.status || '']));
  body.innerHTML = `<div class="card">
    <div class="toolbar">
      <div class="field"><label>${t('date')}</label><input type="date" data-f="date" value="${st.date}" max="${addDays(today(), 1)}"></div>
      <div class="field"><label>${t('department')}</label><select data-f="dept">${opt('', t('all'), st.dept)}${S.settings.departments.map((d) => opt(d, d, st.dept)).join('')}</select></div>
      <div class="spacer"></div>
      <div class="field" style="flex:0 0 auto;min-width:0"><label>${t('markAll')}</label><div class="seg" id="bulk">${statuses.map((s) => `<button type="button" data-s="${esc(s.code)}" title="${esc(statusLabel(s))}">${esc(s.code)}</button>`).join('')}</div></div>
    </div>
    <p class="hint">${statuses.map((s) => `<b>${esc(s.code)}</b> = ${esc(statusLabel(s))}`).join(' · ')}. Attendance records presence only — earnings come from production entries.</p>
    ${workers.length ? `<div class="att-list">${workers.map((w) => `<div class="att-row" data-w="${w.id}">
        <div class="who"><b>${esc(w.name)}</b> <span class="muted small">${esc(w.code)} · ${esc(w.department)}</span>${existing[w.id]?.history?.length ? ` <span class="badge warn" title="Edited">edited</span>` : ''}</div>
        <div class="seg">${statuses.map((s) => `<button type="button" data-s="${esc(s.code)}" class="${draft[w.id] === s.code ? 'on' : ''}" aria-pressed="${draft[w.id] === s.code}" title="${esc(statusLabel(s))}">${esc(s.code)}</button>`).join('')}</div>
      </div>`).join('')}</div>
      <div class="btn-row" style="margin-top:14px"><span class="muted small" id="attCount"></span><div class="spacer"></div><button class="btn primary" id="saveAtt">${t('saveAttendance')}</button></div>`
    : emptyState('No active workers for this date/department.', '<a class="btn primary" href="#/workers">Add workers</a>')}
  </div>`;
  bindFilters(body, st, ctx.rerender);
  const count = () => { const n = Object.values(draft).filter(Boolean).length; const c = body.querySelector('#attCount'); if (c) c.textContent = `${n}/${workers.length} marked`; };
  const paint = (row, code) => row.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.s === code); b.setAttribute('aria-pressed', b.dataset.s === code); });
  body.querySelectorAll('.att-row').forEach((row) => row.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-s]'); if (!b) return;
    draft[row.dataset.w] = b.dataset.s; paint(row, b.dataset.s); count();
  }));
  body.querySelector('#bulk')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-s]'); if (!b) return;
    body.querySelectorAll('.att-row').forEach((row) => { draft[row.dataset.w] = b.dataset.s; paint(row, b.dataset.s); }); count();
  });
  body.querySelector('#saveAtt')?.addEventListener('click', async (e) => {
    const entries = Object.entries(draft).filter(([, s]) => s).map(([workerId, status]) => ({ workerId, status }));
    if (!entries.length) return toast('Mark at least one worker', 'bad');
    e.target.disabled = true;
    try { const r = await S.repo.markAttendance(st.date, entries); toast(r.length ? `Attendance saved (${entries.length})` : 'No changes', 'good'); }
    catch (err) { toast(err.message, 'bad'); } finally { e.target.disabled = false; }
  });
  count();
}

function calendar(body, ctx, st) {
  const { S } = ctx; const statuses = S.settings.attendanceStatuses;
  const ym = st.month; const n = daysInMonth(ym); const [y, m] = ym.split('-').map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const att = S.data.attendance.filter((a) => a.date.startsWith(ym) && (!st.workerId || a.workerId === st.workerId));
  const byDate = {}; for (const a of att) (byDate[a.date] ||= []).push(a);
  const color = { P: 'var(--good-soft)', A: 'var(--bad-soft)', H: 'var(--warn-soft)' };
  const sum = C.attendanceSummary(S.data.attendance, statuses, { ...monthRange(ym), workerId: st.workerId || undefined });
  body.innerHTML = `<div class="card">
    <div class="toolbar">
      <div class="field"><label>${t('month')}</label><input type="month" data-f="month" value="${ym}"></div>
      <div class="field" style="flex:1 1 220px"><label>${t('worker')}</label><select data-f="workerId">${workerOptions(S.data.workers, st.workerId, { allLabel: t('all') })}</select></div>
    </div>
    <div class="kpis">${statuses.map((s) => kpi(statusLabel(s), sum.count[s.code] || 0)).join('')}${kpi('Present-day equivalent', sum.presentDays, 'Half day = 0.5')}</div>
    <div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="dow">${d}</div>`).join('')}
      ${'<div></div>'.repeat(lead)}
      ${Array.from({ length: n }, (_, i) => { const d = `${ym}-${String(i + 1).padStart(2, '0')}`; const list = byDate[d] || [];
        const inner = st.workerId ? list.map((a) => `<span class="pill" style="background:${color[a.status] || 'var(--info-soft)'}">${esc(a.status)}</span>`).join('')
          : list.length ? Object.entries(list.reduce((m2, a) => ({ ...m2, [a.status]: (m2[a.status] || 0) + 1 }), {})).map(([k, c]) => `<span class="pill" style="background:${color[k] || 'var(--info-soft)'}">${esc(k)} ${c}</span>`).join('') : '';
        return `<div class="d ${d === today() ? 'today' : ''}"><div class="n">${i + 1}</div>${inner}</div>`; }).join('')}
    </div></div>`;
  bindFilters(body, st, ctx.rerender);
}

function dash(body, ctx, st) {
  const { S } = ctx; const statuses = S.settings.attendanceStatuses;
  const workers = S.data.workers.filter((w) => !st.dept || w.department === st.dept);
  const ids = new Set(workers.map((w) => w.id));
  const sum = C.attendanceSummary(S.data.attendance.filter((a) => ids.has(a.workerId)), statuses, { from: st.from, to: st.to, workerId: st.workerId || undefined });
  const rows = sum.perWorker.map((r) => ({ ...r, w: S.workerMap[r.workerId] })).filter((r) => r.w).sort((a, b) => a.w.code.localeCompare(b.w.code));
  const deptAgg = {};
  for (const r of rows) { const d = r.w.department || '—'; (deptAgg[d] ||= { present: 0, marked: 0 }); deptAgg[d].present += r.presentDays; deptAgg[d].marked += r.marked; }
  body.innerHTML = `<div class="card">
    <div class="toolbar">${rangeFields(st)}
      <div class="field"><label>${t('department')}</label><select data-f="dept">${opt('', t('all'), st.dept)}${S.settings.departments.map((d) => opt(d, d, st.dept)).join('')}</select></div>
      <div class="field" style="flex:1 1 200px"><label>${t('worker')}</label><select data-f="workerId">${workerOptions(S.data.workers, st.workerId, { allLabel: t('all') })}</select></div>
      <div class="spacer"></div>${csvButton('att')}<button class="btn sm" id="attPdf">${icon('print')} PDF</button>
    </div>
    <div class="kpis">${statuses.map((s) => kpi(statusLabel(s), sum.count[s.code] || 0)).join('')}${kpi('Present-day equivalent', sum.presentDays)}</div>
    ${sum.list.length ? `<div class="grid two"><div class="chart-box"><canvas id="attDaily"></canvas></div><div class="chart-box"><canvas id="attDept"></canvas></div></div>
    <div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>${t('worker')}</th><th class="hide-mobile">${t('department')}</th>${statuses.map((s) => `<th class="num" title="${esc(statusLabel(s))}">${esc(s.code)}</th>`).join('')}<th class="num">Days</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(r.w.code)} · ${esc(r.w.name)}</td><td class="hide-mobile">${esc(r.w.department)}</td>${statuses.map((s) => `<td class="num">${r.counts[s.code] || 0}</td>`).join('')}<td class="num"><b>${r.presentDays}</b></td></tr>`).join('')}</tbody></table></div>` : emptyState('No attendance in this range')}
  </div>`;
  bindFilters(body, st, ctx.rerender);
  const header = ['Worker ID', 'Name', 'Department', ...statuses.map((s) => s.code), 'Present days'];
  const data = () => rows.map((r) => [r.w.code, r.w.name, r.w.department, ...statuses.map((s) => r.counts[s.code] || 0), r.presentDays]);
  bindCsv(body, 'att', `attendance_${st.from}_${st.to}.csv`, header, data);
  body.querySelector('#attPdf').onclick = async () => { await ensureJsPdf(); download(`attendance_${st.from}_${st.to}.pdf`, tablePdf('Attendance Report', `${st.from} to ${st.to}${st.dept ? ' · ' + st.dept : ''}`, header, data(), S.settings.factoryName).output('blob')); };
  if (sum.list.length) {
    const days = []; for (let d = st.from; d <= st.to && days.length < 92; d = addDays(d, 1)) days.push(d);
    const weight = Object.fromEntries(statuses.map((s) => [s.code, s.value || 0]));
    chart('attDaily', { type: 'line', data: { labels: days.map((d) => d.slice(5)), datasets: [{ label: 'Present (day-equivalent)', data: days.map((d) => sum.list.filter((a) => a.date === d).reduce((s, a) => s + (weight[a.status] || 0), 0)), borderColor: palette()[2], tension: 0.25, fill: false }] } });
    chart('attDept', { type: 'bar', data: { labels: Object.keys(deptAgg), datasets: [{ label: 'Present days by department', data: Object.values(deptAgg).map((x) => x.present), backgroundColor: palette()[0] }] } });
  }
}

function history(body, ctx, st) {
  const { S } = ctx;
  const edited = S.data.attendance.filter((a) => a.history?.length && (!st.workerId || a.workerId === st.workerId)).sort((a, b) => b.date.localeCompare(a.date));
  body.innerHTML = `<div class="card"><div class="toolbar"><div class="field" style="flex:1 1 220px"><label>${t('worker')}</label><select data-f="workerId">${workerOptions(S.data.workers, st.workerId, { allLabel: t('all') })}</select></div></div>
    <p class="hint">Every change to an already-marked day is recorded with who changed it, when, and from/to status.</p>
    ${edited.length ? `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th>${t('worker')}</th><th>Change</th><th>When</th><th>By</th></tr></thead><tbody>
    ${edited.flatMap((a) => a.history.map((h) => `<tr><td>${a.date}</td><td>${esc(nameOf(S, a.workerId))}</td><td><b>${esc(h.from)}</b> → <b>${esc(h.to)}</b></td><td class="small">${esc(h.at.slice(0, 16).replace('T', ' '))}</td><td class="small muted">${esc(h.by)}</td></tr>`)).join('')}
    </tbody></table></div>` : emptyState('No attendance edits recorded')}</div>`;
  bindFilters(body, st, ctx.rerender);
}
