// Device sync (PC ↔ phone ↔ tablet) — free, private, no server of our own.
//
// How it works
// • Two places can hold the cloud copy:
//   – "Sign in with Google" (recommended): Firebase (Google) under the signed-in account, see gcloud.js;
//   – GitHub: ONE secret Gist in the owner's OWN GitHub account, reached with a "gist"-only key.
// • Everything in the cloud is encrypted on the device (AES-256-GCM, key from the owner's sync password via
//   PBKDF2-SHA256). Google, GitHub, or anyone who finds the data sees only scrambled text.
// • Merging is record-by-record: the most recently changed version of each record wins, deletions travel
//   as "deleted" flags, and permanently deleted records travel as tombstones. Two devices adding entries
//   at the same time both keep their entries — nothing is overwritten wholesale.
// • A different owner = a different GitHub account, gist and password → their data can never mix.
import { b64, unb64, randomBytes, PBKDF2_ITERATIONS } from './secure.js';
import { COLLECTIONS } from './db.js';
import { GoogleCloudProvider, CloudError } from './gcloud.js';

export const API = 'https://api.github.com';
export const GIST_DESC = 'Factory Manager Pro — encrypted sync (do not edit)';
const META_FILE = 'fmp-sync-meta.json';
const DATA_PREFIX = 'fmp-data-';
const CHUNK = 600000; // characters per gist file — keeps every file far below GitHub's 1 MB inline limit
const CHECK_TEXT = 'factory-manager-pro-sync-v1';
const subtle = () => globalThis.crypto.subtle;
const te = new TextEncoder(); const td = new TextDecoder();

export class SyncError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

// ---------------------------------------------------------------- crypto + compression
async function deriveKey(password, saltB64, iterations = PBKDF2_ITERATIONS) {
  const base = await subtle().importKey('raw', te.encode(String(password)), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB64), iterations }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
const exportKey = async (k) => b64(new Uint8Array(await subtle().exportKey('raw', k)));
const importKey = (raw) => subtle().importKey('raw', unb64(raw), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
async function gz(bytes, mode) {
  if (typeof CompressionStream === 'undefined') return bytes; // very old browsers: store uncompressed (flag in header)
  const s = new Blob([bytes]).stream().pipeThrough(mode === 'c' ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function seal(key, obj) {
  const raw = te.encode(JSON.stringify(obj));
  const packed = await gz(raw, 'c'); const zipped = packed !== raw;
  const iv = randomBytes(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, packed));
  return `${zipped ? 'z1' : 'p1'}.${b64(iv)}.${b64(ct)}`;
}
async function open(key, text) {
  const [h, ivB, ctB] = String(text).split('.');
  if (!ctB) throw new SyncError('Cloud copy is damaged', 'damaged');
  let pt;
  try { pt = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(ivB) }, key, unb64(ctB))); } catch { throw new SyncError('Wrong sync password — use the same password you chose on your first device', 'password'); }
  return JSON.parse(td.decode(h === 'z1' ? await gz(pt, 'd') : pt));
}
async function sha(text) { return b64(new Uint8Array(await subtle().digest('SHA-256', te.encode(text)))).slice(0, 24); }

// ---------------------------------------------------------------- GitHub
async function gh(cfg, path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, { method, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined });
  } catch { throw new SyncError('No internet — will sync when you are back online', 'offline'); }
  if (res.status === 401) throw new SyncError('The GitHub key is wrong or has expired — create a new key and connect again', 'auth');
  if (res.status === 403 || res.status === 429) {
    const left = res.headers.get('x-ratelimit-remaining');
    throw new SyncError(left === '0' ? 'GitHub is busy (rate limit) — will retry in a few minutes' : 'This GitHub key has no “gist” permission — create the key again with “gist” ticked', left === '0' ? 'rate' : 'scope');
  }
  if (res.status === 404) throw new SyncError('Cloud copy not found (it may have been deleted on GitHub)', 'missing');
  if (!res.ok) throw new SyncError(`GitHub error ${res.status} — will retry`, 'http');
  return res.status === 204 ? null : res.json();
}
const ownedSyncGists = (list) => (list || []).filter((g) => g.description === GIST_DESC && g.files?.[META_FILE]);
async function findGist(cfg) {
  for (let page = 1; page <= 10; page++) {
    const list = await gh(cfg, `/gists?per_page=100&page=${page}`);
    const mine = ownedSyncGists(list).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    if (mine.length) return mine[0];
    if (!list || list.length < 100) return null;
  }
  return null;
}
async function fileText(f) {
  if (!f) return '';
  if (!f.truncated && typeof f.content === 'string') return f.content;
  throw new SyncError('Cloud copy file is too large to read — contact support', 'size');
}

// ---------------------------------------------------------------- device label
export function deviceLabel(ua = globalThis.navigator?.userAgent || '') {
  const os = /android/i.test(ua) ? 'Android' : /iphone|ipad|ipod/i.test(ua) ? 'iPhone/iPad' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'Device';
  const kind = /mobi|iphone|android/i.test(ua) ? 'phone' : /ipad|tablet/i.test(ua) ? 'tablet' : 'PC';
  return `${os} ${kind}`;
}

// ---------------------------------------------------------------- GitHub storage provider
class GitHubProvider {
  constructor(cfg) { this.cfg = cfg; this.kind = 'github'; this.gist = null; }
  async whoAmI() { const u = await gh(this.cfg, '/user'); return { login: u?.login || '' }; }
  async readMeta() {
    if (!this.cfg.gistId) { const g = await findGist(this.cfg); if (!g) return null; this.cfg.gistId = g.id; }
    this.gist = await gh(this.cfg, `/gists/${this.cfg.gistId}`);
    if (!this.gist.files?.[META_FILE]) return null;
    return { meta: JSON.parse(await fileText(this.gist.files[META_FILE])), version: 'gist' };
  }
  _parts() { return Object.keys(this.gist?.files || {}).filter((n) => n.startsWith(DATA_PREFIX)).sort((a, b) => parseInt(a.slice(DATA_PREFIX.length), 10) - parseInt(b.slice(DATA_PREFIX.length), 10)); }
  async readData() { return (await Promise.all(this._parts().map((n) => fileText(this.gist.files[n])))).join(''); }
  async write(meta, text) {
    const files = {}; const n = Math.max(1, Math.ceil(text.length / CHUNK));
    for (let i = 0; i < n; i++) files[`${DATA_PREFIX}${i}.txt`] = { content: text.slice(i * CHUNK, (i + 1) * CHUNK) };
    for (const old of this._parts()) if (!files[old]) files[old] = null;
    files[META_FILE] = { content: JSON.stringify(meta) };
    if (!this.cfg.gistId) { const g = await gh(this.cfg, '/gists', { method: 'POST', body: { description: GIST_DESC, public: false, files } }); this.cfg.gistId = g.id; return; }
    await gh(this.cfg, `/gists/${this.cfg.gistId}`, { method: 'PATCH', body: { files } });
  }
}

// ---------------------------------------------------------------- engine
const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Which automatic backups to keep: every day of the last 7 days + the newest of each of the last 8 weeks. */
export function backupsToKeep(ids, today = isoDay()) {
  const t = Date.parse(today); const keep = new Set(); const weeks = new Map();
  for (const id of [...ids].sort().reverse()) {
    const age = Math.round((t - Date.parse(id)) / 86400000);
    if (age < 7) { keep.add(id); continue; }
    const wk = Math.floor(age / 7);
    if (wk <= 8 && !weeks.has(wk)) { weeks.set(wk, id); keep.add(id); }
  }
  return keep;
}

export class Sync {
  constructor(store, ns) { this.store = store; this.ns = ns; this.running = null; this.listeners = new Set(); this.state = { status: 'off' }; }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _set(patch) { this.state = { ...this.state, ...patch }; for (const fn of this.listeners) { try { fn(this.state); } catch (e) { console.error(e); } } }

  async config() { return this.store.getMeta('sync', null); }
  async enabled() { const c = await this.config(); return Boolean(c && (c.provider === 'google' || c.gistId)); }
  _provider(cfg) { return cfg.provider === 'google' ? new GoogleCloudProvider(this.store) : new GitHubProvider({ token: cfg.token, gistId: cfg.gistId }); }

  /** Shared by both providers: find the owner's cloud copy (check the password) or start a new one. */
  async _attach(provider, password) {
    password = String(password || '');
    if (password.length < 6) throw new SyncError('Sync password must be at least 6 characters', 'format');
    const who = await provider.whoAmI();
    const found = await provider.readMeta();
    let key; let meta;
    if (found) {
      meta = found.meta;
      key = await deriveKey(password, meta.salt, meta.iterations);
      if ((await open(key, meta.check)) !== CHECK_TEXT) throw new SyncError('Wrong sync password — use the same password you chose on your first device', 'password');
    } else {
      const salt = b64(randomBytes(16));
      key = await deriveKey(password, salt);
      meta = { app: 'factory-manager-pro', v: 1, syncId: b64(randomBytes(12)), salt, iterations: PBKDF2_ITERATIONS, check: await seal(key, CHECK_TEXT), createdAt: new Date().toISOString() };
      await provider.write({ ...meta, fp: '', records: 0 }, await seal(key, { v: 1, records: [], tomb: {} }), null, null);
    }
    return { who, key, meta };
  }

  /** GitHub: connect with a "gist" key + sync password. */
  async connect({ token, password, deviceName }) {
    token = String(token || '').trim();
    if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(token)) throw new SyncError('That does not look like a GitHub key (it starts with ghp_ or github_pat_)', 'format');
    const p = new GitHubProvider({ token });
    const { who, key, meta } = await this._attach(p, password);
    await this.store.setMeta('sync', { provider: 'github', gistId: p.cfg.gistId, token, key: await exportKey(key), login: who.login, syncId: meta.syncId, device: deviceName || deviceLabel(), connectedAt: new Date().toISOString() });
    this._set({ status: 'idle', login: who.login, error: '' });
    return this.syncNow({ reason: 'connect' });
  }

  /** Google: after "Sign in with Google", choose / enter the sync password. */
  async connectGoogle({ password, deviceName }) {
    const p = new GoogleCloudProvider(this.store);
    const { who, key, meta } = await this._attach(p, password);
    await this.store.setMeta('sync', { provider: 'google', key: await exportKey(key), login: who.login, syncId: meta.syncId, device: deviceName || deviceLabel(), connectedAt: new Date().toISOString() });
    this._set({ status: 'idle', login: who.login, error: '' });
    return this.syncNow({ reason: 'connect' });
  }

  async disconnect() { await this.store.setMeta('sync', null); await this.store.setMeta('syncLast', null); this._set({ status: 'off', error: '', lastSync: null }); }

  /** Pull → merge → push (only if something changed). Safe to call often; runs one at a time. */
  syncNow(opts = {}) {
    if (this.running) { this.again = true; return this.running; }
    this.running = this._run(opts).finally(() => { this.running = null; if (this.again) { this.again = false; this.syncNow(); } });
    return this.running;
  }

  async _snapshot() {
    const records = [];
    for (const coll of COLLECTIONS) for (const r of await this.store.getAll(this.ns, coll, { includeDeleted: true })) { const { ns, ...rest } = r; records.push([coll, rest]); }
    const tomb = (await this.store.getMeta('tombstones', {})) || {};
    return { records, tomb };
  }
  static fingerprint({ records, tomb }) {
    return sha(records.map(([c, r]) => `${c}/${r.id}@${r.updatedAt || ''}#${r.rev || 0}`).sort().join('|') + '||' + Object.keys(tomb).sort().join('|'));
  }

  async _run({ reason = 'auto' } = {}) {
    const cfg = await this.config();
    if (!cfg || !(cfg.provider === 'google' || cfg.gistId)) { this._set({ status: 'off' }); return { ok: false, off: true }; }
    if (globalThis.navigator && navigator.onLine === false) { this._set({ status: 'offline', error: 'Offline — will sync when back online' }); return { ok: false, offline: true }; }
    this._set({ status: 'syncing', reason });
    try {
      let out;
      for (let attempt = 1; ; attempt++) {
        try { out = await this._once(cfg); break; } catch (e) { if (e.code === 'conflict' && attempt < 4) { await new Promise((r) => setTimeout(r, 300 * attempt)); continue; } throw e; }
      }
      this._set({ status: 'ok', error: '', code: '', lastSync: out.at, pulled: out.pulled, pushed: out.pushed, lastDevice: out.lastDevice });
      return { ok: true, pulled: out.pulled, pushed: out.pushed };
    } catch (e) {
      const err = e instanceof SyncError ? e : e instanceof CloudError ? new SyncError(e.message, e.code) : new SyncError(e.message || String(e), 'error');
      this._set({ status: err.code === 'offline' ? 'offline' : 'error', error: err.message, code: err.code });
      if (reason === 'connect' || reason === 'manual') throw err;
      return { ok: false, error: err.message, code: err.code };
    }
  }

  async _once(cfg) {
    const key = await importKey(cfg.key);
    const provider = this._provider(cfg);
    const found = await provider.readMeta();
    if (!found) throw new SyncError('Cloud copy not found (it may have been deleted) — connect this device again', 'missing');
    const { meta, version } = found;
    if (meta.syncId !== cfg.syncId) throw new SyncError('The cloud copy was replaced from another device — connect this device again', 'replaced');
    const last = (await this.store.getMeta('syncLast', null)) || {};
    // 1) bring in what other devices saved (skipped when the cloud has not changed since our last sync)
    let remote = null; let pulled = 0;
    if (!meta.fp || meta.fp !== last.remoteFp) {
      const joined = await provider.readData(meta);
      remote = joined ? await open(key, joined) : { records: [], tomb: {} };
      const res = await this.store.mergeRemote(this.ns, remote.records || [], remote.tomb || {});
      pulled = res.written + res.removed;
    }
    // 2) send this device's changes if the cloud copy is missing any
    const local = await this._snapshot();
    const fpLocal = await Sync.fingerprint(local);
    let pushed = false; let remoteFp = meta.fp;
    let text = null;
    if (fpLocal !== meta.fp) {
      text = await seal(key, { v: 1, at: new Date().toISOString(), device: cfg.device, records: local.records, tomb: local.tomb });
      await provider.write({ ...meta, fp: fpLocal, updatedAt: new Date().toISOString(), lastDevice: cfg.device, records: local.records.length }, text, version, meta);
      pushed = true; remoteFp = fpLocal;
    }
    const at = new Date().toISOString();
    // 3) one automatic, encrypted backup per day (Google only), keeping 7 daily + 8 weekly copies
    let backupAt = last.backupDay || '';
    if (provider.writeBackup && backupAt !== isoDay()) {
      try {
        const list = await provider.listBackups();
        if (!list.some((b) => b.id === isoDay())) {
          if (!text) text = await seal(key, { v: 1, at, device: cfg.device, records: local.records, tomb: local.tomb });
          await provider.writeBackup(isoDay(), text, { at, records: local.records.length, device: cfg.device });
          list.unshift({ id: isoDay() });
        }
        const keep = backupsToKeep(list.map((b) => b.id));
        for (const b of list) if (!keep.has(b.id)) await provider.deleteBackup(b);
        backupAt = isoDay();
      } catch (e) { if (e.code === 'auth' || e.code === 'offline') throw e; /* a failed backup never blocks sync; retried next time */ }
    }
    await this.store.setMeta('syncLast', { at, pulled, pushed, lastDevice: pushed ? cfg.device : (meta.lastDevice || ''), remoteFp, backupDay: backupAt });
    return { at, pulled, pushed, lastDevice: pushed ? cfg.device : (meta.lastDevice || '') };
  }

  // ---- automatic backups (Google)
  async listBackups() { const cfg = await this.config(); const p = cfg && this._provider(cfg); return p?.listBackups ? p.listBackups() : []; }
  async readBackup(b) {
    const cfg = await this.config(); const key = await importKey(cfg.key);
    return open(key, await this._provider(cfg).readBackup(b));
  }
  /** Puts this device back to the state of a backup. Entries added after it go to the Recycle bin (not lost). */
  async restoreBackup(b) {
    const snap = await this.readBackup(b);
    const res = await this.store.restoreSnapshot(this.ns, snap.records || [], { group: `restore_${b.id}_${Date.now()}`, label: `Added after the ${b.id} backup` });
    this.syncNow({ reason: 'restore' });
    return res;
  }
}
