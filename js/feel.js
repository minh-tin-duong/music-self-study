/* How the app plays a sheet like a musician: loudness, length and small changes of speed, worked out from what is printed (pp to ff,
   crescendo, accents, slurs, staccato, rit., fermata) and, with restraint, from the music itself (melody above the accompaniment,
   weight on the beat, phrases that rise and relax). The same sheet always gives the same playing. Grades never use any of this. */
(function () {
  'use strict';
  var LEVEL = { pppp: 42, ppp: 47, pp: 53, p: 60, mp: 67, mf: 75, f: 87, ff: 99, fff: 108, ffff: 112 }, EVEN = 70, SOFT = 43, AWAY = 15;
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

  // ---- the printed marks of a MusicXML file: {b: bar, at: beat in the bar, staff, k: kind, ...}
  function read(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml'), part = doc.querySelector('part'), out = []; if (!part) return out;
    var num = function (el, q, d) { var x = el.querySelector(q); return x ? +x.textContent : d; }, div = 1;
    [].forEach.call(part.querySelectorAll(':scope > measure'), function (m, b) {
      var at = 0, last = 0; function add(k, x) { out.push(Object.assign({ b: b, at: at, k: k }, x)); }
      [].forEach.call(m.children, function (c) {
        var n = c.tagName; if (n === 'attributes') div = num(c, 'divisions', div); if (n === 'backup') at -= num(c, 'duration', 0) / div; if (n === 'forward') at += num(c, 'duration', 0) / div;
        if (n === 'sound' && c.getAttribute('dynamics')) add('from', { v: +c.getAttribute('dynamics') });
        if (n === 'barline' && c.querySelector('bar-style') && c.querySelector('bar-style').textContent !== 'none' && c.getAttribute('location') !== 'left') out.push({ b: b, at: 1e3, k: 'line' });
        if (n === 'direction') {
          var st = num(c, 'staff', 1); [].forEach.call(c.querySelectorAll('dynamics > *'), function (d) { add('dyn', { d: d.tagName === 'other-dynamics' ? d.textContent.trim() : d.tagName, staff: st }); });
          [].forEach.call(c.querySelectorAll('wedge'), function (w) { add('wedge', { t: w.getAttribute('type'), no: w.getAttribute('number') || '1', staff: st }); });
          var w = [].map.call(c.querySelectorAll('words'), function (x) { return x.textContent; }).join(' ').trim(); if (w) add('words', { w: w, staff: st });
        }
        if (n !== 'note' || c.querySelector('grace')) return; var d = num(c, 'duration', 0) / div, chord = !!c.querySelector('chord'), from = chord ? last : at, p = c.querySelector('pitch'), q = c.querySelector('notations'), staff = num(c, 'staff', 1), voice = num(c, 'voice', 1);
        if (q) {
          var midi = p ? { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[p.querySelector('step').textContent] + num(p, 'alter', 0) + 12 * (num(p, 'octave', 4) + 1) : null, was = at; at = from;
          [].forEach.call(q.querySelectorAll('articulations > *'), function (a) { add('art', { a: a.tagName, m: midi, staff: staff, dur: d }); }); if (q.querySelector('fermata')) add('fermata', { m: midi, staff: staff, dur: d });
          [].forEach.call(q.querySelectorAll('slur'), function (s) { if (s.getAttribute('type') !== 'continue') add('slur', { t: s.getAttribute('type'), no: s.getAttribute('number') || '1', staff: staff, voice: voice, dur: d }); }); at = was;
        }
        if (!chord) { last = at; at += d; }
      });
    }); return out;
  }

  // ---- the plan of a piece: v(start, midi) loudness 1 to 127, len(start, midi) share of the written length, f(beat) speed, 1 = as written
  function plan(ex) {
    if (ex.feel) return ex.feel; var marks = (ex.marks || []).map(function (m) { return Object.assign({}, m, { at: Math.min(ex.barAt[m.b] + m.at, ex.barAt[m.b + 1]) }); }), end = ex.barAt[ex.bars], bar = ex.bpb || 4, full = !!ex.osmd;
    var notes = []; ex.events.forEach(function (e) { e.notes.forEach(function (n) { notes.push({ at: e.start, m: n.midi, d: n.dur, h: n.hand === 'L' ? 'L' : 'R', n: e.notes.length }); }); });
    var two = notes.some(function (n) { return n.h === 'L'; }) && notes.some(function (n) { return n.h === 'R'; });
    function hand(s) { return two && s > 1 ? 'L' : 'R'; }
    // the slurs, and from them the phrases of each hand
    var open = {}, slurs = []; marks.forEach(function (m) { if (m.k !== 'slur') return; var k = m.staff + '/' + m.no; if (m.t === 'start') (open[k] = open[k] || []).push(m); else if (open[k] && open[k].length) { var a = open[k].shift(); if (m.at > a.at) slurs.push({ a: a.at, z: m.at, end: m.at + m.dur, h: hand(a.staff) }); } });
    // ---- loudness in force: points {at, v, to: value at the next point}, for both hands together or for the lower staff alone
    function curve(h) {
      var l = marks.filter(function (m) { return m.k === 'dyn' || m.k === 'wedge' || m.k === 'from' || m.k === 'words' && /cresc|dim(?!\.? ?7)|decresc|smorz|morendo|calando|perdendo|più f|piu f|più p|piu p|sotto voce|mezza voce|pianissimo/i.test(m.w); }).sort(function (a, b) { return a.at - b.at || (a.k === 'dyn' ? -1 : 1) - (b.k === 'dyn' ? -1 : 1); });
      // a loudness sign under the lower staff counts for that hand alone when the upper staff has another one at the same place
      l = l.filter(function (m) { if (m.k !== 'dyn' || !two) return true; var twin = l.some(function (x) { return x !== m && x.k === 'dyn' && x.staff !== m.staff && Math.abs(x.at - m.at) < .01; }); return !twin || hand(m.staff) === h; });
      // signs without a new level never lead further away than this from the level that was printed last
      var pts = [], base = EVEN, wedge = {}, said = EVEN; function keep(v) { return clamp(v, Math.max(SOFT, said - AWAY), said + AWAY); }
      l.forEach(function (m) { if (m.k === 'from') m.lv = clamp(26 + m.v * .66, 44, 100); });
      function levelAt(at) { var v = base; pts.forEach(function (p) { if (p.at > at + 1e-6) return; v = p.z != null && at < p.z ? p.v + (p.to - p.v) * (at - p.at) / (p.z - p.at) : p.z != null ? (p.after != null ? p.after : p.to) : p.v; }); return v; }
      function nextDyn(at, far) { return l.filter(function (m) { return m.k === 'dyn' && LEVEL[m.d] && m.at > at - .01 && m.at <= far + .01; })[0]; }
      l.forEach(function (m, i) {
        if (m.k === 'from') { pts.push({ at: m.at, v: said = m.lv }); return; }
        if (m.k === 'dyn') { if (LEVEL[m.d]) pts.push({ at: m.at, v: said = LEVEL[m.d] }); else if (m.d === 'fp' || m.d === 'sfp') pts.push({ at: m.at, v: said = LEVEL.p }); return; }
        if (m.k === 'wedge') {
          if (m.t !== 'stop') { wedge[m.staff + m.no] = m; return; } var a = wedge[m.staff + m.no]; if (!a || m.at - a.at < .1) return; delete wedge[m.staff + m.no];
          var up = a.t === 'crescendo' ? 1 : -1, v0 = levelAt(a.at), len = m.at - a.at, d = nextDyn(m.at, m.at + 1.01), goal = d && (LEVEL[d.d] - v0) * up > 3 ? LEVEL[d.d] : null;
          // a short sign without a new level after it is a swell: the music comes back to where it was
          if (goal == null && len < bar * .8) pts.push(up > 0 ? { at: a.at, v: v0, z: m.at, to: v0 + 8, after: v0 } : { at: a.at, v: v0 + 6, z: m.at, to: v0 - 1, after: v0 });
          else pts.push({ at: a.at, v: v0, z: m.at, to: goal != null ? goal : keep(v0 + up * (len > 1.6 * bar ? 13 : 9)) }); return;
        }
        var w = m.w.toLowerCase(), v1 = levelAt(m.at), soft = /poco/.test(w) ? .6 : 1; if (/pianissimo/.test(w)) { pts.push({ at: m.at, v: said = LEVEL.pp }); return; } if (/sotto voce|mezza voce/.test(w)) { pts.push({ at: m.at, v: Math.min(v1, LEVEL.p) }); return; } if (/pi[uù] [fp]/.test(w)) { pts.push({ at: m.at, v: keep(v1 + (/ f/.test(w) ? 10 : -10)) }); return; }
        var u = /cresc/.test(w) && !/decresc/.test(w) ? 1 : -1, stop = l.filter(function (x) { return x.at > m.at + .5 && (x.k === 'dyn' && LEVEL[x.d] || x.k === 'words'); })[0], z = Math.min(stop ? stop.at : end, m.at + 4 * bar), g = stop && stop.k === 'dyn' && stop.at <= z + .01 && (LEVEL[stop.d] - v1) * u > 3 ? LEVEL[stop.d] : keep(v1 + u * 14 * soft);
        if (z > m.at + .1) pts.push({ at: m.at, v: v1, z: z, to: g });
      });
      pts.sort(function (a, b) { return a.at - b.at; });
      var f = function (at) { var v = base; for (var i = 0; i < pts.length && pts[i].at <= at + 1e-6; i++) { var p = pts[i]; v = p.z != null && at < p.z ? p.v + (p.to - p.v) * (at - p.at) / (p.z - p.at) : p.z != null ? (p.after != null ? p.after : p.to) : p.v; } return v; };
      f.sweeps = pts.filter(function (p) { return p.z != null && p.after == null && p.z - p.at >= .8 * bar; }).map(function (p) { return { a: p.at, z: p.z, v: p.v, to: p.to }; }); return f;
    }
    var cur = { R: curve('R') }; cur.L = two ? curve('L') : cur.R;
    // ---- signs on single notes
    var art = {}, punch = {}, stop = {};
    marks.forEach(function (m) {
      if (m.k === 'art' && m.m != null) (art[m.at.toFixed(2) + '|' + m.m] = art[m.at.toFixed(2) + '|' + m.m] || {})[m.a] = 1;
      if (m.k === 'dyn' && /^(s?f+z|sf|rf|rfz|fz|fp|sfp|sfpp)$/.test(m.d)) punch[m.at.toFixed(2)] = m.staff;
      if (m.k === 'fermata') stop[m.at.toFixed(2)] = Math.max(stop[m.at.toFixed(2)] || 0, m.dur);
    });
    // ---- the hand that has the melody, bar by bar: the upper one, unless it only holds a chord while the lower one walks in steps
    var lead = []; for (var b = 0; b < ex.bars; b++) {
      var a = ex.barAt[b], z = ex.barAt[b + 1], inB = notes.filter(function (n) { return n.at >= a - 1e-6 && n.at < z - 1e-6; }), R = inB.filter(function (n) { return n.h === 'R'; }), L = inB.filter(function (n) { return n.h === 'L'; });
      var ons = function (l) { return l.map(function (n) { return n.at; }).filter(function (x, i, q) { return q.indexOf(x) === i; }).length; }, steps = 0, moves = 0; L.forEach(function (n, i) { if (i && n.at > L[i - 1].at) { moves++; if (Math.abs(n.m - L[i - 1].m) <= 2 && n.m !== L[i - 1].m) steps++; } });
      lead[b] = two && L.length && (!R.length || ons(R) <= 1 && ons(L) >= 4 && steps >= .5 * moves) ? 'L' : 'R';
    }
    var beat = ex.unit === .5 && bar % 1.5 === 0 ? 1.5 : 1, table = {};
    function weight(at) { var k = Music.barOf(ex, at), x = at - ex.barAt[k]; if (ex.barAt[k + 1] - ex.barAt[k] < bar - .01 && k === 0) x += bar - (ex.barAt[1] - ex.barAt[0]); if (x < .01) return 3; if (Math.abs(x / beat - Math.round(x / beat)) > .01) return -2; return bar / beat >= 4 && Math.abs(x - bar / 2) < .01 ? 1.5 : 0; }
    // the middle of what is played around a place, for the rise and fall of the melody
    function around(n) { var s = 0, c = 0; notes.forEach(function (x) { if (x.h === n.h && Math.abs(x.at - n.at) <= bar) { s += x.m; c++; } }); return c ? s / c : n.m; }
    var groups = {}; notes.forEach(function (n) { var k = n.h + n.at.toFixed(3); (groups[k] = groups[k] || []).push(n); });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k].sort(function (x, y) { return x.m - y.m; }), top = g[g.length - 1], low = g[0], h = top.h, at = top.at, first = lead[Music.barOf(ex, at)] === h, v0 = cur[h](at) + weight(at);
      // inside a phrase the sound grows toward its middle and relaxes; the last note of a slur is let go lightly
      var s = slurs.filter(function (x) { return x.h === h && at >= x.a - 1e-6 && at <= x.z + 1e-6; }).sort(function (x, y) { return (y.z - y.a) - (x.z - x.a); }), big = s.filter(function (x) { return x.z - x.a >= 2; })[0], last = s.length && s.every(function (x) { return Math.abs(at - x.z) < .01; });
      if (big) v0 += 6 * Math.sin(Math.PI * Math.min(1, Math.max(0, (at - big.a) / (big.z - big.a)))) - 2; if (last) v0 -= 3;
      if (first) v0 += clamp((top.m - around(top)) * .35, -3, 5);
      if (two && !first) v0 -= 8; if (punch[at.toFixed(2)] != null && (!two || first || hand(punch[at.toFixed(2)]) === h || lead[Music.barOf(ex, at)] === h)) v0 += 13;
      // a higher voice of the same hand still sounds or begins: this one stays under it
      var under = g.length && notes.some(function (x) { return x.h === h && x.m > top.m + 2 && x.at < at - .01 && x.at + x.d > at + .1 && x.d >= 1.5 * top.d; });
      if (under && h === 'R') v0 -= 7;
      g.forEach(function (n) {
        var t1 = art[at.toFixed(2) + '|' + n.m] || {}, v = v0; if (g.length > 1 && n !== top) v -= h === 'R' ? 8 : n === low ? 0 : 4; else if (g.length > 1 && h === 'L' && !first) v -= 2;
        if (t1.accent) v += 9; if (t1['strong-accent']) v += 13; if (t1.tenuto) v += 3;
        var dry = t1.staccatissimo || t1['strong-accent'] && t1.staccato ? .32 : t1.staccato ? (s.length ? .7 : .5) : 0, l = dry ? dry : t1.tenuto ? 1 : s.length && !last ? 1 : last ? .9 : .95;
        // no two strokes of a hand are quite alike: a trace of difference, always the same one for the same note; the melody speaks a moment before the rest
        var r = Math.sin(at * 78.233 + n.m * 12.9898) * 43758.5453; r -= Math.floor(r);
        table[at.toFixed(3) + '|' + n.m] = { v: Math.round(clamp(v + r * 3 - 1.5, SOFT, 112)), l: l, dry: !!dry, late: (two && !first ? 10 : n === top ? 0 : 6) + r * 5 };
      });
    });
    // ---- speed: small breathing in long phrases, rit. and its like where they are printed, a longer note at a fermata, a little time at the end
    var spans = [], lines = marks.filter(function (m) { return m.k === 'line'; }).map(function (m) { return ex.barAt[m.b + 1]; }), words = marks.filter(function (m) { return m.k === 'words'; }), isT = /a tempo|tempo i|tempo 1|tempo primo|in tempo|tempo giusto/i;
    if (full) {
      words.forEach(function (m) {
        var w = m.w.toLowerCase(), slow = /\brit|\brall|slent|smorz|morendo|perdendo|calando|allarg|riten/.test(w), fast = /accel|string|affrett|animando|stretto/.test(w); if (!slow && !fast) return;
        var next = words.filter(function (x) { return x.at > m.at + .5 && (isT.test(x.w) || /\brit|\brall|accel|allegr|andant|adagio|presto|moderato|mosso/i.test(x.w)); })[0], line = lines.filter(function (x) { return x > m.at + 1; })[0], z = Math.min(next ? next.at : 1e9, line || 1e9, m.at + (fast ? 4 : 3) * bar, end); if (z - m.at < .4) return;
        spans.push({ a: m.at, z: z, to: fast ? 1.12 : /poco/.test(w) ? .85 : /molto/.test(w) ? .66 : .76 });
      });
      var long = slurs.filter(function (s) { return s.end - s.a >= Math.max(3, .75 * bar) && lead[Music.barOf(ex, s.a)] === s.h; });
      if (!spans.some(function (s) { return s.z > end - .5 && s.to < 1; }) && ex.bars > 3) { var lastOn = notes.reduce(function (m, n) { return Math.max(m, n.at); }, 0), a1 = Math.max(0, Math.min(lastOn, ex.barAt[ex.bars - 1] + bar * .5) - bar); spans.push({ a: a1, z: end, to: .82, last: true }); }
    }
    var cuts = lines.map(function (x) { return Music.barOf(ex, Math.min(x, end - .01)); }).sort(function (a, b) { return a - b; });
    function f(beat, last) {
      if (!full) return 1; var k = 1; spans.forEach(function (s) { if (s.last && !last) return; if (beat >= s.a && beat < s.z) k *= 1 + (s.to - 1) * Math.min(1, (beat - s.a) / (s.z - s.a) * 1.15); });
      var p = long.filter(function (s) { return beat >= s.a && beat < s.end; })[0]; if (p && k === 1) { var x = (beat - p.a) / (p.end - p.a); k *= 1 + .03 * (Math.sin(Math.PI * x) - .6); if (p.end - beat < 1 && p.end - p.a >= 1.5 * bar) k *= .965; }
      // the four-bar breath of music whose slurs are short, and a trace more time on the first beat of a bar
      var q = Music.barOf(ex, beat), g = ex.barAt[1] - ex.barAt[0] < bar - .01 ? q - 1 : q, sec = cuts.filter(function (x) { return x <= q; }).pop() || 0; if (sec) g = q - sec; if (g < 0) return k; var u = (g % 4 + (beat - ex.barAt[q]) / (ex.barAt[q + 1] - ex.barAt[q])) / 4;
      if (!p && k === 1) { k = 1 + .02 * (Math.sin(Math.PI * u) - .6); if (u > .94) k *= .975; } if (beat - ex.barAt[q] < .5) k *= .985;
      return k;
    }
    // a fermata: the note is held about two thirds longer
    var stops = Object.keys(stop).map(function (k) { return { at: +k, d: Math.min(stop[k], bar) }; });
    return ex.feel = { v: function (at, m) { return table[at.toFixed(3) + '|' + m]; }, f: f, stops: full ? stops : [], base: cur.R, marks: marks, sweeps: cur.R.sweeps, slurs: slurs, lead: lead, spans: spans, printed: marks.some(function (m) { return m.k === 'dyn' || m.k === 'wedge' || m.k === 'from'; }) };
  }

  // ---- how the learner's own loudness follows the printed marks, from the key strokes [{i: event, midi, h: hand, v: 1 to 127}] of a connected piano.
  // Pianos and hands differ, so nothing is measured against fixed numbers: only louder and softer than the rest of the same playing.
  function hear(ex, vel) {
    var F = plan(ex); if (!F.printed || !vel || vel.length < 24) return null; var bars = {}, mean = function (l) { return l.reduce(function (s, x) { return s + x; }, 0) / l.length; };
    vel.forEach(function (x) {
      var at = ex.events[x.i].start, b = Music.barOf(ex, at), p = F.v(at, x.midi); if (!p || F.lead[b] !== x.h && vel.some(function (y) { return y.h !== x.h; })) return; var q = bars[b] = bars[b] || { b: b, v: [], p: [], at: [] };
      q.at.push(at); q.p.push(F.base(at)); q.v.push(x.v - (p.v - F.base(at)) * .5);
    });
    var l = Object.keys(bars).map(function (k) { return bars[k]; }).filter(function (q) { return q.v.length >= 2; }).sort(function (x, y) { return x.b - y.b; }); if (l.length < 3) return null;
    var P = l.map(function (q) { return mean(q.p); }), V = l.map(function (q) { return mean(q.v); }), mp = mean(P), mv = mean(V), sd = function (a, m) { return Math.sqrt(mean(a.map(function (x) { return (x - m) * (x - m); }))); }, sp = sd(P, mp), sv = sd(V, mv);
    var all = vel.map(function (x) { return x.v; }), any = sd(all, mean(all)) > 1.2, tips = [], both = mean(P.map(function (x, k) { return (x - mp) * (V[k] - mv); })) / ((sp || 1) * (sv || 1)); if (!any) return null;     // a keyboard that sends the same strength for every key
    function mark(b) { var z = ex.barAt[b + 1], m = null; F.marks.forEach(function (x) { if (x.k === 'dyn' && LEVEL[x.d] && x.at < z - .01) m = x; }); return m ? m.d : ''; }
    var follows = sp >= 3 && both >= .8, lim = follows ? 10 : 7;                  // someone who follows the marks hears only about what really stands out
    // stretches of bars that are clearly louder or softer than the marks ask, beside the rest of the playing
    var run = null; function end() { if (run && Math.abs(run.want) >= 4 && (run.b > run.a || run.sum > 1.5 * lim)) { var m = mark(l[run.a].b); if (run.s > 0 ? LEVEL[m] > LEVEL.mp : LEVEL[m] < LEVEL.mf) m = ''; tips.push({ a: l[run.a].b, b: l[run.b].b, k: run.s > 0 ? 'soft' : 'loud', m: m, w: run.sum }); } run = null; }
    if (sp >= 3) l.forEach(function (q, k) {
      var d = (V[k] - mv) - (P[k] - mp), s = d > lim && P[k] < mp - 1.5 ? 1 : d < -lim && P[k] > mp + 1.5 ? -1 : 0; if (run && (run.s !== s || l[run.b].b !== q.b - 1 || Math.abs(P[k] - P[run.b]) > 9)) end(); if (!s) return;
      if (!run) run = { a: k, b: k, s: s, sum: 0, want: 0 }; run.b = k; run.sum += Math.abs(d); if (Math.abs(P[k] - mp) > Math.abs(run.want)) run.want = P[k] - mp;
    }); end();
    // a printed crescendo or diminuendo of a bar or more that does not grow or fade
    if (!follows) F.sweeps.forEach(function (s) {
      var x = []; l.forEach(function (q) { q.at.forEach(function (at, k) { if (at >= s.a - .01 && at <= s.z + .01) x.push([at, q.v[k]]); }); }); if (x.length < 6) return; x.sort(function (m, n) { return m[0] - n[0]; });
      var n = Math.max(2, Math.floor(x.length / 3)), d = mean(x.slice(-n).map(function (y) { return y[1]; })) - mean(x.slice(0, n).map(function (y) { return y[1]; })), want = s.to - s.v; if (Math.abs(want) < 7 || d * (want > 0 ? 1 : -1) >= 2.5) return;
      var a = Music.barOf(ex, s.a), b = Music.barOf(ex, s.z - .05); if (!tips.some(function (t) { return t.a <= b && t.b >= a; })) tips.push({ a: a, b: b, k: want > 0 ? 'grow' : 'fade', m: '', w: Math.abs(want) + 3 });
    });
    var flat = sp >= 4 && sv < .4 * sp; tips = tips.sort(function (x, y) { return y.w - x.w; }).slice(0, 2).sort(function (x, y) { return x.a - y.a; });
    var ds = F.marks.filter(function (m) { return m.k === 'dyn' && LEVEL[m.d]; }).map(function (m) { return m.d; }).sort(function (x, y) { return LEVEL[x] - LEVEL[y]; });
    return { tips: tips, flat: flat && ds.length > 1 && ds[0] !== ds[ds.length - 1] ? [ds[0], ds[ds.length - 1]] : null, good: follows && !tips.length, more: follows && !tips.length && both * sv < .55 * sp, fit: both };
  }

  // ---- the clock of one pass: where each moment of the written music falls when it is played with expression, in beats of the steady speed
  function warp(ex, segs, len, ends) {
    var F = plan(ex), step = .125, at = [0], to = [0], t = 0;
    segs.forEach(function (s) {
      var a = ex.barAt[s.a], z = ex.barAt[s.b + 1], n = Math.max(1, Math.round((z - a) / step)), d = (z - a) / n;
      for (var i = 0; i < n; i++) { var b = a + (i + .5) * d, k = F.f(b, ends && s === segs[segs.length - 1] && s.b === ex.bars - 1); if (F.stops.some(function (q) { return b >= q.at && b < q.at + q.d; })) k *= .6; t += d / k; at.push(s.at + (i + 1) * d); to.push(t); }
    });
    function map(x, p, q) { if (x <= p[0]) return q[0] + x - p[0]; var a = 0, b = p.length - 1; if (x >= p[b]) return q[b] + x - p[b]; while (b - a > 1) { var m = (a + b) >> 1; if (p[m] <= x) a = m; else b = m; } return q[a] + (q[b] - q[a]) * (x - p[a]) / (p[b] - p[a] || 1); }
    return { to: function (x) { return map(x, at, to); }, back: function (x) { return map(x, to, at); }, len: t };
  }
  window.Feel = { read: read, plan: plan, warp: warp, hear: hear, LEVEL: LEVEL, EVEN: EVEN };
})();
