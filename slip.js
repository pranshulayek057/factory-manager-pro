// Salary slip: figures and WhatsApp text. paper.js draws it.
import { fmtINR } from './money.js';
import { t, statusLabel } from './i18n.js';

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
export function slipText(m) {
  return [`*${m.factory}*`, `*${t('salSlip')} · ${m.label}*`, `${m.name} (${m.code})`, '', ...(m.att.length ? [`${t('attendance')}: ${m.att.map(([k, n]) => `${k} ${n}`).join(', ')}`] : []),
    ...m.earn.map(([k, s, v]) => `• ${k}${s ? ` (${s})` : ''}: ${fmtINR(v)}`), ...m.cuts.map(([k, s, v]) => `• ${k}${s ? ` (${s})` : ''}: −${fmtINR(v)}`), `*${t('salNet')}: ${fmtINR(m.net)}*`,
    ...(m.opening ? [`${m.opening > 0 ? t('salPrevDue') : t('salPrevAdv')}: ${fmtINR(m.opening)}`] : []), ...(m.advances ? [`${t('salAdvGiven')}: −${fmtINR(m.advances)}`] : []), ...(m.paid ? [`${t('salPaidAlready')}: −${fmtINR(m.paid)}`] : []),
    `*${m.balance < 0 ? t('salNextAdj') : m.balance ? t('salLeft') : t('salFull')}: ${fmtINR(Math.abs(m.balance))}*`].join('\n');
}
