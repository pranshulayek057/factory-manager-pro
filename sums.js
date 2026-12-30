// Works out a sum typed in an amount or quantity field, such as 250+180, 12*25 or 1000-10%.
// Own small parser: nothing typed is ever run as code. Returns NaN when the sum is not complete.
const OPS = /[-+*/xX×÷−–%()]/;
const clean = (s) => String(s ?? '').replace(/[,₹\s]/g, '').replace(/[xX×]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
/** True for "2+2" or "250+", false for "250", "-150" and "". */
export const isSum = (s) => { const c = clean(s); return OPS.test(c.replace(/^[-+]/, '')) && /^[\d.+\-*/%()]+$/.test(c); };
export function workOut(s) {
  const c = clean(s); let i = 0; let bad = !c || !/^[\d.+\-*/%()]+$/.test(c);
  const num = () => { const m = /^(\d+\.?\d*|\.\d+)/.exec(c.slice(i)); if (!m) { bad = true; return NaN; } i += m[0].length; return Number(m[0]); };
  const unit = () => { // a number, a bracket or a sign, with an optional % after it
    let v; if (c[i] === '-') { i++; const u = unit(); return { v: -u.v, pct: u.pct }; } if (c[i] === '+') { i++; return unit(); }
    if (c[i] === '(') { i++; v = add(); if (c[i] !== ')') bad = true; i++; } else v = num();
    if (c[i] === '%') { i++; return { v: v / 100, pct: true }; } return { v, pct: false };
  };
  const mul = () => { let a = unit(); while (!bad && (c[i] === '*' || c[i] === '/')) { const op = c[i++]; const b = unit(); if (op === '/' && b.v === 0) bad = true; a = { v: op === '*' ? a.v * b.v : a.v / b.v, pct: false }; } return a; };
  const add = () => { let v = mul().v; while (!bad && (c[i] === '+' || c[i] === '-')) { const op = c[i++]; const b = mul(); const x = b.pct ? v * b.v : b.v; v = op === '+' ? v + x : v - x; } return v; }; // 1000 - 10% takes 10% of 1000
  const v = add(); return bad || i < c.length || !Number.isFinite(v) || Math.abs(v) > 1e12 ? NaN : v;
}
