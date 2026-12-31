import { esc, isoDate } from './util.js';
import { paperStyle, designPicker, syncPicker, paperCanvas, billPaper, signatureForm } from './paper.js';
import { exportBackup, restoreBackup } from './backup.js';
import { LABOUR_CATEGORY } from './calc.js';
import { t, setLang, getLang } from './i18n.js';
import { toast, icon, download, compressImage, confirmBox, modal, opt, field } from './dom.js';
import { Repo } from './repo.js';
import { listEditor } from './lists.js';
import { walletSeg } from './common.js';
import { Lock, AUTO_LOCK_OPTIONS } from './lock.js';
import { validPin, encryptJSON, decryptJSON } from './secure.js';
import { startGoogleSignIn, signedInAs, googleSignOut, cloudConfigured, GoogleCloudProvider } from './gcloud.js';

export function render(v, ctx) {
  const { S, theme } = ctx; const s = S.settings;
  const b = ctx.backupInfo();
  const F = theme.fest(), fp = theme.festPick();
  const lookNow = `${theme.mode() === 'auto' ? '🌗 ' + t('system') : theme.mode() === 'dark' ? '🌙 ' + t('dark') : '☀️ ' + t('light')} · ${t(theme.accent())} · ${F ? `${theme.FEST_ICON[F]} ${t('f_' + F)}${fp === 'auto' ? ` (${t('system')})` : ''}` : `${t('festivalLook')}: ${fp === 'off' ? t('off') : t('system')}`}`;
  v.innerHTML = `<div class="grid two">
    <div class="stack">
      <section class="card"><div class="card-head"><h2>${icon('palette').replace('<svg', '<svg width="20" height="20" style="vertical-align:-4px;margin-right:6px"')}${t('appearance')}</h2></div>
        <div class="field"><label>${t('lookFeel')}</label>
          <p class="muted" id="lookNow" style="margin:0 0 10px">${esc(lookNow)}</p>
          <button type="button" class="btn" id="openLook">${icon('palette')} ${t('openLook')}</button></div>
        <div class="field" style="margin-top:16px"><label>${t('language')}</label><div class="mode-seg">
          <button type="button" class="${getLang() === 'en' ? 'on' : ''}" data-lang="en">English</button><button type="button" class="${getLang() === 'hi' ? 'on' : ''}" data-lang="hi">हिन्दी</button></div></div>
        <div class="field" style="margin-top:16px"><label>${t('feedback')}</label>
          <div class="switch-row"><span>${t('soundFx')}</span><label class="switch"><input type="checkbox" id="swSound" ${ctx.prefs.sound() ? 'checked' : ''} aria-label="${t('soundFx')}"><span></span></label></div>
          <div class="switch-row"><span>${t('vibration')} <small class="muted">(Android)</small></span><label class="switch"><input type="checkbox" id="swHaptic" ${ctx.prefs.haptic() ? 'checked' : ''} aria-label="${t('vibration')}"><span></span></label></div>
        </div>
      </section>

      <section class="card" id="secCard"><div class="card-head"><h2>${icon('lock').replace('<svg', '<svg width="20" height="20" style="vertical-align:-4px;margin-right:6px"')}${t('security')}</h2><span class="badge ${S.lockOn ? 'good' : ''}" id="pinBadge">${S.lockOn ? t('pinOn') : t('pinOff')}</span></div><div id="secBody"></div></section>

      <section class="card" id="syncCard"><div id="syncBody"></div></section>

      <section class="card"><div class="card-head"><h2>${t('backup')}</h2>${b.due ? `<span class="badge warn">${t('backupDue')}</span>` : b.last ? `<span class="badge good">${t('backedUp')}</span>` : ''}</div>
        <p class="muted small">All your data is saved on this device${S.syncOn ? ' and in your encrypted sync copy' : ' (no login)'}. Download a backup file every week and keep it in Google Drive, WhatsApp to yourself, email or a pen drive. Restoring <b>merges</b>: newer entries win and nothing is deleted.</p>
        <div class="btn-row" style="margin-top:14px"><button class="btn primary" id="exp">${icon('download')} ${t('exportJson')}</button><label class="btn" for="imp">${icon('upload')} ${t('importJson')}</label><input type="file" id="imp" accept="application/json,.json" class="sr-only"></div>
        <label class="check-row" style="margin-top:6px"><input type="checkbox" id="incPh" checked> Include bill photos</label>
        <label class="check-row"><input type="checkbox" id="encBk"> 🔐 ${t('protectBackup')}</label>
        <div class="field" id="encPwBox" hidden><label>${t('backupPassword')}</label><input type="password" id="encPw" autocomplete="new-password" placeholder="At least 4 characters — don't forget it"></div>
        <div id="storageInfo" class="hint" style="margin-top:6px"></div>
        <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:650;min-height:44px;display:flex;align-items:center">${t('transfer')}</summary>
          <ol class="small muted" style="margin:6px 0 0;padding-left:20px;line-height:1.9"><li>On this device: <b>${t('exportJson')}</b>.</li><li>Send the file to the other device (WhatsApp, email, Drive or USB).</li><li>On the other device open the app → ${t('settings')} → <b>${t('importJson')}</b> → choose the file.</li><li>Repeat whenever you switch devices. Entries made on both sides are merged.</li><li><b>Easier:</b> turn on <b>${t('deviceSync')}</b> (above) and this happens by itself.</li></ol></details>
      </section>

      <section class="card"><div class="card-head"><h2>${t('install')}</h2></div>
        <div id="installBox"></div>
      </section>
    </div>
    <div class="stack">
      <section class="card" id="moneyCard"><div class="card-head"><h2>💼 ${t('paidFromOption')}</h2></div>
        <div class="switch-row"><span>${t('cxNotes')}<small class="hint" style="display:block">${t('cxNotesHint')}</small></span><label class="switch"><input type="checkbox" id="swCalcNotes" ${s.calcNotes ? 'checked' : ''} aria-label="${esc(t('cxNotes'))}"><span></span></label></div>
        <div class="switch-row"><span>${t('paidFromOption')}</span><label class="switch"><input type="checkbox" id="swPaidFrom" ${s.showPaidFrom ? 'checked' : ''} aria-label="${esc(t('paidFromOption'))}"><span></span></label></div>
        <p class="hint" style="margin-top:6px">${t('paidFromOptionHint')}</p>
        ${s.showPaidFrom ? `<div class="field" style="margin-top:12px"><label>${t('defaultWallet')}</label>${walletSeg('defWallet', s.defaultWallet === 'factory' ? 'factory' : 'owner', 'pay')}</div>
        <p class="hint" style="margin-top:10px">This is only the starting choice on every payment, expense and sale — you can change it on each entry. <b>👤 Owner funds</b>: money the owner pays or receives personally never changes the business cash box. <b>🏭 Business cash / bank</b>: it goes in or out of the business cashbook.</p>` : ''}
      </section>
      <form class="card" id="profile"><div class="card-head"><h2>${t('factoryProfile')}</h2></div><div class="form">
        <div class="field full"><label>${t('factoryName')}</label><input name="factoryName" value="${esc(s.factoryName)}" placeholder="e.g. Raha Garments"></div>
        <div class="field full"><label>${t('address')}</label><input name="factoryAddress" value="${esc(s.factoryAddress)}"></div>
        <div class="field"><label>Phone</label><input name="factoryPhone" inputmode="tel" value="${esc(s.factoryPhone)}"></div>
        <div class="field"><label>${t('logo')}</label><input type="file" name="logo" accept="image/png,image/jpeg"></div>
        ${s.logo ? `<div class="full btn-row"><img src="${esc(s.logo)}" alt="Logo" style="width:56px;height:56px;border-radius:14px;object-fit:contain;background:#fff;border:1px solid var(--line)"><button type="button" class="btn sm danger" id="rmLogo">Remove logo</button></div>` : ''}
        <p class="hint full">Shown in the sidebar and on every receipt.</p>
      </div><div class="btn-row" style="margin-top:16px"><div class="spacer"></div><button class="btn primary">${t('save')}</button></div></form>

      <section class="card" id="paperCard"><div class="card-head"><h2>${icon('receipt').replace('<svg', '<svg width="20" height="20" style="vertical-align:-4px;margin-right:6px"')}${t('ppCard')}</h2></div>
        <p class="hint" style="margin:0 0 10px">${t('ppCardHint')}</p>${designPicker(paperStyle(s))}
        <div class="pp-view small"><img class="receipt-preview" id="ppPrev" alt="${esc(t('ppDesign'))}"></div>
        <div class="switch-row"><span>${t('ppWords')}</span><label class="switch"><input type="checkbox" id="ppWordsSw" ${s.paperWords !== false ? 'checked' : ''} aria-label="${esc(t('ppWords'))}"><span></span></label></div>
        <h3 style="margin:16px 0 4px">${t('ppMySign')}</h3><p class="hint" style="margin:0 0 10px">${t('sgProfile')}</p>
        <div class="sg-box" id="sgBox">${s.signature ? `<img src="${esc(s.signature)}" alt="${esc(t('ppMySign'))}">` : `<span>${t('sgEmpty')}</span>`}</div>
        <div class="btn-row" style="margin-top:10px"><button type="button" class="btn soft" id="sgSet">${icon('edit')} ${t(s.signature ? 'sgChange' : 'sgAdd')}</button>${s.signature ? `<button type="button" class="btn danger" id="sgDel">${icon('trash')} ${t('sgRemove')}</button>` : ''}</div>
      </section>

      <section class="card" id="lists"><div class="card-head"><h2>${icon('edit').replace('<svg', '<svg width="20" height="20" style="vertical-align:-4px;margin-right:6px"')}${t('customize')}</h2></div><div id="listEditor"></div></section>

      <section class="card" id="binCard"><div class="card-head"><h2>♻️ ${t('recycleBin')}</h2><span class="badge" id="binCount"></span></div><div id="binBody"></div></section>

      <section class="card"><div class="card-head"><h2>${t('aboutApp')}</h2></div>
        <dl class="kv small"><dt>Version</dt><dd>${ctx.APP_VERSION}</dd><dt>©</dt><dd>${new Date().getFullYear()} Pranshu Layek</dd><dt>${t('device')}</dt><dd style="font-family:var(--mono)">${esc(S.deviceId.slice(0, 8))}</dd><dt>Data</dt><dd>${t('savedOnDevice')}</dd><dt>${t('thanksLabel')}</dt><dd>❤️ Pranshu Layek ❤️</dd></dl>
        <div class="btn-row" style="margin-top:14px"><button class="btn soft" id="legalBtn">⚖️ ${t('legalTitle')}</button></div>
        <div class="btn-row" style="margin-top:14px"><button class="btn soft" id="chkUpd">${icon('refresh')} ${t('checkUpdates')}</button><button class="btn" id="reloadApp">${icon('refresh')} ${t('reloadApp')}</button></div>
        <p class="hint" id="updMsg" style="margin-top:8px">${t('updates')}: the app checks automatically when opened and every 30 minutes, then updates itself and tells you.</p>
        <div class="btn-row" style="margin-top:14px"><button class="btn danger" id="erase">${icon('trash')} ${t('eraseAll')}</button></div>
      </section>
    </div></div>`;

  v.querySelector('#openLook').onclick = () => ctx.openLook();
  v.querySelector('#legalBtn').onclick = () => modal({ title: t('legalTitle'), body: t('legalHtml') + `<p class="legal-c">© ${new Date().getFullYear()} Pranshu Layek. All rights reserved.<br>Factory Manager Pro v${ctx.APP_VERSION}. See LICENSE.txt.</p>`, wide: true });
  v.querySelectorAll('[data-lang]').forEach((x) => { x.onclick = () => { setLang(x.dataset.lang); ctx.refreshShell(); }; });

  const ib = v.querySelector('#installBox');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  ib.innerHTML = standalone ? `<div class="banner good" style="margin:0">${icon('check').replace('<svg', '<svg width="18" height="18"')} ${t('installed')} — running as an app.</div>`
    : ctx.canInstall() ? `<p class="muted small">Install for a full-screen app with its own icon. It opens instantly and works without internet.</p><div class="btn-row" style="margin-top:12px"><button class="btn primary" data-install-here>${icon('install')} ${t('install')}</button></div>`
      : `<p class="muted small">To install: in Chrome/Edge open the browser menu (⋮) → <b>Install app</b> / <b>Add to Home screen</b>. On iPhone: Safari → Share → <b>Add to Home Screen</b>. The Install button appears at the top automatically when your browser allows it, and disappears once installed.</p>`;
  ib.querySelector('[data-install-here]')?.addEventListener('click', async () => { await ctx.doInstall(); ctx.rerender(); });

  v.querySelector('#exp').onclick = async () => {
    window.fmpBusy?.(true);
    let data; try { data = await exportBackup(S.repo.store, S.ns, { includePhotos: v.querySelector('#incPh').checked }); } finally { window.fmpBusy?.(false); }
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const protect = v.querySelector('#encBk').checked;
    if (protect) {
      const pw = v.querySelector('#encPw').value;
      try { data = await encryptJSON(data, pw); } catch (err) { toast(err.message, 'bad'); v.querySelector('#encPw').focus(); return; }
    }
    download(`FactoryManagerPro_backup_${stamp}${protect ? '_protected' : ''}.json`, JSON.stringify(data), 'application/json');
    ctx.markBackedUp();
    toast('Backup downloaded — keep it somewhere safe', 'good');
    ctx.rerender();
  };
  v.querySelector('#encBk').onchange = (e) => { v.querySelector('#encPwBox').hidden = !e.target.checked; if (e.target.checked) v.querySelector('#encPw').focus(); };
  v.querySelector('#imp').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      let obj = JSON.parse(await file.text());
      if (obj.encrypted) {
        obj = await new Promise((resolve) => {
          let done = false;
          const m = modal({ title: '🔐 ' + t('backupPassword'), body: `<p class="muted">This backup is password-protected.</p><div class="field" style="margin-top:12px"><label>${t('backupPassword')}</label><input type="password" name="pw" autocomplete="off"></div>`, submitLabel: t('unlock'),
            onSubmit: async (f) => { const o = await decryptJSON(obj, f.pw.value); done = true; resolve(o); } });
          const ob = new MutationObserver(() => { if (!document.body.contains(m.el)) { ob.disconnect(); if (!done) resolve(null); } });
          ob.observe(document.body, { childList: true });
        });
        if (!obj) return;
      }
      if (!(await confirmBox(t('importJson'), `Merge the backup from ${obj.exportedAt ? new Date(obj.exportedAt).toLocaleString() : 'this file'} into this device? Newer entries win; nothing is deleted.`, 'Merge'))) return;
      window.fmpBusy?.(true);
      let r; try { r = await restoreBackup(S.repo.store, S.ns, obj); } finally { window.fmpBusy?.(false); }
      toast(`Restored ${r.written} record(s), ${r.photos} photo(s); ${r.skipped} already up to date`, 'good');
    } catch (err) { toast(err instanceof SyntaxError ? 'This file is not a valid backup (JSON) file' : err.message, 'bad'); } finally { e.target.value = ''; }
  };
  navigator.storage?.estimate?.().then(async (est) => {
    const persisted = await navigator.storage.persisted?.();
    const el = v.querySelector('#storageInfo'); if (!el) return;
    el.innerHTML = `${t('storage')}: ${(est.usage / 1048576).toFixed(1)} MB used · Protected storage: <b>${persisted ? 'on ✓' : 'not granted — install the app and keep backups'}</b> · Last backup: <b>${b.last ? new Date(b.last).toLocaleString() : 'never'}</b>`;
  });

  v.querySelector('#swCalcNotes').onchange = async (e) => { await S.repo.saveSettings({ calcNotes: e.target.checked }); ctx.refreshShell?.(); toast(e.target.checked ? '✓ ' + t('cxNotes') : 'OK', 'good'); };
  v.querySelector('#swPaidFrom').onchange = async (e) => { await S.repo.saveSettings({ showPaidFrom: e.target.checked }); ctx.refreshShell?.(); toast(e.target.checked ? '✓ ' + t('paidFromOption') : t('paidFromOption') + ' — off', 'good'); };
  v.querySelectorAll('[name=defWallet]').forEach((r) => { r.onchange = async () => { await S.repo.saveSettings({ defaultWallet: r.value }); S.settings.defaultWallet = r.value; if (S.ui.tracker) S.ui.tracker.wallet = r.value; toast(r.value === 'owner' ? `👤 ${t('myPocket')}` : `🏭 ${t('factoryCash')}`, 'good'); }; });
  const prof = v.querySelector('#profile');
  prof.querySelector('#rmLogo')?.addEventListener('click', async () => { await S.repo.saveSettings({ logo: '' }); toast('Logo removed'); });
  prof.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const patch = { factoryName: prof.factoryName.value.trim(), factoryAddress: prof.factoryAddress.value.trim(), factoryPhone: prof.factoryPhone.value.trim() };
      if (prof.logo.files[0]) patch.logo = await compressImage(prof.logo.files[0], 256, 0.85);
      await S.repo.saveSettings(patch); toast('Profile saved', 'good');
      await ctx.refreshShell();
    } catch (err) { toast(err.message, 'bad'); }
  };
  paperCard(v.querySelector('#paperCard'), ctx);
  listEditor(v.querySelector('#listEditor'), ctx);
  if (S.ui.lists?.scroll) { S.ui.lists.scroll = false; setTimeout(() => v.querySelector('#lists')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); }
  v.querySelector('#swSound').onchange = (e) => { ctx.prefs.set('sound', e.target.checked); if (e.target.checked) ctx.fx.success(); };
  v.querySelector('#swHaptic').onchange = (e) => { ctx.prefs.set('haptic', e.target.checked); if (e.target.checked) ctx.fx.success(); };

  securityCard(v.querySelector('#secBody'), ctx);
  syncCard(v.querySelector('#syncBody'), ctx);
  binCard(v.querySelector('#binBody'), ctx);
  v.querySelector('#reloadApp').onclick = () => location.reload();
  v.querySelector('#chkUpd').onclick = async (e) => {
    const btn = e.currentTarget; const msg = v.querySelector('#updMsg'); btn.disabled = true; msg.textContent = '⏳ …';
    const r = await ctx.checkForUpdate();
    msg.textContent = r === 'updating' ? `✨ ${t('newVersion')} — downloading, the app will reload by itself.` : r === 'latest' ? `✅ ${t('upToDate')} (v${ctx.APP_VERSION})` : 'Updates need the app to be opened from its website (not a file).';
    btn.disabled = false; ctx.fx[r === 'latest' ? 'success' : 'tap']();
  };
  v.querySelector('#erase').onclick = () => {
    modal({
      title: t('eraseAll'), submitLabel: t('eraseAll'),
      body: `<div class="banner bad">This permanently deletes every worker, entry, payment and expense <b>on this device</b>. Download a backup first if you may need it. If device sync is on, this device is disconnected first — your cloud copy and other devices keep their data.</div><div class="field"><label>Type <b>ERASE</b> to confirm</label><input name="c" autocomplete="off"></div>`,
      onSubmit: async (f) => {
        if (f.c.value.trim() !== 'ERASE') throw new Error('Type ERASE in capital letters to confirm');
        await S.repo.store.eraseAll(S.ns); await Lock.disable(S.repo.store); try { localStorage.removeItem('fmp.lastBackup'); } catch { /* */ }
        toast('All data erased'); setTimeout(() => location.reload(), 400);
      },
    });
  };
}




// ---------------------------------------------------------------- security card
function pinFields(names) {
  return names.map(([n, l]) => `<div class="field"><label>${l}</label><input type="password" name="${n}" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></div>`).join('');
}
function showRecovery(code) {
  return new Promise((resolve) => {
    modal({
      title: `🔑 ${t('recoveryCode')}`, submitLabel: 'Done',
      body: `<p>Write this code down or save it somewhere safe (not on this phone only). It is the <b>only way</b> to reset a forgotten PIN.</p>
        <div class="recovery-box" style="margin:16px 0">${code}</div>
        <div class="btn-row"><button type="button" class="btn sm" data-copy>${icon('check')} Copy</button><button type="button" class="btn sm" data-dl>${icon('download')} Save as file</button></div>
        <label class="check-row" style="margin-top:10px"><input type="checkbox" name="ok"> I have saved my recovery code</label>`,
      onOpen: (f) => {
        f.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(code); toast('Copied', 'good'); } catch { toast('Copy not allowed — write it down'); } };
        f.querySelector('[data-dl]').onclick = () => download('FactoryManagerPro_recovery_code.txt', `Factory Manager Pro — PIN recovery code\n\n${code}\n\nKeep this safe. Anyone with this code and your device can reset the PIN.\n`, 'text/plain');
      },
      onSubmit: (f) => { if (!f.ok.checked) throw new Error('Tick the box after saving the code'); resolve(); },
    });
  });
}
async function securityCard(box, ctx) {
  const { S, store } = ctx;
  const cfg = await Lock.config(store);
  const on = Boolean(cfg?.enabled);
  const badge = document.getElementById('pinBadge'); if (badge) { badge.textContent = on ? t('pinOn') : t('pinOff'); badge.className = `badge ${on ? 'good' : ''}`; }
  if (!on) {
    box.innerHTML = `<p class="muted small">Ask for a 4–6 digit PIN every time the app opens. Keeps workers’ payments and your personal expenses private if someone else uses this phone or PC.</p>
      <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="pinSet">${icon('lock')} ${t('setPin')}</button></div>`;
    box.querySelector('#pinSet').onclick = () => modal({
      title: `🔒 ${t('setPin')}`, submitLabel: t('setPin'),
      body: `<div class="form">${pinFields([['p1', 'New PIN (4–6 digits)'], ['p2', 'Repeat PIN']])}</div><p class="hint" style="margin-top:10px">You will get a recovery code in the next step.</p>`,
      onSubmit: async (f) => {
        if (!validPin(f.p1.value)) throw new Error('PIN must be 4 to 6 digits');
        if (f.p1.value !== f.p2.value) throw new Error('The two PINs don’t match');
        const code = await Lock.setPin(store, f.p1.value);
        await ctx.refreshLock(); setTimeout(async () => { await showRecovery(code); toast(`${t('pinOn')} 🔒`, 'good'); securityCard(box, ctx); }, 220);
      },
    });
    return;
  }
  box.innerHTML = `<div class="field"><label>${t('autoLock')}</label><select id="autoLock">${AUTO_LOCK_OPTIONS.map((m) => `<option value="${m}" ${cfg.autoLock === m ? 'selected' : ''}>${m === 0 ? t('immediately') : t('afterMin').replace('{n}', m)}</option>`).join('')}</select><small class="hint" style="display:block;margin-top:6px">${t('autoLockHint')}</small></div>
    <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="pinLock">${icon('lock')} ${t('lockNow')}</button><button class="btn" id="pinChange">${icon('key')} ${t('changePin')}</button><button class="btn" id="pinRec">${icon('shield')} ${t('newRecovery')}</button><button class="btn danger" id="pinOff">${t('removePin')}</button></div>
    <p class="hint" style="margin-top:10px">The PIN stops other people from opening the app on this device. For files you send or store elsewhere, use “Protect backup with a password” below.</p>`;
  box.querySelector('#autoLock').onchange = async (e) => { await Lock.setAutoLock(store, +e.target.value); await ctx.refreshLock(); toast('Saved', 'good'); };
  box.querySelector('#pinLock').onclick = () => ctx.lockApp();
  const needPin = (title, extra, action) => modal({
    title, body: `<div class="form">${pinFields([['cur', 'Current PIN'], ...extra])}</div>`,
    onSubmit: async (f) => { const r = await Lock.check(store, f.cur.value); if (!r.ok) throw new Error(r.waitMs ? `Too many wrong tries — wait ${Math.ceil(r.waitMs / 1000)} s` : t('wrongPin')); await action(f); },
  });
  box.querySelector('#pinChange').onclick = () => needPin(t('changePin'), [['p1', 'New PIN'], ['p2', 'Repeat new PIN']], async (f) => {
    if (!validPin(f.p1.value)) throw new Error('PIN must be 4 to 6 digits');
    if (f.p1.value !== f.p2.value) throw new Error('The two PINs don’t match');
    await Lock.setPin(store, f.p1.value, { keepRecovery: true }); toast('PIN changed', 'good');
  });
  box.querySelector('#pinRec').onclick = () => needPin(t('newRecovery'), [], async () => { const code = await Lock.newRecovery(store); setTimeout(() => showRecovery(code), 220); });
  box.querySelector('#pinOff').onclick = () => needPin(t('removePin'), [], async () => { await Lock.disable(store); await ctx.refreshLock(); toast(t('pinOff')); securityCard(box, ctx); });
}


// ---------------------------------------------------------------- recycle bin
const BIN_ICON = { workers: 'users', production: 'box', payments: 'wallet', expenses_factory: 'receipt', expenses_personal: 'user', cashbook: 'book', attendance: 'calendar', sales: 'bag', sale_receipts: 'cash', stock_items: 'layers', stock_moves: 'truck' };
async function binCard(box, ctx) {
  const { S } = ctx;
  const bin = await S.repo.recycleBin();
  const cnt = document.getElementById('binCount'); if (cnt) cnt.textContent = bin.length ? `${bin.length}` : '';
  if (!bin.length) { box.innerHTML = `<p class="muted small">${t('binEmpty')} ✨ — deleted workers, entries, payments and expenses appear here so you can bring them back.</p>`; return; }
  const when = (iso) => { try { return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  box.innerHTML = `<div class="list-items">${bin.slice(0, 50).map((e) => `<div class="bin-item"><span class="k-ico" style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--bad-soft);color:var(--bad);flex:none">${icon(BIN_ICON[e.main] || 'trash').replace('<svg', '<svg width="17" height="17"')}</span>
      <div class="bi-main"><b>${esc(e.label)}</b><small>${t('deletedMsg')} ${esc(when(e.deletedAt))}${e.items.length > 1 ? ` · ${e.items.length} records` : ''}</small></div>
      <button class="btn sm soft" data-restore="${esc(e.group)}">${icon('undo')} ${t('restore')}</button>
      <button class="btn sm icon del" data-forever="${esc(e.group)}" aria-label="${t('deleteForever')}" title="${t('deleteForever')}">${icon('trash')}</button></div>`).join('')}</div>
    ${bin.length > 50 ? `<p class="hint" style="margin-top:8px">Showing the latest 50 of ${bin.length}.</p>` : ''}
    <div class="btn-row" style="margin-top:12px"><div class="spacer"></div><button class="btn danger" id="emptyBin">${icon('trash')} ${t('emptyBin')}</button></div>`;
  box.querySelectorAll('[data-restore]').forEach((b) => b.onclick = async () => { try { const n = await S.repo.restoreDeleted(b.dataset.restore); toast(`${t('restoredMsg')}${n > 1 ? ` · ${n} records` : ''}`, 'good'); } catch (e) { toast(e.message, 'bad'); } });
  box.querySelectorAll('[data-forever]').forEach((b) => b.onclick = async () => {
    if (!(await confirmBox(t('deleteForever'), 'This removes it permanently from this device. It cannot be undone (older backup files still contain it).', t('deleteForever')))) return;
    await S.repo.deleteForever(b.dataset.forever); toast(t('deletedMsg'));
  });
  box.querySelector('#emptyBin').onclick = async () => {
    if (!(await confirmBox(t('emptyBin'), `Permanently remove all ${bin.length} item(s) in the recycle bin? This cannot be undone.`, t('emptyBin')))) return;
    for (const e of bin) await S.repo.deleteForever(e.group);
    toast(t('binEmpty'));
  };
}

// ---------------------------------------------------------------- device sync
const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Factory%20Manager%20Pro%20sync';
export function ago(iso) {
  if (!iso) return '—';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return t('justNow'); const m = Math.round(s / 60); if (m < 60) return `${m} ${t('minAgo')}`;
  const h = Math.round(m / 60); if (h < 24) return `${h} ${t('hrAgo')}`; return new Date(iso).toLocaleString();
}
async function syncCard(box, ctx) {
  const { S } = ctx; const sync = S.sync; const store = S.repo.store; globalThis.__fmpStore = store;
  const cfg = await sync.config(); const st = sync.state; const last = await store.getMeta('syncLast', null);
  const head = (on) => `<div class="card-head"><h2>🔄 ${t('deviceSync')}</h2><span class="badge ${on ? (st.status === 'error' ? 'warn' : 'good') : ''}">${on ? (st.status === 'error' ? t('syncProblem') : t('on')) : t('off')}</span></div>`;
  const rerun = () => syncCard(box, ctx);
  if (!box._unsub) {
    box._unsub = sync.on((st2) => {
      if (!document.body.contains(box)) { box._unsub?.(); return; }
      const nowOn = st2.status !== 'off';
      // Connected and still connected: update only the changing bits (buttons stay where they are)
      if (box.dataset.mode === 'on' && nowOn) { patchConnected(box, st2); return; }
      if (box.querySelector('input:focus') || document.querySelector('.modal-bg')) return;
      if ((box.dataset.mode === 'on') !== nowOn || box.dataset.mode !== 'on') rerun();
    });
  }

  // ---------------- not connected
  box.dataset.mode = (cfg && (cfg.provider === 'google' || cfg.gistId)) ? 'on' : 'off';
  if (!(cfg && (cfg.provider === 'google' || cfg.gistId))) {
    const who = await signedInAs(store);
    if (who) { // signed in with Google, sync password still to be chosen
      box.innerHTML = `${head(false)}
        <div class="g-who"><span class="g-logo">G</span><div><small>${t('signedInAs')}</small><b>${esc(who.email || who.name || 'Google')}</b></div><button type="button" class="btn sm" id="gOut">${t('useAnotherAccount')}</button></div>
        <div id="gPw"><p class="hint">⏳ ${t('checkingCloud')}</p></div>`;
      box.querySelector('#gOut').onclick = async () => { await googleSignOut(store); rerun(); };
      let exists = null; let err = '';
      try { exists = Boolean(await new GoogleCloudProvider(store).readMeta()); } catch (e) { err = e.message; }
      const pw = box.querySelector('#gPw'); if (!pw) return;
      if (err) { pw.innerHTML = `<div class="banner warn">${esc(err)}</div><div class="btn-row"><button type="button" class="btn" id="gRetry">🔄 ${t('tryAgain')}</button></div>`; pw.querySelector('#gRetry').onclick = rerun; return; }
      pw.innerHTML = `<form id="gForm" class="form" autocomplete="off">
          <p class="full hint">${exists ? t('enterSyncPwExisting') : t('chooseSyncPwNew')}</p>
          <div class="field ${exists ? 'full' : ''}"><label>${t('syncPassword')}</label><input name="pw" type="password" autocomplete="${exists ? 'current-password' : 'new-password'}" minlength="6" required placeholder="${t('min6')}"></div>
          ${exists ? '' : `<div class="field"><label>${t('syncPassword2')}</label><input name="pw2" aria-label="Password again" type="password" autocomplete="new-password" minlength="6" required></div>`}
          <p class="hint full">${t('syncPwHint')}</p>
          <div class="btn-row full"><button class="btn primary" type="submit" id="gGo">🔄 ${t('connectSync')}</button></div>
          <p class="hint full err" id="gErr" hidden></p></form>`;
      const f = pw.querySelector('#gForm');
      f.onsubmit = async (e) => {
        e.preventDefault(); const er = f.querySelector('#gErr'); er.hidden = true;
        if (!exists && f.pw.value !== f.pw2.value) { er.textContent = t('pwMismatch'); er.hidden = false; return; }
        const btn = f.querySelector('#gGo'); btn.disabled = true; btn.textContent = `⏳ ${t('connecting')}`;
        try { const r = await sync.connectGoogle({ password: f.pw.value }); S.syncOn = true; ctx.fx?.success?.(); toast(`${t('syncConnected')}${r?.pulled ? ` · ${r.pulled} ${t('entriesReceived')}` : ''}`, 'good'); await ctx.reload(); rerun(); }
        catch (x) { er.textContent = x.message; er.hidden = false; btn.disabled = false; btn.textContent = `🔄 ${t('connectSync')}`; }
      };
      return;
    }
    box.innerHTML = `${head(false)}
      <p class="muted small">${t('syncIntroGoogle')}</p>
      ${cloudConfigured() ? `<button type="button" class="btn g-btn" id="gIn"><span class="g-logo">G</span> ${t('signInGoogle')}</button>
        <ul class="sync-points"><li>✅ ${t('gPoint1')}</li><li>🔐 ${t('gPoint2')}</li><li>🗓️ ${t('gPoint3')}</li><li>👥 ${t('gPoint4')}</li></ul>` : `<div class="banner warn">${t('googleNotSetUp')}</div>`}
      <details class="gh-alt"><summary>${t('useGithubInstead')}</summary>
        <ol class="sync-steps">
          <li><b>${t('syncStep1')}</b> <a href="https://github.com/signup" target="_blank" rel="noopener">github.com/signup</a> <span class="muted small">(${t('syncStep1b')})</span></li>
          <li><b>${t('syncStep2')}</b><div class="btn-row" style="margin:6px 0"><a class="btn sm" href="${TOKEN_URL}" target="_blank" rel="noopener">${icon('lock')} ${t('createKey')}</a></div><span class="muted small">${t('syncStep2b')}</span></li>
          <li><b>${t('syncStep3')}</b></li>
        </ol>
        <form id="syncForm" class="form" autocomplete="off" style="margin-top:6px">
          <div class="field full"><label>${t('githubKey')}</label><input name="token" type="password" autocomplete="off" spellcheck="false" placeholder="ghp_…" required></div>
          <div class="field"><label>${t('syncPassword')}</label><input name="pw" type="password" autocomplete="new-password" minlength="6" required placeholder="${t('min6')}"></div>
          <div class="field"><label>${t('syncPassword2')}</label><input name="pw2" aria-label="Password again" type="password" autocomplete="new-password" minlength="6" required></div>
          <p class="hint full">${t('syncPwHint')}</p>
          <div class="btn-row full"><button class="btn primary" type="submit" id="syncGo">🔄 ${t('connectSync')}</button></div>
          <p class="hint full err" id="syncErr" hidden></p>
        </form></details>`;
    box.querySelector('#gIn')?.addEventListener('click', () => { try { startGoogleSignIn(); } catch (x) { toast(x.message, 'bad'); } });
    const f = box.querySelector('#syncForm');
    f.onsubmit = async (e) => {
      e.preventDefault(); const err = box.querySelector('#syncErr'); err.hidden = true;
      if (f.pw.value !== f.pw2.value) { err.textContent = t('pwMismatch'); err.hidden = false; return; }
      const btn = box.querySelector('#syncGo'); btn.disabled = true; btn.textContent = `⏳ ${t('connecting')}`;
      try {
        const r = await sync.connect({ token: f.token.value, password: f.pw.value });
        S.syncOn = true; ctx.fx?.success?.();
        toast(`${t('syncConnected')}${r?.pulled ? ` · ${r.pulled} ${t('entriesReceived')}` : ''}`, 'good');
        await ctx.reload(); rerun();
      } catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; btn.textContent = `🔄 ${t('connectSync')}`; }
    };
    return;
  }

  // ---------------- connected
  const google = cfg.provider === 'google';
  const lastAt = st.lastSync || last?.at;
  box.innerHTML = `${head(true)}
    <div class="sync-state ${st.status}">
      <div><small>${google ? t('googleAccount') : t('connectedAs')}</small><b>${google ? esc(cfg.login || 'Google') : (cfg.login ? '@' + esc(cfg.login) : 'GitHub')}</b></div>
      <div><small>${t('thisDevice')}</small><b>${esc(cfg.device || '')}</b></div>
      <div><small>${t('lastSynced')}</small><b id="syncAgo">${st.status === 'syncing' ? `⏳ ${t('syncing')}` : esc(ago(lastAt))}</b></div>
    </div>
    <div id="syncErrBox">${errHtml(st, google)}</div>
    <p class="hint" id="syncLastDev" ${(st.lastDevice || last?.lastDevice) ? '' : 'hidden'}>${t('lastChangeFrom')}: ${esc(st.lastDevice || last?.lastDevice || '')}</p>
    <p class="muted small" style="margin-top:8px">${t('syncAuto')}</p>
    <div class="btn-row" style="margin-top:12px"><button class="btn primary" id="syncNow">🔄 ${t('syncNow')}</button><button class="btn" id="syncOff">${t('turnOffSync')}</button></div>
    ${google ? `<details class="bk-list" id="bkBox"><summary>🗓️ ${t('cloudBackups')} <span class="muted small">(${t('cloudBackupsHint')})</span></summary><div id="bkBody"><p class="hint">⏳</p></div></details>` : `<p class="hint">${t('githubNoBackups')}</p>`}`;
  bindAgain(box, store);
  box.querySelector('#syncNow').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try { const r = await sync.syncNow({ reason: 'manual' }); toast(r?.pulled ? `${t('synced')} · ${r.pulled} ${t('entriesReceived')}` : t('synced'), 'good'); }
    catch (x) { toast(x.message, 'bad'); }
    rerun();
  };
  box.querySelector('#syncOff').onclick = async () => {
    if (!(await confirmBox(t('turnOffSync'), t('turnOffSyncMsg'), t('turnOffSync')))) return;
    await sync.disconnect(); if (google) await googleSignOut(store); S.syncOn = false; toast(t('syncTurnedOff')); rerun();
  };
  const bk = box.querySelector('#bkBox');
  bk?.addEventListener('toggle', async () => {
    if (!bk.open) return;
    const body = bk.querySelector('#bkBody');
    let list = [];
    try { list = await sync.listBackups(); } catch (x) { body.innerHTML = `<div class="banner warn">${esc(x.message)}</div>`; return; }
    if (!list.length) { body.innerHTML = `<p class="hint">${t('noBackupsYet')}</p>`; return; }
    body.innerHTML = `<div class="table-wrap"><table><thead><tr><th>${t('date')}</th><th class="num hide-mobile">${t('entries')}</th><th></th></tr></thead><tbody>
      ${list.map((b, i) => `<tr><td><b>${esc(b.id)}</b><div class="small muted">${esc(b.device || '')}</div></td><td class="num hide-mobile">${Number(b.records) || '—'}</td>
        <td><div class="btn-row" style="flex-wrap:nowrap;justify-content:flex-end"><button type="button" class="btn sm" data-bdl="${i}" aria-label="${t('download')}" title="${t('download')}">${icon('download')}</button><button type="button" class="btn sm soft" data-brs="${i}">${icon('undo')} ${t('restore')}</button></div></td></tr>`).join('')}
      </tbody></table></div><p class="hint">${t('restoreHint')}</p>`;
    body.querySelectorAll('[data-bdl]').forEach((b) => { b.onclick = async () => {
      try {
        const it = list[+b.dataset.bdl]; const snap = await sync.readBackup(it);
        const collections = {}; for (const [c, r] of snap.records || []) (collections[c] ||= []).push(r);
        download(`FactoryManagerPro_cloud_backup_${it.id}.json`, JSON.stringify({ format: 'factory-manager-pro-backup', version: 1, exportedAt: snap.at || it.at, sourceNamespace: 'local', counts: Object.fromEntries(Object.entries(collections).map(([k, v]) => [k, v.length])), collections, blobs: [] }), 'application/json');
      } catch (x) { toast(x.message, 'bad'); }
    }; });
    body.querySelectorAll('[data-brs]').forEach((b) => { b.onclick = async () => {
      const it = list[+b.dataset.brs];
      if (!(await confirmBox(`${t('restore')} · ${it.id}`, t('restoreConfirm').replace('{d}', it.id), t('restore')))) return;
      try { const r = await sync.restoreBackup(it); toast(`${t('restoredMsg')} · ${it.id}${r.binned ? ` · ${r.binned} ${t('movedToBin')}` : ''}`, 'good'); await ctx.reload(); }
      catch (x) { toast(x.message, 'bad'); }
    }; });
  });
}

const errHtml = (st, google) => (st.error ? `<div class="banner ${st.status === 'offline' ? '' : 'warn'}" style="margin-top:10px">${esc(st.error)}${st.code === 'auth' && google ? ` <button type="button" class="btn sm" id="gAgain">${t('signInGoogle')}</button>` : ''}</div>` : '');
function bindAgain(box, store) { box.querySelector('#gAgain')?.addEventListener('click', async () => { await googleSignOut(store); try { startGoogleSignIn(); } catch (x) { toast(x.message, 'bad'); } }); }
/** Refresh status text / badge / error of the connected Sync card without redrawing its buttons. */
function patchConnected(box, st) {
  const ag = box.querySelector('#syncAgo'); if (ag) ag.textContent = st.status === 'syncing' ? `⏳ ${t('syncing')}` : ago(st.lastSync);
  const badge = box.querySelector('.card-head .badge'); if (badge) { badge.className = `badge ${st.status === 'error' ? 'warn' : 'good'}`; badge.textContent = st.status === 'error' ? t('syncProblem') : t('on'); }
  const stateBox = box.querySelector('.sync-state'); if (stateBox) stateBox.className = `sync-state ${st.status}`;
  const eb = box.querySelector('#syncErrBox'); const google = /Google/.test(box.querySelector('.sync-state small')?.textContent || '') || box.querySelector('#bkBox');
  if (eb) { const html = errHtml(st, Boolean(google)); if (eb.innerHTML !== html) { eb.innerHTML = html; bindAgain(box, globalThis.__fmpStore); } }
  const ld = box.querySelector('#syncLastDev'); if (ld && st.lastDevice) { ld.hidden = false; ld.textContent = `${t('lastChangeFrom')}: ${st.lastDevice}`; }
}

// ---------------------------------------------------------------- receipts and bills: design, words and signature
function paperCard(card, ctx) {
  const { S } = ctx; const img = card.querySelector('#ppPrev'); let set = S.settings; let n = 0;
  const sample = () => billPaper({ settings: set }, { billNo: 'SB-0001', date: isoDate(), customer: 'Anita Stores', mobile: '', items: [{ name: 'Kurta', qty: 40, unit: 'pieces', rate: 42000, total: 1680000 }, { name: 'Shirt', qty: 30, unit: 'pieces', rate: 31000, total: 930000 }], subtotal: 2610000, discount: 0, total: 2610000, received: 2610000, due: 0, payments: [], otherDues: [], notes: '' });
  const show = async () => { const k = ++n; const u = (await paperCanvas(sample(), { ...paperStyle(set), stamp: true, sign: set.signature || '' }, 1.4)).toDataURL('image/png'); if (k === n && img.isConnected) img.src = u; };
  const save = async (p) => { set = { ...set, ...p }; syncPicker(card, paperStyle(set)); show(); try { await S.repo.saveSettings(p); Object.assign(S.settings, p); } catch (e) { toast(e.message, 'bad'); } };
  card.addEventListener('click', (e) => { const b = e.target.closest('[data-pd],[data-pc]'); if (!b) return; if (b.dataset.pd) save({ paperDesign: b.dataset.pd }); else save({ paperColour: b.dataset.pc }); });
  card.querySelector('#ppWordsSw').onchange = (e) => save({ paperWords: e.target.checked });
  card.querySelector('#sgSet').onclick = () => signatureForm(ctx, () => ctx.rerender());
  const del = card.querySelector('#sgDel'); if (del) del.onclick = async () => { await S.repo.saveSettings({ signature: '' }); S.settings.signature = ''; toast(t('sgGone')); ctx.rerender(); };
  show();
}
