/* What is really played on a connected piano, saved by itself: every key press while the app is open, the minutes in which keys were
   pressed, which of the day's pieces was played, and a grade for each run of it. The microphone is never used here.
   Key presses are kept in IndexedDB ("plays"), a short account of them in P.plays; js/sync.js sends both to the family's private storage.
   P.plays[id] = {at, len, secs, runs: [{k, o, d, a, b, w, h, n, q, sum}], up, del, t}: o and d are seconds from the start, a and b printed bars,
   w 1 for the whole piece, h "R" or "L" for one hand alone, n the grade, q one digit per bar (0 to 9, "-" for a bar without notes). */
(function () {
  'use strict';
  var align = Grade.align, clear = Grade.clear;
  var REST = 6000, END = 45000, LONG = 15 * 60000, LEAST = 8, HOLE = 14, RULE = 2; // RULE: how pieces are recognized (match). Playing that was looked at by an older rule is looked at once more (redo)
  var cur = null, down = {}, evs = [], skipTo = 0, lastKey = 0, touched = 0, part = 0, busy = false, mine = !navigator.locks, asked = 0, pend = [], awake = false, heardTo = 0, playing = false, rec = [], lib = {}, loading = null, planned = '';
  // the learner's own course, or the piano course on the screen when the own course is another instrument: what is played on the piano always counts
  function course() { var o = Clock.course, c = P.set.course && App.course(P.set.course); if (!c || c.view !== 'keyboard') c = o; return c && c.view === 'keyboard' ? c : null; }
  function on() { return P.set.real !== false && Midi.ready() && !!course(); }

  // ------------------------------------------------------------------ saving the keys
  function key(e) {
    if (!on()) { if (cur && !cur.mic) close(); if (!document.hidden) { touched = Date.now(); time(e.at); } return; } if (cur && cur.mic) close();
    if (!mine) { if (document.hidden && !Ble.on()) return; pend.push(e); claim(); return; }
    // another learner, another day, or the computer slept: a new part starts
    if (cur && (cur.who !== S.who || Store.day(new Date(cur.at)) !== Store.day() && Date.now() - lastKey > 2500 || Date.now() - lastKey > END + 5000)) close();
    if (e.on) {
      if (!cur) { cur = { rid: Store.rid(), who: S.who, at: Math.round(Date.now() - (performance.now() - e.at)), p0: e.at, n: [], ms: 0, seen: 0, runs: [], saved: 0 }; down = {}; }
      down[e.midi] = [Math.max(0, Math.round(e.at - cur.p0)), 60, e.midi, Math.max(1, Math.round(e.vel * 100))]; cur.n.push(down[e.midi]); lastKey = Date.now(); if (!awake) { awake = true; keepAwake(true); }
    } else { if (!cur || !down[e.midi]) return; down[e.midi][1] = Math.max(30, Math.round(e.at - cur.p0 - down[e.midi][0])); delete down[e.midi]; lastKey = Date.now(); }
    // only time with keys going down or up counts; a silence longer than five seconds does not
    cur.ms += time(e.at);
  }
  // screen: a key tapped on the screen. It is practice time like any other key, but not playing on the piano
  // evs: the moments of playing of the last quarter of an hour, in order. A moment may be told late (notes that are recognized after they were heard): it adds only
  // what was not counted yet
  function time(at, screen) {
    if (at < skipTo) return 0; var k = evs.length, a, b, gap; while (k && evs[k - 1] > at) k--; a = k ? evs[k - 1] : -1e9; b = evs[k]; gap = pause(at - a) + (b == null ? 0 : pause(b - at) - pause(b - a));
    if (b == null && k > 1 && at - evs[k - 2] < 1000) evs[k - 1] = at; else evs.splice(k, 0, at); while (evs[1] < at - 9e5) evs.shift(); part += gap;
    if (part >= 1000) { var s = Math.floor(part / 1000); part %= 1000; if (!screen && P.set.real !== false) Day.real(s); Clock.count(s); } return gap;
  }
  function pause(ms) { return ms > 5000 ? 500 : Math.max(0, ms); }
  function foot(down, at) { if (!cur || cur.mic || !on()) return; (cur.p = cur.p || []).push(Math.max(0, Math.round(at - cur.p0)), down ? 1 : 0); }
  // how long each note really sounds, with the pedal held after the key is let go. p: [ms, 1 or 0, ms, 1 or 0, ...]
  function sustain(n, p) { if (!p || !p.length) return n; return n.map(function (x) { var e = x[0] + x[1], d = false, u = e; for (var k = 0; k + 1 < p.length; k += 2) { if (p[k] <= e) d = !!p[k + 1]; else if (d && !p[k + 1]) { u = p[k]; break; } } return [x[0], d ? Math.max(x[1], Math.min(u === e ? 4000 : u - x[0], 8000)) : x[1], x[2], x[3]]; }); }
  // the same from the microphone (js/listen.js): notes that begin at "at" (page time in ms), complete up to "upto"
  function heard(l, upto) {
    var wall = Date.now() - performance.now(); heardTo = wall + upto;
    if (cur && (!cur.mic || cur.who !== S.who || Store.day(new Date(cur.at)) !== Store.day(new Date(heardTo)) && heardTo - lastKey > 2500 || l.length && wall + l[0].at - lastKey > END + 5000)) close();
    l.forEach(function (e) {
      if (!cur) { cur = { rid: Store.rid(), who: S.who, at: Math.round(wall + e.at), p0: e.at, n: [], ms: 0, seen: 0, runs: [], saved: 0, mic: 1 }; down = {}; }
      cur.n.push([Math.max(0, Math.round(e.at - cur.p0)), Math.max(30, Math.round(e.dur)), e.midi, Math.max(1, Math.round(e.amp * 100))]); var k = cur.n.length, was = k > 1 ? cur.p0 + cur.n[k - 2][0] : -1e9; lastKey = wall + e.at; cur.ms += pause(e.at - was); time(e.at);
    });
  }
  function flat(n) { var o = [], z = 0; n.forEach(function (x) { o.push(x[0] - z, x[1], x[2], x[3]); z = x[0]; }); return o; }
  function unflat(f) { var o = [], z = 0; for (var k = 0; k + 3 < f.length; k += 4) o.push([z += f[k], f[k + 1], f[k + 2], f[k + 3]]); return o; }
  function keep(c, done) { c.saved = c.n.length; c.kept = Date.now(); return Plays.put({ id: c.rid, rid: c.rid, who: c.who, at: c.at, n: flat(c.n), p: c.p, l: c.l = Midi.lag() || c.l, ms: c.ms, seen: c.seen, runs: c.runs, free: c.free, counted: c.counted, mic: c.mic, rule: RULE, done: done ? 1 : 0, t: Date.now() }).catch(function (e) { console.warn(e); }); }
  // the short account the family sees; full detail only for the best whole run of a piece, or the last one if there is none
  function tell(c) {
    var D = (Family.profiles[c.who] || {}).data; if (!D || Store.past(c.who, c.at)) return; var l = c.n[c.n.length - 1], best = {}; if (!l) return;
    c.runs.forEach(function (r) { var b = best[r.k]; if (!b || r.w > b.w || r.w === b.w && (r.w ? r.n >= b.n : true)) best[r.k] = r; });
    D.plays = D.plays || {}; c.old = D.plays[c.rid]; D.plays[c.rid] = { at: c.at, len: Math.round((l[0] + l[1]) / 1000), secs: Math.round(c.ms / 1000), runs: c.runs.map(function (r) { var o = Object.assign({}, r); if (best[r.k] !== r) delete o.sum; return o; }), t: Date.now() }; if (c.free && c.free.length) { var had = ((c.old || {}).free || []); D.plays[c.rid].free = c.free.map(function (f) { var h = had.filter(function (x) { return x.name && (Math.abs(x.o - f.o) < 5 || Math.min(x.o + x.d, f.o + f.d) - Math.max(x.o, f.o) > .5 * Math.min(x.d, f.d)); })[0]; return h && !f.name ? Object.assign({}, f, { name: h.name }) : f; }); } if (c.mic) D.plays[c.rid].mic = 1;
    if (c.ms >= 60000 && !c.counted) { c.counted = 1; Day.recorded(null, Store.day(new Date(c.at)), D); }
    Object.keys(D.plays).forEach(function (id) { var m = D.plays[id]; if (!m.thin && m.runs && m.at < Date.now() - 30 * 864e5) { m.runs = m.runs.filter(function (r) { return r.w; }).map(function (r) { delete r.sum; return r; }); m.thin = 1; m.t = Date.now(); } });
    Store.progress();
  }
  function close() {
    var c = cur; cur = null; down = {}; if (!c || !c.n.length) return Promise.resolve();
    return finish(c);
  }
  function finish(c) {
    if (c.n.length < LEAST) { Plays.del(c.rid).catch(function () {}); return Promise.resolve(); }
    return keep(c).then(function () { return look(c); }).then(function () { tell(c); return keep(c, true); }).then(function () { Sync.changed(true); });
  }
  // Playing of the last month that was looked at by an older rule: once more, on the device that has the keys. Times, sound, names given by hand and grades from recordings stay
  function redo(c) {
    var m = P.plays[c.rid], ks = {}; (m.runs || []).forEach(function (r) { ks[r.k] = 1; }); c.runs = []; c.free = []; c.seen = 0; c.redo = 1;
    // every piece that was named before must be there to compare with; without it (no internet) nothing is changed, and the next start tries again
    return Object.keys(ks).reduce(function (q, k) { return q.then(function () { return known(k); }); }, Promise.resolve()).then(function () { return look(c); }).then(function () { if (c.bad || P.plays[c.rid] !== m || m.del) return; tell(c); P.plays[c.rid].up = m.up; return keep(c, true).then(function () { Sync.changed(true); }); }).catch(function (e) { later = Date.now() + 36e5; console.warn(e); });
  }
  var later = 0;
  function known(k) {
    if (lib[k]) return; var a = k.split('/'), i = App.course(a[0]); return Promise.all([App.pieces(i), App.sheets(i), Sheets.all()]).then(function (r) {
      var o = r[2].filter(function (z) { return z.id === a[1]; })[0], x = o && o.type === 'xml' ? { id: o.id, title: o.title, xmlText: o.data } : r[0][a[1]] || r[1].filter(function (z) { return z.id === a[1]; })[0]; if (!x) throw new Error('not here: ' + k); return quiet().then(function () { return App.openEx(x, i); }).then(function (ex) { meet(k, ex); });
    });
  }
  function tick() {
    var idle = (cur && cur.mic && Listen.on() ? heardTo : Date.now()) - lastKey; if (awake && idle > 90000) { awake = false; if (!isPractising() && !Clock.on) keepAwake(false); }
    if (!cur) { if (on() && idle > REST && !loading) plan(); return; } var len = cur.n[cur.n.length - 1][0], held = Object.keys(down).length && idle < 20000;
    if (!held && !busy && (idle > END || len > LONG && idle > REST || len > 2 * LONG && idle > 2500 || document.hidden && idle > 2500 && (window.MusicNative || !Midi.ready()) || idle > 2500 && Store.day(new Date(cur.at)) !== Store.day())) { close(); return; }
    if (!held && !busy && idle > REST && cur.n.length > cur.seen) { var c = cur; look(c).then(function () { tell(c); if (c === cur) keep(c); }); }
    else if (cur.n.length > cur.saved && Date.now() - (cur.kept || 0) > 5000) keep(cur);
  }

  // ------------------------------------------------------------------ the pieces it could be: on screen, in today's plan, graded lately
  function shown(k) { var h = lib[k] && lib[k].host; return !!(h && h.isConnected); }
  function meet(k, ex, host) { if (!ex.events) return; if (lib[k]) { if (host) lib[k].host = host; if (!host) return; } var o = Object.assign({}, ex); delete o.osmd; delete o.box; lib[k] = { ex: o, v: views(o), host: host }; }
  function views(ex) {
    var all = Grade.wanted(ex, 0, ex.bars - 1), side = {}, out; ex.events.forEach(function (e) { e.notes.forEach(function (n) { side[n.hand === 'L' ? 'L' : 'R'] = 1; }); });
    out = [['', all]]; if (side.L && side.R) ['R', 'L'].forEach(function (h) { out.push([h, Grade.wanted(ex, 0, ex.bars - 1, h)]); });
    // the whole piece with its repeats, too
    if (ex.way) out.push(['', Grade.wanted(ex, 0, ex.bars - 1, '', true), all.length]);
    return out.filter(function (v) { return v[1].length > 3; }).map(function (v) { var two = {}, k; for (k = 1; k < v[1].length; k++) two[v[1][k - 1].midi * 128 + v[1][k].midi] = 1; return { h: v[0], w: v[1], two: two, once: v[2] }; });
  }
  function plan() {
    var i = course(), day = Store.day() + S.who; if (!i || planned === day && !loading) return Promise.resolve(); if (loading) return loading;
    return loading = Promise.all([App.indexOf(i), App.pieces(i), App.sheets(i)]).then(function (r) {
      var ids = [], today, add = function (id) { if (id && ids.indexOf(id) < 0) ids.push(id); }, own = function (k) { return k.indexOf(i.id + '/') === 0 ? k.slice(i.id.length + 1) : ''; }, items = ((P.plan[Store.day()] || {})[i.id] || {}).items || [];
      items.forEach(function (x) { if (x.id) add(x.id); else { var w = r[0].weeks.filter(function (z) { return z.week === x.w; })[0]; ((w && w.sessions[x.s - 1] || {}).exercises || []).forEach(add); } });
      today = ids.slice(); Object.keys(P.focus).forEach(function (k) { if (!P.focus[k].ok) add(own(k)); });
      Object.keys(P.grades).sort(function (a, b) { return P.grades[b].t - P.grades[a].t; }).slice(0, 10).forEach(function (k) { add(own(k)); });
      return ids.slice(0, 30).reduce(function (p, id) {
        return p.then(function () { var k = i.id + '/' + id, x = r[1][id] || r[2].filter(function (z) { return z.id === id; })[0]; if (!x || lib[k]) return; return quiet().then(function () { return App.openEx(x, i); }).then(function (ex) { meet(k, ex); }).catch(function (e) { console.warn(id, e); }); });
      }, Promise.resolve()).then(function () { today.forEach(function (id) { var x = lib[i.id + '/' + id]; if (x) x.plan = Store.day(); }); if (items.length) planned = day; return ownOnes(i); });
    }).catch(function (e) { console.warn(e); }).then(function () { loading = null; });
  }
  // a longer stretch that fits none of those: look through the whole library and the learner's own sheets, and load the likely piece
  var songs = null, tried = {};
  // the learner's own sheets, also one that was just added
  function ownOnes(i) {
    return Sheets.all().then(function (l) {
      l = l.filter(function (x) { return x.type === 'xml' && x.course === i.id && (!x.who || x.who === S.who); }).sort(function (a, b) { return b.at - a.at; }).slice(0, 15).filter(function (x) { return !lib[i.id + '/' + x.id] && !tried[x.id]; });
      return l.reduce(function (q, x) { return q.then(quiet).then(function () { return App.openEx({ id: x.id, title: x.title, xmlText: x.data }, i); }).then(function (ex) { meet(i.id + '/' + x.id, ex); }).catch(function (e) { tried[x.id] = 1; console.warn(e); }); }, Promise.resolve()).then(function () { return l.length; });
    }).catch(function () {});
  }
  function wider(p) {
    var i = course(); if (!i || p.length < 30) return Promise.resolve(false); p = p.slice().sort(function (x, y) { return x[4] - y[4] || x[2] - y[2]; });
    return Promise.all([songs || App.get('content/sheets/piano-notes.json').then(function (o) { songs = {}; Object.keys(o).forEach(function (id) { var two = {}, s = o[id]; for (var k = 1; k < s.length; k++) two[s.charCodeAt(k - 1) * 128 + s.charCodeAt(k)] = 1; songs[id] = two; }); }).catch(function () { songs = null; }), ownOnes(i), App.sheets(i), App.pieces(i)]).then(function (r) {
      function piece(id) { return r[2].filter(function (z) { return z.id === id; })[0] || r[3][id]; }
      var top = Object.keys(songs || {}).filter(function (id) { return !lib[i.id + '/' + id] && !tried[id] && piece(id); }).map(function (id) { return [dense(p, 0, p.length, songs[id], 48), id]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 3).filter(function (x) { return x[0] >= .35 * Math.min(48, p.length); });
      if (!top.length) return !!r[1]; return top.reduce(function (q, x) { return q.then(quiet).then(function () { return App.openEx(piece(x[1]), i); }).then(function (ex) { meet(i.id + '/' + x[1], ex); }).catch(function (e) { tried[x[1]] = 1; console.warn(e); }); }, Promise.resolve()).then(function () { return true; });
    });
  }
  // heavy work waits for a pause in the playing
  function quiet() { return new Promise(function (ok) { (function f() { if (Date.now() - lastKey > 1500) setTimeout(ok, 0); else setTimeout(f, 400); })(); }); }

  // ------------------------------------------------------------------ which piece, which bars
  // the playing covered with short, nearly exact stretches of the same piece, in any order
  function tiles(p, lo, hi, w) {
    if (hi - lo < LEAST) return []; var q = align(p, lo, hi, w, true).pairs, n = q.length; if (n < LEAST) return []; var f = q[0], z = q[n - 1];
    return tiles(p, lo, f[1], w).concat(n >= .85 * (z[0] - f[0] + 1) && n >= .85 * (z[1] - f[1] + 1) ? [q] : [], tiles(p, z[1] + 1, hi, w));
  }
  function near(p, lo, hi, two) { var n = 0; for (var k = lo + 1; k < hi; k++) if (two[p[k - 1][2] * 128 + p[k][2]]) n++; return n; }
  // the most pairs of neighboring keys that are also in the piece, within "size" keys: a part of a piece shows there, however much else was played around it
  function dense(p, lo, hi, two, size) {
    var h = [0], m = 0, k; for (k = lo + 1; k < hi; k++) { h.push(h[k - lo - 1] + (two[p[k - 1][2] * 128 + p[k][2]] ? 1 : 0)); m = Math.max(m, h[k - lo] - h[Math.max(0, k - lo - size)]); } return m;
  }
  // the keys that make a run, as a share of the notes in the bars it would be named after
  function share(b) {
    var w = b.v.w, q = b.q, l = named(b), all = 0, got = 0; w.forEach(function (x) { if (x.bar >= l.full[0] && x.bar <= l.full[l.full.length - 1]) all++; }); q.forEach(function (x) { if (w[x[0]].bar >= l.full[0] && w[x[0]].bar <= l.full[l.full.length - 1]) got++; }); return got / all;
  }
  // the bars that a stretch is named after: those it goes through for the greater part
  function named(b) {
    var w = b.v.w, q = b.q, bars = {}, got = {}; w.forEach(function (x) { bars[x.bar] = (bars[x.bar] || 0) + 1; }); for (var k = q[0][0]; k <= q[q.length - 1][0]; k++) got[w[k].bar] = (got[w[k].bar] || 0) + 1;
    var l = Object.keys(got).map(Number).sort(function (x, y) { return x - y; }), full = l.filter(function (n) { return got[n] >= bars[n] * .6; }); return { full: full.length ? full : l, n: Object.keys(bars).length };
  }
  // few notes: only when they are nearly all of whole bars
  function bars(b, ear) { return share(b) >= (b.q.length < 12 ? .8 : .7) * ear; }
  function span(b) { var q = b.q, w = b.v.w; return [w[q[0][0]].bar, w[q[q.length - 1][0]].bar]; }
  // notes: [[ms, ms, key, strength]] -> runs, in the order played. had: runs found earlier in the same playing
  function match(notes, todo, mic, all, had) {
    var g0 = -999, p = (mic && !all ? clear(notes) : all ? notes.filter(function (n) { return n[3] >= 38; }) : notes).map(function (n) { return n.slice(); }).sort(function (x, y) { return x[0] - y[0]; }); p.forEach(function (n) { if (n[0] - g0 > 45) g0 = n[0]; n[4] = g0; }); p.sort(function (x, y) { return x[4] - y[4] || x[2] - y[2]; });
    var out = [], rest = [], work = [[0, p.length]], wait = todo || quiet, views = [], sure = {}, ear = mic ? .8 : 1; Object.keys(lib).forEach(function (k) { lib[k].v.forEach(function (v) { views.push({ k: k, v: v }); }); }); (had || []).forEach(function (r) { sure[r.k] = 1; });
    // (ear: the microphone misses a note here and there)
    function today(k) { return lib[k].plan === Store.day(); }
    // the pieces it is most likely to be: compared by a phrase, by a bar or two, and by everything
    function likely(lo, hi, sizes) {
      var c = views.filter(function (x) { return !x.v.once || hi - lo >= .85 * x.v.once; }), l = []; sizes.forEach(function (z) { c.map(function (x) { return [Math.min(dense(p, lo, hi, x.v.two, z[0]), x.v.w.length) + (sure[x.k] || shown(x.k) || today(x.k) ? .5 : 0), x]; }).filter(function (x) { return x[0] >= 4; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, z[1]).forEach(function (x) { if (l.indexOf(x[1]) < 0) l.push(x[1]); }); }); return l;
    }
    // what was certainly played of this piece: one long stretch, or, when that explains less, several short ones
    function certain(x, lo, hi) {
      var a = align(p, lo, hi, x.v.w), q = a.pairs, n = q.length; if (!n) return null;
      if (x.v.once) { var seen = {}, ex = lib[x.k].ex; q.forEach(function (y) { seen[x.v.w[y[0]].bar] = 1; }); if (Object.keys(seen).length < .85 * (ex.bars - Object.keys(ex.skip || {}).length)) return null; }
      // a few notes in a row can fit many pieces by chance, so a short stretch has to fit better, unless that piece is on screen or in today's plan;
      // tested with made-up practice of known content (session.js): below .7 about half of the names were wrong
      var f = q[0], z = q[n - 1], here = shown(x.k), like = here ? n >= 60 ? .55 : .65 : (n >= 60 ? .7 : .75) * ear, least = here ? LEAST : Math.min(today(x.k) ? 14 : 20, Math.max(today(x.k) ? LEAST : 14, .8 * x.v.w.length)), r = { s: a.s + (here ? 2 : today(x.k) || sure[x.k] ? 1 : 0) - (x.v.h ? 1 : 0), k: x.k, v: x.v, l: [q] };
      function fits(q, much) { var f = q[0], z = q[q.length - 1]; return q.length >= least && q.length >= much * (z[0] - f[0] + 1) && q.length >= much * (z[1] - f[1] + 1); }
      if (fits(q, .8)) return r; if (n >= 60 && z[0] - f[0] + 1 >= .9 * x.v.w.length) like = .55; // from the first line to the last, however many mistakes: that is no chance
      // something else was played in the middle, or a line was left out: two stretches
      var cut = [[]], good; q.forEach(function (y, i) { if (i && (y[0] - q[i - 1][0] > HOLE || y[1] - q[i - 1][1] > HOLE)) cut.push([]); cut[cut.length - 1].push(y); }); cut = cut.filter(function (y) { return fits(y, like); });
      if (cut.length && cut[0].length < n) { r.l = cut; return r; } good = fits(q, like);
      // the same few bars over and over can look like one long, badly played stretch: do short stretches explain more of it?
      var tl = tiles(p, good ? f[1] : lo, good ? z[1] + 1 : hi, x.v.w), sum = tl.reduce(function (m, y) { return m + y.length; }, 0);
      tl = tl.filter(function (y) { return y.length >= least || good && bars({ k: x.k, v: x.v, q: y }, ear); }); if (tl.length && (!good || tl.length > 1 && sum > 1.12 * n)) { r.l = tl; return r; } return good ? r : null;
    }
    function step() {
      var r = work.pop(); if (!r) return last(); var lo = r[0], hi = Math.min(r[1], r[0] + 4000); if (hi < r[1]) work.push([hi, r[1]]); if (hi - lo < LEAST) return step();
      return wait().then(function () {
        var best = null, e = lo; likely(lo, hi, [[48, 6], [16, 4], [4000, 4]]).forEach(function (x) { var c = certain(x, lo, hi); if (c && (!best || c.s > best.s)) best = c; });
        if (!best) { rest.push([lo, hi]); return step(); }
        sure[best.k] = 1; best.l.forEach(function (q) { out.push({ k: best.k, v: best.v, q: q }); if (q[0][1] > e) work.push([e, q[0][1]]); e = q[q.length - 1][1] + 1; }); if (e < hi) work.push([e, hi]); return step();
      });
    }
    // what is left: a few bars of a piece that was played in this playing, is on screen or in today's plan. Of another piece only when the same whole bars came three
    // times or more: one's own figure, played over and over, is easily also somewhere in a hundred pieces
    function last() {
      var l = []; rest.forEach(function (r) { likely(r[0], r[1], [[16, 8]]).concat(views.filter(function (x) { return sure[x.k] || shown(x.k); })).filter(function (x, i, a) { return !x.v.once && a.indexOf(x) === i; }).forEach(function (x) { tiles(p, r[0], r[1], x.v.w).forEach(function (q) { l.push({ k: x.k, v: x.v, q: q }); }); }); });
      l = l.filter(function (o) {
        var n = o.q.length, x = span(o); o.near = shown(o.k) || out.concat((had || []).map(function (r) { return { k: r.k, r: r }; })).some(function (r) { var y = r.r ? [r.r.a, r.r.b] : span(r); return r.k === o.k && y[0] <= x[1] && x[0] <= y[1]; }); if (o.near) return bars(o, ear);
        return n >= (mic ? 10 : 12) && share(o) >= .75 * ear && l.filter(function (z) { var y = span(z); return z.k === o.k && z.v.h === o.v.h && y[0] <= x[1] && x[0] <= y[1]; }).length >= 3;
      }).sort(function (x, y) { return y.near - x.near || y.q.length - x.q.length; });
      l.forEach(function (o) { var a = o.q[0][1], z = o.q[o.q.length - 1][1]; if (!out.some(function (r) { return r.q[0][1] <= z && a <= r.q[r.q.length - 1][1]; })) out.push(o); });
      return once(out.map(function (o) { return run(o, p, mic && notes); }).sort(function (x, y) { return x.o - y.o; }));
    }
    // a widened run can reach over its neighbor: the better one of the two stays
    function once(l) { return !mic ? l : l.filter(function (r, i) { return !l.some(function (z, j) { var both = Math.min(r.o + r.d, z.o + z.d) - Math.max(r.o, z.o); return i !== j && both > .5 * Math.min(r.d, z.d) && (z.d > r.d || z.d === r.d && (z.n > r.n || z.n === r.n && j < i)); }); }); }
    return Promise.resolve(step());
  }
  // through the microphone the first and last bars, and one of two hands that move in octaves, are easily missed at first:
  // look at everything heard around the run and take in what is mostly there
  function widen(ex, all, A, B, h, t0, t1) {
    function at(a, b, x, y, hh) { var l = all.filter(function (n) { return n[0] >= x && n[0] <= y; }); return l.length < 2 ? null : { l: l, r: Grade.heard(l.map(function (n) { return [n[0] / 1000, n[1] / 1000, n[2], n[3] / 100]; }), ex, a, b, hh) }; }
    var got = at(A, B, t0, t1, h), bar = (t1 - t0) / (B - A + 1), k, z; if (h && (z = at(A, B, t0, t1, '')) && z.r.notes >= 75) { got = z; h = ''; }
    function ok(z, n) { var b = z && z.r.bars[n + ex.firstBar]; return b && b.ok >= .5 * b.n; }
    if (!got) return null; for (k = 0; k < 3 && A > 0; k++) { z = at(A - 1, B, t0 - 1.25 * bar, t1, h); if (!ok(z, A - 1)) break; A--; got = z; t0 = z.l[0][0]; }
    for (k = 0; k < 3 && B < ex.bars - 1; k++) { z = at(A, B + 1, t0, t1 + 1.25 * bar, h); if (!ok(z, B + 1)) break; B++; got = z; t1 = z.l[z.l.length - 1][0]; }
    return { r: got.r, l: got.l, A: A, B: B, h: h };
  }
  function run(b, p, mic) {
    var ex = lib[b.k].ex, w = b.v.w, q = b.q, name = named(b), full = name.full, first = full[0], last = full[full.length - 1], whole = !b.v.h && full.length >= .85 * name.n; if (whole) { first = ex.firstBar; last = ex.firstBar + ex.bars - 1; }
    // only the keys that belong to these bars
    var inb = q.filter(function (x) { return w[x[0]].bar >= first && w[x[0]].bar <= last; }), i0 = inb[0][1], i1 = inb[inb.length - 1][1], list = p.slice(i0, i1 + 1).map(function (n) { return [n[0] / 1000, n[1] / 1000, n[2], n[3]]; }), A0 = first - ex.firstBar, B0 = last - ex.firstBar;
    var hand = b.v.h, x = mic && widen(ex, mic, A0, B0, hand, p[i0][4] - 70, p[i1][0] + 70), r = x ? x.r : Grade.keys(list, ex, A0, B0, hand); r.exact = !mic;
    if (x) { hand = x.h; A0 = x.A; B0 = x.B; first = A0 + ex.firstBar; last = B0 + ex.firstBar; whole = !hand && B0 - A0 + 1 >= .85 * ex.bars; if (whole) { A0 = 0; B0 = ex.bars - 1; first = ex.firstBar; last = first + B0; } list = x.l.map(function (n) { return [n[0] / 1000, n[1] / 1000, n[2], n[3]]; }); }
    var t0 = list[0][0], t1 = list[list.length - 1];
    var o = { k: b.k, o: Math.floor(t0), d: Math.ceil(t1[0] + t1[1] - t0), a: first, b: last, w: whole ? 1 : 0, n: r.score, v: Grade.V, q: Coach.quality(r, ex, A0, B0), sum: Coach.facts(r, ex, A0, B0, whole) }; if (hand) o.h = hand; if (ex.own) o.name = L(ex.title);
    return Object.defineProperty(o, 'full', { value: { r: r, ex: ex, a: A0, b: B0 }, enumerable: false });
  }

  // ------------------------------------------------------------------ after a pause: find the runs, grade them, keep the best
  function look(c) {
    if (busy) return new Promise(function (ok) { setTimeout(ok, 500); }).then(function () { return look(c); });
    var from = c.seen, to = c.n.length; if (to <= from) return Promise.resolve(); busy = true;
    // silences of more than six seconds divide the playing
    var bl = [], s = from, k; for (k = from + 1; k < to; k++) if (c.n[k][0] - c.n[k - 1][0] - Math.min(c.n[k - 1][1], 4000) > REST) { bl.push([s, k]); s = k; } bl.push([s, to]);
    return plan().then(function () { return bl.reduce(function (p, b) { return p.then(function () { return b[1] - b[0] < LEAST ? [] : find(c.n.slice(b[0], b[1]), c.mic, c.runs); }).then(function (l) {
      l.forEach(function (r) { var mid = c.at + (r.o + r.d / 2) * 1000; if (Review.taped(P, c.at + r.o * 1000, r.d * 1000) || rec.some(function (x) { return mid > x[0] && mid < (x[1] || Infinity); })) return; c.runs.push(r); count(c, r); }); loose(c, b, l);
    }); }, Promise.resolve()); }).catch(function (e) { console.warn(e); c.bad = 1; }).then(function () { c.seen = to; busy = false; });
  }
  // longer stretches that fit no sheet: kept with their time, so that they can be heard and given a name
  function loose(c, b, l) {
    c.free = c.free || []; var s = b[0]; l = l.slice().sort(function (x, y) { return x.o - y.o; }); function add(e) {
      var n = e - s, a = c.n[s], z = c.n[e - 1]; if (n < 20 || z[0] - a[0] < 10000) return; var o = { o: Math.floor(a[0] / 1000), d: Math.ceil((z[0] + z[1] - a[0]) / 1000), n: n }, w = c.free[c.free.length - 1];
      if (w && !w.name && o.o - w.o - w.d < 20 && !c.runs.some(function (r) { return r.o >= w.o && r.o < o.o; })) { w.d = o.o + o.d - w.o; w.n += n; o = w; } else c.free.push(o);
      var bt = beat(c.n.filter(function (x) { return x[0] >= o.o * 1000 && x[0] <= (o.o + o.d) * 1000; })); if (bt) o.st = bt; else delete o.st;
    }
    l.forEach(function (r) { var e = s; while (e < b[1] && c.n[e][0] < r.o * 1000) e++; add(e); while (e < b[1] && c.n[e][0] <= (r.o + r.d) * 1000) e++; s = e; }); add(b[1]);
  }
  // was the beat even? Works without a sheet: 1 steady, 2 the speed changed, 0 cannot tell
  function beat(n) {
    var on = [], k, f = []; n.forEach(function (x) { if (!on.length || x[0] - on[on.length - 1] > 60) on.push(x[0]); }); if (on.length < 20) return 0;
    for (var t0 = on[0]; t0 + 10000 <= on[on.length - 1] + 1000; t0 += 5000) {
      var l = on.filter(function (x) { return x >= t0 && x < t0 + 10000; }), best = [0, 0], all = 0; if (l.length < 8) continue; all = l.length;
      for (var p = 300; p < 900; p *= 1.01) { var s = 0; l.forEach(function (x) { var d = 1e9; l.forEach(function (y) { d = Math.min(d, Math.abs(y - x - p)); }); s += Math.exp(-d * d / 1250); }); if (s > best[0]) best = [s, p]; }
      if (best[0] > .45 * all) f.push(best[1]);
    }
    if (f.length < 3) return 0; var m = f.slice().sort(function (a, b) { return a - b; })[f.length >> 1]; f = f.map(function (x) { var b = 9; [1 / 3, .5, 2 / 3, 1, 1.5, 2, 3].forEach(function (q) { if (Math.abs(x * q / m - 1) < Math.abs(b - 1)) b = x * q / m; }); return b; }).sort(function (a, b) { return a - b; });
    var sp = f[Math.floor(.9 * (f.length - 1))] - f[Math.ceil(.1 * (f.length - 1))]; return sp <= .05 ? 1 : sp >= .12 ? 2 : 0;
  }
  // a room, or a string that rings on, lets the microphone hear one key twice or three times within a moment: only the first one, unless it comes back louder
  function single(l) {
    var was = {}; return l.slice().sort(function (x, y) { return x[0] - y[0]; }).filter(function (n) { var z = was[n[2]], yes = !z || n[0] - z[0] > 320 || n[3] > 1.15 * z[1]; if (yes) was[n[2]] = [n[0], n[3]]; return yes; });
  }
  // through the microphone the sheet on the screen comes first: when nearly all of it was played, from the first line to the last, it is that piece, also where another one has the same bars
  function open(notes, l) {
    Object.keys(lib).filter(shown).forEach(function (k) {
      var ex = lib[k].ex, B = ex.bars - 1; if (l.some(function (r) { return r.k === k && r.w; }) || notes.length < LEAST) return;
      var r = Grade.heard(notes.map(function (n) { return [n[0] / 1000, n[1] / 1000, n[2], n[3] / 100]; }), ex, 0, B, ''), on = r.play.filter(function (x) { return x.i >= 0; }); if (on.length < LEAST || r.notes < 75 || r.timing < 65 || r.score < 40) return;
      var t0 = on[0].at, z = on[on.length - 1], o = { k: k, o: Math.floor(t0), d: Math.ceil(z.at + z.dur - t0), a: ex.firstBar, b: ex.firstBar + B, w: 1, n: r.score, v: Grade.V, q: Coach.quality(r, ex, 0, B), sum: Coach.facts(r, ex, 0, B, true) }; if (ex.own) o.name = L(ex.title);
      if (r.play.filter(function (x) { return x.at >= t0 && x.at <= z.at; }).length > 3 * r.total) return; Object.defineProperty(o, 'full', { value: { r: r, ex: ex, a: 0, b: B }, enumerable: false });
      l = l.filter(function (x) { return Math.min(x.o + x.d, o.o + o.d) - Math.max(x.o, o.o) <= .3 * Math.min(x.d, o.d); }).concat(o).sort(function (x, y) { return x.o - y.o; });
    }); return l;
  }
  // the known pieces first; what is left over is compared with the whole library
  function find(notes, mic, had) {
    // hands that move in octaves look like overtones: when nothing was found without those, look once more with them
    var once = mic ? single(notes) : notes, twice = mic && notes.length - once.length >= .15 * notes.length;
    function go() {
      return match(notes, null, mic, false, had).then(function (l) { return l.length || !mic ? l : match(notes, null, mic, true, had); }).then(function (l) {
        return !twice ? l : match(once, null, mic, false, had).then(function (m) { return most(m) > most(l) ? m : l; });
      });
    }
    function most(l) { return l.reduce(function (s, r) { return s + r.d; }, 0); }
    function first() { return go().then(function (l) { return mic ? open(notes, l) : l; }); }
    return first().then(function more(l, n) {
      var left = (mic ? clear(notes) : notes).filter(function (n) { return !l.some(function (r) { return n[0] >= r.o * 1000 && n[0] <= (r.o + r.d) * 1000; }); }), g = -999; left = left.map(function (n) { if (n[0] - g > 45) g = n[0]; return [n[0], n[1], n[2], n[3], g]; });
      return wider(left).then(function (yes) { return !yes ? l : first().then(function (l) { return n === 1 ? l : more(l, 1); }); });
    });
  }
  function count(c, r) {
    var D = (Family.profiles[c.who] || {}).data; if (!D) return; var me = c.who === S.who, f = r.full, day = Store.day(), at = f.at = c.at + r.o * 1000, foc = D.focus[r.k], cover = foc && foc.a != null && !r.h && f.a <= foc.a && f.b >= foc.b;
    if (me && !c.redo && Store.day(new Date(at)) === day && !Day.has(r.k) && (r.w || cover || !r.h && (r.b - r.a + 1) / f.ex.bars >= .5)) Day.mark(r.k);
    if (r.w) {
      var g = Grade.book(D.grades[r.k]), d0 = Store.day(new Date(at)), top = (g.h || []).filter(function (h) { return Store.day(new Date(h[0])) === d0; }).reduce(function (m, h) { return Math.max(m, h[1]); }, -1);
      if (c.redo && (g.h || []).some(function (h) { return Math.abs(h[0] - at) < 3000; })) return; f.up = g.best && r.n > g.best ? r.n - g.best : 0; if (!c.redo) g.n[S.device] = (g.n[S.device] || 0) + 1; if (r.name) g.name = r.name;
      if (r.n > top) { if (c.mic && me && !c.redo) Listen.clip(c.at, r, f); g.best = Math.max(g.best, r.n); if (!(g.t > at)) { g.last = r.n; g.t = at; } g.h = (g.h || []).concat([[at, r.n]]).sort(function (x, y) { return x[0] - y[0]; }).slice(-30); var fx = Coach.look(f.r, f.ex, f.a, f.b).fix; if (fx) D.focus[r.k] = Object.assign(fx, { t: Date.now(), f0: f.ex.firstBar }); else if (foc) { foc.ok = true; foc.t = Date.now(); } }
      D.grades[r.k] = g;
    } else if (cover && !foc.ok && r.n >= 80) { foc.ok = true; foc.t = Date.now(); }
    Store.progress(); if (me && !c.redo && Date.now() - at < 20 * 60000) dispatchEvent(new CustomEvent('realrun', { detail: r }));
  }

  // ------------------------------------------------------------------ what is shown
  function hm(x) { return new Date(x).toLocaleTimeString(Lang.loc, { hour: S.lang === 'vi' ? '2-digit' : 'numeric', minute: '2-digit' }); }
  // parts with less than a quarter of an hour between them are one sitting
  function sittings(p, d) {
    var out = []; Object.keys(p.plays || {}).filter(function (id) { var m = p.plays[id]; return !m.del && Store.day(new Date(m.at)) === d; }).sort(function (a, b) { return p.plays[a].at - p.plays[b].at; }).forEach(function (id) { var m = p.plays[id], z = out[out.length - 1]; if (!z || m.at - z.end > 15 * 60000) out.push(z = { id: id, ids: [], at: m.at, secs: 0, runs: [], free: [] }); z.ids.push(id); z.end = m.at + m.len * 1000; z.secs += m.secs; (m.runs || []).forEach(function (r) { z.runs.push({ r: r, id: id }); }); (m.free || []).forEach(function (f) { z.free.push({ f: f, id: id }); });
      // tries made with the record button were graded there: they belong in this list too
      Object.keys(p.takes || {}).forEach(function (k) { var x = p.takes[k], s = x.sum, o = Math.round((x.at - m.at) / 1000 - x.secs); if (s && s.x && x.score != null && !x.gone && o > -8 && o < m.len) z.runs.push({ r: { k: x.key, o: Math.max(0, o), d: x.secs, a: s.a, b: s.b, w: s.w, n: x.score, name: x.name }, id: id }); });
    });
    out.forEach(function (z) { z.runs.sort(function (x, y) { return p.plays[x.id].at + x.r.o * 1000 - p.plays[y.id].at - y.r.o * 1000; }); });
    return out;
  }
  function mins(s) { return s < 60 ? t('rlUnder') : t('min', { n: Math.floor(s / 60) }); }
  function html(who, p, d, names) {
    var s = Day.reals(d, p), l = sittings(p, d); if (!s && !l.length) return '';
    return '<div class="rl"><h4>' + Ic('piano') + ' ' + t('rlT') + '</h4><p><b>' + mins(s) + '</b> <span class="muted">' + t('rlOf', { n: Day.goalOn(d, p) }) + '</span></p>' + l.map(function (z) {
      var ks = []; z.runs.forEach(function (x) { var n = names(x.r.k, x.r); if (ks.indexOf(n) < 0) ks.push(n); }); z.free.forEach(function (x) { var n = x.f.name || t('rlFree'); if (ks.indexOf(n) < 0) ks.push(n); });
      return '<a class="recrow" href="#/family/' + who + '/real/' + z.id + '"><span class="grow"><b>' + hm(z.at) + '–' + hm(z.end) + '</b><small class="muted">' + mins(z.secs) + '\u00a0· ' + (ks.length ? esc(ks.slice(0, 4).join(S.lang === 'zh' ? '、' : ', ')) + (ks.length > 4 ? ' +' + (ks.length - 4) : '') : t('rlFree')) + '</small></span><span class="btn sm">' + Ic('play') + ' ' + t('hearIt') + '</span></a>';
    }).join('') + '<p class="small muted">' + t('rlNote') + '</p></div>';
  }
  // plays saved keys with the app's own piano; long silences are shortened
  function player(box, parts) {
    var ev = [], press = [], feet = [], at = 0, start = {}, ctx = Music.audio(), out = ctx.createGain(), pos = 0, t0 = 0, k = 0, iv = null, live = [], buf = {}; out.gain.value = 1.6; out.connect(Music.out());
    parts.forEach(function (c) { var z = null, map = start[c.id] = []; at += ev.length ? 1.5 : 0; sustain(c.n, c.p).forEach(function (n, q) { if (z) at += Math.min(2500, Math.max(0, n[0] - z)) / 1000; z = n[0]; map.push([n[0] / 1000, at]); ev.push([at, Math.min(n[1] / 1000, 8), n[2], n[3] / 100]); press.push([at, c.n[q][1] / 1000, n[2]]); });
      for (var y = 0; c.p && map.length && y + 1 < c.p.length; y += 2) { var s0 = c.p[y] / 1000, g = 0; while (g + 1 < map.length && map[g + 1][0] <= s0) g++; feet.push([map[g][1] + Math.max(-.5, Math.min(2.5, s0 - map[g][0])), c.p[y + 1]]); } });
    var len = ev.length ? ev[ev.length - 1][0] + 2 : 0; function mm(x) { return Math.floor(x / 60) + ':' + ('0' + Math.floor(x % 60)).slice(-2); }
    box.innerHTML = '<div class="row nomt rlp"><button class="btn primary" data-p>' + Ic('play') + ' ' + t('hearIt') + '</button><input type="range" min="0" max="' + Math.ceil(len) + '" step="1" value="0" aria-label="' + t('rlSeek') + '"><span class="small muted" data-t></span><span class="ped" hidden>' + t('rvPed') + '</span></div><div class="inst"></div>';
    // the keys and the pedal that were really used, lit in time with the sound
    var ks = box.querySelector('.inst'), pd = box.querySelector('.ped'), all = ev.map(function (e) { return e[2]; }), kw = Math.min(box.clientWidth || 600, 1100), lit = ''; if (ev.length) ks.innerHTML = Music.piano([Math.min.apply(null, all), Math.max.apply(null, all)], kw, 120);
    function lamps(on) {
      var now = {}; if (on) press.forEach(function (e) { if (e[0] <= pos && pos < e[0] + Math.max(.14, e[1])) now[e[2]] = 1; }); var s = Object.keys(now).join(); if (s !== lit) { lit = s; ks.querySelectorAll('.key').forEach(function (g) { if (now[g.dataset.m]) g.dataset.p = 'on'; else delete g.dataset.p; }); }
      var d = 0; if (on) feet.forEach(function (f) { if (f[0] <= pos) d = f[1]; }); pd.hidden = !d;
    }
    function frame() { if (!iv) return; pos = Math.max(0, ctx.currentTime - t0); lamps(true); requestAnimationFrame(frame); }
    var b = box.querySelector('[data-p]'), sl = box.querySelector('input'), tx = box.querySelector('[data-t]');
    function show() { if (document.activeElement !== sl || iv) sl.value = pos; tx.textContent = mm(pos) + ' / ' + mm(len); }
    function stop() { clearInterval(iv); iv = null; playing = false; live.forEach(function (s) { try { s.stop(); } catch (e) { /* already over */ } }); live = []; b.innerHTML = Ic('play') + ' ' + t('hearIt'); show(); lamps(false); }
    function play(from) {
      stop(); stopSound(); if (from != null) pos = from; if (pos >= len - .5) pos = 0; b.textContent = t('loading'); var ps = {}; ev.forEach(function (e) { ps[e[2]] = 1; }); ctx.resume();
      return Promise.all(Object.keys(ps).map(function (m) { return buf[m] || Music.ready('piano', +m).then(function (s) { buf[m] = s; }, function () {}); })).then(function () {
        if (!box.isConnected || iv) return; t0 = ctx.currentTime + .1 - pos; k = 0; while (k < ev.length && ev[k][0] < pos) k++; b.innerHTML = Ic('stop') + ' ' + t('stop');
        playing = true; iv = setInterval(function () {
          if (!box.isConnected) return stop(); pos = Math.max(0, ctx.currentTime - t0); if (pos >= len) { pos = 0; return stop(); }
          while (k < ev.length && ev[k][0] < pos + .4) { var e = ev[k++], s = buf[e[2]]; if (!s) continue; var src = Music.source(ctx, s), g = ctx.createGain(), w = Math.max(ctx.currentTime, t0 + e[0]); g.gain.value = s.g * (.4 + 2.2 * e[3] * e[3]); g.gain.setTargetAtTime(0, w + e[1], .07); src.connect(g); g.connect(out); src.start(w, s.at); src.stop(w + e[1] + .6); live.push(src); } if (live.length > 200) live = live.slice(-100);
          show();
        }, 120); frame();
      });
    }
    if (App.played && Date.now() - App.played < 15000) { App.played = 0; setTimeout(function () { if (box.isConnected && !iv) play(); }, 0); }
    b.onclick = function () { if (iv) stop(); else play(); }; sl.oninput = function () { pos = +sl.value; if (iv) play(pos); else show(); }; show(); App.cleanup.push(stop);
    // "id" is the part, "o" the seconds in it
    return { at: function (id, o) { var m = start[id] || [], x = 0; for (var q = 0; q < m.length && m[q][0] <= o + 1; q++) x = m[q][1] - Math.max(0, m[q][0] - o); play(Math.max(0, x - .2)); } };
  }
  function page(who, id, nm, name) {
    var p = Store.fill((Family.profiles[who] || {}).data), m = p.plays[id], z = m && sittings(p, Store.day(new Date(m.at))).filter(function (x) { return x.ids.indexOf(id) >= 0; })[0]; if (!z) return false;
    // the same bars played several times in a row are one line, with the best try
    var rows = []; z.runs.forEach(function (x) { var g = rows[rows.length - 1], r = x.r, o = g && g.x.r; if (g && !r.w && !o.w && o.k === r.k && (o.h || '') === (r.h || '') && Math.abs(o.a - r.a) < 2 && Math.abs(o.b - r.b) < 2) { g.n++; if (r.n > o.n) g.x = x; } else rows.push({ x: x, first: x, n: 1 }); });
    var back = '#/family/' + who;
    App.frame(null, '', '<a class="back" href="' + back + '">' + Ic('left') + ' ' + esc(name) + '</a><div class="hero"><h1>' + t('rlT') + '</h1><p class="muted">' + new Date(z.at).toLocaleDateString(Lang.loc, { weekday: 'long', day: 'numeric', month: 'long' }) + Lang.mark(', ') + hm(z.at) + '–' + hm(z.end) + '\u00a0· ' + mins(z.secs) + '</p></div><div class="card" id="rlp"><p class="muted">' + t('loading') + '</p></div><div class="card"><h3>' + t('rlWhat') + '</h3>' + (rows.map(function (g, q) {
      var x = g.x, r = x.r; return '<button class="recrow rlr" data-q="' + q + '"><span class="grow"><b>' + esc(nm(r.k, r)) + '</b><small class="muted">' + hm(p.plays[g.first.id].at + g.first.r.o * 1000) + '\u00a0· ' + (r.w ? t('rlWhole') : t(r.a === r.b ? 'rlBar' : 'rlBars', { a: r.a, b: r.b })) + (r.h ? '\u00a0· ' + t('rl' + r.h) : '') + (g.n > 1 ? '\u00a0· ' + t('rlTimes', { n: g.n }) : '') + '</small></span><b>' + (g.n > 1 ? '<small class="muted">' + t('rlBest') + '</small> ' : '') + r.n + '</b><span class="btn sm">▶</span></button>';
    }).join('') || (z.free.length ? '' : '<p class="muted">' + t('rlNoRun') + '</p>')) + (z.free.length ? '<h4>' + t('rlOther') + '</h4><p class="small muted">' + t('rlOtherN') + '</p>' + z.free.map(function (x, q) {
      var f = x.f; return '<div class="recrow rlf" data-q="' + q + '"><span class="grow"><input type="text" maxlength="60" value="' + esc(f.name || '') + '" placeholder="' + t('rlName') + '" aria-label="' + t('rlName') + '"><small class="muted">' + hm(p.plays[x.id].at + f.o * 1000) + '\u00a0· ' + (f.d < 60 ? t('rlSecs', { n: f.d }) : mins(f.d)) + (f.st ? '\u00a0· ' + t('rlSt' + f.st) : '') + '</small></span><button class="btn sm" data-hear aria-label="' + t('hearIt') + '">▶</button></div>';
    }).join('') + '<div class="row"><a class="btn sm" href="#/' + (course() || { id: 'piano-intermediate' }).id + '/pieces">' + t('rlSheet') + '</a><button class="btn sm" id="rlre">' + t('rlRe') + '</button> <span class="small" id="rlrm" role="status"></span></div>' : '') + '<p class="small muted">' + t('rlRunN') + '</p></div><p><button class="btn ghost" id="rld">' + t('rlDel') + '</button></p>');
    document.querySelectorAll('.rlf input').forEach(function (e) { e.onchange = function () { var x = z.free[+e.closest('.rlf').dataset.q], m = Family.profiles[who].data.plays[x.id]; x.f.name = e.value.trim() || undefined; m.t = Date.now(); Store.progress(true); Sync.changed(true); }; });
    document.getElementById('rld').onclick = function () { if (!sure(this)) { this.textContent = t('delSure'); this.classList.add('danger'); return; } z.ids.forEach(function (i) { var x = Family.profiles[who].data.plays[i]; x.del = true; delete x.runs; x.t = Date.now(); }); Plays.all().then(function (l) { l.forEach(function (x) { if (z.ids.indexOf(x.rid) >= 0) Plays.del(x.id); }); }); Store.progress(true); Sync.changed(true); location.hash = back; };
    return Promise.all(z.ids.map(function (i) { return Sync.keys(who, i).then(function (o) { return { id: i, n: unflat(o.n), p: o.p }; }, function (e) { return { id: i, n: [], e: e }; }); })).then(function (l) {
      var box = document.getElementById('rlp'); if (!box) return; var ok = l.filter(function (x) { return x.n.length; }); if (!ok.length) { box.innerHTML = '<p>' + t((l[0].e || {}).gone ? 'notYet' : 'soundErr') + '</p>'; return; }
      var pl = player(box, ok); document.querySelectorAll('.rlr').forEach(function (b) { b.onclick = function () { var x = rows[+b.dataset.q].x; pl.at(x.id, x.r.o); }; }); document.querySelectorAll('.rlf [data-hear]').forEach(function (b) { b.onclick = function () { var x = z.free[+b.parentNode.dataset.q]; pl.at(x.id, x.f.o); }; });
      var re = document.getElementById('rlre'); if (re) re.onclick = function () { re.disabled = true; document.getElementById('rlrm').textContent = t('loading'); recheck(who, ok).then(function (n) { if (n) return App.route(true); re.disabled = false; document.getElementById('rlrm').textContent = t('rlReNo'); }); };
    });
  }
  // after a sheet was added: look at the unknown stretches once more
  function recheck(who, parts) {
    var found = 0; return parts.reduce(function (q, o) { return q.then(function () {
      var m = Family.profiles[who].data.plays[o.id], c = { rid: o.id, who: who, at: m.at, runs: m.runs || [] }, left = []; return (m.free || []).reduce(function (q, f) { return q.then(function () { return find(o.n.filter(function (n) { return n[0] >= f.o * 1000 && n[0] <= (f.o + f.d) * 1000; }), m.mic, c.runs); }).then(function (l) { if (!l.length) return left.push(f); found += l.length; l.forEach(function (r) { if (Review.taped(Family.profiles[who].data, c.at + r.o * 1000, r.d * 1000)) return; c.runs.push(r); count(c, r); }); }); }, Promise.resolve()).then(function () { c.runs.sort(function (a, b) { return a.o - b.o; }); m.runs = c.runs; if (left.length) m.free = left; else delete m.free; m.t = Date.now(); });
    }); }, Promise.resolve()).then(function () { if (found) { Store.progress(true); Sync.changed(true); } return found; });
  }
  // the strip under the tabs: is the piano on, and is the playing being saved
  // the same in the slim bar of a sheet page
  function small(r) {
    function b(at, ic, txt, cls) { return '<button class="btn sm ' + (cls || '') + '" ' + at + ' aria-label="' + txt + '" title="' + txt + '">' + Ic(ic) + '<span class="lg">' + txt + '</span></button>'; }
    if (Listen.busy()) return Listen.small(); if (Listen.strings()) return Listen.can ? '<button class="btn sm primary" data-listen="start" aria-label="' + t('micOn') + '" title="' + t('micOn') + '">' + Ic('mic') + '<span class="lg">' + t('micT') + '</span></button>' : '';
    if (!Clock.course) return '';
    if (r) return '<button class="btn sm pcon" data-chip aria-label="' + t('miOn') + (on() ? '. ' + t(Sync.on() ? 'rlSaving' : 'rlSave1') : '') + '" title="' + (on() ? t(Sync.on() ? 'rlSaving' : 'rlSave1') : t('rlOff')) + '">' + Ic('piano') + '<span class="lg">' + t('pcOn') + '</span>' + (on() ? '<i class="dotr"></i>' : '') + '</button>';
    return (Midi.can ? b(S.midi !== false && S.via ? 'data-quick' : 'data-chip', 'piano', t('miB')) : '') + (Listen.can ? b('data-listen="start"', 'mic', t('lsStart'), 'primary') : '');
  }
  function strip() {
    var el = document.getElementById('ps'); if (!el) return; var here = !!document.querySelector('.lsrow'), hear = function (c) { return Listen.can && !here ? ' ' + Listen.button(c) : ''; }, c = course(), r = Midi.ready(), h = '', mini = el.classList.contains('mini');
    if (mini) h = small(r); else
    if (Listen.busy()) h = Listen.html();
    else if (Listen.strings()) h = Listen.html() || (here || !document.querySelector('.steps') ? '' : '<span>' + Ic('mic') + ' <span class="tabL">' + t('clkHowG') + '</span><span class="tabS">' + t('lsOff') + '</span></span>' + hear());
    else if (c && Clock.course && Clock.course.view === 'keyboard' && (r || Midi.freed || !here || S.midi !== false && S.via && Midi.can)) {
      if (r) h = '<span class="on">' + Ic('piano') + ' ' + Ic('check') + ' <span class="tabL">' + t('miOn') + '</span><span class="tabS">' + t('pcOn') + '</span></span> <span>' + (on() ? '<i class="dotr"></i><span class="tabL">' + t(Sync.on() ? 'rlSaving' : 'rlSave1') + '</span><span class="tabS">' + t('rlSavS') + '</span>' + (Day.reals() >= 60 ? '<span class="tabL"> · <b>' + mins(Day.reals()) + '</b></span>' : '') : t('rlOff')) + '</span> ' + Midi.offButton('sm');
      else if (Midi.freed) h = '<span>' + Ic('piano') + ' ' + t('miFree') + (Midi.freed === 'miFree' ? '' : ' ' + t(Midi.freed)) + '</span> <button class="btn sm" data-quick>' + t('miB') + '</button>' + hear('sm');
      else if (S.midi !== false && S.via && Midi.can) h = Ble.waiting() ? '<span>' + Ic('piano') + ' ' + t('rlWait') + '</span>' : '<span>' + Ic('piano') + ' ' + t(S.via === 'ble' ? 'rlTap' : 'rlPlug') + '</span> <button class="btn sm primary" data-quick>' + t('miB') + '</button>' + hear('sm');
      // where a piano can never be connected (browsers on iPhone and iPad) its absence is not worth a word
      if (!r) h = Listen.html() || h || (Midi.can && hear() ? '<span>' + t('lsOffer') + '</span>' : '') + hear();
    }
    // the same button elsewhere on the page: while the microphone is on it finishes
    document.querySelectorAll('.app [data-listen], main [data-listen]').forEach(function (b) { if (el.contains(b)) return; var on1 = Listen.busy(), k = on1 ? 'stop' : 'start'; if (b.dataset.listen === k) return; b.dataset.listen = k; b.innerHTML = Ic(on1 ? 'stop' : 'mic') + ' ' + (on1 ? t('lsFin') : Listen.word()); });
    if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; el.hidden = !h; }
  }
  // with the app open in two tabs, only one saves the playing: the one in view, or the one that holds the Bluetooth piano
  function claim() {
    if (mine || Date.now() - asked < 3000) return; asked = Date.now();
    navigator.locks.request('piano-keys', { steal: true }, function () { mine = true; pend.splice(0).forEach(key); return new Promise(function () {}); }).catch(function () { mine = false; if (cur) close(); });
  }
  // playing that was cut off (the page closed, the battery died) is finished later; and if an old version of the app wrote over
  // the family's progress, what this device recorded is put back
  function mend() {
    var now = Date.now(); return Plays.all().then(function (l) {
      var real = {}; return l.reduce(function (p, x) {
        var D = (Family.profiles[x.who] || {}).data, m = D && D.plays && D.plays[x.rid], c = { rid: x.rid, who: x.who, at: x.at, n: unflat(x.n), p: x.p, l: x.l, ms: x.ms, seen: x.seen, runs: x.runs || [], free: x.free, counted: x.counted, mic: x.mic }; if (!D || Family.profiles[x.who].del || Store.past(x.who, x.at)) return p;
        var k = x.who + ' ' + Store.day(new Date(x.at)); if (!m || !m.del) real[k] = (real[k] || 0) + x.ms;
        if (x.done) { if (x.at < now - 30 * 864e5 && m && (m.up || m.del)) Plays.del(x.id); else if (!m) tell(c); else if ((x.rule || 1) < RULE && x.who === S.who && !m.del && !m.thin && x.at > now - 30 * 864e5 && !cur && !Listen.busy() && now > later) return p.then(function () { return redo(c); }); return p; }
        return cur && cur.rid === x.rid || x.t > now - 90000 ? p : p.then(function () { return finish(c); });
      }, Promise.resolve()).then(function () { Object.keys(real).forEach(function (k) { var a = k.split(' '), D = Family.profiles[a[0]].data, L0 = D.log[a[1]] = D.log[a[1]] || { s: {}, r: {}, i: {} }, s = Math.floor(real[k] / 1000); L0.p = L0.p || {}; if ((L0.p[S.device] || 0) < s - 2) { L0.p[S.device] = s; Store.progress(); } }); });
    }).catch(function (e) { console.warn(e); });
  }
  window.Real = {
    on: on, keys: function () { return Date.now() - Math.max(Midi.ready() && cur && !cur.mic ? lastKey : 0, touched) < 5000; },
    // a key that the learner pressed while the app plays the piano, or tapped on the screen: it counts as time, and it is not saved or graded
    touch: function (at, screen) { touched = Date.now(); time(at, screen); }, active: function () { return Listen.active() || Real.keys(); }, heard: heard, mins: mins, sounding: function () { return playing; }, meet: meet, match: match, clear: clear, plan: plan, html: html, page: page, strip: strip, sittings: sittings, flat: flat, unflat: unflat, lib: lib, find: find, beat: beat, sustain: sustain,
    // while the record button is used, the recording is what gets graded
    recording: function (v) { if (v) rec.push([Date.now(), 0]); else if (rec.length) rec[rec.length - 1][1] = Date.now(); }, flush: close, mend: mend, // may the page load a new release by itself? Not with a Bluetooth piano, connected or expected back: after a reload it needs a press again
    // the app was playing the piano until then: that time is not the learner's
    skip: function (at) { if (evs.length && at <= evs[evs.length - 1]) return; evs.push(at); skipTo = at; },
    // notes recognized in a recording, at these page times: what the clock did not count while they were played
    late: function (l, strings) { l.forEach(function (at) { time(at, strings); }); },
    idle: function () { return !cur && !busy && !Out.busy() && !Listen.busy() && Date.now() - lastKey > 60000 && !Ble.on() && !(Ble.waiting() && Date.now() - Ble.since() < 3 * 3600000); }
  };
  addEventListener('sheetsnew', function () { planned = ''; }); Midi.listen(key); Midi.onpedal = foot; setInterval(function () { tick(); strip(); }, 1000);
  addEventListener('pagehide', function () { if (cur) { tell(cur); keep(cur); Store.now(); } });
  setTimeout(mend, 5000); setInterval(function () { if (!cur && !busy && !document.hidden) mend(); }, 60000);
})();
