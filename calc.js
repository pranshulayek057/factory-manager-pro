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
    if (c.type === 'owner_in') rows.push({ date: c.date, at: c.createdAt, dir: 'move', amount: c.amountPaise, wallet: 'owner', to: 'factory', kind: 'owner_in', title: 'Put into factory', sub: c.mode || 'Cash', cat: 'Transfer', mode: c.mode, id: c.id });
    if (c.type === 'owner_out') rows.push({ date: c.date, at: c.createdAt, dir: 'move', amount: c.amountPaise, wallet: 'factory', to: 'owner', kind: 'owner_out', title: 'Taken from factory', sub: c.mode || 'Cash', cat: 'Transfer', mode: c.mode, id: c.id });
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
