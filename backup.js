// JSON backup export + merge-restore, and CSV helpers.
import { COLLECTIONS } from './db.js';
import { nowIso } from './util.js';

export const BACKUP_FORMAT = 'factory-manager-pro-backup';
export const BACKUP_VERSION = 1;

export async function exportBackup(store, ns, { includePhotos = true } = {}) {
  const collections = {};
  for (const c of COLLECTIONS) collections[c] = await store.getAll(ns, c, { includeDeleted: true });
  const blobs = includePhotos ? await store.allBlobs(ns) : [];
  return {
    format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: nowIso(), sourceNamespace: ns,
    counts: Object.fromEntries(COLLECTIONS.map((c) => [c, collections[c].length])),
    collections, blobs: blobs.map((b) => ({ id: b.id, data: b.data })),
  };
}

export function validateBackup(obj) {
  if (!obj || obj.format !== BACKUP_FORMAT) throw new Error('Not a Factory Manager Pro backup file');
  if (obj.version > BACKUP_VERSION) throw new Error('Backup was made by a newer app version — update the app first');
  if (!obj.collections || typeof obj.collections !== 'object') throw new Error('Backup has no data');
  return true;
}

/** Merge: newer revisions win; nothing local is deleted. Safe to run repeatedly (idempotent). */
export async function restoreBackup(store, ns, obj) {
  validateBackup(obj);
  const items = [];
  for (const c of COLLECTIONS) for (const r of obj.collections[c] || []) items.push({ coll: c, record: r });
  const res = await store.importRecords(ns, items);
  let photos = 0;
  for (const b of obj.blobs || []) {
    if (!(await store.getBlob(ns, b.id))) { await store.putBlob(ns, b.id, b.data); photos++; }
  }
  return { ...res, photos };
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCSV = (headers, rows) => '﻿' + [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n');
