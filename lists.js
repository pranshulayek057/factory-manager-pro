// Customisable lists: editor (Settings) + quick add/edit dialogs used from any form.
import { esc } from './util.js';
import { Repo } from './repo.js';
import { t } from './i18n.js';
import { toast, icon, confirmBox, modal, opt, field, catColor } from './dom.js';

// ---------------------------------------------------------------- list editor
const LISTS = [
  ['categories', 'categories'], ['departments', 'departments'], ['units', 'units'], ['statuses', 'statuses'], ['fcats', 'fExpCats'], ['pcats', 'pExpCats'], ['products', 'saleItems'], ['stockcats', 'stockCats'],
];
export function listEditor(box, ctx) {
  const { S } = ctx;
  const st = (S.ui.lists ||= { tab: 'categories' });
  const s = S.settings;
  const items = s[Repo.LIST_KEYS[st.tab]];
  const key = (x) => Repo.keyOf(st.tab, x);
  const locked = (x) => (st.tab === 'fcats' && x === 'Labour / Worker Payment');
  const sub = (x) => st.tab === 'categories' ? (x.department || '—') : st.tab === 'statuses' ? `${x.label} · ${x.value} day${x.builtin ? ' · built-in' : ''}` : (locked(x) ? 'automatic — used by worker payments' : '');
  const label = (x) => st.tab === 'statuses' ? x.code : key(x);
  box.innerHTML = `<div class="tabs" role="tablist">${LISTS.map(([k, l]) => `<button type="button" role="tab" data-lt="${k}" class="${st.tab === k ? 'active' : ''}" aria-selected="${st.tab === k}">${t(l)}</button>`).join('')}</div>
    <div class="btn-row" style="margin-bottom:12px"><span class="muted small">${items.length} items</span><div class="spacer"></div><button type="button" class="btn primary sm" id="liAdd">${icon('plus')} ${t('addNew')}</button></div>
    <div class="list-items">${items.map((x, i) => `<div class="list-item" style="--c:${catColor(key(x))}"><span class="sw"></span><div class="li-main"><b>${esc(label(x))}</b>${sub(x) ? `<small>${esc(sub(x))}</small>` : ''}</div>
      ${locked(x) ? `<span class="badge">${icon('shield').replace('<svg', '<svg width="12" height="12"')} locked</span>` : `<button type="button" class="btn icon ghost" data-ed="${i}" aria-label="${t('edit')} ${esc(label(x))}">${icon('edit')}</button>${x.builtin ? '' : `<button type="button" class="btn icon ghost" data-rm="${i}" aria-label="${t('delete')} ${esc(label(x))}" style="color:var(--bad)">${icon('trash')}</button>`}`}</div>`).join('')}</div>`;
  box.querySelectorAll('[data-lt]').forEach((b) => { b.onclick = () => { st.tab = b.dataset.lt; listEditor(box, ctx); }; });
  box.querySelector('#liAdd').onclick = () => itemForm(ctx, st.tab, null);
  box.querySelectorAll('[data-ed]').forEach((b) => { b.onclick = () => itemForm(ctx, st.tab, items[+b.dataset.ed]); });
  box.querySelectorAll('[data-rm]').forEach((b) => {
    b.onclick = async () => {
      const it = items[+b.dataset.rm]; const k = key(it);
      const u = await S.repo.listUsage(st.tab, k);
      const used = u.workers || u.entries ? ` It is used by ${u.workers ? `${u.workers} worker(s) and ` : ''}${u.entries} saved entr${u.entries === 1 ? 'y' : 'ies'} — those keep the name; it just won't be offered for new entries.` : '';
      if (!(await confirmBox(`${t('delete')} “${label(it)}”?`, `Remove it from the list.${used}`, t('delete')))) return;
      try { await S.repo.removeListItem(st.tab, k); toast('Removed', 'good'); } catch (e) { toast(e.message, 'bad'); }
    };
  });
}

/** Add (item = null) or edit a list item. onSaved(newKey) is called after a successful save. */
export async function itemForm(ctx, kind, item, onSaved) {
  const { S } = ctx;
  const editing = item !== null;
  const oldKey = editing ? Repo.keyOf(kind, item) : null;
  const usage = editing ? await S.repo.listUsage(kind, oldKey) : { workers: 0, entries: 0 };
  const builtin = item?.builtin;
  let body = '';
  if (kind === 'categories') body = field(t('itemName') + ' *', `<input name="name" value="${esc(item?.name || '')}" required maxlength="40">`) + field(t('department'), `<select name="department">${opt('', '—', item?.department)}${S.settings.departments.map((d) => opt(d, d, item?.department)).join('')}</select>`);
  else if (kind === 'statuses') body = field('Code (1–4 letters) *', `<input name="code" value="${esc(item?.code || '')}" maxlength="4" ${builtin ? 'readonly' : ''} style="text-transform:uppercase">`) + field('Label *', `<input name="label" value="${esc(item?.label || '')}" maxlength="30">`) + field('Counts as days', `<select name="value">${[['1', 'Full day (1)'], ['0.5', 'Half day (0.5)'], ['0', 'Not a work day (0)']].map(([v, l]) => opt(v, l, String(item?.value ?? 1))).join('')}</select>`);
  else body = field(t('itemName') + ' *', `<input name="name" value="${esc(item || '')}" required maxlength="40">`);
  const showPast = editing && usage.entries > 0;
  modal({
    title: editing ? `${t('edit')} · ${Repo.keyOf(kind, item)}` : t('addNew'),
    body: `<div class="form">${body}</div>
      ${editing && (usage.workers || usage.entries) ? `<div class="banner" style="margin-top:14px">${t('usedIn')}: ${usage.workers ? `${usage.workers} worker(s), ` : ''}${usage.entries} saved entr${usage.entries === 1 ? 'y' : 'ies'}.${usage.workers ? ' Workers’ rates are updated automatically when you rename.' : ''}</div>` : ''}
      ${showPast ? `<label class="check-row"><input type="checkbox" name="past" checked> ${t('renamePast')} (${usage.entries})</label><p class="hint">Only the name changes — quantities, rates and amounts stay exactly the same. The change is written to the audit log.</p>` : ''}`,
    onSubmit: async (f) => {
      let next;
      if (kind === 'categories') next = { name: f.name.value, department: f.department.value };
      else if (kind === 'statuses') next = { code: f.code.value, label: f.label.value, value: f.value.value };
      else next = f.name.value;
      const r = await S.repo.saveListItem(kind, oldKey, next, { updatePast: f.past ? f.past.checked : false });
      toast(r.renamed ? `Renamed${r.changedPast ? ` · ${r.changedPast} past entries updated` : ''}` : editing ? 'Saved' : 'Added', 'good');
      onSaved?.(Repo.keyOf(kind, r.item));
    },
  });
}
