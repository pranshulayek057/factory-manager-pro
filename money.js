// Integer-paisa money math. All amounts are stored as integer paise.
// Quantities are converted to integer thousandths ("milli-units") so that
// qty × rate is computed exactly in integers before a single rounding step.

// Decimal-exponent rounding: 1.005 → "1.005000e2" → 100.5 → 101 (no binary-float drift, half away from zero)
import { isSum, workOut } from './sums.js';

// A sum that was typed but not yet replaced by its answer still counts in full (250+180 is 430, never 250).
const read = (s) => (isSum(s) ? workOut(s) : parseFloat(String(s).replace(/[,₹\s]/g, '')));
const shiftRound = (n, places) => {
  const sign = n < 0 ? -1 : 1;
  return sign * Math.round(Number(`${Math.abs(n).toFixed(6)}e${places}`));
};

export const toPaise = (rupees) => {
  if (rupees === '' || rupees === null || rupees === undefined) return 0;
  const n = typeof rupees === 'number' ? rupees : read(rupees);
  if (!Number.isFinite(n)) return NaN;
  return shiftRound(n, 2);
};

export const fromPaise = (paise) => (paise || 0) / 100;

export const toMilli = (qty) => {
  const n = typeof qty === 'number' ? qty : read(qty);
  if (!Number.isFinite(n)) return NaN;
  return shiftRound(n, 3);
};

/** Line total in paise for a quantity and a rate (paise per unit). Exact integer math. */
export const lineTotalPaise = (qty, ratePaise) => {
  const milli = toMilli(qty);
  if (!Number.isFinite(milli) || !Number.isInteger(ratePaise)) return NaN;
  // milli * ratePaise is an exact integer (well below 2^53 for realistic values)
  return Math.round((milli * ratePaise) / 1000);
};

/** Equivalent of spec formula Math.round(qty * rate * 100) / 100, returned in paise. */
export const lineTotalRupees = (qty, rateRupees) => fromPaise(lineTotalPaise(qty, toPaise(rateRupees)));

export const sumPaise = (arr, pick = (x) => x) => arr.reduce((s, x) => s + (pick(x) || 0), 0);

const inFmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtINR = (paise, symbol = '₹') => {
  const neg = paise < 0;
  const s = inFmt.format(Math.abs(paise || 0) / 100);
  return (neg ? '-' : '') + symbol + s;
};
export const fmtQty = (q) => {
  const n = Number(q) || 0;
  return Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toLocaleString('en-IN', { maximumFractionDigits: 3 });
};

/** Weighted average rate (paise/unit) = Σ total / Σ qty */
export const weightedAvgRatePaise = (entries) => {
  const qty = entries.reduce((s, e) => s + toMilli(e.qty), 0);
  if (!qty) return 0;
  const tot = entries.reduce((s, e) => s + (e.totalPaise || 0), 0);
  return Math.round((tot * 1000) / qty);
};
