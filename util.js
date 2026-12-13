// Small shared helpers (no DOM dependency so they run in Node tests too).

export const uuid = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

const pad = (n) => String(n).padStart(2, '0');
/** Local calendar date YYYY-MM-DD (not UTC, so IST evenings stay on the right day). */
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isoMonth = (d = new Date()) => isoDate(d).slice(0, 7);
export const nowIso = () => new Date().toISOString();
export const localDateTime = (d = new Date()) => `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const daysInMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
export const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + n));
};
export const inRange = (date, from, to) => (!from || date >= from) && (!to || date <= to);
export const weekStart = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = (dt.getDay() + 6) % 7; // Monday = 0
  return isoDate(new Date(y, m - 1, d - dow));
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const groupBy = (arr, keyFn) => arr.reduce((m, x) => { const k = keyFn(x); (m[k] ||= []).push(x); return m; }, {});

/** Receipt number derived deterministically from the payment date and txnId so
 *  re-downloads are identical and two offline devices don't need a shared counter. */
export const receiptNo = (dateIso, txnId) => `RCP-${dateIso.replace(/-/g, '')}-${txnId.replace(/-/g, '').slice(0, 4).toUpperCase()}`;

export const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
