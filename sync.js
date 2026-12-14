// Device sync (PC ↔ phone ↔ tablet) — free, private, no server of our own.
//
// How it works
// • Each owner keeps ONE secret GitHub Gist in their OWN GitHub account. The app reaches it with a key
//   (a GitHub token with only the "gist" permission) that the owner creates and pastes on each device.
//   Nothing is hard-coded in the app: no key, no account, no server.
// • Everything in the gist is encrypted on the device (AES-256-GCM, key from the owner's sync password via
//   PBKDF2-SHA256). GitHub, or anyone who finds the gist, sees only scrambled text.
// • Merging is record-by-record: the most recently changed version of each record wins, deletions travel
//   as "deleted" flags, and permanently deleted records travel as tombstones. Two devices adding entries
//   at the same time both keep their entries — nothing is overwritten wholesale.
// • A different owner = a different GitHub account, gist and password → their data can never mix.
import { b64, unb64, randomBytes, PBKDF2_ITERATIONS } from './secure.js';
import { COLLECTIONS } from './db.js';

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

// ---------------------------------------------------------------- engine
export class Sync {
  constructor(store, ns) { this.store = store; this.ns = ns; this.running = null; this.listeners = new Set(); this.state = { status: 'off' }; }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _set(patch) { this.state = { ...this.state, ...patch }; for (const fn of this.listeners) { try { fn(this.state); } catch (e) { console.error(e); } } }

  async config() { return this.store.getMeta('sync', null); }
  async enabled() { return Boolean((await this.config())?.gistId); }

  /** Connect this device. Finds the owner's existing cloud copy (and checks the password) or creates a new one. */
  async connect({ token, password, deviceName }) {
    token = String(token || '').trim(); password = String(password || '');
    if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(token)) throw new SyncError('That does not look like a GitHub key (it starts with ghp_ or github_pat_)', 'format');
    if (password.length < 6) throw new SyncError('Sync password must be at least 6 characters', 'format');
    const cfg = { token };
    const user = await gh(cfg, '/user');
    let gist = await findGist(cfg);
    let key; let meta;
    if (gist) {
      gist = await gh(cfg, `/gists/${gist.id}`);
      meta = JSON.parse(await fileText(gist.files[META_FILE]));
      key = await deriveKey(password, meta.salt, meta.iterations);
      if ((await open(key, meta.check)) !== CHECK_TEXT) throw new SyncError('Wrong sync password — use the same password you chose on your first device', 'password');
    } else {
      const salt = b64(randomBytes(16));
      key = await deriveKey(password, salt);
      meta = { app: 'factory-manager-pro', v: 1, syncId: b64(randomBytes(12)), salt, iterations: PBKDF2_ITERATIONS, check: await seal(key, CHECK_TEXT), createdAt: new Date().toISOString() };
      gist = await gh(cfg, '/gists', { method: 'POST', body: { description: GIST_DESC, public: false, files: { [META_FILE]: { content: JSON.stringify(meta) }, [`${DATA_PREFIX}0.txt`]: { content: await seal(key, { v: 1, records: [], tomb: {} }) } } } });
    }
    await this.store.setMeta('sync', { gistId: gist.id, token, key: await exportKey(key), login: user?.login || '', syncId: meta.syncId, device: deviceName || deviceLabel(), connectedAt: new Date().toISOString() });
    this._set({ status: 'idle', login: user?.login || '' });
    return this.syncNow({ reason: 'connect' });
  }

  async disconnect() { await this.store.setMeta('sync', null); this._set({ status: 'off', error: '', lastSync: null }); }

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
    if (!cfg?.gistId) { this._set({ status: 'off' }); return { ok: false, off: true }; }
    if (globalThis.navigator && navigator.onLine === false) { this._set({ status: 'offline', error: 'Offline — will sync when back online' }); return { ok: false, offline: true }; }
    this._set({ status: 'syncing', reason });
    try {
      const key = await importKey(cfg.key);
      const gist = await gh(cfg, `/gists/${cfg.gistId}`);
      const meta = JSON.parse(await fileText(gist.files[META_FILE]));
      if (meta.syncId !== cfg.syncId) throw new SyncError('The cloud copy was replaced from another device — connect this device again', 'replaced');
      const parts = Object.keys(gist.files).filter((n) => n.startsWith(DATA_PREFIX)).sort((a, b) => parseInt(a.slice(DATA_PREFIX.length), 10) - parseInt(b.slice(DATA_PREFIX.length), 10));
      let remote = { records: [], tomb: {} };
      const joined = (await Promise.all(parts.map((n) => fileText(gist.files[n])))).join('');
      if (joined) remote = await open(key, joined);
      // 1) merge remote into this device
      const res = await this.store.mergeRemote(this.ns, remote.records || [], remote.tomb || {});
      // 2) push if the cloud copy is missing anything this device has
      const local = await this._snapshot();
      const fpLocal = await Sync.fingerprint(local);
      const fpRemote = await Sync.fingerprint({ records: remote.records || [], tomb: remote.tomb || {} });
      let pushed = false;
      if (fpLocal !== fpRemote) {
        const text = await seal(key, { v: 1, at: new Date().toISOString(), device: cfg.device, records: local.records, tomb: local.tomb });
        const files = {};
        const n = Math.max(1, Math.ceil(text.length / CHUNK));
        for (let i = 0; i < n; i++) files[`${DATA_PREFIX}${i}.txt`] = { content: text.slice(i * CHUNK, (i + 1) * CHUNK) };
        for (const old of parts) if (!files[old]) files[old] = null; // remove leftover chunks
        files[META_FILE] = { content: JSON.stringify({ ...meta, updatedAt: new Date().toISOString(), lastDevice: cfg.device, records: local.records.length }) };
        await gh(cfg, `/gists/${cfg.gistId}`, { method: 'PATCH', body: { files } });
        pushed = true;
      }
      const at = new Date().toISOString();
      await this.store.setMeta('syncLast', { at, pulled: res.written + res.removed, pushed, lastDevice: meta.lastDevice || '' });
      this._set({ status: 'ok', error: '', lastSync: at, pulled: res.written + res.removed, pushed, lastDevice: meta.lastDevice || '' });
      return { ok: true, pulled: res.written + res.removed, pushed };
    } catch (e) {
      const err = e instanceof SyncError ? e : new SyncError(e.message || String(e), 'error');
      this._set({ status: err.code === 'offline' ? 'offline' : 'error', error: err.message, code: err.code });
      if (reason === 'connect' || reason === 'manual') throw err;
      return { ok: false, error: err.message, code: err.code };
    }
  }
}
