// Domain operations. Every mutation: validate → build all affected records (incl. audit log)
// → ONE atomic LocalStore.commit (all records of an action saved together, or none).
import { uuid, nowIso, isoDate, receiptNo, clone } from './util.js';
import { lineTotalPaise, toMilli } from './money.js';
import { PAYMENT_MODES, LABOUR_CATEGORY, paymentSnapshot, activePay } from './calc.js';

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
});

export class ValidationError extends Error {}
const must = (cond, msg) => { if (!cond) throw new ValidationError(msg); };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const posInt = (n) => Number.isInteger(n) && n > 0;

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
    const existing = data.id ? workers.find((w) => w.id === data.id) : null;
    const code = (data.code || '').trim() || (existing?.code) || Repo.nextWorkerCode(workers);
    must(!workers.some((w) => w.code === code && w.id !== data.id), `Worker ID ${code} already exists`);
    const rec = {
      ...(existing || {}), id: existing?.id || uuid(), code,
      name: data.name.trim(), mobile: String(data.mobile || '').replace(/\D/g, '').slice(-10), address: data.address || '',
      joiningDate: data.joiningDate, department: data.department || '', rates, active: data.active !== false, notes: data.notes || '',
      rateHistory: [...(existing?.rateHistory || [])],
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

  async _paymentOps(pay, workers, extraAudit) {
    const production = await this.all('production');
    const payments = (await this.all('payments')).filter((p) => p.id !== pay.id);
    pay.snapshot = paymentSnapshot(pay, production, [...payments, pay]);
    const ops = [{ coll: 'payments', record: pay }];
    if (pay.type !== 'adjustment') {
      const expId = Repo.linkedExpenseId(pay.id);
      const prevExp = await this.get('expenses_factory', expId);
      const w = workers;
      ops.push({ coll: 'expenses_factory', record: {
        ...(prevExp || {}), id: expId, date: pay.date, category: LABOUR_CATEGORY, amountPaise: pay.amountPaise, mode: pay.mode,
        linkedPaymentId: pay.id, workerId: pay.workerId, workerName: w.name, vendor: w.name,
        notes: `${pay.type === 'advance' ? 'Advance' : 'Payment'} to ${w.name} (${w.code}) · ${pay.receiptNo}`,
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
    const pay = {
      id: txnId, txnId, receiptNo: receiptNo(d.date, txnId), workerId: w.id, workerCode: w.code, workerName: w.name, department: w.department,
      date: d.date, type, amountPaise: d.amountPaise, mode: type === 'adjustment' ? 'Adjustment' : d.mode,
      periodFrom: d.periodFrom || '', periodTo: d.periodTo || '', notes: d.notes || '', status: 'active', history: [],
      createdAt: nowIso(),
    };
    const ops = await this._paymentOps(pay, w, this._audit(`payment.${type}`, 'payments', txnId, { amountPaise: pay.amountPaise, mode: pay.mode, worker: w.code }));
    const res = await this._commit(ops);
    return res[0];
  }

  async editPayment(id, patch, reason) {
    must(String(reason || '').trim().length >= 3, 'An edit reason is required');
    const p = await this.get('payments', id); must(p && activePay(p), 'Payment not found or reversed');
    const w = await this.get('workers', p.workerId);
    const changes = {};
    for (const k of ['date', 'amountPaise', 'mode', 'notes', 'periodFrom', 'periodTo']) if (patch[k] !== undefined && patch[k] !== p[k]) changes[k] = { from: p[k], to: patch[k] };
    if (!Object.keys(changes).length) return p;
    const next = { ...p };
    for (const k of Object.keys(changes)) next[k] = patch[k];
    must(Number.isInteger(next.amountPaise) && (next.type === 'adjustment' ? next.amountPaise !== 0 : next.amountPaise > 0), 'Amount must be greater than 0');
    must(next.type === 'adjustment' || PAYMENT_MODES.includes(next.mode), 'Invalid mode');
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
    must(isDate(d.date), 'Valid date required');
    must(d.category && d.category !== LABOUR_CATEGORY, d.category === LABOUR_CATEGORY ? 'Record worker payments from the Payments screen so they are linked automatically' : 'Category required');
    must(posInt(d.amountPaise), 'Amount must be greater than 0');
    must(PAYMENT_MODES.includes(d.mode), 'Select a payment mode');
    const rec = { ...(prev || {}), id: prev?.id || uuid(), date: d.date, category: d.category, amountPaise: d.amountPaise, mode: d.mode, vendor: d.vendor || '', notes: d.notes || '', status: 'active' };
    return (await this._commit([{ coll: 'expenses_factory', record: rec }, this._audit(prev ? 'expense.update' : 'expense.create', 'expenses_factory', rec.id, { amountPaise: rec.amountPaise, category: rec.category })]))[0];
  }
  async voidFactoryExpense(id, reason) {
    const e = await this.get('expenses_factory', id); must(e, 'Expense not found');
    must(!e.linkedPaymentId, 'Reverse the worker payment instead — the linked expense follows automatically');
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
    return (await this._commit([{ coll: 'expenses_personal', record: { ...e, deleted: true } }, this._audit('personal.delete', 'expenses_personal', id)]))[0];
  }

  // ---------------- cashbook ----------------
  async addCashEntry(d) {
    must(['income', 'withdrawal', 'deposit', 'count'].includes(d.type), 'Invalid entry type');
    must(isDate(d.date), 'Valid date required');
    must(Number.isInteger(d.amountPaise) && (d.type === 'count' ? d.amountPaise >= 0 : d.amountPaise > 0), 'Amount must be greater than 0');
    if (d.type === 'income') must(PAYMENT_MODES.includes(d.mode), 'Select a mode');
    const rec = { id: uuid(), date: d.date, type: d.type, mode: d.type === 'income' ? d.mode : 'Cash', fromMode: d.fromMode || 'Bank Transfer', toMode: d.toMode || 'Bank Transfer',
      amountPaise: d.amountPaise, source: d.source || '', notes: d.notes || '', status: 'active' };
    return (await this._commit([{ coll: 'cashbook', record: rec }, this._audit(`cash.${d.type}`, 'cashbook', rec.id, { amountPaise: rec.amountPaise })]))[0];
  }
  async voidCashEntry(id, reason) {
    const c = await this.get('cashbook', id); must(c, 'Not found');
    must(String(reason || '').trim().length >= 3, 'A reason is required');
    return (await this._commit([{ coll: 'cashbook', record: { ...c, status: 'void', voidReason: reason } }, this._audit('cash.void', 'cashbook', id, { reason })]))[0];
  }
  // ---------------- customisable lists (add / edit / rename / delete) ----------------
  /**
   * kind: 'categories' | 'departments' | 'units' | 'statuses' | 'fcats' | 'pcats'
   * Items: categories {name, department}; statuses {code, label, value}; others plain strings.
   */
  static LIST_KEYS = { categories: 'categories', departments: 'departments', units: 'units', statuses: 'attendanceStatuses', fcats: 'factoryExpenseCategories', pcats: 'personalExpenseCategories' };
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
      if (updatePast) {
        const field = { categories: ['production', 'category'], departments: ['production', 'department'], units: ['production', 'unit'], statuses: ['attendance', 'status'], fcats: ['expenses_factory', 'category'], pcats: ['expenses_personal', 'category'] }[kind];
        for (const r of await this.all(field[0], { includeDeleted: true })) {
          if (r[field[1]] === oldKey) { ops.push({ coll: field[0], record: { ...r, [field[1]]: newKey } }); changedPast++; }
        }
      }
    }
    ops.push(this._audit(oldKey === null ? 'list.add' : renamed ? 'list.rename' : 'list.edit', 'settings', 'main', { list: kind, from: oldKey, to: newKey, updatePast: renamed && updatePast, changedPast }));
    await this._commit(ops);
    return { item, renamed, changedPast };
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
