// Salary slip. One drawing (canvas) is used for the screen, PNG, JPG, print and PDF, so all of them match and names in any language print correctly.
import { fmtINR } from './money.js';
import { t, getLang, statusLabel } from './i18n.js';
import { download, toast, ensureJsPdf } from './dom.js';
import { openWhatsApp } from './receipts.js';

const q3 = (n) => String(Math.round(Number(n) * 1000) / 1000);
const dmy = (d) => (d ? d.split('-').reverse().join('-') : '—');

/** Rupees in words, Indian system (lakh, crore). */
export function inWords(paise) {
  const A = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const T = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (n) => (n < 20 ? A[n] : `${T[Math.floor(n / 10)]}${n % 10 ? ` ${A[n % 10]}` : ''}`);
  const words = (n) => { const o = []; if (n >= 1e7) { o.push(`${words(Math.floor(n / 1e7))} Crore`); n %= 1e7; } if (n >= 1e5) { o.push(`${two(Math.floor(n / 1e5))} Lakh`); n %= 1e5; } if (n >= 1000) { o.push(`${two(Math.floor(n / 1000))} Thousand`); n %= 1000; } if (n >= 100) { o.push(`${A[Math.floor(n / 100)]} Hundred`); n %= 100; } if (n) o.push(two(n)); return o.join(' '); };
  const v = Math.abs(paise); const r = Math.floor(v / 100); const p = v % 100;
  return `Rupees ${r ? words(r) : 'Zero'}${p ? ` and ${two(p)} Paise` : ''} Only`;
}

export function slipModel(w, ym, s, settings, label) {
  const earn = [
    ...s.work.map((x) => [`${x.category}`, `${q3(x.qty)} ${x.unit} × ${fmtINR(x.ratePaise)}`, x.amount]),
    ...(s.base + s.pending ? [[t('salMonthly'), '', s.base + s.pending]] : []),
    ...s.bonusRows.map((p) => [t('salBonus'), p.salaryWhy ?? p.notes ?? '', p.amountPaise]),
  ];
  return {
    factory: settings.factoryName || 'My Factory', address: settings.factoryAddress || '', phone: settings.factoryPhone || '', logo: settings.logo || '',
    ym, label, name: w.name, code: w.code, department: w.department || '—', joining: dmy(w.joiningDate), mobile: w.mobile || '',
    att: settings.attendanceStatuses.filter((x) => s.att.counts[x.code]).map((x) => [statusLabel(x), s.att.counts[x.code]]), present: s.att.present,
    earn, gross: s.gross, cuts: s.cutRows.map((p) => [t('salDeduct'), p.salaryWhy ?? p.notes ?? '', -p.amountPaise]), deductions: s.deductions,
    net: s.net, opening: s.opening, advances: s.advances, paid: s.paid, balance: s.balance,
    pays: s.payments.map((p) => [dmy(p.date), `${t(p.type)} · ${p.mode}`, p.receiptNo, p.amountPaise]),
  };
}
const base = (m) => ['Salary_Slip', m.ym, m.code, m.name].map((x) => String(x || '').replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '')).filter(Boolean).join('_');

export async function slipCanvas(m, scale = 2) {
  window.fmpBusy?.(true);
  try { return await draw(m, scale); } finally { window.fmpBusy?.(false); }
}
async function draw(m, scale) {
  const W = 620; const M = 30; const MAX = 8; const pays = m.pays.slice(-MAX);
  const c = document.createElement('canvas'); let g = c.getContext('2d');
  const F = (w, s) => `${w} ${s}px system-ui, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", sans-serif`;
  let logo = null; if (m.logo) { try { logo = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = m.logo; }); } catch { /* bad image ignored */ } }
  const paint = (dry) => {
    const txt = (s, x, y, f, col, al = 'left', mw) => { g.font = f; g.fillStyle = col; g.textAlign = al; if (!dry) g.fillText(s, x, y, mw); };
    const fit = (s, f, mw) => { g.font = f; let o = String(s); if (g.measureText(o).width <= mw) return o; while (o.length > 1 && g.measureText(`${o}…`).width > mw) o = o.slice(0, -1); return `${o}…`; };
    const box = (x, y, w, h, col) => { if (!dry) { g.fillStyle = col; g.fillRect(x, y, w, h); } };
    const NAVY = '#1f3a5f', INK = '#1d2330', MUT = '#5b6372', LINE = '#e3e0d9';
    box(0, 0, W, 8, NAVY);
    let x0 = M; if (logo) { if (!dry) g.drawImage(logo, M, 26, 56, 56); x0 = M + 68; }
    txt(fit(m.factory, F(700, 22), W - x0 - M), x0, 48, F(700, 22), INK);
    if (m.address) txt(fit(m.address, F(400, 12), W - x0 - M), x0, 67, F(400, 12), MUT);
    if (m.phone) txt(`Ph: ${m.phone}`, x0, 84, F(400, 12), MUT);
    box(M, 98, W - 2 * M, 34, NAVY);
    txt(t('salSlip').toUpperCase(), M + 14, 120, F(800, 15), '#fff'); txt(m.label, W - M - 14, 120, F(700, 14), '#fff', 'right');
    let y = 160;
    const half = (W - 2 * M) / 2;
    [[t('worker'), m.name, t('workerId'), m.code], [t('department'), m.department, t('joiningDate'), m.joining]].forEach(([a, b, k, d]) => {
      txt(a, M, y, F(400, 12), MUT); txt(fit(b, F(700, 14), half - 14), M, y + 18, F(700, 14), INK);
      txt(k, M + half, y, F(400, 12), MUT); txt(fit(d, F(700, 14), half - 4), M + half, y + 18, F(700, 14), INK); y += 44;
    });
    if (m.att.length) { box(M, y - 10, W - 2 * M, 28, '#eef4fb'); txt(fit(`${t('attendance')}:  ${m.att.map(([k, n]) => `${k} ${n}`).join('   ·   ')}`, F(600, 12.5), W - 2 * M - 24), M + 12, y + 8, F(600, 12.5), NAVY); y += 40; }
    const head = (s, col, bg) => { box(M, y - 14, W - 2 * M, 26, bg); txt(s, M + 12, y + 3, F(800, 12), col); txt(t('amount'), W - M - 12, y + 3, F(800, 12), col, 'right'); y += 30; };
    const row = (k, sub, v, strong, col) => {
      const amt = fmtINR(v); const f = F(strong ? 800 : 600, strong ? 14.5 : 13.5); g.font = f; const aw = g.measureText(amt).width; const room = W - 2 * M - 40 - aw;
      const kk = fit(k, f, sub ? room * 0.5 : room); txt(kk, M + 12, y, f, col || INK); g.font = f; const kw = g.measureText(kk).width;
      if (sub) txt(fit(sub, F(400, 12), room - kw - 10), M + 12 + kw + 10, y, F(400, 12), MUT);
      txt(amt, W - M - 12, y, f, col || INK, 'right'); box(M, y + 10, W - 2 * M, 1, LINE); y += 28;
    };
    head(t('salEarn'), '#15803d', '#ecfdf3');
    if (m.earn.length) m.earn.forEach(([k, sub, v]) => row(k, sub, v)); else row(t('salNoWork'), '', 0);
    row(t('salTotalEarn'), '', m.gross, true); y += 8;
    if (m.cuts.length) { head(t('salDeduct'), '#b91c1c', '#fef2f2'); m.cuts.forEach(([k, sub, v]) => row(k, sub, v)); y += 8; }
    box(M, y - 12, W - 2 * M, m.net > 0 && getLang() !== 'hi' ? 56 : 38, NAVY);
    txt(t('salNet'), M + 14, y + 12, F(700, 15), '#fff'); txt(fmtINR(m.net), W - M - 14, y + 13, F(800, 19), '#fff', 'right');
    if (m.net > 0 && getLang() !== 'hi') { txt(fit(inWords(m.net), F(400, 11), W - 2 * M - 28), M + 14, y + 32, F(400, 11), '#d5e1f0'); y += 18; } y += 52;
    if (m.opening) row(m.opening > 0 ? t('salPrevDue') : t('salPrevAdv'), '', m.opening);
    if (m.advances) row(t('salAdvGiven'), '', -m.advances);
    if (m.paid) row(t('salPaidAlready'), '', -m.paid);
    row(m.balance < 0 ? t('salNextAdj') : m.balance ? t('salLeft') : t('salFull'), '', Math.abs(m.balance), true, m.balance > 0 ? '#b45309' : '#15803d');
    if (pays.length) {
      y += 6; txt(t('salPayList'), M, y, F(800, 11.5), MUT); y += 20;
      if (m.pays.length > MAX) { txt(`+ ${m.pays.length - MAX}`, M, y, F(400, 12), MUT); y += 18; }
      for (const [d, k, no, a] of pays) { txt(d, M, y, F(400, 12), INK); txt(fit(k, F(400, 12), 190), M + 84, y, F(400, 12), INK); txt(no, M + 284, y, F(400, 11), MUT); txt(fmtINR(a), W - M - 12, y, F(700, 12), INK, 'right'); y += 19; }
    }
    y += 62; box(M + 6, y, 170, 1, '#9aa0ab'); box(W - M - 176, y, 170, 1, '#9aa0ab');
    txt(t('salSignW'), M + 6, y + 18, F(400, 12), MUT); txt(t('salSignO'), W - M - 6, y + 18, F(400, 12), MUT, 'right');
    txt('Computer-generated salary slip · Factory Manager Pro', W / 2, y + 48, F(400, 10), '#9aa0ab', 'center');
    return y + 64;
  };
  const H = Math.ceil(paint(true)); c.width = W * scale; c.height = Math.round(H * scale); g = c.getContext('2d'); g.scale(scale, scale); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); paint(false);
  return c;
}
const blobOf = (c, type) => new Promise((res) => c.toBlob(res, type, 0.94));
async function pdfOf(models) {
  await ensureJsPdf(); const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'mm', format: 'a5', compress: true });
  doc.setProperties({ title: `Salary slip ${models[0].label}`, creator: 'Factory Manager Pro' });
  for (let i = 0; i < models.length; i++) {
    const c = await slipCanvas(models[i], models.length > 20 ? 2 : 2.6); if (i) doc.addPage();
    const k = Math.min(142 / c.width, 204 / c.height); const w = c.width * k;
    doc.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', (148 - w) / 2, 3, w, c.height * k, undefined, 'FAST');
  }
  return doc.output('blob');
}
export async function downloadSlip(m, kind) {
  if (kind === 'pdf') { download(`${base(m)}.pdf`, await pdfOf([m])); return; }
  download(`${base(m)}.${kind}`, await blobOf(await slipCanvas(m, 2.4), kind === 'jpg' ? 'image/jpeg' : 'image/png'));
}
export async function downloadAllSlips(models, ym) { download(`Salary_Slips_${ym}.pdf`, await pdfOf(models)); }
export async function printSlip(m) {
  const url = (await slipCanvas(m, 2.4)).toDataURL('image/png');
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
  f.contentDocument.write('<html><head><style>@page{size:A5;margin:6mm}body{margin:0}img{max-width:100%;max-height:196mm;display:block;margin:auto}</style></head><body><img></body></html>');
  f.contentDocument.close(); f.contentDocument.title = base(m); f.contentDocument.querySelector('img').src = url;
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 350);
}
export function slipText(m) {
  return [`*${m.factory}*`, `*${t('salSlip')} · ${m.label}*`, `${m.name} (${m.code})`, '', ...(m.att.length ? [`${t('attendance')}: ${m.att.map(([k, n]) => `${k} ${n}`).join(', ')}`] : []),
    ...m.earn.map(([k, s, v]) => `• ${k}${s ? ` (${s})` : ''}: ${fmtINR(v)}`), ...m.cuts.map(([k, s, v]) => `• ${k}${s ? ` (${s})` : ''}: −${fmtINR(v)}`), `*${t('salNet')}: ${fmtINR(m.net)}*`,
    ...(m.opening ? [`${m.opening > 0 ? t('salPrevDue') : t('salPrevAdv')}: ${fmtINR(m.opening)}`] : []), ...(m.advances ? [`${t('salAdvGiven')}: −${fmtINR(m.advances)}`] : []), ...(m.paid ? [`${t('salPaidAlready')}: −${fmtINR(m.paid)}`] : []),
    `*${m.balance < 0 ? t('salNextAdj') : m.balance ? t('salLeft') : t('salFull')}: ${fmtINR(Math.abs(m.balance))}*`].join('\n');
}
export function slipWhatsApp(m) { openWhatsApp(m.mobile, slipText(m)); }
export async function shareSlip(m) {
  const file = new File([await pdfOf([m])], `${base(m)}.pdf`, { type: 'application/pdf' });
  const data = { files: [file], title: `${t('salSlip')} ${m.label}`, text: slipText(m) };
  if (navigator.canShare?.(data)) { try { await navigator.share(data); } catch (e) { if (e.name !== 'AbortError') throw e; } } else { await downloadSlip(m, 'pdf'); toast(t('salNoShare')); }
}
