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

// ---------- salary (month-wise) ----------
/** The salary month a payment belongs to: chosen on the Salary screen, otherwise the month of its date. */
export const salaryMonthOf = (p) => p.salaryMonth || String(p.date || '').slice(0, 7);
/** Monthly salary of a fixed-salary worker that has not been added to the account yet (0 when added, not applicable or in future). */
export function pendingSalary(w, ym, payments, now) {
  if (!(w.monthlySalaryPaise > 0) || w.active === false || ym > now || ym < (w.salaryFrom || now) || (w.joiningDate && w.joiningDate.slice(0, 7) > ym)) return 0;
  return payments.some((p) => p.workerId === w.id && activePay(p) && p.salaryKind === 'base' && p.salaryMonth === ym) ? 0 : w.monthlySalaryPaise;
}
/** Everything a salary slip needs. balance(month) always equals the opening of the next month. */
export function salaryMonth(w, ym, d, { now = ym } = {}) {
  const prod = d.production.filter((p) => p.workerId === w.id && activeProd(p));
  const pays = d.payments.filter((p) => p.workerId === w.id && activePay(p));
  const sum = (a, k = 'amountPaise') => a.reduce((s, x) => s + x[k], 0);
  const cash = (a) => a.filter((p) => p.type !== 'adjustment'); const adj = (a) => a.filter((p) => p.type === 'adjustment');
  const before = pays.filter((p) => salaryMonthOf(p) < ym);
  const opening = sum(prod.filter((p) => p.date.slice(0, 7) < ym), 'totalPaise') + sum(adj(before)) - sum(cash(before));
  const g = new Map();
  for (const p of prod.filter((x) => x.date.slice(0, 7) === ym)) {
    const k = `${p.category}|${p.unit}|${p.ratePaise}`; const r = g.get(k) || { category: p.category, unit: p.unit, ratePaise: p.ratePaise, milli: 0, amount: 0 };
    r.milli += toMilli(p.qty); r.amount += p.totalPaise; g.set(k, r);
  }
  const work = [...g.values()].map((r) => ({ ...r, qty: r.milli / 1000 })).sort((a, b) => b.amount - a.amount);
  const mine = pays.filter((p) => salaryMonthOf(p) === ym).sort(byChrono);
  const baseRows = adj(mine).filter((p) => p.salaryKind === 'base');
  const bonusRows = adj(mine).filter((p) => p.salaryKind !== 'base' && p.amountPaise > 0); const cutRows = adj(mine).filter((p) => p.amountPaise < 0);
  const payments = cash(mine); const base = sum(baseRows.filter((p) => p.amountPaise > 0)); const pending = pendingSalary(w, ym, pays, now);
  const workEarned = sum(work, 'amount'); const bonus = sum(bonusRows); const deductions = -sum(cutRows);
  const advances = sum(payments.filter((p) => p.type === 'advance')); const paid = sum(payments.filter((p) => p.type === 'payment')); const given = advances + paid;
  const gross = workEarned + base + pending + bonus; const net = gross - deductions;
  const att = (d.attendance || []).filter((a) => !a.deleted && a.workerId === w.id && a.date.slice(0, 7) === ym);
  const counts = {}; for (const a of att) counts[a.status] = (counts[a.status] || 0) + 1;
  return { opening, work, workEarned, base, baseAdded: baseRows.length > 0, pending, bonus, bonusRows, deductions, cutRows, gross, net, advances, paid, given, payments, balance: opening + net - given,
    att: { counts, marked: att.length, present: (counts.P || 0) + (counts.H || 0) * 0.5 }, touched: work.length > 0 || mine.length > 0 || opening !== 0 };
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

// ---------- whose money: factory cash/bank vs the owner's own pocket ----------
/** 'owner' = paid from / received into the owner's own pocket; anything else (incl. old records) = factory cash/bank. */
export const WALLETS = ['owner', 'factory'];
export const isOwner = (r) => (r?.paidFrom || r?.into) === 'owner';
export const activeSale = (s) => !s.deleted && s.status !== 'void';
export const activeRcpt = (r) => !r.deleted && r.status !== 'void';

// ---------- cashbook & reconciliation ----------
/**
 * Factory money only. Physical cash: opening balance + cash income + bank withdrawals − deposits − cash factory expenses
 * (cash worker payments are already inside factory expenses via their single linked record).
 * Personal expenses, and anything paid from / received into the owner's own pocket, never touch the factory books.
 */
export function cashMovements(expenses, cashEntries, saleReceipts = []) {
  const mv = [];
  for (const e of expenses.filter(activeExp)) {
    if (isOwner(e)) continue;
    mv.push({ date: e.date.slice(0, 10), mode: e.mode, amount: -e.amountPaise, kind: e.linkedPaymentId ? 'worker_payment' : 'expense', ref: e });
  }
  for (const r of saleReceipts.filter(activeRcpt)) {
    if (isOwner(r)) continue;
    mv.push({ date: r.date, mode: r.mode, amount: r.amountPaise, kind: 'sale', ref: r });
  }
  for (const c of cashEntries.filter((x) => !x.deleted && x.status !== 'void')) {
    if (c.type === 'income') mv.push({ date: c.date, mode: c.mode, amount: c.amountPaise, kind: 'income', ref: c });
    else if (c.type === 'owner_in') mv.push({ date: c.date, mode: c.mode || 'Cash', amount: c.amountPaise, kind: 'owner_in', ref: c });
    else if (c.type === 'owner_out') mv.push({ date: c.date, mode: c.mode || 'Cash', amount: -c.amountPaise, kind: 'owner_out', ref: c });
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

export function cashbook(expenses, cashEntries, opening, from, to, saleReceipts = []) {
  const mv = cashMovements(expenses, cashEntries, saleReceipts).filter((m) => m.mode === 'Cash');
  const startDate = opening?.date || '0000-00-00';
  const openAmt = opening?.amountPaise || 0;
  const counted = cashEntries.filter((c) => !c.deleted && c.status !== 'void' && c.type === 'count');
  const balanceBefore = (d) => openAmt + mv.filter((m) => m.date >= startDate && m.date < d).reduce((s, m) => s + m.amount, 0);
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (d < startDate) continue;
    const dayMv = mv.filter((m) => m.date === d);
    const inflow = dayMv.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
    const outflow = dayMv.filter((m) => m.amount < 0).reduce((s, m) => s - m.amount, 0);
    const workerCash = dayMv.filter((m) => m.kind === 'worker_payment').reduce((s, m) => s - m.amount, 0);
    const openingBal = balanceBefore(d);
    const expected = openingBal + inflow - outflow;
    const countsToday = counted.filter((c) => c.date === d).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    const physical = countsToday.length ? countsToday[countsToday.length - 1].amountPaise : null;
    days.push({ date: d, opening: openingBal, inflow, outflow, workerCash, otherCashExp: outflow - workerCash, expected, physical, variance: physical === null ? null : physical - expected });
    if (days.length > 400) break;
  }
  return days;
}

export function reconciliation(expenses, cashEntries, { from, to } = {}, saleReceipts = []) {
  const mv = cashMovements(expenses, cashEntries, saleReceipts).filter((m) => inRange(m.date, from, to));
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

// ---------- sales, customer dues ----------
export const customerKey = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

/** One bill: received so far (only receipts dated up to `upTo` if given) and what is still due. */
export function saleStatus(sale, receipts, { upTo } = {}) {
  const rs = receipts.filter((r) => r.saleId === sale.id && activeRcpt(r) && (!upTo || r.date <= upTo));
  const received = rs.reduce((s, r) => s + r.amountPaise, 0);
  const due = sale.totalPaise - received;
  return { received, due, receipts: rs.sort(byChrono), status: due <= 0 ? 'paid' : received > 0 ? 'partial' : 'due' };
}

export function salesStats(sales, receipts, { from, to, customer } = {}) {
  const list = sales.filter((s) => activeSale(s) && inRange(s.date, from, to) && (!customer || customerKey(s.customerName) === customer));
  const ids = new Set(list.map((s) => s.id));
  const billed = list.reduce((s, x) => s + x.totalPaise, 0);
  let receivedOnBills = 0; let dueOnBills = 0;
  for (const s of list) { const st = saleStatus(s, receipts); receivedOnBills += st.received; dueOnBills += Math.max(0, st.due); }
  const rIn = receipts.filter((r) => activeRcpt(r) && inRange(r.date, from, to) && (!customer || ids.has(r.saleId) || customerKey(r.customerName) === customer));
  const collected = rIn.reduce((s, r) => s + r.amountPaise, 0);
  const items = {};
  for (const s of list) for (const it of s.items || []) {
    const k = it.name; const e = (items[k] ||= { key: k, qtyMilli: 0, total: 0, units: new Set() });
    e.qtyMilli += toMilli(it.qty); e.total += it.totalPaise; e.units.add(it.unit);
  }
  const byItem = Object.values(items).map((e) => ({ key: e.key, qty: e.qtyMilli / 1000, total: e.total, unit: [...e.units].join('/') })).sort((a, b) => b.total - a.total);
  const byDay = Object.entries(groupBy(list, (s) => s.date)).map(([k, arr]) => ({ key: k, total: arr.reduce((s, x) => s + x.totalPaise, 0), count: arr.length })).sort((a, b) => a.key.localeCompare(b.key));
  const recvByDay = Object.entries(groupBy(rIn, (r) => r.date)).map(([k, arr]) => ({ key: k, total: arr.reduce((s, x) => s + x.amountPaise, 0) }));
  const intoOwner = rIn.filter(isOwner).reduce((s, r) => s + r.amountPaise, 0);
  return { list, count: list.length, billed, receivedOnBills, dueOnBills, collected, intoOwner, intoFactory: collected - intoOwner, byItem, byDay, recvByDay };
}

/** Every customer with what they bought, paid and still owe (all time). */
export function customerDues(sales, receipts) {
  const map = {};
  for (const s of sales.filter(activeSale)) {
    const k = customerKey(s.customerName);
    const st = saleStatus(s, receipts);
    const c = (map[k] ||= { key: k, name: s.customerName, phone: '', bills: 0, billed: 0, received: 0, due: 0, lastDate: '', dueBills: [] });
    c.bills++; c.billed += s.totalPaise; c.received += st.received; c.due += st.due;
    if (s.date >= c.lastDate) { c.lastDate = s.date; c.name = s.customerName; if (s.customerPhone) c.phone = s.customerPhone; }
    if (!c.phone && s.customerPhone) c.phone = s.customerPhone;
    if (st.due > 0) c.dueBills.push({ sale: s, due: st.due });
  }
  const rows = Object.values(map).sort((a, b) => b.due - a.due || b.lastDate.localeCompare(a.lastDate));
  for (const r of rows) r.dueBills.sort((a, b) => byChrono(a.sale, b.sale));
  return { rows, totalDue: rows.reduce((s, r) => s + Math.max(0, r.due), 0) };
}

// ---------- "My Money": every rupee in and out, and whose pocket it touched ----------
/**
 * Combined ledger for a period. Each row: { date, dir: 'in'|'out'|'move', amount, wallet: 'owner'|'factory', kind, title, sub, cat }.
 * Worker payments appear once (via their linked expense). Owner ⇄ factory transfers are moves, not income or expense.
 */
export function moneyLedger(d, { from, to } = {}) {
  const rows = [];
  const inR = (date) => inRange(String(date).slice(0, 10), from, to);
  for (const r of (d.sale_receipts || []).filter((x) => activeRcpt(x) && inR(x.date))) {
    rows.push({ date: r.date, at: r.createdAt, dir: 'in', amount: r.amountPaise, wallet: isOwner(r) ? 'owner' : 'factory', kind: 'sale', title: r.customerName || 'Customer', sub: `${r.billNo || ''} · ${r.mode}`, cat: 'Sales', mode: r.mode, id: r.id });
  }
  for (const c of (d.cashbook || []).filter((x) => !x.deleted && x.status !== 'void' && inR(x.date))) {
    if (c.type === 'income') rows.push({ date: c.date, at: c.createdAt, dir: 'in', amount: c.amountPaise, wallet: 'factory', kind: 'income', title: c.source || 'Other income', sub: c.mode, cat: 'Other income', mode: c.mode, id: c.id });
    if (c.type === 'owner_in') rows.push({ date: c.date, at: c.createdAt, dir: 'move', amount: c.amountPaise, wallet: 'owner', to: 'factory', kind: 'owner_in', title: 'Capital introduced', sub: c.mode || 'Cash', cat: 'Transfer', mode: c.mode, id: c.id });
    if (c.type === 'owner_out') rows.push({ date: c.date, at: c.createdAt, dir: 'move', amount: c.amountPaise, wallet: 'factory', to: 'owner', kind: 'owner_out', title: 'Drawings', sub: c.mode || 'Cash', cat: 'Transfer', mode: c.mode, id: c.id });
  }
  for (const e of (d.expenses_factory || []).filter((x) => activeExp(x) && inR(x.date))) {
    rows.push({ date: e.date.slice(0, 10), at: e.createdAt, dir: 'out', amount: e.amountPaise, wallet: isOwner(e) ? 'owner' : 'factory', kind: e.linkedPaymentId ? 'worker' : 'factory', title: e.linkedPaymentId ? (e.workerName || 'Worker') : e.category, sub: `${e.linkedPaymentId ? 'Worker payment' : (e.vendor || 'Factory expense')} · ${e.mode}`, cat: e.category, mode: e.mode, id: e.id });
  }
  for (const e of (d.expenses_personal || []).filter((x) => activeExp(x) && inR(x.date))) {
    rows.push({ date: e.date.slice(0, 10), at: e.createdAt || e.date, dir: 'out', amount: e.amountPaise, wallet: 'owner', kind: 'personal', title: e.category, sub: `Personal · ${e.merchant ? e.merchant + ' · ' : ''}${e.mode}`, cat: `Personal: ${e.category}`, mode: e.mode, id: e.id });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || (b.at || '').localeCompare(a.at || ''));
  const sum = (fn) => rows.filter(fn).reduce((s, r) => s + r.amount, 0);
  const t = {
    moneyIn: sum((r) => r.dir === 'in'),
    moneyOut: sum((r) => r.dir === 'out'),
    factoryOut: sum((r) => r.dir === 'out' && r.kind !== 'personal'),
    personalOut: sum((r) => r.kind === 'personal'),
    inOwner: sum((r) => r.dir === 'in' && r.wallet === 'owner'),
    inFactory: sum((r) => r.dir === 'in' && r.wallet === 'factory'),
    outOwner: sum((r) => r.dir === 'out' && r.wallet === 'owner'),
    outOwnerFactory: sum((r) => r.dir === 'out' && r.wallet === 'owner' && r.kind !== 'personal'),
    outFactory: sum((r) => r.dir === 'out' && r.wallet === 'factory'),
    putIn: sum((r) => r.kind === 'owner_in'),
    takenOut: sum((r) => r.kind === 'owner_out'),
  };
  t.net = t.moneyIn - t.moneyOut;
  t.pocketNet = t.inOwner - t.outOwner - t.putIn + t.takenOut;           // change in the owner's own pocket
  t.ownMoneyIntoFactory = t.outOwnerFactory + t.putIn - t.takenOut;         // own money that went into the business
  const pocketByCat = Object.entries(groupBy(rows.filter((r) => r.dir === 'out' && r.wallet === 'owner'), (r) => r.cat))
    .map(([k, arr]) => ({ key: k, total: arr.reduce((s, r) => s + r.amount, 0), count: arr.length })).sort((a, b) => b.total - a.total);
  const byDay = Object.entries(groupBy(rows.filter((r) => r.dir !== 'move'), (r) => r.date)).map(([k, arr]) => ({
    key: k, in: arr.filter((r) => r.dir === 'in').reduce((s, r) => s + r.amount, 0), out: arr.filter((r) => r.dir === 'out').reduce((s, r) => s + r.amount, 0),
  })).sort((a, b) => a.key.localeCompare(b.key));
  return { rows, totals: t, pocketByCat, byDay };
}

// ---------- inventory (stock / raw material) ----------
export const activeMove = (m) => !m.deleted && m.status !== 'void';
export const PURCHASE_CATEGORY_RAW = 'Raw Materials';
export const PURCHASE_CATEGORY_GOODS = 'Stock Purchase';
/** Unit conversions that are safe to apply automatically (anything else must match exactly). */
const UNIT_FACTOR = { pieces: { dozens: 12 }, dozens: { pieces: 1 / 12 } };
/** Quantity `qty` in unit `from` expressed in unit `to`; null when the units can't be converted. */
export function convertQty(qty, from, to) {
  if (from === to) return Number(qty);
  const f = UNIT_FACTOR[to]?.[from];
  return f ? Number(qty) * f : null;
}
export const purchaseExpenseCategory = (item) => (/finished|trading|goods/i.test(item?.category || '') ? PURCHASE_CATEGORY_GOODS : PURCHASE_CATEGORY_RAW);

/** Money paid to the supplier for one purchase (linked factory expenses) and what is still owed. */
export function purchaseStatus(move, expenses) {
  const pays = expenses.filter((e) => e.linkedPurchaseId === move.id && activeExp(e));
  const paid = pays.reduce((s, e) => s + e.amountPaise, 0);
  const due = (move.amountPaise || 0) - paid;
  return { paid, due, payments: pays.sort(byChrono), status: due <= 0 ? 'paid' : paid > 0 ? 'partial' : 'due' };
}

/** Sale lines that are linked to stock items, with the bill discount spread pro-rata over the lines. */
export function soldLines(sales) {
  const out = [];
  for (const s of sales.filter(activeSale)) {
    const sub = s.subtotalPaise || 0;
    for (const l of s.items || []) {
      const net = sub > 0 ? Math.round(l.totalPaise * (s.totalPaise / sub)) : l.totalPaise;
      out.push({ ...l, net, date: s.date, saleId: s.id, billNo: s.billNo, customerName: s.customerName });
    }
  }
  return out;
}

/**
 * Stock position and profit for every item.
 *  - On hand = opening + purchased + produced + adjustments − used − sold   (as of `to`, all history)
 *  - Average cost = weighted average of opening stock, purchases and produced lots that have a cost
 *  - Period figures (`from`–`to`): purchases, sales, cost of goods sold (sold qty × average cost), gross profit
 */
export function stockSummary(items, moves, sales, { from, to } = {}) {
  const upTo = (d) => !to || d <= to;
  const lines = soldLines(sales).filter((l) => l.itemId && upTo(l.date));
  const mv = moves.filter((m) => activeMove(m) && upTo(m.date));
  const rows = items.filter((i) => !i.deleted).map((it) => {
    const m = mv.filter((x) => x.itemId === it.id);
    const q = (arr) => arr.reduce((s, x) => s + toMilli(x.qty), 0) / 1000;
    const v = (arr) => arr.reduce((s, x) => s + (x.amountPaise || 0), 0);
    const pur = m.filter((x) => x.type === 'purchase'); const prod = m.filter((x) => x.type === 'produced');
    const used = m.filter((x) => x.type === 'used'); const adj = m.filter((x) => x.type === 'adjust');
    const sold = lines.filter((l) => l.itemId === it.id);
    const soldQty = sold.reduce((s, l) => s + toMilli(l.stockQty ?? l.qty), 0) / 1000;
    const openQty = Number(it.openingQty) || 0; const openVal = Math.round(openQty * (it.openingRatePaise || 0));
    const costedProd = prod.filter((x) => (x.ratePaise || 0) > 0);
    const costQty = (it.openingRatePaise > 0 ? openQty : 0) + q(pur) + q(costedProd);
    const costVal = (it.openingRatePaise > 0 ? openVal : 0) + v(pur) + v(costedProd);
    const avgCost = costQty > 0 ? Math.round(costVal / costQty) : null;
    const onHand = Math.round((openQty + q(pur) + q(prod) + q(adj) - q(used) - soldQty) * 1000) / 1000;
    // period
    const inP = (d) => (!from || d >= from) && (!to || d <= to);
    const pP = pur.filter((x) => inP(x.date)); const sP = sold.filter((l) => inP(l.date)); const uP = used.filter((x) => inP(x.date));
    const pQty = q(pP); const pVal = v(pP);
    const sQty = sP.reduce((s, l) => s + toMilli(l.stockQty ?? l.qty), 0) / 1000; const sVal = sP.reduce((s, l) => s + l.net, 0);
    const cogs = avgCost === null ? null : Math.round(sQty * avgCost);
    const gp = cogs === null ? null : sVal - cogs;
    return {
      item: it, id: it.id, name: it.name, category: it.category || 'Other', unit: it.unit,
      onHand, avgCost, stockValue: avgCost === null ? 0 : Math.round(Math.max(0, onHand) * avgCost),
      low: (Number(it.reorderLevel) || 0) > 0 && onHand <= Number(it.reorderLevel), negative: onHand < 0,
      purchasedQty: pQty, purchasedValue: pVal, soldQty: sQty, soldValue: sVal, usedQty: q(uP), usedValue: avgCost === null ? 0 : Math.round(q(uP) * avgCost),
      cogs, grossProfit: gp, margin: gp === null || !sVal ? null : (gp / sVal) * 100, markup: gp === null || !cogs ? null : (gp / cogs) * 100,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const sum = (k, arr = rows) => arr.reduce((s, r) => s + (r[k] || 0), 0);
  const costed = rows.filter((r) => r.cogs !== null);
  const t = {
    purchasedValue: sum('purchasedValue'), soldValue: sum('soldValue'), stockValue: sum('stockValue'), usedValue: sum('usedValue'),
    cogs: sum('cogs', costed), grossProfit: sum('grossProfit', costed), soldValueCosted: sum('soldValue', costed),
    lowCount: rows.filter((r) => r.low).length, negativeCount: rows.filter((r) => r.negative).length, items: rows.length,
  };
  t.margin = t.soldValueCosted ? (t.grossProfit / t.soldValueCosted) * 100 : null;
  t.markup = t.cogs ? (t.grossProfit / t.cogs) * 100 : null;
  const inP = (d) => (!from || d >= from) && (!to || d <= to);
  t.untrackedSales = soldLines(sales).filter((l) => !l.itemId && inP(l.date)).reduce((s, l) => s + l.net, 0);
  const byCategory = Object.entries(groupBy(rows, (r) => r.category)).map(([k, arr]) => ({
    key: k, items: arr.length, purchasedValue: sum('purchasedValue', arr), soldValue: sum('soldValue', arr), stockValue: sum('stockValue', arr),
    grossProfit: sum('grossProfit', arr.filter((r) => r.cogs !== null)), cogs: sum('cogs', arr.filter((r) => r.cogs !== null)),
  })).sort((a, b) => b.soldValue + b.purchasedValue - (a.soldValue + a.purchasedValue));
  return { rows, totals: t, byCategory };
}

/** Supplier-wise purchases, payments and dues (all time). */
export const supplierKey = customerKey;
export function supplierDues(moves, expenses) {
  const map = {};
  for (const m of moves.filter((x) => activeMove(x) && x.type === 'purchase' && x.supplier)) {
    const k = supplierKey(m.supplier); const st = purchaseStatus(m, expenses);
    const c = (map[k] ||= { key: k, name: m.supplier, phone: '', purchases: 0, billed: 0, paid: 0, due: 0, lastDate: '', dueBills: [] });
    c.purchases++; c.billed += m.amountPaise; c.paid += st.paid; c.due += st.due;
    if (m.date >= c.lastDate) { c.lastDate = m.date; c.name = m.supplier; if (m.supplierPhone) c.phone = m.supplierPhone; }
    if (st.due > 0) c.dueBills.push({ move: m, due: st.due });
  }
  const rows = Object.values(map).sort((a, b) => b.due - a.due || b.lastDate.localeCompare(a.lastDate));
  for (const r of rows) r.dueBills.sort((a, b) => byChrono(a.move, b.move));
  return { rows, totalDue: rows.reduce((s, r) => s + Math.max(0, r.due), 0) };
}

// ---------- Expense Ledger: every expense (business + personal) in one register ----------
export const EXPENSE_GROUPS = { business: 'Business', personal: 'Personal' };
/** Unified, classified list of every expense. kind: 'business' | 'personal'; source: 'expense' | 'payroll' | 'purchase' | 'personal'. */
export function expenseLedger(d, { from, to, kind, category, wallet } = {}) {
  const rows = [];
  for (const e of (d.expenses_factory || []).filter(activeExp)) {
    const source = e.linkedPaymentId ? 'payroll' : e.linkedPurchaseId ? 'purchase' : 'expense';
    rows.push({ id: e.id, ref: e, date: e.date.slice(0, 10), at: e.createdAt || '', kind: 'business', source, category: e.category,
      party: e.linkedPaymentId ? (e.workerName || '') : (e.vendor || e.supplier || ''), mode: e.mode, wallet: isOwner(e) ? 'owner' : 'factory',
      notes: e.notes || '', amount: e.amountPaise });
  }
  for (const e of (d.expenses_personal || []).filter(activeExp)) {
    rows.push({ id: e.id, ref: e, date: e.date.slice(0, 10), at: e.createdAt || e.date, kind: 'personal', source: 'personal', category: e.category,
      party: e.merchant || '', mode: e.mode, wallet: 'owner', notes: e.notes || '', amount: e.amountPaise });
  }
  const all = rows.filter((r) => inRange(r.date, from, to));
  const list = all.filter((r) => (!kind || r.kind === kind) && (!category || r.category === category) && (!wallet || r.wallet === wallet))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || '').localeCompare(a.at || ''));
  const sum = (arr) => arr.reduce((s, r) => s + r.amount, 0);
  const total = sum(list);
  const byCategory = Object.entries(groupBy(list, (r) => `${r.kind}|${r.category}`)).map(([k, arr]) => {
    const [kd, cat] = k.split('|');
    return { key: cat, kind: kd, total: sum(arr), count: arr.length, share: total ? (sum(arr) / total) * 100 : 0, last: arr[0].date };
  }).sort((a, b) => b.total - a.total);
  const byMonth = Object.entries(groupBy(list, (r) => r.date.slice(0, 7))).map(([k, arr]) => ({
    key: k, business: sum(arr.filter((r) => r.kind === 'business')), personal: sum(arr.filter((r) => r.kind === 'personal')), total: sum(arr),
  })).sort((a, b) => a.key.localeCompare(b.key));
  const t = {
    total, count: list.length,
    business: sum(list.filter((r) => r.kind === 'business')), personal: sum(list.filter((r) => r.kind === 'personal')),
    payroll: sum(list.filter((r) => r.source === 'payroll')), purchases: sum(list.filter((r) => r.source === 'purchase')),
    ownerFunds: sum(list.filter((r) => r.wallet === 'owner')), businessFunds: sum(list.filter((r) => r.wallet === 'factory')),
    days: new Set(list.map((r) => r.date)).size,
  };
  t.avgPerDay = t.days ? Math.round(total / t.days) : 0;
  const categories = [...new Set(all.map((r) => r.category))].sort();
  return { list, totals: t, byCategory, byMonth, categories };
}

// ---------- Dues (बकाया): who owes what, for which date and for what ----------
export const daysBetween = (from, to) => Math.max(0, Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000));
const prodDesc = (p) => `${p.category} · ${Math.round(Number(p.qty) * 1000) / 1000} ${p.unit || ''} @ ₹${(p.ratePaise / 100).toFixed(2)}`;

/**
 * A worker's unpaid work, date by date. Payments and advances (and negative adjustments) settle the
 * OLDEST work first; what remains unpaid is listed per production entry. If payments exceed the work,
 * the extra is an advance the worker has to repay.
 */
/**
 * Splits a worker's payments over the work they did.
 * 1. A payment made "for work" (payment.forWork lines: category + unit + rate + qty) pays exactly those
 *    items first (oldest matching entries first).
 * 2. Everything else (other-amount payments, advances, negative adjustments, and any remainder) is
 *    applied oldest-first to whatever is still unpaid.
 * Returns the earning items with paid / due, and any money paid beyond the work (advance to recover).
 */
function allocateWorker(workerId, production, payments) {
  const earn = production.filter((p) => p.workerId === workerId && activeProd(p))
    .map((p) => ({ date: p.date, at: p.createdAt || '', ref: p.id, desc: prodDesc(p), amount: p.totalPaise, kind: 'work', category: p.category, unit: p.unit || 'pieces', ratePaise: p.ratePaise, qty: Number(p.qty) || 0, paid: 0 }));
  const pays = payments.filter((p) => p.workerId === workerId && activePay(p));
  for (const a of pays.filter((p) => p.type === 'adjustment' && p.amountPaise > 0)) earn.push({ date: a.date, at: a.createdAt || '', ref: a.id, desc: `Adjustment · ${a.notes || ''}`, amount: a.amountPaise, kind: 'adjustment', paid: 0 });
  earn.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  let pool = pays.filter((p) => p.type === 'adjustment' && p.amountPaise < 0).reduce((s, p) => s - p.amountPaise, 0);
  const paidTotal = pays.filter((p) => p.type !== 'adjustment').reduce((s, p) => s + p.amountPaise, 0) + pool;
  for (const p of pays.filter((x) => x.type !== 'adjustment').sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''))) {
    let rest = p.amountPaise;
    if (p.type === 'payment' && Array.isArray(p.forWork)) {
      for (const l of p.forWork) {
        let left = Math.min(rest, l.amountPaise || 0); rest -= left;
        for (const e of earn) {
          if (!left) break;
          if (e.kind !== 'work' || e.category !== l.category || e.ratePaise !== l.ratePaise || e.unit !== (l.unit || 'pieces')) continue;
          const take = Math.min(left, e.amount - e.paid); e.paid += take; left -= take;
        }
        rest += left; // nothing left to match → treated like an other-amount payment
      }
    }
    pool += rest;
  }
  for (const e of earn) { const take = Math.min(pool, e.amount - e.paid); e.paid += take; pool -= take; }
  return { earn, pays, pool, paidTotal };
}

export function workerDueItems(workerId, production, payments, { asOf } = {}) {
  const { earn, pays, pool, paidTotal } = allocateWorker(workerId, production, payments);
  const items = earn.filter((e) => e.amount - e.paid > 0).map(({ paid, ...e }) => ({ ...e, paid, due: e.amount - paid, age: asOf ? daysBetween(e.date, asOf) : 0 }));
  const earned = earn.reduce((s, e) => s + e.amount, 0);
  const lastPay = pays.filter((p) => p.type !== 'adjustment').sort((a, b) => b.date.localeCompare(a.date))[0];
  return { items, totalDue: items.reduce((s, i) => s + i.due, 0), advanceToRecover: pool, earned, paid: paidTotal, lastPayDate: lastPay?.date || '' };
}

/**
 * Work done by a worker grouped by item (category + unit + rate), with how much of it is still unpaid —
 * used by "Pay for work done" (e.g. pay for 3 of the 5 kurtas) and printed on the receipt.
 */
export function workerWorkBalance(workerId, production, payments, { excludePaymentId } = {}) {
  const { earn } = allocateWorker(workerId, production, payments.filter((p) => p.id !== excludePaymentId));
  const g = new Map();
  for (const e of earn.filter((x) => x.kind === 'work')) {
    const k = `${e.category}|${e.unit}|${e.ratePaise}`;
    const r = g.get(k) || { key: k, category: e.category, unit: e.unit, ratePaise: e.ratePaise, doneQty: 0, amount: 0, paid: 0, from: e.date, to: e.date };
    r.doneQty += e.qty; r.amount += e.amount; r.paid += e.paid; r.to = e.date > r.to ? e.date : r.to; r.from = e.date < r.from ? e.date : r.from;
    g.set(k, r);
  }
  return [...g.values()].map((r) => ({ ...r, doneQty: Math.round(r.doneQty * 1000) / 1000, due: r.amount - r.paid,
    dueQty: r.ratePaise > 0 ? Math.round(((r.amount - r.paid) / r.ratePaise) * 1000) / 1000 : 0 }))
    .sort((a, b) => b.due - a.due || a.category.localeCompare(b.category));
}

/** Every open due in the business, both directions, grouped by person, oldest first. */
export function allDues(d, { asOf } = {}) {
  const sales = d.sales || []; const rcpts = d.sale_receipts || [];
  const receive = []; const pay = [];
  // customers
  for (const c of customerDues(sales, rcpts).rows.filter((r) => r.due > 0)) {
    receive.push({ kind: 'customer', key: `c:${c.key}`, name: c.name, phone: c.phone, total: c.due,
      items: c.dueBills.map(({ sale, due }) => { const st = saleStatus(sale, rcpts);
        return { date: sale.date, ref: sale.id, refNo: sale.billNo, desc: (sale.items || []).map((i) => `${i.name} × ${Math.round(Number(i.qty) * 1000) / 1000}${i.unit && i.unit !== 'pieces' ? ' ' + i.unit : ''}`).join(', '),
          amount: sale.totalPaise, paid: st.received, due, age: asOf ? daysBetween(sale.date, asOf) : 0 }; }) });
  }
  // workers (both directions)
  for (const w of (d.workers || []).filter((x) => !x.deleted)) {
    const r = workerDueItems(w.id, d.production || [], d.payments || [], { asOf });
    if (r.totalDue > 0) pay.push({ kind: 'worker', key: `w:${w.id}`, id: w.id, name: w.name, code: w.code, phone: w.mobile || w.phone || '', total: r.totalDue, items: r.items.map((i) => ({ ...i, refNo: '' })), lastPayDate: r.lastPayDate });
    if (r.advanceToRecover > 0) receive.push({ kind: 'advance', key: `a:${w.id}`, id: w.id, name: w.name, code: w.code, phone: w.mobile || w.phone || '', total: r.advanceToRecover,
      items: [{ date: r.lastPayDate, desc: 'Advance paid beyond work done', amount: r.paid, paid: r.earned, due: r.advanceToRecover, age: asOf && r.lastPayDate ? daysBetween(r.lastPayDate, asOf) : 0 }] });
  }
  // suppliers
  for (const s of supplierDues(d.stock_moves || [], d.expenses_factory || []).rows.filter((r) => r.due > 0)) {
    pay.push({ kind: 'supplier', key: `s:${s.key}`, name: s.name, phone: s.phone, total: s.due,
      items: s.dueBills.map(({ move, due }) => ({ date: move.date, ref: move.id, refNo: move.billRef || '', desc: `${move.itemName} · ${Math.round(Number(move.qty) * 1000) / 1000} ${move.unit} @ ₹${(move.ratePaise / 100).toFixed(2)}`,
        amount: move.amountPaise, paid: move.amountPaise - due, due, age: asOf ? daysBetween(move.date, asOf) : 0 })) });
  }
  const oldest = (p) => p.items.reduce((m, i) => (i.date && (!m || i.date < m) ? i.date : m), '');
  for (const p of [...receive, ...pay]) { p.oldest = oldest(p); p.maxAge = Math.max(0, ...p.items.map((i) => i.age || 0)); }
  const sort = (a, b) => b.total - a.total || (a.oldest || '').localeCompare(b.oldest || '');
  receive.sort(sort); pay.sort(sort);
  const sum = (arr) => arr.reduce((s, p) => s + p.total, 0);
  return { receive, pay, totals: { receive: sum(receive), pay: sum(pay), net: sum(receive) - sum(pay),
    customers: sum(receive.filter((p) => p.kind === 'customer')), advances: sum(receive.filter((p) => p.kind === 'advance')),
    workers: sum(pay.filter((p) => p.kind === 'worker')), suppliers: sum(pay.filter((p) => p.kind === 'supplier')) } };
}

/** Account statement rows with running balance (+ = they owe you / you owe them, per `side`). */
export function customerStatement(name, sales, receipts) {
  const k = customerKey(name);
  const bills = sales.filter((s) => activeSale(s) && customerKey(s.customerName) === k);
  const ids = new Set(bills.map((b) => b.id));
  const rows = [
    ...bills.map((s) => ({ date: s.date, at: s.createdAt || '', desc: `${s.billNo} · ${(s.items || []).map((i) => `${i.name} × ${Math.round(Number(i.qty) * 1000) / 1000}${i.unit && i.unit !== 'pieces' ? ' ' + i.unit : ''} @ ₹${(i.ratePaise / 100).toFixed(2)}`).join(', ')}${s.discountPaise ? ` (discount ₹${(s.discountPaise / 100).toFixed(2)})` : ''}`, debit: s.totalPaise, credit: 0 })),
    ...receipts.filter((r) => activeRcpt(r) && ids.has(r.saleId)).map((r) => ({ date: r.date, at: r.createdAt || '', desc: `Payment received · ${r.mode}${r.billNo ? ' · for ' + r.billNo : ''}`, debit: 0, credit: r.amountPaise })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (b.debit - a.debit) || a.at.localeCompare(b.at));
  let bal = 0; for (const r of rows) { bal += r.debit - r.credit; r.balance = bal; }
  return { rows, billed: rows.reduce((s, r) => s + r.debit, 0), paid: rows.reduce((s, r) => s + r.credit, 0), balance: bal };
}
export function supplierStatement(name, moves, expenses) {
  const k = supplierKey(name);
  const purchases = moves.filter((m) => activeMove(m) && m.type === 'purchase' && supplierKey(m.supplier) === k);
  const ids = new Set(purchases.map((m) => m.id));
  const rows = [
    ...purchases.map((m) => ({ date: m.date, at: m.createdAt || '', desc: `Purchase${m.billRef ? ' ' + m.billRef : ''} · ${m.itemName} × ${Math.round(Number(m.qty) * 1000) / 1000} ${m.unit} @ ₹${(m.ratePaise / 100).toFixed(2)}${m.extraPaise ? ` + ₹${(m.extraPaise / 100).toFixed(2)} extra` : ''}`, debit: m.amountPaise, credit: 0 })),
    ...expenses.filter((e) => activeExp(e) && ids.has(e.linkedPurchaseId)).map((e) => ({ date: e.date, at: e.createdAt || '', desc: `Payment made · ${e.mode} · ${e.itemName || ''}`, debit: 0, credit: e.amountPaise })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (b.debit - a.debit) || a.at.localeCompare(b.at));
  let bal = 0; for (const r of rows) { bal += r.debit - r.credit; r.balance = bal; }
  return { rows, billed: rows.reduce((s, r) => s + r.debit, 0), paid: rows.reduce((s, r) => s + r.credit, 0), balance: bal };
}
export function workerStatement(workerId, production, payments) {
  const rows = workerLedger(workerId, production, payments).map((r) => ({
    date: r.date, desc: r.kind === 'work' ? `Work · ${prodDesc(r.ref)}` : r.kind === 'adjustment' ? `Adjustment · ${r.ref.notes || ''}` : `${r.kind === 'advance' ? 'Advance' : 'Payment'} · ${r.ref.mode}${r.ref.receiptNo ? ' · ' + r.ref.receiptNo : ''}`,
    debit: r.credit, credit: r.debit, balance: r.balance,
  }));
  return { rows, billed: rows.reduce((s, r) => s + r.debit, 0), paid: rows.reduce((s, r) => s + r.credit, 0), balance: rows.length ? rows[rows.length - 1].balance : 0 };
}
