/* Settings, language, learner profiles and progress (localStorage); recordings and own sheets (IndexedDB).
   Everything is on this device. If the family turns sync on, js/sync.js copies progress and the recordings
   to the family's own private storage. Own sheets always stay here. */
(function () {
  'use strict';
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { var s = JSON.stringify(v); localStorage.setItem(k, s); return s; } catch (e) { console.warn('save failed', e); } }
  function rid() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
  var S = window.S = load('study.settings', {}); delete S.sheetSize; // a size chosen before the print filled the page by itself
  if (!S.lang) S.lang = document.documentElement.lang.slice(0, 2);
  if (!S.device) S.device = rid(); else if (S.goals == null) S.goals = 0;
  if (S.goals == null) S.goals = 1; if (!S.goals) (window.INSTRUMENTS || []).forEach(function (i) { if (i.was) i.goal = { min: i.was }; });

  /* A learner's data. Every part carries what is needed to join two devices' copies without losing anything:
     set {level:{piano:'beginner'}, min, days, t}   done {"guitar/1/2": {d, t}}   checks {"guitar/1/0": {on, t}}
     log {"2026-01-31": {s:{device: seconds}, r:{device: recordings}, i:{item: 1}, p:{device: seconds with keys pressed on a connected piano}, g:[changed, the goal of that day in minutes]}}
     grades {"guitar/<piece>": {best, last, n:{device: tries}, t, h:[[time, score]]}}   review {key: {due, days, t}}
     start {course: {week, t}}   plan {day: {course: {items, t}}} */
  /* takes {id: {key, at, secs, score, type, ext, from, a, b, up, del, t}}   sum (Coach.facts) says what was heard, for the day's summary; notes {id: {kind, text, by, at, take, mark, seen, t}}: from the family
     gone in a take: deleted for good together with its grade, on every device, see Takes.drop and undo() (2 was written for one evening in 2026 and means the same)
     focus {"guitar/<piece>": {a, b, kind, speed, ok, tries, t}}: bars still to repair; {"guitar": {w, s, ok, t}}: a session to repeat; {"boss/guitar/<monday>": {id, won, t}}
     events {<event id>: {on, steps, pieces, status, result, t}}   plays: see js/real.js; mic 1 = heard through the microphone
     zero {all: {t, d}}: the learner began again from zero at that moment, on day d, see since() */
  var PARTS = ['set', 'done', 'checks', 'log', 'grades', 'review', 'start', 'plan', 'takes', 'notes', 'focus', 'events', 'plays', 'zero'];
  function blank() { var o = {}; PARTS.forEach(function (k) { o[k] = {}; }); return o; }
  function fill(o) { var b = blank(); PARTS.forEach(function (k) { if (o && o[k] && typeof o[k] === 'object') b[k] = o[k]; }); for (var k in o || {}) if (!(k in b) && o[k] && typeof o[k] === 'object') b[k] = o[k]; return b; }
  function newer(a, b) { return !a ? b : !b ? a : (b.t || 0) > (a.t || 0) ? b : a; }
  function union(a, b, f) { var o = {}, k; a = a || {}; b = b || {}; for (k in a) o[k] = k in b ? f(a[k], b[k]) : a[k]; for (k in b) if (!(k in o)) o[k] = b[k]; return o; }
  var max = Math.max;
  /* A learner who begins again from zero: everything older is left out wherever it turns up, also when a device that was away for long, or that still
     runs an older version of the app, brings it back. What has a time is judged by its time. The practice log of that very day counts only with the
     mark z, which this device gives to what it writes down after the new beginning. Goals, name, own sheets, competitions and messages stay. */
  function zero(p) { var z = p && p.zero && p.zero.all; return z && z.t ? z : null; }
  function sealed(f) { Object.keys(f.profiles).forEach(function (id) { var p = f.profiles[id].data, z = zero(p), l = z && p.log && p.log[z.d]; if (l) l.z = z.t; }); }
  function since(p, z) {
    if (!z) return p; var o = {}, k; for (k in p) o[k] = p[k];
    function only(k, f) { var r = {}; Object.keys(p[k] || {}).forEach(function (i) { if (f(p[k][i], i)) r[i] = p[k][i]; }); o[k] = r; }
    ['done', 'checks', 'review', 'start', 'focus'].forEach(function (k) { only(k, function (x) { return (x.t || 0) > z.t; }); });
    ['takes', 'plays'].forEach(function (k) { only(k, function (x) { return x.at > z.t; }); }); only('notes', function (x) { return !x.take || x.at > z.t; });
    only('log', function (x, d) { return d > z.d || d === z.d && x.z === z.t; });
    only('plan', function (x, d) { return d > z.d || d === z.d && Object.keys(x).some(function (c) { return x[c].t > z.t; }); });
    only('grades', function (g) { return (g.t || 0) > z.t; });
    Object.keys(o.grades).forEach(function (k) {
      var g = o.grades[k], h = (g.h || []).filter(function (x) { return x[0] > z.t; }); if (h.length === (g.h || []).length) return; if (!h.length) { delete o.grades[k]; return; }
      o.grades[k] = Object.assign({}, g, { best: max.apply(null, h.map(function (x) { return x[1]; })), last: h[h.length - 1][1], n: {}, h: h });
    });
    return o;
  }
  // A recording that was deleted together with its grade: the grade leaves the history of the piece, also when another device that did not know of it yet
  // brings it back. The best is worked out anew only if it came from a deleted one, because the history holds the last 30 tries only.
  function undo(o) {
    var out = {}; Object.keys(o.takes || {}).forEach(function (id) { var m = o.takes[id]; if (m.gone && m.score != null) (out[m.key] = out[m.key] || {})[m.at] = m.score; });
    Object.keys(out).forEach(function (k) {
      var g = o.grades[k], x = out[k], h, top; if (!g) return; h = (g.h || []).filter(function (z) { return !(z[0] in x); }); if (!h.length) { delete o.grades[k]; return; }
      top = max.apply(null, h.map(function (z) { return z[1]; })); if (h.length === g.h.length && !(g.t in x) && !(g.best > top && Object.keys(x).some(function (z) { return x[z] === g.best; }))) return;
      o.grades[k] = Object.assign({}, g, { h: h, best: g.best > top && !Object.keys(x).some(function (z) { return x[z] >= g.best; }) ? g.best : top }, g.t in x ? { last: h[h.length - 1][1], t: h[h.length - 1][0] } : {});
    });
    return o;
  }
  // the newer account of a recording counts, but deleted is deleted
  function take2(x, y) { var n = newer(x, y), g = x.gone && y.gone ? Math.min(x.gone, y.gone) : x.gone || y.gone; return !g || n.gone === g && n.up >= max(x.up || 0, y.up || 0) ? n : Object.assign({}, n, { gone: g, del: true, up: n.gone ? n.up || 0 : max(x.up || 0, y.up || 0) }); }
  function mergeP(a, b) {
    a = fill(a); b = fill(b); var zs = union(a.zero, b.zero, newer), z = zero({ zero: zs }); a = since(a, z); b = since(b, z);
    var o = {
      zero: zs,
      set: newer(Object.keys(a.set).length ? a.set : null, Object.keys(b.set).length ? b.set : null) || {}, done: union(a.done, b.done, newer), checks: union(a.checks, b.checks, newer), review: union(a.review, b.review, newer), start: union(a.start, b.start, newer), takes: union(a.takes, b.takes, take2), notes: union(a.notes, b.notes, newer), focus: union(a.focus, b.focus, newer), events: union(a.events, b.events, newer), plays: union(a.plays, b.plays, newer),
      log: union(a.log, b.log, function (x, y) { var o = { s: union(x.s, y.s, max), r: union(x.r, y.r, max), i: union(x.i, y.i, max) }; if (x.p || y.p) o.p = union(x.p, y.p, max); if (x.g || y.g) o.g = !x.g || y.g && (y.g[0] > x.g[0] || y.g[0] === x.g[0] && y.g[1] > x.g[1]) ? y.g : x.g; if (x.z || y.z) o.z = max(x.z || 0, y.z || 0); return o; }),
      // v: the rule of js/grade.js the grades were worked out by; two rules are never mixed, the newer one stays
      grades: union(a.grades, b.grades, function (x, y) {
        var n = newer(x, y), h = {}, vx = x.v || 0, vy = y.v || 0, l = vx === vy ? [x, y] : [vx > vy ? x : y]; if (l.length < 2) n = l[0]; l.forEach(function (g) { (g.h || []).forEach(function (z) { if (!h[z[0]] || z[1] > h[z[0]][1]) h[z[0]] = z; }); });
        var o = { best: max.apply(null, l.map(function (g) { return g.best; }).concat(0)), last: h[n.t] ? h[n.t][1] : n.last, t: n.t, name: n.name || x.name || y.name, n: union(x.n, y.n, max), h: Object.keys(h).sort().map(function (k) { return h[k]; }).slice(-30) }; if (vx || vy) o.v = Math.max(vx, vy); return o;
      }),
      // whichever device planned the day first keeps its plan
      plan: union(a.plan, b.plan, function (x, y) { return union(x, y, function (p, q) { return p.t <= q.t ? p : q; }); })
    };
    // parts written by a newer version of the app are kept, not dropped
    [a, b].forEach(function (x) { for (var k in x) if (PARTS.indexOf(k) < 0) o[k] = union(a[k], b[k], newer); });
    // an older version of the app leaves out v and brings back a best of the old rule: put right from the recordings themselves
    Object.keys(o.grades).forEach(function (k) {
      var g = o.grades[k], v = 0, h = g.h || []; if (g.v || !h.length) return; var l = Object.keys(o.takes).map(function (id) { return o.takes[id]; }).filter(function (m) { return m.key === k && m.v && m.score != null; });
      if (h.every(function (z) { return l.some(function (m) { if (m.score === z[1]) { v = Math.max(v, m.v); return true; } }); })) { g.v = v; g.best = max.apply(null, h.map(function (z) { return z[1]; })); }
    });
    return undo(o);
  }
  function mergeF(a, b) { return { profiles: union(a.profiles, b.profiles, function (x, y) { var n = newer(x, y); var o = { name: n.name, t: n.t, del: n.del, data: mergeP(x.data, y.data) }; if (x.c || y.c) o.c = x.c || y.c; return o; }) }; }
  function canon(x) { return JSON.stringify(x, function (k, v) { return v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce(function (o, z) { o[z] = v[z]; return o; }, {}) : v; }); }

  var F = window.Family = load('study.family', null);
  if (!F || !F.profiles) {
    F = window.Family = { profiles: {} }; var id0 = rid(), d0 = blank(), old = load('study.progress', null);
    if (old) Object.keys(old.done || {}).forEach(function (k) { d0.done[k] = { d: old.done[k], t: 1 }; });
    F.profiles[id0] = { name: '', t: 0, c: Date.now(), data: d0 }; S.who = id0;
  }
  Object.keys(F.profiles).forEach(function (id) { var x = F.profiles[id]; x.data = undo(since(fill(x.data), zero(x.data))); });
  // in the order they were added (c), so that "Learner 1" stays Learner 1; learners from before c existed come first
  // hardly a minute on the clock and nothing else
  function idle(d) { d = fill(d); return !['done', 'grades', 'takes', 'plays', 'notes'].some(function (k) { return Object.keys(d[k]).length; }) && Object.keys(d.log).reduce(function (n, k) { var s = d.log[k].s || {}; return Object.keys(s).reduce(function (m, x) { return m + s[x]; }, n); }, 0) < 60; }
  // a first learner that a joined browser of an early version (without c) brought along, never named and never used, is not shown beside the others
  function stray(k) { var x = F.profiles[k]; return k !== S.who && !x.c && !x.name && !x.t && idle(x.data); }
  function live() { var l = Object.keys(F.profiles).filter(function (k) { return !F.profiles[k].del; }), real = l.filter(function (k) { return !stray(k); }); return (real.length ? real : l).sort(function (a, b) { return (F.profiles[a].c || 0) - (F.profiles[b].c || 0) || (a < b ? -1 : 1); }); }
  function pick(id) {
    var l = live(); if (!F.profiles[id] || F.profiles[id].del) id = l[0];
    if (!id) { id = rid(); F.profiles[id] = { name: '', t: Date.now(), c: Date.now(), data: blank() }; }
    S.who = id; F.profiles[id].data = fill(F.profiles[id].data); window.P = F.profiles[id].data;
  }
  pick(S.who);
  function tidy() { return Object.keys(F.profiles).filter(function (id) { var x = F.profiles[id]; return !x.del && x.data && x.data.set && x.data.set.min && Day.tidy(x.data); }).length; }
  // take over a joined copy without replacing the objects that pages hold on to
  function adopt(m) {
    Object.keys(m.profiles).forEach(function (id) { var x = m.profiles[id], y = F.profiles[id]; if (!y) { F.profiles[id] = x; return; } y.name = x.name; y.t = x.t; if (x.c) y.c = x.c; if (x.del) y.del = x.del; else delete y.del; y.data = y.data || {}; Object.keys(x.data).forEach(function (k) { y.data[k] = x.data[k]; }); });
    tidy(); window.Family = F; pick(S.who);
  }
  // another tab may have saved in the meantime: join with it instead of writing over it
  var saveT, mineRaw = localStorage.getItem('study.family');
  function saveF() {
    sealed(F); var raw = null; try { raw = localStorage.getItem('study.family'); if (raw && raw !== mineRaw) { var o = JSON.parse(raw); if (o && o.profiles) adopt(mergeF(F, o)); } } catch (e) { console.warn(e); }
    mineRaw = save('study.family', F) || mineRaw;
  }
  function lost() { var n = 0; Object.keys(F.profiles).forEach(function (id) { var x = (F.profiles[id].data || {}).takes || {}; Object.keys(x).forEach(function (k) { if (x[k].gone) n++; }); }); return n; }
  var stale = {}; function zeros() { return Object.keys(F.profiles).map(function (id) { var z = zero(F.profiles[id].data); return z ? id + z.t : ''; }).join(); }
  window.Store = {
    // light or dark as the device is set, until the learner chooses
    dark: function () { return S.theme ? S.theme === 'dark' : !!window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches; },
    settings: function () { save('study.settings', S); document.documentElement.setAttribute('data-theme', Store.dark() ? 'dark' : 'light'); var bar = document.querySelector('meta[name=theme-color]'); if (bar) bar.content = Store.dark() ? '#3a0f27' : '#4a1231'; document.documentElement.lang = S.lang === 'zh' ? 'zh-Hans' : S.lang; },
    // save soon, and tell sync; true: only save, 'clock': the minutes can wait a little
    progress: function (quiet) { clearTimeout(saveT); saveT = setTimeout(saveF, 200); if (quiet !== true && window.Sync) Sync.changed(quiet !== 'clock'); },
    now: function () { clearTimeout(saveT); saveF(); save('study.settings', S); },
    live: live, pick: function (id) { pick(id); Store.settings(); }, idle: idle, fill: fill, rid: rid, canon: canon, merge: mergeF,
    name: function (id) { return F.profiles[id].name || t('learner') + ' ' + (live().indexOf(id) + 1); },
    add: function (name) { var id = rid(); F.profiles[id] = { name: name || '', t: Date.now(), c: Date.now(), data: blank() }; pick(id); Store.now(); Store.progress(); return id; },
    remove: function (id) { F.profiles[id] = { name: '', t: Date.now(), del: true, data: blank() }; if (S.who === id) pick(); Store.now(); Store.progress(); },
    absorb: function (remote) {
      sealed(F); var before = canon(F), zs = zeros(), ls = lost(), m = mergeF(F, remote);
      // files that belong to what is left out: js/sync.js removes them
      Object.keys(remote.profiles).forEach(function (id) { var z = zero(m.profiles[id].data), d = remote.profiles[id].data || {}; if (z) ['takes', 'plays'].forEach(function (k) { Object.keys(d[k] || {}).forEach(function (i) { var x = d[k][i]; if (x.up && !(x.at > z.t)) stale[k + id + i] = { who: id, id: i, m: k === 'takes' ? x : null }; }); }); });
      adopt(m); Store.now(); if (zeros() !== zs) Store.sweep(true); else if (lost() !== ls) Store.sweep(); return canon(F) !== before;
    },
    // was this made before the learner began again from zero?
    past: function (who, at) { var z = F.profiles[who] && zero(F.profiles[who].data); return !!z && !(at > z.t); }, stale: stale,
    // recordings and piano playing on this device that are older than the new beginning, and recordings that were deleted on another device
    sweep: function (begun) {
      var n = 0; return Promise.all([Takes, Plays].map(function (db) { return db.all().then(function (l) { return Promise.all(l.map(function (x) { if (Store.past(x.who || S.who, x.at) || db === Takes && ((((F.profiles[x.who || S.who] || {}).data || {}).takes || {})[x.rid] || {}).gone) { n++; return db.del(x.id); } })); }); })).then(function () { if ((n || begun === true) && Sync.onnews) Sync.onnews(begun === true); return n; }).catch(function (e) { console.warn(e); });
    },
    day: function (d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); },
    addDays: function (n, from) { var d = from ? new Date(from + 'T12:00') : new Date(); d.setDate(d.getDate() + n); return Store.day(d); }
  };
  Store.settings();
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (!S.theme) { Store.settings(); dispatchEvent(new Event('devicelook')); } }); } catch (e) {}
  /* Languages. English and Vietnamese stand side by side in js/texts.js and in the lessons ({en, vi}).
     Chinese and Spanish have files of their own, read only by those who chose them: js/lang-<zh|es>.js (buttons and messages) and
     content/lang/<zh|es>/<folder of content>.json (lessons), where the English text is the key. A text that is missing there shows in English;
     node tools/check_lang.js lists them. "English|Vietnamese" is the key where one English word has two meanings. */
  var WORDS = window.WORDS = window.WORDS || {}, OWN = { zh: 1, es: 1 }, HAS = /^content\/(guitar|piano-intermediate|piano|sheets|events)\//, asked = {};
  function own() { return OWN[S.lang] && WORDS[S.lang]; }
  window.Lang = {
    all: [['en', 'English'], ['zh', 'Chinese 中文'], ['es', 'Spanish'], ['vi', 'Vietnamese']],
    // the words of a language that was just chosen
    load: function (l) { return !OWN[l] || WORDS[l] ? Promise.resolve() : new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'js/lang-' + l + '.js?v=' + App.version; s.onload = function () { ok(); }; s.onerror = function () { s.remove(); no(new Error('language ' + l)); }; document.body.appendChild(s); }); },
    // before a content file is shown: its texts in the chosen language. Without a connection they stay English and are asked for again next time.
    need: function (url) {
      var m = HAS.exec(url), l = S.lang, u; if (!m || !own()) return Promise.resolve(); u = 'content/lang/' + l + '/' + m[1] + '.json';
      return asked[u] || (asked[u] = fetch(u + '?v=' + App.version).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }).then(function (o) { Object.assign(WORDS[l].text, o); }).catch(function (e) { console.warn(e); delete asked[u]; }));
    },
    // for dates and times
    get loc() { return { zh: 'zh-CN', es: 'es-419', vi: 'vi' }[S.lang] || 'en'; },
    // Monday to Sunday
    days: function (long) { return { zh: '一二三四五六日'.split(''), es: long ? ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'] : ['L', 'M', 'X', 'J', 'V', 'S', 'D'], vi: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] }[S.lang] || (long ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']); },
    // marks between two texts: Chinese has its own, without a space
    mark: function (m) { return S.lang === 'zh' ? { '. ': '。', '.': '。', ', ': '，', ': ': '：', ':': '：', ' (': '（', ')': '）', ' ': '' }[m] : m; },
    // a date that opens a line: Spanish and Vietnamese write days and months small elsewhere
    big: function (s) { return s.charAt(0).toUpperCase() + s.slice(1); },
    // a text written in the code as [English, Vietnamese]
    two: function (x) { return L({ en: x[0], vi: x[1] }); },
    // a name that stands once for all languages, such as a composer: Chinese readers get it in their own characters too
    name: function (x) { var w = own(); return typeof x === 'string' && w && w.text[x] || L(x); }
  };
  // Chinese lines may break between any two characters: a number stays with its unit (10 分钟, 第 1 乐章)
  function knit(s) { return S.lang !== 'zh' ? s : s.replace(/第 (?=\d)/g, '第\u00a0').replace(/(\d) ([分小乐年美])([钟节章级时元])/g, '$1\u00a0$2\u2060$3').replace(/(\d) (?=[分周天月日年级首品弦指拍次秒个号](?![\u4e00-\u9fff]))/g, '$1\u00a0'); }
  // the App Store version of our own app: everything is inside the app, sync goes through iCloud (js/shop.js). A text that would be untrue there has a twin with _s
  window.SHOP = !!window.MUSIC_STORE;
  // some words differ in our own app: _m on a Mac, _v on Apple Vision Pro, _s in the App Store version, _a in every own app
  var host = window.MusicNative && MusicNative.host, ENDS = [host === 'mac' && '_m', host === 'vision' && '_v', SHOP && '_s', window.MusicNative && '_a'].filter(Boolean);
  function twin(k) { for (var i = 0; i < ENDS.length; i++) if (TX[k + ENDS[i]]) return k + ENDS[i]; return k; }
  window.t = function (k, v) { k = twin(k); var w = own(), x = TX[k] || [k, k], s = w && w.ui[k] || x[S.lang === 'vi' ? 1 : 0]; if (v) for (var z in v) s = s.split('{' + z + '}').join(v[z]); return knit(s).replace(/ × /g, '\u00a0×\u00a0'); };
  window.L = function (o) { var w; return o == null ? '' : typeof o !== 'object' ? String(o) : o[S.lang] || (w = own()) && knit(w.text[o.en + '|' + o.vi] || w.text[o.en] || '') || o.en || ''; };
  window.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.md = function (o) { return esc(L(o)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); };
  // a work's number stays in one line with its letters: K. 545, Op. 100, No. 1
  // Chinese has no spaces: marks between its words let a long title break there, and never before a comma
  var words = null; function apart(x) { if (S.lang !== 'zh' || !window.Intl || !Intl.Segmenter) return x; words = words || new Intl.Segmenter('zh', { granularity: 'word' }); return Array.from(words.segment(x), function (w) { return w.segment; }).join('\u200b').replace(/\u200b(?=[^\u3400-\u9fff])|([^\u3400-\u9fff，。、；：！？》）])\u200b/g, '$1'); }
  window.Whole = function (x) { return apart(x.replace(/(^|[\s(》）])(K\.|Op\.|No\.|WoO|BWV|Anh\.|số|n\.º) (?=\d)/g, '$1$2\u00a0').replace('BWV Anh', 'BWV\u00a0Anh').replace(/(Op\.\u00a0\d+) (?=(No\.|số|n\.º))/g, '$1\u00a0').replace(/\b([A-Z]\.) (?=[A-Z])/g, '$1\u00a0').replace(/(ô) (?=nhịp)/gi, '$1\u00a0').replace(/(\d) (to|a|đến|到) (?=\d)/g, '$1\u00a0$2\u00a0').replace(/》(?=[A-Z])/g, '》\u200b')); };
  // "G" in English and Chinese, "G (Sol)" in Vietnamese, "Sol (G)" in Spanish
  var DO = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  window.noteLabel = function (name) { return S.lang === 'vi' && Music.SOLFA[name[0]] ? name + ' (' + Music.SOLFA[name[0]] + name.slice(1) + ')' : S.lang === 'es' && DO[name[0]] ? DO[name[0]] + name.slice(1) + ' (' + name + ')' : name; };
  // the short name on the sheet: Spanish readers know the notes as Do, Re, Mi
  window.noteShort = function (name) { return S.lang === 'es' && DO[name[0]] ? DO[name[0]] + name.slice(1) : name; };

  // ------------------------------------------------------------------ the practice day
  function sum(o) { var n = 0; for (var k in o || {}) n += o[k]; return n; }
  function entry(d, p) { p = p || P; var l = p.log[d] = p.log[d] || {}; l.s = l.s || {}; l.r = l.r || {}; l.i = l.i || {}; return l; }
  window.Day = {
    // a learner's own numbers, else those of the learner's course, else (nothing chosen yet) those of the course on screen
    // The main goal is the week: a number of minutes, on days that the learner chooses. With an hour a day four days are enough, else five.
    // One rule for every instrument and every level, from beginner to professional: a new course gets it without a line of its own.
    // raw: as it is saved, also when that is a number from before the choices were the same everywhere
    goal: function (p, raw) {
      p = p || P; var c = p.set.course, f = (window.INSTRUMENTS || []).filter(function (x) { return x.id === c; })[0], min = p.set.min || ((f || {}).goal || Day.def || Day.start).min, wd; if (!raw) min = Day.near(min); wd = p.set.wd && p.set.wd.length ? p.set.wd : Day.usual(Day.suggest(min));
      return { min: min, days: wd.length, wd: wd, total: min * wd.length };
    },
    // the minutes to choose from, the same for every instrument, level and learner
    mins: [15, 30, 45, 60],
    near: function (n) { return Day.mins.reduce(function (a, b) { return Math.abs(b - n) < Math.abs(a - n) ? b : a; }); },
    // a learner who still has another number goes on with the nearest choice; past days and weeks keep the goal they had. The time stamp hardly moves, so that a newer choice from another device stays
    tidy: function (p) { var m = p.set.min; if (!m || Day.mins.indexOf(m) >= 0) return false; ['log', 'plan'].forEach(function (k) { p[k] = p[k] || {}; }); Day.keepGoal(p); p.set = Object.assign({}, p.set, { min: Day.near(m), t: (p.set.t || 0) + 1 }); return true; },
    // for a course that names no minutes of its own
    start: { min: 30 },
    suggest: function (min) { return min >= 60 ? 4 : 5; },
    // weekdays as numbers, 0 is Monday
    usual: function (n) { return [[0], [0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]][n]; },
    dow: function (d) { return (new Date(d + 'T12:00').getDay() + 6) % 7; },
    on: function (d, p) { return Day.goal(p).wd.indexOf(Day.dow(d)) >= 0; },
    // the week of a day, Monday to Sunday: what was practiced on any day counts, also on a day off
    week: function (d, p) {
      d = d || Store.day(); var g = Day.goal(p), now = Store.day(), from = Store.addDays(-Day.dow(d), d), w = { from: from, secs: 0, played: 0, days: [], goal: g, total: Day.totalOf(from, p) };
      for (var k = 0; k < 7; k++) { var x = Store.addDays(k, from), s = Day.secs(x, p), st = x > now ? 'none' : Day.state(x, p); w.secs += s; if (s >= 60) w.played++; w.days.push({ d: x, secs: s, st: st, on: g.wd.indexOf(k) >= 0, now: x === now, later: x > now }); }
      w.done = w.secs >= w.total * 57; w.left = Math.max(0, w.total - Math.floor(w.secs / 60)); return w;
    },
    // the total that a week had, also after the goal was changed later: past is a list of [first day of the week of the change, the total until then]
    totalOf: function (from, p) { var l = ((p || P).set.past || []).filter(function (x) { return x[0] > from; })[0]; return l ? l[1] : Day.goal(p).total; },
    // weeks in a row with the total reached; the running week counts as soon as it is reached and never breaks the row
    weeks: function (p) { var n = Day.week(null, p).done ? 1 : 0, d = Store.addDays(-7); while (n < 520 && Day.week(d, p).done) { n++; d = Store.addDays(-7, d); } return n; },
    // a new number of minutes, or other days. Days that the app chose follow the minutes; days that the learner chose stay as they are
    setMin: function (min, p, more) {
      p = p || P; Day.keepGoal(p); var g = Day.goal(p), was = Day.suggest(g.min), n = Day.suggest(min), wd = p.set.wd;
      if (wd && wd.length === was && n !== was) wd = wd.join() === Day.usual(was).join() ? Day.usual(n) : n < was ? wd.slice(0, n) : Day.usual(7).filter(function (k) { return wd.indexOf(k) >= 0; }).concat(Day.usual(7).filter(function (k) { return wd.indexOf(k) < 0; }).slice(0, n - was)).sort();
      p.set = Object.assign({}, p.set, { min: min, days: wd ? wd.length : n, t: Date.now() }, wd ? { wd: wd } : {}, more || {});
    },
    setDays: function (wd, p) { p = p || P; if (!wd.length) return false; Day.keepGoal(p); wd = wd.slice().sort(); p.set = Object.assign({}, p.set, { min: Day.goal(p).min, wd: wd, days: wd.length, t: Date.now() }); return true; },
    secs: function (d, p) { return sum(((p || P).log[d || Store.day()] || {}).s); },
    recs: function (d, p) { p = p || P; d = d || Store.day(); var n = sum((p.log[d] || {}).r); return n && Day.wiped(d, p) ? 0 : n; },
    // every recording of that day was deleted together with its grade, and nothing was played on a connected piano for a minute: the day has no recording any more
    wiped: function (d, p) {
      var on = function (m) { return Store.day(new Date(m.at)) === d; }, l = Object.keys(p.takes).map(function (k) { return p.takes[k]; }).filter(on); if (!l.some(function (m) { return m.gone; })) return false;
      // (an earlier try of the same piece, whose recording was replaced, still counts if it has a grade)
      return !l.some(function (m) { return !m.gone && (!m.del || m.score != null && (!m.sum || m.sum.w)); }) && !Object.keys(p.plays).some(function (k) { var m = p.plays[k]; return !m.del && m.secs >= 60 && on(m); });
    },
    // recorded on that day, and not only by tries that were deleted since
    has: function (item, d) { d = d || Store.day(); if (!((P.log[d] || {}).i || {})[item]) return false; var l = Object.keys(P.takes).map(function (k) { return P.takes[k]; }).filter(function (m) { return m.key === item && Store.day(new Date(m.at)) === d; }); return !l.length || l.some(function (m) { return !m.gone; }); },
    goalOn: function (d, p) { var l = (p || P).log[d] || {}; return l.g && d !== Store.day() ? l.g[1] : Day.goal(p).min; },
    // before the goal changes: the days so far keep the one they had
    keepGoal: function (p) { p = p || P; var n = Day.goal(p, true).min, d = Store.day(), mon = Store.addDays(-Day.dow(d)), past = p.set.past || [];
      if (!past.length || past[past.length - 1][0] !== mon) p.set = Object.assign({}, p.set, { past: past.concat([[mon, Day.goal(p, true).total]]).slice(-30) });
      Object.keys(p.log).forEach(function (k) { if (k < d && !p.log[k].g) p.log[k].g = [Date.now(), n]; });
      // nothing was practiced yet today: the plan is made anew for the new goal
      if (Day.secs(d, p) < 60 && !Day.recs(d, p)) Object.keys(p.plan[d] || {}).forEach(function (k) { p.plan[d][k] = { items: [], t: Date.now() }; }); },
    tick: function (n) { var l = entry(Store.day()), was = l.s[S.device] || 0; l.s[S.device] = was + n; if (Math.floor(was / 60) !== Math.floor((was + n) / 60)) Store.progress('clock'); else if (Math.floor(was / 10) !== Math.floor((was + n) / 10)) Store.progress(true); },
    real: function (n) { var l = entry(Store.day()); l.p = l.p || {}; l.p[S.device] = (l.p[S.device] || 0) + n; Store.progress(true); },
    reals: function (d, p) { return sum(((p || P).log[d || Store.day()] || {}).p); },
    mark: function (item) { entry(Store.day()).i[item] = 1; Store.progress(); },
    recorded: function (item, d, p) { var l = entry(d || Store.day(), p); l.r[S.device] = (l.r[S.device] || 0) + 1; if (item) l.i[item] = 1; Store.progress(); },
    // full: the time goal and a recording; "norec": the lesson had nothing to record; without a recording a day stays "part", whatever the reason
    state: function (d, p) { var s = Day.secs(d, p), l = (p || P).log[d] || {}; if (s >= Day.goalOn(d, p) * 57 && (Day.recs(d, p) || (l.i || {}).norec)) return 'full'; return s >= 60 || Day.recs(d, p) ? 'part' : 'none'; }
  };
  if (tidy()) { pick(S.who); Store.progress(true); }

  // pages glide only for those who want movement
  window.When = function (x) { var d = new Date(x); return S.lang === 'vi' ? d.toLocaleTimeString('vi', { hour: '2-digit', minute: '2-digit' }) + ', ' + d.toLocaleDateString('vi') : d.toLocaleString(Lang.loc, { dateStyle: 'medium', timeStyle: 'short' }); };
  window.Glide = function () { return matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'; };
  // iPhone and iPad can break off a write when the app is left: it is done again when the app is back
  function again(fn, n) {
    return fn().catch(function (e) { if (!n) throw e; return new Promise(function (ok) { if (!document.hidden) return setTimeout(ok, 1500); document.addEventListener('visibilitychange', function f() { if (document.hidden) return; document.removeEventListener('visibilitychange', f); setTimeout(ok, 500); }); }).then(function () { return again(fn, n - 1); }); });
  }
  // One database that never changes its version: raising it would wait for every other open tab of the app.
  // Recordings, own sheets and piano playing from the two earlier databases are moved over, as soon as no old tab holds them.
  var NAMES = ['takes', 'sheets', 'plays'], dbp, stamp = 0;
  function open(base) {
    return new Promise(function (ok, no) {
      var r = indexedDB.open(base); r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
      r.onupgradeneeded = function () { if (base !== 'music-data') return r.transaction.abort(); NAMES.forEach(function (n) { r.result.createObjectStore(n, { keyPath: 'id', autoIncrement: true }); }); };
    });
  }
  function req(d, name, mode, fn) { return new Promise(function (ok, no) { var x = d.transaction(name, mode), q = fn(x.objectStore(name)); x.oncomplete = function () { ok(q.result); }; x.onerror = x.onabort = function () { no(x.error || q.error); }; }); }
  function move(d, base) {
    // most devices never had the old store: ask first, so that it is not created and undone again
    return (indexedDB.databases ? indexedDB.databases() : Promise.resolve(null)).then(function (l) { if (l && !l.some(function (x) { return x.name === base; })) throw { name: 'AbortError' }; return open(base); }).then(function (o) {
      o.onversionchange = function () { o.close(); };
      return NAMES.filter(function (n) { return o.objectStoreNames.contains(n); }).reduce(function (p, n) {
        return p.then(function () { return req(o, n, 'readonly', function (s) { return s.getAll(); }); }).then(function (l) { return l.reduce(function (p, x) { return p.then(function () { return req(d, n, 'readwrite', function (s) { return s.put(x); }); }).then(function () { return req(o, n, 'readwrite', function (s) { return s.delete(x.id); }); }); }, Promise.resolve()); });
      }, Promise.resolve()).then(function () { o.close(); });
    }).catch(function (e) { if (e && e.name !== 'AbortError') console.warn(e); });
  }
  function db() {
    if (dbp) return dbp;
    dbp = open('music-data').then(function (d) { d.onclose = function () { dbp = null; }; return Promise.race([Promise.all([move(d, 'music-study'), move(d, 'music-piano')]), new Promise(function (ok) { setTimeout(ok, 2500); })]).then(function () { return d; }); });
    dbp.catch(function () { dbp = null; }); return dbp;
  }
  function store(name) {
    function tx(mode, fn) { return db().then(function (d) { return req(d, name, mode, fn); }); }
    return {
      add: function (x) { if (x.id == null) x.id = stamp = Math.max(Date.now(), stamp + 1); return tx('readwrite', function (o) { return o.add(x); }); }, put: function (x) { return tx('readwrite', function (o) { return o.put(x); }); }, get: function (id) { return tx('readonly', function (o) { return o.get(id); }); },
      all: function () { return tx('readonly', function (o) { return o.getAll(); }).catch(function () { return []; }); }, del: function (id) { return tx('readwrite', function (o) { return o.delete(id); }); }
    };
  }
  window.Takes = store('takes'); window.Sheets = store('sheets'); window.Plays = store('plays');
  // the grade of a recording is the one in the learner's account, which all devices share: the copy on this device can be from before a correction
  var kept = Takes.all; Takes.all = function () {
    return kept().then(function (l) { l.forEach(function (x) { var D = (F.profiles[x.who || S.who] || {}).data, m = D && D.takes[x.rid]; if (m && !m.gone && m.score != null) { x.score = m.score; x.v = m.v; } }); return l; });
  };
  // a new recording, also when the first try is broken off
  Takes.keep = function (x) { var n = 0; return again(function () { return n++ ? Takes.put(x) : Takes.add(x); }, 3).then(function () { return x.id; }); };
  Takes.mine = function () { return Takes.all().then(function (l) { return l.filter(function (x) { return !x.who || x.who === S.who; }); }); };
  // The recording that is being made, saved second by second in a database of its own. When the app is closed or crashes in the middle, the
  // next start of the app turns it into an ordinary recording.
  var dr = null, nowRec = false, count = 0;
  function draft(mode, fn) {
    dr = dr || new Promise(function (ok, no) { var r = indexedDB.open('music-draft', 1); r.onupgradeneeded = function () { r.result.createObjectStore('d', { autoIncrement: true }); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
    return dr.then(function (d) { return req(d, 'd', mode, fn); });
  }
  // unless another recording has begun since
  function wipe(n) { return again(function () { return n !== count ? Promise.resolve() : draft('readwrite', function (s) { return s.clear(); }); }, 3).catch(function () {}); }
  // while a tab records, it holds a lock, which the browser takes back at once when the tab is closed or the app is gone
  var free = null, LOCK = 'music-recording';
  function hold() { if (!navigator.locks || free) return; var p = new Promise(function (ok) { free = ok; }); navigator.locks.request(LOCK, { mode: 'shared' }, function () { return p; }).catch(function () {}); }
  function held() { return navigator.locks.query().then(function (q) { return (q.held || []).some(function (l) { return l.name === LOCK; }); }); }
  window.Draft = {
    begin: function (meta) { nowRec = true; count++; hold(); if (free) meta.lock = 1; draft('readwrite', function (s) { s.clear(); return s.put(Object.assign({ beat: Date.now() }, meta), 'meta'); }).catch(function () {}); },
    add: function (blob, now) { if (nowRec) draft('readwrite', function (s) { s.put(Object.assign({ beat: Date.now() }, now), 'now'); return s.add(blob); }).catch(function () {}); },
    end: function () { nowRec = false; if (free) { free(); free = null; } return wipe(count); },
    // another tab may be recording right now: only a recording that nobody holds is taken over. Without locks: one that has been silent for ten seconds
    rescue: function () {
      if (nowRec) return Promise.resolve(null); var meta, now, l, keys, n = count;
      // closed in the last moment: the recording was saved, but not yet written down among the learner's recordings, or it was graded and nobody has seen that
      function last() { return Takes.mine().then(function (l) { var x = l.pop(); if (!x || !x.rid || x.none || Date.now() - x.at > 864e5) return null; if (x.rid === S.unseen) return x; if (x.score != null || P.takes[x.rid]) return null; Takes.share(x); return x; }); }
      return draft('readonly', function (s) { return s.getAllKeys(); }).then(function (k) { keys = k; return k.length ? draft('readonly', function (s) { return s.getAll(); }) : null; }).then(function (all) {
        if (!all) return last();
        meta = all[keys.indexOf('meta')]; now = all[keys.indexOf('now')]; l = all.filter(function (x, k) { return typeof keys[k] === 'number'; });
        var beat = Date.now() - Math.max(meta ? meta.beat : 0, now ? now.beat : 0) < 10000, lock = navigator.locks && meta && meta.lock;
        return (beat && lock ? held().catch(function () { return beat; }) : Promise.resolve(beat)).then(function (busy) {
        if (busy) return new Promise(function (ok) { setTimeout(function () { ok(Draft.rescue()); }, lock ? 4000 : 11000); });
        if (!meta || !now || now.from == null || now.secs - now.from < 3 || !l.length && !(now.keys && now.keys.length > 1) || Store.past(live().indexOf(meta.who) >= 0 ? meta.who : S.who, meta.at)) { wipe(n); return null; }
        // already among the recordings: only the copy was left behind
        return Takes.all().then(function (saved) { if (meta.rid && saved.some(function (x) { return x.rid === meta.rid; })) { wipe(n); return last(); }
        var from = now.keys && now.keys.length ? Math.max(0, now.keys[0][0] - .25) : now.from, x = { rid: meta.rid || Store.rid(), who: live().indexOf(meta.who) >= 0 ? meta.who : S.who, name: meta.name, key: meta.key, title: meta.title, at: meta.at, secs: Math.round(now.secs - from), from: Math.max(0, from - .25), a: meta.a, b: meta.b, blob: new Blob(l, { type: meta.type }) };
        if (meta.hand) x.hand = meta.hand; if (now.keys) x.keys = now.keys; if (now.p) x.p = now.p; if (S.who === x.who) Takes.share(x); return Takes.keep(x).then(function () { wipe(n); return x; }); }); });
      });
    }
  };
  // what the family sees: every recording, until somebody deletes it. Of the pieces that the microphone caught by itself (auto) only the best of the day
  Takes.share = function (x, auto) {
    var day = Store.day(new Date(x.at)); Object.keys(P.takes).forEach(function (id) { var m = P.takes[id]; if (m.sum && m.at < Date.now() - 30 * 864e5) { delete m.sum; m.t = Date.now(); } if (auto && m.auto && !m.del && m.key === x.key && Store.day(new Date(m.at)) === day) { m.del = true; m.t = Date.now(); } });
    var ty = (x.blob.type || 'audio/webm').split(';')[0]; P.takes[x.rid] = { key: x.key, name: x.name, at: x.at, secs: x.secs, type: x.blob.type, ext: /mp4|aac/.test(ty) ? 'm4a' : /ogg/.test(ty) ? 'ogg' : /wav/.test(ty) ? 'wav' : 'webm', from: x.from, a: x.a, b: x.b, t: Date.now() }; if (x.keys) P.takes[x.rid].k = 1; if (!x.blob.size) P.takes[x.rid].ns = 1; if (auto) P.takes[x.rid].auto = 1; if (x.hand) P.takes[x.rid].hand = x.hand;
    Store.progress(true); if (window.Sync) Sync.changed(true);
  };
  // until 2026-12-27 a newer recording of the same day put the earlier one away. The device that made it still has it, and brings it back
  Takes.back = function (all) {
    var n = 0; all.forEach(function (x) { var m = (((F.profiles[x.who || S.who] || {}).data || {}).takes || {})[x.rid]; if (m && m.del && !m.gone && !m.auto) { m.del = false; m.up = 0; m.t = Date.now(); n++; } });
    if (n) Store.progress(true); return n;
  };
  // deleted for good with its grade, on every device
  Takes.drop = function (who, rid) {
    var f = F.profiles[who]; if (f && who !== S.who) f.data = fill(f.data); var p = f && f.data, m = p && p.takes[rid], fx = m && p.focus[m.key];
    if (m && !m.gone) {
      m.del = true; m.gone = 1; m.t = Date.now(); if (window.Sync && Sync.on()) m.up = 1; /* a sending may be on its way: look for the file and take it away, also if it was never said to have arrived */ if (S.unseen === rid) { delete S.unseen; Store.settings(); }
      // bars that this grade put on the list of repairs leave it as well, unless a later try speaks for them
      delete m.sum; if (fx && !fx.ok && fx.t >= m.at && !((p.grades[m.key] || {}).h || []).some(function (z) { return z[0] > m.at; })) { fx.ok = true; fx.t = Date.now(); } undo(p);
      Store.progress(true); if (window.Sync) Sync.changed(true);
    }
    return Takes.all().then(function (l) { return Promise.all(l.filter(function (x) { return x.rid === rid; }).map(function (x) { return Takes.del(x.id); })); }).catch(function (e) { console.warn(e); });
  };
  // the grade of a saved recording was worked out again by a corrected rule and is higher now: in the account of the recording and in the history of the piece
  Takes.raise = function (who, rid, n, sum) {
    var D = (F.profiles[who] || {}).data, m = D && D.takes[rid], g = m && D.grades[m.key]; if (!m || m.gone || m.score == null || !(n > m.score) || (m.v || 1) !== Grade.V) return false;
    m.score = n; m.t = Date.now(); if (sum) m.sum = sum; if (g && (g.h || []).some(function (z) { return z[0] === m.at; })) { g.h = g.h.map(function (z) { return z[0] === m.at ? [z[0], max(z[1], n)] : z; }); g.best = max(g.best, n); if (g.t === m.at) g.last = max(g.last, n); }
    Store.progress(true); Sync.changed(true); return true;
  };
  Takes.unshare = function (rid) { return Takes.drop(S.who, rid); };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  setTimeout(function () { Store.sweep(); Takes.all().then(function (l) { if (Takes.back(l) && window.Sync) Sync.changed(true); }); }, 1500);
  addEventListener('pagehide', Store.now); document.addEventListener('visibilitychange', function () { if (document.hidden) Store.now(); });
})();
