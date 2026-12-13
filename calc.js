// Pure accounting calculations (no I/O). Everything in integer paise.
import { toMilli, weightedAvgRatePaise } from './money.js';
import { inRange, groupBy, addDays } from './util.js';

export const PAYMENT_MODES = ['Cash', 'UPI', 'Debit Card', 'Credit Card', 'Bank Transfer', 'Other'];
export const DIGITAL_MODES = PAYMENT_MODES.filter((m) => m !== 'Cash');
export const LABOUR_CATEGORY = 'Labour / Worker Payment';

export const activeProd = (p) => !p.deleted && p.status !== 'void';
export const activePay = (p) => !p.deleted && p.status !== 'reversed';
export const activeExp = (e) => !e.deleted && e.status !== 'reversed' && e.status !== 'void';

const byChrono = (a, b) => (a.date === b.date ? (a.createdAt || '').localeCompare(b.createdAt || '') : a.date.localeCompare(b.date));

/** Worker account summary. Adjustments are signed, non-cash corrections to earnings. */
export function workerSummary(workerId, production, payments, { upTo, excludePaymentId } = {}) {
  const prod = production.filter((p) => p.workerId === workerId && activeProd(p) && (!upTo || p.date <= upTo));
  const pays = payments.filter((p) => p.workerId === workerId && activePay(p) && p.id !== excludePaymentId && (!upTo || p.date <= upTo));
  const workEarned = prod.reduce((s, p) => s + p.totalPaise, 0);
  const adjustments = pays.filter((p) => p.type === 'adjustment').reduce((s, p) => s + p.amountPaise, 0);
  const paid = pays.filter((p) => p.type === 'payment').reduce((s, p) => s + p.amountPaise, 0);
  const advances = pays.filter((p) => p.type === 'advance').reduce((s, p) => s + p.amountPaise, 0);
  const earned = workEarned + adjustments;
  const netPaid = paid + advances;
  const qty = prod.reduce((s, p) => s + toMilli(p.qty), 0) / 1000;
  return { workEarned, adjustments, earned, paid, advances, netPaid, remaining: earned - netPaid, qty, entries: prod.length };
}

/** Chronological ledger with running balance (positive = factory owes worker). */
export function workerLedger(workerId, production, payments) {
  const rows = [
    ...production.filter((p) => p.workerId === workerId && activeProd(p)).map((p) => ({ date: p.date, createdAt: p.createdAt, kind: 'work', ref: p, credit: p.totalPaise, debit: 0 })),
    ...payments.filter((p) => p.workerId === workerId && activePay(p)).map((p) => ({
      date: p.date, createdAt: p.createdAt, kind: p.type, ref: p,
      credit: p.type === 'adjustment' ? p.amountPaise : 0,
      debit: p.type === 'adjustment' ? 0 : p.amountPaise,
    })),
  ].sort(byChrono);
  let bal = 0;
  for (const r of rows) { bal += r.credit - r.debit; r.balance = bal; }
  return rows;
}

/** Snapshot stored on each payment so receipts are reproducible byte-for-byte later. */
export function paymentSnapshot(payment, production, payments) {
  const before = payments.filter((p) => p.id !== payment.id && p.workerId === payment.workerId && activePay(p) &&
    (p.date < payment.date || (p.date === payment.date && (p.createdAt || '') < (payment.createdAt || '￿'))));
  const s = workerSummary(payment.workerId, production, before, { upTo: payment.date });
  const earned = s.earned + (payment.type === 'adjustment' ? payment.amountPaise : 0);
  const current = payment.type === 'adjustment' ? 0 : payment.amountPaise;
  return { earnedPaise: earned, prevPaidPaise: s.netPaid, currentPaise: current, balancePaise: earned - s.netPaid - current };
}

export function pendingPayables(workers, production, payments) {
  let payable = 0; let receivable = 0;
  const rows = workers.map((w) => {
    const s = workerSummary(w.id, production, payments);
    if (s.remaining > 0) payable += s.remaining; else receivable += -s.remaining;
    return { worker: w, ...s };
  });
  return { payable, receivable, rows };
}

// ---------- production / rate analytics ----------
export function productionStats(production, { from, to, workerId, category, department } = {}) {
  const list = production.filter((p) => activeProd(p) && inRange(p.date, from, to) &&
    (!workerId || p.workerId === workerId) && (!category || p.category === category) && (!department || p.department === department));
  const sumQ = (arr) => arr.reduce((s, p) => s + toMilli(p.qty), 0) / 1000;
  const sumT = (arr) => arr.reduce((s, p) => s + p.totalPaise, 0);
  const agg = (key) => Object.entries(groupBy(list, key)).map(([k, arr]) => ({ key: k, qty: sumQ(arr), total: sumT(arr), count: arr.length, avgRate: weightedAvgRatePaise(arr) }))
    .sort((a, b) => b.qty - a.qty);
  return {
    list, totalQty: sumQ(list), totalPaise: sumT(list), count: list.length,
    byWorker: agg((p) => p.workerId), byCategory: agg((p) => p.category), byDepartment: agg((p) => p.department || '—'),
    byDay: agg((p) => p.date).sort((a, b) => a.key.localeCompare(b.key)),
    byMonth: agg((p) => p.date.slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key)),
    byUnit: agg((p) => p.unit || 'pieces'),
  };
}

export function rateStats(production, workers, opts = {}) {
  const { list } = productionStats(production, opts);
  const byCat = groupBy(list, (p) => p.category);
  const categories = Object.entries(byCat).map(([cat, arr]) => {
    const rates = arr.map((p) => p.ratePaise);
    return { category: cat, unit: arr[0].unit, avgRate: weightedAvgRatePaise(arr), minRate: Math.min(...rates), maxRate: Math.max(...rates), entries: arr.length };
  }).sort((a, b) => a.category.localeCompare(b.category));
  const configured = [];
  for (const w of workers) for (const c of w.rates || []) configured.push({ workerId: w.id, worker: w.name, code: w.code, category: c.category, unit: c.unit, ratePaise: c.ratePaise });
  return { categories, configured };
}

// ---------- attendance ----------
export function attendanceSummary(attendance, statuses, { from, to, workerId } = {}) {
  const list = attendance.filter((a) => !a.deleted && inRange(a.date, from, to) && (!workerId || a.workerId === workerId));
  const count = {}; for (const s of statuses) count[s.code] = 0;
  for (const a of list) count[a.status] = (count[a.status] || 0) + 1;
  const weight = Object.fromEntries(statuses.map((s) => [s.code, s.value ?? 0]));
  const presentDays = list.reduce((s, a) => s + (weight[a.status] ?? 0), 0);
  const perWorker = Object.entries(groupBy(list, (a) => a.workerId)).map(([wid, arr]) => {
    const c = {}; for (const a of arr) c[a.status] = (c[a.status] || 0) + 1;
    return { workerId: wid, counts: c, presentDays: arr.reduce((s, a) => s + (weight[a.status] ?? 0), 0), marked: arr.length };
  });
  return { list, count, presentDays, perWorker };
}

// ---------- expenses ----------
export function expenseStats(expenses, { from, to, category, mode } = {}) {
  const list = expenses.filter((e) => activeExp(e) && inRange((e.date || '').slice(0, 10), from, to) && (!category || e.category === category) && (!mode || e.mode === mode));
  const sum = (arr) => arr.reduce((s, e) => s + e.amountPaise, 0);
  const agg = (fn) => Object.entries(groupBy(list, fn)).map(([k, arr]) => ({ key: k, total: sum(arr), count: arr.length })).sort((a, b) => b.total - a.total);
  return {
    list, total: sum(list), count: list.length,
    byCategory: agg((e) => e.category), byMode: agg((e) => e.mode),
    byDay: agg((e) => e.date.slice(0, 10)).sort((a, b) => a.key.localeCompare(b.key)),
    byMonth: agg((e) => e.date.slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key)),
    bySub: agg((e) => e.subcategory || '—'),
  };
}

// ---------- cashbook & reconciliation ----------
/**
 * Physical cash: opening balance + cash income + bank withdrawals − deposits − cash factory expenses
 * (cash worker payments are already inside factory expenses via their single linked record).
 * Personal expenses are deliberately excluded.
 */
export function cashMovements(expenses, cashEntries) {
  const mv = [];
  for (const e of expenses.filter(activeExp)) {
    mv.push({ date: e.date.slice(0, 10), mode: e.mode, amount: -e.amountPaise, kind: e.linkedPaymentId ? 'worker_payment' : 'expense', ref: e });
  }
  for (const c of cashEntries.filter((x) => !x.deleted && x.status !== 'void')) {
    if (c.type === 'income') mv.push({ date: c.date, mode: c.mode, amount: c.amountPaise, kind: 'income', ref: c });
    else if (c.type === 'withdrawal') { // bank → cash
      mv.push({ date: c.date, mode: 'Cash', amount: c.amountPaise, kind: 'withdrawal', ref: c });
      mv.push({ date: c.date, mode: c.fromMode || 'Bank Transfer', amount: -c.amountPaise, kind: 'withdrawal', ref: c });
    } else if (c.type === 'deposit') { // cash → bank
      mv.push({ date: c.date, mode: 'Cash', amount: -c.amountPaise, kind: 'deposit', ref: c });
      mv.push({ date: c.date, mode: c.toMode || 'Bank Transfer', amount: c.amountPaise, kind: 'deposit', ref: c });
    }
  }
  return mv;
}

export function cashbook(expenses, cashEntries, opening, from, to) {
  const mv = cashMovements(expenses, cashEntries).filter((m) => m.mode === 'Cash');
  const startDate = opening?.date || '0000-00-00';
  const openAmt = opening?.amountPaise || 0;
  const counted = cashEntries.filter((c) => !c.deleted && c.status !== 'void' && c.type === 'count');
  const balanceBefore = (d) => openAmt + mv.filter((m) => m.date >= startDate && m.date < d).reduce((s, m) => s + m.amount, 0);
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (d < startDate) continue;
    const dayMv = mv.filter((m) => m.date === d);
    const inflow = dayMv.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
    const outflow = -dayMv.filter((m) => m.amount < 0).reduce((s, m) => s + m.amount, 0);
    const workerCash = -dayMv.filter((m) => m.kind === 'worker_payment').reduce((s, m) => s + m.amount, 0);
    const openingBal = balanceBefore(d);
    const expected = openingBal + inflow - outflow;
    const countsToday = counted.filter((c) => c.date === d).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    const physical = countsToday.length ? countsToday[countsToday.length - 1].amountPaise : null;
    days.push({ date: d, opening: openingBal, inflow, outflow, workerCash, otherCashExp: outflow - workerCash, expected, physical, variance: physical === null ? null : physical - expected });
    if (days.length > 400) break;
  }
  return days;
}

export function reconciliation(expenses, cashEntries, { from, to } = {}) {
  const mv = cashMovements(expenses, cashEntries).filter((m) => inRange(m.date, from, to));
  const res = {};
  for (const m of ['Cash', ...DIGITAL_MODES]) res[m] = { inflow: 0, outflow: 0, net: 0, workerPayments: 0, expenses: 0 };
  for (const m of mv) {
    const r = (res[m.mode] ||= { inflow: 0, outflow: 0, net: 0, workerPayments: 0, expenses: 0 });
    if (m.amount > 0) r.inflow += m.amount; else r.outflow += -m.amount;
    if (m.kind === 'worker_payment') r.workerPayments += -m.amount;
    if (m.kind === 'expense') r.expenses += -m.amount;
    r.net += m.amount;
  }
  const digital = DIGITAL_MODES.reduce((acc, m) => ({ inflow: acc.inflow + res[m].inflow, outflow: acc.outflow + res[m].outflow, net: acc.net + res[m].net }), { inflow: 0, outflow: 0, net: 0 });
  return { byMode: res, cash: res.Cash, digital };
}
