// IndexedDB persistence layer (on-device; optional encrypted device sync lives in sync.js).
// - `records`: every business record, keyed [ns, coll, id]
// - `blobs`  : compressed bill photos (kept out of the main records)
// - `meta`   : device id, last backup time, etc.
// The name differs from earlier test builds on the same site so old test data can never clash.
import { uuid, nowIso, clone } from './util.js';

export const DB_NAME = 'FactoryManagerPro_v2';
export const DB_VERSION = 1;
export const NS = 'local';
export const COLLECTIONS = ['workers', 'attendance', 'production', 'payments', 'expenses_factory', 'expenses_personal', 'cashbook', 'sales', 'sale_receipts', 'stock_items', 'stock_moves', 'audit_logs', 'settings'];

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const txDone = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Transaction aborted')); });

export class LocalStore {
  constructor(idbFactory = globalThis.indexedDB, name = DB_NAME) {
    this.idb = idbFactory; this.name = name; this.db = null; this.listeners = new Set();
  }

  async open() {
    if (this.db) return this;
    const r = this.idb.open(this.name, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('records')) {
        const s = db.createObjectStore('records', { keyPath: ['ns', 'coll', 'id'] });
        s.createIndex('ns_coll', ['ns', 'coll']);
      }
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: ['ns', 'id'] });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
    };
    this.db = await req(r);
    this.db.onversionchange = () => { this.db.close(); this.db = null; };
    return this;
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(evt) { for (const fn of this.listeners) { try { fn(evt); } catch (e) { console.error(e); } } }

  // ---------- meta ----------
  async getMeta(k, dflt = null) {
    const v = await req(this.db.transaction('meta').objectStore('meta').get(k));
    return v ? v.v : dflt;
  }
  async setMeta(k, v) {
    const tx = this.db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ k, v }); await txDone(tx);
  }
  async deviceId() {
    let id = await this.getMeta('deviceId');
    if (!id) { id = uuid(); await this.setMeta('deviceId', id); }
    return id;
  }

  // ---------- reads ----------
  async getAll(ns, coll, { includeDeleted = false } = {}) {
    const all = await req(this.db.transaction('records').objectStore('records').index('ns_coll').getAll([ns, coll]));
    return includeDeleted ? all : all.filter((r) => !r.deleted);
  }
  async get(ns, coll, id) {
    return (await req(this.db.transaction('records').objectStore('records').get([ns, coll, id]))) || null;
  }
  async count(ns) {
    const keys = await req(this.db.transaction('records').objectStore('records').getAllKeys());
    return keys.filter((k) => k[0] === ns && k[1] !== 'audit_logs' && k[1] !== 'settings').length;
  }

  /**
   * Atomic write: every op lands in ONE IndexedDB transaction, so either all records of an
   * action (e.g. payment + its linked expense + audit entry) are saved, or none are.
   * ops: [{coll, record, expectRev?}]
   */
  async commit(ns, ops, { actor = '', deviceId = '' } = {}) {
    const tx = this.db.transaction(['records'], 'readwrite');
    const rs = tx.objectStore('records');
    const done = txDone(tx);
    done.catch(() => {});
    const out = [];
    const ts = nowIso();
    for (const op of ops) {
      if (!op.record?.id) { tx.abort(); throw new Error('record.id required'); }
      if (!COLLECTIONS.includes(op.coll)) { tx.abort(); throw new Error('Unknown collection ' + op.coll); }
      const prev = await req(rs.get([ns, op.coll, op.record.id]));
      if (op.expectRev !== undefined && (prev?.rev || 0) !== op.expectRev) {
        tx.abort();
        throw new Error('This entry was just changed in another tab or on your other device — close it, reopen it and try again');
      }
      const rec = {
        ...clone(op.record), ns, coll: op.coll,
        rev: (prev?.rev || 0) + 1,
        createdAt: prev?.createdAt || op.record.createdAt || ts,
        updatedAt: ts,
        updatedBy: actor || op.record.updatedBy || '',
        deviceId: deviceId || op.record.deviceId || '',
      };
      rs.put(rec);
      out.push(rec);
    }
    await done;
    this.emit({ type: 'commit', ns, colls: [...new Set(ops.map((o) => o.coll))] });
    return out;
  }

  /** Merge-restore from a backup: a record is written only if it is newer (rev, then updatedAt). */
  async importRecords(ns, items) {
    const tx = this.db.transaction(['records'], 'readwrite');
    const rs = tx.objectStore('records');
    const done = txDone(tx);
    let written = 0; let skipped = 0;
    for (const { coll, record } of items) {
      if (!COLLECTIONS.includes(coll) || !record?.id) { skipped++; continue; }
      const local = await req(rs.get([ns, coll, record.id]));
      const newer = !local || (record.rev || 0) > (local.rev || 0) ||
        ((record.rev || 0) === (local.rev || 0) && (record.updatedAt || '') > (local.updatedAt || ''));
      if (!newer) { skipped++; continue; }
      rs.put({ ...clone(record), ns, coll });
      written++;
    }
    await done;
    this.emit({ type: 'import', ns, colls: COLLECTIONS });
    return { written, skipped };
  }

  /**
   * Device sync merge. A remote record replaces the local one only if it was changed later
   * (updatedAt, then rev). Tombstones (records deleted forever on another device) remove local copies.
   * Returns counts; emits a 'sync' change only when something actually changed.
   */
  async mergeRemote(ns, records, remoteTomb = {}) {
    const localTomb = (await this.getMeta('tombstones', {})) || {};
    const tomb = { ...localTomb, ...remoteTomb };
    const tx = this.db.transaction(['records', 'blobs'], 'readwrite');
    const rs = tx.objectStore('records');
    const done = txDone(tx);
    let written = 0; let removed = 0; const colls = new Set();
    for (const k of Object.keys(remoteTomb)) {
      const i = k.indexOf('/'); const coll = k.slice(0, i); const id = k.slice(i + 1);
      if (await req(rs.get([ns, coll, id]))) { rs.delete([ns, coll, id]); if (coll === 'expenses_personal') tx.objectStore('blobs').delete([ns, `bill_${id}`]); removed++; colls.add(coll); }
    }
    for (const item of records) {
      const [coll, record] = Array.isArray(item) ? item : [item.coll, item.record];
      if (!COLLECTIONS.includes(coll) || !record?.id || tomb[`${coll}/${record.id}`]) continue;
      const local = await req(rs.get([ns, coll, record.id]));
      const newer = !local || (record.updatedAt || '') > (local.updatedAt || '') ||
        ((record.updatedAt || '') === (local.updatedAt || '') && (record.rev || 0) > (local.rev || 0));
      if (!newer) continue;
      rs.put({ ...clone(record), ns, coll }); written++; colls.add(coll);
    }
    await done;
    if (Object.keys(remoteTomb).some((k) => !localTomb[k])) await this.setMeta('tombstones', tomb);
    if (written || removed) this.emit({ type: 'sync', ns, colls: [...colls] });
    return { written, removed };
  }

  /**
   * Restore from an automatic backup: every record becomes exactly as it was in the backup (saved as the
   * newest version, so sync carries it to the other devices). Records created after the backup are NOT
   * destroyed — they go to the Recycle bin under one group, so they can be brought back.
   */
  async restoreSnapshot(ns, records, { group, label }) {
    const ts = nowIso();
    const snap = new Map(); for (const [coll, r] of records) if (COLLECTIONS.includes(coll) && r?.id) snap.set(`${coll}/${r.id}`, [coll, r]);
    const tx = this.db.transaction(['records'], 'readwrite');
    const rs = tx.objectStore('records'); const done = txDone(tx);
    let restored = 0; let binned = 0;
    for (const coll of COLLECTIONS) {
      if (coll === 'audit_logs') continue;
      const all = await req(rs.index('ns_coll').getAll([ns, coll]));
      for (const r of all) {
        if (snap.has(`${coll}/${r.id}`) || r.deleted || coll === 'settings') continue;
        rs.put({ ...r, deleted: true, deletedAt: ts, deleteGroup: group, deleteReason: 'Restore from backup', deleteLabel: label, rev: (r.rev || 0) + 1, updatedAt: ts }); binned++;
      }
    }
    for (const [coll, r] of snap.values()) {
      const local = await req(rs.get([ns, coll, r.id]));
      rs.put({ ...clone(r), ns, coll, rev: Math.max(local?.rev || 0, r.rev || 0) + 1, updatedAt: ts }); restored++;
    }
    await done;
    this.emit({ type: 'import', ns, colls: COLLECTIONS });
    return { restored, binned };
  }

  // ---------- blobs ----------
  async putBlob(ns, id, data) { const tx = this.db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').put({ ns, id, data }); await txDone(tx); }
  async getBlob(ns, id) { return (await req(this.db.transaction('blobs').objectStore('blobs').get([ns, id])))?.data || null; }
  async allBlobs(ns) { return (await req(this.db.transaction('blobs').objectStore('blobs').getAll())).filter((b) => b.ns === ns); }

  /** Permanently remove specific records (Recycle bin → Delete forever). items: [{coll, id}] */
  async removeForever(ns, items) {
    const tx = this.db.transaction(['records', 'blobs'], 'readwrite');
    const done = txDone(tx);
    for (const { coll, id } of items) {
      tx.objectStore('records').delete([ns, coll, id]);
      if (coll === 'expenses_personal') tx.objectStore('blobs').delete([ns, `bill_${id}`]);
    }
    await done;
    // remember permanent deletions so device sync removes them everywhere instead of bringing them back
    const tomb = (await this.getMeta('tombstones', {})) || {}; const at = nowIso();
    for (const { coll, id } of items) tomb[`${coll}/${id}`] = at;
    await this.setMeta('tombstones', tomb);
    this.emit({ type: 'commit', ns, colls: [...new Set(items.map((i) => i.coll))] });
  }

  /** Erase everything (used only by the "Erase all data" button after a typed confirmation). */
  async eraseAll(ns) {
    const tx = this.db.transaction(['records', 'blobs'], 'readwrite');
    const done = txDone(tx);
    for (const name of ['records', 'blobs']) {
      const st = tx.objectStore(name);
      for (const k of await req(st.getAllKeys())) if (k[0] === ns) st.delete(k);
    }
    await done;
    // erasing is for THIS device only: disconnect device sync so the cloud copy and other devices keep their data
    for (const k of ['sync', 'syncLast', 'tombstones']) await this.setMeta(k, null);
    this.emit({ type: 'erase', ns });
  }
}
