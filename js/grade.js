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
    return o.startRendering().then(function (r) { var d = r.getChannelData(0), m = 0, i; for (i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); if (m > .0004) for (i = 0; i < d.length; i++) d[i] *= .8 / m; return { data: d, peak: m }; });
  }
  // span: the lowest and the highest note of the music. The model listens from B1 to F6, and further only for a piece that goes further
  function hear(buf, from, progress, span) {
    return Promise.all([model(), mono(buf, from || 0)]).then(function (r) {
      if (r[1].peak < .0004) return [];
      var F = [], O = [];
      return r[0].evaluateModel(r[1].data, function (f, o) { F.push.apply(F, f); O.push.apply(O, o); }, progress || function () {}).then(function () {
        var B = window.BasicPitchLib;
        return steps(B.noteFramesToTime(B.outputToNotesPoly(F, O, .5, .3, 6, true, Math.max(1400, hz(span ? span[1] + 1 : 0)), Math.min(60, hz(span ? span[0] - 1 : 60)))).map(function (n) { return { at: n.startTimeSeconds, dur: n.durationSeconds, midi: n.pitchMidi, amp: n.amplitude }; }).sort(function (a, b) { return a.at - b.at || a.midi - b.midi; }));
      });
    });
  }
  // a step of one semitone, B to C: the stroke of the new note is sometimes given to the old one, which sounds a little longer, and the new note seems
  // to begin only when that ends. The false stroke is much weaker than a real one; the new note gets its own beginning back
  function steps(l) {
    return l.filter(function (x) {
      var same = function (a, b) { return Math.abs(a - b) < .06; }, y = l.some(function (p) { return p.midi === x.midi && p.at < x.at && same(p.at + p.dur, x.at); }) && l.filter(function (n) { return Math.abs(n.midi - x.midi) === 1 && same(x.at + x.dur, n.at) && x.amp < .85 * n.amp; })[0];
      if (y) { y.dur += y.at - x.at; y.at = x.at; } return !y;
    }).sort(function (a, b) { return a.at - b.at || a.midi - b.midi; });
  }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[a.length >> 1] : 0; }

  /* want: [{beat, midi, i (event), bar}], got: [{at, midi, amp}]. The player may use any tempo and may stop and go on. */
  /* The points, as strict as the jury of a great competition: the nineties are for playing that is almost without a fault. They are taken
     from 100, and "cost" says where:
     notes   the share of right notes among all printed notes and all wrong keys, cubed: 1 in 100 wrong is 97, 3 in 100 is 91, 5 in 100 is 86, 1 in 10 is 73, 1 in 5 is 51
     rhythm  up to four fifths of the rest, by the share of notes that came at the wrong moment
     stops   3 for each pause of more than a beat, up to 15; drift up to 15 for getting steadily faster or slower
     tempo   up to 20, only for a whole piece slower than nine tenths of the written speed or more than a quarter faster (best() below)
     hand    40 at most when one of the two hands was left out
     A wrong key in the place of a missed note is one mistake, not two (up to one note in five). A microphone misses notes and hears sounds
     that nobody played: there the first 10 missed notes in 100 count half, the first 10 extra ones a quarter, and further extra ones half. */
  function points(right, N, extra, swaps, tim, stops, drift, one, exact) {
    var e = Math.max(0, exact ? extra - Math.min(swaps, .2 * N) : extra * .5 - Math.min(extra, .1 * N) * .25), ok = exact || right < .5 * N ? right : right + .5 * Math.min(N - right, .1 * N), q = ok / (N + e), c = {}, s = 100 * q * q * q;
    c.notes = 100 - s; c.rhythm = s * .8 * (1 - tim); s -= c.rhythm; c.stops = Math.min(s, 15, 3 * stops); s -= c.stops; c.drift = Math.min(s, drift); s -= c.drift; c.hand = one ? Math.max(0, s - 40) : 0; s -= c.hand; c.tempo = 0;
    return { score: Math.round(s), cost: c };
  }
  // whole: "want" goes to the end of the piece
  function compare(want, got, bpm, exact, whole) {
    // keys struck together arrive in any order: put them from low to high, as the notes of the sheet are
    var first = 0, put = []; got.forEach(function (g, i) { if (i && (g.at - got[i - 1].at > .06 || g.at - got[first].at > .1)) first = i; put.push([first, g]); });
    got = put.sort(function (x, y) { return x[0] - y[0] || x[1].midi - y[1].midi || x[1].at - y[1].at; }).map(function (x) { return x[1]; });
    // best overall tempo and start: try pairs of same-pitch notes, count how many notes land near their place. Each side counts by itself and the
    // smaller number holds, so that a chord played once can't stand for the same chord printed ten times
    var best = { n: -1, spb: 60 / bpm, t0: got.length ? got[0].at : 0 }, j, k, by = {}, beats = {};
    got.forEach(function (g) { (by[g.midi] = by[g.midi] || []).push(g.at); }); want.forEach(function (w) { (beats[w.midi] = beats[w.midi] || []).push(w.beat); });
    function near(list, x) { var d = 9, q; for (q = 0; q < list.length; q++) d = Math.min(d, Math.abs(list[q] - x)); return d; }
    function fit(spb) {
      want.slice(0, 6).forEach(function (w) { got.slice(0, 40).forEach(function (g) {
        if (g.midi !== w.midi) return; var t0 = g.at - w.beat * spb, n = 0, m = 0;
        want.forEach(function (x) { var d = by[x.midi] ? near(by[x.midi], t0 + x.beat * spb) / spb : 9; if (d < .35) n += 1 - d; }); if (n <= best.n) return;
        got.forEach(function (x) { var d = beats[x.midi] ? near(beats[x.midi], (x.at - t0) / spb) : 9; if (d < .35) m += 1 - d; }); n = Math.min(n, m);
        if (n > best.n) best = { n: n, spb: spb, t0: t0 };
      }); });
    }
    for (k = 0; k < 29; k++) fit(60 / bpm * Math.pow(1.07, (k % 2 ? 1 : -1) * Math.ceil(k / 2)));
    [best.spb * .965, best.spb * .985, best.spb * 1.015, best.spb * 1.035].forEach(fit);
    // the straight line through all pairs near it: a tempo that is one percent off is a whole beat off at the end of a long piece
    function straight() {
      for (var q = 0; q < 3; q++) {
        var n = 0, sb = 0, st = 0, bb = 0, bt = 0; want.forEach(function (w) { var l = by[w.midi] || [], at = best.t0 + w.beat * best.spb, t = null; l.forEach(function (x) { if (Math.abs(x - at) < .45 * best.spb && (t == null || Math.abs(x - at) < Math.abs(t - at))) t = x; }); if (t != null) { n++; sb += w.beat; st += t; bb += w.beat * w.beat; bt += w.beat * t; } });
        var sl = (n * bt - sb * st) / (n * bb - sb * sb); if (n < 8 || !(Math.abs(sl / best.spb - 1) < .05)) return; best.spb = sl; best.t0 = (st - sl * sb) / n;
      }
    }
    straight();
    // line the two lists up in order; same pitch scores, and being near the expected time breaks ties
    var N = want.length, M = got.length;
    function line(due, unit) {
      var D = [], B = [], k, j;
      for (k = 0; k <= N; k++) { D.push(new Float32Array(M + 1)); B.push(new Uint8Array(M + 1)); }
      for (k = 1; k <= N; k++) for (j = 1; j <= M; j++) {
        var w = want[k - 1], g = got[j - 1], same = g.midi === w.midi, close = Math.max(0, 1 - Math.abs(g.at - due[k - 1]) / unit), s = same ? 1 + .4 * close + .1 * g.amp : -9;
        var m = D[k - 1][j - 1] + s, u = D[k - 1][j], l = D[k][j - 1] - .02;
        if (m >= u && m >= l) { D[k][j] = m; B[k][j] = 1; } else if (u >= l) { D[k][j] = u; B[k][j] = 2; } else { D[k][j] = l; B[k][j] = 3; }
      }
      var hit = new Array(N), used = {}; k = N; j = M;
      while (k > 0 && j > 0) { if (B[k][j] === 1) { hit[k - 1] = j - 1; used[j - 1] = 1; k--; j--; } else if (B[k][j] === 2) k--; else j--; }
      return { hit: hit, used: used, n: Object.keys(used).length };
    }
    var al, mt, own;
    function again(due, unit) {
      var l = line(due, unit); if (al && l.n < al.n) return; al = l; al.due = due; al.unit = unit; mt = []; want.forEach(function (w, a) { if (l.hit[a] != null) mt.push({ b: w.beat, t: got[l.hit[a]].at }); });
      var q = []; for (var i = 4; i < mt.length; i++) if (mt[i].b - mt[i - 4].b > .4) q.push((mt[i].t - mt[i - 4].t) / (mt[i].b - mt[i - 4].b)); own = median(q) || best.spb;
    }
    function even() { again(want.map(function (w) { return best.t0 + w.beat * best.spb; }), best.spb); }
    even();
    if (mt.length > 8) {
      // the notes found so far tell the tempo better: look again from there
      if (Math.abs(own / best.spb - 1) > .01) { best.n = -1; [own, own * .99, own * 1.01].forEach(fit); straight(); even(); }
      // chords that repeat all the time fit almost as well one chord too early or too late: in a long piece the tempo has to be right to a fraction of a percent
      if (al.n < Math.min(N, M)) {
        var fine = .3 / Math.max(30, want[N - 1].beat - want[0].beat), o0 = own, was0 = { n: 0, spb: best.spb, t0: best.t0 }, had = al.n; best.n = -1; fit(was0.spb); for (k = -8; k <= 8; k++) fit(o0 * (1 + k * fine));
        straight(); even(); if (al.n <= had) { best.spb = was0.spb; best.t0 = was0.t0; even(); }
      }
      // and once more with the player's real course through the piece: pauses and changes of speed then no longer mix up neighbors
      var z0 = 0, mid = mt, u = own; again(want.map(function (w) { while (z0 < mid.length - 1 && mid[z0].b < w.beat) z0++; return w.beat * u + median(mid.slice(Math.max(0, z0 - 5), z0 + 6).map(function (x) { return x.t - x.b * u; })); }), u);
    }
    var hit = al.hit, used = al.used;
    // notes struck together, or nearly (three against two), may be heard in another order: give the missed ones a second chance beside a matched partner
    want.forEach(function (w, a) {
      if (hit[a] != null) return;
      want.forEach(function (p, b) { var d = w.beat - p.beat; if (hit[a] == null && hit[b] != null && Math.abs(d) < .13) for (var q = 0; q < M; q++) if (!used[q] && got[q].midi === w.midi && Math.abs(got[q].at - got[hit[b]].at - d * best.spb) < (Math.abs(d) < .01 ? .16 : .08)) { hit[a] = q; used[q] = 1; break; } });
    });
    // a chord that is printed twice in a row and struck not quite together: its upper note can sound before the lower one, and then the note of the
    // second chord has been taken for the first. Each of the two goes to its own chord
    want.forEach(function (w, a) {
      if (hit[a] != null) return; var due = al.due, lim = Math.min(.4 * al.unit, .25);
      for (var b = Math.max(0, a - 12); b < Math.min(N, a + 13) && hit[a] == null; b++) if (hit[b] != null && want[b].midi === w.midi && Math.abs(got[hit[b]].at - due[a]) < lim) for (var q = 0; q < M; q++) if (!used[q] && got[q].midi === w.midi && Math.abs(got[q].at - due[b]) < lim) { hit[a] = hit[b]; hit[b] = q; used[q] = 1; break; }
    });
    // the right key at the wrong moment, too far from its place to be found above: it is late or early, not a missing note and a wrong one
    want.forEach(function (w, a) { if (hit[a] != null) return; var due = al.due[a], bd = .35 * al.unit, as = -1; for (var q = 0; q < M; q++) if (!used[q] && got[q].midi === w.midi && Math.abs(got[q].at - due) < bd) { bd = Math.abs(got[q].at - due); as = q; } if (as >= 0) { hit[a] = as; used[as] = 1; } });
    // a microphone can take a high note for the one an octave lower, or the other way round. Where most notes are right, such a sound at the right moment is
    // the printed note, up to a quarter of all notes; a whole piece an octave too low stays wrong
    if (!exact) {
      var oct = []; want.forEach(function (w, a) { if (hit[a] != null) return; for (var q = 0; q < M; q++) if (!used[q] && Math.abs(got[q].midi - w.midi) === 12 && got[q].amp >= .3 && Math.abs(got[q].at - al.due[a]) < Math.min(.3 * al.unit, .12)) { oct.push([a, q]); used[q] = 1; break; } });
      var few1 = oct.length <= .25 * N && hit.filter(function (x) { return x != null; }).length >= .6 * N; oct.forEach(function (o) { if (few1) { hit[o[0]] = o[1]; got[o[1]] = Object.assign({}, got[o[1]], { midi: want[o[0]].midi }); } else delete used[o[1]]; });
    }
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
    // notes held over from before the place where the playing began: pressing them is right, leaving them out costs nothing
    if (want.some(function (w) { return w.opt; })) { var stay = want.map(function (w, a) { return a; }).filter(function (a) { return !want[a].opt || hit[a] != null; }); want = stay.map(function (a) { return want[a]; }); hit = stay.map(function (a) { return hit[a]; }); N = want.length; }
    // two hands an octave apart, or a chord with its octave: for a microphone the upper note is hidden in the overtones of the lower one, and it hears only some
    // of them. If it heard at least one in seven of them (with one hand alone it hears one in thirty), or most of the other notes of that hand, they were played, and the ones it missed are left out of the
    // count; else a hand is missing, see below
    if (!exact) {
      var veil = want.map(function (w, a) { return want.some(function (x, b) { var d = w.midi - x.midi; return hit[b] != null && (d === 12 || d === 19 || d === 24) && Math.abs(x.beat - w.beat) < .01; }); }), under = {}, open = {};
      want.forEach(function (w, a) { var o = (veil[a] ? under : open)[w.h] = (veil[a] ? under : open)[w.h] || [0, 0]; o[1]++; if (hit[a] != null) o[0]++; });
      var keep1 = want.map(function (w, a) { return a; }).filter(function (a) { var o = open[want[a].h] || [0, 0], u = under[want[a].h]; return !veil[a] || hit[a] != null || !(u[0] >= Math.max(2, .15 * u[1]) || o[1] > 3 && o[0] >= .6 * o[1]); });
      want = keep1.map(function (a) { return want[a]; }); hit = keep1.map(function (a) { return hit[a]; }); N = want.length;
    }
    // rhythm: compare each gap between notes with the player's own usual beat
    var on = [], nth = []; want.forEach(function (w, a) { if (hit[a] == null) return; var t = got[hit[a]].at, z = on[on.length - 1]; if (z && Math.abs(z.beat - w.beat) < .01) z.at = Math.min(z.at, t); else on.push({ beat: w.beat, at: t, i: w.i }); nth[a] = on.length - 1; });
    var ratios = [], late = {}, off = {}; for (k = 1; k < on.length; k++) ratios.push((on[k].at - on[k - 1].at) / (on[k].beat - on[k - 1].beat));
    var fault = {}; function tr(b) { return fault[b] = fault[b] || { miss: 0, bad: 0, swap: 0, late: 0, stop: 0 }; }
    // allowed: a sixth of a beat, never more than two fifths of the time between the notes, and what Bluetooth or a microphone shifts; twice that in the last bar, where slowing down is good style
    var beat = median(ratios) || best.spb, good = 0, stops = 0, lastBar = want.length ? want[want.length - 1].bar : 0, barOf = {}; want.forEach(function (w) { barOf[w.i] = w.bar; });
    // expressive playing breathes: each gap may also be measured by the beat of the notes around it, up to an eighth faster or slower than the usual one
    var local = function (k) { return Math.max(beat * .87, Math.min(beat * 1.13, median(ratios.slice(Math.max(0, k - 5), k + 4)))); };
    for (k = 1; k < on.length; k++) { var gap = on[k].beat - on[k - 1].beat, err = (on[k].at - on[k - 1].at) / beat - gap, eb = (on[k].at - on[k - 1].at) / local(k) - gap; if (Math.abs(eb) < Math.abs(err)) err = eb; var end = barOf[on[k].i] === lastBar, may = Math.min(.4 * gap, Math.max(.16, .1 * gap)) + (exact ? .035 : .06) / beat; if (err > 1 && !end) { stops++; tr(barOf[on[k].i]).stop++; } if (Math.abs(err) <= may * (end ? 2 : 1)) good++; else { late[on[k].i] = err > 0 ? 'late' : 'early'; tr(barOf[on[k].i]).late++; } if (late[on[k].i]) off[on[k].i] = err; if (Math.abs(err) > may * (end ? 2 : 1)) on[k].err = err; }
    // a microphone sometimes hears one note late, and then the gap before it is too long and the gap after it too short. Where both together are
    // right and the notes around are in time, only that note was out of its place: one mistake, not two, and it counts half, up to one note in twenty
    if (!exact) { var one1 = Math.ceil(on.length / 20), at1 = function (q) { return on[q] ? off[on[q].i] || 0 : 0; }, lone = []; for (k = 1; k + 1 < on.length; k++) if (at1(k) && at1(k + 1) && Math.abs(at1(k) + at1(k + 1)) < .2 && ![-3, -2, -1, 2, 3, 4].some(function (d) { return at1(k + d); })) lone.push(k); lone.slice(0, one1).forEach(function (k) { good += 1.5; var i = on[k + 1].i; delete late[i]; delete off[i]; on[k + 1].err = 0; tr(barOf[i]).late--; }); }
    var late0 = Object.keys(late);
    // a note out of its place makes the gap before it wrong and the one after it wrong the other way round. Told and colored is the one note, if the next
    // one stands where it should, counted from the note before; the points stay as they are
    for (k = 1; k + 1 < on.length; k++) { var e1 = on[k].err || 0, e2 = on[k + 1].err || 0; if (!(e1 * e2 < 0)) continue; var two = on[k + 1].beat - on[k - 1].beat, sec2 = on[k + 1].at - on[k - 1].at; if (Math.abs(e1 + e2) < .2 || Math.min(Math.abs(sec2 / beat - two), Math.abs(sec2 / local(k) - two)) <= Math.min(.4 * two, Math.max(.16, .1 * two)) + (exact ? .035 : .06) / beat) on[++k].err = 0; }
    // from here on each time a note was played counts for itself: in a repeat it can be late once and right the other time
    late = {}; off = {}; on.forEach(function (o) { if (o.err && !(Math.abs(off[o.i]) >= Math.abs(o.err))) { off[o.i] = o.err; late[o.i] = o.err > 0 ? 'late' : 'early'; } });
    var when = function (a) { var o = hit[a] != null && on[nth[a]]; return o && o.err ? o.err > 0 ? 'late' : 'early' : ''; };
    // steadily faster or slower from the first third to the last, with the middle in between
    var h = ratios.length / 3, d1 = median(ratios.slice(0, h)), d2 = median(ratios.slice(h, 2 * h)), d3 = median(ratios.slice(2 * h)), drift = 0;
    if (ratios.length >= 12) drift = d1 > d3 * 1.14 && d2 <= d1 && d2 >= d3 ? 1 : d3 > d1 * 1.14 && d2 >= d1 && d2 <= d3 ? -1 : 0;
    var slide = drift ? Math.min(15, (Math.max(d1 / d3, d3 / d1) - 1.1) * 50) : 0;
    // sounds that belong to no note: skip quiet ones, and overtones or echoes of notes that were right
    var t0 = on.length ? on[0].at - .3 : 0, t1 = on.length ? on[on.length - 1].at + beat : 0, clear = function (g) { return g.amp >= .42 && g.dur >= .09; }, far = function (g) { return g.at < t0 || g.at > t1; };
    // before and after the piece a microphone hears voices and chairs: left out, unless so much sounds there that it was playing
    var more = got.filter(function (g, q) { return !used[q] && clear(g) && far(g); }).length > Math.max(12, hit.filter(function (x) { return x != null; }).length / 2);
    // keys: a recording ends three quiet seconds after the last note. Once the whole piece was played and its last notes were struck, a few more keys, such as
    // an ending of one's own, belong to no note of the sheet and are no mistakes. Many more are: then the playing went on
    var over = {}; if (exact && whole && N) {
      var zb = want.reduce(function (m, w) { return Math.max(m, w.beat); }, 0), close = want.map(function (w, a) { return a; }).filter(function (a) { return zb - want[a].beat < .01; });
      if (close.every(function (a) { return hit[a] != null; }) && hit.filter(function (x) { return x != null; }).length >= .8 * N) {
        var te = close.reduce(function (m, a) { return Math.max(m, got[hit[a]].at); }, 0) + .15, aft = got.map(function (g, q) { return q; }).filter(function (q) { return !used[q] && got[q].at > te; });
        if (aft.length <= Math.min(N / 2, Math.max(4, .1 * N))) aft.forEach(function (q) { over[q] = 1; });
      }
    }
    var echo = {}, wrong = got.map(function (g, q) {
      if (used[q] || over[q]) return false; if (exact) return true; if (!clear(g) || far(g) && !more) return false;
      // (a note that rings on can be heard again and again, each time another note begins)
      return !(echo[q] = got.some(function (h, z) { var d = Math.abs(g.midi - h.midi); return (used[z] || echo[z] && !d) && h.at < g.at + .08 && h.at + h.dur > g.at - .3 && (d % 12 === 0 || d === 19 || d === 28); }));
    }), extra = wrong.filter(Boolean).length;
    // for a missing note: was another, unused sound heard where it should have been? Overtones of neighbours do not count
    var lost = {}, gone = [], swaps = 0, stead = {}, away = {}; want.forEach(function (w, a) {
      if (hit[a] != null) return; tr(w.bar).miss++; var p = null, q = null; on.forEach(function (o) { if (o.beat <= w.beat) p = o; else if (!q) q = o; });
      var at = p && q ? p.at + (q.at - p.at) * (w.beat - p.beat) / (q.beat - p.beat) : p ? p.at + (w.beat - p.beat) * beat : q ? q.at - (q.beat - w.beat) * beat : 0, as = null, bd = 9;
      got.forEach(function (g, z) { var d = Math.abs(g.midi - w.midi), far = Math.abs(g.at - at) / beat; if (used[z] || used['s' + z] || g.amp < .38 || d > 7 || far > .35) return; if (!exact && got.some(function (o, y) { var e = g.midi - o.midi; return used[y] && Math.abs(o.at - g.at) < .12 && (e === 12 || e === 19 || e === 24 || e === 28); })) return; if (d + far < bd) { bd = d + far; as = z; } });
      if (as != null) { used['s' + as] = 1; if (wrong[as]) { stead[as] = w; swaps++; tr(w.bar).swap++; } }
      // the printed key itself, far from its moment: it costs as much as a missing note, but told and colored is what it was, a note too late or too early
      if (as != null && wrong[as] && got[as].midi === w.midi) away[a] = { q: as, st: got[as].at > at ? 'late' : 'early' }; else gone.push({ at: at, midi: w.midi, i: w.i, h: w.h, rep: w.rep, as: as == null ? null : got[as].midi }); (lost[w.i] = lost[w.i] || []).push({ midi: w.midi, as: as == null ? null : got[as].midi, by: as == null ? 0 : got[as].at - at });
    });
    var right = hit.filter(function (x) { return x != null; }).length, bars = {}, state = {};
    want.forEach(function (w, a) { var b = bars[w.bar] = bars[w.bar] || { ok: 0, n: 0 }; b.n++; if (hit[a] != null) b.ok++; var no = hit[a] == null, st = away[a] ? away[a].st : late[w.i] || 'ok'; if (no && !away[a]) state[w.i] = 'miss'; else if (!state[w.i] || state[w.i] === 'ok') state[w.i] = st; });
    late0.forEach(function (i) { var w = want.filter(function (x) { return x.i === +i; })[0]; bars[w.bar].ok -= .4; });
    // what was really played, note by note, for listening back: right, too early or late, or not in the music ("bad"), and what was left out
    var play = got.map(function (g, q) { return { at: g.at, dur: g.dur, midi: g.midi, i: -1, st: wrong[q] ? 'bad' : over[q] ? 'on' : '', to: stead[q] && stead[q].i, mid: stead[q] && stead[q].midi, h: stead[q] && stead[q].h }; }); want.forEach(function (w, a) { var q = hit[a] != null ? hit[a] : away[a] && away[a].q; if (q == null) return; play[q].i = w.i; play[q].st = away[a] ? away[a].st : when(a) || 'ok'; play[q].h = w.h; play[q].rep = w.rep; if (away[a]) play[q].away = 1; if (hit[a] != null && when(a)) play[q].err = on[nth[a]].err; });
    // the same for each printed note, so that one missed note does not color the whole chord; not listed among the bars' own states
    var heads = {}; want.forEach(function (w, a) { var h = heads[w.i] = heads[w.i] || {}, z = hit[a] == null && !away[a] ? 'miss' : away[a] || when(a) ? 'late' : 'ok'; if (!h[w.midi] || z === 'miss' || h[w.midi] === 'ok') h[w.midi] = z; }); Object.defineProperty(state, 'heads', { value: heads });
    play.sort(function (x, y) { return x.at - y.at; });
    // where a wrong key stands on the sheet: at the note it was played for, else at the last right note; after that note, at the missed one that was due then
    play.forEach(function (x) {
      if (x.st !== 'bad') return; if (x.to != null) { x.by = x.to; return; } var p = null, q = null; on.forEach(function (o) { if (o.at <= x.at) p = o; else if (!q) q = o; });
      var z = p || (q ? { beat: q.beat - (q.at - play[0].at) / beat, at: play[0].at, i: q.i } : { beat: want.length ? want[0].beat : 0, at: play[0].at, i: want.length ? want[0].i : 0 }), b = z.beat + (x.at - z.at) / beat + .2; x.by = z.i;
      want.forEach(function (w, a) { if (hit[a] == null && w.beat > (p ? p.beat : -1) && w.beat <= b && (!q || w.beat < q.beat)) x.by = w.i; });
    });
    // hardly a note was right, for example with the hands one key too far: the few that fit did so by chance and say nothing about the place. The clock does:
    // from the first key on, at the speed of the whole playing, or at the printed one if only a part of it was played
    if (N && M > 3 && right < N / 3) {
      var w0 = want[0].beat, sp1 = 60 / bpm, sp2 = (play[M - 1].at - play[0].at) / Math.max(1, want[N - 1].beat - w0), step1 = M >= .6 * N && sp2 > .5 * sp1 && sp2 < 2.5 * sp1 ? sp2 : sp1;
      play.forEach(function (x) { if (x.st !== 'bad') return; var b = w0 + (x.at - play[0].at) / step1, bd = 1e9; want.forEach(function (w) { var d = Math.abs(w.beat - b) + Math.min(.04, Math.abs(w.midi - x.midi) / 1000); if (d < bd) { bd = d; x.by = x.to = w.i; x.h = w.h; } }); });
    }
    // every mistake with its kind, note by note in the order of playing: late, early, miss (as: the key heard instead) and bad (to: the printed note it was pressed for)
    var errs = []; play.forEach(function (x) { if (x.st === 'late' || x.st === 'early') errs.push({ k: x.st, at: x.at, i: x.i, midi: x.midi, h: x.h, by: x.err, rep: x.rep }); else if (x.st === 'bad') errs.push({ k: 'bad', at: x.at, i: x.by, midi: x.midi, h: x.h, to: x.mid }); });
    gone.forEach(function (x) { errs.push({ k: 'miss', at: x.at, i: x.i, midi: x.midi, h: x.h, as: x.as, rep: x.rep }); }); errs.sort(function (x, y) { return x.at - y.at || x.i - y.i || y.midi - x.midi; });
    var acc = right / N, tim = on.length > 1 ? good / (on.length - 1) : right ? 1 : 0;
    // one of two hands was hardly played, the other one was
    var side = { L: [0, 0], R: [0, 0] }, one = ''; want.forEach(function (w, a) { var h = side[w.h]; if (h) { h[1]++; if (hit[a] != null) h[0]++; } }); ['L', 'R'].forEach(function (h) { var o = side[h === 'L' ? 'R' : 'L'], m = side[h]; if (m[1] >= Math.max(Math.min(4, .25 * N), .05 * N) && m[0] < .3 * m[1] && o[0] >= .5 * o[1] && o[1]) one = h; });
    var pts = points(right, N, extra, swaps, tim, stops, slide, one, exact), score = pts.score;
    // how hard each hand played, on average: for a tip only, it costs nothing
    var loud = { L: [0, 0], R: [0, 0] }; want.forEach(function (w, a) { var v = hit[a] != null && got[hit[a]].v, h = loud[w.h]; if (v && h) { h[0] += v; h[1]++; } }); loud = loud.L[1] >= 20 && loud.R[1] >= 20 ? loud.L[0] / loud.L[1] - loud.R[0] / loud.R[1] : 0;
    // what the grade would be with one bar played right: the bars that are worth practicing first
    play.forEach(function (x) { var z = x.st === 'bad' ? x.by : x.away ? x.i : -1; if (barOf[z] != null) tr(barOf[z]).bad++; });
    var gain = Object.keys(fault).map(function (b) { var f = fault[b], n = on.length > 1 ? Math.min(1, (good + f.late) / (on.length - 1)) : 1; return { n: +b, up: points(right + f.miss, N, extra - f.bad, swaps - f.swap, n, stops - f.stop, slide, one, exact).score - score }; }).filter(function (x) { return x.up > 0; }).sort(function (a, b) { return b.up - a.up || a.n - b.n; });
    var worst = Object.keys(bars).map(Number).sort(function (a, b) { return bars[a].ok / bars[a].n - bars[b].ok / bars[b].n || a - b; })[0];
    var weak = Object.keys(bars).map(Number).filter(function (b) { return bars[b].ok / bars[b].n < .8; }).sort(function (a, b) { return bars[a].ok / bars[a].n - bars[b].ok / bars[b].n || a - b; }).slice(0, 3).sort(function (a, b) { return a - b; });
    var vel = []; if (exact) want.forEach(function (w, a) { var v = hit[a] != null && got[hit[a]].v; if (v) vel.push({ i: w.i, midi: w.midi, h: w.h, v: v }); });
    return { score: score, cost: pts.cost, gain: gain, loud: loud, vel: vel, stops: stops, one: one, notes: Math.round(acc * 100), timing: Math.round(tim * 100), right: right, total: N, extra: extra, bpm: on.length > 2 ? Math.round(60 / beat) : 0, weak: weak, worst: worst, bars: bars, lost: lost, gap: off, drift: drift, state: state, heard: got.length, play: play, gone: gone, errs: errs };
  }
  // opt: a note held over from before the first bar of a part, or of a jump
  function wanted(ex, a, b, hand, way) {
    var want = [], was = null; Music.path(ex, a, b, way).forEach(function (s) {
      var a0 = ex.barAt[s.a], z0 = ex.barAt[s.b + 1], from = want.length; function mine(n) { return !hand || (n.hand === 'L' ? 'L' : 'R') === hand; }
      ex.events.forEach(function (e, i) { if (e.start < a0 - 1e-6 || e.start > z0 - 1e-6) return; var bar = Music.barOf(ex, e.start); e.notes.slice().sort(function (x, y) { return x.midi - y.midi; }).forEach(function (n) { if (mine(n)) want.push({ beat: e.start - a0 + s.at, midi: n.midi, i: i, bar: bar + ex.firstBar, h: n.hand === 'L' ? 'L' : 'R' }); }); });
      if (s.a && was !== s.a - 1) { var l = Music.soundAt(ex, a0, true).filter(function (x) { return mine(x.n); }).map(function (x) { return { beat: s.at, midi: x.n.midi, i: from < want.length ? want[from].i : x.i, bar: s.a + ex.firstBar, h: x.n.hand === 'L' ? 'L' : 'R', opt: true }; }), k = from; while (k < want.length && want[k].beat < s.at + .01) k++; want.splice.apply(want, [from, k - from].concat(l.concat(want.slice(from, k)).sort(function (x, y) { return x.midi - y.midi; }))); }
      was = s.b;
    });
    // rep: a note that comes again because its bars are repeated
    var once = {}; want.forEach(function (w) { var k = w.i + '|' + w.midi + '|' + w.h; if (!w.opt) { if (once[k] != null && w.beat - once[k] > .01) w.rep = 1; else once[k] = w.beat; } });
    // a part in which no note begins: the held ones are what there is to play
    if (want.every(function (w) { return w.opt; })) want.forEach(function (w) { w.opt = false; }); return want;
  }
  // the whole piece may be played with all of its repeats, with some or with none: the way that fits best counts, so a repeat left out costs nothing
  function best(ex, a, b, hand, got, exact) {
    var r = fits(ex, a, b, hand, got, exact), p = r.bpm / ex.bpm; if (a > 0 || b < ex.bars - 1 || hand || !r.bpm) return r;
    // slow practice of a part or of one hand costs nothing; a whole piece should come near its speed
    r.own = r.score; r.pace = p; r.cost.tempo = Math.min(r.score, 20, Math.max(0, (.9 - p) * 50, (p - 1.25) * 40)); r.score = Math.round(r.score - r.cost.tempo); return r;
  }
  function fits(ex, a, b, hand, got, exact) {
    function go(way) { return compare(wanted(ex, a, b, hand, way), got, ex.bpm, exact, b === ex.bars - 1); }
    if (!ex.way || a > 0 || b < ex.bars - 1) return go(); var few = wanted(ex, a, b, hand).length, all = wanted(ex, a, b, hand, true).length; if (got.length < few + .1 * Math.min(few, all - few)) return go();
    var off = {}, r = go(true), z = go(); if (r.score >= 97) return r;
    ex.way.signs.forEach(function (s) { var o = Object.assign({}, off), x; o[s] = 1; x = go(o); if (x.score > r.score) { r = x; off = o; } }); return z.score >= r.score ? z : r;
  }
  // where a recording that covers only a part begins and ends: bars at either end that were not played at all are not counted as wrong
  function part(r, ex, a, b, few) {
    // "off": the bar in which the playing stopped, right after its beginning, counts as one that was not played
    var off = -1; function f(k) { var x = r.bars[k + ex.firstBar]; return x ? k === off ? 0 : Math.max(0, x.ok) / x.n : null; } var lo = a, hi = b, k, n, s; while (lo < hi && !(f(lo) >= .5)) lo++; while (hi > lo && !(f(hi) >= .5)) hi--; if (hi + 1 < b && begun(r, ex, hi + 1)) off = hi + 1;
    function none(x, y) { n = s = 0; for (k = x; k <= y; k++) if (f(k) != null) { n++; s += f(k); } return n >= few && s / n < .15; }
    if (!none(a, lo - 1)) lo = a; if (!none(hi + 1, b)) hi = b;
    if (hi < b && hi > lo && begun(r, ex, hi)) hi--; return lo === a && hi === b || !(f(lo) >= .5 || f(hi) >= .5) ? null : [lo, hi];
  }
  // was this last bar only begun? Everything up to one moment is there and nothing after it (a hand that is missing everywhere says nothing)
  function begun(r, ex, bar) {
    var t0 = -1, first = Infinity, at = function (x) { var e = ex.events[x.i]; return e && Music.barOf(ex, e.start) === bar ? e.start : null; };
    r.play.forEach(function (x) { if (at(x) != null) t0 = Math.max(t0, at(x)); }); r.gone.forEach(function (x) { if (x.h !== r.one && at(x) != null) first = Math.min(first, at(x)); });
    return first < Infinity && first > t0;
  }
  // stopped in the middle of a bar: the moment that unfinished bar began. What was played of it is left out, not counted as wrong
  function tail(r, ex, last, hand) {
    if (ex.way && ex.way.skip[last]) return Infinity; // after a first ending the next bar on the page is not the next one to play
    var bar = function (n) { return n.i >= 0 ? Music.barOf(ex, ex.events[n.i].start) : -1; }, z = -1, k, n = 0; r.play.forEach(function (x, q) { if (bar(x) >= 0 && bar(x) <= last) z = q; });
    for (k = z + 1; k < r.play.length && bar(r.play[k]) !== last + 1; k++); if (k >= r.play.length) return Infinity;
    ex.events.forEach(function (e) { if (Music.barOf(ex, e.start) === last + 1) e.notes.forEach(function (x) { if (!hand || (x.hand === 'L' ? 'L' : 'R') === hand) n++; }); });
    return r.play.length - k > n + 2 ? Infinity : r.play[k].at - .04;
  }
  // how many bars have to be missing at one end before they count as not played: more when the microphone listens, which can miss some, but fewer in a short piece
  function least(exact, a, b) { return exact ? 2 : Math.min(4, Math.max(2, Math.round((b - a + 1) / 4))); }
  // Only a part was played: that part is graded, with every key that was pressed. again(until, a, b) grades once more.
  // A few right notes from a single bar of a longer piece are no grade ("few"); many wrong keys around them are a low one
  function settle(r, again, ex, a, b, hand, exact) {
    if (r.heard <= 3 && (r.total > 8 || r.total > 2 * r.heard)) return { r: r, a: a, b: b, few: true };
    var cut = r.heard > 3 && part(r, ex, a, b, least(exact, a, b)), end;
    // chosen bars, and a little more was played: the bar after them shows where they ended
    if (!cut) { end = r.heard > 3 && b < ex.bars - 1 ? tail(again(Infinity, a, b + 1), ex, b, hand) : Infinity; return { r: end < Infinity ? again(end, a, b) : r, a: a, b: b }; }
    var all = r; r = again(cut[1] < b ? tail(all, ex, cut[1], hand) : Infinity, cut[0], cut[1]);
    if (r.one && cut[1] < b && cut[1] > cut[0] && begun(r, ex, cut[1])) { cut[1]--; r = again(tail(all, ex, cut[1], hand), cut[0], cut[1]); }
    // did the playing really stop there? As many wrong keys after it as half of the notes that are left out: it went on, and the whole piece counts
    if (cut[1] < b) { var z = -1, rest1 = 0, on1 = 0; r.play.forEach(function (x) { if (x.i >= 0) z = Math.max(z, x.at); }); r.play.forEach(function (x) { if (x.st === 'bad' && x.at > z + .3) on1++; }); ex.events.forEach(function (e) { if (Music.barOf(ex, e.start) > cut[1] && Music.barOf(ex, e.start) <= b) e.notes.forEach(function (x) { if (!x.tied && (!hand || (x.hand === 'L' ? 'L' : 'R') === hand)) rest1++; }); }); if (on1 >= 4 && on1 >= .5 * rest1) return { r: all, a: a, b: b }; }
    return { r: r, a: cut[0], b: cut[1], few: cut[0] === cut[1] && r.right < 8 && r.score >= 50 };
  }
  // the best stretch shared by the played keys p[lo..hi) and the written notes w: right notes count up, wrong, extra and missing ones down
  // "strict": hardly any slip is let through, to find the few bars that were really played
  function align(p, lo, hi, w, strict) {
    var bad = strict ? -2 : -.8, gap = strict ? 1.2 : .5, N = w.length, M = hi - lo, W = M + 1, prev = new Float32Array(W), now = new Float32Array(W), B = new Uint8Array((N + 1) * W), top = 0, ti = 0, tj = 0, k, j;
    for (k = 1; k <= N; k++) {
      var m = w[k - 1].midi, row = k * W;
      for (j = 1; j <= M; j++) { var d = prev[j - 1] + (p[lo + j - 1][2] === m ? 1 : bad), u = prev[j] - gap, l = now[j - 1] - gap, s = 0, b = 0; if (d > s) { s = d; b = 1; } if (u > s) { s = u; b = 2; } if (l > s) { s = l; b = 3; } now[j] = s; B[row + j] = b; if (s > top) { top = s; ti = k; tj = j; } }
      var z = prev; prev = now; now = z; now[0] = 0;
    }
    var pairs = []; k = ti; j = tj; while (k > 0 && j > 0 && B[k * W + j]) { var c = B[k * W + j]; if (c === 1) { if (p[lo + j - 1][2] === w[k - 1].midi) pairs.push([k - 1, lo + j - 1]); k--; j--; } else if (c === 2) k--; else j--; }
    return { s: top, pairs: pairs.reverse() };
  }
  // heard through the microphone, a note also brings faint overtones and echoes: they are left out while looking for the piece, not while grading
  function clear(l) {
    return l.filter(function (n) {
      return n[3] >= 38 && !l.some(function (m) { if (m === n || m[3] < n[3] || m[0] > n[0] + 90 || m[0] + m[1] < n[0] - 150) return false; var d = n[2] - m[2]; return d === 0 ? m[0] < n[0] && n[0] - m[0] < 90 : d === 12 || d === 19 || d === 24 || d === 28 ? n[3] < .85 * m[3] : d === -12 && n[3] < .7 * m[3]; });
    });
  }
  /* The piece, or the chosen bars, played more than once in one recording: each time is a try of its own, as if Record had been pressed again,
     and the best one that goes as far as the others counts. Keys that belong to no try stay with the one before them, as wrong keys.
     got: [{at, midi, amp}], grade(from, until, lo, hi): the grade of what was played between two moments, of all bars or of lo to hi */
  function tries(got, grade, ex, a, b, hand, exact) {
    var p = got.map(function (n) { return [n.at * 1000, n.dur * 1000, n.midi, Math.round((n.amp || .9) * 100)]; }), g0 = -999, cuts, all = [], best = null, full = function () { return grade(-1, Infinity); }, skip = ex.way && ex.way.skip || {}, edge = least(exact, a, b) - 1, many = 0;
    if (!exact) p = clear(p); p.sort(function (x, y) { return x[0] - y[0]; }); p.forEach(function (n, k) { if (k && n[0] - p[k - 1][0] > 60 || n[0] - g0 > 100) g0 = n[0]; n[4] = g0; }); p.sort(function (x, y) { return x[4] - y[4] || x[2] - y[2]; });
    // every note between the two bars as it stands on the page, first endings too
    function printed(hand) {
      var l = []; ex.events.forEach(function (e, i) { var c = Music.barOf(ex, e.start); if (c < a || c > b) return; e.notes.slice().sort(function (x, y) { return x.midi - y.midi; }).forEach(function (n) { if (!hand || (n.hand === 'L' ? 'L' : 'R') === hand) l.push({ i: i, beat: e.start, midi: n.midi, bar: c + ex.firstBar }); }); }); return l;
    }
    // one walk through all keys and the written notes: forward note by note, or for the price of a few notes with a jump to any other place (after a
    // long pause, or from the very end, for less). A jump back begins a new try, one ahead belongs to the same try. Where the same bars come twice, the first place is taken
    function find(hand, way, on) {
      var w = way ? wanted(ex, a, b, hand, true) : printed(hand), out = [], N = w.length, M = p.length, W = N + 1, k, j; out.s = 0; out.N = N; if (N < 4 || M < 8 || N * M > 2e7) return out;
      // skipping a first ending costs nothing: over[k] is where the way to note k + 1 may also come from
      var over = {}; if (!way) for (k = 1, j = 0; k < N; k++) { if (skip[w[k].bar - ex.firstBar]) { if (!skip[w[k - 1].bar - ex.firstBar]) j = k; } else if (j && skip[w[k - 1].bar - ex.firstBar]) over[k] = j; }
      var was = new Float32Array(W), now = new Float32Array(W), B = new Uint8Array((M + 1) * W), from = new Int32Array(M + 1), z, c = null, gaps = p.map(function (x, n) { return n ? x[4] - p[n - 1][4] : 0; }), due = [0], t = 0;
      // how long the music itself waits after each note: a pause that is clearly longer is where a new try may begin
      for (k = N; k; k--) { if (k < N && w[k].beat > w[k - 1].beat + .01) t = w[k].beat - w[k - 1].beat; due[k] = t; } t = median(due.filter(Boolean)) || 1; z = median(gaps.filter(Boolean)) / t; for (k = 1; k <= N; k++) due[k] = Math.max(700, 1.6 * z * (due[k] || t) + 300);
      for (j = 1; j <= M; j++) {
        var top1 = 0, m = p[j - 1][2], hop = -1e9; for (k = 0; k <= N; k++) { var g = was[k] - (j < 2 ? 0 : on ? 1e6 : gaps[j - 1] > due[k] ? .5 : k === N ? 2 : 4 - gaps[j - 1] / due[k]); if (g > hop) { hop = g; top1 = k; } } from[j] = top1; now[0] = Math.max(was[0], hop) - .5; B[j * W] = was[0] >= hop ? 3 : 4;
        for (k = 1; k <= N; k++) {
          var v = w[k - 1].midi === m ? 1 : -.8, d = was[k - 1] + v, e = was[k] - .5, u = now[k - 1] - .5, h = hop + v, s = d, f = 1;
          if (e > s) { s = e; f = 3; } if (u > s) { s = u; f = 2; } if (h > s - 1e-4) { s = h; f = 5; } if (over[k] && now[over[k]] > s - 1e-4) { s = now[over[k]]; f = 6; } now[k] = s; B[j * W + k] = f;
        }
        z = was; was = now; now = z;
      }
      for (k = 0, z = 1; z <= N; z++) if (was[z] > was[k]) k = z; out.s = was[k];
      // a new try goes back by more than one moment of the music: a chord struck unevenly is none
      var pairs = [], cut = {}, no = [0]; for (z = 1; z < N; z++) no[z] = no[z - 1] + (w[z].i !== w[z - 1].i); no[N] = no[N - 1] + 1; j = M; while (j > 0) { var q = B[j * W + k]; if ((q === 1 || q === 5) && k && w[k - 1].midi === p[j - 1][2]) pairs.push([k - 1, j - 1]); if (q === 2) k--; else if (q === 6) k = over[k]; else if (q === 3) j--; else if (q === 1) { k--; j--; } else { if (no[from[j]] - no[q === 5 ? k - 1 : k] > 2) cut[j - 1] = 1; k = from[j]; j--; } }
      pairs.reverse().forEach(function (x, n) {
        for (z = n ? pairs[n - 1][1] + 1 : 0; z <= x[1] && !cut[z]; z++); if (!c || z <= x[1]) out.push(c = { t: p[x[1]][4] / 1000, i: x[1], k0: x[0], n: 0, at: {}, l: [] }); var bar = w[x[0]].bar - ex.firstBar; c.n++; c.z = x[1]; c.k1 = x[0]; c.l.push([bar, x[1]]); c.at[bar] = (c.at[bar] || 0) + 1;
      });
      // from which bar to which: a bar at the edge in which hardly a note fits was not played
      var all1 = {}; w.forEach(function (x) { all1[x.bar - ex.firstBar] = (all1[x.bar - ex.firstBar] || 0) + 1; });
      out.forEach(function (c) { var l = Object.keys(c.at).map(Number).sort(function (x, y) { return x - y; }), n = 0; l.forEach(function (x) { n += all1[x]; }); while (l.length > 1 && c.at[l[0]] / all1[l[0]] < .5 * c.n / n) l.shift(); while (l.length > 1 && c.at[l[l.length - 1]] / all1[l[l.length - 1]] < .5 * c.n / n) l.pop(); c.lo = l[0]; c.hi = l[l.length - 1]; c.l = c.l.filter(function (x) { return x[0] >= c.lo && x[0] <= c.hi; }); 
        // bars in which this hand only rests belong to it
        var bars1 = Object.keys(all1).map(Number); if (c.lo === Math.min.apply(null, bars1)) c.lo = a; if (c.hi === Math.max.apply(null, bars1)) c.hi = b; });
      // a few notes that fit by chance, with other keys all around them, are no try
      for (k = out.length - 1; k > 0; k--) if (out[k].n < .6 * ((k + 1 < out.length ? out[k + 1].i : M) - out[k].i) && out[k].n < top(out).n) out.splice(k, 1);
      return out;
    }
    function top(l) { return l.reduce(function (m, c) { return c.n > m.n ? c : m; }, { n: 0 }); }
    // several tries have to explain the keys clearly better than one time straight through
    function near(hand, way) { var x = find(hand, way), y; if (x.length > 1) { many = Math.max(many, x.s); y = find(hand, way, true); if (y.s > x.s - 2 - .05 * (p.length - x.s)) x = y; } return x; }
    // once through with printed repeats is one try, not two of the same bars
    function walk(hand) { var x = near(hand), y; if (ex.way && !a && b === ex.bars - 1) { y = near(hand, true); if (y.s > x.s + 1e-4 && top(y).k1 - top(y).k0 > .8 * y.N) { x = y; x.way = true; } } return x; }
    // with one hand left out, the keys are looked for among the notes of the other
    cuts = walk(hand); if (!hand && cuts.s < .95 * p.length) ['R', 'L'].forEach(function (h) { var x = walk(h); if (x.s > cuts.s * 1.05 + 2) cuts = x; });
    // the grade of one try. When its keys all fit in some bars, the others were not played: they are left out, however many chance notes they share
    function one(k) {
      var c = cuts[k], at = k ? c.i : 0, end = k + 1 < cuts.length ? cuts[k + 1].i : p.length, from = k ? c.t - .06 : -1, until = k + 1 < cuts.length ? cuts[k + 1].t - .06 : Infinity, x = grade(from, until);
      if (c.n < .6 * (end - at)) return place(x, from, until, [c]); if (x.few || c.l[0][1] - at + end - 1 - c.l[c.l.length - 1][1] > Math.max(2, .05 * (end - at))) return x;
      if ((c.lo > a + edge || c.hi < b - edge) && (c.lo !== x.a || c.hi !== x.b)) x = grade(from, until, c.lo, c.hi);
      // a first and a second ending often begin alike: the one that fits better was played
      if (skip[x.b] && x.r.score < 100) { for (var e = x.b; skip[e]; e++); if (e <= b) { var y = grade(from, until, x.a, e); if (y.r.score > x.r.score) x = y; } }
      // stopped in the middle of the last bar: that bar is left out, as for any part
      if (x.b < b && x.b > x.a && begun(x.r, ex, x.b)) { var z = grade(from, until, x.a, x.b - 1); if (z.r.score > x.r.score) x = z; }
      return x;
    }
    // Some bars are named, but not even half of their notes are right: in a long piece such a place is easily found by chance.
    // The bars in which the keys of the tries follow one another as on the sheet are the better name, when more of their notes are right
    function place(x, from, until, tries) {
      if (x.few || x.a <= a && x.b >= b || x.r.right >= .5 * x.r.total) return x; var gain = [], c, sum = 0, top = 0, at = a, lo = a, hi = -1, y;
      for (c = a; c <= b; c++) gain[c] = 0; printed(hand).forEach(function (n) { gain[n.bar - ex.firstBar] -= .5; }); tries.forEach(function (t) { t.l.forEach(function (q) { gain[q[0]]++; }); });
      for (c = a; c <= b; c++) { if (sum <= 0) { sum = 0; at = c; } sum += gain[c]; if (sum > top) { top = sum; lo = at; hi = c; } }
      if (hi < lo) return x; y = grade(from, until, lo, hi); return !y.few && y.r.right / y.r.total > x.r.right / x.r.total ? y : x;
    }
    // the whole piece from its first to its last note somewhere in the recording, with a false start before it or the beginning again after it, however
    // short the pause was. The keys around it have to belong to the piece: wrong ones at the beginning or the end are not cut off.
    // And it has to explain the keys as well as the walk with jumps does: a half played twice is no whole piece
    function pass() {
      var w = cuts.way ? wanted(ex, a, b, hand, true) : printed(hand).filter(function (n) { return !skip[n.bar - ex.firstBar]; }), N = w.length, M = p.length, was = new Float32Array(N + 1), now = new Float32Array(N + 1), from = new Int32Array(N + 1), to = new Int32Array(N + 1), j, k, z, top = -1e9, lo = 0, hi = M;
      if (N < 8 || M < N * .7 || N * M > 2e7) return null; for (k = 0; k <= N; k++) was[k] = -.5 * k;
      for (j = 1; j <= M; j++) {
        now[0] = 0; to[0] = j; for (k = 1; k <= N; k++) { var d = was[k - 1] + (w[k - 1].midi === p[j - 1][2] ? 1 : -.8), e = was[k] - .5, u = now[k - 1] - .5; if (d >= e && d >= u) { now[k] = d; to[k] = from[k - 1]; } else if (e >= u) { now[k] = e; to[k] = from[k]; } else { now[k] = u; to[k] = to[k - 1]; } }
        z = was; was = now; now = z; z = from; from = to; to = z; if (was[N] > top) { top = was[N]; lo = from[N]; hi = j; }
      }
      function fits(x, y) { var q = y - x > 2 && align(p, x, y, w); if (!q || q.pairs.length < .7 * (y - x)) return false; top += q.s - 2; return true; }
      if (!fits(0, lo)) lo = 0; if (!fits(hi, M)) hi = M; if (!lo && hi === M || top < many - 1 - .05 * (M - many)) return null;
      var r = grade(lo ? p[lo][4] / 1000 - .06 : -1, hi < M ? p[hi][4] / 1000 - .06 : Infinity); r.at = [a, b]; return r.few || !done(r) ? null : r;
    }
    var once = many && pass(); if (cuts.length < 2) {
      best = cuts.length ? one(0) : full(); if (once && worth(once) > worth(best)) { best = once; best.r.tries = 1; }
      // a microphone can hear so much beside the first or last notes that they were taken for something else: then the recording as a whole is the better reading
      if (!exact && cuts.length && best.r.score < 95) { var f1 = full(); if (f1.r.score > best.r.score && worth(f1) > worth(best)) best = f1; }
      return best;
    }
    var most = top(cuts).n, lo = b, hi = a, n = 0, few = null;
    cuts.forEach(function (c, k) {
      n += c.n; if (c.n >= 8) { lo = Math.min(lo, c.lo); hi = Math.max(hi, c.hi); } if (c.n < .5 * most) return; var x = one(k); x.at = [c.lo, c.hi];
      if (x.few) few = few || x; else { all.push(x); lo = Math.min(lo, x.a); hi = Math.max(hi, x.b); }
    });
    // a whole pass goes before any part of it; among parts, one more bar with many mistakes is not better than the bars without it
    function done(x) { return x.a <= a && x.b >= b && x.r.right > .5 * x.r.total; } function worth(x) { return done(x) ? 1e5 + x.r.score : (x.r.score + 1) * (x.b - x.a + 1); } function pick(x) { if (!best || worth(x) > worth(best)) best = x; }
    // the recording as one piece of playing also counts, for a pass with a new start in the middle. But when the tries explain most of the keys and none
    // of them went beyond some bars, only those bars were practiced: the rest of the piece was not played badly, it was not played
    all.forEach(pick); if (once && (!best || worth(once) > worth(best))) { once.r.tries = 1; return once; }
    if (!best || (all.length < 2 || best.at[0] > lo || best.at[1] < hi) && (!done(best) || best.r.score < 95 && p.length < (exact ? 1.5 : 2.5) * cuts.N)) { var f = full(); if (n < .5 * p.length || f.a >= lo && f.b <= hi) pick(f); else if (!best) return few || f; }
    // a bar that repeats one chord fits by chance somewhere in almost any playing: a part has to explain a good share of the keys,
    // with its repeats or together with other parts that went well. Else everything that was pressed is graded
    function fair(x) { var q = 0, g = 0; cuts.forEach(function (c) { if (c.lo > x.a - 2 && c.hi < x.b + 2) q += c.n; }); all.forEach(function (y) { if (y.r.score >= 50) g += y.r.right; }); return q >= (x.a === x.b ? .75 : .5) * p.length || g >= .5 * p.length; }
    if (all.indexOf(best) >= 0 && !done(best) && !fair(best)) best = place(full(), -1, Infinity, cuts);
    if (all.indexOf(best) >= 0) best.r.tries = all.filter(function (x) { return Math.abs(x.a - best.a) < 2 && Math.abs(x.b - best.b) < 2; }).length; return best;
  }
  // V: the rule of the grades; two rules are never mixed. E: a correction within it that can only raise a grade: a saved one rises when its sheet or its recording is opened
  window.Grade = { V: 3, E: 1, part: part, tail: tail, settle: settle, tries: tries, align: align, clear: clear,
    // a whole recording of key presses, as the sheet page grades it; free: a chosen place gives way when much more was played
    recording: function (list, ex, a, b, hand, free) {
      // one hand is graded and both were played: a key too many that belongs to the other hand is left out, it is not wrong
      if (hand) {
        var bad = {}, mate = function (n, h) { return ex.events[n.i].notes.some(function (x) { return x.midi === n.midi && ((x.hand === 'L' ? 'L' : 'R') === hand) === h; }); };
        Grade.keys(list, ex, a, b, hand).play.forEach(function (n) { if (n.st === 'bad') bad[n.at + '/' + n.midi] = 1; });
        if (Object.keys(bad).length) { var out = {}; Grade.keys(list, ex, a, b, '').play.forEach(function (n) { var k = n.at + '/' + n.midi; if (n.i >= 0 && bad[k] && mate(n, false) && !mate(n, true)) out[k] = 1; }); list = list.filter(function (n) { return !out[n[0] + '/' + n[2]]; }); }
      }
      function whole(from, until, lo, hi) {
        var l = list.filter(function (n) { return n[0] >= from && n[0] < until; }), a1 = lo == null ? a : lo, b1 = hi == null ? b : hi, r = Grade.keys(l, ex, a1, b1, hand), all; if (free && lo == null && (a > 0 || b < ex.bars - 1)) { all = Grade.keys(l, ex, 0, ex.bars - 1, hand); if (all.right > r.right * 1.3 + 4) { r = all; a1 = 0; b1 = ex.bars - 1; } }
        return settle(r, function (end, x, y) { return Grade.keys(l.filter(function (n) { return n[0] < end; }), ex, x, y, hand); }, ex, a1, b1, hand, true);
      }
      return tries(list.map(function (n) { return { at: n[0], dur: n[1], midi: n[2] }; }), whole, ex, a, b, hand, true);
    },
    // the list of a piece's grades: one worked out by an older rule can't be compared with new ones, so a new list begins
    book: function (g) { if (g && (g.v || 0) >= Grade.V) return g; var x = { best: 0, n: g && g.n || {}, h: [], v: Grade.V }; if (g && g.name) x.name = g.name; return x; },
    load: model, hear: hear, compare: compare, wanted: wanted,
    // key presses from a digital piano: [seconds, length, key, strength]; nothing has to be guessed from sound
    keys: function (list, ex, a, b, hand) {
      var g0 = -9, got = list.map(function (n) { return { at: n[0], dur: n[1], midi: n[2], amp: .9, v: n[3] }; }).sort(function (x, y) { return x.at - y.at; });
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
