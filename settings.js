import { esc } from './util.js';
import { exportBackup, restoreBackup } from './backup.js';
import { LABOUR_CATEGORY } from './calc.js';
import { t, setLang, getLang } from './i18n.js';
import { toast, icon, download, compressImage, confirmBox, modal } from './dom.js';

export function render(v, ctx) {
  const { S, theme } = ctx; const s = S.settings;
  const b = ctx.backupInfo();
  const accents = Object.entries(theme.ACCENTS);
  v.innerHTML = `<div class="grid two">
    <div class="stack">
      <section class="card"><div class="card-head"><h2>${icon('palette').replace('<svg', '<svg width="20" height="20" style="vertical-align:-4px;margin-right:6px"')}${t('appearance')}</h2></div>
        <div class="field"><label>${t('theme')}</label><div class="mode-seg" role="radiogroup">
          ${[['light', 'sun'], ['dark', 'moon'], ['system', 'monitor']].map(([m, ic]) => `<button type="button" role="radio" aria-checked="${theme.mode() === m}" class="${theme.mode() === m ? 'on' : ''}" data-mode="${m}">${icon(ic)} ${t(m)}</button>`).join('')}</div></div>
        <div class="field" style="margin-top:16px"><label>${t('colorTheme')}</label><div class="swatches">
          ${accents.map(([k, c]) => `<button type="button" class="swatch ${theme.accent() === k ? 'on' : ''}" data-accent="${k}" aria-pressed="${theme.accent() === k}"><i style="background:linear-gradient(135deg, ${c}, ${c}cc)"></i>${t(k)}</button>`).join('')}</div></div>
        <div class="field" style="margin-top:16px"><label>${t('language')}</label><div class="mode-seg">
          <button type="button" class="${getLang() === 'en' ? 'on' : ''}" data-lang="en">English</button><button type="button" class="${getLang() === 'hi' ? 'on' : ''}" data-lang="hi">हिन्दी</button></div></div>
      </section>

      <section class="card"><div class="card-head"><h2>${t('backup')}</h2>${b.due ? `<span class="badge warn">${t('backupDue')}</span>` : b.last ? `<span class="badge good">${t('backedUp')}</span>` : ''}</div>
        <p class="muted small">All your data is saved <b>only on this device</b> (no login, no cloud). Download a backup file every week and keep it in Google Drive, WhatsApp to yourself, email or a pen drive. Restoring <b>merges</b>: newer entries win and nothing is deleted.</p>
        <div class="btn-row" style="margin-top:14px"><button class="btn primary" id="exp">${icon('download')} ${t('exportJson')}</button><label class="btn" for="imp">${icon('upload')} ${t('importJson')}</label><input type="file" id="imp" accept="application/json,.json" class="sr-only"></div>
        <label class="check-row" style="margin-top:6px"><input type="checkbox" id="incPh" checked> Include bill photos</label>
        <div id="storageInfo" class="hint" style="margin-top:6px"></div>
        <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:650;min-height:44px;display:flex;align-items:center">${t('transfer')}</summary>
          <ol class="small muted" style="margin:6px 0 0;padding-left:20px;line-height:1.9"><li>On this device: <b>${t('exportJson')}</b>.</li><li>Send the file to the other device (WhatsApp, email, Drive or USB).</li><li>On the other device open the app → ${t('settings')} → <b>${t('importJson')}</b> → choose the file.</li><li>Repeat whenever you switch devices. Entries made on both sides are merged.</li></ol></details>
      </section>

      <section class="card"><div class="card-head"><h2>${t('install')}</h2></div>
        <div id="installBox"></div>
      </section>
    </div>
    <div class="stack">
      <form class="card" id="profile"><div class="card-head"><h2>${t('factoryProfile')}</h2></div><div class="form">
        <div class="field full"><label>${t('factoryName')}</label><input name="factoryName" value="${esc(s.factoryName)}" placeholder="e.g. Raha Garments"></div>
        <div class="field full"><label>${t('address')}</label><input name="factoryAddress" value="${esc(s.factoryAddress)}"></div>
        <div class="field"><label>Phone</label><input name="factoryPhone" inputmode="tel" value="${esc(s.factoryPhone)}"></div>
        <div class="field"><label>${t('logo')}</label><input type="file" name="logo" accept="image/png,image/jpeg"></div>
        ${s.logo ? `<div class="full btn-row"><img src="${esc(s.logo)}" alt="Logo" style="width:56px;height:56px;border-radius:14px;object-fit:contain;background:#fff;border:1px solid var(--line)"><button type="button" class="btn sm danger" id="rmLogo">Remove logo</button></div>` : ''}
        <p class="hint full">Shown in the sidebar and on every receipt.</p>
      </div><div class="btn-row" style="margin-top:16px"><div class="spacer"></div><button class="btn primary">${t('save')}</button></div></form>

      <form class="card" id="lists"><div class="card-head"><h2>${t('lists')}</h2></div><p class="hint" style="margin-bottom:12px">One item per line. Categories: “Category | Department”. Statuses: “CODE | Label | day value”.</p><div class="form">
        <div class="field"><label>${t('departments')}</label><textarea name="departments" rows="6">${esc(s.departments.join('\n'))}</textarea></div>
        <div class="field"><label>${t('units')}</label><textarea name="units" rows="6">${esc(s.units.join('\n'))}</textarea></div>
        <div class="field full"><label>${t('categories')}</label><textarea name="categories" rows="6">${esc(s.categories.map((c) => `${c.name} | ${c.department || ''}`).join('\n'))}</textarea></div>
        <div class="field full"><label>${t('statuses')}</label><textarea name="statuses" rows="6">${esc(s.attendanceStatuses.map((x) => `${x.code} | ${x.label} | ${x.value}`).join('\n'))}</textarea><span class="hint">Built-in P, A, H, L, WO cannot be removed (past attendance uses them).</span></div>
        <div class="field"><label>${t('factoryExpenses')}</label><textarea name="fcats" rows="6">${esc(s.factoryExpenseCategories.join('\n'))}</textarea></div>
        <div class="field"><label>${t('personalExpenses')}</label><textarea name="pcats" rows="6">${esc(s.personalExpenseCategories.join('\n'))}</textarea></div>
      </div><div class="btn-row" style="margin-top:16px"><div class="spacer"></div><button class="btn primary">${t('save')}</button></div></form>

      <section class="card"><div class="card-head"><h2>${t('aboutApp')}</h2></div>
        <dl class="kv small"><dt>Version</dt><dd>2.0.0</dd><dt>${t('device')}</dt><dd style="font-family:var(--mono)">${esc(S.deviceId.slice(0, 8))}</dd><dt>Data</dt><dd>${t('savedOnDevice')}</dd></dl>
        <div class="btn-row" style="margin-top:14px"><button class="btn danger" id="erase">${icon('trash')} ${t('eraseAll')}</button></div>
      </section>
    </div></div>`;

  v.querySelectorAll('[data-mode]').forEach((x) => { x.onclick = () => theme.set({ mode: x.dataset.mode }); });
  v.querySelectorAll('[data-accent]').forEach((x) => { x.onclick = () => theme.set({ accent: x.dataset.accent }); });
  v.querySelectorAll('[data-lang]').forEach((x) => { x.onclick = () => { setLang(x.dataset.lang); location.reload(); }; });

  const ib = v.querySelector('#installBox');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  ib.innerHTML = standalone ? `<div class="banner good" style="margin:0">${icon('check').replace('<svg', '<svg width="18" height="18"')} ${t('installed')} — running as an app.</div>`
    : ctx.canInstall() ? `<p class="muted small">Install for a full-screen app with its own icon. It opens instantly and works without internet.</p><div class="btn-row" style="margin-top:12px"><button class="btn primary" data-install-here>${icon('install')} ${t('install')}</button></div>`
      : `<p class="muted small">To install: in Chrome/Edge open the browser menu (⋮) → <b>Install app</b> / <b>Add to Home screen</b>. On iPhone: Safari → Share → <b>Add to Home Screen</b>. The Install button appears at the top automatically when your browser allows it, and disappears once installed.</p>`;
  ib.querySelector('[data-install-here]')?.addEventListener('click', async () => { await ctx.doInstall(); ctx.rerender(); });

  v.querySelector('#exp').onclick = async () => {
    const data = await exportBackup(S.repo.store, S.ns, { includePhotos: v.querySelector('#incPh').checked });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    download(`FactoryManagerPro_backup_${stamp}.json`, JSON.stringify(data), 'application/json');
    ctx.markBackedUp();
    toast('Backup downloaded — keep it somewhere safe', 'good');
    ctx.rerender();
  };
  v.querySelector('#imp').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!(await confirmBox(t('importJson'), `Merge the backup from ${obj.exportedAt ? new Date(obj.exportedAt).toLocaleString() : 'this file'} into this device? Newer entries win; nothing is deleted.`, 'Merge'))) return;
      const r = await restoreBackup(S.repo.store, S.ns, obj);
      toast(`Restored ${r.written} record(s), ${r.photos} photo(s); ${r.skipped} already up to date`, 'good');
    } catch (err) { toast(err instanceof SyntaxError ? 'This file is not a valid backup (JSON) file' : err.message, 'bad'); } finally { e.target.value = ''; }
  };
  navigator.storage?.estimate?.().then(async (est) => {
    const persisted = await navigator.storage.persisted?.();
    const el = v.querySelector('#storageInfo'); if (!el) return;
    el.innerHTML = `${t('storage')}: ${(est.usage / 1048576).toFixed(1)} MB used · Protected storage: <b>${persisted ? 'on ✓' : 'not granted — install the app and keep backups'}</b> · Last backup: <b>${b.last ? new Date(b.last).toLocaleString() : 'never'}</b>`;
  });

  const prof = v.querySelector('#profile');
  prof.querySelector('#rmLogo')?.addEventListener('click', async () => { await S.repo.saveSettings({ logo: '' }); toast('Logo removed'); });
  prof.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const patch = { factoryName: prof.factoryName.value.trim(), factoryAddress: prof.factoryAddress.value.trim(), factoryPhone: prof.factoryPhone.value.trim() };
      if (prof.logo.files[0]) patch.logo = await compressImage(prof.logo.files[0], 256, 0.85);
      await S.repo.saveSettings(patch); toast('Profile saved', 'good');
      setTimeout(() => location.reload(), 500);
    } catch (err) { toast(err.message, 'bad'); }
  };
  const lists = v.querySelector('#lists');
  lists.onsubmit = async (e) => {
    e.preventDefault();
    const lines = (x) => [...new Set(x.split('\n').map((l) => l.trim()).filter(Boolean))];
    try {
      const statuses = lines(lists.statuses.value).map((l) => { const [code, label, val] = l.split('|').map((x) => x.trim()); return { code: code.toUpperCase(), label: label || code, value: Math.max(0, Math.min(1, Number(val) || 0)) }; });
      for (const bs of S.settings.attendanceStatuses.filter((x) => x.builtin)) if (!statuses.some((x) => x.code === bs.code)) statuses.unshift(bs);
      statuses.forEach((x) => { if (S.settings.attendanceStatuses.find((y) => y.code === x.code && y.builtin)) x.builtin = true; });
      const fcats = lines(lists.fcats.value); if (!fcats.includes(LABOUR_CATEGORY)) fcats.push(LABOUR_CATEGORY);
      await S.repo.saveSettings({
        departments: lines(lists.departments.value), units: lines(lists.units.value),
        categories: lines(lists.categories.value).map((l) => { const [name, department] = l.split('|').map((x) => x.trim()); return { name, department: department || '' }; }),
        attendanceStatuses: statuses, factoryExpenseCategories: fcats, personalExpenseCategories: lines(lists.pcats.value),
      });
      toast('Lists saved', 'good');
    } catch (err) { toast(err.message, 'bad'); }
  };

  v.querySelector('#erase').onclick = () => {
    modal({
      title: t('eraseAll'), submitLabel: t('eraseAll'),
      body: `<div class="banner bad">This permanently deletes every worker, entry, payment and expense on this device. Download a backup first if you may need it.</div><div class="field"><label>Type <b>ERASE</b> to confirm</label><input name="c" autocomplete="off"></div>`,
      onSubmit: async (f) => {
        if (f.c.value.trim() !== 'ERASE') throw new Error('Type ERASE in capital letters to confirm');
        await S.repo.store.eraseAll(S.ns); try { localStorage.removeItem('fmp.lastBackup'); } catch { /* */ }
        toast('All data erased'); setTimeout(() => location.reload(), 400);
      },
    });
  };
}
