// Sound + vibration feedback. Sounds are synthesised with Web Audio (no files, works offline).
// Vibration uses navigator.vibrate (Android browsers; iPhone browsers ignore it silently).
const ls = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } } };
export const prefs = {
  sound: () => ls.get('fmp.sound', '1') === '1',
  haptic: () => ls.get('fmp.haptic', '1') === '1',
  set(k, on) { ls.set(`fmp.${k}`, on ? '1' : '0'); },
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let ac = null;
function ctx() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  return ac;
}
function tone(freq, start, dur, { type = 'sine', vol = 0.06, to = null } = {}) {
  const c = ctx(); if (!c) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
const vib = (p) => { if (prefs.haptic() && navigator.vibrate) { try { navigator.vibrate(p); } catch { /* */ } } };
const snd = (fn) => { if (prefs.sound() && document.visibilityState === 'visible') { try { fn(); } catch { /* */ } } };

export const fx = {
  /** light tick for taps / toggles */
  tap() { vib(8); snd(() => tone(1800, 0, 0.035, { type: 'triangle', vol: 0.025 })); },
  /** selection (attendance chips, tabs) */
  select() { vib(12); snd(() => tone(1200, 0, 0.05, { type: 'sine', vol: 0.04, to: 1500 })); },
  /** saved successfully: rising two-note chime */
  success() { vib([14, 40, 18]); snd(() => { tone(880, 0, 0.12, { vol: 0.05 }); tone(1318.5, 0.09, 0.2, { vol: 0.05 }); }); },
  /** money recorded: three-note "cash" sparkle */
  money() { vib([12, 30, 12, 30, 20]); snd(() => { tone(1046.5, 0, 0.09, { vol: 0.045 }); tone(1318.5, 0.07, 0.09, { vol: 0.045 }); tone(1568, 0.14, 0.22, { vol: 0.05 }); }); },
  /** error / blocked: low double buzz */
  error() { vib([40, 50, 40]); snd(() => { tone(220, 0, 0.12, { type: 'square', vol: 0.03 }); tone(180, 0.14, 0.16, { type: 'square', vol: 0.03 }); }); },
  /** sheet / drawer open */
  open() { vib(6); snd(() => tone(600, 0, 0.08, { vol: 0.025, to: 900 })); },
  reduced,
};

// Global light feedback for presses on interactive controls + material-style ripple.
export function installGlobalFeedback() {
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.btn, .nav a, .bottomnav a, .fab, .chip, .tabs button, .seg button, .mode-seg button, .swatch, .quick a, .sheet-grid button, .pill-btn, .side-btn');
    if (!el || el.disabled) return;
    ctx(); // unlock audio on first gesture
    if (el.matches('.seg button, .tabs button, .pill-btn, .swatch, .mode-seg button')) fx.select(); else fx.tap();
    if (reduced() || el.matches('.nav a, .bottomnav a, .tabs button')) return;
    const r = el.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2.2;
    const span = document.createElement('span');
    span.className = 'ripple';
    span.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    el.appendChild(span);
    setTimeout(() => span.remove(), 600);
  }, { passive: true });
}
