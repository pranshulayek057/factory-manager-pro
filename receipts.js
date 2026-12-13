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
