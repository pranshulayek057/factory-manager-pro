// Shared view helpers.
import { esc, isoDate, isoMonth, daysInMonth } from './util.js';
import { fmtINR } from './money.js';
import { toCSV } from './backup.js';
import { t } from './i18n.js';
import { download, opt, icon, modal, toast } from './dom.js';

export const money = (p) => fmtINR(p);
export const monthRange = (ym = isoMonth()) => ({ from: `${ym}-01`, to: `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}` });

/** Persisted per-view UI state (tab, filters) for the session. */
export function ui(S, view, defaults) { return (S.ui[view] ||= { ...defaults }); }

export function tabs(state, list) {
  return `<div class="tabs" role="tablist">${list.map(([k, label]) => `<button role="tab" data-tab="${k}" class="${state.tab === k ? 'active' : ''}" aria-selected="${state.tab === k}">${esc(label)}</button>`).join('')}</div>`;
}
export function bindTabs(root, state, rerender) {
  root.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { state.tab = b.dataset.tab; rerender(); }; });
}

export function rangeFields(state) {
  return `<div class="field"><label>${t('from')}</label><input type="date" data-f="from" value="${esc(state.from || '')}"></div>
    <div class="field"><label>${t('to')}</label><input type="date" data-f="to" value="${esc(state.to || '')}"></div>`;
}
/** Bind inputs/selects having data-f="key" to state[key]. */
export function bindFilters(root, state, rerender) {
  root.querySelectorAll('[data-f]').forEach((el) => {
    el.addEventListener(el.tagName === 'INPUT' && el.type === 'search' ? 'input' : 'change', () => { state[el.dataset.f] = el.value; rerender(); });
  });
}

export const workerOptions = (workers, sel, { activeOnly = false, allLabel = null } = {}) =>
  (allLabel !== null ? opt('', allLabel, sel) : '') +
  workers.filter((w) => !activeOnly || w.active !== false).sort((a, b) => a.code.localeCompare(b.code)).map((w) => opt(w.id, `${w.code} · ${w.name}${w.active === false ? ' (inactive)' : ''}`, sel)).join('');

export const modeBadge = (m) => `<span class="badge ${m === 'Cash' ? 'good' : m === 'UPI' ? 'info' : m === 'Adjustment' ? 'warn' : ''}">${esc(m)}</span>`;

export function csvButton(id) { return `<button class="btn sm" data-csv="${id}">${icon('download')} ${t('exportCsv')}</button>`; }
export function bindCsv(root, id, filename, headers, rowsFn) {
  const b = root.querySelector(`[data-csv="${id}"]`);
  if (b) b.onclick = () => download(filename, toCSV(headers, rowsFn()), 'text/csv;charset=utf-8');
}

/** Generic table → PDF (jsPDF) for printable reports. */
export function tablePdf(title, subtitle, headers, rows, factory = '') {
  window.fmpBusy?.(true);
  try { return tablePdfInner(title, subtitle, headers, rows, factory); } finally { window.fmpBusy?.(false); }
}
function tablePdfInner(title, subtitle, headers, rows, factory = '') {
  const { jsPDF } = window.jspdf;
  const landscape = headers.length > 6;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: landscape ? 'landscape' : 'portrait' });
  const W = landscape ? 297 : 210; const H = landscape ? 210 : 297; const m = 12;
  const clean = (s) => String(s ?? '').replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  const colW = (W - 2 * m) / headers.length;
  let y = 16; let page = 1;
  const header = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(clean(title), m, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90); doc.text(clean(`${factory ? factory + ' · ' : ''}${subtitle}`), m, y + 5); doc.setTextColor(0);
    y += 12; doc.setFillColor(235, 232, 226); doc.rect(m, y - 4.5, W - 2 * m, 7, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
    headers.forEach((h, i) => doc.text(clean(h), m + 1.5 + i * colW, y)); doc.setFont('helvetica', 'normal'); y += 6;
  };
  header();
  for (const r of rows) {
    if (y > H - 14) { doc.setFontSize(7); doc.text(`Page ${page}`, W - m, H - 6, { align: 'right' }); doc.addPage(); page++; y = 16; header(); }
    r.forEach((c, i) => doc.text(clean(c).slice(0, Math.floor(colW / 1.6)), m + 1.5 + i * colW, y));
    doc.setDrawColor(225); doc.line(m, y + 1.8, W - m, y + 1.8); y += 6;
  }
  doc.setFontSize(7); doc.text(`Page ${page} · Generated ${new Date().toLocaleString('en-IN')} · Factory Manager Pro`, W - m, H - 6, { align: 'right' });
  return doc;
}

export const today = () => isoDate();
export const nameOf = (S, id) => { const w = S.workerMap[id]; return w ? `${w.code} · ${w.name}` : '—'; };
const KICON = { good: 'check', bad: 'alert', warn: 'clock', accent: 'rupee', info: 'cash' };
export const kpi = (label, value, sub = '', cls = '', ic = '') => `<div class="kpi ${cls}"><div class="k-top"><span class="k-ico">${icon(ic || KICON[cls] || 'chart')}</span><div class="label">${esc(label)}</div></div><div class="value" data-count>${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;


/**
 * Ask before deleting. Resolves to the (optional) reason, or null if cancelled.
 * Deleted items go to Settings → Recycle bin and can be restored.
 */
export function confirmDelete(title, message, { reason = true, label = t('delete') } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title: `🗑️ ${title}`, submitLabel: label,
      body: `<p>${message}</p>${reason ? `<div class="field" style="margin-top:14px"><label>${esc(t('reason'))} <span class="muted">(${esc(t('optional'))})</span></label><input name="reason" maxlength="120" autocomplete="off"></div>` : ''}
        <p class="hint" style="margin-top:12px">♻️ ${esc(t('binHint'))}</p>`,
      onSubmit: (f) => { done = true; resolve(f.reason ? f.reason.value.trim() : ''); },
      onOpen: (f) => { const b = f.querySelector('button[type=submit]'); b.classList.remove('primary'); b.classList.add('danger-solid'); },
    });
    const ob = new MutationObserver(() => { if (!document.body.contains(m.el)) { ob.disconnect(); if (!done) resolve(null); } });
    ob.observe(document.body, { childList: true });
  });
}
/** "Deleted · Undo" notification. */
export function undoToast(ctx, msg, group) {
  toast(`${msg}`, '', { action: `↩ ${t('undo')}`, onAction: async () => { await ctx.S.repo.restoreDeleted(group); toast(t('restoredMsg'), 'good'); } });
}

// ---------------------------------------------------------------- whose money (owner funds / business cash-bank)
// The 'Paid from' choice is optional (Settings → Paid-from option). When it is off every entry is business money.
let WALLET_ON = false;
export const setWalletMode = (on) => { WALLET_ON = Boolean(on); };
export const walletOn = () => WALLET_ON;
export const defaultWallet = (S) => (!WALLET_ON || S.settings?.defaultWallet === 'factory' ? 'factory' : 'owner');
/** Two big choices: 👤 Owner funds / 🏭 Business cash-bank. kind 'pay' (money going out) or 'get' (money coming in). */
export function walletSeg(name, value, kind = 'pay') {
  const opt2 = (v, emoji, title, hint) => `<label class="w-opt ${value === v ? 'on' : ''}" data-w="${v}"><input type="radio" name="${name}" value="${v}" ${value === v ? 'checked' : ''}><span class="w-emoji" aria-hidden="true">${emoji}</span><span class="w-txt"><b>${esc(title)}</b><small>${esc(hint)}</small></span></label>`;
  return `<div class="wallet-seg" role="radiogroup" aria-label="${esc(t(kind === 'pay' ? 'paidFrom' : 'receivedInto'))}">
    ${opt2('owner', '👤', t('myPocket'), t(kind === 'pay' ? 'pocketHintPay' : 'pocketHintGet'))}
    ${opt2('factory', '🏭', t('factoryCash'), t(kind === 'pay' ? 'factoryHintPay' : 'factoryHintGet'))}</div>`;
}
export const walletField = (name, value, kind = 'pay', cls = 'full') => !WALLET_ON ? `<input type="hidden" name="${name}" value="${value === 'owner' ? 'owner' : 'factory'}"><span class="wallet-field" hidden></span>` : `<div class="field ${cls} wallet-field"><label>${esc(t(kind === 'pay' ? 'paidFrom' : 'receivedInto'))}</label>${walletSeg(name, value, kind)}</div>`;
export function bindWallet(root) {
  root.querySelectorAll('.wallet-seg').forEach((seg) => seg.addEventListener('change', () => {
    seg.querySelectorAll('.w-opt').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
  }));
}
export const walletBadge = (r) => (!WALLET_ON ? '' : (r?.paidFrom || r?.into) === 'owner'
  ? `<span class="badge w-owner" title="${esc(t('myPocket'))}">👤 ${esc(t('myPocket'))}</span>`
  : `<span class="badge w-factory" title="${esc(t('factoryCash'))}">🏭 ${esc(t('factory'))}</span>`);
export const saleBadge = (status) => `<span class="badge ${status === 'paid' ? 'good' : status === 'partial' ? 'warn' : 'bad'}">${esc(t({ paid: 'statusPaid', partial: 'statusPartial', due: 'statusDue' }[status]))}</span>`;
