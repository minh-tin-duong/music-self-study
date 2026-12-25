/* Settings, language, learner profiles and progress (localStorage); recordings and own sheets (IndexedDB).
   Everything is on this device. If the family turns sync on, js/sync.js copies progress and one recording per piece and day
   to the family's own private storage. Own sheets always stay here. */
(function () {
  'use strict';
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('save failed', e); } }
  function rid() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
  var S = window.S = load('study.settings', {});
  if (!S.lang) S.lang = document.documentElement.lang === 'vi' ? 'vi' : 'en';
  if (!S.theme) S.theme = 'light';
  if (!S.device) S.device = rid();

  /* A learner's data. Every part carries what is needed to join two devices' copies without losing anything:
     set {level:{piano:'beginner'}, min, days, t}   done {"guitar/1/2": {d, t}}   checks {"guitar/1/0": {on, t}}
     log {"2026-01-31": {s:{device: seconds}, r:{device: recordings}, i:{item: 1}, p:{device: seconds with keys pressed on a connected piano}}}
     grades {"guitar/<piece>": {best, last, n:{device: tries}, t, h:[[time, score]]}}   review {key: {due, days, t}}
     start {course: {week, t}}   plan {day: {course: {items, t}}} */
  /* takes {id: {key, at, secs, score, type, ext, from, a, b, up, del, t}}   sum (Coach.facts) says what was heard, for the day's summary; notes {id: {kind, text, by, at, take, mark, seen, t}}: from the family
     focus {"guitar/<piece>": {a, b, kind, speed, ok, tries, t}}: bars still to repair; {"guitar": {w, s, ok, t}}: a session to repeat; {"boss/guitar/<monday>": {id, won, t}}
     events {<event id>: {on, steps, pieces, status, result, t}}   plays: see js/real.js */
  var PARTS = ['set', 'done', 'checks', 'log', 'grades', 'review', 'start', 'plan', 'takes', 'notes', 'focus', 'events', 'plays'];
  function blank() { var o = {}; PARTS.forEach(function (k) { o[k] = {}; }); return o; }
  function fill(o) { var b = blank(); PARTS.forEach(function (k) { if (o && o[k] && typeof o[k] === 'object') b[k] = o[k]; }); return b; }
  function newer(a, b) { return !a ? b : !b ? a : (b.t || 0) > (a.t || 0) ? b : a; }
  function union(a, b, f) { var o = {}, k; a = a || {}; b = b || {}; for (k in a) o[k] = k in b ? f(a[k], b[k]) : a[k]; for (k in b) if (!(k in o)) o[k] = b[k]; return o; }
  var max = Math.max;
  function mergeP(a, b) {
    a = fill(a); b = fill(b);
    return {
      set: newer(Object.keys(a.set).length ? a.set : null, Object.keys(b.set).length ? b.set : null) || {}, done: union(a.done, b.done, newer), checks: union(a.checks, b.checks, newer), review: union(a.review, b.review, newer), start: union(a.start, b.start, newer), takes: union(a.takes, b.takes, newer), notes: union(a.notes, b.notes, newer), focus: union(a.focus, b.focus, newer), events: union(a.events, b.events, newer), plays: union(a.plays, b.plays, newer),
      log: union(a.log, b.log, function (x, y) { var o = { s: union(x.s, y.s, max), r: union(x.r, y.r, max), i: union(x.i, y.i, max) }; if (x.p || y.p) o.p = union(x.p, y.p, max); return o; }),
      grades: union(a.grades, b.grades, function (x, y) { var n = newer(x, y), h = {}; (x.h || []).concat(y.h || []).forEach(function (z) { h[z[0]] = z; }); return { best: max(x.best, y.best), last: n.last, t: n.t, name: n.name || x.name || y.name, n: union(x.n, y.n, max), h: Object.keys(h).sort().map(function (k) { return h[k]; }).slice(-30) }; }),
      // whichever device planned the day first keeps its plan
      plan: union(a.plan, b.plan, function (x, y) { return union(x, y, function (p, q) { return p.t <= q.t ? p : q; }); })
    };
  }
  function mergeF(a, b) { return { profiles: union(a.profiles, b.profiles, function (x, y) { var n = newer(x, y); return { name: n.name, t: n.t, del: n.del, data: mergeP(x.data, y.data) }; }) }; }
  function canon(x) { return JSON.stringify(x, function (k, v) { return v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce(function (o, z) { o[z] = v[z]; return o; }, {}) : v; }); }

  var F = window.Family = load('study.family', null);
  if (!F || !F.profiles) {
    F = window.Family = { profiles: {} }; var id0 = rid(), d0 = blank(), old = load('study.progress', null);
    if (old) Object.keys(old.done || {}).forEach(function (k) { d0.done[k] = { d: old.done[k], t: 1 }; });
    F.profiles[id0] = { name: '', t: 0, data: d0 }; S.who = id0;
  }
  function live() { return Object.keys(F.profiles).filter(function (k) { return !F.profiles[k].del; }).sort(function (a, b) { return a < b ? -1 : 1; }); }
  function pick(id) {
    var l = live(); if (!F.profiles[id] || F.profiles[id].del) id = l[0];
    if (!id) { id = rid(); F.profiles[id] = { name: '', t: Date.now(), data: blank() }; }
    S.who = id; F.profiles[id].data = fill(F.profiles[id].data); window.P = F.profiles[id].data;
  }
  pick(S.who);
  var saveT;
  window.Store = {
    settings: function () { save('study.settings', S); document.documentElement.setAttribute('data-theme', S.theme); document.documentElement.lang = S.lang; },
    // save soon; tell sync unless only the clock moved
    progress: function (quiet) { clearTimeout(saveT); saveT = setTimeout(function () { save('study.family', F); }, 200); if (!quiet && window.Sync) Sync.changed(); },
    now: function () { clearTimeout(saveT); save('study.family', F); save('study.settings', S); },
    live: live, pick: function (id) { pick(id); Store.settings(); }, idle: function (d) { d = fill(d); return !['done', 'log', 'grades', 'takes', 'plays', 'notes'].some(function (k) { return Object.keys(d[k]).length; }); }, fill: fill, rid: rid, canon: canon, merge: mergeF,
    name: function (id) { return F.profiles[id].name || t('learner') + ' ' + (live().indexOf(id) + 1); },
    add: function (name) { var id = rid(); F.profiles[id] = { name: name || '', t: Date.now(), data: blank() }; pick(id); Store.now(); Store.progress(); return id; },
    remove: function (id) { F.profiles[id] = { name: '', t: Date.now(), del: true, data: blank() }; if (S.who === id) pick(); Store.now(); Store.progress(); },
    absorb: function (remote) { var before = canon(F), m = mergeF(F, remote); F = window.Family = m; pick(S.who); Store.now(); return canon(F) !== before; },
    day: function (d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); },
    addDays: function (n, from) { var d = from ? new Date(from + 'T12:00') : new Date(); d.setDate(d.getDate() + n); return Store.day(d); }
  };
  Store.settings();
  window.t = function (k, v) { var s = (TX[k] || [k, k])[S.lang === 'vi' ? 1 : 0]; if (v) for (var x in v) s = s.split('{' + x + '}').join(v[x]); return s; };
  window.L = function (o) { return o == null ? '' : typeof o === 'object' ? (o[S.lang] || o.en || '') : String(o); };
  window.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.md = function (o) { return esc(L(o)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); };
  // "G" in English, "G (Sol)" in Vietnamese
  window.noteLabel = function (name) { return S.lang === 'vi' && Music.SOLFA[name[0]] ? name + ' (' + Music.SOLFA[name[0]] + name.slice(1) + ')' : name; };

  // ------------------------------------------------------------------ the practice day
  function sum(o) { var n = 0; for (var k in o || {}) n += o[k]; return n; }
  function entry(d) { var l = P.log[d] = P.log[d] || {}; l.s = l.s || {}; l.r = l.r || {}; l.i = l.i || {}; return l; }
  window.Day = {
    goal: function (p) { p = p || P; var f = Day.def || { min: 10, days: 7 }; return { min: p.set.min || f.min, days: p.set.days || f.days }; },
    secs: function (d, p) { return sum(((p || P).log[d || Store.day()] || {}).s); },
    recs: function (d, p) { return sum(((p || P).log[d || Store.day()] || {}).r); },
    has: function (item, d) { return !!((P.log[d || Store.day()] || {}).i || {})[item]; },
    tick: function (n) { var l = entry(Store.day()), was = l.s[S.device] || 0; l.s[S.device] = was + n; if (Math.floor(was / 60) !== Math.floor((was + n) / 60)) Store.progress(); else if ((was + n) % 10 === 0) Store.progress(true); },
    real: function (n) { var l = entry(Store.day()); l.p = l.p || {}; l.p[S.device] = (l.p[S.device] || 0) + n; Store.progress(true); },
    reals: function (d, p) { return sum(((p || P).log[d || Store.day()] || {}).p); },
    mark: function (item) { entry(Store.day()).i[item] = 1; Store.progress(); },
    recorded: function (item) { var l = entry(Store.day()); l.r[S.device] = (l.r[S.device] || 0) + 1; if (item) l.i[item] = 1; Store.progress(); },
    // full: the time goal and a recording; "norec": the lesson had nothing to record; without a recording a day stays "part", whatever the reason
    state: function (d, p) { var s = Day.secs(d, p), l = (p || P).log[d] || {}; if (s >= Day.goal(p).min * 57 && (Day.recs(d, p) || (l.i || {}).norec)) return 'full'; return s >= 60 || Day.recs(d, p) ? 'part' : 'none'; }
  };

  // Two databases, each opened at the version it has: raising a version would wait for every other open tab of the app.
  // "music-study" holds recordings and own sheets, "music-piano" the keys played on a connected piano.
  var HOME = { takes: 'music-study', sheets: 'music-study', plays: 'music-piano' }, dbs = {};
  function open(base, version) {
    var need = Object.keys(HOME).filter(function (n) { return HOME[n] === base; });
    return new Promise(function (ok, no) {
      var r = version ? indexedDB.open(base, version) : indexedDB.open(base);
      r.onupgradeneeded = function () { need.forEach(function (n) { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id', autoIncrement: true }); }); };
      r.onsuccess = function () {
        var d = r.result; if (need.some(function (n) { return !d.objectStoreNames.contains(n); })) { var v = d.version + 1; d.close(); return open(base, v).then(ok, no); }
        d.onversionchange = function () { d.close(); delete dbs[base]; }; ok(d);
      };
      r.onerror = function () { no(r.error); };
    });
  }
  // an older tab can still hold the recordings: say so after a few seconds instead of waiting without a word
  function held(on) { var el = document.getElementById('held'); if (!on) { if (el) el.remove(); return; } if (el || !document.body) return; el = document.createElement('p'); el.id = 'held'; el.className = 'held'; el.setAttribute('role', 'alert'); el.textContent = t('heldTab'); document.body.appendChild(el); }
  function patient(b) {
    var p = open(b); return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error('held')); }, 6000); })]).then(function (d) { held(false); return d; }, function (e) { if (e.message === 'held') { held(true); p.then(function () { held(false); }, function () {}); } throw e; });
  }
  function db(name) { var b = HOME[name]; if (!dbs[b]) { dbs[b] = patient(b); dbs[b].catch(function () { delete dbs[b]; }); } return dbs[b]; }
  function store(name) {
    function tx(mode, fn) { return db(name).then(function (d) { return new Promise(function (ok, no) { var q = fn(d.transaction(name, mode).objectStore(name)); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }); }
    return {
      add: function (x) { return tx('readwrite', function (o) { return o.add(x); }); }, put: function (x) { return tx('readwrite', function (o) { return o.put(x); }); }, get: function (id) { return tx('readonly', function (o) { return o.get(id); }); },
      all: function () { return tx('readonly', function (o) { return o.getAll(); }).catch(function () { return []; }); }, del: function (id) { return tx('readwrite', function (o) { return o.delete(id); }); }
    };
  }
  window.Takes = store('takes'); window.Sheets = store('sheets'); window.Plays = store('plays');
  Takes.mine = function () { return Takes.all().then(function (l) { return l.filter(function (x) { return !x.who || x.who === S.who; }); }); };
  // what the family sees of a recording: one per piece and day, the newest replaces the earlier one
  Takes.share = function (x) {
    var day = Store.day(new Date(x.at)); Object.keys(P.takes).forEach(function (id) { var m = P.takes[id]; if (m.sum && m.at < Date.now() - 30 * 864e5) { delete m.sum; m.t = Date.now(); } if (!m.del && m.key === x.key && Store.day(new Date(m.at)) === day) { m.del = true; m.t = Date.now(); } });
    var ty = (x.blob.type || 'audio/webm').split(';')[0]; P.takes[x.rid] = { key: x.key, name: x.name, at: x.at, secs: x.secs, type: x.blob.type, ext: /mp4|aac/.test(ty) ? 'm4a' : /ogg/.test(ty) ? 'ogg' : 'webm', from: x.from, a: x.a, b: x.b, t: Date.now() };
    Store.progress(true); if (window.Sync) Sync.changed(true);
  };
  Takes.unshare = function (rid) { var m = P.takes[rid]; if (m && !m.del) { m.del = true; m.t = Date.now(); Store.progress(true); if (window.Sync) Sync.changed(true); } };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  addEventListener('pagehide', Store.now); document.addEventListener('visibilitychange', function () { if (document.hidden) Store.now(); });
})();
