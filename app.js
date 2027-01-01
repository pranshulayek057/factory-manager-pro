// Factory Manager Pro — app shell (no login: all data lives on this device), routing, themes, install.
import { installDateBox } from './datebox.js';
import { installCalcBox } from './calcbox.js';
import { LocalStore, COLLECTIONS, NS } from './db.js';
import { Repo } from './repo.js';
import { debounce, esc, isoDate } from './util.js';
import { t, setLang, getLang } from './i18n.js';
import { icon, $, toast, destroyCharts, modal, countUp, watchScrollers, swipeClose, guardBack, linkLabels, goTo, installBack } from './dom.js';
import { Sync } from './sync.js';
import { isSignInReturn, finishGoogleSignIn } from './gcloud.js';
import { installGlobalFeedback, fx, prefs } from './feedback.js';
import { Lock, showLockScreen } from './lock.js';
import { buildFx, fillHeroFx, wireFx, FESTS } from './fest.js';

export const APP_VERSION = '2.15.0';
import { VIEWS } from './views.js';
import { productionForm } from './production.js';
import { paymentForm } from './payments.js';
import { expenseForm } from './expenses.js';
import { personalForm } from './personal.js';
import { workerForm } from './workers.js';
import { saleForm } from './sales.js';
import { setWalletMode } from './common.js';
import { purchaseForm, stockMoveForm } from './inventory.js';

export const store = new LocalStore();
export const S = { ns: NS, repo: null, deviceId: '', data: {}, settings: null, workerMap: {}, ui: {} };

const NAV = [
  ['main', [['overview', 'home'], ['dues', 'clock'], ['attendance', 'calendar'], ['production', 'box'], ['payments', 'wallet'], ['salary', 'rupee']]],
  ['trade', [['sales', 'bag'], ['inventory', 'layers']]],
  ['money', [['expenseLedger', 'ledger'], ['factoryExpenses', 'receipt'], ['personalExpenses', 'user'], ['myMoney', 'swap'], ['reports', 'book']]],
  ['manage', [['workers', 'users'], ['settings', 'gear']]],
];
const ROUTES = { overview: 'overview', workers: 'workers', attendance: 'attendance', production: 'production', payments: 'payments', salary: 'salary', factoryExpenses: 'expenses', personalExpenses: 'personal', reports: 'reports', settings: 'settings', sales: 'sales', myMoney: 'mymoney', inventory: 'inventory', expenseLedger: 'ledger', dues: 'dues' };
const route = () => { const r = (location.hash || '#/overview').slice(2).split('?')[0]; return Object.keys(ROUTES).find((k) => ROUTES[k] === r) || 'overview'; };
const ls = { get: (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

// ---------------------------------------------------------------- themes (Look & feel)
// One system: fmp.theme (light | dark, missing = Auto), fmp.accent (missing = Classic), fmp.fest (auto | off | festival, missing = auto).
// js/theme-boot.js applies the same keys before the first paint and owns the festival calendar (window.fmpFestNow).
const ACCENTS = { classic: ['#4f46e5', '#c026d3'], sunset: ['#ea580c', '#e11d48'], ocean: ['#0369a1', '#0d9488'], forest: ['#15803d', '#ca8a04'], royal: ['#7e22ce', '#d97706'], rose: ['#e11d48', '#fb923c'], mint: ['#0d9488', '#10b981'], gold: ['#b45309', '#ca8a04'] };
const FEST_ICON = { newyear: '🎆', sankranti: '🪁', tiranga: '🇮🇳', holi: '🎨', rakhi: '🎀', ganesh: '🌼', durga: '🌺', diwali: '🪔', christmas: '🎄', monsoon: '🌧️', sale: '🛒' };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };
export const theme = {
  mode: () => { const m = ls.get('fmp.theme'); return m === 'light' || m === 'dark' ? m : 'auto'; },
  accent: () => { const a = ls.get('fmp.accent'); return ACCENTS[a] && a !== 'classic' ? a : 'classic'; },
  /** what the person picked: auto | off | a festival. An unknown stored value shows nothing (treated as Off). */
  festPick: () => { const f = ls.get('fmp.fest') || 'auto'; return f === 'off' || f === 'auto' || FESTS.includes(f) ? f : 'off'; },
  /** the festival look showing right now ('' = none) */
  fest: () => { const f = theme.festPick(); const F = f === 'auto' ? (window.fmpFestNow ? window.fmpFestNow() : '') : (f === 'off' ? '' : f); return FESTS.includes(F) ? F : ''; },
  resolved: () => { const m = theme.mode(); return m === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : m; },
  festMsg: () => { const F = theme.fest(); return F ? `${FEST_ICON[F]} ${t('fm_' + F)}` : ''; },
  apply() {
    const root = document.documentElement, F = theme.fest(), A = theme.accent();
    root.dataset.theme = theme.resolved();
    if (A === 'classic') root.removeAttribute('data-accent'); else root.dataset.accent = A;
    if (F) root.dataset.fest = F; else root.removeAttribute('data-fest');
    const pri = getComputedStyle(root).getPropertyValue('--pri').trim() || '#4f46e5';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.resolved() === 'dark' ? '#0b1020' : pri);
    if (F !== theme._fx) { theme._fx = F; buildFx(F); }
    renderFestBar();
  },
  /** Change with a smooth cross-fade where the browser supports View Transitions. Defaults remove their key. */
  set(patch) {
    if (patch.mode) { if (patch.mode === 'auto') lsDel('fmp.theme'); else ls.set('fmp.theme', patch.mode); }
    if (patch.accent) { if (patch.accent === 'classic') lsDel('fmp.accent'); else ls.set('fmp.accent', patch.accent); }
    if (patch.fest) { if (patch.fest === 'auto') lsDel('fmp.fest'); else ls.set('fmp.fest', patch.fest); }
    const go = () => { theme.apply(); renderShell(); renderView(false); };
    // light/dark gets a soft cross-fade; colour and festival changes apply at once (no full-page snapshot of a busy scene)
    if (patch.mode && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
  },
  ACCENTS, FEST_ICON, FESTS, _fx: null,
};
function renderFestBar() {
  const bar = document.getElementById('festBar'); if (!bar) return;
  const msg = theme.festMsg();
  bar.hidden = true; // the wish is shown only on Home, as a pill inside the hero
  bar.innerHTML = msg ? `<span>${esc(msg)}</span>` : '';
}

/** The Look & feel panel (header button and Settings both open this one panel). */
export function openLookPanel() {
  const opener = document.activeElement;
  const pressed = (on) => `aria-pressed="${on ? 'true' : 'false'}"`;
  const body = () => {
    const m = theme.mode(), a = theme.accent(), f = theme.festPick();
    return `<section><h3 id="lkMode">${esc(t('lightOrDark'))}</h3><div class="look-seg" role="group" aria-labelledby="lkMode">
        ${[['auto', '🌗', t('system')], ['light', '☀️', t('light')], ['dark', '🌙', t('dark')]].map(([k, e, l]) => `<button type="button" class="look-opt" data-lk-mode="${k}" ${pressed(m === k)}><span aria-hidden="true">${e}</span>${esc(l)}</button>`).join('')}</div></section>
      <section><h3 id="lkCol">${esc(t('colorTheme'))}</h3><div class="look-sw" role="group" aria-labelledby="lkCol">
        ${Object.entries(ACCENTS).map(([k, [c1, c2]]) => `<button type="button" class="look-opt" data-lk-accent="${k}" ${pressed(a === k)}><i class="sw" style="background:linear-gradient(135deg,${c1},${c2})" aria-hidden="true"></i>${esc(t(k))}</button>`).join('')}</div></section>
      <section><h3 id="lkFest">${esc(t('festivalLook'))}</h3><div class="look-fest" role="group" aria-labelledby="lkFest">
        ${['auto', 'off', ...FESTS].map((k) => `<button type="button" class="look-opt" data-lk-fest="${k}" ${pressed(f === k)}>${k === 'auto' ? esc(t('system')) : k === 'off' ? esc(t('off')) : `<span aria-hidden="true">${FEST_ICON[k]}</span>${esc(t('f_' + k))}`}</button>`).join('')}</div>
        <p class="look-note">${esc(t('festNote'))}</p></section>`;
  };
  const mo = modal({ title: t('lookFeel'), body: `<div class="look-body">${body()}</div>` });
  mo.el.classList.add('look'); mo.el.closest('.modal-bg').classList.add('look-bg');
  const refresh = () => { const box = mo.el.querySelector('.look-body'); const k = document.activeElement?.closest('[data-lk-mode],[data-lk-accent],[data-lk-fest]'); const sel = k ? [...k.attributes].find((x) => x.name.startsWith('data-lk-')) : null; box.innerHTML = body(); if (sel) box.querySelector(`[${sel.name}="${sel.value}"]`)?.focus({ preventScroll: true }); };
  mo.el.addEventListener('click', (e) => {
    const b = e.target.closest('.look-opt'); if (!b) return;
    if (b.dataset.lkMode) theme.set({ mode: b.dataset.lkMode });
    else if (b.dataset.lkAccent) { theme.set({ accent: b.dataset.lkAccent }); if (theme.fest()) toast(t('festOnToast')); }
    else if (b.dataset.lkFest) theme.set({ fest: b.dataset.lkFest });
    refresh();
  });
  // focus: the chosen Light/Dark button on PC; give focus back to the opener when the panel closes
  if (!matchMedia('(pointer: coarse)').matches) requestAnimationFrame(() => mo.el.querySelector('[data-lk-mode][aria-pressed="true"]')?.focus({ preventScroll: true }));
  const bg = mo.el.closest('.modal-bg');
  const obs = new MutationObserver(() => { if (!bg.isConnected) { obs.disconnect(); const tb = document.getElementById('themeBtn'); (opener && opener.isConnected ? opener : tb)?.focus?.({ preventScroll: true }); } });
  obs.observe(document.body, { childList: true });
  return mo;
}

/* ---- pause decorations while the app works: counter, hidden tab, long lists ---- */
let busyN = 0;
window.fmpBusy = (on) => { busyN = Math.max(0, busyN + (on ? 1 : -1)); document.documentElement.classList.toggle('fmp-busy', busyN > 0); };
document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('fmp-hidden', document.hidden));
// the auto festival changes by itself at midnight (checked every minute; cheap)
setInterval(() => { if (theme.festPick() === 'auto' && theme.fest() !== theme._fx) { theme.apply(); if (route() === 'overview') renderView(false); } }, 60000);

theme.apply();
wireFx();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (theme.mode() === 'auto') { theme.apply(); renderShell(); renderView(false); } });
setLang(getLang());

// ---------------------------------------------------------------- install (PWA)
let deferredPrompt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isPhone = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820);
let installedApp = false; // Chrome can tell that the app is installed even when it is opened in the browser
navigator.getInstalledRelatedApps?.().then((l) => { installedApp = l.some((a) => a.platform === 'webapp'); updateInstallUI(); }).catch(() => {});
export const canInstall = () => !isStandalone() && !installedApp && (Boolean(deferredPrompt) || (isIOS() && /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent)));
const showInstall = () => isPhone() && canInstall(); // header and menu button: phones only; on a PC the app is installed from Settings
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; updateInstallUI(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; installedApp = true; document.querySelector('.inst-modal')?.parentElement?.dispatchEvent(new Event('sheet-close')); updateInstallUI(); toast(t('installed') + ' ✓', 'good'); });
matchMedia('(display-mode: standalone)').addEventListener?.('change', updateInstallUI);
function updateInstallUI() { document.querySelectorAll('[data-install]').forEach((b) => b.classList.toggle('hidden', !showInstall())); askInstall(); }
/* Phones where the app is not installed: a short invitation, at most once a day and only on Home. After "Not now" the header button stays. */
let askTimer = 0;
function askInstall() {
  clearTimeout(askTimer); if (!showInstall() || !S.repo) return;
  let last = ''; try { last = localStorage.getItem('fmp.instAsk') || ''; } catch { return; }
  if (last === isoDate()) return;
  const go = () => {
    if (!showInstall()) return;
    if (document.querySelector('.modal-bg') || S.locked || document.hidden || route() !== 'overview') { askTimer = setTimeout(go, 2000); return; }
    try { localStorage.setItem('fmp.instAsk', isoDate()); } catch { /* */ }
    const m = modal({ title: t('instTitle'), body: `<div class="inst-pop"><img src="./icon-192.png" width="72" height="72" alt=""><p>${esc(t('instLead'))}</p><ul>${['instB1', 'instB2', 'instB3'].map((k) => `<li>${icon('check')}<span>${esc(t(k))}</span></li>`).join('')}</ul></div>`,
      foot: `<button type="button" class="btn" data-close>${esc(t('instLater'))}</button><button type="button" class="btn primary" data-inst-go>${icon('install')} ${esc(t('install'))}</button>` });
    m.el.classList.add('inst-modal'); m.el.querySelector('[data-inst-go]').onclick = () => { m.close(); setTimeout(doInstall, 250); };
  };
  askTimer = setTimeout(go, 2500);
}
export async function doInstall() {
  if (deferredPrompt) {
    const p = deferredPrompt; deferredPrompt = null; updateInstallUI();
    p.prompt();
    const { outcome } = await p.userChoice.catch(() => ({ outcome: 'dismissed' }));
    if (outcome !== 'accepted') { deferredPrompt = null; }
    return;
  }
  if (isIOS()) {
    modal({ title: t('installIosTitle'), body: `<ol style="margin:0;padding-left:20px;line-height:2">
      <li>Tap the <b>Share</b> button <span aria-hidden="true">(□↑)</span> at the bottom of Safari</li><li>Scroll and tap <b>Add to Home Screen</b></li><li>Tap <b>Add</b> — the app icon appears on your home screen</li></ol>` });
  }
}

// ---------------------------------------------------------------- data
export async function loadData() {
  const data = {};
  for (const c of COLLECTIONS) if (c !== 'settings' && c !== 'audit_logs') data[c] = await store.getAll(S.ns, c);
  S.data = data;
  S.settings = await S.repo.settings();
  setWalletMode(S.settings.showPaidFrom);
  S.workerMap = Object.fromEntries(data.workers.map((w) => [w.id, w]));
}
const rerender = debounce(async () => { await loadData(); if (!document.querySelector('.modal-bg')) { renderView(false); renderStatus(); } else S.dirty = true; }, 120);
store.onChange(() => rerender());

// ---------------------------------------------------------------- backup status
export const backupInfo = () => {
  const last = ls.get('fmp.lastBackup');
  const has = Object.values(S.data).some((a) => a?.length);
  const days = last ? Math.floor((Date.now() - Date.parse(last)) / 86400000) : null;
  const due = has && (days === null || days >= 7) && !S.cloudBackups; // Google sync makes a cloud backup every day
  return { last, days, due, has };
};
export const markBackedUp = () => { ls.set('fmp.lastBackup', new Date().toISOString()); renderStatus(); };
// ---------------------------------------------------------------- device sync (automatic)
let syncTimer = null;
function scheduleSync(ms = 4000) {
  if (!S.syncOn) return;
  clearTimeout(syncTimer); syncTimer = setTimeout(() => { syncTimer = null; S.sync.syncNow(); }, ms);
}
function startSync() {
  const syncKind = async () => { const c = await S.sync.config(); S.cloudBackups = c?.provider === 'google'; };
  syncKind();
  S.sync.on((st) => { S.syncOn = st.status !== 'off'; syncKind().then(renderStatus); });
  store.onChange((e) => { if (e.type === 'commit' || e.type === 'import') scheduleSync(3000); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleSync(400);
    else if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; S.sync.syncNow(); } // send pending changes before the app goes to the background
  });
  addEventListener('online', () => scheduleSync(400));
  setInterval(() => { if (document.visibilityState === 'visible') scheduleSync(0); }, 60000);
  scheduleSync(800);
}
const agoShort = (iso) => { if (!iso) return ''; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? t('justNow') : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
function renderStatus() {
  if (S.syncOn && S.sync) {
    const st = S.sync.state; const chip = $('#statusChip'); if (!chip) return;
    const label = st.status === 'syncing' ? t('syncing') : st.status === 'error' ? t('syncProblem') : st.status === 'offline' ? t('offlineSaved') : st.lastSync ? `${t('synced')} ${agoShort(st.lastSync)}` : t('syncOnShort');
    chip.className = `chip sync ${st.status === 'error' ? 'warn' : st.status === 'syncing' ? 'busy' : ''}`;
    chip.innerHTML = `<span class="dot"></span><span class="lbl">☁ ${esc(label)}</span>`;
    chip.title = st.error || (st.lastSync ? `${t('lastSynced')}: ${new Date(st.lastSync).toLocaleString()}` : t('deviceSync'));
    chip.setAttribute('aria-label', label);
    return;
  }
  const b = backupInfo();
  const label = !b.has ? t('savedOnDevice') : b.due ? t('backupDue') : `${t('backedUp')} ${b.days === 0 ? t('today').toLowerCase() : `${b.days}d`}`;
  const chip = $('#statusChip');
  if (chip) {
    chip.className = `chip ${b.due ? 'warn' : ''}`;
    chip.innerHTML = `<span class="dot"></span><span class="lbl">${esc(label)}</span>`;
    chip.title = b.last ? `${t('backedUp')}: ${new Date(b.last).toLocaleString()}` : t('backupNever');
    chip.setAttribute('aria-label', label);
  }
  document.querySelectorAll('[data-sidecard]').forEach((el) => {
    el.innerHTML = `<div style="display:flex;align-items:center;gap:8px">${icon(b.due ? 'alert' : 'shield').replace('<svg', '<svg width="16" height="16"')}<b>${esc(b.due ? t('backupDue') : t('savedOnDevice'))}</b></div>
      <div class="side-sub">${b.last ? `${t('backedUp')}: ${esc(new Date(b.last).toLocaleDateString('en-IN'))}` : t('backupNever')}</div>`;
  });
}

// ---------------------------------------------------------------- shell
const navHtml = (cur) => NAV.map(([grp, items]) => `<div class="nav-label">${esc(t({ main: 'navMain', trade: 'navTrade', money: 'navMoney', manage: 'navManage' }[grp]))}</div>` +
  items.filter(([k]) => k !== 'myMoney' || S.settings?.showPaidFrom).map(([k, ic]) => `<a href="#/${ROUTES[k]}" data-k="${k}" class="${k === cur ? 'active' : ''}" title="${esc(t(k))}">${icon(ic)}<span>${esc(t(k))}</span></a>`).join('')).join('');
const sidebarHtml = (cur) => `<aside class="sidebar" aria-label="${esc(t('menu'))}">
    <div class="brand"><img class="brand-logo" src="${esc(S.settings?.logo || './icon-192.png')}" alt=""><div class="brand-txt"><div class="brand-name">${esc(S.settings?.factoryName || 'Factory Manager Pro')}</div><div class="brand-sub">Factory Manager Pro</div></div></div>
    <nav class="nav">${navHtml(cur)}</nav>
    <div class="side-foot">
      <div class="side-card" data-sidecard></div>
      <div class="side-row">
        <button class="side-btn install ${showInstall() ? '' : 'hidden'}" data-install type="button">${icon('install')}<span>${esc(t('install'))}</span></button>
        <button class="side-btn collapse-btn hide-mobile" type="button" aria-label="${esc(t('collapse'))}" title="${esc(t('collapse'))}">${icon('menu')}</button>
      </div>
      <div class="side-ver">v${APP_VERSION}</div>
    </div>
  </aside>`;

function renderShell() {
  const cur = route();
  document.getElementById('root').innerHTML = `<div class="mesh" aria-hidden="true"><i></i><i></i><i></i></div><a class="skip" href="#view">Skip to content</a>
  <div class="app ${ls.get('fmp.collapsed') === '1' ? 'collapsed' : ''}" id="app">
    ${sidebarHtml(cur)}
    <div class="main">
      <header class="topbar" id="topbar">
        <button class="btn icon ghost menu-btn" id="menuBtn" aria-label="${esc(t('menu'))}">${icon('menu')}</button>
        <div class="title-wrap"><h1 id="pageTitle">${esc(t(cur))}</h1><div class="crumb" id="crumb"></div></div>
        <div class="top-actions">
          <button class="chip install ${showInstall() ? '' : 'hidden'}" data-install type="button" aria-label="${esc(t('install'))}">${icon('install')}<span class="lbl">${esc(t('install'))}</span></button>
          <button class="chip" id="statusChip" type="button"></button>
          <button class="btn icon ghost ${S.lockOn ? '' : 'hidden'}" id="lockBtn" aria-label="${esc(t('lockNow'))}" title="${esc(t('lockNow'))}">${icon('lock')}</button>
          <button class="btn icon ghost" id="langBtn" aria-label="${esc(t('language'))}" title="English / हिन्दी">${icon('globe')}</button>
          <button class="btn icon ghost look-btn" id="themeBtn" type="button" aria-haspopup="dialog" aria-label="${esc(t('lookFeel'))}" title="${esc(t('lookFeel'))}"><span class="emo" aria-hidden="true">${theme.mode() === 'auto' ? '🌗' : theme.mode() === 'dark' ? '🌙' : '☀️'}</span></button>
        </div>
      </header>
      <div class="fest-bar" id="festBar" hidden></div>
      <main class="content" id="view" tabindex="-1"></main>
    </div>
    <nav class="bottomnav" aria-label="Quick navigation">
      ${[['overview', 'home', 'home'], ['sales', 'bag', 'sales']].map(([k, ic, l]) => `<a href="#/${ROUTES[k]}" data-k="${k}" class="${k === cur ? 'active' : ''}">${icon(ic)}<span>${esc(t(l))}</span></a>`).join('')}
      <div class="fab-slot"><button class="fab" id="fab" type="button" aria-label="${esc(t('quickAdd'))}">${icon('plus')}</button></div>
      ${[['inventory', 'layers', 'stock'], ['expenseLedger', 'ledger', 'ledgerShort']].map(([k, ic, l]) => `<a href="#/${ROUTES[k]}" data-k="${k}" class="${k === cur ? 'active' : ''}">${icon(ic)}<span>${esc(t(l))}</span></a>`).join('')}
    </nav>
  </div>`;
  bindShell(document);
  $('#menuBtn').onclick = openDrawer;
  $('#langBtn').onclick = () => { setLang(getLang() === 'en' ? 'hi' : 'en'); renderShell(); renderView(false); };
  $('#themeBtn').onclick = () => openLookPanel();
  $('#statusChip').onclick = () => { goTo('#/settings'); };
  $('#fab').onclick = openQuickAdd;
  $('#lockBtn').onclick = () => lockApp();
  renderStatus(); renderFestBar();
}
function bindShell(root) {
  root.querySelectorAll('[data-install]').forEach((b) => { b.onclick = doInstall; });
  root.querySelectorAll('.collapse-btn').forEach((b) => { b.onclick = () => { const a = $('#app'); a.classList.toggle('collapsed'); ls.set('fmp.collapsed', a.classList.contains('collapsed') ? '1' : '0'); }; });
}

function openDrawer() {
  const bg = document.createElement('div'); bg.className = 'drawer-bg';
  bg.innerHTML = sidebarHtml(route());
  let gone = false;
  const close = (swiped) => { if (gone) return; gone = true; if (swiped !== true) side.style.animation = ''; bg.classList.add('closing'); setTimeout(() => bg.remove(), swiped === true ? 0 : 200); };
  const side = bg.querySelector('.sidebar');
  swipeClose(side, { left: true, close: () => close(true), fade: (p, ms) => { bg.style.transition = ms ? `background-color ${ms}ms` : 'none'; bg.style.backgroundColor = `rgba(8,12,24,${(0.5 * (1 - p)).toFixed(3)})`; } });
  bg.addEventListener('sheet-close', close);
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('a')) close(); });
  bg.querySelector('.collapse-btn')?.remove();
  document.body.appendChild(bg); guardBack();
  bindShell(bg); renderStatus();
  bg.querySelector('.nav a.active')?.focus();
}

function openQuickAdd() {
  const ctxObj = ctx();
  const items = [
    ['sale', 'bag', t('newSale')], ['recv', 'cash', t('receivePayment')], ['pur', 'truck', t('addPurchase')], ['use', 'layers', t('used')],
    ['att', 'calendar', t('markAttendance')], ['prod', 'box', t('addProduction')], ['pay', 'wallet', t('recordPayment')], ['sal', 'rupee', t('salMenu')],
    ['exp', 'receipt', `${t('addExpense')} · ${t('factoryExpenses')}`], ['pers', 'user', t('addPersonal')], ['wrk', 'users', t('addWorker')],
  ];
  $('#fab')?.classList.add('open');
  const obs = new MutationObserver(() => { if (!document.querySelector('.modal-bg')) { $('#fab')?.classList.remove('open'); obs.disconnect(); } });
  setTimeout(() => obs.observe(document.body, { childList: true }), 0);
  const m = modal({ title: t('quickAdd'), body: `<div class="sheet-grid">${items.map(([k, ic, l]) => `<button type="button" data-q="${k}"><span class="q-ico">${icon(ic)}</span>${esc(l)}</button>`).join('')}</div>` });
  m.el.addEventListener('click', (e) => {
    const k = e.target.closest('[data-q]')?.dataset.q; if (!k) return;
    m.close();
    setTimeout(() => {
      if (k === 'sale') saleForm(ctxObj);
      if (k === 'recv') { S.ui.sales = { ...(S.ui.sales || {}), tab: 'customers' }; goTo('#/sales'); }
      if (k === 'pur') purchaseForm(ctxObj);
      if (k === 'use') stockMoveForm(ctxObj, '', 'used');
      if (k === 'att') goTo('#/attendance');
      if (k === 'prod') productionForm(ctxObj);
      if (k === 'sal') goTo('#/salary');
      if (k === 'pay') paymentForm(ctxObj);
      if (k === 'exp') expenseForm(ctxObj);
      if (k === 'pers') personalForm(ctxObj);
      if (k === 'wrk') workerForm(ctxObj);
    }, 200);
  });
}

const ctx = () => ({ S, store, t, fx, prefs, APP_VERSION, openLook: () => openLookPanel(), lockApp: () => lockApp(), refreshLock: () => refreshLockState(), checkForUpdate: () => checkForUpdate(), sync: S.sync, refreshShell: async () => { await loadData(); renderShell(); renderView(false); }, rerender: () => renderView(false), reload: async () => { await loadData(); renderView(false); }, theme, doInstall, canInstall, backupInfo, markBackedUp });

const CRUMB = { overview: () => new Date().toLocaleDateString(getLang() === 'hi' ? 'hi-IN' : 'en-IN', innerWidth < 600 ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) };
const ORDER = ['overview', 'dues', 'attendance', 'production', 'payments', 'salary', 'sales', 'inventory', 'expenseLedger', 'myMoney', 'factoryExpenses', 'personalExpenses', 'reports', 'workers', 'settings'];
let lastRoute = null;
/* Summary cards open the page or list that they are about. */
const CARD_GO = { toReceive: '#/dues', outstanding: '#/dues', payableSuppliers: '#/dues', workersOwed: '#/dues', totalSpent: '#/ledger', moneyOut: '#/ledger', todayExp: '#/expenses', split: '#/expenses', personalExpenses: '#/personal', factoryExpenses: '#/expenses', salesToday: '#/sales', salesBilled: '#/sales', moneyIn: '#/sales', stockValue: '#/inventory', activeWorkers: '#/workers', todayPresent: '#/attendance', todayAbsent: '#/attendance', prodQty: '#/production', earnings: '#/production', totalPaid: '#/payments' };
function linkCards(v, k) {
  const here = `#/${ROUTES[k]}`; const by = Object.fromEntries(Object.entries(CARD_GO).map(([a, b]) => [t(a), b]));
  v.querySelectorAll('.kpis > .kpi').forEach((c) => {
    const l = c.querySelector('.label')?.textContent; let go = by[l]; let fn = go && go !== here ? () => { goTo(go); } : null;
    if (k === 'sales' && l === t('stillDue') && S.ui.sales) fn = () => { S.ui.sales.status = S.ui.sales.status === 'open' ? '' : 'open'; renderView(false); };
    if (!fn) return; c.classList.add('go'); c.tabIndex = 0; c.setAttribute('role', 'button'); c.onclick = fn; c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
  });
}
export function renderView(animate = true) {
  if (!S.repo) return;

  S.dirty = false;
  const k = route();
  const dir = lastRoute && lastRoute !== k ? (ORDER.indexOf(k) > ORDER.indexOf(lastRoute) ? 'from-right' : 'from-left') : '';
  lastRoute = k;
  document.querySelectorAll('.nav a, .bottomnav a').forEach((a) => a.classList.toggle('active', a.dataset.k === k));
  const title = $('#pageTitle'); if (title) title.textContent = t(k);
  const crumb = $('#crumb'); if (crumb) crumb.textContent = CRUMB[k] ? CRUMB[k]() : (S.settings?.factoryName || 'Factory Manager Pro');
  document.title = `${t(k)} · Factory Manager Pro`;
  destroyCharts();
  const v = $('#view'); if (!v) return;
  const fa = document.activeElement; const keep = fa && v.contains(fa) && fa.dataset?.f ? { f: fa.dataset.f, s: fa.selectionStart, e: fa.selectionEnd } : null;
  if (!animate) v.classList.remove('view-enter', 'from-right', 'from-left'); // data refresh: no replayed entrance animation
  try {
    VIEWS[ROUTES[k]].render(v, ctx());
    if (!window.__fmpReady) window.__fmpReady = Math.round(performance.now());
  } catch (e) { console.error(e); v.innerHTML = `<div class="banner bad">Display error: ${esc(e.message)}</div>`; }
  linkCards(v, k); fillHeroFx(v); renderFestBar();
  document.documentElement.classList.toggle('fmp-heavy', v.querySelectorAll('tr, .ledger-row, .att-row, .list-row, .bin-item').length > 150);
  if (keep) { const el = v.querySelector(`[data-f="${keep.f}"]`); if (el) { el.focus({ preventScroll: true }); try { if (keep.s !== null && keep.s !== undefined) el.setSelectionRange(keep.s, keep.e); } catch { /* date/select */ } } }
  linkLabels(v);
  if (animate) {
    v.classList.remove('view-enter', 'from-right', 'from-left'); void v.offsetWidth; v.classList.add('view-enter'); if (dir) v.classList.add(dir);
    countUp(v);
  }
  if (/[?&]add=purchase/.test(location.hash)) { history.replaceState(null, '', '#/inventory'); setTimeout(() => purchaseForm(ctx()), 250); }
  if (/[?&]add=sale/.test(location.hash)) { history.replaceState(null, '', '#/sales'); setTimeout(() => saleForm(ctx()), 250); }
  if (/[?&]add=expense/.test(location.hash)) {
    const amt = document.getElementById('trkAmount');
    if (amt) { amt.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => amt.focus(), 350); history.replaceState(null, '', '#/overview'); }
  }
}

window.addEventListener('hashchange', () => { renderView(true); $('#view')?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); });
window.addEventListener('scroll', () => $('#topbar')?.classList.toggle('scrolled', window.scrollY > 4), { passive: true });
new MutationObserver(() => { if (S.dirty && !document.querySelector('.modal-bg')) { renderView(false); renderStatus(); } }).observe(document.body, { childList: true });

// ---------------------------------------------------------------- PIN lock
S.locked = false; S.lockOn = false;
let lastActive = Date.now(); let hiddenAt = 0; let inUse = false; let lastMark = 0;
// When the app was last used while unlocked, so opening it again within the auto-lock time does not ask for the PIN
const seen = (v) => { try { if (v === undefined) return Number(localStorage.getItem('fmp.seen')) || 0; localStorage.setItem('fmp.seen', String(v)); } catch { /* private mode */ } return 0; };
const mark = () => { if (inUse) { lastMark = Date.now(); seen(lastMark); } };
const inGrace = () => { const t0 = seen(); const away = Date.now() - t0; return S.autoLock > 0 && t0 > 0 && away >= 0 && away < S.autoLock * 60000 ? t0 : 0; };
async function refreshLockState() {
  const cfg = await Lock.config(store);
  S.lockOn = Boolean(cfg?.enabled); S.autoLock = cfg?.autoLock ?? 1;
  document.getElementById('lockBtn')?.classList.toggle('hidden', !S.lockOn);
}
export async function lockApp() {
  if (!S.lockOn || S.locked) return;
  S.locked = true; inUse = false; seen(0);
  await showLockScreen({ store, factoryName: S.settings?.factoryName, logo: S.settings?.logo, onErase: eraseFromLock });
  S.locked = false; lastActive = Date.now(); inUse = true; mark();
}
async function eraseFromLock() {
  await store.eraseAll(S.ns); await Lock.disable(store);
  try { localStorage.removeItem('fmp.lastBackup'); } catch { /* */ }
  location.reload();
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { lastActive = Date.now(); if (Date.now() - lastMark > 5000) mark(); }, { passive: true }));
addEventListener('pagehide', mark);
setInterval(() => { if (S.lockOn && !S.locked && S.autoLock > 0 && Date.now() - lastActive > S.autoLock * 60000) lockApp(); }, 10000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') mark();
  if (!S.lockOn) return;
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (S.autoLock === 0) lockApp(); }
  else if (hiddenAt && Date.now() - hiddenAt >= S.autoLock * 60000) lockApp();
});

// ---------------------------------------------------------------- auto-update
let hadController = Boolean(navigator.serviceWorker?.controller);
const isBusy = () => Boolean(document.querySelector('.modal-bg')) || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.value);
let pendingWorker = null;
function reloadForUpdate() { try { sessionStorage.setItem('fmp.justUpdated', '1'); } catch { /* */ } location.reload(); }
/* updates install by themselves: never while a form is open or you are typing, so nothing is lost */
let updWait = 0;
function whenFree(fn) { clearTimeout(updWait); if (isBusy()) { updWait = setTimeout(() => whenFree(fn), 3000); return; } fn(); }
function promote(worker) {
  pendingWorker = worker;
  whenFree(() => { toast(`✨ ${t('newVersion')} — ${t('reloadApp').toLowerCase()}…`); setTimeout(() => worker.postMessage('SKIP_WAITING'), 900); });
}
function applyUpdate() { whenFree(reloadForUpdate); } // the new version is now in control
/* At start, with internet: if a newer version is online, keep the start screen until it is ready, then open it. One try every few minutes, so a failed download never blocks the app. */
async function updateGate() {
  if (!navigator.onLine || !navigator.serviceWorker?.controller || location.protocol === 'file:') return false;
  try { if (Date.now() - Number(sessionStorage.getItem('fmp.gate') || 0) < 5 * 60000) return false; } catch { return false; }
  const reg = await navigator.serviceWorker.getRegistration(); if (!reg) return false;
  let changed = false; const on = () => { changed = true; }; navigator.serviceWorker.addEventListener('controllerchange', on);
  const newer = () => changed || Boolean(reg.installing || reg.waiting) || (reg.active && reg.active !== navigator.serviceWorker.controller); // the browser may already be fetching it
  const found = await Promise.race([reg.update().then(newer, newer), new Promise((r) => setTimeout(() => r(newer()), 2500))]);
  navigator.serviceWorker.removeEventListener('controllerchange', on);
  if (!found) return false;
  if (changed) { reloadForUpdate(); return true; }
  try { sessionStorage.setItem('fmp.gate', String(Date.now())); } catch { /* */ }
  const sp = document.querySelector('#root .splash'); if (sp) sp.insertAdjacentHTML('beforeend', `<p class="splash-note">${esc(t('updatingNow'))}</p>`);
  await new Promise((res) => { navigator.serviceWorker.addEventListener('controllerchange', res, { once: true }); (reg.waiting || reg.installing)?.postMessage('SKIP_WAITING'); setTimeout(res, 20000); });
  reloadForUpdate(); return true;
}
/* what changed: shown once after each update */
const WN = {
  '2.15.0': {"en": ["Sales, Payments, Production, Stock, Dues and the Cashbook now list their entries: the last few days first, then the whole month with search and sort.", "Choose how many days to see at the top (today, or the last 3, 5, 7, 15 or 30 days). It stays the same when you change the month.", "Updates now open the new version directly, and this note appears only on Home."], "hi": ["बिक्री, भुगतान, उत्पादन, स्टॉक, बकाया और कैशबुक में अब सभी एंट्री की सूची है: पहले पिछले कुछ दिन, फिर पूरा महीना, खोज और क्रम के साथ।", "ऊपर चुनें कि कितने दिन देखने हैं (आज, या पिछले 3, 5, 7, 15 या 30 दिन)। महीना बदलने पर भी यह वैसा ही रहता है।", "अपडेट अब सीधे नए वर्शन में खुलते हैं, और यह सूचना सिर्फ़ होम पर दिखती है।"]},
  '2.14.0': {"en": ["Factory, Personal and Total Expenses now list every entry of the month at the bottom, grouped by day with day totals.", "Each entry shows who was paid, the category, time, note, payment mode and owner funds. Tap it to see, edit or share it.", "Search the list by name, category, note or amount, and sort it by newest, oldest, highest or lowest. Changing the month or a filter updates the list."], "hi": ["फ़ैक्ट्री, निजी और कुल खर्च में अब महीने की हर एंट्री नीचे दिन के हिसाब से, दिन के कुल के साथ दिखती है।", "हर एंट्री में किसे दिया, श्रेणी, समय, नोट, भुगतान का तरीका और मालिक का पैसा दिखता है। देखने, बदलने या भेजने के लिए टैप करें।", "नाम, श्रेणी, नोट या रकम से खोजें, और नई, पुरानी, सबसे ज़्यादा या सबसे कम के क्रम में देखें। महीना या फ़िल्टर बदलने पर सूची भी बदलती है।"]},
  '2.13.1': {"en": ["Back now works like other phone apps: it closes an open form first, then opens Home. On Home, press Back twice to close the app.", "The app asks for the PIN only after the auto-lock time you chose. Open it again within that time and it opens without the PIN."], "hi": ["Back अब बाकी फ़ोन ऐप्स जैसा चलता है: पहले खुला फ़ॉर्म बंद होता है, फिर होम खुलता है। होम पर ऐप बंद करने के लिए दो बार Back दबाएँ।", "ऐप अब PIN सिर्फ़ आपके चुने हुए ऑटो-लॉक समय के बाद माँगता है। उस समय के अंदर दोबारा खोलने पर PIN नहीं माँगा जाएगा।"]},
  '2.13.0': {"en": ["Choose the graph from a drop-down on every dashboard: cards, bar graph, line graph, pie or table.", "Tap any bar, part or line to open its entries. On the line graph, tap a day.", "Each dashboard remembers the graph you chose."], "hi": ["हर डैशबोर्ड पर ड्रॉप-डाउन से ग्राफ़ चुनें: कार्ड, बार ग्राफ़, लाइन ग्राफ़, पाई या तालिका।", "किसी भी बार, हिस्से या लाइन पर टैप करके उसकी एंट्री खोलें। लाइन ग्राफ़ में दिन पर टैप करें।", "हर डैशबोर्ड आपका चुना हुआ ग्राफ़ याद रखता है।"]},
  '2.12.0': {"en": ["Calculator in every amount, rate and quantity field. Type 250+180 and press Enter, and the field shows 430.", "On a phone, the + − × ÷ buttons appear under the field. The calculator button opens a full keypad.", "If you want, the sum is also written in Notes. Turn this on in Settings."], "hi": ["हर राशि, दर और मात्रा वाले फ़ील्ड में कैलकुलेटर। 250+180 लिखकर Enter दबाएँ, फ़ील्ड में 430 आ जाएगा।", "फ़ोन पर + − × ÷ बटन फ़ील्ड के नीचे आते हैं। कैलकुलेटर बटन से पूरा कीपैड खुलता है।", "चाहें तो हिसाब नोट्स में भी लिखा जाएगा। इसे सेटिंग्स में चालू करें।"]},
  '2.11.0': {"en": ["New expense dashboard. Tap any category, day, month or entry to see its details, or filter to see where you spent the most.", "Three new designs for receipts and bills: Royal, Gold border and Modern ticket. Choose yours in Settings.", "Receipts for everything: salary, worker payments, sale bills, money received, expenses and supplier payments.", "Salary receipts show present, absent and half days. Add your signature and a stamp if you need them.", "New date box: it closes by itself after you choose the date."], "hi": ["खर्च का नया डैशबोर्ड। किसी भी श्रेणी, दिन, महीने या एंट्री पर टैप करके पूरी जानकारी देखें, या फ़िल्टर से देखें कि सबसे ज़्यादा खर्च कहाँ हुआ।", "रसीद और बिल के तीन नए डिज़ाइन: रॉयल, गोल्ड बॉर्डर और मॉडर्न टिकट। सेटिंग्स में चुनें।", "हर चीज़ की रसीद: वेतन, कारीगर भुगतान, बिक्री बिल, प्राप्त राशि, खर्च और सप्लायर भुगतान।", "वेतन रसीद पर उपस्थित, अनुपस्थित और आधे दिन दिखते हैं। ज़रूरत हो तो हस्ताक्षर और मुहर भी लगाएँ।", "नया तारीख बॉक्स: तारीख चुनते ही अपने-आप बंद हो जाता है।"]},
  '2.10.0': { en: ['New Salary section: see month by month what each worker earned, what was given and what is left to pay.', 'Salary slip as PDF, PNG or JPG. Print it or send it on WhatsApp. All slips of a month can be saved in one PDF.', 'Workers with a fixed monthly salary: enter the amount once in the worker form. Bonus and deduction are in the same payment form.', 'Every salary paid is added to Factory Expenses by itself.'], hi: ['नया वेतन सेक्शन: हर महीने देखें कि किस कारीगर की कितनी कमाई हुई, कितना दिया और कितना बाकी है।', 'वेतन पर्ची PDF, PNG या JPG में। प्रिंट करें या WhatsApp पर भेजें। महीने की सभी पर्चियाँ एक PDF में भी मिलती हैं।', 'तय मासिक वेतन वाले कारीगर: राशि एक बार कारीगर के फ़ॉर्म में भरें। बोनस और कटौती भुगतान के उसी फ़ॉर्म में हैं।', 'दिया गया हर वेतन अपने-आप फैक्ट्री खर्च में जुड़ता है।'] },
  '2.9.5': { en: ['Swipe down to close: Quick add, Look & feel and every form now follow your finger and slide away smoothly. Swipe left to close the side menu.', 'The phone Back button now closes the open form or menu first.', 'An entry you are typing is no longer lost if you tap outside the form by mistake.', 'Tap a label (for example Amount) to go straight to its box.'], hi: ['नीचे स्वाइप करके बंद करें: Quick add, Look & feel और हर फ़ॉर्म अब उंगली के साथ आसानी से नीचे चला जाता है। साइड मेन्यू बाईं ओर स्वाइप करके बंद करें।', 'फ़ोन का Back बटन अब पहले खुला फ़ॉर्म या मेन्यू बंद करता है।', 'भरते समय ग़लती से फ़ॉर्म के बाहर टैप होने पर अब एंट्री नहीं हटेगी।', 'किसी लेबल (जैसे राशि) पर टैप करें, सीधे उसके बॉक्स में पहुँच जाएँगे।'] },
  '2.9.4': { en: ['Updates now install by themselves. After each update, this note shows what changed.'], hi: ['अब अपडेट अपने-आप लग जाते हैं। हर अपडेट के बाद यहाँ दिखेगा कि क्या बदला।'] },
  '2.9.3': { en: ['Copyright notice added: © Pranshu Layek. All rights reserved.'], hi: ['कॉपीराइट सूचना जोड़ी गई: © Pranshu Layek. All rights reserved.'] },
};
const verGt = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function whatsNew() {
  let seen = ''; try { seen = localStorage.getItem('fmp.seenVer') || ''; } catch { return; }
  let fresh = false; try { fresh = !!sessionStorage.getItem('fmp.justUpdated'); } catch { /* */ }
  const done = () => { try { localStorage.setItem('fmp.seenVer', APP_VERSION); sessionStorage.removeItem('fmp.justUpdated'); } catch { /* */ } };
  if (!(seen ? verGt(APP_VERSION, seen) : fresh)) { done(); return; }
  const hi = getLang() === 'hi', list = Object.keys(WN).filter((v) => (!seen || verGt(v, seen)) && !verGt(v, APP_VERSION)).sort((a, b) => (verGt(a, b) ? -1 : 1)).flatMap((v) => WN[v][hi ? 'hi' : 'en']).slice(0, 6);
  if (!list.length) { done(); return; }
  const show = () => { if (document.querySelector('.modal-bg') || S.locked || document.hidden || route() !== 'overview') { setTimeout(show, 1500); return; } // only on Home, never over the PIN screen or a form
    done();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches; const ics = ['pie', 'filter', 'receipt', 'print', 'calendar', 'edit', 'clock', 'check']; const col = ['#f97316', '#8b5cf6', '#0ea5e9', '#10b981', '#ec4899', '#f59e0b', '#06b6d4', '#22c55e'];
    const m = modal({ title: t('upTitle'), body: `<div class="up-top"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6l11 9 14-2 5 13 13 5-2 14 9 11-9 11 2 14-13 5-5 13-14-2-11 9-11-9-14 2-5-13-13-5 2-14-9-11 9-11-2-14 13-5 5-13 14 2z" transform="translate(5 1) scale(.9)" fill="#ffc24d"/><path d="M32 51l12 12 25-27" fill="none" stroke="#7c2d12" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg><b>${esc(t('upTitle'))}</b><span>${esc(t('upVer'))} ${APP_VERSION}</span></div>
      <ul class="up-list">${list.map((x, i) => `<li style="--c:${col[i % 8]};--k:${i}"><span>${icon(ics[i % 8])}</span><p>${esc(x)}</p></li>`).join('')}</ul>
      ${still ? '' : `<div class="up-cf" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 3.9).toFixed(1)}%;background:${['#ffc24d', '#ffffff', '#22c55e', '#0ea5e9', '#ec4899'][i % 5]};--x:${((i * 37) % 80) - 40}px;--r:${i * 67}deg;animation-delay:${((i * 13) % 10) / 10}s"></i>`).join('')}</div>`}`,
    foot: `<p class="up-thx"><i aria-hidden="true">❤️</i> <span>${esc(t('upBy'))} <mark>Pranshu Layek</mark> <b class="nw">${esc(t('upThanks'))}</b></span> <i aria-hidden="true">❤️</i></p><button type="button" class="btn primary" data-close>${esc(t('upGo'))}</button>` }); m.el.classList.add('up-modal'); };
  setTimeout(show, 900);
}
export async function checkForUpdate() {
  const reg = S.swReg || (await navigator.serviceWorker?.getRegistration());
  if (!reg) return 'unsupported';
  await reg.update().catch(() => {});
  if (reg.installing || reg.waiting) return 'updating';
  await new Promise((r) => setTimeout(r, 1500));
  return reg.installing || reg.waiting ? 'updating' : 'latest';
}
function setupUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    S.swReg = reg;
    const watch = (w) => w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) promote(w); });
    reg.addEventListener('updatefound', () => watch(reg.installing));
    if (reg.waiting && navigator.serviceWorker.controller) promote(reg.waiting);
    setInterval(() => reg.update().catch(() => {}), 30 * 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    window.addEventListener('online', () => reg.update().catch(() => {}));
  }).catch((e) => console.warn('Service worker not registered', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; } // first install, not an update
    applyUpdate();
  });
}

// ---------------------------------------------------------------- boot
async function boot() {
  try {
    await store.open();
  } catch (e) {
    document.getElementById('root').innerHTML = `<div class="splash"><div class="card" style="max-width:420px"><h2>Storage blocked</h2><p class="muted" style="margin-top:8px">This browser is blocking on-device storage (private/incognito mode?). Open the app in a normal window so your data can be saved.</p><p class="err">${esc(e.message)}</p></div></div>`;
    return;
  }
  S.deviceId = await store.deviceId();
  installGlobalFeedback();
  S.repo = new Repo(store, S.ns, { actor: 'owner', deviceId: S.deviceId });
  S.sync = new Sync(store, S.ns); S.syncOn = await S.sync.enabled();
  { // pause decorations while a sync runs (same result, just wrapped)
    const raw = S.sync.syncNow.bind(S.sync);
    S.sync.syncNow = (opts) => { window.fmpBusy(true); const p = Promise.resolve().then(() => raw(opts)); p.then(() => window.fmpBusy(false), () => window.fmpBusy(false)); return p; };
  }
  // Coming back from Google's sign-in page: finish the sign-in, then open Settings → Sync.
  let signInNote = null;
  if (isSignInReturn()) {
    try { const who = await finishGoogleSignIn(store); signInNote = [`✓ ${t('signedInAs')} ${who?.email || ''}`, 'good']; }
    catch (e) { signInNote = [e.message, 'bad']; }
    history.replaceState(null, '', `${location.pathname}${location.search}#/settings`);
    try { (S.ui.settings ||= {}).scrollSync = true; } catch { /* */ }
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  setupUpdates();
  if (await updateGate()) return; // the new version opens instead
  await refreshLockState();
  const t0 = S.lockOn ? inGrace() : 0; if (t0) lastActive = t0;
  if (S.lockOn && !t0) {
    S.settings = await S.repo.settings();
    document.getElementById('root').innerHTML = '';
    await lockApp();
  }
  await loadData();
  renderShell();
  renderView(true); inUse = !S.locked; installBack({ fresh: Boolean(signInNote) });
  watchScrollers(); installDateBox(); installCalcBox(() => S.settings || {});
  startSync();
  if (signInNote) { setTimeout(() => { toast(...signInNote); document.getElementById('syncCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 500); }
  whatsNew(); updateInstallUI();
  S.today = isoDate();
  // Midnight rollover: refresh "today" figures if the app stays open
  setInterval(() => { if (isoDate() !== S.today) { S.today = isoDate(); renderView(false); } }, 60000);
}
boot();
