// Read-only receipts generated from an existing payment record (never writes to the ledger).
// PDF: jsPDF (vector text). PNG/JPG: pure Canvas API (system fonts, so Hindi names render).
import { fmtINR } from './money.js';
import { download, toast, ensureJsPdf } from './dom.js';

export function receiptModel(payment, worker, settings) {
  const s = payment.snapshot || { earnedPaise: 0, prevPaidPaise: 0, currentPaise: payment.amountPaise, balancePaise: 0 };
  const typeLabel = { payment: 'Payment', advance: 'Advance Payment', adjustment: 'Adjustment' }[payment.type] || 'Payment';
  const period = payment.periodFrom || payment.periodTo ? `${payment.periodFrom || '…'} to ${payment.periodTo || '…'}` : '—';
  return {
    factory: settings.factoryName || 'My Factory', address: settings.factoryAddress || '', phone: settings.factoryPhone || '', logo: settings.logo || '',
    receiptNo: payment.receiptNo, date: payment.date, type: typeLabel, reversed: payment.status === 'reversed',
    workerName: worker?.name || payment.workerName, workerCode: worker?.code || payment.workerCode, department: worker?.department || payment.department || '—',
    mobile: worker?.mobile || '', period, mode: payment.mode, notes: payment.notes || '',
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
  y += 3;
  doc.setFillColor(244, 242, 238); doc.rect(12, y - 5, W - 24, 8, 'F');
  doc.setFont('helvetica', 'bold'); doc.text('Particulars', 15, y); doc.text('Amount', W - 15, y, { align: 'right' }); y += 8;
  doc.setFont('helvetica', 'normal');
  m.rows.forEach(([k, v], i) => {
    const strong = i === 2;
    doc.setFont('helvetica', strong ? 'bold' : 'normal');
    doc.text(k, 15, y); doc.text(rs(v), W - 15, y, { align: 'right' });
    doc.setDrawColor(220); doc.setLineWidth(0.2); doc.line(12, y + 2.5, W - 12, y + 2.5); y += 8;
  });
  if (m.notes) { y += 2; doc.setFontSize(8.5); doc.setTextColor(90); doc.text(`Notes: ${ascii(m.notes)}`, 12, y, { maxWidth: W - 24 }); doc.setTextColor(0); y += 10; }
  y = Math.max(y + 18, 172);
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
  const W = 540; const H = 760;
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
  y += 10; g.fillStyle = '#f4f2ee'; g.fillRect(28, y - 18, W - 56, 30);
  g.fillStyle = '#4b5363'; g.font = font(700, 12); g.fillText('PARTICULARS', 40, y); g.textAlign = 'right'; g.fillText('AMOUNT', W - 40, y); g.textAlign = 'left';
  y += 34;
  m.rows.forEach(([k, v], i) => {
    const strong = i === 2;
    g.fillStyle = strong ? '#1d2330' : '#4b5363'; g.font = font(strong ? 700 : 500, strong ? 16 : 14); g.fillText(k, 40, y);
    g.textAlign = 'right'; g.fillText(fmtINR(v), W - 40, y); g.textAlign = 'left';
    g.fillStyle = '#e3e0d9'; g.fillRect(28, y + 10, W - 56, 1); y += 36;
  });
  if (m.notes) { g.fillStyle = '#5b6372'; g.font = font(400, 12); wrap(g, `Notes: ${m.notes}`, 28, y + 4, W - 56, 16); }
  y = 660;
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
    `Work period: ${m.period}`, `Total earnings: ${fmtINR(m.rows[0][1])}`, `Previous payments: ${fmtINR(m.rows[1][1])}`,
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
export function saleBillModel(sale, status, settings) {
  return {
    factory: settings.factoryName || 'My Factory', address: settings.factoryAddress || '', phone: settings.factoryPhone || '', logo: settings.logo || '',
    billNo: sale.billNo, date: sale.date, customer: sale.customerName, mobile: sale.customerPhone || '',
    items: (sale.items || []).map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, rate: i.ratePaise, total: i.totalPaise })),
    subtotal: sale.subtotalPaise, discount: sale.discountPaise || 0, total: sale.totalPaise, received: status.received, due: Math.max(0, status.due),
    payments: status.receipts.map((r) => ({ date: r.date, amount: r.amountPaise, mode: r.mode })), notes: sale.notes || '',
    status: status.status,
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
  const cols = [15, 78, 100, W - 15]; // item | qty | rate | amount(right)
  const head = () => { doc.setFillColor(244, 242, 238); doc.rect(12, y - 5, W - 24, 8, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
    doc.text('Item', cols[0], y); doc.text('Qty', cols[1], y); doc.text('Rate', cols[2], y); doc.text('Amount', cols[3], y, { align: 'right' }); doc.setFont('helvetica', 'normal'); y += 7; };
  head();
  for (const it of m.items) {
    if (y > H - 50) { doc.addPage(); y = 16; head(); }
    doc.text(ascii(it.name).slice(0, 34), cols[0], y); doc.text(`${qtyTxt(it.qty)} ${ascii(it.unit)}`.slice(0, 14), cols[1], y); doc.text(rs(it.rate), cols[2], y); doc.text(rs(it.total), cols[3], y, { align: 'right' });
    doc.setDrawColor(225); doc.setLineWidth(0.2); doc.line(12, y + 2.2, W - 12, y + 2.2); y += 6.5;
  }
  y += 3;
  const sumRow = (k, v, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 10.5 : 9); doc.text(k, 88, y); doc.text(v, W - 15, y, { align: 'right' }); y += bold ? 7 : 5.5; };
  if (m.discount) { sumRow('Subtotal', rs(m.subtotal)); sumRow('Discount', `- ${rs(m.discount)}`); }
  sumRow('Bill total', rs(m.total), true); sumRow('Received', rs(m.received)); sumRow(m.due ? 'Balance due' : 'Fully paid', rs(m.due), true);
  if (m.payments.length) {
    y += 2; doc.setFontSize(8); doc.setTextColor(90); doc.text(`Payments: ${m.payments.map((p) => `${p.date} ${rs(p.amount)} (${p.mode})`).join(';  ')}`.slice(0, 400), 12, y, { maxWidth: W - 24 }); doc.setTextColor(0); y += 8;
  }
  if (m.notes) { doc.setFontSize(8.5); doc.setTextColor(90); doc.text(`Notes: ${ascii(m.notes)}`, 12, y, { maxWidth: W - 24 }); doc.setTextColor(0); }
  doc.setFontSize(8.5); doc.setDrawColor(120); doc.line(W - 60, H - 24, W - 14, H - 24); doc.text('Authorised signatory', W - 14, H - 19, { align: 'right' });
  doc.setFontSize(7.5); doc.setTextColor(130); doc.text('Computer-generated bill · Factory Manager Pro · Thank you for your business!', W / 2, H - 8, { align: 'center' });
  if (!m.due) { doc.setTextColor(30, 140, 80); doc.setFontSize(30); doc.setFont('helvetica', 'bold'); doc.text('PAID', W - 40, 62, { angle: 18 }); }
  return doc;
}

export async function saleBillCanvas(m, scale = 2) {
  const W = 540; const rowH = 30;
  const H = 470 + m.items.length * rowH + (m.discount ? 52 : 0) + (m.payments.length ? 22 + Math.min(6, m.payments.length) * 18 : 0) + (m.notes ? 34 : 0);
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
  if (m.notes) { g.fillStyle = '#5b6372'; g.font = font(400, 12); wrap(g, `Notes: ${m.notes}`, 28, y + 8, W - 56, 16); }
  g.textAlign = 'center'; g.fillStyle = '#9aa0ab'; g.font = font(400, 10); g.fillText('Computer-generated bill · Factory Manager Pro · Thank you!', W / 2, H - 16); g.textAlign = 'left';
  if (!m.due) { g.save(); g.translate(W - 110, 170); g.rotate(-0.3); g.strokeStyle = 'rgba(21,128,61,.55)'; g.lineWidth = 3; g.strokeRect(-56, -24, 112, 40); g.fillStyle = 'rgba(21,128,61,.7)'; g.font = font(800, 26); g.textAlign = 'center'; g.fillText('PAID', 0, 6); g.restore(); }
  return c;
}

export function saleWhatsappText(m) {
  return [`*${m.factory}* — Bill ${m.billNo}`, `Date: ${m.date}`, `To: ${m.customer}`, '',
    ...m.items.map((i) => `• ${i.name}: ${qtyTxt(i.qty)} ${i.unit} × ${fmtINR(i.rate)} = ${fmtINR(i.total)}`), '',
    ...(m.discount ? [`Subtotal: ${fmtINR(m.subtotal)}`, `Discount: −${fmtINR(m.discount)}`] : []), `*Bill total: ${fmtINR(m.total)}*`, `Received: ${fmtINR(m.received)}`,
    m.due ? `*Balance due: ${fmtINR(m.due)}*` : '✅ Fully paid — thank you!'].join('\n');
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
