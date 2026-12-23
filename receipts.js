// Read-only receipts generated from an existing payment record (never writes to the ledger).
// PDF: jsPDF (vector text). PNG/JPG: pure Canvas API (system fonts, so Hindi names render).
import { fmtINR } from './money.js';
import { download, toast, ensureJsPdf } from './dom.js';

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

const rs = (p) => fmtINR(p, 'Rs. ');
const fileBase = (m) => `${m.receiptNo}_${(m.workerCode || '').replace(/[^\w-]/g, '')}`;

export function receiptPdf(m) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a5', compress: true });
  const W = 148; let y = 14;
  doc.setProperties({ title: `Receipt ${m.receiptNo}`, subject: 'Worker payment receipt', creator: 'Factory Manager Pro' });
  if (m.logo && /^data:image\/(png|jpe?g)/.test(m.logo)) {
    try { doc.addImage(m.logo, m.logo.includes('png') ? 'PNG' : 'JPEG', 12, 10, 18, 18); } catch { /* bad image ignored */ }
  }
  const x0 = m.logo ? 34 : 12;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(ascii(m.factory), x0, y + 2);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90);
  if (m.address) doc.text(ascii(m.address), x0, y + 7, { maxWidth: W - x0 - 12 });
  if (m.phone) doc.text(`Ph: ${ascii(m.phone)}`, x0, y + 11);
  doc.setTextColor(0);
  y = 34; doc.setDrawColor(31, 58, 95); doc.setLineWidth(0.6); doc.line(12, y, W - 12, y);
  y += 8; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(m.type.toUpperCase() + ' RECEIPT', 12, y);
  doc.setFontSize(9); doc.text(m.receiptNo, W - 12, y, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.text(`Date: ${m.date}`, W - 12, y + 5, { align: 'right' });
  y += 12;
  const kv = [['Worker', ascii(m.workerName)], ['Worker ID', m.workerCode], ['Department', ascii(m.department)], ['Work Period', m.period], ['Payment Mode', m.mode]];
  doc.setFontSize(9.5);
  for (const [k, v] of kv) { doc.setTextColor(100); doc.text(k, 12, y); doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.text(String(v || '—'), 48, y); doc.setFont('helvetica', 'normal'); y += 6; }
  y += 2;
  doc.setFillColor(236, 253, 243); doc.rect(12, y - 5, W - 24, 8 + m.paidFor.length * 6, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(21, 128, 61); doc.text(m.type === 'Adjustment' ? 'ADJUSTMENT FOR' : 'THIS PAYMENT IS FOR', 15, y); doc.setTextColor(0); y += 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  for (const l of m.paidFor) { doc.text(ascii(l.text), 15, y, { maxWidth: W - 60 }); doc.text(rs(l.amount), W - 15, y, { align: 'right' }); y += 6; }
  y += 6; doc.setFontSize(9.5);
  doc.setFillColor(244, 242, 238); doc.rect(12, y - 5, W - 24, 8, 'F');
  doc.setFont('helvetica', 'bold'); doc.text('Particulars', 15, y); doc.text('Amount', W - 15, y, { align: 'right' }); y += 8;
  doc.setFont('helvetica', 'normal');
  m.rows.forEach(([k, v], i) => {
    const strong = i === 2;
    doc.setFont('helvetica', strong ? 'bold' : 'normal');
    doc.text(k, 15, y); doc.text(rs(v), W - 15, y, { align: 'right' });
    doc.setDrawColor(220); doc.setLineWidth(0.2); doc.line(12, y + 2.5, W - 12, y + 2.5); y += 8;
  });
  if (m.workDone.length) { y += 1; doc.setFontSize(8); doc.setTextColor(90); const wl = doc.splitTextToSize(`Work done till ${m.date}: ${ascii(m.workDone.join(', '))}`, W - 24); doc.text(wl.slice(0, 3), 12, y); y += Math.min(3, wl.length) * 4 + 3; doc.setTextColor(0); }
  if (m.notes) { y += 2; doc.setFontSize(8.5); doc.setTextColor(90); doc.text(`Notes: ${ascii(m.notes)}`, 12, y, { maxWidth: W - 24 }); doc.setTextColor(0); y += 10; }
  if (y + 16 > 186) { doc.addPage(); y = 40; } else y = Math.max(y + 16, 176);
  doc.setDrawColor(120); doc.line(14, y, 60, y); doc.line(W - 60, y, W - 14, y);
  doc.setFontSize(8.5); doc.text('Receiver signature', 14, y + 5); doc.text('Authorised signatory', W - 14, y + 5, { align: 'right' });
  doc.setFontSize(7.5); doc.setTextColor(130); doc.text('Computer-generated receipt from Factory Manager Pro. Re-downloads are identical to the original.', W / 2, 202, { align: 'center' });
  if (m.reversed) {
    doc.setTextColor(192, 57, 43); doc.setFontSize(40); doc.setFont('helvetica', 'bold');
    doc.text('REVERSED', W / 2, 120, { align: 'center', angle: 25 });
  }
  return doc;
}

// jsPDF core fonts are Latin-1 only; transliterate common symbols and drop the rest.
function ascii(s) { return String(s ?? '').replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?').replace(/\?{2,}/g, '?'); }

export async function receiptCanvas(m, scale = 2) {
  window.fmpBusy?.(true);
  try { return await receiptCanvasInner(m, scale); } finally { window.fmpBusy?.(false); }
}
async function receiptCanvasInner(m, scale = 2) {
  const W = 540; const H = 790 + m.paidFor.length * 24 + (m.workDone.length ? 40 : 0);
  const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d'); g.scale(scale, scale);
  const font = (w, s) => `${w} ${s}px system-ui, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", sans-serif`;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1f3a5f'; g.fillRect(0, 0, W, 8);
  let x0 = 28;
  if (m.logo) {
    try { const img = await loadImg(m.logo); g.drawImage(img, 28, 26, 56, 56); x0 = 96; } catch { /* ignore */ }
  }
  g.fillStyle = '#1d2330'; g.font = font(700, 22); g.fillText(m.factory, x0, 50, W - x0 - 24);
  g.font = font(400, 12); g.fillStyle = '#5b6372';
  if (m.address) g.fillText(m.address, x0, 70, W - x0 - 24);
  if (m.phone) g.fillText(`Ph: ${m.phone}`, x0, 86);
  g.fillStyle = '#1f3a5f'; g.fillRect(28, 100, W - 56, 2);
  g.fillStyle = '#1d2330'; g.font = font(700, 17); g.fillText(`${m.type.toUpperCase()} RECEIPT`, 28, 134);
  g.textAlign = 'right'; g.font = font(700, 13); g.fillText(m.receiptNo, W - 28, 128); g.font = font(400, 12); g.fillText(`Date: ${m.date}`, W - 28, 146); g.textAlign = 'left';
  let y = 182;
  for (const [k, v] of [['Worker', m.workerName], ['Worker ID', m.workerCode], ['Department', m.department], ['Work period', m.period], ['Payment mode', m.mode]]) {
    g.fillStyle = '#7a8191'; g.font = font(400, 13); g.fillText(k, 28, y);
    g.fillStyle = '#1d2330'; g.font = font(600, 14); g.fillText(String(v || '—'), 160, y, W - 190); y += 26;
  }
  { const bh = 34 + m.paidFor.length * 24; g.fillStyle = '#ecfdf3'; g.fillRect(28, y - 8, W - 56, bh); g.fillStyle = '#16a34a'; g.fillRect(28, y - 8, 4, bh);
    g.fillStyle = '#15803d'; g.font = font(800, 11.5); g.fillText(m.type === 'Adjustment' ? 'ADJUSTMENT FOR' : 'THIS PAYMENT IS FOR', 42, y + 12); let yy = y + 36;
    for (const l of m.paidFor) { g.fillStyle = '#1d2330'; g.font = font(600, 13.5); g.fillText(l.text, 42, yy, W - 190); g.textAlign = 'right'; g.font = font(700, 13.5); g.fillText(fmtINR(l.amount), W - 42, yy); g.textAlign = 'left'; yy += 24; }
    y += bh + 8; }
  y += 10; g.fillStyle = '#f4f2ee'; g.fillRect(28, y - 18, W - 56, 30);
  g.fillStyle = '#4b5363'; g.font = font(700, 12); g.fillText('PARTICULARS', 40, y); g.textAlign = 'right'; g.fillText('AMOUNT', W - 40, y); g.textAlign = 'left';
  y += 34;
  m.rows.forEach(([k, v], i) => {
    const strong = i === 2;
    g.fillStyle = strong ? '#1d2330' : '#4b5363'; g.font = font(strong ? 700 : 500, strong ? 16 : 14); g.fillText(k, 40, y);
    g.textAlign = 'right'; g.fillText(fmtINR(v), W - 40, y); g.textAlign = 'left';
    g.fillStyle = '#e3e0d9'; g.fillRect(28, y + 10, W - 56, 1); y += 36;
  });
  if (m.workDone.length) { g.fillStyle = '#5b6372'; g.font = font(500, 11.5); wrap(g, `Work done till ${m.date}: ${m.workDone.join(', ')}`, 28, y, W - 56, 15); y += 38; }
  if (m.notes) { g.fillStyle = '#5b6372'; g.font = font(400, 12); wrap(g, `Notes: ${m.notes}`, 28, y + 4, W - 56, 16); }
  y = H - 100;
  g.fillStyle = '#9aa0ab'; g.fillRect(36, y, 150, 1); g.fillRect(W - 186, y, 150, 1);
  g.fillStyle = '#5b6372'; g.font = font(400, 12); g.fillText('Receiver signature', 36, y + 18); g.textAlign = 'right'; g.fillText('Authorised signatory', W - 36, y + 18); g.textAlign = 'center';
  g.fillStyle = '#9aa0ab'; g.font = font(400, 10); g.fillText('Computer-generated receipt · Factory Manager Pro', W / 2, H - 20); g.textAlign = 'left';
  if (m.reversed) { g.save(); g.translate(W / 2, 400); g.rotate(-0.4); g.fillStyle = 'rgba(192,57,43,.35)'; g.font = font(800, 64); g.textAlign = 'center'; g.fillText('REVERSED', 0, 0); g.restore(); }
  return c;
}
function wrap(g, text, x, y, maxW, lh) {
  let line = ''; for (const w of text.split(' ')) { const tl = line ? `${line} ${w}` : w; if (g.measureText(tl).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = tl; } if (line) g.fillText(line, x, y);
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const canvasBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));

export async function downloadReceipt(m, kind) {
  if (kind === 'pdf') { await ensureJsPdf(); const d = receiptPdf(m); download(`${fileBase(m)}.pdf`, d.output('blob')); return; }
  const c = await receiptCanvas(m);
  const type = kind === 'jpg' ? 'image/jpeg' : 'image/png';
  download(`${fileBase(m)}.${kind}`, await canvasBlob(c, type, 0.92));
}

export async function printReceipt(m) {
  const c = await receiptCanvas(m);
  const url = c.toDataURL('image/png');
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.contentDocument.write(`<html><head><title>${m.receiptNo}</title><style>@page{size:A5;margin:8mm}body{margin:0}img{width:100%}</style></head><body><img src="${url}"></body></html>`);
  f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 300);
}

export function whatsappText(m) {
  return [`*${m.factory}* — ${m.type} Receipt`, `Receipt: ${m.receiptNo}`, `Date: ${m.date}`, `Worker: ${m.workerName} (${m.workerCode})`,
    `Work period: ${m.period}`, '', '*This payment is for:*', ...m.paidFor.map((l) => `• ${l.text}: ${fmtINR(l.amount)}`), '',
    ...(m.workDone.length ? [`Work done till ${m.date}: ${m.workDone.join(', ')}`] : []), `Total earnings: ${fmtINR(m.rows[0][1])}`, `Previous payments: ${fmtINR(m.rows[1][1])}`,
    `*Paid now: ${fmtINR(m.current)}* via ${m.mode}`, `Balance: ${fmtINR(m.balance)}`, m.reversed ? '⚠️ This payment was REVERSED.' : '', '(Receipt file attached separately)'].filter(Boolean).join('\n');
}
export function shareWhatsApp(m) {
  const phone = (m.mobile || '').replace(/\D/g, '');
  const url = `https://wa.me/${phone ? '91' + phone.slice(-10) : ''}?text=${encodeURIComponent(whatsappText(m))}`;
  window.open(url, '_blank', 'noopener');
  toast('WhatsApp opened — attach the downloaded receipt file in the chat.');
}
export async function shareNative(m, kind = 'pdf') {
  let file;
  if (kind === 'pdf') await ensureJsPdf();
  if (kind === 'pdf') file = new File([receiptPdf(m).output('blob')], `${fileBase(m)}.pdf`, { type: 'application/pdf' });
  else file = new File([await canvasBlob(await receiptCanvas(m), 'image/png')], `${fileBase(m)}.png`, { type: 'image/png' });
  const data = { files: [file], title: `Receipt ${m.receiptNo}`, text: whatsappText(m) };
  if (navigator.canShare?.(data)) { try { await navigator.share(data); } catch (e) { if (e.name !== 'AbortError') throw e; } }
  else { await downloadReceipt(m, kind); toast('Sharing files is not supported here — the receipt was downloaded instead.'); }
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
const billBase = (m) => `${m.billNo}_${String(m.customer || '').replace(/[^\w-]+/g, '_').slice(0, 24)}`;

export function saleBillPdf(m) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a5', compress: true });
  const W = 148; const H = 210; let y = 14;
  doc.setProperties({ title: `Bill ${m.billNo}`, subject: 'Sale bill', creator: 'Factory Manager Pro' });
  if (m.logo && /^data:image\/(png|jpe?g)/.test(m.logo)) { try { doc.addImage(m.logo, m.logo.includes('png') ? 'PNG' : 'JPEG', 12, 10, 18, 18); } catch { /* ignore */ } }
  const x0 = m.logo ? 34 : 12;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(ascii(m.factory), x0, y + 2);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90);
  if (m.address) doc.text(ascii(m.address), x0, y + 7, { maxWidth: W - x0 - 12 });
  if (m.phone) doc.text(`Ph: ${ascii(m.phone)}`, x0, y + 11);
  doc.setTextColor(0); y = 34; doc.setDrawColor(31, 58, 95); doc.setLineWidth(0.6); doc.line(12, y, W - 12, y);
  y += 8; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('BILL / INVOICE', 12, y);
  doc.setFontSize(9); doc.text(m.billNo, W - 12, y, { align: 'right' }); doc.setFont('helvetica', 'normal'); doc.text(`Date: ${m.date}`, W - 12, y + 5, { align: 'right' });
  y += 8; doc.setFontSize(9.5); doc.setTextColor(100); doc.text('Bill to', 12, y); doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.text(ascii(m.customer), 32, y);
  doc.setFont('helvetica', 'normal'); if (m.mobile) { y += 5; doc.setTextColor(100); doc.text('Mobile', 12, y); doc.setTextColor(0); doc.text(m.mobile, 32, y); }
  y += 8;
  const cols = [15, 68, 108, W - 15]; // item | qty | rate(right) | amount(right)
  const head = () => { doc.setFillColor(244, 242, 238); doc.rect(12, y - 5, W - 24, 8, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
    doc.text('Item', cols[0], y); doc.text('Qty', cols[1], y); doc.text('Rate', cols[2], y, { align: 'right' }); doc.text('Amount', cols[3], y, { align: 'right' }); doc.setFont('helvetica', 'normal'); y += 7; };
  head();
  for (const it of m.items) {
    if (y > H - 50) { doc.addPage(); y = 16; head(); }
    doc.text(ascii(it.name).slice(0, 28), cols[0], y); doc.text(`${qtyTxt(it.qty)} ${ascii(it.unit)}`.slice(0, 13), cols[1], y); doc.text(rs(it.rate), cols[2], y, { align: 'right' }); doc.text(rs(it.total), cols[3], y, { align: 'right' });
    doc.setDrawColor(225); doc.setLineWidth(0.2); doc.line(12, y + 2.2, W - 12, y + 2.2); y += 6.5;
  }
  y += 3;
  const sumRow = (k, v, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 10.5 : 9); doc.text(k, 88, y); doc.text(v, W - 15, y, { align: 'right' }); y += bold ? 7 : 5.5; };
  if (m.discount) { sumRow('Subtotal', rs(m.subtotal)); sumRow('Discount', `- ${rs(m.discount)}`); }
  sumRow('Bill total', rs(m.total), true); sumRow('Received', rs(m.received)); sumRow(m.due ? 'Balance due' : 'Fully paid', rs(m.due), true);
  if (m.payments.length) {
    y += 2; doc.setFontSize(8); doc.setTextColor(90); doc.text(`Payments: ${m.payments.map((p) => `${p.date} ${rs(p.amount)} (${p.mode})`).join(';  ')}`.slice(0, 400), 12, y, { maxWidth: W - 24 }); doc.setTextColor(0); y += 8;
  }
  if (m.notes) { doc.setFontSize(8.5); doc.setTextColor(90); doc.text(`Notes: ${ascii(m.notes)}`, 12, y, { maxWidth: W - 24 }); doc.setTextColor(0); y += 8; }
  if (m.otherDues.length) {
    if (y > H - 50 - m.otherDues.length * 5) { doc.addPage(); y = 18; }
    doc.setFillColor(255, 247, 230); doc.rect(12, y - 4, W - 24, 9 + Math.min(8, m.otherDues.length) * 5 + 7, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(146, 64, 14); doc.text('PREVIOUS DUES', 15, y + 1); y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(60);
    for (const o of m.otherDues.slice(0, 8)) { doc.text(`${o.billNo}  ·  ${o.date}`, 15, y); doc.text(rs(o.due), W - 15, y, { align: 'right' }); y += 5; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(146, 64, 14); doc.text('Total outstanding (all bills)', 15, y + 1.5); doc.text(rs(m.accountDue), W - 15, y + 1.5, { align: 'right' }); doc.setTextColor(0); y += 8;
  }
  doc.setFont('helvetica', 'normal'); doc.setTextColor(0);
  doc.setFontSize(8.5); doc.setDrawColor(120); doc.line(W - 60, H - 24, W - 14, H - 24); doc.text('Authorised signatory', W - 14, H - 19, { align: 'right' });
  doc.setFontSize(7.5); doc.setTextColor(130); doc.text('Computer-generated bill · Factory Manager Pro · Thank you for your business!', W / 2, H - 8, { align: 'center' });
  if (!m.due) { doc.setTextColor(30, 140, 80); doc.setFontSize(30); doc.setFont('helvetica', 'bold'); doc.text('PAID', W - 40, 62, { angle: 18 }); }
  return doc;
}

export async function saleBillCanvas(m, scale = 2) {
  window.fmpBusy?.(true);
  try { return await saleBillCanvasInner(m, scale); } finally { window.fmpBusy?.(false); }
}
async function saleBillCanvasInner(m, scale = 2) {
  const W = 540; const rowH = 30;
  const H = 470 + m.items.length * rowH + (m.discount ? 52 : 0) + (m.payments.length ? 22 + Math.min(6, m.payments.length) * 18 : 0) + (m.notes ? 34 : 0) + (m.otherDues.length ? 64 + Math.min(8, m.otherDues.length) * 20 : 0);
  const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d'); g.scale(scale, scale);
  const font = (w, s) => `${w} ${s}px system-ui, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", sans-serif`;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#1f3a5f'; g.fillRect(0, 0, W, 8);
  let x0 = 28;
  if (m.logo) { try { const img = await loadImg(m.logo); g.drawImage(img, 28, 26, 56, 56); x0 = 96; } catch { /* ignore */ } }
  g.fillStyle = '#1d2330'; g.font = font(700, 22); g.fillText(m.factory, x0, 50, W - x0 - 24);
  g.font = font(400, 12); g.fillStyle = '#5b6372'; if (m.address) g.fillText(m.address, x0, 70, W - x0 - 24); if (m.phone) g.fillText(`Ph: ${m.phone}`, x0, 86);
  g.fillStyle = '#1f3a5f'; g.fillRect(28, 100, W - 56, 2);
  g.fillStyle = '#1d2330'; g.font = font(700, 17); g.fillText('BILL / INVOICE', 28, 134);
  g.textAlign = 'right'; g.font = font(700, 13); g.fillText(m.billNo, W - 28, 128); g.font = font(400, 12); g.fillText(`Date: ${m.date}`, W - 28, 146); g.textAlign = 'left';
  g.fillStyle = '#7a8191'; g.font = font(400, 13); g.fillText('Bill to', 28, 176); g.fillStyle = '#1d2330'; g.font = font(700, 15); g.fillText(m.customer, 100, 176, W - 130);
  if (m.mobile) { g.fillStyle = '#7a8191'; g.font = font(400, 13); g.fillText('Mobile', 28, 198); g.fillStyle = '#1d2330'; g.font = font(600, 14); g.fillText(m.mobile, 100, 198); }
  let y = 232; g.fillStyle = '#f4f2ee'; g.fillRect(28, y - 18, W - 56, 28);
  g.fillStyle = '#4b5363'; g.font = font(700, 11.5); g.fillText('ITEM', 38, y); g.fillText('QTY', 270, y); g.fillText('RATE', 350, y); g.textAlign = 'right'; g.fillText('AMOUNT', W - 38, y); g.textAlign = 'left';
  y += rowH;
  for (const it of m.items) {
    g.fillStyle = '#1d2330'; g.font = font(600, 13.5); g.fillText(it.name, 38, y, 220);
    g.fillStyle = '#4b5363'; g.font = font(500, 13); g.fillText(`${qtyTxt(it.qty)} ${it.unit}`, 270, y, 76); g.fillText(fmtINR(it.rate), 350, y, 90);
    g.fillStyle = '#1d2330'; g.font = font(700, 13.5); g.textAlign = 'right'; g.fillText(fmtINR(it.total), W - 38, y); g.textAlign = 'left';
    g.fillStyle = '#ece9e3'; g.fillRect(28, y + 10, W - 56, 1); y += rowH;
  }
  y += 10;
  const sum = (k, v, strong, color) => { g.fillStyle = color || (strong ? '#1d2330' : '#4b5363'); g.font = font(strong ? 800 : 500, strong ? 16 : 13.5); g.fillText(k, 290, y); g.textAlign = 'right'; g.fillText(v, W - 38, y); g.textAlign = 'left'; y += strong ? 30 : 26; };
  if (m.discount) { sum('Subtotal', fmtINR(m.subtotal)); sum('Discount', `− ${fmtINR(m.discount)}`); }
  sum('Bill total', fmtINR(m.total), true); sum('Received', fmtINR(m.received), false, '#15803d');
  sum(m.due ? 'Balance due' : 'Fully paid ✓', fmtINR(m.due), true, m.due ? '#b45309' : '#15803d');
  if (m.payments.length) {
    g.fillStyle = '#7a8191'; g.font = font(700, 11); g.fillText('PAYMENTS RECEIVED', 28, y); y += 18; g.font = font(400, 12);
    for (const p of m.payments.slice(0, 6)) { g.fillText(`${p.date} · ${fmtINR(p.amount)} · ${p.mode}`, 28, y); y += 18; }
  }
  if (m.notes) { g.fillStyle = '#5b6372'; g.font = font(400, 12); wrap(g, `Notes: ${m.notes}`, 28, y + 8, W - 56, 16); y += 34; }
  if (m.otherDues.length) {
    const n = Math.min(8, m.otherDues.length); const bh = 54 + n * 20;
    g.fillStyle = '#fff7e6'; g.fillRect(28, y, W - 56, bh); g.fillStyle = '#f59e0b'; g.fillRect(28, y, 4, bh);
    g.fillStyle = '#92400e'; g.font = font(800, 11.5); g.fillText('PREVIOUS DUES', 42, y + 20); let yy = y + 40; g.font = font(500, 12.5); g.fillStyle = '#4b5363';
    for (const o of m.otherDues.slice(0, n)) { g.fillText(`${o.billNo} · ${o.date}`, 42, yy); g.textAlign = 'right'; g.fillText(fmtINR(o.due), W - 42, yy); g.textAlign = 'left'; yy += 20; }
    g.fillStyle = '#92400e'; g.font = font(800, 14); g.fillText('Total outstanding (all bills)', 42, yy + 2); g.textAlign = 'right'; g.fillText(fmtINR(m.accountDue), W - 42, yy + 2); g.textAlign = 'left';
  }
  g.textAlign = 'center'; g.fillStyle = '#9aa0ab'; g.font = font(400, 10); g.fillText('Computer-generated bill · Factory Manager Pro · Thank you!', W / 2, H - 16); g.textAlign = 'left';
  if (!m.due) { g.save(); g.translate(W - 110, 170); g.rotate(-0.3); g.strokeStyle = 'rgba(21,128,61,.55)'; g.lineWidth = 3; g.strokeRect(-56, -24, 112, 40); g.fillStyle = 'rgba(21,128,61,.7)'; g.font = font(800, 26); g.textAlign = 'center'; g.fillText('PAID', 0, 6); g.restore(); }
  return c;
}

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
export async function downloadSaleBill(m, kind) {
  if (kind === 'pdf') { await ensureJsPdf(); download(`${billBase(m)}.pdf`, saleBillPdf(m).output('blob')); return; }
  download(`${billBase(m)}.${kind}`, await canvasBlob(await saleBillCanvas(m), kind === 'jpg' ? 'image/jpeg' : 'image/png', 0.92));
}
export async function shareSaleBill(m, kind = 'pdf') {
  let file;
  if (kind === 'pdf') { await ensureJsPdf(); file = new File([saleBillPdf(m).output('blob')], `${billBase(m)}.pdf`, { type: 'application/pdf' }); }
  else file = new File([await canvasBlob(await saleBillCanvas(m), 'image/png')], `${billBase(m)}.png`, { type: 'image/png' });
  const data = { files: [file], title: `Bill ${m.billNo}`, text: saleWhatsappText(m) };
  if (navigator.canShare?.(data)) { try { await navigator.share(data); } catch (e) { if (e.name !== 'AbortError') throw e; } }
  else { await downloadSaleBill(m, kind); toast('Sharing files is not supported here — the bill was downloaded instead.'); }
}


// ================================================================ account statements (customer / supplier / worker)
/**
 * m = { factory, address, phone, logo, title, party, partyPhone, partyLabel, asOf, rows:[{date, desc, debit, credit, balance}],
 *       cols:[amountLabel, paidLabel], totals:{billed, paid, balance}, balanceLabel, dueItems:[{date, refNo, desc, amount, paid, due, age}] }
 */
const stmtBase = (m) => `Statement_${String(m.party || '').replace(/[^\w-]+/g, '_').slice(0, 28)}_${m.asOf}`;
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

export async function statementCanvas(m, scale = 2) {
  window.fmpBusy?.(true);
  try { return await statementCanvasInner(m, scale); } finally { window.fmpBusy?.(false); }
}
async function statementCanvasInner(m, scale = 2) {
  const W = 640; const maxRows = 30; const shownRows = m.rows.slice(-maxRows); const dueShown = m.dueItems.slice(0, 15);
  const c0 = document.createElement('canvas').getContext('2d');
  const font = (w, s) => `${w} ${s}px system-ui, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", sans-serif`;
  c0.font = font(500, 12.5);
  const wrapLines = (txt, maxW) => { const words = String(txt).split(' '); const out = []; let line = ''; for (const w of words) { const t2 = line ? line + ' ' + w : w; if (c0.measureText(t2).width > maxW && line) { out.push(line); line = w; } else line = t2; } if (line) out.push(line); return out.slice(0, 3); };
  const dueH = dueShown.reduce((s, it) => s + 12 + Math.max(wrapLines(`${it.refNo ? it.refNo + ' · ' : ''}${it.desc}`, 210).length * 16, 34), 0);
  const rowH = shownRows.reduce((s, r) => s + 12 + wrapLines(r.desc, 210).length * 16, 0);
  const H = 300 + (dueShown.length ? 64 + dueH : 0) + 64 + rowH + (m.rows.length > maxRows ? 24 : 0);
  const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d'); g.scale(scale, scale);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#1f3a5f'; g.fillRect(0, 0, W, 8);
  let x0 = 28;
  if (m.logo) { try { const img = await loadImg(m.logo); g.drawImage(img, 28, 24, 52, 52); x0 = 92; } catch { /* ignore */ } }
  g.fillStyle = '#1d2330'; g.font = font(700, 21); g.fillText(m.factory, x0, 48, W - x0 - 28);
  g.font = font(400, 12); g.fillStyle = '#5b6372'; if (m.address) g.fillText(m.address, x0, 67, W - x0 - 28); if (m.phone) g.fillText(`Ph: ${m.phone}`, x0, 83);
  g.fillStyle = '#1f3a5f'; g.fillRect(28, 96, W - 56, 2);
  g.fillStyle = '#1d2330'; g.font = font(800, 16); g.fillText(m.title.toUpperCase(), 28, 126);
  g.textAlign = 'right'; g.font = font(500, 12); g.fillStyle = '#5b6372'; g.fillText(`As on ${m.asOf}`, W - 28, 126); g.textAlign = 'left';
  g.fillStyle = '#7a8191'; g.font = font(500, 13); g.fillText(m.partyLabel, 28, 152); g.fillStyle = '#1d2330'; g.font = font(800, 15); g.fillText(m.party, 110, 152, 300);
  if (m.partyPhone) { g.textAlign = 'right'; g.font = font(500, 12.5); g.fillStyle = '#5b6372'; g.fillText(m.partyPhone, W - 28, 152); g.textAlign = 'left'; }
  const bw = (W - 56 - 20) / 3;
  [[m.cols[0], m.totals.billed, '#eef2ff', '#1d2330'], [m.cols[1], m.totals.paid, '#ecfdf3', '#15803d'], [m.balanceLabel, m.totals.balance, m.totals.balance > 0 ? '#fff7e6' : '#ecfdf3', m.totals.balance > 0 ? '#b45309' : '#15803d']].forEach(([k, v, bg, fg], i) => {
    const x = 28 + i * (bw + 10); g.fillStyle = bg; g.beginPath(); g.roundRect ? g.roundRect(x, 170, bw, 64, 12) : g.rect(x, 170, bw, 64); g.fill();
    g.fillStyle = '#5b6372'; g.font = font(600, 11.5); g.fillText(k, x + 14, 192, bw - 20); g.fillStyle = fg; g.font = font(800, 19); g.fillText(fmtINR(Math.abs(v)), x + 14, 220, bw - 20);
  });
  let y = 266;
  const colX = { date: 28, desc: 118, a: 422, b: 510, c: W - 28 };
  const header = (labels, bg) => { g.fillStyle = bg; g.fillRect(28, y - 17, W - 56, 26); g.fillStyle = '#4b5363'; g.font = font(700, 11);
    g.fillText(labels[0], colX.date + 8, y); g.fillText(labels[1], colX.desc, y); g.textAlign = 'right'; g.fillText(labels[2], colX.a, y); g.fillText(labels[3], colX.b, y); g.fillText(labels[4], colX.c - 8, y); g.textAlign = 'left'; y += 26; };
  if (dueShown.length) {
    g.fillStyle = '#92400e'; g.font = font(800, 12.5); g.fillText('PENDING (UNPAID) ITEMS', 28, y); y += 26;
    header(['DATE', 'FOR', 'AMOUNT', 'PAID', 'DUE'], '#fff7e6');
    for (const it of dueShown) {
      const lines = wrapLines(`${it.refNo ? it.refNo + ' · ' : ''}${it.desc}`, 210);
      g.fillStyle = '#1d2330'; g.font = font(600, 12.5); g.fillText(it.date || '—', colX.date + 8, y);
      g.font = font(500, 12.5); lines.forEach((l, i) => g.fillText(l, colX.desc, y + i * 16));
      g.textAlign = 'right'; g.fillStyle = '#4b5363'; g.fillText(fmtINR(it.amount), colX.a, y); g.fillText(fmtINR(it.paid), colX.b, y);
      g.fillStyle = (it.age || 0) > 30 ? '#dc2626' : '#b45309'; g.font = font(800, 12.5); g.fillText(fmtINR(it.due), colX.c - 8, y); g.textAlign = 'left';
      if (it.age) { g.fillStyle = (it.age || 0) > 30 ? '#dc2626' : '#9aa0ab'; g.font = font(600, 10.5); g.fillText(`${it.age} days`, colX.date + 8, y + 15); }
      y += 12 + Math.max(lines.length * 16, 34); g.fillStyle = '#f1ede6'; g.fillRect(28, y - 14, W - 56, 1);
    }
    y += 14;
  }
  g.fillStyle = '#1d2330'; g.font = font(800, 12.5); g.fillText(m.rows.length > maxRows ? `ACCOUNT · LAST ${maxRows} ENTRIES (full list in the PDF)` : 'ACCOUNT · ALL ENTRIES', 28, y); y += 26;
  header(['DATE', 'DETAILS', m.cols[0].toUpperCase().slice(0, 12), m.cols[1].toUpperCase().slice(0, 10), 'BALANCE'], '#f4f2ee');
  for (const r of shownRows) {
    const lines = wrapLines(r.desc, 210);
    g.fillStyle = '#1d2330'; g.font = font(600, 12.5); g.fillText(r.date || '—', colX.date + 8, y);
    g.font = font(500, 12.5); g.fillStyle = '#374151'; lines.forEach((l, i) => g.fillText(l, colX.desc, y + i * 16));
    g.textAlign = 'right'; g.fillStyle = '#1d2330'; if (r.debit) g.fillText(fmtINR(r.debit), colX.a, y); g.fillStyle = '#15803d'; if (r.credit) g.fillText(fmtINR(r.credit), colX.b, y);
    g.fillStyle = '#1d2330'; g.font = font(700, 12.5); g.fillText(fmtINR(r.balance), colX.c - 8, y); g.textAlign = 'left';
    y += 12 + lines.length * 16; g.fillStyle = '#f1ede6'; g.fillRect(28, y - 14, W - 56, 1);
  }
  g.textAlign = 'center'; g.fillStyle = '#9aa0ab'; g.font = font(400, 10); g.fillText('Computer-generated statement · Factory Manager Pro', W / 2, H - 12); g.textAlign = 'left';
  return c;
}

export function statementWhatsappText(m) {
  return [`*${m.factory}* — ${m.title}`, `${m.partyLabel}: ${m.party}`, `As on ${m.asOf}`, '',
    `${m.cols[0]}: ${fmtINR(m.totals.billed)}`, `${m.cols[1]}: ${fmtINR(m.totals.paid)}`, `*${m.balanceLabel}: ${fmtINR(Math.abs(m.totals.balance))}*`,
    ...(m.dueItems.length ? ['', '*Pending:*', ...m.dueItems.slice(0, 20).map((i) => `• ${i.date}${i.refNo ? ' ' + i.refNo : ''} — ${i.desc}: ${fmtINR(i.due)} due${i.paid ? ` (paid ${fmtINR(i.paid)} of ${fmtINR(i.amount)})` : ''}`)] : []),
    '', 'Thank you!'].join('\n');
}
export async function downloadStatement(m, kind) {
  if (kind === 'pdf') { await ensureJsPdf(); download(`${stmtBase(m)}.pdf`, statementPdf(m).output('blob')); return; }
  download(`${stmtBase(m)}.png`, await canvasBlob(await statementCanvas(m), 'image/png'));
}
export async function shareStatement(m, kind = 'pdf') {
  let file;
  if (kind === 'pdf') { await ensureJsPdf(); file = new File([statementPdf(m).output('blob')], `${stmtBase(m)}.pdf`, { type: 'application/pdf' }); }
  else file = new File([await canvasBlob(await statementCanvas(m), 'image/png')], `${stmtBase(m)}.png`, { type: 'image/png' });
  const data = { files: [file], title: m.title, text: statementWhatsappText(m) };
  if (navigator.canShare?.(data)) { try { await navigator.share(data); } catch (e) { if (e.name !== 'AbortError') throw e; } }
  else { await downloadStatement(m, kind); toast('Sharing files is not supported here — the statement was downloaded instead.'); }
}
