// Factory Manager Pro — app shell (no login: all data lives on this device), routing, themes, install.
import { LocalStore, COLLECTIONS, NS } from './db.js';
import { Repo } from './repo.js';
import { debounce, esc, isoDate } from './util.js';
import { t, setLang, getLang } from './i18n.js';
import { icon, $, toast, destroyCharts, modal, countUp, watchScrollers } from './dom.js';
import { Sync } from './sync.js';
import { isSignInReturn, finishGoogleSignIn } from './gcloud.js';
import { installGlobalFeedback, fx, prefs } from './feedback.js';
import { Lock, showLockScreen } from './lock.js';

export const APP_VERSION = '2.8.1';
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
  ['main', [['overview', 'home'], ['dues', 'clock'], ['attendance', 'calendar'], ['production', 'box'], ['payments', 'wallet']]],
  ['trade', [['sales', 'bag'], ['inventory', 'layers']]],
  ['money', [['expenseLedger', 'ledger'], ['factoryExpenses', 'receipt'], ['personalExpenses', 'user'], ['myMoney', 'swap'], ['reports', 'book']]],
  ['manage', [['workers', 'users'], ['settings', 'gear']]],
];
const ROUTES = { overview: 'overview', workers: 'workers', attendance: 'attendance', production: 'production', payments: 'payments', factoryExpenses: 'expenses', personalExpenses: 'personal', reports: 'reports', settings: 'settings', sales: 'sales', myMoney: 'mymoney', inventory: 'inventory', expenseLedger: 'ledger', dues: 'dues' };
const route = () => { const r = (location.hash || '#/overview').slice(2).split('?')[0]; return Object.keys(ROUTES).find((k) => ROUTES[k] === r) || 'overview'; };
const ls = { get: (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

// ---------------------------------------------------------------- themes
const ACCENTS = { royal: '#4f46e5', emerald: '#059669', saffron: '#ea580c', rose: '#e11d48', ocean: '#0891b2', sunset: '#f97316', aurora: '#14b8a6', grape: '#8b5cf6', forest: '#16a34a', midnight: '#2563eb' };
const ACCENT2 = { royal: '#7c3aed', emerald: '#0d9488', saffron: '#e11d48', rose: '#c026d3', ocean: '#0891b2', sunset: '#ec4899', aurora: '#8b5cf6', grape: '#d946ef', forest: '#84cc16', midnight: '#06b6d4' };
export const theme = {
  mode: () => ls.get('fmp.mode', 'system'),
  accent: () => (ACCENTS[ls.get('fmp.accent')] ? ls.get('fmp.accent') : 'royal'),
  resolved: () => { const m = theme.mode(); return m === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : m; },
  apply() {
    const root = document.documentElement;
    root.dataset.theme = theme.resolved(); root.dataset.accent = theme.accent();
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.resolved() === 'dark' ? '#0b1020' : ACCENTS[theme.accent()]);
  },
  /** Change with a smooth cross-fade where the browser supports View Transitions. */
  set(patch) {
    if (patch.mode) ls.set('fmp.mode', patch.mode);
    if (patch.accent) ls.set('fmp.accent', patch.accent);
    const go = () => { theme.apply(); renderShell(); renderView(false); };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
  },
  ACCENTS, ACCENT2,
};
theme.apply();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (theme.mode() === 'system') { theme.apply(); renderView(false); } });
setLang(getLang());

// ---------------------------------------------------------------- install (PWA)
let deferredPrompt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canInstall = () => !isStandalone() && (Boolean(deferredPrompt) || (isIOS() && /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent)));
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; updateInstallUI(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; updateInstallUI(); toast(t('installed') + ' ✓', 'good'); });
matchMedia('(display-mode: standalone)').addEventListener?.('change', updateInstallUI);
function updateInstallUI() { document.querySelectorAll('[data-install]').forEach((b) => b.classList.toggle('hidden', !canInstall())); }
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
        <button class="side-btn install ${canInstall() ? '' : 'hidden'}" data-install type="button">${icon('install')}<span>${esc(t('install'))}</span></button>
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
          <button class="chip install ${canInstall() ? '' : 'hidden'}" data-install type="button" aria-label="${esc(t('install'))}">${icon('install')}<span class="lbl">${esc(t('install'))}</span></button>
          <button class="chip" id="statusChip" type="button"></button>
          <button class="btn icon ghost ${S.lockOn ? '' : 'hidden'}" id="lockBtn" aria-label="${esc(t('lockNow'))}" title="${esc(t('lockNow'))}">${icon('lock')}</button>
          <button class="btn icon ghost" id="langBtn" aria-label="${esc(t('language'))}" title="English / हिन्दी">${icon('globe')}</button>
          <button class="btn icon ghost" id="themeBtn" aria-label="${esc(t('theme'))}">${icon(theme.resolved() === 'dark' ? 'sun' : 'moon')}</button>
        </div>
      </header>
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
  $('#themeBtn').onclick = () => theme.set({ mode: theme.resolved() === 'dark' ? 'light' : 'dark' });
  $('#statusChip').onclick = () => { location.hash = '#/settings'; };
  $('#fab').onclick = openQuickAdd;
  $('#lockBtn').onclick = () => lockApp();
  renderStatus();
}
function bindShell(root) {
  root.querySelectorAll('[data-install]').forEach((b) => { b.onclick = doInstall; });
  root.querySelectorAll('.collapse-btn').forEach((b) => { b.onclick = () => { const a = $('#app'); a.classList.toggle('collapsed'); ls.set('fmp.collapsed', a.classList.contains('collapsed') ? '1' : '0'); }; });
}

function openDrawer() {
  const bg = document.createElement('div'); bg.className = 'drawer-bg';
  bg.innerHTML = sidebarHtml(route());
  const close = () => { bg.classList.add('closing'); setTimeout(() => bg.remove(), 200); };
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('a')) close(); });
  bg.querySelector('.collapse-btn')?.remove();
  document.body.appendChild(bg);
  bindShell(bg); renderStatus();
  bg.querySelector('.nav a.active')?.focus();
}

function openQuickAdd() {
  const ctxObj = ctx();
  const items = [
    ['sale', 'bag', `🛍️ ${t('newSale')}`], ['recv', 'cash', `💰 ${t('receivePayment')}`], ['pur', 'truck', `🚚 ${t('addPurchase')}`], ['use', 'layers', `⚙️ ${t('used')}`],
    ['att', 'calendar', t('markAttendance')], ['prod', 'box', t('addProduction')], ['pay', 'wallet', t('recordPayment')],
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
      if (k === 'recv') { S.ui.sales = { ...(S.ui.sales || {}), tab: 'customers' }; location.hash = '#/sales'; }
      if (k === 'pur') purchaseForm(ctxObj);
      if (k === 'use') stockMoveForm(ctxObj, '', 'used');
      if (k === 'att') location.hash = '#/attendance';
      if (k === 'prod') productionForm(ctxObj);
      if (k === 'pay') paymentForm(ctxObj);
      if (k === 'exp') expenseForm(ctxObj);
      if (k === 'pers') personalForm(ctxObj);
      if (k === 'wrk') workerForm(ctxObj);
    }, 200);
  });
}

const ctx = () => ({ S, store, t, fx, prefs, APP_VERSION, lockApp: () => lockApp(), refreshLock: () => refreshLockState(), checkForUpdate: () => checkForUpdate(), sync: S.sync, refreshShell: async () => { await loadData(); renderShell(); renderView(false); }, rerender: () => renderView(false), reload: async () => { await loadData(); renderView(false); }, theme, doInstall, canInstall, backupInfo, markBackedUp });

const CRUMB = { overview: () => new Date().toLocaleDateString(getLang() === 'hi' ? 'hi-IN' : 'en-IN', innerWidth < 600 ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) };
const ORDER = ['overview', 'dues', 'attendance', 'production', 'payments', 'sales', 'inventory', 'expenseLedger', 'myMoney', 'factoryExpenses', 'personalExpenses', 'reports', 'workers', 'settings'];
let lastRoute = null;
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
  if (keep) { const el = v.querySelector(`[data-f="${keep.f}"]`); if (el) { el.focus({ preventScroll: true }); try { if (keep.s !== null && keep.s !== undefined) el.setSelectionRange(keep.s, keep.e); } catch { /* date/select */ } } }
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
let lastActive = Date.now(); let hiddenAt = 0;
async function refreshLockState() {
  const cfg = await Lock.config(store);
  S.lockOn = Boolean(cfg?.enabled); S.autoLock = cfg?.autoLock ?? 1;
  document.getElementById('lockBtn')?.classList.toggle('hidden', !S.lockOn);
}
export async function lockApp() {
  if (!S.lockOn || S.locked) return;
  S.locked = true;
  await showLockScreen({ store, factoryName: S.settings?.factoryName, logo: S.settings?.logo, onErase: eraseFromLock });
  S.locked = false; lastActive = Date.now();
}
async function eraseFromLock() {
  await store.eraseAll(S.ns); await Lock.disable(store);
  try { localStorage.removeItem('fmp.lastBackup'); } catch { /* */ }
  location.reload();
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
setInterval(() => { if (S.lockOn && !S.locked && S.autoLock > 0 && Date.now() - lastActive > S.autoLock * 60000) lockApp(); }, 10000);
document.addEventListener('visibilitychange', () => {
  if (!S.lockOn) return;
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (S.autoLock === 0) lockApp(); }
  else if (hiddenAt && Date.now() - hiddenAt >= S.autoLock * 60000) lockApp();
});

// ---------------------------------------------------------------- auto-update
let hadController = Boolean(navigator.serviceWorker?.controller);
const isBusy = () => Boolean(document.querySelector('.modal-bg')) || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.value);
let pendingWorker = null;
function reloadForUpdate() { try { sessionStorage.setItem('fmp.justUpdated', '1'); } catch { /* */ } location.reload(); }
function showUpdateBar() {
  if (document.getElementById('updateBar')) return;
  const bar = document.createElement('div'); bar.id = 'updateBar'; bar.className = 'update-bar'; bar.setAttribute('role', 'status');
  bar.innerHTML = `<span>✨ ${esc(t('newVersion'))}</span><button class="btn sm white" type="button">${icon('refresh')} ${esc(t('reloadApp'))}</button>`;
  bar.querySelector('button').onclick = () => { bar.dataset.clicked = '1'; if (pendingWorker) pendingWorker.postMessage('SKIP_WAITING'); else reloadForUpdate(); };
  document.body.appendChild(bar);
}
/** A new version finished downloading: switch now if the user is free, otherwise offer a Reload button. */
function promote(worker) {
  pendingWorker = worker;
  if (isBusy()) { showUpdateBar(); return; }
  toast(`✨ ${t('newVersion')} — ${t('reloadApp').toLowerCase()}…`);
  setTimeout(() => worker.postMessage('SKIP_WAITING'), 900);
}
function applyUpdate() { // the new version is now in control
  if (isBusy() && !document.getElementById('updateBar')?.dataset.clicked) { pendingWorker = null; showUpdateBar(); return; }
  reloadForUpdate();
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
  await refreshLockState();
  if (S.lockOn) {
    S.settings = await S.repo.settings();
    document.getElementById('root').innerHTML = '';
    await lockApp();
  }
  await loadData();
  renderShell();
  renderView(true);
  watchScrollers();
  startSync();
  if (signInNote) { setTimeout(() => { toast(...signInNote); document.getElementById('syncCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 500); }
  try { if (sessionStorage.getItem('fmp.justUpdated')) { sessionStorage.removeItem('fmp.justUpdated'); setTimeout(() => toast(`${t('updated')} · v${APP_VERSION} ✨`, 'good'), 600); } } catch { /* */ }
  S.today = isoDate();
  // Midnight rollover: refresh "today" figures if the app stays open
  setInterval(() => { if (isoDate() !== S.today) { S.today = isoDate(); renderView(false); } }, 60000);
}
boot();
