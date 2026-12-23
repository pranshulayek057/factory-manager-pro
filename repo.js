// Domain operations. Every mutation: validate → build all affected records (incl. audit log)
// → ONE atomic LocalStore.commit (all records of an action saved together, or none).
import { uuid, detId, daysInMonth, nowIso, isoDate, receiptNo, clone } from './util.js';
import { lineTotalPaise, toMilli } from './money.js';
import { PAYMENT_MODES, LABOUR_CATEGORY, paymentSnapshot, activePay, WALLETS, saleStatus, customerDues, customerKey, convertQty, purchaseExpenseCategory, purchaseStatus, supplierDues, supplierKey, activeMove, activeExp, workerWorkBalance } from './calc.js';

export const DEFAULT_DEPARTMENTS = ['Pressing', 'Stitching', 'Cutting', 'Packing', 'Finishing', 'Embroidery', 'Washing', 'Other'];
export const DEFAULT_SETTINGS = () => ({
  id: 'main',
  factoryName: '', factoryAddress: '', factoryPhone: '', logo: '',
  departments: [...DEFAULT_DEPARTMENTS],
  categories: [
    { name: 'Shirt stitching', department: 'Stitching' }, { name: 'Trouser stitching', department: 'Stitching' },
    { name: 'Kurta stitching', department: 'Stitching' }, { name: 'Pressing', department: 'Pressing' },
    { name: 'Cutting', department: 'Cutting' }, { name: 'Packing', department: 'Packing' },
    { name: 'Finishing', department: 'Finishing' }, { name: 'Embroidery', department: 'Embroidery' },
    { name: 'Washing', department: 'Washing' },
  ],
  units: ['pieces', 'presses', 'meters', 'bundles', 'dozens', 'kg'],
  attendanceStatuses: [
    { code: 'P', label: 'Present', value: 1, builtin: true }, { code: 'A', label: 'Absent', value: 0, builtin: true },
    { code: 'H', label: 'Half Day', value: 0.5, builtin: true }, { code: 'L', label: 'Leave', value: 0, builtin: true },
    { code: 'WO', label: 'Weekly Off', value: 0, builtin: true },
  ],
  factoryExpenseCategories: ['Electricity', 'Rent', 'Transport', 'Raw Materials', 'Food', 'Maintenance', LABOUR_CATEGORY, 'Other'],
  personalExpenseCategories: ['Food & Groceries', 'Household', 'Transport', 'Medical', 'Education', 'Shopping', 'Bills & Utilities', 'Family', 'Entertainment', 'Other'],
  openingCash: { date: '', amountPaise: 0 },
  saleItems: ['Shirt', 'Trouser', 'Kurta', 'Jeans', 'T-shirt', 'Lower', 'Jacket', 'Other'],
  defaultWallet: 'owner', // where money usually comes from / goes to: 'owner' = owner's funds, 'factory' = business cash/bank
  showPaidFrom: false, // optional 'Paid from: Owner funds / Business cash' choice on forms (off = everything is business money)
  stockCategories: ['Raw Material', 'Finished Goods', 'Trading Goods', 'Packing Material', 'Consumables'],
});

export class ValidationError extends Error {}
const must = (cond, msg) => { if (!cond) throw new ValidationError(msg); };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const posInt = (n) => Number.isInteger(n) && n > 0;
const wallet = (w) => (w === 'owner' ? 'owner' : 'factory');

export class Repo {
  constructor(store, ns, { actor = 'local', deviceId = '' } = {}) {
    this.store = store; this.ns = ns; this.actor = actor; this.deviceId = deviceId;
  }
  _commit(ops) { return this.store.commit(this.ns, ops, { actor: this.actor, deviceId: this.deviceId }); }
  _audit(action, coll, docId, details = {}) {
    return { coll: 'audit_logs', record: { id: uuid(), at: nowIso(), by: this.actor, device: this.deviceId, action, target: coll, targetId: docId, details } };
  }
  all(coll, o) { return this.store.getAll(this.ns, coll, o); }
  get(coll, id) { return this.store.get(this.ns, coll, id); }

  // ---------------- settings ----------------
  async settings() {
    const s = await this.get('settings', 'main');
    const d = DEFAULT_SETTINGS();
    return s ? { ...d, ...s } : d;
  }
  async saveSettings(patch) {
    const cur = await this.settings();
    const next = { ...cur, ...clone(patch), id: 'main' };
    must(Array.isArray(next.departments) && next.departments.length, 'At least one department is required');
    return (await this._commit([{ coll: 'settings', record: next }, this._audit('settings.update', 'settings', 'main', { keys: Object.keys(patch) })]))[0];
  }

  // ---------------- workers ----------------
  static nextWorkerCode(workers) {
    const max = workers.reduce((m, w) => Math.max(m, parseInt(String(w.code || '').replace(/\D/g, ''), 10) || 0), 0);
    return `WRK-${String(max + 1).padStart(3, '0')}`;
  }
  async saveWorker(data) {
    const workers = await this.all('workers', { includeDeleted: true });
    must(String(data.name || '').trim().length >= 2, 'Worker name is required');
    must(!data.mobile || /^[6-9]\d{9}$/.test(String(data.mobile).replace(/\D/g, '').slice(-10)), 'Mobile must be a valid 10-digit Indian number');
    must(isDate(data.joiningDate), 'Joining date is required');
    const rates = (data.rates || []).filter((r) => r.category);
    for (const r of rates) must(Number.isInteger(r.ratePaise) && r.ratePaise >= 0, `Invalid rate for ${r.category}`);
    must(!data.monthlySalaryPaise || (Number.isInteger(data.monthlySalaryPaise) && data.monthlySalaryPaise > 0), 'Enter a valid monthly salary');
    const existing = data.id ? workers.find((w) => w.id === data.id) : null;
    const code = (data.code || '').trim() || (existing?.code) || Repo.nextWorkerCode(workers);
    must(!workers.some((w) => w.code === code && w.id !== data.id), `Worker ID ${code} already exists`);
    const rec = {
      ...(existing || {}), id: existing?.id || uuid(), code,
      name: data.name.trim(), mobile: String(data.mobile || '').replace(/\D/g, '').slice(-10), address: data.address || '',
      joiningDate: data.joiningDate, department: data.department || '', rates, active: data.active !== false, notes: data.notes || '',
      rateHistory: [...(existing?.rateHistory || [])],
      monthlySalaryPaise: data.monthlySalaryPaise || 0, salaryFrom: data.monthlySalaryPaise ? (data.salaryFrom || nowIso().slice(0, 7)) : '',
    };
    // Rate change history (future entries only — production entries keep their own snapshot)
    if (existing) {
      for (const r of rates) {
        const old = (existing.rates || []).find((x) => x.category === r.category);
        if (!old || old.ratePaise !== r.ratePaise) rec.rateHistory.push({ at: nowIso(), by: this.actor, category: r.category, from: old ? old.ratePaise : null, to: r.ratePaise });
      }
    }
    return (await this._commit([{ coll: 'workers', record: rec, expectRev: existing ? existing.rev : undefined },
      this._audit(existing ? 'worker.update' : 'worker.create', 'workers', rec.id, { code, name: rec.name })]))[0];
  }
  async setWorkerActive(id, active) {
    const w = await this.get('workers', id); must(w, 'Worker not found');
    return (await this._commit([{ coll: 'workers', record: { ...w, active } }, this._audit(active ? 'worker.activate' : 'worker.deactivate', 'workers', id)]))[0];
  }

  // ---------------- attendance ----------------
  /** Deterministic id `${date}_${workerId}` → two devices marking the same day collide into one doc, never duplicates. */
  async markAttendance(date, entries) {
    must(isDate(date), 'Valid date required');
    const s = await this.settings();
    const codes = s.attendanceStatuses.map((x) => x.code);
    const ops = [];
    for (const e of entries) {
      must(codes.includes(e.status), `Unknown attendance status ${e.status}`);
      const id = `${date}_${e.workerId}`;
      const prev = await this.get('attendance', id);
      if (prev && prev.status === e.status && (prev.note || '') === (e.note || '') && !prev.deleted) continue;
      const history = [...(prev?.history || [])];
      if (prev) history.push({ at: nowIso(), by: this.actor, from: prev.status, to: e.status });
      ops.push({ coll: 'attendance', record: { ...(prev || {}), id, date, workerId: e.workerId, status: e.status, note: e.note || '', history, deleted: false } });
      if (prev) ops.push(this._audit('attendance.edit', 'attendance', id, { from: prev.status, to: e.status, date }));
    }
    if (!ops.length) return [];
    return this._commit(ops);
  }

  // ---------------- production ----------------
  async addProduction(d) {
    const w = await this.get('workers', d.workerId);
    must(w && !w.deleted, 'Select a worker');
    must(w.active !== false, 'Worker is inactive');
    must(isDate(d.date), 'Valid date required');
    must(d.category, 'Work category required');
    const qty = Number(d.qty);
    must(Number.isFinite(qty) && qty > 0 && toMilli(qty) > 0, 'Quantity must be greater than 0');
    must(Number.isInteger(d.ratePaise) && d.ratePaise >= 0, 'Rate must be 0 or more');
    const rec = {
      id: d.id || uuid(), workerId: w.id, workerCode: w.code, workerName: w.name, date: d.date,
      department: d.department || w.department || '', category: d.category, description: d.description || '',
      qty, unit: d.unit || 'pieces',
      ratePaise: d.ratePaise,                         // appliedRate snapshot — never re-derived from worker later
      totalPaise: lineTotalPaise(qty, d.ratePaise),
      batchRef: d.batchRef || '', notes: d.notes || '', status: 'approved', editHistory: [],
    };
    return (await this._commit([{ coll: 'production', record: rec }]))[0];
  }
  /**
   * Several items of work by one worker in one go (e.g. 10 shirts @ ₹5 and 4 kurtas @ ₹8), saved atomically as one
   * production entry per item. With rememberRates, the rates are also written to the worker's rate card (history kept).
   */
  async addProductionBatch(d) {
    const w = await this.get('workers', d.workerId);
    must(w && !w.deleted, 'Select a worker');
    must(w.active !== false, 'Worker is inactive');
    must(isDate(d.date), 'Valid date required');
    const lines = (d.lines || []).filter((l) => l && (l.category || l.qty));
    must(lines.length, 'Add at least one item of work');
    const group = d.groupId || uuid();
    const ops = []; const rateCard = [...(w.rates || [])]; let rateChanged = false;
    lines.forEach((l, i) => {
      must(l.category, `Item ${i + 1}: choose the work / item`);
      const qty = Number(l.qty);
      must(Number.isFinite(qty) && qty > 0 && toMilli(qty) > 0, `Item ${i + 1} (${l.category}): quantity must be greater than 0`);
      must(Number.isInteger(l.ratePaise) && l.ratePaise >= 0, `Item ${i + 1} (${l.category}): rate must be 0 or more`);
      ops.push({ coll: 'production', record: {
        id: `${group}_${i}`, groupId: group, workerId: w.id, workerCode: w.code, workerName: w.name, date: d.date,
        department: d.department || w.department || '', category: l.category, description: l.description || d.description || '',
        qty, unit: l.unit || 'pieces', ratePaise: l.ratePaise, totalPaise: lineTotalPaise(qty, l.ratePaise),
        batchRef: d.batchRef || '', notes: d.notes || '', status: 'approved', editHistory: [],
      } });
      if (d.rememberRates && l.ratePaise > 0) {
        const cur = rateCard.find((r) => r.category === l.category);
        if (!cur) { rateCard.push({ category: l.category, ratePaise: l.ratePaise, unit: l.unit || 'pieces' }); rateChanged = true; }
        else if (cur.ratePaise !== l.ratePaise || (cur.unit || 'pieces') !== (l.unit || 'pieces')) { Object.assign(cur, { ratePaise: l.ratePaise, unit: l.unit || 'pieces' }); rateChanged = true; }
      }
    });
    // the same item twice in one entry is almost always a typing mistake
    const seen = new Set();
    for (const l of lines) { const k = `${l.category}|${l.ratePaise}|${l.unit}`; must(!seen.has(k), `“${l.category}” is entered twice with the same rate — put the total quantity in one line`); seen.add(k); }
    if (rateChanged) {
      const hist = [...(w.rateHistory || [])];
      for (const r of rateCard) { const old = (w.rates || []).find((x) => x.category === r.category); if (!old || old.ratePaise !== r.ratePaise) hist.push({ at: nowIso(), by: this.actor, category: r.category, from: old ? old.ratePaise : null, to: r.ratePaise }); }
      ops.push({ coll: 'workers', record: { ...w, rates: rateCard.map((r) => ({ ...r })), rateHistory: hist }, expectRev: w.rev });
      ops.push(this._audit('worker.rates', 'workers', w.id, { from: 'production entry' }));
    }
    const res = await this._commit(ops);
    return res.filter((r) => r.coll === 'production');
  }
  async editProduction(id, patch, reason) {
    must(String(reason || '').trim().length >= 3, 'An edit reason is required for approved entries');
    const p = await this.get('production', id); must(p && p.status !== 'void', 'Entry not found');
    const allowed = ['date', 'qty', 'ratePaise', 'category', 'description', 'unit', 'batchRef', 'notes', 'department'];
    const changes = {};
    for (const k of allowed) if (patch[k] !== undefined && patch[k] !== p[k]) changes[k] = { from: p[k], to: patch[k] };
    if (!Object.keys(changes).length) return p;
    const next = { ...p };
    for (const k of Object.keys(changes)) next[k] = patch[k];
    must(Number(next.qty) > 0, 'Quantity must be greater than 0');
    must(Number.isInteger(next.ratePaise) && next.ratePaise >= 0, 'Invalid rate');
    next.qty = Number(next.qty);
    next.totalPaise = lineTotalPaise(next.qty, next.ratePaise);
    next.editHistory = [...(p.editHistory || []), { at: nowIso(), by: this.actor, reason, changes }];
    return (await this._commit([{ coll: 'production', record: next, expectRev: p.rev }, this._audit('production.edit', 'production', id, { reason, changes })]))[0];
  }
  async voidProduction(id, reason) {
    must(String(reason || '').trim().length >= 3, 'A reason is required');
    const p = await this.get('production', id); must(p, 'Entry not found');
    return (await this._commit([{ coll: 'production', record: { ...p, status: 'void', voidReason: reason }, expectRev: p.rev }, this._audit('production.void', 'production', id, { reason })]))[0];
  }

  // ---------------- payments + single-source linked expense ----------------
  static linkedExpenseId(paymentId) { return `lp_${paymentId}`; }

  async _paymentOps(pay, workers, extraAudit, unsaved = []) {
    const production = await this.all('production');
    const payments = (await this.all('payments')).filter((p) => p.id !== pay.id);
    pay.snapshot = paymentSnapshot(pay, production, [...payments, ...unsaved, pay]);
    const ops = [{ coll: 'payments', record: pay }];
    if (pay.type !== 'adjustment') {
      const expId = Repo.linkedExpenseId(pay.id);
      const prevExp = await this.get('expenses_factory', expId);
      const w = workers;
      ops.push({ coll: 'expenses_factory', record: {
        ...(prevExp || {}), id: expId, date: pay.date, category: LABOUR_CATEGORY, amountPaise: pay.amountPaise, mode: pay.mode,
        linkedPaymentId: pay.id, workerId: pay.workerId, workerName: w.name, vendor: w.name, paidFrom: wallet(pay.paidFrom),
        notes: `${pay.salaryMonth ? `Salary ${pay.salaryMonth} paid` : pay.type === 'advance' ? 'Advance' : 'Payment'} to ${w.name} (${w.code}) · ${pay.receiptNo}`,
        status: pay.status === 'reversed' ? 'reversed' : 'active', locked: true,
      } });
    }
    if (extraAudit) ops.push(extraAudit);
    return ops;
  }

  async recordPayment(d) {
    const w = await this.get('workers', d.workerId); must(w && !w.deleted, 'Select a worker');
    must(isDate(d.date), 'Valid payment date required');
    must(['payment', 'advance', 'adjustment'].includes(d.type || 'payment'), 'Invalid payment type');
    const type = d.type || 'payment';
    must(Number.isInteger(d.amountPaise) && (type === 'adjustment' ? d.amountPaise !== 0 : d.amountPaise > 0), 'Amount must be greater than 0');
    must(type === 'adjustment' || PAYMENT_MODES.includes(d.mode), 'Select a payment mode');
    if (type === 'adjustment') must(String(d.notes || '').trim().length >= 3, 'Adjustments need a note explaining why');
    // Idempotency: caller-supplied txnId (form opens with one) makes double-taps/retries upsert the same record.
    const txnId = d.txnId || uuid();
    const existing = await this.get('payments', txnId);
    if (existing) return existing;
    // "Pay for work done": which items (and how many) this money is for — printed on the receipt.
    let forWork = [];
    if (type === 'payment' && Array.isArray(d.forWork) && d.forWork.length) {
      const bal = workerWorkBalance(w.id, await this.all('production'), await this.all('payments'));
      for (const l of d.forWork) {
        const qty = Number(l.qty);
        must(Number.isFinite(qty) && qty > 0, `Enter how many ${l.category} you are paying for`);
        const g = bal.find((b) => b.category === l.category && b.ratePaise === l.ratePaise && b.unit === (l.unit || 'pieces'));
        must(g, `No unpaid work found for ${l.category}`);
        must(qty <= g.dueQty + 0.0005, `Only ${g.dueQty} ${g.unit} of ${l.category} are unpaid`);
        forWork.push({ category: l.category, unit: g.unit, ratePaise: l.ratePaise, qty, amountPaise: lineTotalPaise(qty, l.ratePaise) });
      }
      must(forWork.reduce((s, l) => s + l.amountPaise, 0) === d.amountPaise, 'Amount must equal the work selected');
    }
    const pay = {
      id: txnId, txnId, receiptNo: receiptNo(d.date, txnId), workerId: w.id, workerCode: w.code, workerName: w.name, department: w.department,
      date: d.date, type, amountPaise: d.amountPaise, mode: type === 'adjustment' ? 'Adjustment' : d.mode, paidFrom: wallet(d.paidFrom),
      periodFrom: d.periodFrom || '', periodTo: d.periodTo || '', notes: d.notes || '', status: 'active', history: [],
      forWork, purpose: type === 'payment' ? (forWork.length ? 'work' : 'other') : type,
      createdAt: nowIso(),
    };
    const ops = await this._paymentOps(pay, w, this._audit(`payment.${type}`, 'payments', txnId, { amountPaise: pay.amountPaise, mode: pay.mode, worker: w.code }));
    const res = await this._commit(ops);
    return res[0];
  }

  /**
   * Salary screen: adds the month's fixed salary, bonus and deduction to the worker's account and records the payment, all in one step.
   * Only the money actually paid becomes a factory expense (one linked entry), so nothing is counted twice.
   */
  async paySalary(d) {
    const w = await this.get('workers', d.workerId); must(w && !w.deleted, 'Select a worker');
    must(/^\d{4}-\d{2}$/.test(d.month || ''), 'Select a month'); must(isDate(d.date), 'Valid payment date required');
    must(d.date >= `${d.month}-01`, 'The payment date is before this month. Record it as an advance in Payments.');
    const n = (x) => x || 0; const { basePaise, bonusPaise, deductionPaise, amountPaise } = d;
    for (const x of [basePaise, bonusPaise, deductionPaise, amountPaise]) must(Number.isInteger(n(x)) && n(x) >= 0, 'Enter a valid amount');
    must(n(basePaise) || n(bonusPaise) || n(deductionPaise) || n(amountPaise), 'Enter an amount');
    must(!n(amountPaise) || PAYMENT_MODES.includes(d.mode), 'Select a payment mode');
    const done = await this.get('payments', d.txnId); if (done) return done; // double tap
    const end = `${d.month}-${String(daysInMonth(d.month)).padStart(2, '0')}`; const at = Date.now(); const made = [];
    const why = { bonus: d.bonusWhy, deduction: d.cutWhy }; const tail = (k) => (why[k] ? `: ${why[k]}` : '');
    const make = (id, type, kind, paise, note, i) => ({
      id, txnId: id, receiptNo: receiptNo(type === 'adjustment' ? (d.date < end ? d.date : end) : d.date, id), workerId: w.id, workerCode: w.code, workerName: w.name, department: w.department,
      date: type === 'adjustment' ? (d.date < end ? d.date : end) : d.date, type, amountPaise: paise, mode: type === 'adjustment' ? 'Adjustment' : d.mode, paidFrom: wallet(d.paidFrom),
      periodFrom: `${d.month}-01`, periodTo: end, notes: note, status: 'active', history: [], forWork: [], purpose: type === 'payment' ? 'other' : type,
      salaryMonth: d.month, salaryKind: kind, salaryWhy: why[kind] || '', createdAt: new Date(at + i).toISOString(),
    });
    if (n(basePaise)) {
      let id; for (let i = 0; ; i++) { id = detId(`salary|${w.id}|${d.month}|${i}`); const old = await this.get('payments', id); if (!old) break; must(old.deleted || !activePay(old), 'The salary for this month is already added'); }
      made.push(make(id, 'adjustment', 'base', basePaise, `Monthly salary ${d.month}`, 0));
    }
    if (n(bonusPaise)) made.push(make(detId(`${d.txnId}|bonus`), 'adjustment', 'bonus', bonusPaise, `Bonus ${d.month}${tail('bonus')}`, 1));
    if (n(deductionPaise)) made.push(make(detId(`${d.txnId}|cut`), 'adjustment', 'deduction', -deductionPaise, `Deduction ${d.month}${tail('deduction')}`, 2));
    if (n(amountPaise)) made.push(make(d.txnId, 'payment', 'pay', amountPaise, `Salary ${d.month}`, 3));
    const ops = [];
    for (let i = 0; i < made.length; i++) ops.push(...await this._paymentOps(made[i], w, this._audit('salary.pay', 'payments', made[i].id, { month: d.month, kind: made[i].salaryKind, amountPaise: made[i].amountPaise, worker: w.code }), made.slice(0, i)));
    await this._commit(ops);
    return made[made.length - 1];
  }

  async editPayment(id, patch, reason) {
    must(String(reason || '').trim().length >= 3, 'An edit reason is required');
    const p = await this.get('payments', id); must(p && activePay(p), 'Payment not found or reversed');
    const w = await this.get('workers', p.workerId);
    const changes = {};
    if (patch.paidFrom !== undefined) patch = { ...patch, paidFrom: wallet(patch.paidFrom) };
    for (const k of ['date', 'amountPaise', 'mode', 'notes', 'periodFrom', 'periodTo', 'paidFrom']) if (patch[k] !== undefined && patch[k] !== p[k]) changes[k] = { from: p[k], to: patch[k] };
    if (!Object.keys(changes).length) return p;
    const next = { ...p };
    for (const k of Object.keys(changes)) next[k] = patch[k];
    must(Number.isInteger(next.amountPaise) && (next.type === 'adjustment' ? next.amountPaise !== 0 : next.amountPaise > 0), 'Amount must be greater than 0');
    must(next.type === 'adjustment' || PAYMENT_MODES.includes(next.mode), 'Invalid mode');
    // A changed amount no longer matches the chosen work items → it becomes an "other amount" payment.
    if (changes.amountPaise && next.forWork?.length) { changes.forWork = { from: next.forWork, to: [] }; next.forWork = []; next.purpose = 'other'; }
    next.history = [...(p.history || []), { at: nowIso(), by: this.actor, reason, changes }];
    const ops = await this._paymentOps(next, w, this._audit('payment.edit', 'payments', id, { reason, changes }));
    ops[0].expectRev = p.rev;
    return (await this._commit(ops))[0];
  }

  async reversePayment(id, reason) {
    must(String(reason || '').trim().length >= 3, 'A reversal reason is required');
    const p = await this.get('payments', id); must(p, 'Payment not found');
    if (p.status === 'reversed') return p; // idempotent
    const w = await this.get('workers', p.workerId);
    const next = { ...p, status: 'reversed', reversal: { reason, at: nowIso(), by: this.actor } };
    const ops = await this._paymentOps(next, w, this._audit('payment.reverse', 'payments', id, { reason, amountPaise: p.amountPaise }));
    ops[0].expectRev = p.rev;
    return (await this._commit(ops))[0];
  }

  // ---------------- factory expenses ----------------
  async saveFactoryExpense(d) {
    const prev = d.id ? await this.get('expenses_factory', d.id) : null;
    must(!prev?.linkedPaymentId, 'Linked worker-payment expenses can only be changed from the payment ledger');
    must(!prev?.linkedPurchaseId, 'This is a supplier payment for a stock purchase — change it from Inventory');
    must(isDate(d.date), 'Valid date required');
    must(d.category && d.category !== LABOUR_CATEGORY, d.category === LABOUR_CATEGORY ? 'Record worker payments from the Payments screen so they are linked automatically' : 'Category required');
    must(posInt(d.amountPaise), 'Amount must be greater than 0');
    must(PAYMENT_MODES.includes(d.mode), 'Select a payment mode');
    const rec = { ...(prev || {}), id: prev?.id || uuid(), date: d.date, category: d.category, amountPaise: d.amountPaise, mode: d.mode, paidFrom: wallet(d.paidFrom ?? prev?.paidFrom), vendor: d.vendor || '', notes: d.notes || '', status: 'active' };
    return (await this._commit([{ coll: 'expenses_factory', record: rec }, this._audit(prev ? 'expense.update' : 'expense.create', 'expenses_factory', rec.id, { amountPaise: rec.amountPaise, category: rec.category })]))[0];
  }
  async voidFactoryExpense(id, reason) {
    const e = await this.get('expenses_factory', id); must(e, 'Expense not found');
    must(!e.linkedPaymentId, 'Reverse the worker payment instead — the linked expense follows automatically');
    must(!e.linkedPurchaseId, 'This is a supplier payment for a stock purchase — change it from Inventory');
    must(String(reason || '').trim().length >= 3, 'A reason is required');
    return (await this._commit([{ coll: 'expenses_factory', record: { ...e, status: 'void', voidReason: reason } }, this._audit('expense.void', 'expenses_factory', id, { reason })]))[0];
  }

  // ---------------- personal expenses (isolated from factory books) ----------------
  async savePersonalExpense(d, photoDataUrl) {
    const prev = d.id ? await this.get('expenses_personal', d.id) : null;
    must(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(d.date || ''), 'Valid date & time required');
    must(posInt(d.amountPaise), 'Amount must be greater than 0');
    must(d.category, 'Category required');
    must(PAYMENT_MODES.includes(d.mode), 'Select a payment mode');
    const id = prev?.id || uuid();
    if (photoDataUrl) await this.store.putBlob(this.ns, `bill_${id}`, photoDataUrl);
    const rec = { ...(prev || {}), id, date: d.date, amountPaise: d.amountPaise, category: d.category, subcategory: d.subcategory || '', mode: d.mode,
      merchant: d.merchant || '', tags: (d.tags || []).filter(Boolean), notes: d.notes || '', hasPhoto: Boolean(photoDataUrl || prev?.hasPhoto), status: 'active' };
    return (await this._commit([{ coll: 'expenses_personal', record: rec }]))[0];
  }
  async deletePersonalExpense(id) {
    const e = await this.get('expenses_personal', id); must(e, 'Not found');
    const g = uuid();
    await this._commit([this._del('expenses_personal', e, g, '', `Personal · ${e.category} · ₹${(e.amountPaise / 100).toFixed(2)} · ${String(e.date).slice(0, 10)}`), this._audit('personal.delete', 'expenses_personal', id)]);
    return g;
  }

  // ---------------- cashbook ----------------
  async addCashEntry(d) {
    must(['income', 'withdrawal', 'deposit', 'count', 'owner_in', 'owner_out'].includes(d.type), 'Invalid entry type');
    must(isDate(d.date), 'Valid date required');
    must(Number.isInteger(d.amountPaise) && (d.type === 'count' ? d.amountPaise >= 0 : d.amountPaise > 0), 'Amount must be greater than 0');
    const withMode = ['income', 'owner_in', 'owner_out'].includes(d.type);
    if (withMode) must(PAYMENT_MODES.includes(d.mode), 'Select a mode');
    const rec = { id: uuid(), date: d.date, type: d.type, mode: withMode ? d.mode : 'Cash', fromMode: d.fromMode || 'Bank Transfer', toMode: d.toMode || 'Bank Transfer',
      amountPaise: d.amountPaise, source: d.source || '', notes: d.notes || '', status: 'active' };
    return (await this._commit([{ coll: 'cashbook', record: rec }, this._audit(`cash.${d.type}`, 'cashbook', rec.id, { amountPaise: rec.amountPaise })]))[0];
  }
  async voidCashEntry(id, reason) {
    const c = await this.get('cashbook', id); must(c, 'Not found');
    must(String(reason || '').trim().length >= 3, 'A reason is required');
    return (await this._commit([{ coll: 'cashbook', record: { ...c, status: 'void', voidReason: reason } }, this._audit('cash.void', 'cashbook', id, { reason })]))[0];
  }

  // ---------------- sales (bills to customers) + money received against them ----------------
  static nextBillNo(sales) {
    const max = sales.reduce((m, x) => Math.max(m, parseInt(String(x.billNo || '').replace(/\D/g, ''), 10) || 0), 0);
    return `BILL-${String(max + 1).padStart(4, '0')}`;
  }
  _saleItems(items, stockItems = []) {
    const out = [];
    const live = stockItems.filter((x) => !x.deleted);
    for (const it of items || []) {
      const name = String(it.name || '').trim().replace(/\s+/g, ' ');
      if (!name && !it.qty && !it.ratePaise) continue; // blank row
      must(name, 'Each item needs a name');
      const qty = Number(it.qty);
      must(Number.isFinite(qty) && qty > 0 && toMilli(qty) > 0, `Quantity for “${name}” must be greater than 0`);
      must(Number.isInteger(it.ratePaise) && it.ratePaise >= 0, `Rate for “${name}” must be 0 or more`);
      const unit = it.unit || 'pieces';
      const line = { name, qty, unit, ratePaise: it.ratePaise, totalPaise: lineTotalPaise(qty, it.ratePaise) };
      const si = (it.itemId && live.find((x) => x.id === it.itemId)) || live.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (si) { // linked to Inventory: this line reduces stock
        const sq = convertQty(qty, unit, si.unit);
        must(sq !== null, `“${name}” is kept in stock in ${si.unit} — sell it in ${si.unit}${si.unit === 'pieces' || si.unit === 'dozens' ? ' or ' + (si.unit === 'pieces' ? 'dozens' : 'pieces') : ''}`);
        line.itemId = si.id; line.stockQty = Math.round(sq * 1000) / 1000;
      }
      out.push(line);
    }
    must(out.length, 'Add at least one item');
    return out;
  }
  _receipt(sale, r, batch) {
    must(isDate(r.date), 'Valid date for the payment received');
    must(posInt(r.amountPaise), 'Amount received must be greater than 0');
    must(PAYMENT_MODES.includes(r.mode), 'Select how the money was received');
    return { id: r.id || uuid(), saleId: sale.id, billNo: sale.billNo, customerName: sale.customerName, date: r.date, amountPaise: r.amountPaise,
      mode: r.mode, into: wallet(r.into), notes: r.notes || '', batch: batch || '', status: 'active', createdAt: nowIso() };
  }
  /** New sale or edit. On create, `received` (optional) records money taken at the time of sale — in the same atomic save. */
  async saveSale(d) {
    const all = await this.all('sales', { includeDeleted: true });
    const prev = d.id ? all.find((x) => x.id === d.id && !x.deleted) : null;
    if (!prev && d.txnId) { const dup = all.find((x) => x.id === d.txnId); if (dup) return dup; } // double tap → same bill
    must(isDate(d.date), 'Valid sale date required');
    const customerName = String(d.customerName || '').trim().replace(/\s+/g, ' ');
    must(customerName.length >= 2, 'Customer name is required');
    const phone = String(d.customerPhone || '').replace(/\D/g, '').slice(-10);
    must(!phone || /^[6-9]\d{9}$/.test(phone), 'Mobile must be a valid 10-digit Indian number');
    const items = this._saleItems(d.items, await this.all('stock_items'));
    const subtotal = items.reduce((s, i) => s + i.totalPaise, 0);
    const discount = d.discountPaise || 0;
    must(Number.isInteger(discount) && discount >= 0 && discount <= subtotal, 'Discount must be between 0 and the bill amount');
    const total = subtotal - discount;
    must(total > 0, 'Bill total must be greater than 0');
    const rec = {
      ...(prev || {}), id: prev?.id || d.txnId || uuid(), billNo: prev?.billNo || Repo.nextBillNo(all), date: d.date,
      customerName, customerPhone: phone, items, subtotalPaise: subtotal, discountPaise: discount, totalPaise: total,
      notes: d.notes || '', status: 'active', history: [...(prev?.history || [])],
    };
    const ops = [];
    if (prev) {
      const st = saleStatus(prev, await this.all('sale_receipts'));
      must(total >= st.received, `Bill total can’t be less than the ₹${(st.received / 100).toFixed(2)} already received — delete a payment first`);
      rec.history.push({ at: nowIso(), by: this.actor, from: { total: prev.totalPaise, customer: prev.customerName, date: prev.date } });
      ops.push({ coll: 'sales', record: rec, expectRev: prev.rev });
      // keep the copy of bill no / customer on its payments in step
      for (const r of st.receipts) if (r.customerName !== customerName) ops.push({ coll: 'sale_receipts', record: { ...r, customerName } });
      ops.push(this._audit('sale.update', 'sales', rec.id, { billNo: rec.billNo, totalPaise: total }));
    } else {
      rec.createdAt = nowIso();
      ops.push({ coll: 'sales', record: rec });
      const got = d.received?.amountPaise || 0;
      if (got) {
        must(got <= total, 'Amount received can’t be more than the bill total');
        ops.push({ coll: 'sale_receipts', record: this._receipt(rec, { ...d.received, date: d.received.date || d.date }) });
      }
      ops.push(this._audit('sale.create', 'sales', rec.id, { billNo: rec.billNo, totalPaise: total, receivedPaise: got }));
    }
    return (await this._commit(ops))[0];
  }
  /** Money received later against one bill. */
  async receiveSalePayment(d) {
    const sale = await this.get('sales', d.saleId); must(sale && !sale.deleted, 'Bill not found');
    if (d.txnId && (await this.get('sale_receipts', d.txnId))) return this.get('sale_receipts', d.txnId);
    const st = saleStatus(sale, await this.all('sale_receipts'));
    must(st.due > 0, 'This bill is already fully paid');
    must(posInt(d.amountPaise) && d.amountPaise <= st.due, `Amount must be between ₹0.01 and the ₹${(st.due / 100).toFixed(2)} still due`);
    const r = this._receipt(sale, { ...d, id: d.txnId });
    return (await this._commit([{ coll: 'sale_receipts', record: r }, this._audit('sale.receive', 'sale_receipts', r.id, { billNo: sale.billNo, amountPaise: r.amountPaise, into: r.into })]))[0];
  }
  /** Money received from a customer: settles their oldest due bills first. Returns the receipts created. */
  async receiveFromCustomer(d) {
    const key = customerKey(d.customer);
    const dues = customerDues(await this.all('sales'), await this.all('sale_receipts')).rows.find((c) => c.key === key);
    must(dues && dues.due > 0, 'Nothing is due from this customer');
    must(posInt(d.amountPaise) && d.amountPaise <= dues.due, `Amount must be between ₹0.01 and the ₹${(dues.due / 100).toFixed(2)} due`);
    let left = d.amountPaise; const batch = uuid(); const ops = [];
    for (const { sale, due } of dues.dueBills) {
      if (left <= 0) break;
      const part = Math.min(left, due); left -= part;
      ops.push({ coll: 'sale_receipts', record: this._receipt(sale, { ...d, amountPaise: part }, batch) });
    }
    ops.push(this._audit('sale.receive_customer', 'sale_receipts', batch, { customer: dues.name, amountPaise: d.amountPaise, bills: ops.length }));
    return (await this._commit(ops)).slice(0, -1);
  }
  /** Deletes the bill together with every payment received against it (restorable from the Recycle bin). */
  async deleteSale(id, reason = '') {
    const s = await this.get('sales', id); must(s && !s.deleted, 'Bill not found');
    const g = uuid(); const label = `${s.billNo} · ${s.customerName} · ₹${(s.totalPaise / 100).toFixed(2)} · ${s.date}`;
    const ops = [this._del('sales', s, g, reason, label)];
    for (const r of (await this.all('sale_receipts')).filter((x) => x.saleId === id)) ops.push(this._del('sale_receipts', r, g, reason, label));
    ops.push(this._audit('sale.delete', 'sales', id, { reason, billNo: s.billNo, totalPaise: s.totalPaise }));
    await this._commit(ops);
    return g;
  }
  async deleteSaleReceipt(id, reason = '') {
    const r = await this.get('sale_receipts', id); must(r && !r.deleted, 'Payment not found');
    const g = uuid();
    await this._commit([this._del('sale_receipts', r, g, reason, `Received · ${r.billNo} · ${r.customerName} · ₹${(r.amountPaise / 100).toFixed(2)} · ${r.date}`), this._audit('sale.receipt_delete', 'sale_receipts', id, { reason, amountPaise: r.amountPaise })]);
    return g;
  }

  // ---------------- inventory: stock items, purchases (stock in), usage, adjustments ----------------
  static nextItemCode(items) {
    const max = items.reduce((m, x) => Math.max(m, parseInt(String(x.code || '').replace(/\D/g, ''), 10) || 0), 0);
    return `ITM-${String(max + 1).padStart(3, '0')}`;
  }
  async saveStockItem(d) {
    const all = await this.all('stock_items', { includeDeleted: true });
    const prev = d.id ? all.find((x) => x.id === d.id && !x.deleted) : null;
    must(!d.id || prev, 'Item not found');
    const name = String(d.name || '').trim().replace(/\s+/g, ' ');
    must(name.length >= 2, 'Item name is required');
    must(!all.some((x) => !x.deleted && x.id !== prev?.id && x.name.toLowerCase() === name.toLowerCase()), `“${name}” already exists in Inventory`);
    must(d.unit, 'Select a unit');
    const num = (v) => (v === '' || v === undefined || v === null ? 0 : Number(v));
    const openingQty = num(d.openingQty); const reorderLevel = num(d.reorderLevel);
    must(Number.isFinite(openingQty) && openingQty >= 0, 'Opening stock must be 0 or more');
    must(Number.isFinite(reorderLevel) && reorderLevel >= 0, 'Low-stock alert level must be 0 or more');
    for (const k of ['openingRatePaise', 'sellRatePaise']) must(d[k] === undefined || (Number.isInteger(d[k]) && d[k] >= 0), 'Rates must be 0 or more');
    if (prev && prev.unit !== d.unit) {
      const used = (await this.all('stock_moves')).some((m) => m.itemId === prev.id) || (await this.all('sales')).some((s) => (s.items || []).some((l) => l.itemId === prev.id));
      must(!used, `The unit can't change after entries exist (kept in ${prev.unit})`);
    }
    const rec = {
      ...(prev || {}), id: prev?.id || uuid(), code: prev?.code || Repo.nextItemCode(all), name, category: d.category || 'Raw Material', unit: d.unit,
      openingQty, openingRatePaise: d.openingRatePaise || 0, reorderLevel, sellRatePaise: d.sellRatePaise || 0, hsn: String(d.hsn || '').trim(),
      notes: d.notes || '', active: true, createdAt: prev?.createdAt || nowIso(),
    };
    return (await this._commit([{ coll: 'stock_items', record: rec }, this._audit(prev ? 'stock.item_update' : 'stock.item_create', 'stock_items', rec.id, { name, code: rec.code })]))[0];
  }
  _supplierPayment(move, item, p, batch) {
    must(isDate(p.date), 'Valid payment date required');
    must(posInt(p.amountPaise), 'Amount paid must be greater than 0');
    must(PAYMENT_MODES.includes(p.mode), 'Select how you paid the supplier');
    return { id: `pp_${uuid()}`, date: p.date, category: purchaseExpenseCategory(item), amountPaise: p.amountPaise, mode: p.mode, paidFrom: wallet(p.paidFrom),
      vendor: move.supplier || 'Supplier', supplier: move.supplier || '', linkedPurchaseId: move.id, itemId: item.id, itemName: item.name, batch: batch || '',
      notes: `Purchase ${move.billRef ? move.billRef + ' · ' : ''}${item.name} ${move.qty} ${item.unit}${p.notes ? ' · ' + p.notes : ''}`, status: 'active', locked: true, createdAt: nowIso() };
  }
  /** Stock in from a supplier. `paid` (optional) records money paid now as a linked factory expense in the same save. */
  async addPurchase(d) {
    if (d.txnId && (await this.get('stock_moves', d.txnId))) return this.get('stock_moves', d.txnId); // double tap
    const item = await this.get('stock_items', d.itemId); must(item && !item.deleted, 'Select an item');
    must(isDate(d.date), 'Valid purchase date required');
    const qty = Number(d.qty); must(Number.isFinite(qty) && qty > 0 && toMilli(qty) > 0, 'Quantity must be greater than 0');
    must(Number.isInteger(d.ratePaise) && d.ratePaise >= 0, 'Rate must be 0 or more');
    const amount = lineTotalPaise(qty, d.ratePaise) + (d.extraPaise || 0);
    must(Number.isInteger(d.extraPaise || 0) && (d.extraPaise || 0) >= 0, 'Extra charges must be 0 or more');
    must(amount > 0, 'Purchase amount must be greater than 0');
    const phone = String(d.supplierPhone || '').replace(/\D/g, '').slice(-10);
    must(!phone || /^[6-9]\d{9}$/.test(phone), 'Supplier mobile must be a valid 10-digit number');
    const move = { id: d.txnId || uuid(), itemId: item.id, itemName: item.name, unit: item.unit, type: 'purchase', date: d.date, qty, ratePaise: d.ratePaise,
      extraPaise: d.extraPaise || 0, amountPaise: amount, supplier: String(d.supplier || '').trim().replace(/\s+/g, ' '), supplierPhone: phone,
      billRef: String(d.billRef || '').trim(), notes: d.notes || '', status: 'active', createdAt: nowIso() };
    const ops = [{ coll: 'stock_moves', record: move }];
    const paid = d.paid?.amountPaise || 0;
    if (paid) {
      must(paid <= amount, 'Amount paid can’t be more than the purchase amount');
      if (paid < amount) must(move.supplier, 'Enter the supplier name so the balance due can be tracked');
      ops.push({ coll: 'expenses_factory', record: this._supplierPayment(move, item, { ...d.paid, date: d.paid.date || d.date }) });
    } else must(move.supplier, 'Enter the supplier name so the amount due can be tracked (or enter the amount paid)');
    ops.push(this._audit('stock.purchase', 'stock_moves', move.id, { item: item.name, qty, amountPaise: amount, paidPaise: paid }));
    return (await this._commit(ops))[0];
  }
  async editPurchase(id, d) {
    const m = await this.get('stock_moves', id); must(m && !m.deleted && m.type === 'purchase', 'Purchase not found');
    const item = await this.get('stock_items', m.itemId);
    must(isDate(d.date), 'Valid purchase date required');
    const qty = Number(d.qty); must(Number.isFinite(qty) && qty > 0 && toMilli(qty) > 0, 'Quantity must be greater than 0');
    must(Number.isInteger(d.ratePaise) && d.ratePaise >= 0, 'Rate must be 0 or more');
    const extra = d.extraPaise || 0; must(Number.isInteger(extra) && extra >= 0, 'Extra charges must be 0 or more');
    const amount = lineTotalPaise(qty, d.ratePaise) + extra;
    const exps = await this.all('expenses_factory');
    const st = purchaseStatus(m, exps);
    must(amount > 0 && amount >= st.paid, `Purchase amount can’t be less than the ₹${(st.paid / 100).toFixed(2)} already paid`);
    const supplier = String(d.supplier || '').trim().replace(/\s+/g, ' ');
    must(supplier || amount === st.paid, 'Enter the supplier name so the amount due can be tracked');
    const phone = String(d.supplierPhone || '').replace(/\D/g, '').slice(-10);
    must(!phone || /^[6-9]\d{9}$/.test(phone), 'Supplier mobile must be a valid 10-digit number');
    const next = { ...m, date: d.date, qty, ratePaise: d.ratePaise, extraPaise: extra, amountPaise: amount, supplier, supplierPhone: phone, billRef: String(d.billRef || '').trim(), notes: d.notes || '' };
    const ops = [{ coll: 'stock_moves', record: next, expectRev: m.rev }];
    for (const e of st.payments) if (e.vendor !== (supplier || 'Supplier')) ops.push({ coll: 'expenses_factory', record: { ...e, vendor: supplier || 'Supplier', supplier } });
    ops.push(this._audit('stock.purchase_edit', 'stock_moves', id, { from: { qty: m.qty, amountPaise: m.amountPaise }, to: { qty, amountPaise: amount }, item: item?.name }));
    return (await this._commit(ops))[0];
  }
  /** Pay a supplier later: against one purchase (moveId) or a supplier's oldest unpaid purchases first (supplier). */
  async paySupplier(d) {
    if (d.txnId && (await this.all('expenses_factory')).some((e) => e.batch === d.txnId)) return []; // double tap
    const exps = await this.all('expenses_factory'); const moves = await this.all('stock_moves');
    let dueBills;
    if (d.moveId) {
      const m = moves.find((x) => x.id === d.moveId); must(m && m.type === 'purchase', 'Purchase not found');
      const st = purchaseStatus(m, exps); must(st.due > 0, 'This purchase is already fully paid');
      dueBills = [{ move: m, due: st.due }];
    } else {
      const sup = supplierDues(moves, exps).rows.find((r) => r.key === supplierKey(d.supplier));
      must(sup && sup.due > 0, 'Nothing is due to this supplier'); dueBills = sup.dueBills;
    }
    const totalDue = dueBills.reduce((s, b) => s + b.due, 0);
    must(posInt(d.amountPaise) && d.amountPaise <= totalDue, `Amount must be between ₹0.01 and the ₹${(totalDue / 100).toFixed(2)} due`);
    let left = d.amountPaise; const batch = d.txnId || uuid(); const ops = [];
    for (const { move, due } of dueBills) {
      if (left <= 0) break;
      const part = Math.min(left, due); left -= part;
      const item = await this.get('stock_items', move.itemId);
      ops.push({ coll: 'expenses_factory', record: this._supplierPayment(move, item || { id: move.itemId, name: move.itemName, unit: move.unit }, { ...d, amountPaise: part }, batch) });
    }
    ops.push(this._audit('stock.supplier_pay', 'expenses_factory', batch, { amountPaise: d.amountPaise, bills: ops.length }));
    return (await this._commit(ops)).slice(0, -1);
  }
  /** Produced (stock in, optional cost per unit), used in production (stock out) or a stock-count adjustment (+/-). */
  async addStockMove(d) {
    if (d.txnId && (await this.get('stock_moves', d.txnId))) return this.get('stock_moves', d.txnId);
    const item = await this.get('stock_items', d.itemId); must(item && !item.deleted, 'Select an item');
    must(['produced', 'used', 'adjust'].includes(d.type), 'Invalid stock entry type');
    must(isDate(d.date), 'Valid date required');
    const qty = Number(d.qty);
    must(Number.isFinite(qty) && toMilli(qty) !== 0 && (d.type === 'adjust' || qty > 0), d.type === 'adjust' ? 'Adjustment can’t be 0 (use − for less stock)' : 'Quantity must be greater than 0');
    if (d.type === 'adjust') must(String(d.notes || '').trim().length >= 3, 'Write a short reason for the adjustment (e.g. physical count, damage)');
    const rate = d.type === 'produced' ? (d.ratePaise || 0) : 0;
    must(Number.isInteger(rate) && rate >= 0, 'Cost must be 0 or more');
    const move = { id: d.txnId || uuid(), itemId: item.id, itemName: item.name, unit: item.unit, type: d.type, date: d.date, qty, ratePaise: rate,
      amountPaise: rate ? lineTotalPaise(qty, rate) : 0, notes: d.notes || '', status: 'active', createdAt: nowIso() };
    return (await this._commit([{ coll: 'stock_moves', record: move }, this._audit(`stock.${d.type}`, 'stock_moves', move.id, { item: item.name, qty })]))[0];
  }
  /** Deletes a stock entry; a purchase goes together with its supplier payments (restorable). */
  async deleteStockMove(id, reason = '') {
    const m = await this.get('stock_moves', id); must(m && !m.deleted, 'Entry not found');
    const g = uuid(); const label = `${m.type === 'purchase' ? 'Purchase' : m.type === 'used' ? 'Used' : m.type === 'produced' ? 'Produced' : 'Adjustment'} · ${m.itemName} · ${m.qty} ${m.unit} · ${m.date}`;
    const ops = [this._del('stock_moves', m, g, reason, label)];
    if (m.type === 'purchase') for (const e of (await this.all('expenses_factory')).filter((x) => x.linkedPurchaseId === id)) ops.push(this._del('expenses_factory', e, g, reason, label));
    ops.push(this._audit('stock.delete', 'stock_moves', id, { reason, type: m.type }));
    await this._commit(ops);
    return g;
  }
  async deleteSupplierPayment(expenseId, reason = '') {
    const e = await this.get('expenses_factory', expenseId); must(e && !e.deleted && e.linkedPurchaseId, 'Supplier payment not found');
    const g = uuid();
    await this._commit([this._del('expenses_factory', e, g, reason, `Supplier payment · ${e.vendor} · ₹${(e.amountPaise / 100).toFixed(2)} · ${e.date}`), this._audit('stock.supplier_pay_delete', 'expenses_factory', expenseId, { reason })]);
    return g;
  }
  async stockItemRecords(id) {
    const moves = (await this.all('stock_moves')).filter((m) => m.itemId === id);
    const ids = new Set(moves.map((m) => m.id));
    const pays = (await this.all('expenses_factory')).filter((e) => e.linkedPurchaseId && ids.has(e.linkedPurchaseId));
    const saleLines = (await this.all('sales')).filter((s) => (s.items || []).some((l) => l.itemId === id)).length;
    return { moves, payments: pays, saleLines, total: moves.length };
  }
  /** Deletes an item; with withRecords its stock entries and supplier payments go too. Sales bills are never touched. */
  async deleteStockItem(id, { withRecords = false, reason = '' } = {}) {
    const it = await this.get('stock_items', id); must(it && !it.deleted, 'Item not found');
    const r = await this.stockItemRecords(id);
    if (r.total && !withRecords) { const e = new ValidationError(`${it.name} has ${r.total} stock entries`); e.code = 'has_records'; e.records = r; throw e; }
    const g = uuid(); const label = `${it.code} · ${it.name}${r.total ? ` + ${r.total} entries` : ''}`;
    const ops = [this._del('stock_items', it, g, reason, label)];
    for (const m of r.moves) ops.push(this._del('stock_moves', m, g, reason, label));
    for (const e of r.payments) ops.push(this._del('expenses_factory', e, g, reason, label));
    ops.push(this._audit('stock.item_delete', 'stock_items', id, { reason, entries: r.total }));
    await this._commit(ops);
    return g;
  }

  // ---------------- delete (soft, with Undo + Recycle bin) ----------------
  // Deleted records keep deleted:true + a deleteGroup id, so they vanish from every list and total
  // but can be restored together (e.g. a payment and its linked expense) until removed forever.
  _del(coll, rec, group, reason, label) {
    return { coll, record: { ...rec, deleted: true, deletedAt: nowIso(), deleteGroup: group, deleteReason: reason || '', deleteLabel: label || '' } };
  }
  async deleteProduction(id, reason = '') {
    const p = await this.get('production', id); must(p && !p.deleted, 'Entry not found');
    const g = uuid(); const label = `${p.workerName} · ${p.category} · ${p.qty} ${p.unit} · ${p.date}`;
    await this._commit([this._del('production', p, g, reason, label), this._audit('production.delete', 'production', id, { reason, totalPaise: p.totalPaise })]);
    return g;
  }
  /** Deletes the payment AND its single linked factory expense together (use Reverse if money actually came back). */
  async deletePayment(id, reason = '') {
    const p = await this.get('payments', id); must(p && !p.deleted, 'Payment not found');
    const g = uuid(); const label = `${p.receiptNo} · ${p.workerName} · ₹${(p.amountPaise / 100).toFixed(2)} · ${p.date}`;
    const ops = [this._del('payments', p, g, reason, label)];
    const exp = await this.get('expenses_factory', Repo.linkedExpenseId(p.id));
    if (exp && !exp.deleted) ops.push(this._del('expenses_factory', exp, g, reason, label));
    ops.push(this._audit('payment.delete', 'payments', id, { reason, amountPaise: p.amountPaise, receiptNo: p.receiptNo }));
    await this._commit(ops);
    return g;
  }
  /** Records that belong to a worker (used to warn before deleting). */
  async workerRecords(id) {
    const att = (await this.all('attendance')).filter((a) => a.workerId === id);
    const prod = (await this.all('production')).filter((p) => p.workerId === id);
    const pays = (await this.all('payments')).filter((p) => p.workerId === id);
    const exps = [];
    for (const p of pays) { const e = await this.get('expenses_factory', Repo.linkedExpenseId(p.id)); if (e && !e.deleted) exps.push(e); }
    return { attendance: att, production: prod, payments: pays, expenses: exps, total: att.length + prod.length + pays.length };
  }
  async deleteWorker(id, { withRecords = false, reason = '' } = {}) {
    const w = await this.get('workers', id); must(w && !w.deleted, 'Worker not found');
    const r = await this.workerRecords(id);
    if (r.total && !withRecords) { const e = new ValidationError(`${w.name} has ${r.total} saved records`); e.code = 'has_records'; e.records = r; throw e; }
    const g = uuid(); const label = `${w.code} · ${w.name}${r.total ? ` + ${r.total} records` : ''}`;
    const ops = [this._del('workers', w, g, reason, label)];
    for (const a of r.attendance) ops.push(this._del('attendance', a, g, reason, label));
    for (const p of r.production) ops.push(this._del('production', p, g, reason, label));
    for (const p of r.payments) ops.push(this._del('payments', p, g, reason, label));
    for (const e of r.expenses) ops.push(this._del('expenses_factory', e, g, reason, label));
    ops.push(this._audit('worker.delete', 'workers', id, { reason, code: w.code, records: r.total }));
    await this._commit(ops);
    return g;
  }
  async deleteFactoryExpense(id, reason = '') {
    const e = await this.get('expenses_factory', id); must(e && !e.deleted, 'Expense not found');
    must(!e.linkedPaymentId, 'This expense belongs to a worker payment — delete or reverse the payment instead');
    must(!e.linkedPurchaseId, 'This is a supplier payment for a stock purchase — delete it from Inventory');
    const g = uuid();
    await this._commit([this._del('expenses_factory', e, g, reason, `${e.category} · ₹${(e.amountPaise / 100).toFixed(2)} · ${e.date}`), this._audit('expense.delete', 'expenses_factory', id, { reason, amountPaise: e.amountPaise })]);
    return g;
  }
  async deleteCashEntry(id, reason = '') {
    const c = await this.get('cashbook', id); must(c && !c.deleted, 'Entry not found');
    const g = uuid();
    await this._commit([this._del('cashbook', c, g, reason, `Cashbook · ${c.type} · ₹${(c.amountPaise / 100).toFixed(2)} · ${c.date}`), this._audit('cash.delete', 'cashbook', id, { reason })]);
    return g;
  }
  static BIN_COLLS = ['workers', 'stock_items', 'sales', 'stock_moves', 'attendance', 'production', 'payments', 'expenses_factory', 'expenses_personal', 'cashbook', 'sale_receipts'];
  /** Recycle bin: one entry per delete action, newest first. */
  async recycleBin() {
    const groups = new Map();
    for (const coll of Repo.BIN_COLLS) {
      for (const r of await this.all(coll, { includeDeleted: true })) {
        if (!r.deleted) continue;
        const g = r.deleteGroup || `legacy_${coll}_${r.id}`;
        const e = groups.get(g) || { group: g, deletedAt: r.deletedAt || r.updatedAt || '', items: [], label: '', main: coll };
        e.items.push({ coll, id: r.id });
        const rank = Repo.BIN_COLLS.indexOf(coll);
        if (!e.label || rank < Repo.BIN_COLLS.indexOf(e.main)) { e.main = coll; e.label = r.deleteLabel || r.name || r.category || r.id; }
        if ((r.deletedAt || '') > e.deletedAt) e.deletedAt = r.deletedAt;
        groups.set(g, e);
      }
    }
    return [...groups.values()].sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
  }
  async restoreDeleted(group) {
    const bin = await this.recycleBin(); const e = bin.find((x) => x.group === group); must(e, 'Nothing to restore');
    const ops = [];
    for (const it of e.items.filter((x) => x.coll === 'sale_receipts')) { // a payment can't come back without its bill
      const r = await this.get('sale_receipts', it.id); const sale = r && (await this.get('sales', r.saleId));
      must(sale && (!sale.deleted || e.items.some((x) => x.coll === 'sales' && x.id === sale.id)), 'Restore the bill first — this payment belongs to a deleted bill');
    }
    const inGroup = (coll, id) => e.items.some((x) => x.coll === coll && x.id === id);
    for (const it of e.items.filter((x) => x.coll === 'stock_moves')) { // stock entries need their item
      const m = await this.get('stock_moves', it.id); const item = m && (await this.get('stock_items', m.itemId));
      must(item && (!item.deleted || inGroup('stock_items', item.id)), 'Restore the stock item first — this entry belongs to a deleted item');
    }
    for (const it of e.items.filter((x) => x.coll === 'expenses_factory')) { // supplier payments need their purchase
      const x = await this.get('expenses_factory', it.id);
      if (!x?.linkedPurchaseId) continue;
      const m = await this.get('stock_moves', x.linkedPurchaseId);
      must(m && (!m.deleted || inGroup('stock_moves', m.id)), 'Restore the purchase first — this supplier payment belongs to a deleted purchase');
    }
    for (const it of e.items) {
      const r = await this.get(it.coll, it.id); if (!r) continue;
      const { deletedAt, deleteGroup, deleteReason, deleteLabel, ...rest } = r;
      ops.push({ coll: it.coll, record: { ...rest, deleted: false } });
    }
    ops.push(this._audit('restore', e.main, e.items[0].id, { group, count: e.items.length }));
    await this._commit(ops);
    return e.items.length;
  }
  async deleteForever(group) {
    const bin = await this.recycleBin(); const e = bin.find((x) => x.group === group); must(e, 'Not in the recycle bin');
    await this.store.removeForever(this.ns, e.items);
    await this._commit([this._audit('delete.forever', e.main, e.items[0].id, { group, count: e.items.length, label: e.label })]);
    return e.items.length;
  }

  // ---------------- customisable lists (add / edit / rename / delete) ----------------
  /**
   * kind: 'categories' | 'departments' | 'units' | 'statuses' | 'fcats' | 'pcats'
   * Items: categories {name, department}; statuses {code, label, value}; others plain strings.
   */
  static LIST_KEYS = { categories: 'categories', departments: 'departments', units: 'units', statuses: 'attendanceStatuses', fcats: 'factoryExpenseCategories', pcats: 'personalExpenseCategories', products: 'saleItems', stockcats: 'stockCategories' };
  static keyOf(kind, item) { return kind === 'categories' ? item.name : kind === 'statuses' ? item.code : item; }

  /** How many saved records use an item (shown before renaming/deleting). */
  async listUsage(kind, key) {
    const has = (arr, fn) => arr.filter(fn).length;
    if (kind === 'categories') return { workers: has(await this.all('workers'), (w) => (w.rates || []).some((r) => r.category === key)), entries: has(await this.all('production'), (p) => p.category === key) };
    if (kind === 'departments') return { workers: has(await this.all('workers'), (w) => w.department === key), entries: has(await this.all('production'), (p) => p.department === key) };
    if (kind === 'units') return { workers: has(await this.all('workers'), (w) => (w.rates || []).some((r) => r.unit === key)), entries: has(await this.all('production'), (p) => p.unit === key) };
    if (kind === 'statuses') return { workers: 0, entries: has(await this.all('attendance'), (a) => a.status === key) };
    if (kind === 'fcats') return { workers: 0, entries: has(await this.all('expenses_factory'), (e) => e.category === key) };
    if (kind === 'pcats') return { workers: 0, entries: has(await this.all('expenses_personal'), (e) => e.category === key) };
    if (kind === 'products') return { workers: 0, entries: has(await this.all('sales'), (x) => (x.items || []).some((i) => i.name === key)) };
    if (kind === 'stockcats') return { workers: 0, entries: has(await this.all('stock_items'), (x) => x.category === key) };
    throw new ValidationError('Unknown list');
  }

  /** Add (oldKey = null) or edit/rename an item. Renames flow to workers' rates and, if asked, to past entries. */
  async saveListItem(kind, oldKey, item, { updatePast = true } = {}) {
    const sKey = Repo.LIST_KEYS[kind]; must(sKey, 'Unknown list');
    const s = await this.settings();
    const list = clone(s[sKey]);
    const norm = (x) => String(x || '').trim().replace(/\s+/g, ' ');
    if (kind === 'categories') item = { name: norm(item.name), department: norm(item.department) };
    else if (kind === 'statuses') item = { code: norm(item.code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4), label: norm(item.label), value: Math.max(0, Math.min(1, Number(item.value) || 0)) };
    else item = norm(item);
    const newKey = Repo.keyOf(kind, item);
    must(newKey, kind === 'statuses' ? 'Enter a short code (e.g. OT)' : 'Name cannot be empty');
    must(String(newKey).length <= 40, 'Keep the name under 40 characters');
    if (kind === 'statuses') must(item.label, 'Enter a label');
    const idx = oldKey === null ? -1 : list.findIndex((x) => Repo.keyOf(kind, x) === oldKey);
    must(oldKey === null || idx >= 0, 'Item not found — it may have been changed already');
    const clash = list.findIndex((x) => String(Repo.keyOf(kind, x)).toLowerCase() === String(newKey).toLowerCase());
    must(clash < 0 || clash === idx, `“${newKey}” already exists`);
    if (kind === 'fcats') must(oldKey !== LABOUR_CATEGORY, 'The Labour / Worker Payment category is used by automatic payment entries and cannot be renamed');
    if (kind === 'statuses' && idx >= 0 && list[idx].builtin) { must(newKey === oldKey, 'Built-in status codes (P, A, H, L, WO) cannot change — you can edit the label and day value'); item.builtin = true; }
    if (idx < 0) list.push(item); else list[idx] = item;
    const renamed = oldKey !== null && oldKey !== newKey;
    const next = { ...s, [sKey]: list, id: 'main' };
    if (kind === 'departments' && renamed) next.categories = next.categories.map((c) => (c.department === oldKey ? { ...c, department: newKey } : c));
    const ops = [{ coll: 'settings', record: next }];
    let changedPast = 0;
    if (renamed) {
      if (kind === 'categories' || kind === 'units' || kind === 'departments') {
        for (const w of await this.all('workers')) {
          let touched = false;
          const rates = (w.rates || []).map((r) => {
            if (kind === 'categories' && r.category === oldKey) { touched = true; return { ...r, category: newKey }; }
            if (kind === 'units' && r.unit === oldKey) { touched = true; return { ...r, unit: newKey }; }
            return r;
          });
          const dept = kind === 'departments' && w.department === oldKey ? newKey : w.department;
          if (touched || dept !== w.department) ops.push({ coll: 'workers', record: { ...w, rates, department: dept } });
        }
      }
      if (updatePast && kind === 'products') {
        for (const r of await this.all('sales', { includeDeleted: true })) {
          if ((r.items || []).some((i) => i.name === oldKey)) { ops.push({ coll: 'sales', record: { ...r, items: r.items.map((i) => (i.name === oldKey ? { ...i, name: newKey } : i)) } }); changedPast++; }
        }
      } else if (updatePast) {
        const field = { categories: ['production', 'category'], departments: ['production', 'department'], units: ['production', 'unit'], statuses: ['attendance', 'status'], fcats: ['expenses_factory', 'category'], pcats: ['expenses_personal', 'category'], stockcats: ['stock_items', 'category'] }[kind];
        for (const r of await this.all(field[0], { includeDeleted: true })) {
          if (r[field[1]] === oldKey) { ops.push({ coll: field[0], record: { ...r, [field[1]]: newKey } }); changedPast++; }
        }
      }
    }
    ops.push(this._audit(oldKey === null ? 'list.add' : renamed ? 'list.rename' : 'list.edit', 'settings', 'main', { list: kind, from: oldKey, to: newKey, updatePast: renamed && updatePast, changedPast }));
    await this._commit(ops);
    return { item, renamed, changedPast };
  }

  /** Save a new order for a pick-list. `keys` must be exactly the list's current items, in the new order. */
  async reorderList(kind, keys) {
    const sKey = Repo.LIST_KEYS[kind]; must(sKey, 'Unknown list');
    const s = await this.settings();
    const list = s[sKey];
    const byKey = new Map(list.map((x) => [String(Repo.keyOf(kind, x)), x]));
    must(Array.isArray(keys) && keys.length === list.length && new Set(keys.map(String)).size === keys.length && keys.every((k) => byKey.has(String(k))),
      'The list was changed on another screen or device — open it again and retry');
    const next = keys.map((k) => byKey.get(String(k)));
    if (next.every((x, i) => x === list[i])) return { changed: false };
    await this._commit([{ coll: 'settings', record: { ...s, [sKey]: next, id: 'main' } }, this._audit('list.reorder', 'settings', 'main', { list: kind })]);
    return { changed: true };
  }

  /** Remove an item from a pick-list. Past entries keep their text; built-ins that the app relies on are protected. */
  async removeListItem(kind, key) {
    const sKey = Repo.LIST_KEYS[kind]; must(sKey, 'Unknown list');
    const s = await this.settings();
    const list = s[sKey];
    const item = list.find((x) => Repo.keyOf(kind, x) === key);
    must(item, 'Item not found');
    if (kind === 'fcats') must(key !== LABOUR_CATEGORY, 'The Labour / Worker Payment category is needed for automatic payment entries');
    if (kind === 'statuses') must(!item.builtin, 'Built-in attendance statuses cannot be deleted');
    must(list.length > 1, 'Keep at least one item in this list');
    const next = { ...s, [sKey]: list.filter((x) => Repo.keyOf(kind, x) !== key), id: 'main' };
    await this._commit([{ coll: 'settings', record: next }, this._audit('list.remove', 'settings', 'main', { list: kind, item: key })]);
    return true;
  }

  async setOpeningCash(date, amountPaise) {
    must(isDate(date), 'Valid date required');
    must(Number.isInteger(amountPaise) && amountPaise >= 0, 'Opening balance must be 0 or more');
    return this.saveSettings({ openingCash: { date, amountPaise } });
  }
}

export const today = () => isoDate();
