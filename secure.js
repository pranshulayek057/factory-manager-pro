// PIN hashing + backup encryption using the browser's built-in Web Crypto (also works in Node 20+).
// The PIN itself is never stored: only a salted PBKDF2-SHA256 hash.
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;
export const PBKDF2_ITERATIONS = 150000;

export const b64 = (buf) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

async function pbkdf2Bits(secret, salt, iterations = PBKDF2_ITERATIONS) {
  const key = await subtle().importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
  return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
const sameBytes = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };

export const validPin = (pin) => /^\d{4,6}$/.test(String(pin || ''));

/** Returns a record safe to store: {salt, hash, iterations}. */
export async function hashSecret(secret, iterations = PBKDF2_ITERATIONS) {
  const salt = randomBytes(16);
  return { salt: b64(salt), hash: b64(await pbkdf2Bits(String(secret), salt, iterations)), iterations };
}
export async function verifySecret(secret, rec) {
  if (!rec?.salt || !rec?.hash) return false;
  const bits = await pbkdf2Bits(String(secret), unb64(rec.salt), rec.iterations || PBKDF2_ITERATIONS);
  return sameBytes(bits, unb64(rec.hash));
}

/** Human-friendly recovery code, e.g. 7KQ4-M2XD-9HPA (no 0/O/1/I to avoid mix-ups). */
export function recoveryCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = randomBytes(12); let s = '';
  for (let i = 0; i < 12; i++) { s += A[r[i] % A.length]; if (i === 3 || i === 7) s += '-'; }
  return s;
}
export const normRecovery = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-');

/** Lock-out after repeated wrong PINs: 5 free tries, then 30 s, doubling up to 15 min. */
export function lockoutMs(failures) {
  if (failures < 5) return 0;
  return Math.min(30000 * 2 ** (failures - 5), 15 * 60000);
}

// ---------------- encrypted backup files (AES-GCM 256, key from password via PBKDF2) ----------------
async function aesKey(password, salt, iterations) {
  const base = await subtle().importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encryptJSON(obj, password) {
  if (String(password || '').length < 4) throw new Error('Use a password of at least 4 characters');
  const salt = randomBytes(16); const iv = randomBytes(12);
  const key = await aesKey(password, salt, PBKDF2_ITERATIONS);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { format: 'factory-manager-pro-backup', encrypted: true, version: 1, kdf: 'PBKDF2-SHA256', iterations: PBKDF2_ITERATIONS, salt: b64(salt), iv: b64(iv), data: b64(ct) };
}
export async function decryptJSON(wrapper, password) {
  try {
    const key = await aesKey(password, unb64(wrapper.salt), wrapper.iterations || PBKDF2_ITERATIONS);
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(wrapper.iv) }, key, unb64(wrapper.data));
    return JSON.parse(dec.decode(pt));
  } catch {
    throw new Error('Wrong password — or the file is damaged');
  }
}
