// PIN lock: keypad lock screen, auto-lock, lock-out after wrong attempts, recovery code reset.
// Stored in IndexedDB meta: only salted PBKDF2 hashes, never the PIN or the recovery code.
import { hashSecret, verifySecret, validPin, recoveryCode, normRecovery, lockoutMs } from './secure.js';
import { esc } from './util.js';
import { t, getLang } from './i18n.js';
import { icon } from './dom.js';
import { fx } from './feedback.js';
import { randomQuote } from './quotes.js';

export const AUTO_LOCK_OPTIONS = [0, 1, 5, 15, 30]; // minutes; 0 = as soon as you leave the app

export const Lock = {
  async config(store) { return store.getMeta('lock', null); },
  async enabled(store) { return Boolean((await store.getMeta('lock', null))?.enabled); },
  /** Turn on (or replace) the PIN. Returns a fresh recovery code to show once. */
  async setPin(store, pin, { keepRecovery = false } = {}) {
    if (!validPin(pin)) throw new Error('PIN must be 4 to 6 digits');
    const prev = await store.getMeta('lock', null);
    const code = keepRecovery && prev?.recovery ? null : recoveryCode();
    const cfg = { enabled: true, pin: await hashSecret(pin), len: String(pin).length, autoLock: prev?.autoLock ?? 1, recovery: code ? await hashSecret(code) : prev.recovery, setAt: new Date().toISOString() };
    await store.setMeta('lock', cfg); await store.setMeta('lockFail', { count: 0, until: 0 });
    return code;
  },
  async newRecovery(store) {
    const cfg = await store.getMeta('lock', null); if (!cfg?.enabled) throw new Error('PIN lock is off');
    const code = recoveryCode(); cfg.recovery = await hashSecret(code); await store.setMeta('lock', cfg); return code;
  },
  async disable(store) { await store.setMeta('lock', null); await store.setMeta('lockFail', { count: 0, until: 0 }); },
  async setAutoLock(store, min) { const cfg = await store.getMeta('lock', null); if (cfg) { cfg.autoLock = min; await store.setMeta('lock', cfg); } },
  /** Returns {ok} or {ok:false, waitMs, left}. Failed attempts survive reloads. */
  async check(store, pin) {
    const cfg = await store.getMeta('lock', null); if (!cfg?.enabled) return { ok: true };
    const fail = (await store.getMeta('lockFail', null)) || { count: 0, until: 0 };
    if (fail.until > Date.now()) return { ok: false, waitMs: fail.until - Date.now(), left: 0 };
    if (await verifySecret(pin, cfg.pin)) { await store.setMeta('lockFail', { count: 0, until: 0 }); return { ok: true }; }
    fail.count += 1; const wait = lockoutMs(fail.count); fail.until = wait ? Date.now() + wait : 0;
    await store.setMeta('lockFail', fail);
    return { ok: false, waitMs: wait, left: Math.max(0, 5 - fail.count) };
  },
  async checkRecovery(store, code) {
    const cfg = await store.getMeta('lock', null);
    return Boolean(cfg?.recovery) && verifySecret(normRecovery(code), cfg.recovery);
  },
};

/**
 * Show the full-screen lock. Resolves when unlocked.
 * opts: { store, factoryName, logo, onErase }
 */
export function showLockScreen({ store, factoryName = '', logo = '', onErase }) {
  return new Promise(async (resolve) => {
    document.querySelectorAll('.modal-bg, .drawer-bg').forEach((m) => m.remove());
    const root = document.getElementById('root');
    root.setAttribute('inert', ''); root.setAttribute('aria-hidden', 'true');
    const cfg = await Lock.config(store);
    const len = cfg?.len || 4;
    const q = randomQuote(getLang());
    const el = document.createElement('div');
    el.className = 'lock-screen'; el.id = 'lockScreen'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('enterPin'));
    el.innerHTML = `<div class="lock-card">
      <img class="lock-logo" src="${esc(logo || './icon-192.png')}" alt="">
      <h1>${esc(factoryName || 'Factory Manager Pro')}</h1>
      <p class="lock-quote"><span aria-hidden="true">${q.emoji}</span> ${esc(q.text)}</p>
      <div id="lockMain">
        <p class="lock-label">${icon('lock').replace('<svg', '<svg width="16" height="16"')} ${t('enterPin')}</p>
        <div class="pin-dots" aria-live="polite">${Array.from({ length: len }, () => '<i></i>').join('')}</div>
        <p class="lock-msg" role="alert"></p>
        <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('')}
          <button type="button" class="kp-text" data-forgot>${t('forgotPin')}</button><button type="button" data-k="0">0</button><button type="button" class="kp-icon" data-k="del" aria-label="Delete">⌫</button></div>
      </div>
      <div id="lockForgot" hidden></div>
    </div>`;
    document.body.appendChild(el);
    let pin = ''; let busy = false; let timer = null;
    const dots = el.querySelectorAll('.pin-dots i'); const msg = el.querySelector('.lock-msg');
    const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < pin.length));
    const done = () => {
      document.removeEventListener('keydown', onKey);
      el.classList.add('unlocking'); fx.success();
      root.removeAttribute('inert'); root.removeAttribute('aria-hidden');
      setTimeout(() => { el.remove(); resolve(); }, 380);
    };
    const countdown = (ms) => {
      clearInterval(timer); const end = Date.now() + ms;
      const tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (s <= 0) { clearInterval(timer); msg.textContent = ''; el.classList.remove('waiting'); return; } msg.textContent = `Too many wrong tries — wait ${s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`}`; };
      el.classList.add('waiting'); tick(); timer = setInterval(tick, 1000);
    };
    const submit = async () => {
      busy = true;
      const r = await Lock.check(store, pin);
      if (r.ok) { done(); return; }
      pin = ''; paint(); fx.error();
      const box = el.querySelector('.pin-dots'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      if (r.waitMs) countdown(r.waitMs); else msg.textContent = `${t('wrongPin')}${r.left ? ` · ${r.left} tries left` : ''}`;
      busy = false;
    };
    const press = (k) => {
      if (busy || el.classList.contains('waiting')) return;
      if (k === 'del') { pin = pin.slice(0, -1); paint(); return; }
      if (pin.length >= len) return;
      pin += k; paint(); msg.textContent = '';
      if (pin.length === len) setTimeout(submit, 120);
    };
    el.querySelector('.keypad').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
    const onKey = (e) => {
      if (!document.getElementById('lockMain') || el.querySelector('#lockMain').hidden) return;
      if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del');
    };
    document.addEventListener('keydown', onKey);
    const fail = await store.getMeta('lockFail', null);
    if (fail?.until > Date.now()) countdown(fail.until - Date.now());

    // ---------- forgot PIN ----------
    el.querySelector('[data-forgot]').onclick = () => {
      const main = el.querySelector('#lockMain'); const fg = el.querySelector('#lockForgot');
      main.hidden = true; fg.hidden = false;
      fg.innerHTML = `<form class="lock-form" novalidate>
        <p class="lock-label">${icon('key').replace('<svg', '<svg width="16" height="16"')} ${t('recoveryCode')}</p>
        <input name="code" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false">
        <input name="p1" type="password" inputmode="numeric" maxlength="6" placeholder="New PIN (4–6 digits)">
        <input name="p2" type="password" inputmode="numeric" maxlength="6" placeholder="Repeat new PIN">
        <p class="lock-msg" role="alert"></p>
        <button class="btn primary" type="submit">${t('unlock')}</button>
        <button class="btn ghost" type="button" data-back>${t('cancel')}</button>
        <details class="lock-help"><summary>No recovery code?</summary>
          <p>Without the PIN or the recovery code the data on this device cannot be opened. You can erase this device and then restore your latest backup file (Settings → Restore). Backups made with a password need that password.</p>
          <button class="btn danger" type="button" data-erase>Erase this device…</button></details>
      </form>`;
      const f = fg.querySelector('form'); const m = f.querySelector('.lock-msg');
      f.code.focus();
      f.querySelector('[data-back]').onclick = () => { fg.hidden = true; main.hidden = false; };
      f.onsubmit = async (e) => {
        e.preventDefault(); m.textContent = '';
        if (!validPin(f.p1.value)) { m.textContent = 'PIN must be 4 to 6 digits'; fx.error(); return; }
        if (f.p1.value !== f.p2.value) { m.textContent = 'The two PINs don’t match'; fx.error(); return; }
        if (!(await Lock.checkRecovery(store, f.code.value))) { m.textContent = 'That recovery code is not correct'; fx.error(); return; }
        await Lock.setPin(store, f.p1.value, { keepRecovery: true });
        done();
      };
      f.querySelector('[data-erase]').onclick = async () => {
        const typed = prompt('This deletes ALL data on this device. Type ERASE to continue.');
        if (typed !== 'ERASE') return;
        await onErase?.();
      };
    };
  });
}
