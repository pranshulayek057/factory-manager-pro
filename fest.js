// Festival scenes: small animated "actors" drawn behind the app (pure CSS shapes + tiny inline SVG, no images, no network).
// Only transform / opacity are animated. Everything is paused while the app is busy (see app.css "pause" rules)
// and nothing moves under prefers-reduced-motion (only still art is built then).

export const FESTS = ['newyear', 'sankranti', 'tiranga', 'holi', 'rakhi', 'ganesh', 'durga', 'diwali', 'christmas', 'monsoon', 'sale'];

const PAGE_MAX = { pc: 24, phone: 10 };
const HERO_MAX = { pc: 10, phone: 5 };

const isPhone = () => matchMedia('(max-width: 760px)').matches;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- seeded random: positions stay the same for the whole session ---------- */
function sessionSeed() {
  try {
    let s = sessionStorage.getItem('fmp.fxseed');
    if (!s) { s = String(Math.floor(Math.random() * 1e9)); sessionStorage.setItem('fmp.fxseed', s); }
    return +s;
  } catch { return 12345; }
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ---------- small helpers ---------- */
const r2 = (n) => Math.round(n * 100) / 100;
const T = (y) => `calc(var(--top0, 0px) + ${r2(y)}%)`;
function sty(o) { return Object.entries(o).map(([k, v]) => `${k}:${v}`).join(';'); }
/** One actor = one top-level element with class "fx". */
function actor(cls, vars, inner = '', still = false) { return { html: `<span class="fx ${cls}" style="${sty(vars)}">${inner}</span>`, still }; }
// Placement zones (percent of the layer): left 0-20, right 80-100, sky = top 0-35, ground = bottom 85-100
function sideX(R, i) { return (i % 2 === 0) ? R() * 18 + 1 : 81 + R() * 18; }

/* box-shadow "sparks" for one firework burst: many dots, ONE animated element */
function ringShadow(R, colors, n, radius, rings = 1, palm = false) {
  const out = [];
  for (let k = 0; k < rings; k++) {
    const rr = radius * (1 - k * 0.38);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k * 0.2;
      let x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (palm) { y = y * 0.75 + (rr * 0.35) * ((x / rr) ** 2) + rr * 0.12; } // drooping palm fronds
      out.push(`${r2(x)}px ${r2(y)}px 0 ${k ? 1 : 1.6}px ${colors[(i + k) % colors.length]}`);
      if (palm && k === 0) out.push(`${r2(x * 0.55)}px ${r2(y * 0.55 + 2)}px 0 1px ${colors[(i + 1) % colors.length]}`);
    }
  }
  return out.join(',');
}
function scatterShadow(R, colors, n, radius) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, d = radius * (0.35 + R() * 0.65); out.push(`${r2(Math.cos(a) * d)}px ${r2(Math.sin(a) * d)}px 0 ${r2(1 + R() * 1.6)}px ${colors[i % colors.length]}`); }
  return out.join(',');
}

/* ---------- reusable actor builders ---------- */
function firework(R, x, y, layerH, colors, { size = 46, palm = false, d } = {}) {
  const risePx = layerH * (1 - y / 100);
  const dur = d || 4.4 + R() * 2.6;
  const sparks = ringShadow(R, colors, 14 + Math.floor(R() * 3), size, 2, palm);
  const crackle = scatterShadow(R, ['#fff7d6', '#fde68a', colors[0]], 10, size * 0.9);
  return actor('fx-fw', { left: `${r2(x)}%`, top: T(y), '--rise': `${Math.round(risePx)}px`, '--d': `${r2(dur)}s`, '--delay': `${r2(-R() * dur)}s`, '--c': colors[0] },
    `<i class="rk"></i><i class="bs" style="box-shadow:${sparks}"></i><i class="ck" style="box-shadow:${crackle}"></i>`);
}
function falling(R, x, hPx, inner, { d = 9 + R() * 7, sway = 18, spin = 360, size = 14 } = {}) {
  if (isPhone()) { size = Math.round(size * 0.75); sway *= 0.7; }
  return actor('fx-fall', { left: `${r2(x)}%`, '--fall': `${Math.round(hPx + 60)}px`, '--d': `${r2(d)}s`, '--delay': `${r2(-R() * d)}s`, '--sw': `${Math.round(sway)}px`, '--spin': `${Math.round(spin)}deg`, '--sd': `${r2(2.2 + R() * 2)}s`, '--s': `${size}px` },
    `<i class="sway">${inner}</i>`);
}
function rising(R, x, y, risePx, inner, { d = 6 + R() * 4, size = 12, cls = '' } = {}) {
  return actor(`fx-rise ${cls}`, { left: `${r2(x)}%`, top: T(y), '--rise': `${Math.round(risePx)}px`, '--d': `${r2(d)}s`, '--delay': `${r2(-R() * d)}s`, '--s': `${size}px`, '--sd': `${r2(2 + R() * 2)}s` },
    `<i class="sway">${inner}</i>`);
}
function twinkle(R, x, y, color, size = 6) {
  const d = 1.6 + R() * 2;
  return actor('fx-tw', { left: `${r2(x)}%`, top: T(y), '--d': `${r2(d)}s`, '--delay': `${r2(-R() * d)}s`, '--c': color, '--s': `${size}px` });
}
const dot = (c, s = 6) => `<b class="dotp" style="--c:${c};--s:${s}px"></b>`;
const svg = (w, h, body, extra = '') => `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" ${extra}>${body}</svg>`;

/* art pieces (inline SVG) */
const DIYA = svg(44, 22, '<path d="M2 6 Q22 30 42 6 Z" fill="#b45309"/><path d="M5 7 Q22 24 39 7 Z" fill="#d97706"/><path d="M6 6 H38" stroke="#7c2d12" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="1.6" fill="#fde68a"/><circle cx="22" cy="14" r="1.6" fill="#fde68a"/><circle cx="32" cy="12" r="1.6" fill="#fde68a"/>');
const FLAME = svg(14, 22, '<path d="M7 1 C11 8 13 12 13 15 A6 6 0 0 1 1 15 C1 11 4 7 7 1 Z" fill="#f59e0b"/><path d="M7 7 C9 11 10 13 10 15.5 A3 3 0 0 1 4 15.5 C4 13 5 10.5 7 7 Z" fill="#fff3c4"/>');
const FLAKE = svg(20, 20, '<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9"/><path d="M10 4l-2-2M10 4l2-2M10 16l-2 2M10 16l2 2M4.5 7l-2.6-.4M15.5 13l2.6.4M4.5 13l-2.6.4M15.5 7l2.6-.4"/></g>');
const KITE = (c1, c2) => svg(40, 44, `<path d="M20 1 L38 20 L20 41 L2 20 Z" fill="${c1}"/><path d="M20 1 L20 41 M2 20 L38 20" stroke="rgba(0,0,0,.25)" stroke-width="1"/><path d="M20 1 L38 20 L20 20 Z" fill="${c2}"/><path d="M20 41 L16 44 H24 Z" fill="${c2}"/>`);
const KITE_TAIL = (c) => svg(16, 46, `<path d="M8 0 C2 10 14 18 8 28 C3 36 12 40 8 46" fill="none" stroke="${c}" stroke-width="2"/><path d="M5 12 L11 14 L5 16 Z M5 28 L11 30 L5 32 Z" fill="${c}"/>`);
const KITE_STRING = (dir) => svg(260, 320, `<path d="M${dir > 0 ? 4 : 256} 2 C ${dir > 0 ? 70 : 190} 120, ${dir > 0 ? 40 : 220} 220, ${dir > 0 ? 210 : 50} 318" fill="none" stroke="url(#ks${dir > 0 ? 1 : 2})" stroke-width="1.1"/><defs><linearGradient id="ks${dir > 0 ? 1 : 2}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#475569" stop-opacity=".7"/><stop offset="1" stop-color="#475569" stop-opacity="0"/></linearGradient></defs>`);
const CHAKRA = (() => { let s = '<circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="50" cy="50" r="7" fill="currentColor"/>'; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; s += `<line x1="50" y1="50" x2="${r2(50 + Math.cos(a) * 44)}" y2="${r2(50 + Math.sin(a) * 44)}" stroke="currentColor" stroke-width="2"/>`; } return svg(100, 100, s); })();
const RAKHI = (c) => svg(64, 34, `<path d="M0 17 H64" stroke="#dc2626" stroke-width="2.4"/><path d="M0 19 H64" stroke="#f59e0b" stroke-width="1.2"/><circle cx="32" cy="17" r="13" fill="${c}"/><circle cx="32" cy="17" r="9" fill="#fde68a"/><circle cx="32" cy="17" r="5" fill="#db2777"/><circle cx="32" cy="17" r="2" fill="#fff"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = i * Math.PI / 4; return `<circle cx="${r2(32 + Math.cos(a) * 11)}" cy="${r2(17 + Math.sin(a) * 11)}" r="1.8" fill="#fff7ed"/>`; }).join('')}`);
const MARIGOLD = (c) => svg(14, 14, `<circle cx="7" cy="7" r="6.4" fill="${c}"/><circle cx="7" cy="7" r="3.6" fill="${c === '#f59e0b' ? '#ea580c' : '#f59e0b'}" opacity=".85"/>`);
const SHIULI = svg(22, 22, `${[0, 1, 2, 3, 4].map((i) => `<ellipse cx="11" cy="5.2" rx="3.4" ry="5" fill="#fff" stroke="rgba(120,53,15,.35)" stroke-width=".6" transform="rotate(${i * 72} 11 11)"/>`).join('')}<circle cx="11" cy="11" r="2.8" fill="#ea580c"/>`);
const MANDALA = (() => { let s = ''; for (let i = 0; i < 16; i++) s += `<ellipse cx="60" cy="20" rx="7" ry="18" fill="none" stroke="#b91c1c" stroke-width="2" transform="rotate(${i * 22.5} 60 60)"/>`; for (let i = 0; i < 8; i++) s += `<circle cx="60" cy="8" r="4" fill="#ca8a04" transform="rotate(${i * 45 + 11} 60 60)"/>`; s += '<circle cx="60" cy="60" r="16" fill="none" stroke="#ca8a04" stroke-width="3"/><circle cx="60" cy="60" r="7" fill="#b91c1c"/>'; return svg(120, 120, s); })();
const HEART = (c) => svg(14, 13, `<path d="M7 12.5 C-3 6 1 -1.5 7 3 C13 -1.5 17 6 7 12.5 Z" fill="${c}"/>`);
const FLOWER = (c) => svg(14, 14, `${[0, 1, 2, 3, 4].map((i) => `<circle cx="7" cy="3.4" r="2.8" fill="${c}" transform="rotate(${i * 72} 7 7)"/>`).join('')}<circle cx="7" cy="7" r="2.2" fill="#fde68a"/>`);
const PETAL = (c) => `<b class="petal" style="--c:${c}"></b>`;
const TAG = (txt, c, tc = '#fff') => `<b class="tagp" style="--c:${c};--tc:${tc}">${txt}</b>`;

/* ---------- recipes: return { page: [...actors], hero: [...actors] } ---------- */
function recipe(fest, R, ctx) {
  const { phone, H, h } = ctx; // H = page height px, h = hero height px
  const P = [], Q = [];
  const gold = ['#f59e0b', '#fbbf24', '#ef4444', '#ec4899', '#fde68a'];
  const party = ['#f59e0b', '#ec4899', '#06b6d4', '#22c55e', '#8b5cf6', '#f43f5e'];
  switch (fest) {
    case 'diwali': {
      const n = phone ? 5 : 10;
      for (let i = 0; i < n; i++) {
        const fd = 0.15 + R() * 0.15, hd = 2.4 + R() * 1.6;
        P.push(actor('fx-diya', { left: `${r2(4 + (92 / (n - 1)) * i)}%`, '--fd': `${r2(fd)}s`, '--fdl': `${r2(-R())}s`, '--hd': `${r2(hd)}s`, '--hdl': `${r2(-R() * hd)}s` },
          `<i class="halo"></i><i class="fl">${FLAME}</i><i class="bd">${DIYA}</i>`, true));
      }
      for (let i = 0; i < (phone ? 2 : 3); i++) P.push(firework(R, sideX(R, i), 8 + R() * 24, H, gold, { d: 4.6 + R() * 2.4 }));
      for (let i = 0; i < (phone ? 2 : 5); i++) P.push(rising(R, sideX(R, i + 1), 60 + R() * 20, H * 0.35, dot(i % 2 ? '#f59e0b' : '#fbbf24', 4), { cls: 'glint' }));
      Q.push(firework(R, 70 + R() * 22, 22 + R() * 25, h, gold, { size: 30 }));
      if (!phone) Q.push(firework(R, 84 + R() * 12, 15 + R() * 20, h, gold, { size: 26 }));
      for (let i = 0; i < (phone ? 3 : 6); i++) Q.push(rising(R, 58 + R() * 40, 70 + R() * 25, h * 0.6, dot('#fde68a', 3), { cls: 'glint' }));
      break;
    }
    case 'newyear': {
      for (let i = 0; i < (phone ? 2 : 5); i++) P.push(firework(R, i === 4 ? 50 + R() * 6 - 3 : sideX(R, i), 6 + R() * 26, H, [party[i % 6], party[(i + 2) % 6], party[(i + 4) % 6], '#fff'], { palm: i % 2 === 1, size: 44 + R() * 14, d: 4.2 + i * 0.7 }));
      for (let i = 0; i < (phone ? 6 : 14); i++) {
        const c = party[i % party.length];
        P.push(falling(R, i < 12 ? sideX(R, i) : 30 + R() * 40, H, `<b class="strip" style="--c:${c}"></b>`, { d: 7 + R() * 6, sway: 22, spin: 540 }));
      }
      Q.push(firework(R, 72 + R() * 20, 25 + R() * 20, h, party, { size: 30 }));
      if (!phone) Q.push(firework(R, 86 + R() * 10, 20 + R() * 20, h, party, { size: 24, palm: true }));
      for (let i = 0; i < (phone ? 3 : 8); i++) Q.push(falling(R, 56 + R() * 42, h, `<b class="strip" style="--c:${party[i % 6]}"></b>`, { d: 5 + R() * 4, sway: 14, spin: 540 }));
      break;
    }
    case 'holi': {
      const cols = ['#ec4899', '#facc15', '#22c55e', '#8b5cf6', '#06b6d4', '#f97316'];
      for (let i = 0; i < (phone ? 4 : 8); i++) {
        const c = cols[i % cols.length], d = 3.2 + R() * 1.2, top = i % 4 === 3 ? 74 + R() * 10 : 4 + R() * 66;
        P.push(actor('fx-bloom', { left: `${r2(sideX(R, i))}%`, top: T(top), '--c': c, '--d': `${r2(d + 2)}s`, '--delay': `${r2(-R() * (d + 2))}s`, '--s': `${Math.round((phone ? 90 : 130) + R() * 60)}px` },
          `<i class="cloud"></i><i class="specks" style="box-shadow:${scatterShadow(R, [c, cols[(i + 2) % 6]], 8, 70)}"></i>`));
      }
      for (let i = 0; i < (phone ? 1 : 2); i++) P.push(actor(`fx-arc ${i ? 'r' : 'l'}`, { '--d': `${r2(7.5 + R() * 1.5)}s`, '--delay': `${r2(-R() * 8)}s`, '--flip': i ? '-1' : '1' },
        svg(220, 160, `<path d="M4 156 C 60 40, 150 10, 216 70" fill="none" stroke="${cols[(i * 3 + 1) % 6]}" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="100" class="jet"/>`)));
      for (let i = 0; i < (phone ? 3 : 8); i++) P.push(rising(R, sideX(R, i), 35 + R() * 45, H * 0.3, dot(cols[i % 6], 5), { cls: 'gulal' }));
      for (let i = 0; i < (phone ? 3 : 5); i++) Q.push(actor('fx-bloom', { left: `${r2((phone ? 74 : 64) + R() * (phone ? 24 : 32))}%`, top: `${r2(phone ? 58 + R() * 36 : 10 + R() * 70)}%`, '--c': cols[i % 6], '--d': `${r2(4.5 + R() * 1.5)}s`, '--delay': `${r2(-R() * 5)}s`, '--s': `${Math.round((phone ? 56 : 70) + R() * (phone ? 24 : 40))}px` },
        `<i class="cloud"></i><i class="specks" style="box-shadow:${scatterShadow(R, [cols[i % 6], '#fff'], 8, phone ? 32 : 46)}"></i>`));
      break;
    }
    case 'christmas': {
      P.push(actor('fx-snow s1', { '--d': '5s', '--delay': `${r2(-R() * 5)}s` }, '', true));
      P.push(actor('fx-snow s2', { '--d': '7.5s', '--delay': `${r2(-R() * 7.5)}s` }, '', true));
      for (let i = 0; i < (phone ? 3 : 9); i++) P.push(falling(R, sideX(R, i), H, `<b class="flake">${FLAKE}</b>`, { d: 12 + R() * 8, sway: 26, spin: 220, size: 16 + Math.round(R() * 10) }));
      // garland along the top: one wire + 4 bulb colour groups that blink in a chase
      const bulbs = phone ? 14 : 26, cols = ['#ef4444', '#22c55e', '#f59e0b', '#3b82f6'];
      let wp = 'M0 6'; for (let k = 0; k < 8; k++) wp += ` Q ${k * 125 + 62.5} 34 ${(k + 1) * 125} 6`;
      P.push(actor('fx-wire', {}, svg(1000, 40, `<path d="${wp}" fill="none" stroke="#166534" stroke-width="2.4" vector-effect="non-scaling-stroke"/>`, 'preserveAspectRatio="none" class="wire"'), true));
      for (let g = 0; g < 4; g++) {
        const sh = [];
        for (let i = g; i < bulbs; i += 4) { const t = i / (bulbs - 1); const xx = t * 100; const seg = (xx % 12.5) / 12.5; const yy = 6 + 28 * 4 * seg * (1 - seg) * 0.5 + 6; sh.push(`calc(${r2(xx)}vw - 0px) ${r2(yy)}px 0 3.6px ${cols[g]}`); }
        P.push(actor('fx-bulbs', { '--d': '2.4s', '--delay': `${r2(-(g * 0.6))}s`, 'box-shadow': sh.join(',') }, '', true));
      }
      Q.push(actor('fx-snow s1 small', { '--d': '4s', '--delay': `${r2(-R() * 4)}s` }, '', true));
      for (let i = 0; i < (phone ? 3 : 6); i++) Q.push(falling(R, 58 + R() * 40, h, `<b class="flake">${FLAKE}</b>`, { d: 7 + R() * 5, sway: 14, spin: 200, size: 12 + Math.round(R() * 6) }));
      break;
    }
    case 'sankranti': {
      const kc = [['#ea580c', '#facc15'], ['#db2777', '#38bdf8'], ['#16a34a', '#f97316'], ['#7c3aed', '#facc15']];
      const nk = phone ? 2 : 3;
      for (let i = 0; i < nk; i++) {
        const [a, b] = kc[i % 4], d = 20 + R() * 10, dir = i % 2 ? -1 : 1;
        P.push(actor('fx-kite', { left: `${r2(dir > 0 ? 4 + R() * 10 : 70 + R() * 14)}%`, top: T(4 + R() * 20), '--tx': `${Math.round(dir * (30 + R() * 25))}vw`, '--d': `${r2(d)}s`, '--delay': `${r2(-R() * d)}s`, '--bd': `${r2(3 + R() * 2)}s`, '--s': phone ? '.7' : '1' },
          `<i class="bob"><i class="str ${dir > 0 ? 'sr' : 'sl'}">${KITE_STRING(dir)}</i><i class="kt">${KITE(a, b)}</i><i class="tail">${KITE_TAIL(b)}</i></i>`, true));
      }
      const [a, b] = kc[3];
      P.push(actor('fx-kite cut', { left: `${r2(phone ? 60 : 40 + R() * 20)}%`, top: T(4 + R() * 12), '--tx': '0vw', '--d': '16s', '--delay': `${r2(-R() * 16)}s`, '--bd': '3.4s', '--s': phone ? '.65' : '.9' },
        `<i class="bob"><i class="str sr">${KITE_STRING(1)}</i><i class="kt">${KITE(a, b)}</i><i class="tail">${KITE_TAIL(b)}</i></i>`));
      for (let i = 0; i < (phone ? 3 : 6); i++) P.push(twinkle(R, sideX(R, i), 4 + R() * 30, '#f59e0b', 5));
      Q.push(actor('fx-kite', { left: '70%', top: '14%', '--tx': '-14vw', '--d': '18s', '--delay': `${r2(-R() * 18)}s`, '--bd': '3s', '--s': '.55' }, `<i class="bob"><i class="kt">${KITE('#f97316', '#facc15')}</i><i class="tail">${KITE_TAIL('#facc15')}</i></i>`, true));
      if (!phone) Q.push(actor('fx-kite', { left: '86%', top: '42%', '--tx': '-8vw', '--d': '22s', '--delay': `${r2(-R() * 22)}s`, '--bd': '3.6s', '--s': '.45' }, `<i class="bob"><i class="kt">${KITE('#db2777', '#38bdf8')}</i><i class="tail">${KITE_TAIL('#38bdf8')}</i></i>`, true));
      for (let i = 0; i < (phone ? 2 : 5); i++) Q.push(twinkle(R, 58 + R() * 40, 10 + R() * 70, '#fde68a', 4));
      break;
    }
    case 'tiranga': {
      for (let i = 0; i < 2; i++) P.push(actor(`fx-ribbon ${i ? 'r' : 'l'}`, { '--d': `${r2(3.2 + R())}s`, '--delay': `${r2(-R() * 3)}s`, '--s': phone ? '.7' : '1' },
        '<i class="seg"><b></b><i class="seg"><b></b><i class="seg"><b></b></i></i></i>', true));
      P.push(actor('fx-chakra', { '--d': '60s', '--s': phone ? '84px' : '130px' }, CHAKRA, true));
      const pc = ['#f97316', '#ffffff', '#16a34a'];
      for (let i = 0; i < (phone ? 6 : 16); i++) P.push(falling(R, sideX(R, i), H, PETAL(pc[i % 3]), { d: 9 + R() * 6, sway: 20, spin: 420 }));
      for (let i = 0; i < (phone ? 4 : 8); i++) Q.push(falling(R, 58 + R() * 40, h, PETAL(pc[i % 3]), { d: 6 + R() * 4, sway: 12, spin: 380 }));
      break;
    }
    case 'rakhi': {
      const rc = ['#db2777', '#f59e0b', '#7c3aed'];
      const nr = phone ? 2 : 3;
      for (let i = 0; i < nr; i++) {
        const left = i === 0 ? 3 + R() * 8 : i === 1 ? 86 + R() * 8 : 14 + R() * 4;
        P.push(actor('fx-rakhi', { left: `${r2(left)}%`, '--len': `${Math.round((phone ? 50 : 70) + R() * 60)}px`, '--d': `${r2(3 + R() * 1.2)}s`, '--delay': `${r2(-R() * 3)}s`, '--s': phone ? '.75' : '1' }, `<i class="thr"></i><i class="rk">${RAKHI(rc[i % 3])}</i>`, true));
      }
      for (let i = 0; i < (phone ? 3 : 9); i++) P.push(twinkle(R, sideX(R, i), 3 + R() * 75, i % 2 ? '#f59e0b' : '#ec4899', 6));
      for (let i = 0; i < (phone ? 3 : 9); i++) P.push(rising(R, sideX(R, i + 1), 58 + R() * 22, H * 0.45, i % 2 ? HEART('#ec4899') : FLOWER('#f472b6'), { d: 8 + R() * 4 }));
      for (let i = 0; i < (phone ? 3 : 7); i++) Q.push(i % 2 ? twinkle(R, 58 + R() * 40, 10 + R() * 80, '#fde68a', 5) : rising(R, 60 + R() * 36, 75 + R() * 20, h * 0.7, HEART('#fbcfe8'), { d: 5 + R() * 3 }));
      break;
    }
    case 'ganesh': {
      const ns = phone ? 4 : 7;
      for (let i = 0; i < ns; i++) {
        const left = ns === 1 ? 50 : 2 + (96 / (ns - 1)) * i, beads = (phone ? 5 : 7) + (i % 2 ? 2 : 0);
        let chain = ''; for (let b = 0; b < beads; b++) chain += MARIGOLD(b % 2 ? '#f59e0b' : '#ea580c');
        P.push(actor('fx-toran', { left: `${r2(left)}%`, '--d': `${r2(2.6 + R() * 1.4)}s`, '--delay': `${r2(-R() * 3)}s`, '--s': phone ? '.75' : '1' }, `<i class="chain">${chain}</i><i class="leaf"></i>`, true));
      }
      for (let i = 0; i < (phone ? 4 : 12); i++) P.push(falling(R, sideX(R, i), H, PETAL(i % 2 ? '#f59e0b' : '#ea580c'), { d: 9 + R() * 6, sway: 18, spin: 400 }));
      for (let i = 0; i < (phone ? 1 : 2); i++) P.push(actor('fx-shower', { left: `${r2(i ? 84 : 8)}%`, '--d': `${r2(5.6 + R())}s`, '--delay': `${r2(-R() * 6)}s` }, `<i style="box-shadow:${scatterShadow(R, ['#f59e0b', '#ea580c', '#facc15', '#fb923c'], 18, 60)}"></i>`));
      for (let i = 0; i < (phone ? 4 : 8); i++) Q.push(falling(R, 58 + R() * 40, h, PETAL(i % 2 ? '#fde68a' : '#fdba74'), { d: 6 + R() * 4, sway: 12, spin: 380 }));
      break;
    }
    case 'durga': {
      for (let i = 0; i < (phone ? 4 : 12); i++) P.push(falling(R, sideX(R, i), H, `<b class="shiuli">${SHIULI}</b>`, { d: 10 + R() * 6, sway: 20, spin: 300 }));
      for (let i = 0; i < (phone ? 2 : 4); i++) P.push(actor('fx-smoke', { left: `${r2(i % 2 ? 84 + R() * 10 : 2 + R() * 10)}%`, '--d': `${r2(7 + R() * 3)}s`, '--delay': `${r2(-R() * 8)}s`, '--s': `${Math.round((phone ? 70 : 110) + R() * 40)}px` }));
      P.push(actor('fx-mandala tr', { '--d': '110s', '--s': phone ? '110px' : '170px' }, MANDALA, true));
      P.push(actor('fx-mandala bl', { '--d': '130s', '--s': phone ? '90px' : '150px' }, MANDALA, true));
      for (let i = 0; i < (phone ? 4 : 8); i++) Q.push(falling(R, 58 + R() * 40, h, `<b class="shiuli">${SHIULI}</b>`, { d: 7 + R() * 4, sway: 12, spin: 260 }));
      break;
    }
    case 'monsoon': {
      P.push(actor('fx-rain r1', { '--d': '.7s' }));
      P.push(actor('fx-rain r2', { '--d': '1.05s', '--delay': '-.3s' }));
      for (let i = 0; i < (phone ? 2 : 3); i++) P.push(actor('fx-cloud', { top: T(R() * 8), left: `${r2(i * 34 + R() * 10 - 8)}%`, '--d': `${r2(60 + R() * 40)}s`, '--delay': `${r2(-R() * 60)}s`, '--s': `${Math.round((phone ? 150 : 240) + R() * 120)}px` }, '', true));
      for (let i = 0; i < (phone ? 3 : 8); i++) P.push(actor('fx-ripple', { left: `${r2(2 + R() * 96)}%`, '--d': `${r2(1.6 + R() * 0.9)}s`, '--delay': `${r2(-R() * 2.5)}s` }));
      if (!phone) P.push(actor('fx-flash', { '--d': `${r2(12 + R() * 3)}s`, '--delay': `${r2(-R() * 12)}s` }));
      Q.push(actor('fx-rain r1 small', { '--d': '.8s' }));
      Q.push(actor('fx-cloud', { top: phone ? '62%' : '2%', left: phone ? '64%' : '62%', '--d': '50s', '--delay': `${r2(-R() * 50)}s`, '--s': phone ? '100px' : '160px' }, '', true));
      for (let i = 0; i < (phone ? 2 : 4); i++) Q.push(actor('fx-ripple', { left: `${r2(58 + R() * 40)}%`, '--d': `${r2(1.8 + R())}s`, '--delay': `${r2(-R() * 2.5)}s` }));
      break;
    }
    case 'sale': {
      const cc = ['#f59e0b', '#db2777', '#2563eb', '#16a34a', '#facc15', '#8b5cf6'];
      for (let side = 0; side < 2; side++) {
        const d = 6.2 + R() * 1.6, delay = -R() * d;
        for (let g = 0; g < (phone ? 2 : 3); g++) {
          P.push(actor(`fx-cannon ${side ? 'r' : 'l'}`, { '--d': `${r2(d)}s`, '--delay': `${r2(delay - g * 0.05)}s`, '--dx': `${Math.round((side ? -1 : 1) * (60 + g * 50 + R() * 30))}px`, '--up': `${Math.round((phone ? 0.35 : 0.42) * H + g * 30)}px` },
            `<i style="box-shadow:${scatterShadow(R, cc, 5, 26)}"></i>`));
        }
      }
      for (let i = 0; i < (phone ? 3 : 8); i++) P.push(rising(R, sideX(R, i), 50 + R() * 28, H * 0.4, TAG(i % 2 ? '%' : '₹', cc[i % 6]), { d: 8 + R() * 4 }));
      P.push(actor('fx-stripes tr', { '--d': '9s' }, '<i></i>', true));
      P.push(actor('fx-stripes bl', { '--d': '11s' }, '<i></i>', true));
      for (let i = 0; i < (phone ? 3 : 6); i++) Q.push(rising(R, 58 + R() * 40, 70 + R() * 25, h * 0.7, TAG(i % 2 ? '%' : '₹', '#fff', '#be185d'), { d: 5 + R() * 3 }));
      break;
    }
    default: break;
  }
  return { page: P, hero: Q };
}

/* ---------- engine ---------- */
let current = '';
function layerSize(el) { const r = el.getBoundingClientRect(); return { w: r.width || innerWidth, h: r.height || innerHeight }; }

function fill(el, list, max) {
  const still = reduced();
  const use = (still ? list.filter((a) => a.still) : list).slice(0, max);
  el.innerHTML = use.map((a) => a.html).join('');
  el.dataset.actors = String(use.length);
  el.classList.toggle('still', still);
}

/** Fill one layer (the page layer or a hero layer) for the given festival. */
function buildLayer(el, fest, kind) {
  if (!fest) { el.innerHTML = ''; el.dataset.actors = '0'; return; }
  const phone = isPhone();
  const R = rng(sessionSeed() ^ hash(fest + ':' + kind + ':' + (phone ? 'p' : 'd')));
  const size = layerSize(kind === 'hero' ? el : document.documentElement);
  const H = kind === 'hero' ? innerHeight : (window.innerHeight || size.h);
  const sc = recipe(fest, R, { phone, H, h: kind === 'hero' ? size.h : H });
  if (kind === 'hero') fill(el, sc.hero, HERO_MAX[phone ? 'phone' : 'pc']);
  else fill(el, sc.page, PAGE_MAX[phone ? 'phone' : 'pc']);
}

function pageLayer() {
  let el = document.getElementById('festFx');
  if (!el) {
    el = document.createElement('div');
    el.id = 'festFx'; el.className = 'fest-fx page'; el.setAttribute('aria-hidden', 'true');
    document.body.prepend(el);
  }
  return el;
}

/** Build (or clear) every festival layer. Call on festival change; hero layers are filled when their view renders. */
export function buildFx(fest) {
  current = FESTS.includes(fest) ? fest : '';
  buildLayer(pageLayer(), current, 'page');
  document.querySelectorAll('.fest-fx.hero-fx').forEach((el) => buildLayer(el, current, 'hero'));
}
/** Fill the hero layer(s) inside a freshly rendered view. */
export function fillHeroFx(root = document) {
  root.querySelectorAll('.fest-fx.hero-fx').forEach((el) => { buildLayer(el, current, 'hero'); el.classList.toggle('fx-paused', held); });
}
export const fxFest = () => current;

let lastW = 0, lastH = 0, rt = 0;
function onResize() {
  clearTimeout(rt);
  rt = setTimeout(() => {
    const w = innerWidth, h = innerHeight;
    if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 80) return; // ignore the phone URL-bar wobble
    lastW = w; lastH = h;
    if (current) buildFx(current);
  }, 300);
}
/* While the person is working (tapping, typing, scrolling, changing screens) the scene holds still;
   it plays again 1.2 s after the last action. Only the festival layers get a class: no page-wide restyle. */
let idleT = 0, held = false;
function hold() {
  if (!current) return;
  if (!held) { held = true; document.querySelectorAll('.fest-fx').forEach((el) => el.classList.add('fx-paused')); }
  clearTimeout(idleT);
  idleT = setTimeout(() => { held = false; document.querySelectorAll('.fest-fx').forEach((el) => el.classList.remove('fx-paused')); }, 1200);
}
let wired = false;
export function wireFx() {
  if (wired) return; wired = true;
  lastW = innerWidth; lastH = innerHeight;
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'hashchange']) addEventListener(ev, hold, { passive: true, capture: true });
  addEventListener('resize', onResize, { passive: true });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => buildFx(current));
}
