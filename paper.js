// Every receipt, bill, slip, voucher and statement is drawn here, on one canvas, in the design chosen in Settings.
// The same drawing is used on the screen and for PNG, JPG, PDF and print, so all of them always match.
import * as C from './calc.js';
import { fmtINR } from './money.js';
import { esc, isoDate, addDays } from './util.js';
import { t, statusLabel, getLang } from './i18n.js';
import { modal, icon, toast, download, ensureJsPdf } from './dom.js';
import { inWords } from './slip.js';

export const DESIGNS = ['royal', 'gold', 'ticket'];
export const COLOURS = {
  emerald: { k: '#0e4035', k3: '#17604f', g: '#e3bf72', t: '#f1f6f3', s: '#0e4035' },
  midnight: { k: '#152347', k3: '#24407c', g: '#e6c57e', t: '#f1f4fa', s: '#1d3569' },
  wine: { k: '#561429', k3: '#7f2440', g: '#f0c79a', t: '#fbf3f3', s: '#7a1d39' },
  copper: { k: '#23262d', k3: '#3b404b', g: '#eda878', t: '#f5f4f2', s: '#9a4a1c' },
};
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };
const q3 = (n) => String(Math.round(Number(n) * 1000) / 1000);
export const dLong = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? new Date(`${d.slice(0, 10)}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dShort = (d) => new Date(`${d}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
/** What the person chose: design and colour from Settings, sign and stamp switches from this device. */
export const paperStyle = (s = {}) => ({
  design: DESIGNS.includes(s.paperDesign) ? s.paperDesign : 'royal', colour: COLOURS[s.paperColour] ? s.paperColour : 'emerald', words: s.paperWords !== false,
  sign: ls.get('fmp.paper.sign') !== '0' && s.signature ? s.signature : '', stamp: ls.get('fmp.paper.stamp') !== '0',
});
const inW = (p) => (p > 0 && getLang() !== 'hi' ? inWords(p) : ''); // amount in words is in English only
const shop = (s) => ({ factory: s.factoryName || 'My Factory', address: s.factoryAddress || '', phone: s.factoryPhone || '', logo: s.logo || '' });

// ================================================================ drawing
const loadImg = (src) => new Promise((ok) => { if (!src) { ok(null); return; } const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const HEAD = '"Jakarta", "Inter", "Noto Deva", system-ui, "Segoe UI", Roboto, "Nirmala UI", sans-serif';
const TEXT = '"Inter", "Noto Deva", system-ui, "Segoe UI", Roboto, "Nirmala UI", sans-serif';
const SERIF = 'Georgia, "Noto Serif", "Times New Roman", "Noto Deva", serif';
let fontsReady = null;
const fonts = () => (fontsReady ||= Promise.race([Promise.all(['600 16px Inter', '800 16px Jakarta', '600 16px "Noto Deva"'].map((f) => document.fonts?.load(f, 'Aa₹कख').catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}));

/** p = paper model, st = paperStyle(). Returns a canvas; canvas.cuts lists the heights where a long page may be split. */
export async function paperCanvas(p, st, scale = 2) {
  window.fmpBusy?.(true);
  try { await fonts(); const [logo, sign] = await Promise.all([loadImg(p.logo), loadImg(st.sign)]); return draw(p, st, scale, logo, sign); } finally { window.fmpBusy?.(false); }
}
function draw(p, st, scale, logo, sign) {
  const D = st.design; const gold = D === 'gold', royal = D === 'royal', ticket = D === 'ticket';
  const Z = royal ? COLOURS[st.colour] : gold ? { k: '#5f3c06', g: '#b8812a', t: '#fdf6e3', s: '#7a4d08' } : { k: '#241400', g: '#e09a1f', t: '#fff1d3', s: '#0b7a4b' };
  const W = gold ? 660 : 600; const M = gold ? 58 : 36; const R = W - M; const IN = R - M;
  const INK = '#1b2130', MUT = '#5c6474', LINE = '#e4e6ec';
  const c = document.createElement('canvas'); let g = c.getContext('2d'); let cuts = [];
  const F = (w, s) => `${w} ${s}px ${TEXT}`; const FH = (w, s) => `${w} ${s}px ${gold ? SERIF : HEAD}`;
  const paint = (H, dry) => {
    cuts = [];
    const txt = (s, x, y, f, col, al = 'left', mw) => { if (dry) return; g.font = f; g.fillStyle = col; g.textAlign = al; g.fillText(String(s), x, y, mw); };
    const wid = (s, f) => { g.font = f; return g.measureText(String(s)).width; };
    const fit = (s, f, mw) => { let o = String(s ?? ''); if (wid(o, f) <= mw) return o; while (o.length > 1 && wid(`${o}…`, f) > mw) o = o.slice(0, -1); return `${o}…`; };
    const lines = (s, f, mw, max = 3) => {
      const out = []; let line = '';
      for (const w0 of String(s ?? '').split(/\s+/).filter(Boolean)) { const n = line ? `${line} ${w0}` : w0; if (line && wid(n, f) > mw) { out.push(line); line = w0; } else line = n; }
      if (line) out.push(line);
      if (out.length > max) { out[max - 1] = `${out.slice(max - 1).join(' ')}`; out.length = max; }
      return out.map((l) => fit(l, f, mw));
    };
    const rr = (x, y, w, h, r, col, stroke, lw = 1) => { if (dry) return; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); if (col) { g.fillStyle = col; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
    const hr = (y, col = LINE, h = 1) => { if (!dry) { g.fillStyle = col; g.fillRect(M, y, IN, h); } };
    let y;
    // ---- page and heading
    if (!dry) { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }
    const no = [p.no ? `${t('ppNo')} ${p.no}` : '', p.date].filter(Boolean).join('   ·   ');
    if (gold) {
      if (!dry) {
        const lg = g.createLinearGradient(0, 0, W, H); [[0, '#f3d58a'], [.2, '#b8812a'], [.38, '#f7e2a6'], [.58, '#a87222'], [.78, '#f0cf80'], [1, '#b8812a']].forEach(([a, b]) => lg.addColorStop(a, b));
        g.fillStyle = lg; g.fillRect(0, 0, W, H); g.fillStyle = '#fffdf7'; g.fillRect(22, 22, W - 44, H - 44);
        g.strokeStyle = '#b8812a'; g.lineWidth = 1.2; g.strokeRect(30, 30, W - 60, H - 60); g.strokeRect(34, 34, W - 68, H - 68);
        const corner = (x, y0, sx, sy) => { g.save(); g.translate(x, y0); g.scale(sx, sy); g.fillStyle = '#fffdf7'; g.fillRect(-6, -6, 46, 46); g.strokeStyle = '#a87222'; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath();
          g.moveTo(0, 40); g.lineTo(0, 0); g.lineTo(40, 0); g.moveTo(7, 34); g.lineTo(7, 7); g.lineTo(34, 7); g.moveTo(7, 21); g.quadraticCurveTo(7, 7, 21, 7); g.moveTo(13, 13); g.lineTo(22, 22); g.stroke(); g.restore(); };
        corner(30, 30, 1, 1); corner(W - 30, 30, -1, 1); corner(30, H - 30, 1, -1); corner(W - 30, H - 30, -1, -1);
      }
      y = 62; if (logo) { if (!dry) contain(g, logo, W / 2 - 32, y - 8, 64, 64); y += 70; }
      const nf = FH(700, 30); for (const l of lines(p.factory, nf, IN - 70, 2)) { y += 26; txt(l, W / 2, y, nf, '#5f3c06', 'center'); y += 8; }
      for (const l of [...lines(p.address, F(400, 13), IN, 2), ...(p.phone ? [`${t('ppPhone')} ${p.phone}`] : [])]) { y += 17; txt(l, W / 2, y, F(400, 13), MUT, 'center'); }
      y += 30; txt(fit(p.title, FH(700, 19), IN), W / 2, y, FH(700, 19), Z.s, 'center'); y += 20; txt(fit(no, F(500, 13), IN), W / 2, y, F(500, 13), MUT, 'center');
      y += 16; hr(y, Z.g, 1.5); hr(y + 4, Z.g, 1.5); y += 30;
    } else {
      const col = royal ? '#fff' : Z.k; const soft = royal ? '#eef0ee' : '#4a3200'; const nf = FH(800, 26); const left = M;
      const nl = lines(p.factory, nf, IN - 88, 2); const al = [...lines(p.address, F(400, 13), IN - 88, 2), ...(p.phone ? [`${t('ppPhone')} ${p.phone}`] : [])];
      const hh = 34 + nl.length * 31 + al.length * 18 + 62 + (royal ? 34 : 6);
      if (!dry) {
        if (royal) { g.fillStyle = Z.k; g.fillRect(0, 0, W, hh); const rg = g.createRadialGradient(W, 0, 10, W, 0, W * .85); rg.addColorStop(0, Z.k3); rg.addColorStop(1, `${Z.k}00`); g.fillStyle = rg; g.fillRect(0, 0, W, hh); g.fillStyle = Z.g; g.fillRect(0, 0, W, 6);
          const wave = () => { g.beginPath(); g.moveTo(0, hh - 20); g.bezierCurveTo(W * .3, hh + 8, W * .63, hh - 44, W, hh - 14); }; wave(); g.lineTo(W, hh + 2); g.lineTo(0, hh + 2); g.closePath(); g.fillStyle = '#fff'; g.fill(); wave(); g.strokeStyle = Z.g; g.lineWidth = 3; g.stroke(); }
        else { g.fillStyle = '#ffb83d'; g.fillRect(0, 0, W, hh); g.setLineDash([9, 7]); g.strokeStyle = '#c9ced9'; g.lineWidth = 2; g.beginPath(); g.moveTo(16, hh); g.lineTo(W - 16, hh); g.stroke(); g.setLineDash([]); g.fillStyle = '#d9dde6'; for (const x of [0, W]) { g.beginPath(); g.arc(x, hh, 13, 0, 7); g.fill(); } }
        const cx = R - 32, cy = 60;
        if (logo) { g.save(); g.beginPath(); g.arc(cx, cy, 32, 0, 7); g.fillStyle = '#fff'; g.fill(); g.clip(); contain(g, logo, cx - 24, cy - 24, 48, 48); g.restore(); g.beginPath(); g.arc(cx, cy, 32, 0, 7); g.strokeStyle = royal ? Z.g : '#fff'; g.lineWidth = 2.5; g.stroke(); }
        else if (royal) { g.strokeStyle = Z.g; for (const [r, w] of [[31, 2.2], [26, 1]]) { g.lineWidth = w; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); } txt([...String(p.factory).trim()][0]?.toUpperCase() || 'F', cx, cy + 9, FH(800, 25), Z.g, 'center'); }
      }
      y = 28; for (const l of nl) { y += 28; txt(l, left, y, nf, col); y += 3; } for (const l of al) { y += 18; txt(l, left, y, F(400, 13), soft); }
      y += 31; txt(fit(p.title, FH(750, 17), IN), left, y, FH(750, 17), royal ? Z.g : Z.k); y += 20; txt(fit(no, F(500, 13), IN), left, y, F(500, 13), soft);
      y = hh + 28;
    }
    // ---- who and when
    if (p.kv?.length) {
      const half = IN / 2; const pad = royal ? 16 : 0; const cw = half - pad - 8; const top = y; const rowsH = [];
      for (let i = 0; i < p.kv.length; i += 2) rowsH.push(Math.max(...p.kv.slice(i, i + 2).map(([, v]) => lines(v || '—', F(650, 14.5), cw, 2).length)) * 18 + 28);
      if (royal) { rr(M, top - 6, IN, rowsH.reduce((a, b) => a + b, 0) + 16, 14, Z.t); y += 10; }
      p.kv.forEach(([k, v], i) => { const x = M + pad + (i % 2) * half; const ry = y + rowsH.slice(0, i >> 1).reduce((a, b) => a + b, 0) + 10; txt(k, x, ry, F(400, 12.5), MUT); lines(v || '—', F(650, 14.5), cw, 2).forEach((l, j) => txt(l, x, ry + 19 + j * 18, F(650, 14.5), INK)); });
      y += rowsH.reduce((a, b) => a + b, 0) + (royal ? 20 : 8);
    }
    // ---- what this payment is for
    if (p.note) {
      const nb = lines(p.note[0], F(700, 14.5), IN - 62, 2); const ns = p.note[1] ? lines(p.note[1], F(400, 14), IN - 62, 3) : []; const h = (nb.length + ns.length) * 20 + 22;
      rr(M, y, IN, h, 12, '#eaf6ef'); if (!dry) { g.strokeStyle = '#137547'; g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(M + 16, y + 21); g.lineTo(M + 22, y + 27); g.lineTo(M + 33, y + 15); g.stroke(); }
      let ny = y + 26; nb.forEach((l) => { txt(l, M + 46, ny, F(700, 14.5), '#123c2a'); ny += 20; }); ns.forEach((l) => { txt(l, M + 46, ny, F(400, 14), '#123c2a'); ny += 20; }); y += h + 14;
    }
    // ---- attendance
    if (p.att?.boxes.length) {
      const n = Math.min(p.att.boxes.length, 6); const gap = 8; const bw = (IN - gap * (n - 1)) / n; const T = { good: ['#e3f5ea', '#0f5f38'], half: ['#fdf0d0', '#7a4a00'], bad: ['#fde4e2', '#9b1c1c'], off: ['#e9edf5', '#36435c'], none: ['#f1f1f3', '#555b67'] };
      p.att.boxes.slice(0, 6).forEach(([k, v, tone], i) => { const x = M + i * (bw + gap); const [bg, fg] = T[tone] || T.off; rr(x, y, bw, 58, 12, bg); txt(v, x + bw / 2, y + 28, FH(800, 21), fg, 'center'); txt(fit(k, F(500, 12.5), bw - 8), x + bw / 2, y + 47, F(500, 12.5), fg, 'center'); });
      y += 78; for (const l of p.att.notes.flatMap((s) => lines(s, F(400, 13), IN, 3))) { txt(l, M, y, F(400, 13), MUT); y += 18; } y += 6;
    }
    // ---- tables
    for (const s of p.tables || []) {
      const cols = s.head.length; const f = F(500, 14), fb = F(700, 14); const w = [];
      for (let i = 1; i < cols; i++) w[i] = Math.max(wid(s.head[i], F(700, 12.5)), ...s.rows.map((r) => wid(r.cells[i] ?? '', i === cols - 1 ? fb : f)), 30) + 16;
      let first = IN - w.slice(1).reduce((a, b) => a + b, 0); if (first < 130) { const k = (IN - 130) / (IN - first); for (let i = 1; i < cols; i++) w[i] *= k; first = 130; }
      if (s.title) { txt(s.title, M, y + 12, FH(750, 14.5), s.tone || Z.s); y += 24; }
      let x = M + first; txt(fit(s.head[0], F(700, 12.5), first - 8), M, y + 12, F(700, 12.5), ticket ? MUT : Z.s); for (let i = 1; i < cols; i++) { x += w[i]; txt(fit(s.head[i], F(700, 12.5), w[i] - 6), x, y + 12, F(700, 12.5), ticket ? MUT : Z.s, 'right'); }
      y += 22; hr(y, ticket ? LINE : Z.g, ticket ? 1 : 2); y += 4;
      for (const r of s.rows) {
        const ll = lines(r.cells[0], r.strong ? fb : f, first - 10, 4); const sub = r.sub ? lines(r.sub, F(400, 12.5), first + (r.wide ? 60 : 0) - 10, 3) : [];
        let ry = y + 20; ll.forEach((l) => { txt(l, M, ry, r.strong ? fb : f, r.col || INK); ry += 18; }); sub.forEach((l) => { txt(l, M, ry, F(400, 12.5), MUT); ry += 16; });
        x = M + first; for (let i = 1; i < cols; i++) { x += w[i]; const last = i === cols - 1; txt(r.cells[i] ?? '', x, y + 20, last || r.strong ? fb : f, r.col || INK, 'right', w[i] - 6); }
        y += 16 + ll.length * 18 + sub.length * 16; hr(y); cuts.push(y + 1);
      }
      y += 16;
    }
    for (const [k, v, col] of p.sums || []) { txt(k, M + IN * .45, y + 6, F(500, 14), MUT); txt(v, R, y + 6, F(650, 14), col || INK, 'right'); y += 24; }
    // ---- total
    if (p.total) {
      y += 2; if (gold && !dry) { const lg = g.createLinearGradient(M, 0, R, 0); lg.addColorStop(0, '#f8e7b9'); lg.addColorStop(.5, '#fdf6e0'); lg.addColorStop(1, '#f3d998'); rr(M, y, IN, 58, 6, lg, '#b8812a', 2); } else rr(M, y, IN, 58, 14, royal ? Z.k : Z.t);
      txt(fit(p.total[0], F(650, 15), IN * .5), M + 18, y + 35, F(650, 15), royal ? '#fff' : INK); txt(p.total[1], R - 18, y + 39, FH(800, 27), royal ? Z.g : gold ? '#7a4d08' : INK, 'right', IN * .5); y += 76; cuts.push(y - 8);
    }
    for (const [k, v, col, strong] of p.after || []) { txt(fit(k, F(strong ? 700 : 500, 14), IN - 150), M, y + 4, F(strong ? 700 : 500, 14), strong ? col || INK : MUT); txt(v, R, y + 4, F(strong ? 750 : 650, strong ? 15 : 14), col || INK, 'right'); y += 25; }
    if (p.after?.length) y += 6;
    // ---- words and stamp
    const words = st.words && p.words ? lines(p.words, F(400, 13), IN - (st.stamp && p.stamp ? 130 : 0), 3) : []; const stamped = st.stamp && p.stamp;
    if (words.length || stamped) {
      const h = Math.max(words.length * 19 + 8, stamped ? 112 : 0); let wy = y + h / 2 - (words.length - 1) * 9.5 + 4; words.forEach((l) => { txt(l, M, wy, F(400, 13), MUT); wy += 19; });
      if (stamped && !dry) { const col = p.stamp.tone === 'due' ? '#a5340c' : p.stamp.tone === 'part' ? (royal ? Z.s : '#a35c00') : royal || gold ? Z.s : '#0b7a4b';
        g.save(); g.translate(R - 56, y + 54); g.rotate(-.24); g.globalAlpha = .86; g.strokeStyle = g.fillStyle = col; g.lineWidth = 3.2; g.beginPath(); g.arc(0, 0, 49, 0, 7); g.stroke(); g.lineWidth = 1.3; g.beginPath(); g.arc(0, 0, 41, 0, 7); g.stroke();
        const w2 = p.stamp.text.toUpperCase().split(' '); g.textAlign = 'center'; const big = w2.length > 1 ? 17 : 23; w2.forEach((w, i) => { let z = big; while (z > 9 && wid(w, `800 ${z}px ${HEAD}`) > (w2.length > 1 ? 68 : 72)) z -= .5; g.font = `800 ${z}px ${HEAD}`; g.fillText(w, 0, w2.length > 1 ? -3 + i * 20 : 8); }); g.restore(); }
      y += h + 6;
    }
    for (const s of p.small || []) for (const l of lines(s, F(400, 12.5), IN, 5)) { txt(l, M, y + 4, F(400, 12.5), MUT); y += 17; }
    if (p.small?.length) y += 8;
    // ---- signatures
    if (p.signs) {
      cuts.push(y); y += 64; const sw = (IN - 40) / 2; if (sign && !dry) { const k = Math.min((sw - 10) / sign.width, 56 / sign.height); const w = sign.width * k, h = sign.height * k; g.drawImage(sign, R - sw / 2 - w / 2, y - h - 3, w, h); }
      if (!dry) { g.fillStyle = '#9aa1af'; g.fillRect(M, y, sw, 1); g.fillRect(R - sw, y, sw, 1); } txt(fit(p.signs[0], F(400, 13), sw), M + sw / 2, y + 18, F(400, 13), MUT, 'center'); txt(fit(p.signs[1], F(400, 13), sw), R - sw / 2, y + 18, F(400, 13), MUT, 'center'); y += 44;
    } else y += 10;
    txt(`${t('ppThanks')}  ·  ${t('ppMade')}`, W / 2, y + 4, F(400, 11), '#80879a', 'center', IN); y += gold ? 58 : 24;
    if (p.reversed && !dry) { g.save(); g.translate(W / 2, y / 2 + 60); g.rotate(-.4); g.textAlign = 'center'; g.font = `800 74px ${HEAD}`; g.fillStyle = 'rgba(192,57,43,.33)'; g.fillText('REVERSED', 0, 0); g.restore(); }
    return y;
  };
  const H = Math.ceil(paint(100, true)); c.width = W * scale; c.height = Math.round(H * scale); g = c.getContext('2d'); g.scale(scale, scale); paint(H, false); c.cuts = cuts.map((x) => Math.round(x * scale));
  return c;
}
function contain(g, im, x, y, w, h) { const k = Math.min(w / im.width, h / im.height); g.drawImage(im, x + (w - im.width * k) / 2, y + (h - im.height * k) / 2, im.width * k, im.height * k); }

// ================================================================ files, print and share
const blobOf = (c, type) => new Promise((r) => { c.toBlob(r, type, 0.94); });
/** One or more papers in one PDF. Short papers are A5, longer ones A4, very long ones run over several pages. */
export async function papersPdf(list, st) {
  await ensureJsPdf(); const { jsPDF } = window.jspdf; let doc = null; const scale = list.length > 20 ? 2 : 2.5;
  for (const p of list) {
    const c = await paperCanvas(p, st, scale); const ratio = c.height / c.width; const fmt = ratio <= 1.62 ? 'a5' : 'a4'; const [pw, ph] = fmt === 'a5' ? [148, 210] : [210, 297]; const m = fmt === 'a5' ? 4 : 8;
    const page = () => { if (doc) doc.addPage(fmt, 'p'); else { doc = new jsPDF({ unit: 'mm', format: fmt, compress: true }); doc.setProperties({ title: `${p.title} ${p.no || ''}`.trim(), creator: 'Factory Manager Pro' }); } };
    if (ratio <= 1.95) { const k = Math.min((pw - 2 * m) / c.width, (ph - 2 * m) / c.height); page(); doc.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', (pw - c.width * k) / 2, m, c.width * k, c.height * k, undefined, 'FAST'); continue; }
    const w = 160; const k = w / c.width; const max = (ph - 2 * m) / k; let from = 0;
    while (from < c.height - 2) {
      let to = Math.min(c.height, from + max); if (to < c.height) { const cut = c.cuts.filter((x) => x > from + max * .4 && x <= to).pop(); if (cut) to = cut; }
      const s = document.createElement('canvas'); s.width = c.width; s.height = Math.round(to - from); const g = s.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height); g.drawImage(c, 0, -from);
      page(); doc.addImage(s.toDataURL('image/jpeg', 0.9), 'JPEG', (pw - w) / 2, m, w, s.height * k, undefined, 'FAST'); from = to;
    }
  }
  return doc.output('blob');
}
export async function paperFile(p, st, kind) {
  if (kind === 'pdf') return papersPdf([p], st);
  return blobOf(await paperCanvas(p, st, 2.4), kind === 'jpg' ? 'image/jpeg' : 'image/png');
}
export async function downloadPaper(p, st, kind) { download(`${p.file}.${kind}`, await paperFile(p, st, kind)); }
export async function printPaper(p, st) {
  const url = (await paperCanvas(p, st, 2.4)).toDataURL('image/png');
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
  f.contentDocument.write('<html><head><style>@page{size:A5;margin:5mm}body{margin:0}img{max-width:100%;max-height:198mm;display:block;margin:auto}</style></head><body><img></body></html>');
  f.contentDocument.close(); f.contentDocument.title = p.file; f.contentDocument.querySelector('img').src = url;
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 350);
}
export async function sharePaper(p, st, text) {
  const file = new File([await paperFile(p, st, 'pdf')], `${p.file}.pdf`, { type: 'application/pdf' }); const data = { files: [file], title: `${p.title} ${p.no || ''}`.trim(), text };
  if (navigator.canShare?.(data)) { try { await navigator.share(data); } catch (e) { if (e.name !== 'AbortError') throw e; } } else { await downloadPaper(p, st, 'pdf'); toast(t('salNoShare')); }
}
const wa = (mobile, text) => { const n = String(mobile || '').replace(/\D/g, ''); window.open(`https://wa.me/${n ? '91' + n.slice(-10) : ''}?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); };

// ================================================================ one window for every paper
export const designPicker = (st) => `<div class="pp-pick" role="group" aria-label="${esc(t('ppDesign'))}">${DESIGNS.map((d) => `<button type="button" class="chip ${st.design === d ? 'on' : ''}" data-pd="${d}" aria-pressed="${st.design === d}">${esc(t(`pp_${d}`))}</button>`).join('')}</div>
  <div class="pp-clr" role="group" aria-label="${esc(t('ppColour'))}" ${st.design === 'royal' ? '' : 'hidden'}>${Object.entries(COLOURS).map(([k, z]) => `<button type="button" data-pc="${k}" style="--a:${z.k};--b:${z.g}" aria-label="${esc(t(`pc_${k}`))}" title="${esc(t(`pc_${k}`))}" aria-pressed="${st.colour === k}"></button>`).join('')}</div>`;
export function syncPicker(root, st) {
  root.querySelectorAll('[data-pd]').forEach((b) => { const on = b.dataset.pd === st.design; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  root.querySelectorAll('[data-pc]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.pc === st.colour)); const c = root.querySelector('.pp-clr'); if (c) c.hidden = st.design !== 'royal';
}
/** paperWindow(ctx, { paper, title, text, mobile, imgId }) */
export function paperWindow(ctx, { paper, title, text, mobile = '', imgId = 'rcImg' }) {
  const { S } = ctx; let set = { ...S.settings }; const st = () => paperStyle(set); const sw = (id, label, on, hide) => `<div class="switch-row" ${hide ? 'hidden' : ''}><span>${esc(label)}</span><label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label></div>`;
  const s0 = st();
  const md = modal({
    title,
    body: `${designPicker(s0)}<div class="pp-opts">${sw('ppSign', t('ppMySign'), Boolean(s0.sign), !paper.signs)}${sw('ppStamp', `${t('ppStamp')}${paper.stamp ? `: ${paper.stamp.text}` : ''}`, s0.stamp, !paper.stamp)}</div><div class="pp-view"><img class="receipt-preview" id="${imgId}" alt="${esc(paper.title)}"></div>`,
    foot: `<button type="button" class="btn" data-a="pdf">${icon('download')} PDF</button><button type="button" class="btn" data-a="png">${icon('download')} PNG</button><button type="button" class="btn" data-a="jpg">${icon('download')} JPG</button>
      <button type="button" class="btn" data-a="print">${icon('print')} ${t('print')}</button><button type="button" class="btn accent" data-a="wa">${t('whatsapp')}</button><button type="button" class="btn primary" data-a="share">${icon('share')} ${t('shareBtn')}</button>`,
  });
  md.el.classList.add('pp-modal'); const img = md.el.querySelector(`#${imgId}`); let seq = 0;
  const show = async () => { const n = ++seq; const u = (await paperCanvas(paper, st(), 1.7)).toDataURL('image/png'); if (n !== seq) return; img.classList.remove('in'); img.src = u; void img.offsetWidth; img.classList.add('in'); };
  const save = async (patch) => { set = { ...set, ...patch }; syncPicker(md.el, st()); show(); try { await S.repo.saveSettings(patch); Object.assign(S.settings, patch); } catch (e) { toast(e.message, 'bad'); } };
  md.el.querySelector('.modal-body').addEventListener('click', (e) => { const b = e.target.closest('[data-pd],[data-pc]'); if (!b) return; if (b.dataset.pd && b.dataset.pd !== st().design) save({ paperDesign: b.dataset.pd }); if (b.dataset.pc && b.dataset.pc !== st().colour) save({ paperColour: b.dataset.pc }); });
  const sg = md.el.querySelector('#ppSign');
  sg.onchange = () => { if (sg.checked && !set.signature) { sg.checked = false; signatureForm(ctx, (u) => { set.signature = u; ls.set('fmp.paper.sign', '1'); sg.checked = true; show(); }); return; } ls.set('fmp.paper.sign', sg.checked ? '1' : '0'); show(); };
  const sp = md.el.querySelector('#ppStamp'); sp.onchange = () => { ls.set('fmp.paper.stamp', sp.checked ? '1' : '0'); show(); };
  let busy = '';
  md.el.querySelector('.modal-foot').addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a || busy === a) return; busy = a;
    try {
      if (a === 'pdf' || a === 'png' || a === 'jpg') await downloadPaper(paper, st(), a);
      if (a === 'print') await printPaper(paper, st());
      if (a === 'wa') { await downloadPaper(paper, st(), 'png'); wa(mobile, text); toast(t('salWaNote')); }
      if (a === 'share') await sharePaper(paper, st(), text);
    } catch (err) { toast(err.message, 'bad'); } finally { if (busy === a) busy = ''; }
  });
  md.shown = show(); return md;
}

// ================================================================ signature (saved once in the business profile)
function trimInk(c) {
  const g = c.getContext('2d'); const { width: W, height: H } = c; const d = g.getImageData(0, 0, W, H).data; let a = W, b = H, x = -1, y = -1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (d[(j * W + i) * 4 + 3] > 24) { if (i < a) a = i; if (i > x) x = i; if (j < b) b = j; if (j > y) y = j; }
  if (x - a < 8 || y - b < 3) return ''; const k = Math.min(1, 420 / (x - a + 9), 170 / (y - b + 9)); const o = document.createElement('canvas'); o.width = Math.max(1, Math.round((x - a + 9) * k)); o.height = Math.max(1, Math.round((y - b + 9) * k));
  o.getContext('2d').drawImage(c, a - 4, b - 4, x - a + 9, y - b + 9, 0, 0, o.width, o.height); return o.toDataURL('image/png');
}
/** A photo of a signature on white paper: the paper becomes see-through and only the ink stays. */
export async function signFromPhoto(file) {
  const url = URL.createObjectURL(file); const im = await loadImg(url); URL.revokeObjectURL(url); if (!im) throw new Error(t('sgBadFile'));
  const k = Math.min(1, 1000 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  const D = g.getImageData(0, 0, c.width, c.height); const p = D.data; const hist = new Uint32Array(256); for (let i = 0; i < p.length; i += 4) hist[(p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 10 | 0]++;
  let paperL = 255, n = 0; const half = p.length / 8; while (paperL > 0 && (n += hist[paperL]) < half) paperL--; const cut = paperL * .72; // ink is clearly darker than the paper, whatever the light
  let ink = 0; for (let i = 0; i < p.length; i += 4) { const l = (p[i] * 3 + p[i + 1] * 6 + p[i + 2]) / 10; const a = l >= cut ? 0 : Math.min(255, (cut - l) * 7); p[i + 3] = a; if (a > 100) ink++; }
  g.putImageData(D, 0, 0); const out = ink > 40 && ink < p.length / 4 * .45 ? trimInk(c) : ''; if (!out) throw new Error(t('sgNone')); return out;
}
export function signatureForm(ctx, onSaved) {
  const { S } = ctx; let used = 0; let on = false;
  const done = async (u) => { await S.repo.saveSettings({ signature: u }); S.settings.signature = u; toast(t('sgSaved'), 'good'); onSaved?.(u); };
  const m = modal({
    title: t('sgTitle'), submitLabel: t('sgUse'),
    body: `<p class="hint" style="margin:0 0 10px">${esc(t('sgHint'))}</p><canvas id="sgPad" data-noswipe aria-label="${esc(t('sgTitle'))}"></canvas>
      <div class="btn-row" style="margin-top:10px"><button type="button" class="btn sm" id="sgClear">${esc(t('sgClear'))}</button><label class="btn sm">${icon('upload')} ${esc(t('sgUpload'))}<input type="file" id="sgFile" accept="image/*" class="vh"></label></div>`,
    onOpen: (f, close) => {
      const c = f.querySelector('#sgPad'); const g = c.getContext('2d', { willReadFrequently: true }); const size = () => { c.width = Math.max(2, c.clientWidth * 2); c.height = Math.max(2, c.clientHeight * 2); g.lineWidth = 5.5; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#15235c'; used = 0; }; size();
      const at = (e) => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height]; };
      c.onpointerdown = (e) => { e.preventDefault(); on = true; try { c.setPointerCapture(e.pointerId); } catch { /* */ } g.beginPath(); g.moveTo(...at(e)); };
      c.onpointermove = (e) => { if (!on) return; g.lineTo(...at(e)); g.stroke(); used++; f.querySelector('[data-err]').textContent = ''; }; c.onpointerup = c.onpointercancel = () => { on = false; };
      f.querySelector('#sgClear').onclick = size;
      f.querySelector('#sgFile').onchange = async (e) => { const x = e.target.files[0]; if (!x) return; try { await done(await signFromPhoto(x)); close(); } catch (err) { f.querySelector('[data-err]').textContent = err.message; e.target.value = ''; } };
    },
    onSubmit: async (f) => { const u = used > 3 ? trimInk(f.querySelector('#sgPad')) : ''; if (!u) throw new Error(t('sgFirst')); await done(u); },
  });
  return m;
}

// ================================================================ paper models
const sums3 = (tot, paid, due) => (due > 0 ? (paid > 0 ? { text: t('stPart'), tone: 'part' } : { text: t('stDue'), tone: 'due' }) : tot > 0 ? { text: t('stPaid'), tone: 'paid' } : null);
const clean = (s) => String(s || '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);

/** Attendance of one worker between two dates. A day without an entry is "Not marked", never absent. */
export function attendanceBox(S, worker, from, to) {
  const td = isoDate(); let a = from; const b = to > td ? td : to; if (worker.joiningDate && worker.joiningDate > a) a = worker.joiningDate; if (!a || a > b) return null;
  const rec = {}; for (const r of S.data.attendance) if (r.workerId === worker.id && !r.deleted && r.date >= a && r.date <= b) rec[r.date] = r.status;
  if (!Object.keys(rec).length) return null; const cnt = {}; const days = {}; let none = 0;
  for (let d = a, i = 0; d <= b && i < 370; d = addDays(d, 1), i++) { const s = rec[d]; if (!s) { none++; continue; } cnt[s] = (cnt[s] || 0) + 1; (days[s] ||= []).push(d); }
  const tone = { P: 'good', A: 'bad', H: 'half' }; const all = S.settings.attendanceStatuses; const lab = (x) => (x.code === 'WO' ? t('ppOff') : statusLabel(x));
  const boxes = all.filter((x) => cnt[x.code] || x.code === 'P' || x.code === 'A').map((x) => [lab(x), cnt[x.code] || 0, tone[x.code] || (x.value > 0 ? 'half' : 'off')]);
  if (none) boxes.push([t('ppNotMarked'), none, 'none']);
  const say = (code, key) => (days[code]?.length ? [`${t(key)}: ${days[code].map(dShort).join(', ')}`] : []);
  return { boxes, notes: [...say('A', 'ppAbsentOn'), ...say('H', 'ppHalfOn')], from: a, to: b };
}
const monthEnds = (ym) => [`${ym}-01`, `${ym}-${String(new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate()).padStart(2, '0')}`];

/** Worker payment. m = receiptModel(payment, …) */
export function paymentPaper(S, pay, m) {
  const w = S.workerMap[pay.workerId] || { id: pay.workerId, name: pay.workerName }; const s = S.settings; const work = pay.forWork?.length; const monthly = !work && pay.type === 'payment' && (pay.salaryMonth || w.monthlySalaryPaise > 0);
  const [mf, mt] = pay.salaryMonth ? monthEnds(pay.salaryMonth) : [pay.periodFrom, pay.periodTo || pay.date]; const adj = pay.type === 'adjustment'; const amt = pay.amountPaise; const why = pay.notes || '';
  const period = pay.salaryMonth ? new Date(`${pay.salaryMonth}-01T00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : pay.periodFrom && pay.periodTo ? `${dLong(pay.periodFrom)} – ${dLong(pay.periodTo)}` : pay.periodTo ? `${t('ppUpTo')} ${dLong(pay.periodTo)}` : '';
  const title = adj ? t('ppAdj') : pay.type === 'advance' ? t('ppAdvance') : work ? t('ppWorkPay') : monthly ? t('ppSalary') : t('ppCustom');
  const note = work ? [t('ppForWork'), pay.forWork.map((l) => l.category).join(', ')] : monthly ? [t('ppMonthly'), period] : pay.type === 'advance' ? [t('ppAdvance'), why || t('ppAdvNote')] : adj ? [m.paidFor[0]?.text || t('ppAdj'), why] : [t('ppCustom'), why || t('ppCustomNote')];
  const rows = work ? pay.forWork.map((l) => ({ cells: [l.category, `${q3(l.qty)} ${l.unit}`, fmtINR(l.ratePaise), fmtINR(l.amountPaise)] })) : m.paidFor.map((l) => ({ cells: [pay.type === 'payment' && !monthly ? why || t('ppCustom') : monthly && !pay.salaryMonth ? t('ppMonthly') : l.text, fmtINR(l.amount)] }));
  const att = monthly && mf && mt ? attendanceBox(S, w, mf, mt) : null; const bal = m.balance;
  return { ...shop(s), title, no: pay.receiptNo, date: dLong(pay.date), file: `${pay.receiptNo}_${clean(m.workerCode)}`,
    kv: [[t('ppPaidTo'), m.workerName], [t('workerId'), m.workerCode], [t('department'), m.department], ...(adj ? [] : [[t('ppPaidBy'), pay.mode]]), ...(period ? [[t('workPeriod'), period]] : [])],
    note, att, tables: [{ head: work ? [t('ppWorkDone'), t('qty'), t('rate'), t('amount')] : [t('ppDetails'), t('amount')], rows }],
    total: [adj ? t('ppAdjAmt') : t('ppAmtPaid'), fmtINR(amt)], words: inW(amt),
    after: monthly && m.rows[0][1] <= 0 ? [] : [[t('ppEarned'), fmtINR(m.rows[0][1])], [t('ppPrev'), fmtINR(m.rows[1][1])], [bal < 0 ? t('ppAdvLeft') : t('ppLeft'), fmtINR(Math.abs(bal)), bal > 0 ? '#a23b00' : '#0f6b3d', true]],
    small: [...(m.workDone.length && !work ? [`${t('ppWorkTill')} ${dLong(pay.date)}: ${m.workDone.join(', ')}`] : []), ...(why && (work || monthly) ? [`${t('notes')}: ${why}`] : [])],
    stamp: adj || m.reversed ? null : monthly && bal > 0 ? { text: t('stPart'), tone: 'part' } : { text: t('stPaid'), tone: 'paid' }, signs: [t('ppRecvSign'), t('ppAuthSign')], reversed: m.reversed };
}
/** Monthly salary slip. m = slipModel() */
export function slipPaper(S, w, m) {
  const [a, b] = monthEnds(m.ym); const row = ([k, sub, v]) => ({ cells: [k, fmtINR(v)], sub });
  return { ...shop(S.settings), title: t('salSlip'), no: '', date: m.label, file: ['Salary_Slip', m.ym, m.code, m.name].map((x) => String(x || '').replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '')).filter(Boolean).join('_'),
    kv: [[t('ppPaidTo'), m.name], [t('workerId'), m.code], [t('department'), m.department], [t('joiningDate'), m.joining]], att: attendanceBox(S, w, a, b),
    tables: [{ title: t('salEarn'), tone: '#0f6b3d', head: [t('ppDetails'), t('amount')], rows: [...(m.earn.length ? m.earn.map(row) : [{ cells: [t('salNoWork'), fmtINR(0)] }]), { cells: [t('salTotalEarn'), fmtINR(m.gross)], strong: true }] }, ...(m.cuts.length ? [{ title: t('salDeduct'), tone: '#9b1c1c', head: [t('ppDetails'), t('amount')], rows: m.cuts.map(row) }] : [])],
    total: [t('salNet'), fmtINR(m.net)], words: inW(m.net),
    after: [...(m.opening ? [[m.opening > 0 ? t('salPrevDue') : t('salPrevAdv'), fmtINR(m.opening)]] : []), ...(m.advances ? [[t('salAdvGiven'), fmtINR(-m.advances)]] : []), ...(m.paid ? [[t('salPaidAlready'), fmtINR(-m.paid)]] : []), [m.balance < 0 ? t('salNextAdj') : m.balance ? t('salLeft') : t('salFull'), fmtINR(Math.abs(m.balance)), m.balance > 0 ? '#a23b00' : '#0f6b3d', true]],
    small: m.pays.length ? [`${t('salPayList')}: ${m.pays.slice(-8).map(([d, k, , v]) => `${d} ${k} ${fmtINR(v)}`).join('; ')}`] : [],
    stamp: m.net > 0 || m.paid > 0 ? (m.balance <= 0 ? { text: t('stPaid'), tone: 'paid' } : m.paid > 0 || m.advances > 0 ? { text: t('stPart'), tone: 'part' } : { text: t('stDue'), tone: 'due' }) : null, signs: [t('salSignW'), t('ppAuthSign')] };
}
/** Sale bill. m = saleBillModel() */
export function billPaper(S, m) {
  return { ...shop(S.settings), title: t('ppBill'), no: m.billNo, date: dLong(m.date), file: `${m.billNo}_${clean(m.customer)}`,
    kv: [[t('ppBillTo'), m.customer], ...(m.mobile ? [[t('ppMobile'), m.mobile]] : [])],
    tables: [{ head: [t('item'), t('qty'), t('rate'), t('amount')], rows: m.items.map((i) => ({ cells: [i.name, `${q3(i.qty)} ${i.unit}`, fmtINR(i.rate), fmtINR(i.total)] })) }],
    sums: m.discount ? [[t('subtotal'), fmtINR(m.subtotal)], [t('discount'), `− ${fmtINR(m.discount)}`]] : [], total: [t('billTotal'), fmtINR(m.total)], words: inW(m.total),
    after: [[t('received'), fmtINR(m.received), '#0f6b3d'], [m.due ? t('stDue') : t('ppFullPaid'), fmtINR(m.due), m.due ? '#a23b00' : '#0f6b3d', true], ...m.otherDues.slice(0, 8).map((o) => [`${t('previousDues')}: ${o.billNo}, ${dLong(o.date)}`, fmtINR(o.due)]), ...(m.otherDues.length ? [[t('totalOutstanding'), fmtINR(m.accountDue), '#a23b00', true]] : [])],
    small: [...(m.payments.length ? [`${t('paymentsReceived')}: ${m.payments.slice(-6).map((p) => `${dLong(p.date)} ${fmtINR(p.amount)} (${p.mode})`).join('; ')}`] : []), ...(m.notes ? [`${t('notes')}: ${m.notes}`] : [])],
    stamp: sums3(m.total, m.received, m.due), signs: [t('ppCustSign'), t('ppAuthSign')] };
}
/** Money received from a customer: one or more sale receipts taken together. left = what the customer still owes. */
export function receivedPaper(S, list, bills, left) {
  const r = list[0]; const tot = list.reduce((s, x) => s + x.amountPaise, 0); const b0 = bills[r.saleId] || {}; const no = `RCV-${r.date.replace(/-/g, '')}-${String(r.batch || r.id).replace(/\W/g, '').slice(-4).toUpperCase()}`;
  return { ...shop(S.settings), title: t('ppReceived'), no, date: dLong(r.date), file: `${no}_${clean(b0.customerName)}`,
    kv: [[t('ppRecvFrom'), b0.customerName || r.customerName || '—'], [t('ppPaidBy'), r.mode], ...(b0.customerPhone ? [[t('ppMobile'), b0.customerPhone]] : [])],
    tables: [{ head: [t('ppAgainst'), t('amount')], rows: list.map((x) => ({ cells: [`${bills[x.saleId]?.billNo || x.billNo || ''}${bills[x.saleId]?.date ? `, ${dLong(bills[x.saleId].date)}` : ''}`, fmtINR(x.amountPaise)] })) }],
    total: [t('ppAmtRecv'), fmtINR(tot)], words: inW(tot), after: [[left > 0 ? t('ppCustLeft') : t('ppFullPaid'), fmtINR(Math.max(0, left)), left > 0 ? '#a23b00' : '#0f6b3d', true]],
    small: r.notes ? [`${t('notes')}: ${r.notes}`] : [], stamp: { text: t('stRecv'), tone: 'paid' }, signs: [t('ppCustSign'), t('ppAuthSign')] };
}
const voucherNo = (e, pre) => `${pre}-${String(e.date).slice(0, 10).replace(/-/g, '')}-${String(e.id).replace(/\W/g, '').slice(-4).toUpperCase()}`;
/** Factory or personal expense voucher. */
export function expensePaper(S, e, personal) {
  const no = voucherNo(e, 'EXP'); const who = personal ? e.merchant : e.vendor || e.workerName; const time = String(e.date).slice(11, 16); const note = [e.subcategory, e.itemName, e.notes].filter(Boolean).join(', ');
  return { ...shop(S.settings), title: t('ppVoucher'), no, date: `${dLong(e.date)}${time ? `, ${time}` : ''}`, file: `${no}_${clean(e.category)}`,
    kv: [[t('ppPaidTo'), who || '—'], [t('category'), e.category], [t('ppPaidBy'), e.mode], [t('ppKind'), personal ? t('personalExpenses') : t('factoryExpenses')]], tables: [{ head: [t('ppDetails'), t('amount')], rows: [{ cells: [note || e.category, fmtINR(e.amountPaise)] }] }],
    total: [t('ppAmtPaid'), fmtINR(e.amountPaise)], words: inW(e.amountPaise), stamp: { text: t('stPaid'), tone: 'paid' }, signs: [t('ppRecvSign'), t('ppAuthSign')], reversed: !C.activeExp(e) };
}
/** Payment to a supplier: one or more linked expenses taken together. */
export function supplierPaper(S, list) {
  const e = list[0]; const tot = list.reduce((s, x) => s + x.amountPaise, 0); const mv = (id) => S.data.stock_moves.find((x) => x.id === id) || {}; const m0 = mv(e.linkedPurchaseId); const no = voucherNo({ ...e, id: e.batch || e.id }, 'SUP');
  const left = C.supplierDues(S.data.stock_moves, S.data.expenses_factory).rows.find((r) => r.key === C.supplierKey(m0.supplier || e.vendor))?.due || 0;
  return { ...shop(S.settings), title: t('ppSupplier'), no, date: dLong(e.date), file: `${no}_${clean(m0.supplier || e.vendor)}`,
    kv: [[t('ppPaidTo'), m0.supplier || e.vendor || '—'], [t('ppPaidBy'), e.mode], ...(m0.supplierPhone ? [[t('ppMobile'), m0.supplierPhone]] : [])],
    tables: [{ head: [t('ppAgainstP'), t('amount')], rows: list.map((x) => { const m = mv(x.linkedPurchaseId); return { cells: [`${m.itemName || x.itemName || ''}${m.qty ? ` ${q3(m.qty)} ${m.unit}` : ''}`, fmtINR(x.amountPaise)], sub: [m.date ? dLong(m.date) : '', m.billRef].filter(Boolean).join(', ') }; }) }],
    total: [t('ppAmtPaid'), fmtINR(tot)], words: inW(tot), after: [[left > 0 ? t('ppSupLeft') : t('ppFullPaid'), fmtINR(left), left > 0 ? '#a23b00' : '#0f6b3d', true]], stamp: left > 0 ? { text: t('stPart'), tone: 'part' } : { text: t('stPaid'), tone: 'paid' }, signs: [t('ppSupSign'), t('ppAuthSign')] };
}
/** Account statement (customer, supplier, worker). m = statementModel(). At most the latest `max` entries. */
export function statementPaper(S, m, max = 40) {
  const rows = m.rows.slice(-max); const b = m.totals.balance;
  return { ...shop(S.settings), title: m.title, no: '', date: `${t('ppAsOn')} ${dLong(m.asOf)}`, file: `Statement_${clean(m.party)}_${m.asOf}`, kv: [[m.partyLabel, m.party], ...(m.partyPhone ? [[t('ppMobile'), m.partyPhone]] : [])],
    tables: [...(m.dueItems.length ? [{ title: t('pendingItems'), tone: '#a23b00', head: [t('forWhat'), t('paidWord'), t('due')], rows: m.dueItems.slice(0, 30).map((i) => ({ cells: [`${i.refNo ? `${i.refNo}, ` : ''}${i.desc}`, fmtINR(i.paid), fmtINR(i.due)], sub: `${i.date ? dLong(i.date) : ''}${i.age ? ` (${i.age} ${t('daysWord')})` : ''}` })) }] : []),
      { title: m.rows.length > max ? `${t('allEntries')} (${t('ppLatest')} ${max})` : t('allEntries'), head: [t('ppDetails'), m.cols[0], m.cols[1], t('ppBalance')], rows: rows.map((r) => ({ cells: [r.desc, r.debit ? fmtINR(r.debit) : '', r.credit ? fmtINR(r.credit) : '', fmtINR(r.balance)], sub: r.date ? dLong(r.date) : '' })) }],
    sums: [[m.cols[0], fmtINR(m.totals.billed)], [m.cols[1], fmtINR(m.totals.paid)]], total: [m.balanceLabel, fmtINR(Math.abs(b))], words: inW(b),
    stamp: b > 0 ? { text: t('stDue'), tone: 'due' } : m.totals.billed > 0 ? { text: t('stPaid'), tone: 'paid' } : null, signs: [m.partyLabel === 'Supplier' ? t('ppSupSign') : m.partyLabel === 'Worker' ? t('salSignW') : t('ppCustSign'), t('ppAuthSign')] };
}
/** Short WhatsApp text for the new papers. */
export const paperText = (p) => [`*${p.factory}*`, `*${p.title}*${p.no ? ` ${p.no}` : ''}`, p.date, '', ...p.kv.map(([k, v]) => `${k}: ${v}`), '', ...p.tables.flatMap((x) => x.rows.map((r) => `• ${r.cells[0]}: ${r.cells[r.cells.length - 1]}`)), '', `*${p.total[0]}: ${p.total[1]}*`, ...(p.after || []).map((a) => `${a[0]}: ${a[1]}`)].join('\n');
/** One month of expenses, category by category. */
export function monthPaper(S, title, label, cats, total) {
  return { ...shop(S.settings), title, no: '', date: label, file: `Expenses_${clean(label)}`, kv: [[t('ppPeriod'), label], [t('entriesWord'), String(cats.reduce((s, c) => s + c.count, 0))]],
    tables: [{ head: [t('category'), t('entriesWord'), t('share'), t('amount')], rows: cats.map((c) => ({ cells: [c.label, String(c.count), `${Math.round((c.total / total) * 100)}%`, fmtINR(c.total)] })) }], total: [t('totalSpent'), fmtINR(total)], words: inW(total), stamp: null, signs: null };
}
