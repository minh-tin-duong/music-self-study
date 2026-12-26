/* Grades a recording on this device. A small neural network (Spotify's Basic Pitch, Apache-2.0) turns the sound into
   notes; the rest compares those notes with the score. Nothing is uploaded. */
(function () {
  'use strict';
  var lib, V = (document.currentScript.src.match(/v=([^&]+)/) || [0, '1'])[1];
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { s.remove(); no(new Error(src)); }; document.head.appendChild(s); }); }
  function model() {
    return lib || (lib = script('vendor/basic-pitch/basic-pitch.js?v=' + V).then(function () { var B = window.BasicPitchLib; B.tf.setWasmPaths('vendor/basic-pitch/'); return B.tf.setBackend('wasm').then(function (ok) { return ok || B.tf.setBackend('cpu'); }).then(function () { return B.tf.ready(); }).then(function () { return new B.BasicPitch('vendor/basic-pitch/model.json'); }); }).then(function (bp) { return bp.model.then(function () {
      // cut the sound into overlapping 2 s windows ourselves: the library's own version fails on the WebAssembly engine
      var tf = window.BasicPitchLib.tf, W = 43844, LAP = 7680;
      bp.prepareData = function (d) {
        var hop = W - LAP, n = Math.ceil((d.length + LAP / 2) / hop), all = new Float32Array(n * W);
        for (var i = 0; i < n; i++) { var a = i * hop - LAP / 2, from = Math.max(0, a); if (from < d.length) all.set(d.subarray(from, Math.min(d.length, a + W)), i * W + from - a); }
        return Promise.resolve([tf.tensor3d(all, [n, W, 1], 'float32'), d.length]);
      };
      return bp;
    }); }).catch(function (e) { lib = null; throw e; }));
  }
  // any audio -> one channel at the 22050 Hz the model expects, starting at "from" seconds, with even loudness
  function mono(buf, from) {
    var secs = Math.max(.1, buf.duration - from), o = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.ceil(secs * 22050), 22050), s = o.createBufferSource();
    s.buffer = buf; s.connect(o.destination); s.start(0, from);
    return o.startRendering().then(function (r) { var d = r.getChannelData(0), m = 0, i; for (i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); if (m > .003) for (i = 0; i < d.length; i++) d[i] *= .8 / m; return { data: d, peak: m }; });
  }
  function hear(buf, from, progress) {
    return Promise.all([model(), mono(buf, from || 0)]).then(function (r) {
      if (r[1].peak < .003) return [];
      var F = [], O = [];
      return r[0].evaluateModel(r[1].data, function (f, o) { F.push.apply(F, f); O.push.apply(O, o); }, progress || function () {}).then(function () {
        var B = window.BasicPitchLib;
        return B.noteFramesToTime(B.outputToNotesPoly(F, O, .5, .3, 6, true, 1400, 60)).map(function (n) { return { at: n.startTimeSeconds, dur: n.durationSeconds, midi: n.pitchMidi, amp: n.amplitude }; }).sort(function (a, b) { return a.at - b.at || a.midi - b.midi; });
      });
    });
  }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[a.length >> 1] : 0; }

  /* want: [{beat, midi, i (event), bar}], got: [{at, midi, amp}]. The player may use any tempo and may stop and go on. */
  // How much of the playing was the piece: keys that are not in the music lower the grade in proportion, so as many wrong keys as right
  // ones halve it. A few slips are free, and a wrong key in the place of a missed note is not counted twice, up to one note in ten.
  // A microphone also hears sounds that nobody played: there more is free and the rest counts half.
  function pure(right, extra, swaps, N, exact) { var e = Math.max(0, exact ? extra - Math.min(swaps, .1 * N) - .02 * N : (extra - .15 * N) * .5); return right ? right / (right + e) : 0; }
  function compare(want, got, bpm, exact) {
    // best overall tempo and start: try pairs of same-pitch notes, count how many notes land near their place
    var best = { n: -1, spb: 60 / bpm, t0: got.length ? got[0].at : 0 }, r, j, k;
    var firsts = want.slice(0, 6), by = {}; got.forEach(function (g) { (by[g.midi] = by[g.midi] || []).push(g.at); });
    for (r = -14; r <= 14; r++) {
      var spb = 60 / bpm * Math.pow(1.07, r);
      firsts.forEach(function (w) { got.slice(0, 40).forEach(function (g) {
        if (g.midi !== w.midi) return; var t0 = g.at - w.beat * spb, n = 0;
        want.forEach(function (x) { var at = t0 + x.beat * spb, d = 9, l = by[x.midi] || []; for (j = 0; j < l.length; j++) d = Math.min(d, Math.abs(l[j] - at) / spb); if (d < .35) n += 1 - d; });
        if (n > best.n) best = { n: n, spb: spb, t0: t0 };
      }); });
    }
    // line the two lists up in order; same pitch scores, and being near the expected time breaks ties
    var N = want.length, M = got.length, D = [], B = [];
    for (k = 0; k <= N; k++) { D.push(new Float32Array(M + 1)); B.push(new Uint8Array(M + 1)); }
    for (k = 1; k <= N; k++) for (j = 1; j <= M; j++) {
      var w = want[k - 1], g = got[j - 1], same = g.midi === w.midi, near = Math.max(0, 1 - Math.abs(g.at - best.t0 - w.beat * best.spb) / best.spb), s = same ? 1 + .4 * near + .1 * g.amp : -9;
      var m = D[k - 1][j - 1] + s, u = D[k - 1][j], l = D[k][j - 1] - .02;
      if (m >= u && m >= l) { D[k][j] = m; B[k][j] = 1; } else if (u >= l) { D[k][j] = u; B[k][j] = 2; } else { D[k][j] = l; B[k][j] = 3; }
    }
    var hit = new Array(N), used = {}; k = N; j = M;
    while (k > 0 && j > 0) { if (B[k][j] === 1) { hit[k - 1] = j - 1; used[j - 1] = 1; k--; j--; } else if (B[k][j] === 2) k--; else j--; }
    // notes struck together may be heard in another order: give the missed ones a second chance beside a matched partner
    want.forEach(function (w, a) {
      if (hit[a] != null) return;
      want.forEach(function (p, b) { if (hit[a] == null && hit[b] != null && Math.abs(p.beat - w.beat) < .01) for (var q = 0; q < M; q++) if (!used[q] && got[q].midi === w.midi && Math.abs(got[q].at - got[hit[b]].at) < .16) { hit[a] = q; used[q] = 1; break; } });
    });
    // where the same notes come twice in a row and were played once, take the place that fits the time since the note before, so that
    // the part left out is marked as missing and not the part that was played
    var pace = []; want.forEach(function (w, a) { if (hit[a] == null) return; var z = pace[pace.length - 1], t = got[hit[a]].at; if (!z || w.beat - z.b > .01) pace.push({ b: w.beat, t: t }); });
    var usual = median(pace.slice(1).map(function (x, q) { return (x.t - pace[q].t) / (x.b - pace[q].b); })) || best.spb, prev = null, last = -1;
    want.forEach(function (w, a) {
      if (hit[a] == null) return; var t = got[hit[a]].at, to = a;
      // a note struck together with others of its own chord stays with them
      var tied = want.some(function (x, b) { return b !== a && hit[b] != null && Math.abs(x.beat - w.beat) < .01 && Math.abs(got[hit[b]].at - t) < .09; });
      if (prev && !tied) { var miss = function (x) { return Math.abs((t - prev.t) / usual - (want[x].beat - prev.b)); }; for (var q = last + 1; q < a; q++) if (hit[q] == null && want[q].midi === w.midi && miss(q) < miss(to) - .2) to = q; }
      if (to !== a) { hit[to] = hit[a]; hit[a] = null; } last = to; if (!prev || want[to].beat - prev.b > .01) prev = { b: want[to].beat, t: t };
    });
    // rhythm: compare each gap between notes with the player's own usual beat
    var on = []; want.forEach(function (w, a) { if (hit[a] == null) return; var t = got[hit[a]].at, z = on[on.length - 1]; if (z && Math.abs(z.beat - w.beat) < .01) z.at = Math.min(z.at, t); else on.push({ beat: w.beat, at: t, i: w.i }); });
    var ratios = [], late = {}, off = {}; for (k = 1; k < on.length; k++) ratios.push((on[k].at - on[k - 1].at) / (on[k].beat - on[k - 1].beat));
    var beat = median(ratios) || best.spb, good = 0;
    for (k = 1; k < on.length; k++) { var gap = on[k].beat - on[k - 1].beat, err = (on[k].at - on[k - 1].at) / beat - gap; if (Math.abs(err) <= Math.max(.25, .12 * gap)) good++; else late[on[k].i] = err > 0 ? 'late' : 'early'; if (late[on[k].i]) off[on[k].i] = err; }
    // steadily faster or slower from the first half to the second
    var h = ratios.length >> 1, drift = ratios.length >= 10 ? median(ratios.slice(0, h)) / median(ratios.slice(h)) : 1;
    drift = drift > 1.12 ? 1 : drift < .89 ? -1 : 0;
    // sounds that belong to no note: skip quiet ones, and overtones or echoes of notes that were right
    var t0 = on.length ? on[0].at - .3 : 0, t1 = on.length ? on[on.length - 1].at + beat : 0, clear = function (g) { return g.amp >= .42 && g.dur >= .09; }, far = function (g) { return g.at < t0 || g.at > t1; };
    // before and after the piece a microphone hears voices and chairs: left out, unless so much sounds there that it was playing
    var more = got.filter(function (g, q) { return !used[q] && clear(g) && far(g); }).length > Math.max(12, hit.filter(function (x) { return x != null; }).length / 2);
    var wrong = got.map(function (g, q) {
      if (used[q]) return false; if (exact) return true; if (!clear(g) || far(g) && !more) return false;
      return !got.some(function (h, z) { var d = Math.abs(g.midi - h.midi); return used[z] && h.at < g.at + .08 && h.at + h.dur > g.at - .3 && (d % 12 === 0 || d === 19 || d === 28); });
    }), extra = wrong.filter(Boolean).length;
    // for a missing note: was another, unused sound heard where it should have been? Overtones of neighbours do not count
    var lost = {}, gone = [], swaps = 0; want.forEach(function (w, a) {
      if (hit[a] != null) return; var p = null, q = null; on.forEach(function (o) { if (o.beat <= w.beat) p = o; else if (!q) q = o; });
      var at = p && q ? p.at + (q.at - p.at) * (w.beat - p.beat) / (q.beat - p.beat) : p ? p.at + (w.beat - p.beat) * beat : q ? q.at - (q.beat - w.beat) * beat : 0, as = null, bd = 9;
      got.forEach(function (g, z) { var d = Math.abs(g.midi - w.midi), far = Math.abs(g.at - at) / beat; if (used[z] || used['s' + z] || g.amp < .38 || d > 7 || far > .35) return; if (!exact && got.some(function (o, y) { var e = g.midi - o.midi; return used[y] && Math.abs(o.at - g.at) < .12 && (e === 12 || e === 19 || e === 24 || e === 28); })) return; if (d + far < bd) { bd = d + far; as = z; } });
      if (as != null) { used['s' + as] = 1; if (wrong[as]) swaps++; } gone.push({ at: at, midi: w.midi, i: w.i }); (lost[w.i] = lost[w.i] || []).push({ midi: w.midi, as: as == null ? null : got[as].midi });
    });
    var right = hit.filter(function (x) { return x != null; }).length, bars = {}, state = {};
    want.forEach(function (w, a) { var b = bars[w.bar] = bars[w.bar] || { ok: 0, n: 0 }; b.n++; if (hit[a] != null) b.ok++; if (hit[a] == null) state[w.i] = 'miss'; else if (!state[w.i]) state[w.i] = late[w.i] || 'ok'; });
    Object.keys(late).forEach(function (i) { var w = want.filter(function (x) { return x.i === +i; })[0]; bars[w.bar].ok -= .4; });
    // what was really played, note by note, for listening back: right, too early or late, or not in the music ("bad"), and what was left out
    var play = got.map(function (g, q) { return { at: g.at, dur: g.dur, midi: g.midi, i: -1, st: wrong[q] ? 'bad' : '' }; }); want.forEach(function (w, a) { if (hit[a] != null) { play[hit[a]].i = w.i; play[hit[a]].st = late[w.i] || 'ok'; } });
    // the same for each printed note, so that one missed note does not color the whole chord; not listed among the bars' own states
    var heads = {}; want.forEach(function (w, a) { var h = heads[w.i] = heads[w.i] || {}, z = hit[a] == null ? 'miss' : late[w.i] ? 'late' : 'ok'; if (!h[w.midi] || z === 'miss' || h[w.midi] === 'ok') h[w.midi] = z; }); Object.defineProperty(state, 'heads', { value: heads });
    play.sort(function (x, y) { return x.at - y.at; }); play.reduce(function (i, x) { if (x.st === 'bad') { x.by = i; return i; } return x.i >= 0 ? x.i : i; }, on.length ? on[0].i : 0);
    var acc = right / N, tim = on.length > 1 ? good / (on.length - 1) : right ? 1 : 0;
    var score = Math.round(100 * (acc * .7 + acc * tim * .3) * pure(right, extra, swaps, N, exact));
    var worst = Object.keys(bars).map(Number).sort(function (a, b) { return bars[a].ok / bars[a].n - bars[b].ok / bars[b].n || a - b; })[0];
    var weak = Object.keys(bars).map(Number).filter(function (b) { return bars[b].ok / bars[b].n < .8; }).sort(function (a, b) { return bars[a].ok / bars[a].n - bars[b].ok / bars[b].n || a - b; }).slice(0, 3).sort(function (a, b) { return a - b; });
    return { score: score, notes: Math.round(acc * 100), timing: Math.round(tim * 100), right: right, total: N, extra: extra, bpm: on.length > 2 ? Math.round(60 / beat) : 0, weak: weak, worst: worst, bars: bars, lost: lost, gap: off, drift: drift, state: state, heard: got.length, play: play, gone: gone };
  }
  function wanted(ex, a, b, hand, way) { var want = []; Music.path(ex, a, b, way).forEach(function (s) { var a0 = ex.barAt[s.a], z0 = ex.barAt[s.b + 1]; ex.events.forEach(function (e, i) { if (e.start < a0 - 1e-6 || e.start > z0 - 1e-6) return; var bar = Music.barOf(ex, e.start); e.notes.slice().sort(function (x, y) { return x.midi - y.midi; }).forEach(function (n) { if (!n.tied && (!hand || (n.hand === 'L' ? 'L' : 'R') === hand)) want.push({ beat: e.start - a0 + s.at, midi: n.midi, i: i, bar: bar + ex.firstBar }); }); }); }); return want; }
  // the whole piece may be played with all of its repeats, with some or with none: the way that fits best counts, so a repeat left out costs nothing
  function best(ex, a, b, hand, got, exact) {
    function go(way) { return compare(wanted(ex, a, b, hand, way), got, ex.bpm, exact); }
    if (!ex.way || a > 0 || b < ex.bars - 1) return go(); var few = wanted(ex, a, b, hand).length, all = wanted(ex, a, b, hand, true).length; if (got.length < few + .1 * Math.min(few, all - few)) return go();
    var off = {}, r = go(true), z = go(); if (r.score >= 97) return r;
    ex.way.signs.forEach(function (s) { var o = Object.assign({}, off), x; o[s] = 1; x = go(o); if (x.score > r.score) { r = x; off = o; } }); return z.score >= r.score ? z : r;
  }
  // where a recording that covers only a part begins and ends: bars at either end that were not played at all are not counted as wrong
  function part(r, ex, a, b, few) {
    function f(k) { var x = r.bars[k + ex.firstBar]; return x ? Math.max(0, x.ok) / x.n : null; } var lo = a, hi = b, k, n, s; while (lo < hi && !(f(lo) >= .5)) lo++; while (hi > lo && !(f(hi) >= .5)) hi--;
    function none(x, y) { n = s = 0; for (k = x; k <= y; k++) if (f(k) != null) { n++; s += f(k); } return n >= few && s / n < .15; }
    if (!none(a, lo - 1)) lo = a; if (!none(hi + 1, b)) hi = b;
    // the last bar was only begun: everything up to one moment is there and nothing after it
    if (hi < b && hi > lo) { var t0 = -1, first = Infinity, at = function (i) { var e = ex.events[i]; return Music.barOf(ex, e.start) === hi ? e.start : null; }; r.play.forEach(function (x) { if (x.i >= 0 && at(x.i) != null) t0 = Math.max(t0, at(x.i)); }); r.gone.forEach(function (x) { if (at(x.i) != null) first = Math.min(first, at(x.i)); }); if (first < Infinity && first > t0) hi--; } return lo === a && hi === b || !(f(lo) >= .5 || f(hi) >= .5) ? null : [lo, hi];
  }
  // stopped in the middle of a bar: the moment that unfinished bar began. What was played of it is left out, not counted as wrong
  function tail(r, ex, last, hand) {
    var bar = function (n) { return n.i >= 0 ? Music.barOf(ex, ex.events[n.i].start) : -1; }, z = -1, k, n = 0; r.play.forEach(function (x, q) { if (bar(x) >= 0 && bar(x) <= last) z = q; });
    for (k = z + 1; k < r.play.length && bar(r.play[k]) !== last + 1; k++); if (k >= r.play.length) return Infinity;
    ex.events.forEach(function (e) { if (Music.barOf(ex, e.start) === last + 1) e.notes.forEach(function (x) { if (!hand || (x.hand === 'L' ? 'L' : 'R') === hand) n++; }); });
    return r.play.length - k > n + 2 ? Infinity : r.play[k].at - .04;
  }
  // Only a part was played: that part is graded, with every key that was pressed. again(until, a, b) grades once more.
  // A few right notes from a single bar of a longer piece are no grade ("few"); many wrong keys around them are a low one
  function settle(r, again, ex, a, b, hand, exact) {
    var cut = r.heard > 3 && part(r, ex, a, b, exact ? 2 : 4), end;
    if (!cut) { end = r.heard > 3 && b < ex.bars - 1 ? tail(r, ex, b, hand) : Infinity; return { r: end < Infinity ? again(end, a, b) : r, a: a, b: b }; }
    r = again(cut[1] < b ? tail(r, ex, cut[1], hand) : Infinity, cut[0], cut[1]); return { r: r, a: cut[0], b: cut[1], few: cut[0] === cut[1] && r.right < 8 && r.score >= 50 };
  }
  window.Grade = { V: 2, part: part, tail: tail, settle: settle,
    // a whole recording of key presses, as the sheet page grades it; free: a chosen place gives way when much more was played
    recording: function (list, ex, a, b, hand, free) {
      var r = Grade.keys(list, ex, a, b, hand), all; if (free && (a > 0 || b < ex.bars - 1)) { all = Grade.keys(list, ex, 0, ex.bars - 1, hand); if (all.right > r.right * 1.3 + 4) { r = all; a = 0; b = ex.bars - 1; } }
      return settle(r, function (until, x, y) { return Grade.keys(list.filter(function (n) { return n[0] < until; }), ex, x, y, hand); }, ex, a, b, hand, true);
    },
    load: model, hear: hear, compare: compare, wanted: wanted,
    // key presses from a digital piano: [seconds, length, key, strength]; nothing has to be guessed from sound
    keys: function (list, ex, a, b, hand) {
      var g0 = -9, got = list.map(function (n) { return { at: n[0], dur: n[1], midi: n[2], amp: .9 }; }).sort(function (x, y) { return x.at - y.at; });
      got.forEach(function (n) { if (n.at - g0 > .045) g0 = n.at; n.g = g0; }); got.sort(function (x, y) { return x.g - y.g || x.midi - y.midi; });
      return best(ex, a, b, hand, got, true);
    },
    fit: function (got, ex, a, b, hand) { return best(ex, a, b, hand, got); },
    // notes already heard through the microphone: [seconds, length, key, clearness from 0 to 1]
    heard: function (list, ex, a, b, hand) { return best(ex, a, b, hand, list.map(function (n) { return { at: n[0], dur: n[1], midi: n[2], amp: n[3] }; })); },
    run: function (buf, from, ex, a, b, progress, hand) {
      return hear(buf, from, progress).then(function (got) { var r = best(ex, a, b, hand, got); r.got = got; return r; });
    }
  };
})();
