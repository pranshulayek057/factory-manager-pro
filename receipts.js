// Read-only receipt, bill and statement models plus their WhatsApp texts (never writes to the ledger). paper.js draws them.
import { fmtINR } from './money.js';

function ascii(s) { return String(s ?? '').replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?').replace(/\?{2,}/g, '?'); }
const rs = (p) => fmtINR(p, 'Rs. ');
const q3 = (n) => String(Math.round(Number(n) * 1000) / 1000);
export function receiptModel(payment, worker, settings, { production = [] } = {}) {
  const s = payment.snapshot || { earnedPaise: 0, prevPaidPaise: 0, currentPaise: payment.amountPaise, balancePaise: 0 };
  const typeLabel = { payment: 'Payment', advance: 'Advance Payment', adjustment: 'Adjustment' }[payment.type] || 'Payment';
  const period = payment.periodFrom && payment.periodTo ? `${payment.periodFrom} to ${payment.periodTo}` : payment.periodTo ? `Up to ${payment.periodTo}` : payment.periodFrom ? `From ${payment.periodFrom}` : '—';
  // What this money is for — printed so the worker has proof of exactly what was paid.
  const forWork = (payment.forWork || []).map((l) => ({ text: `${l.category} — ${q3(l.qty)} ${l.unit} x ${fmtINR(l.ratePaise)}`, amount: l.amountPaise }));
  const paidFor = forWork.length ? forWork
    : payment.salaryMonth ? [{ text: { base: 'Monthly salary', bonus: 'Bonus', deduction: 'Deduction' }[payment.salaryKind] || 'Salary', amount: payment.amountPaise }].map((l) => ({ ...l, text: `${l.text} for ${new Date(`${payment.salaryMonth}-01T00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}${payment.salaryWhy ? ` (${payment.salaryWhy})` : ''}` }))
    : payment.type === 'advance' ? [{ text: 'Advance (to be adjusted against future work)', amount: payment.amountPaise }]
      : payment.type === 'adjustment' ? [{ text: payment.amountPaise >= 0 ? 'Bonus / addition to earnings' : 'Deduction from earnings', amount: payment.amountPaise }]
        : [{ text: 'Part payment towards total earnings (not for specific items)', amount: payment.amountPaise }];
  // Work done up to this payment (item-wise) — gives the worker the full picture
  const g = new Map();
  for (const p of production.filter((x) => x.workerId === payment.workerId && x.status !== 'void' && !x.deleted && !x._del && x.date <= payment.date)) {
    const k = `${p.category}|${p.unit}`; const r = g.get(k) || { category: p.category, unit: p.unit, qty: 0, amount: 0 }; r.qty += Number(p.qty) || 0; r.amount += p.totalPaise; g.set(k, r);
  }
  const workDone = [...g.values()].sort((a, b) => b.amount - a.amount).map((r) => `${r.category} ${q3(r.qty)} ${r.unit}`);
  return {
    factory: settings.factoryName || 'My Factory', address: settings.factoryAddress || '', phone: settings.factoryPhone || '', logo: settings.logo || '',
    receiptNo: payment.receiptNo, date: payment.date, type: typeLabel, reversed: payment.status === 'reversed',
    workerName: worker?.name || payment.workerName, workerCode: worker?.code || payment.workerCode, department: worker?.department || payment.department || '—',
    mobile: worker?.mobile || '', period, mode: payment.mode, notes: payment.notes || '', paidFor, workDone,
    rows: [
      ['Total Earnings (to date)', s.earnedPaise], ['Previous Payments', s.prevPaidPaise], ['Current Payment', s.currentPaise], ['Remaining Balance', s.balancePaise],
    ],
    current: s.currentPaise, balance: s.balancePaise,
  };
}

export function whatsappText(m) {
  return [`*${m.factory}* — ${m.type} Receipt`, `Receipt: ${m.receiptNo}`, `Date: ${m.date}`, `Worker: ${m.workerName} (${m.workerCode})`,
    `Work period: ${m.period}`, '', '*This payment is for:*', ...m.paidFor.map((l) => `• ${l.text}: ${fmtINR(l.amount)}`), '',
    ...(m.workDone.length ? [`Work done till ${m.date}: ${m.workDone.join(', ')}`] : []), `Total earnings: ${fmtINR(m.rows[0][1])}`, `Previous payments: ${fmtINR(m.rows[1][1])}`,
    `*Paid now: ${fmtINR(m.current)}* via ${m.mode}`, `Balance: ${fmtINR(m.balance)}`, m.reversed ? '⚠️ This payment was REVERSED.' : '', '(Receipt file attached separately)'].filter(Boolean).join('\n');
}
// ================================================================ sale bills (to customers)
/** Bill model from a sale + its payments. `upTo` is not used: a bill always shows its latest payment position. */
export function saleBillModel(sale, status, settings, extra = {}) {
  return {
    factory: settings.factoryName || 'My Factory', address: settings.factoryAddress || '', phone: settings.factoryPhone || '', logo: settings.logo || '',
    billNo: sale.billNo, date: sale.date, customer: sale.customerName, mobile: sale.customerPhone || '',
    items: (sale.items || []).map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, rate: i.ratePaise, total: i.totalPaise })),
    subtotal: sale.subtotalPaise, discount: sale.discountPaise || 0, total: sale.totalPaise, received: status.received, due: Math.max(0, status.due),
    payments: status.receipts.map((r) => ({ date: r.date, amount: r.amountPaise, mode: r.mode })), notes: sale.notes || '',
    status: status.status,
    otherDues: extra.otherDues || [], // other unpaid bills of the same customer: [{ billNo, date, due }]
    accountDue: extra.accountDue ?? Math.max(0, status.due), // everything the customer still owes, this bill included
  };
}
const qtyTxt = (q) => String(Math.round(q * 1000) / 1000);
export function saleWhatsappText(m) {
  return [`*${m.factory}* — Bill ${m.billNo}`, `Date: ${m.date}`, `To: ${m.customer}`, '',
    ...m.items.map((i) => `• ${i.name}: ${qtyTxt(i.qty)} ${i.unit} × ${fmtINR(i.rate)} = ${fmtINR(i.total)}`), '',
    ...(m.discount ? [`Subtotal: ${fmtINR(m.subtotal)}`, `Discount: −${fmtINR(m.discount)}`] : []), `*Bill total: ${fmtINR(m.total)}*`, `Received: ${fmtINR(m.received)}`,
    m.due ? `*Balance due: ${fmtINR(m.due)}*` : '✅ Fully paid — thank you!',
    ...(m.otherDues.length ? ['', '*Previous dues:*', ...m.otherDues.map((o) => `• ${o.billNo} (${o.date}): ${fmtINR(o.due)}`), `*Total outstanding: ${fmtINR(m.accountDue)}*`] : [])].join('\n');
}
export function dueReminderText(factory, c) {
  return [`Namaste ${c.name} 🙏`, `This is a friendly reminder from *${factory || 'us'}*.`, '',
    ...c.dueBills.map(({ sale, due }) => `• ${sale.billNo} (${sale.date}): ${fmtINR(due)} due`), '', `*Total due: ${fmtINR(c.due)}*`, 'Thank you!'].join('\n');
}
export function openWhatsApp(mobile, text) {
  const phone = String(mobile || '').replace(/\D/g, '');
  window.open(`https://wa.me/${phone ? '91' + phone.slice(-10) : ''}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
// ================================================================ account statements (customer / supplier / worker)
/**
 * m = { factory, address, phone, logo, title, party, partyPhone, partyLabel, asOf, rows:[{date, desc, debit, credit, balance}],
 *       cols:[amountLabel, paidLabel], totals:{billed, paid, balance}, balanceLabel, dueItems:[{date, refNo, desc, amount, paid, due, age}] }
 */
export function statementPdf(m) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210; const H = 297; const L = 14; const R = W - 14;
  doc.setProperties({ title: `${m.title} - ${ascii(m.party)}`, subject: 'Account statement', creator: 'Factory Manager Pro' });
  let y = 16;
  if (m.logo && /^data:image\/(png|jpe?g)/.test(m.logo)) { try { doc.addImage(m.logo, m.logo.includes('png') ? 'PNG' : 'JPEG', L, 10, 18, 18); } catch { /* ignore */ } }
  const x0 = m.logo ? L + 22 : L;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(ascii(m.factory), x0, y + 2);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
  if (m.address) doc.text(ascii(m.address), x0, y + 7.5, { maxWidth: R - x0 });
  if (m.phone) doc.text(`Ph: ${ascii(m.phone)}`, x0, y + 12);
  doc.setTextColor(0); y = 34; doc.setDrawColor(31, 58, 95); doc.setLineWidth(0.6); doc.line(L, y, R, y);
  y += 8; doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(ascii(m.title).toUpperCase(), L, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`As on ${m.asOf}`, R, y, { align: 'right' });
  y += 7; doc.setTextColor(100); doc.text(m.partyLabel, L, y); doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(ascii(m.party), L + 24, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); if (m.partyPhone) doc.text(`Mobile: ${m.partyPhone}`, R, y, { align: 'right' });
  // summary boxes
  y += 7; const bw = (R - L - 8) / 3;
  [[m.cols[0], m.totals.billed, [238, 242, 255]], [m.cols[1], m.totals.paid, [236, 253, 243]], [m.balanceLabel, m.totals.balance, m.totals.balance > 0 ? [255, 247, 230] : [236, 253, 243]]].forEach(([k, v, bg], i) => {
    const x = L + i * (bw + 4); doc.setFillColor(...bg); doc.roundedRect(x, y, bw, 15, 2, 2, 'F');
    doc.setFontSize(8); doc.setTextColor(90); doc.text(ascii(k), x + 4, y + 5.5); doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(i === 2 && v > 0 ? 146 : 20, i === 2 && v > 0 ? 64 : 30, i === 2 && v > 0 ? 14 : 40); doc.text(rs(Math.abs(v)), x + 4, y + 12); doc.setFont('helvetica', 'normal'); doc.setTextColor(0);
  });
  y += 23;
  // pending items
  if (m.dueItems.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(146, 64, 14); doc.text('PENDING (UNPAID) ITEMS', L, y); doc.setTextColor(0); y += 5;
    const ph = () => { doc.setFillColor(255, 247, 230); doc.rect(L, y - 4, R - L, 7, 'F'); doc.setFontSize(8.5); doc.setFont('helvetica', 'bold');
      doc.text('Date', L + 2, y); doc.text('For', L + 24, y); doc.text('Amount', 145, y, { align: 'right' }); doc.text('Paid', 170, y, { align: 'right' }); doc.text('Due', R - 2, y, { align: 'right' }); doc.setFont('helvetica', 'normal'); y += 6; };
    ph();
    for (const it of m.dueItems) {
      const lines = doc.splitTextToSize(ascii(`${it.refNo ? it.refNo + ' · ' : ''}${it.desc}${it.age ? `  (${it.age} days)` : ''}`), 72);
      if (y + lines.length * 4.2 > H - 20) { doc.addPage(); y = 18; ph(); }
      doc.setFontSize(8.5); doc.text(it.date || '-', L + 2, y); doc.text(lines, L + 24, y); doc.text(rs(it.amount), 145, y, { align: 'right' }); doc.text(rs(it.paid), 170, y, { align: 'right' });
      doc.setFont('helvetica', 'bold'); doc.text(rs(it.due), R - 2, y, { align: 'right' }); doc.setFont('helvetica', 'normal');
      y += lines.length * 4.2 + 2; doc.setDrawColor(235); doc.setLineWidth(0.2); doc.line(L, y - 2.5, R, y - 2.5);
    }
    y += 5;
  }
  // full account
  if (y > H - 40) { doc.addPage(); y = 18; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('ACCOUNT (ALL ENTRIES)', L, y); y += 5;
  const head = () => { doc.setFillColor(244, 242, 238); doc.rect(L, y - 4, R - L, 7, 'F'); doc.setFontSize(8.5); doc.setFont('helvetica', 'bold');
    doc.text('Date', L + 2, y); doc.text('Details', L + 24, y); doc.text(ascii(m.cols[0]), 145, y, { align: 'right' }); doc.text(ascii(m.cols[1]), 170, y, { align: 'right' }); doc.text('Balance', R - 2, y, { align: 'right' }); doc.setFont('helvetica', 'normal'); y += 6; };
  head();
  for (const r of m.rows) {
    const lines = doc.splitTextToSize(ascii(r.desc), 72);
    if (y + lines.length * 4.2 > H - 20) { doc.addPage(); y = 18; head(); }
    doc.setFontSize(8.5); doc.text(r.date || '-', L + 2, y); doc.text(lines, L + 24, y);
    if (r.debit) doc.text(rs(r.debit), 145, y, { align: 'right' }); if (r.credit) doc.text(rs(r.credit), 170, y, { align: 'right' });
    doc.text(rs(r.balance), R - 2, y, { align: 'right' });
    y += lines.length * 4.2 + 2; doc.setDrawColor(235); doc.setLineWidth(0.2); doc.line(L, y - 2.5, R, y - 2.5);
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(130); doc.text(`Computer-generated statement · Factory Manager Pro · Page ${i} of ${pages}`, W / 2, H - 8, { align: 'center' }); }
  return doc;
}

export function statementWhatsappText(m) {
  return [`*${m.factory}* — ${m.title}`, `${m.partyLabel}: ${m.party}`, `As on ${m.asOf}`, '',
    `${m.cols[0]}: ${fmtINR(m.totals.billed)}`, `${m.cols[1]}: ${fmtINR(m.totals.paid)}`, `*${m.balanceLabel}: ${fmtINR(Math.abs(m.totals.balance))}*`,
    ...(m.dueItems.length ? ['', '*Pending:*', ...m.dueItems.slice(0, 20).map((i) => `• ${i.date}${i.refNo ? ' ' + i.refNo : ''} — ${i.desc}: ${fmtINR(i.due)} due${i.paid ? ` (paid ${fmtINR(i.paid)} of ${fmtINR(i.amount)})` : ''}`)] : []),
    '', 'Thank you!'].join('\n');
}
