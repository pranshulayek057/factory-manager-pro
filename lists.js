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
    <div class="btn-row" style="margin-bottom:12px"><span class="muted small">${items.length} items</span><div class="spacer"></div>${items.length > 1 ? `<button type="button" class="btn sm" id="liOrder">↕ ${t('adjustOrder')}</button>` : ''}<button type="button" class="btn primary sm" id="liAdd">${icon('plus')} ${t('addNew')}</button></div>
    <div class="list-items">${items.map((x, i) => `<div class="list-item" style="--c:${catColor(key(x))}"><span class="sw"></span><div class="li-main"><b>${esc(label(x))}</b>${sub(x) ? `<small>${esc(sub(x))}</small>` : ''}</div>
      ${locked(x) ? `<span class="badge">${icon('shield').replace('<svg', '<svg width="12" height="12"')} locked</span>` : `<button type="button" class="btn icon ghost" data-ed="${i}" aria-label="${t('edit')} ${esc(label(x))}">${icon('edit')}</button>${x.builtin ? '' : `<button type="button" class="btn icon ghost" data-rm="${i}" aria-label="${t('delete')} ${esc(label(x))}" style="color:var(--bad)">${icon('trash')}</button>`}`}</div>`).join('')}</div>`;
  box.querySelectorAll('[data-lt]').forEach((b) => { b.onclick = () => { st.tab = b.dataset.lt; listEditor(box, ctx); }; });
  box.querySelector('#liAdd').onclick = () => itemForm(ctx, st.tab, null);
  const ord = box.querySelector('#liOrder'); if (ord) ord.onclick = () => arrangeList(ctx, st.tab);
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

/** “Adjust order”: move items up / down with ↑ ↓, then Save order. The same order then shows in every form, filter and the expense tracker. */
export function arrangeList(ctx, kind, onSaved) {
  const { S } = ctx;
  const title = t((LISTS.find(([k]) => k === kind) || [kind, kind])[1]);
  let keys = S.settings[Repo.LIST_KEYS[kind]].map((x) => String(Repo.keyOf(kind, x)));
  const original = keys.join('\u0000');
  const row = (k, i) => `<div class="list-item arr-item" style="--c:${catColor(k)}"><span class="arr-n">${i + 1}</span><span class="sw"></span><div class="li-main"><b>${esc(k)}</b></div>
      <button type="button" class="btn icon ghost" data-mv="${i}" data-d="-1" aria-label="${esc(t('moveUp'))}: ${esc(k)}" title="${esc(t('moveUp'))}" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button type="button" class="btn icon ghost" data-mv="${i}" data-d="1" aria-label="${esc(t('moveDown'))}: ${esc(k)}" title="${esc(t('moveDown'))}" ${i === keys.length - 1 ? 'disabled' : ''}>↓</button></div>`;
  const draw = (box, focusKey, dir) => {
    box.innerHTML = keys.map(row).join('');
    if (focusKey != null) { // keep the keyboard / screen-reader focus on the item that just moved
      const i = keys.indexOf(focusKey); const btn = box.querySelector(`[data-mv="${i}"][data-d="${dir}"]:not(:disabled)`) || box.querySelector(`[data-mv="${i}"]:not(:disabled)`);
      btn?.focus({ preventScroll: true }); box.children[i]?.scrollIntoView({ block: 'nearest' });
      box.children[i]?.classList.add('moved');
    }
  };
  modal({
    title: `↕ ${t('adjustOrder')} · ${title}`,
    body: `<p class="hint" style="margin:0 0 12px">${esc(t('orderHint'))}</p><div class="list-items arr-list" id="arrList"></div>`,
    submitLabel: t('saveOrder'),
    onOpen: (form) => {
      const box = form.querySelector('#arrList'); draw(box);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mv]'); if (!b || b.disabled) return;
        const i = +b.dataset.mv, d = +b.dataset.d, j = i + d; if (j < 0 || j >= keys.length) return;
        const k = keys[i]; [keys[i], keys[j]] = [keys[j], keys[i]]; draw(box, k, d);
      });
    },
    onSubmit: async () => {
      if (keys.join('\u0000') === original) return true;
      await S.repo.reorderList(kind, keys);
      toast(t('orderSaved'), 'good'); onSaved?.();
    },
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
