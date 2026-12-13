// Applied before first paint so there is no light/dark flash (external file for the strict CSP).
try {
  var m = localStorage.getItem('fmp.mode') || 'system';
  var a = localStorage.getItem('fmp.accent') || 'royal';
  document.documentElement.dataset.theme = m === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : m;
  document.documentElement.dataset.accent = a;
} catch (e) { /* storage blocked */ }
