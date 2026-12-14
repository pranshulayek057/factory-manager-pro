// "Sign in with Google" sync storage — Firebase Authentication + Cloud Firestore through their plain
// REST APIs (no SDK, nothing extra to download).
//
// • Sign-in: the browser goes to Google's own sign-in page and comes back with a Google ID token,
//   which Firebase turns into a long-lived session (refresh token). After that the app gets fresh
//   access tokens silently, so sync keeps running in the background for months without new log-ins.
// • Storage: Firestore, under users/<your Firebase user id>/… — the project's security rules allow each
//   signed-in Google account to read and write ONLY its own folder. Everything stored there is already
//   encrypted on the device with the owner's sync password (see sync.js).
import { CLOUD } from './cloud-config.js';
import { b64, randomBytes } from './secure.js';

export class CloudError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

const ID_API = 'https://identitytoolkit.googleapis.com/v1';
const TOKEN_API = 'https://securetoken.googleapis.com/v1/token';
const FS_API = 'https://firestore.googleapis.com/v1';
const cfg = () => CLOUD;
export const cloudConfigured = () => Boolean(CLOUD.apiKey && CLOUD.projectId && CLOUD.googleClientId);

async function call(url, opts, what) {
  let res;
  try { res = await fetch(url, { cache: 'no-store', ...opts }); } catch { throw new CloudError('No internet — will sync when you are back online', 'offline'); }
  let body = null; const txt = await res.text(); try { body = txt ? JSON.parse(txt) : null; } catch { body = null; }
  if (!res.ok) {
    const msg = body?.error?.message || body?.error?.status || `HTTP ${res.status}`;
    if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND|INVALID_ID_TOKEN/.test(msg)) throw new CloudError('Google sign-in has expired — sign in again in Settings → Sync', 'auth');
    if (res.status === 401) throw new CloudError('Google sign-in has expired — sign in again in Settings → Sync', 'auth');
    if (res.status === 403) throw new CloudError('Not allowed to use this cloud space (check you signed in with the right Google account)', 'denied');
    if (res.status === 404) return { notFound: true };
    if (res.status === 409 || /FAILED_PRECONDITION|ABORTED/.test(msg)) throw new CloudError('Another device saved at the same moment — retrying', 'conflict');
    if (res.status === 429 || /RESOURCE_EXHAUSTED|QUOTA/.test(msg)) throw new CloudError('Cloud is busy — will retry in a few minutes', 'rate');
    throw new CloudError(`${what || 'Cloud'} error: ${msg}`, 'http');
  }
  return body || {};
}

// ---------------------------------------------------------------- Google sign-in (redirect)
export function appRedirectUri(loc = globalThis.location) {
  return `${loc.origin}${loc.pathname.replace(/index\.html$/, '')}`;
}
/** Leaves the app for Google's sign-in page; comes back to the app with the result. */
export function startGoogleSignIn() {
  if (!cloudConfigured()) throw new CloudError('Google sync is not set up for this website', 'config');
  const state = b64(randomBytes(16)).replace(/[^A-Za-z0-9]/g, '');
  const nonce = b64(randomBytes(16)).replace(/[^A-Za-z0-9]/g, '');
  try { sessionStorage.setItem('fmp.gstate', JSON.stringify({ state, nonce, at: Date.now() })); localStorage.setItem('fmp.gstate', JSON.stringify({ state, nonce, at: Date.now() })); } catch { /* */ }
  const p = new URLSearchParams({ client_id: cfg().googleClientId, redirect_uri: appRedirectUri(), response_type: 'id_token', scope: 'openid email profile', nonce, state, prompt: 'select_account' });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${p}`);
}
/** True when the page was opened by Google's sign-in redirect. */
export const isSignInReturn = (hash = globalThis.location?.hash || '') => /(^#|&)(id_token|error)=/.test(hash);

/** Called once at start-up: finishes a Google sign-in redirect. Returns {email} or null. */
export async function finishGoogleSignIn(store, hash = location.hash) {
  if (!isSignInReturn(hash)) return null;
  const q = new URLSearchParams(hash.slice(1));
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem('fmp.gstate') || localStorage.getItem('fmp.gstate') || 'null'); } catch { /* */ }
  try { sessionStorage.removeItem('fmp.gstate'); localStorage.removeItem('fmp.gstate'); } catch { /* */ }
  if (q.get('error')) throw new CloudError(q.get('error') === 'access_denied' ? 'Google sign-in was cancelled' : `Google sign-in failed: ${q.get('error')}`, 'cancelled');
  if (!saved || saved.state !== q.get('state') || Date.now() - saved.at > 30 * 60000) throw new CloudError('Sign-in link expired — please tap “Sign in with Google” again', 'state');
  const idToken = q.get('id_token');
  const r = await call(`${ID_API}/accounts:signInWithIdp?key=${encodeURIComponent(cfg().apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postBody: `id_token=${idToken}&providerId=google.com`, requestUri: appRedirectUri(), returnSecureToken: true, returnIdpCredential: true }),
  }, 'Sign-in');
  if (!r.localId || !r.refreshToken) throw new CloudError('Google sign-in did not complete', 'auth');
  const auth = { uid: r.localId, email: r.email || '', name: r.displayName || r.fullName || '', refreshToken: r.refreshToken, idToken: r.idToken, exp: Date.now() + (Number(r.expiresIn) || 3600) * 1000 };
  await store.setMeta('cloudAuth', auth);
  return { email: auth.email, name: auth.name };
}
export async function signedInAs(store) { const a = await store.getMeta('cloudAuth', null); return a ? { email: a.email, name: a.name, uid: a.uid } : null; }
export async function googleSignOut(store) { await store.setMeta('cloudAuth', null); }

// ---------------------------------------------------------------- session (silent token refresh)
class Session {
  constructor(store) { this.store = store; this.refreshing = null; }
  async auth() { const a = await this.store.getMeta('cloudAuth', null); if (!a?.refreshToken) throw new CloudError('Sign in with Google first (Settings → Sync)', 'auth'); return a; }
  async token() {
    const a = await this.auth();
    if (a.idToken && a.exp - Date.now() > 5 * 60000) return a;
    if (!this.refreshing) {
      this.refreshing = (async () => {
        const r = await call(`${TOKEN_API}?key=${encodeURIComponent(cfg().apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(a.refreshToken)}` }, 'Sign-in refresh');
        const next = { ...a, idToken: r.id_token, refreshToken: r.refresh_token || a.refreshToken, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        await this.store.setMeta('cloudAuth', next);
        return next;
      })().finally(() => { this.refreshing = null; });
    }
    return this.refreshing;
  }
}

// ---------------------------------------------------------------- Firestore helpers
const root = () => `projects/${cfg().projectId}/databases/(default)/documents`;
const S = (v) => ({ stringValue: String(v ?? '') });
const I = (v) => ({ integerValue: String(Math.trunc(Number(v) || 0)) });
const unfield = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.stringValue ?? (v.integerValue !== undefined ? Number(v.integerValue) : v.booleanValue ?? v.timestampValue ?? null)]));
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? I(v) : S(v)]));
const CHUNK = 700000;
const split = (text) => { const out = []; for (let i = 0; i < Math.max(1, Math.ceil(text.length / CHUNK)); i++) out.push(text.slice(i * CHUNK, (i + 1) * CHUNK)); return out; };

/** Storage provider used by the sync engine (same shape as the GitHub one). */
export class GoogleCloudProvider {
  constructor(store) { this.store = store; this.session = new Session(store); this.kind = 'google'; }
  async _req(path, opts = {}, what) {
    const a = await this.session.token();
    return call(`${FS_API}/${path}`, { ...opts, headers: { Authorization: `Bearer ${a.idToken}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } }, what);
  }
  async _uid() { return (await this.session.auth()).uid; }
  async _doc(rel) { return `${root()}/users/${await this._uid()}/${rel}`; }
  async whoAmI() { const a = await this.session.token(); return { login: a.email, uid: a.uid }; }

  /** {meta, version} or null when this account has no cloud copy yet */
  async readMeta() {
    const d = await this._req(await this._doc('sync/meta'), {}, 'Read');
    if (d.notFound || !d.fields) return null;
    return { meta: unfield(d.fields), version: d.updateTime };
  }
  async _getChunks(prefix, n) {
    const names = []; for (let i = 0; i < n; i++) names.push(await this._doc(`${prefix}${i}`));
    if (!names.length) return '';
    const res = await this._req(`${root()}:batchGet`, { method: 'POST', body: JSON.stringify({ documents: names }) }, 'Read');
    const byName = Object.fromEntries((Array.isArray(res) ? res : []).filter((x) => x.found).map((x) => [x.found.name, x.found.fields?.d?.stringValue || '']));
    if (names.some((nm) => byName[nm] === undefined)) throw new CloudError('Cloud copy is incomplete — retrying', 'conflict');
    return names.map((nm) => byName[nm]).join('');
  }
  readData(meta) { return this._getChunks('chunks/c', Number(meta.parts) || 0); }

  /** Writes the meta + all chunks in ONE atomic commit; fails with 'conflict' if another device wrote first. */
  async write(meta, text, version, oldMeta) {
    const parts = split(text); const writes = [];
    for (let i = 0; i < parts.length; i++) writes.push({ update: { name: await this._doc(`chunks/c${i}`), fields: { d: S(parts[i]) } } });
    for (let i = parts.length; i < (Number(oldMeta?.parts) || 0); i++) writes.push({ delete: await this._doc(`chunks/c${i}`) });
    writes.push({ update: { name: await this._doc('sync/meta'), fields: fields({ ...meta, parts: parts.length }) }, currentDocument: version ? { updateTime: version } : { exists: false } });
    await this._req(`${root()}:commit`, { method: 'POST', body: JSON.stringify({ writes }) }, 'Save');
  }

  // ---- automatic backups (one encrypted copy per day; the engine decides which to keep)
  async listBackups() {
    const d = await this._req(`${await this._doc('backups')}?pageSize=300`, {}, 'Backups');
    return (d.documents || []).map((x) => ({ id: x.name.split('/').pop(), ...unfield(x.fields) })).sort((a, b) => b.id.localeCompare(a.id));
  }
  async writeBackup(id, text, info) {
    const parts = split(text); const writes = [];
    for (let i = 0; i < parts.length; i++) writes.push({ update: { name: await this._doc(`bchunks/${id}_${i}`), fields: { d: S(parts[i]) } } });
    writes.push({ update: { name: await this._doc(`backups/${id}`), fields: fields({ ...info, parts: parts.length }) } });
    await this._req(`${root()}:commit`, { method: 'POST', body: JSON.stringify({ writes }) }, 'Backup');
  }
  async readBackup(b) { return this._getChunks(`bchunks/${b.id}_`, Number(b.parts) || 0); }
  async deleteBackup(b) {
    const writes = [{ delete: await this._doc(`backups/${b.id}`) }];
    for (let i = 0; i < (Number(b.parts) || 0); i++) writes.push({ delete: await this._doc(`bchunks/${b.id}_${i}`) });
    await this._req(`${root()}:commit`, { method: 'POST', body: JSON.stringify({ writes }) }, 'Backup');
  }
}
