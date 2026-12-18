// Applied before first paint so there is no light/dark/colour/festival flash (external file because of the strict CSP).
// Keys: fmp.theme (light | dark; missing = Auto), fmp.accent (missing = Classic), fmp.fest (auto | off | a festival; missing = auto).
(function () {
  var d = document.documentElement;
  var ACCENTS = ['sunset', 'ocean', 'forest', 'royal', 'rose', 'mint', 'gold'];
  var FESTS = ['newyear', 'sankranti', 'tiranga', 'holi', 'rakhi', 'ganesh', 'durga', 'diwali', 'christmas', 'monsoon', 'sale'];

  /* ---------- festival dates: the MAIN day of each festival. Add later years here. ----------
     Window rule (days before, days after the main day) is in fmpFestNow below. */
  var DATES = {
    rakhi:  ['2027-08-17', '2028-08-05', '2029-08-23', '2030-08-13'],               // Raksha Bandhan        -2 .. +1
    holi:   ['2027-03-22', '2028-03-11', '2029-03-01', '2030-03-20'],               // Holi (Dhulandi)       -5 .. +1
    ganesh: ['2027-09-04', '2028-08-23', '2029-09-11', '2030-09-01'],               // Ganesh Chaturthi      -2 .. +10
    durga:  ['2027-10-10', '2028-09-27', '2029-10-16', '2030-10-06'],               // Vijaya Dashami        -11 .. +1
    diwali: ['2026-11-08', '2027-10-29', '2028-10-17', '2029-11-05', '2030-10-26']  // Diwali (Lakshmi Puja) -10 .. +4
  };

  /** One source of truth for the automatic festival look ('' when none). Uses the device's local date. */
  window.fmpFestNow = function (now) {
    var n = now || new Date();
    var T = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
    var md = (n.getMonth() + 1) * 100 + n.getDate();
    function near(list, before, after) {
      for (var i = 0; i < list.length; i++) {
        var p = list[i].split('-'), x = new Date(+p[0], +p[1] - 1, +p[2]).getTime();
        // compare whole days (DST-safe): round the difference
        var diff = Math.round((T - x) / 864e5);
        if (diff >= -before && diff <= after) return true;
      }
      return false;
    }
    if (md >= 1231 || md <= 103) return 'newyear';            // 31 Dec - 3 Jan
    if (md >= 1218 && md <= 1230) return 'christmas';         // 18 - 30 Dec
    if (md >= 110 && md <= 116) return 'sankranti';           // 10 - 16 Jan (Sankranti, Lohri, Pongal)
    if (md === 126 || md === 815) return 'tiranga';           // Republic Day / Independence Day always win
    if (near(DATES.rakhi, 2, 1)) return 'rakhi';
    if ((md >= 122 && md <= 127) || (md >= 811 && md <= 816)) return 'tiranga';
    if (near(DATES.holi, 5, 1)) return 'holi';
    if (near(DATES.ganesh, 2, 10)) return 'ganesh';
    if (near(DATES.durga, 11, 1)) return 'durga';
    if (near(DATES.diwali, 10, 4)) return 'diwali';
    if (md >= 701 && md <= 731) return 'monsoon';             // July
    return '';
  };
  window.FMP_LOOK = { ACCENTS: ACCENTS, FESTS: FESTS };

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }

  // one-time move from the old settings (fmp.mode = light|dark|system, 10 old colour names)
  // the old light/dark key is moved whenever it shows up (an old open tab may still write it)
  var oldMode = get('fmp.mode');
  if (oldMode !== null) { if (oldMode === 'light' || oldMode === 'dark') put('fmp.theme', oldMode); else put('fmp.theme', null); put('fmp.mode', null); }
  if (get('fmp.lookv') !== '2') {
    var OLD = { royal: null, emerald: 'mint', saffron: 'sunset', rose: 'rose', ocean: 'ocean', sunset: 'sunset', aurora: 'mint', grape: 'royal', forest: 'forest', midnight: 'ocean' };
    var oa = get('fmp.accent');
    if (oa && Object.prototype.hasOwnProperty.call(OLD, oa)) put('fmp.accent', OLD[oa]);
    put('fmp.lookv', '2');
  }

  try {
    var m = get('fmp.theme');
    var dark = m === 'dark' || (m !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    d.setAttribute('data-theme', dark ? 'dark' : 'light');
    var a = get('fmp.accent');
    if (a && ACCENTS.indexOf(a) >= 0) d.setAttribute('data-accent', a); else d.removeAttribute('data-accent');
    var f = get('fmp.fest') || 'auto';
    var F = f === 'auto' ? window.fmpFestNow() : (f === 'off' ? '' : f);
    if (F && FESTS.indexOf(F) >= 0) d.setAttribute('data-fest', F); else d.removeAttribute('data-fest');
  } catch (e) { /* storage or matchMedia blocked */ }
})();
