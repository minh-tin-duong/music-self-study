/* Notes, notation drawing, fretboard and the practice player. No dependencies. */
(function () {
  'use strict';
  var G = window.GLYPHS;
  var OPEN = [0, 64, 59, 55, 50, 45, 40];              // sounding MIDI pitch of open strings 1..6
  var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], SEMI = [0, 2, 4, 5, 7, 9, 11];
  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var SOLFA = { C: 'Đô', D: 'Rê', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  function midiOf(n) { return n.string ? OPEN[n.string] + n.fret : n.midi; }
  function nameOf(midi) { return SHARP[midi % 12]; }
  // "F#4", "Bb3", "G" -> letter and accidental; anything unusable falls back to sharps
  function spell(n) {
    var midi = midiOf(n), m = /^([A-G])(#|b|♯|♭)?/.exec(n.pitch || ''), acc = 0, letter;
    if (m) {
      letter = LETTERS.indexOf(m[1]); acc = !m[2] ? 0 : (m[2] === '#' || m[2] === '♯') ? 1 : -1;
      if (((SEMI[letter] + acc) % 12 + 12) % 12 !== midi % 12) m = null;
    }
    if (!m) { var s = SHARP[midi % 12]; letter = LETTERS.indexOf(s[0]); acc = s.length > 1 ? 1 : 0; }
    var written = midi + (n.string ? 12 : 0);           // guitar is written one octave above how it sounds
    var oct = Math.round((written - acc - SEMI[letter]) / 12) - 1;
    return { step: oct * 7 + letter, acc: acc, name: LETTERS[letter] + (acc > 0 ? '♯' : acc < 0 ? '♭' : '') };
  }
  // Course files -> one internal shape. "inst" is an entry of window.INSTRUMENTS.
  function normalize(id, x, inst) {
    var bpb = x.beatsPerBar || 4;
    var ev = (x.events || []).map(function (e) {
      var o = { start: +e.startBeat, dur: +e.duration || 0, notes: (e.notes || []).map(function (n) {
        var o = { rh: n.rightFinger || n.right || n.rh || '', lh: n.leftFinger != null ? n.leftFinger : n.left != null ? n.left : n.lh != null ? n.lh : n.finger, pitch: String(n.pitch || n.name || ''), hand: n.hand, voice: n.voice, dur: +n.duration || +e.duration };
        if (n.string != null) { o.string = +n.string; o.fret = +n.fret; } else o.midi = +n.midi;
        o.midi = midiOf(o); return o;
      }) };
      if (!o.dur) o.dur = Math.max.apply(null, o.notes.map(function (n) { return n.dur; }));
      return o;
    }).sort(function (a, b) { return a.start - b.start; });
    var bars = x.bars || Math.ceil(Math.max.apply(null, ev.map(function (e) { return e.start + e.dur; })) / bpb);
    return { id: id, view: inst.view, sound: inst.samples, title: x.title, note: x.note, bpm: x.bpm || 60, bpb: bpb, firstBar: x.firstBar || 1, bars: bars, unit: 1, barAt: Array.apply(null, { length: bars + 1 }).map(function (_, k) { return k * bpb; }), back: x.back, audio: x.audio, range: x.range, ring: !!x.ring, chords: x.chords, week: x.week, events: ev, sight: x.kind === 'sight-reading', credit: x.credit, license: x.license, licenseUrl: x.licenseUrl, lib: x.libraryId, where: x.where };
  }

  // the bars from a to b in the order they are played, as stretches {a, b, at: beat when it starts, n: how many times its first bar has come}.
  // "way": with all repeats of the sheet (true), or without some of them ({sign: 1}); otherwise straight on, without first endings
  // start: a chosen beat; when it stands in a first ending, that ending is played too, and so is one that the chosen bars begin with
  function path(ex, a, b, way, start) {
    b = Math.min(b, ex.bars - 1); var l = [], out = [], at = 0, times = {}, sk = Object.assign({}, ex.skip), k, tail = b; if (way && ex.way && a === 0 && b === ex.bars - 1) l = ex.way.steps(way === true ? null : way);
    else {
      [a, start == null ? a : Math.max(a, barOf(ex, start))].forEach(function (q) { for (k = q; k <= b && sk[k]; k++) sk[k] = 0; for (k = q - 1; k >= a && sk[k]; k--) sk[k] = 0; });
      while (tail >= a && sk[tail]) tail--; for (k = a; k <= b; k++) if (!sk[k] || k > tail) l.push(k);
    }
    l.forEach(function (x) { var z = out[out.length - 1]; times[x] = (times[x] || 0) + 1; if (z && z.b === x - 1 && z.n === times[x]) z.b = x; else out.push(z = { a: x, b: x, at: at, n: times[x] }); at += ex.barAt[x + 1] - ex.barAt[x]; });
    out.len = at; return out;
  }
  // the number of a bar as printed on the sheet; between(a, b): a stretch of bars, the opening notes before bar 1 not named
  function no(ex, b) { return ex.no && ex.no[b] != null ? ex.no[b] : ex.firstBar + b; }
  function between(ex, a, b) { var x = no(ex, a), y = no(ex, b); if (!x && b > a) x = no(ex, a + 1); return [x, Math.max(x, y)]; }
  // the order in words: "1–8 ×2, 9–16 ×2, 1–16"
  function order(ex) {
    var l = []; if (ex.way) path(ex, 0, ex.bars - 1, true).forEach(function (s) { var p = l[l.length - 1]; if (p && p[0] === s.a && p[1] === s.b) p[2]++; else l.push([s.a, s.b, 1]); });
    return l.map(function (z) { var g = between(ex, z[0], z[1]), a = g[0], b = g[1]; return (a === b ? a : a + '–' + b) + (z[2] > 1 ? ' ×' + z[2] : ''); }).join(Lang.mark(', '));
  }
  // the notes that sound at a moment of the sheet, tied and long held ones too: [{n, i: event it begins with, left: beats still to come}].
  // before: only those that began earlier. A key that is struck again right after goes up for a moment first, like a finger does
  function heldBars(ex) {
    if (ex.long) return ex.long; var l = ex.long = []; for (var b = 0; b < ex.bars; b++) l.push([]);
    ex.events.forEach(function (e, i) { e.notes.forEach(function (n) { var end = e.start + (n.dur || e.dur), x = { n: n, i: i, a: e.start, z: end }; for (var k = barOf(ex, e.start); k < ex.bars && ex.barAt[k] < end - .02; k++) l[k].push(x); }); }); return l;
  }
  function soundAt(ex, beat, before) {
    var l = heldBars(ex)[barOf(ex, beat)] || [];
    return l.filter(function (x) {
      if (before ? x.a > beat - .05 || x.z < beat + .05 : x.a > beat + 1e-6 || x.z <= beat + 1e-6) return false;
      return !l.some(function (y) { return y.n.midi === x.n.midi && y.a > x.a + .01 && y.a - (before ? 0 : Math.min(.1, .25 * (y.a - x.a))) <= beat + 1e-6; });
    }).map(function (x) { return { n: x.n, i: x.i, at: x.a, left: x.z - beat }; });
  }
  // everything one pass plays, in order: [{at, i, e: {start, notes: [{midi, hand, dur}]}, once}]. Where the music is entered in the middle of a held
  // note, that note is struck there for the time it still has; at a jump or at the end of the chosen bars it stops
  function passOf(ex, segs, start) {
    var evs = [], k, s; for (k = segs.length - 1; k >= 0; k--) { s = segs[k]; s.join = !!k && segs[k - 1].b === s.a - 1; s.end = segs[k + 1] && segs[k + 1].join ? segs[k + 1].end : s.at + ex.barAt[s.b + 1] - ex.barAt[s.a]; }
    function add(at, i, start, notes, end, once) { if (notes.length) evs.push({ at: at, i: i, once: once, e: { start: start, notes: notes.map(function (n) { return { midi: n.midi, hand: n.hand, dur: Math.min(n.dur, end - at) }; }) } }); }
    function late(beat, at, end, once) { var l = soundAt(ex, beat, true); if (l.length) add(at, l[0].i, beat, l.map(function (x) { return { midi: x.n.midi, hand: x.n.hand, dur: x.left }; }), end, once); }
    segs.forEach(function (s) {
      var a = ex.barAt[s.a], z = ex.barAt[s.b + 1]; if (!s.join) late(a, s.at, s.end);
      ex.events.forEach(function (e, i) { if (e.start >= a - 1e-6 && e.start < z - 1e-6) add(e.start - a + s.at, i, e.start, e.notes.map(function (n) { return n.dur ? n : { midi: n.midi, hand: n.hand, dur: e.dur }; }), s.end); });
    });
    // the chosen note to start from: only the first time round
    if (start != null) segs.some(function (s) { var a = ex.barAt[s.a]; if (start < a - 1e-6 || start >= ex.barAt[s.b + 1] - 1e-6) return false; if (s.join || start > a + .05) late(start, start - a + s.at, s.end, true); return true; });
    return evs.sort(function (x, y) { return x.at - y.at; });
  }
  function barOf(ex, beat) { var b = 0; while (b < ex.bars - 1 && ex.barAt[b + 1] <= beat + 1e-6) b++; return b; }

  // ------------------------------------------------------------------ staff + tablature
  var SP = 9, TS = 14, K = SP * 4 / 1000;
  function glyph(name, x, y, s, m) { s = s || 1; return '<path class="ink' + (m ? ' hd" data-m="' + m : '') + '" transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + (K * s).toFixed(4) + ' ' + (-K * s).toFixed(4) + ')" d="' + G[name] + '"/>'; }
  function line(x1, y1, x2, y2, c) { return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" class="' + (c || 'st') + '"/>'; }
  function text(x, y, s, c) { return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" class="' + c + '">' + s + '</text>'; }

  /* Draws an exercise as SVG lines that wrap to the width. Which staves appear depends on the instrument:
     a treble staff plus tablature for fretted instruments, treble and/or bass staves for keyboards. */
  var CLEF = { treble: { base: 30, glyph: 'clef', at: 1 }, bass: { base: 18, glyph: 'fclef', at: 3 } };
  function stavesOf(ex) {
    if (ex.view !== 'keyboard') return [{ clef: 'treble', notes: function (e) { return e.notes; } }];
    var has = function (h) { return ex.events.some(function (e) { return e.notes.some(function (n) { return n.hand === h; }); }); }, r = [];
    if (has('R') || !has('L')) r.push({ clef: 'treble', notes: function (e) { return e.notes.filter(function (n) { return n.hand !== 'L'; }); } });
    if (has('L')) r.push({ clef: 'bass', notes: function (e) { return e.notes.filter(function (n) { return n.hand === 'L'; }); } });
    return r;
  }
  function score(ex, width, opt) {
    var zoom = opt.zoom || 1; width /= zoom;
    var tab = ex.view === 'fretboard', showStaff = !tab || opt.staff !== false, showNames = opt.names !== false, i;
    var minDur = Math.min.apply(null, ex.events.map(function (e) { return e.dur; }).concat([1]));
    var ppb = minDur < 1 ? 46 : 36, head = 62, pad = ex.events.some(function (e) { return !(e.start % ex.bpb) && e.notes.some(function (n) { return spell(n).acc; }); }) ? 25 : 16, barMin = ex.bpb * ppb + pad;
    var perLine = Math.max(1, Math.min(ex.bars, Math.floor((width - head - 8) / barMin)));
    if (ex.bars > perLine && perLine > 2 && perLine % 2) perLine--;
    var lines = Math.ceil(ex.bars / perLine), barW = Math.min((width - head - 8) / perLine, 340);
    var voices = {}; ex.events.forEach(function (e) { e.notes.forEach(function (n) { n.low = n.voice ? n.voice === 'bass' : n.rh === 'p'; voices[n.low ? 'low' : 'high'] = 1; }); });
    var poly = tab && voices.low && voices.high, y = 16, staves = [], out = '', pos = [], cells = [];
    if (showStaff) stavesOf(ex).forEach(function (s) {
      var c = CLEF[s.clef], st = []; ex.events.forEach(function (e) { s.notes(e).forEach(function (n) { st.push(spell(n).step); }); });
      s.base = c.base; s.c = c; s.finger = y + 8; if (!tab) y += 16;
      s.top = y + 10 + Math.max(0, Math.max.apply(null, st.concat([c.base + 8])) - c.base - 8) * SP / 2; s.bot = s.top + 4 * SP;
      y = s.bot + 14 + Math.max(0, c.base - Math.min.apply(null, st.concat([c.base]))) * SP / 2;
      s.names = y + 8; y += !tab && showNames ? 22 : 6; staves.push(s);
    });
    // stems of the bass voice point down: the tablature stays clear of the longest one
    if (tab && poly && staves.length) { var S0 = staves[0]; ex.events.forEach(function (e) { e.notes.forEach(function (n) { if (n.low && n.dur < 4) y = Math.max(y, S0.bot - (spell(n).step - S0.base) * SP / 2 + 3.4 * SP); }); }); }
    var tabT = y + 8, tabB = tabT + 5 * TS, h = tab ? tabB + (showNames ? 44 : 26) : y + 6;
    var yTop = staves.length ? staves[0].top : tabT, yBot = tab ? tabB : staves[staves.length - 1].bot;
    function xOf(beat) { var b = Math.min(Math.floor(beat / ex.bpb + 1e-6), ex.bars - 1), c = b % perLine; return head + c * barW + pad + (beat - b * ex.bpb) * (barW - pad) / ex.bpb; }
    for (var L = 0; L < lines; L++) {
      var b0 = L * perLine, n = Math.min(perLine, ex.bars - b0), xr = head + n * barW, s = '';
      staves.forEach(function (S) {
        for (i = 0; i < 5; i++) s += line(6, S.top + i * SP, xr, S.top + i * SP);
        s += glyph(S.c.glyph, 9, S.bot - S.c.at * SP);
        if (L === 0) s += text(47, S.top + 2 * SP - 1, ex.bpb, 'ts') + text(47, S.bot - 1, 4, 'ts');
      });
      if (staves.length > 1) s += line(6, yTop, 6, yBot, 'bl');
      if (tab) { for (i = 0; i < 6; i++) s += line(22, tabT + i * TS, xr, tabT + i * TS) + text(12, tabT + i * TS + 4, i + 1, 'sn'); s += '<rect class="tabg" x="34" y="' + (tabT + .6 * TS) + '" width="12" height="' + 3.8 * TS + '"/>'; ['T', 'A', 'B'].forEach(function (c, k) { s += text(40, tabT + (1.65 + k * 1.2) * TS, c, 'tabw'); }); }
      for (var c = 0; c <= n; c++) {
        var bx = head + c * barW, cls = b0 + c === ex.bars ? 'bl end' : 'bl';
        if (c) { if (tab) { if (staves.length) s += line(bx, yTop, bx, staves[0].bot, cls); s += line(bx, tabT, bx, tabB, cls); } else s += line(bx, yTop, bx, yBot, cls); }
        if (c < n) { s += text(bx + 5, 10, ex.firstBar + b0 + c, 'bn'); cells.push({ line: L, bar: b0 + c, l: bx * zoom, r: (bx + barW) * zoom }); }
      }
      // stretches where a staff is silent become rests
      staves.forEach(function (S) {
        for (var bb = b0; bb < b0 + n; bb++) {
          var t0 = bb * ex.bpb, end = t0 + ex.bpb, at = t0;
          ex.events.filter(function (e) { return S.notes(e).length && e.start < end - 1e-6 && e.start + e.dur > t0 + 1e-6; }).map(function (e) { return { start: e.start, dur: Math.max.apply(null, S.notes(e).map(function (n) { return n.dur; })) }; }).concat([{ start: end, dur: 0 }]).forEach(function (e) {
            while (e.start - at > .24) {
              var gap = e.start - at, r = gap >= 4 || gap === ex.bpb ? gap : gap >= 2 && (at - t0) % 1 === 0 ? 2 : gap >= 1 ? 1 : .5, whole = r === gap && at === t0 && gap === ex.bpb;
              if (whole) s += glyph('r1', head + (bb - b0 + .5) * barW, S.top + SP);
              else s += glyph(r === 2 ? 'r2' : r === 1 ? 'r4' : 'r8', xOf(at) - 4, S.top + 2 * SP);
              at += r;
            }
            at = Math.max(at, e.start + e.dur);
          });
        }
      });
      // two eighth notes inside one beat are joined by a beam
      var join = {};
      staves.forEach(function (S, si) {
        var vk = function (nt) { return poly ? (nt.low ? 'D' : 'U') : 'A'; }, lone = function (e, v) { var q = S.notes(e).filter(function (nt) { return vk(nt) === v; }); return q.length && q.every(function (nt) { return nt.dur === .5; }) && q.map(function (nt) { return spell(nt).step; }).sort(function (a, b) { return a - b; }); };
        ex.events.forEach(function (e, k) {
          if (e.start % 1 || e.start < b0 * ex.bpb || e.start >= (b0 + n) * ex.bpb) return;
          (poly ? ['U', 'D'] : ['A']).forEach(function (v) {
            var a = lone(e, v), j, z; for (j = k + 1; a && j < ex.events.length && ex.events[j].start < e.start + .5 - 1e-6; j++) if (S.notes(ex.events[j]).some(function (nt) { return vk(nt) === v; })) a = 0;
            z = a && j < ex.events.length && Math.abs(ex.events[j].start - e.start - .5) < 1e-6 && lone(ex.events[j], v); if (!z) return;
            var up = v === 'U' || v === 'A' && (a[0] + a[a.length - 1] + z[0] + z[z.length - 1]) / 4 < S.base + 4, m = up ? -1 : 1, W = 295 * K;
            var tip = function (q) { return S.bot - ((up ? q[q.length - 1] : q[0]) - S.base) * SP / 2 + m * 3.3 * SP; }, y1 = tip(a), y2 = tip(z), sl = Math.max(-SP * .8, Math.min(SP * .8, (y2 - y1) / 2));
            y1 = m * Math.max(m * y1, m * (y2 - sl)); y2 = y1 + sl; join[k + '|' + si + '|' + v] = [up, y1]; join[j + '|' + si + '|' + v] = [up, y2];
            var o = up ? W / 2 - .6 : .6 - W / 2, l = xOf(e.start) + o - .6, r = xOf(ex.events[j].start) + o + .6, t = -m * .5 * SP;
            s += '<path class="ink" d="M' + [l, y1, 'L' + r, y2, 'L' + r, y2 + t, 'L' + l, y1 + t].join(' ') + 'Z"/>';
          });
        });
      });
      var acc = staves.map(function () { return {}; }), curBar = -1;
      ex.events.forEach(function (e, idx) {
        var bar = Math.floor(e.start / ex.bpb + 1e-6); if (bar < b0 || bar >= b0 + n) return;
        if (bar !== curBar) { acc = staves.map(function () { return {}; }); curBar = bar; }
        var x = xOf(e.start), g = '';
        pos[idx] = { line: L, x: x };
        staves.forEach(function (S, si) {
          var mine = S.notes(e), groups = {}, yOf = function (st) { return S.bot - (st - S.base) * SP / 2; };
          if (!mine.length) return;
          mine.forEach(function (nt) { var sp = spell(nt); sp.m = nt.midi; var d = (poly ? (nt.low ? 'D' : 'U') : 'A') + nt.dur; (groups[d] = groups[d] || []).push(sp); });
          Object.keys(groups).forEach(function (d) {
            var gs = groups[d].sort(function (a, b) { return a.step - b.step; }), dur = +d.slice(1), base = dur >= 4 ? 4 : dur >= 2 ? 2 : dur >= 1 ? 1 : .5;
            var hd = base === 4 ? 'whole' : base === 2 ? 'half' : 'black', w = (base === 4 ? 422 : 295) * K, x0 = x - w / 2;
            gs.forEach(function (sp) {
              var yy = yOf(sp.step), l;
              for (l = S.base - 2; l >= sp.step; l -= 2) g += line(x0 - 4, yOf(l), x0 + w + 4, yOf(l));
              for (l = S.base + 10; l <= sp.step; l += 2) g += line(x0 - 4, yOf(l), x0 + w + 4, yOf(l));
              if ((acc[si][sp.step] || 0) !== sp.acc) { g += glyph(sp.acc > 0 ? 'sharp' : sp.acc < 0 ? 'flat' : 'nat', x0 - 12, yy); acc[si][sp.step] = sp.acc; }
              g += glyph(hd, x0, yy, 1, sp.m);
              if (dur / base > 1.4) g += '<circle class="ink" cx="' + (x0 + w + 5) + '" cy="' + ((sp.step - S.base) % 2 ? yy : yy - SP / 2) + '" r="1.7"/>';
            });
            if (base < 4) {
              var up = d[0] === 'U' || (d[0] === 'A' && (gs[0].step + gs[gs.length - 1].step) / 2 < S.base + 4);
              var ya = yOf(gs[0].step), yb = yOf(gs[gs.length - 1].step), sx = up ? x0 + w - .6 : x0 + .6, ye = up ? yb - 3.4 * SP : ya + 3.4 * SP;
              var jn = join[idx + '|' + si + '|' + d[0]]; if (jn) { up = jn[0]; sx = up ? x0 + w - .6 : x0 + .6; ye = jn[1]; }
              g += line(sx, up ? ya : yb, sx, ye, 'stem');
              if (base === .5 && !jn) g += glyph(up ? 'flagU' : 'flagD', sx, ye);
            }
          });
          if (!tab) {
            var lo = mine.slice().sort(function (a, b) { return a.midi - b.midi; }), f = lo.map(function (n) { return n.lh; }).filter(Boolean);
            if (f.length) g += text(x, S.finger, f.join(''), 'fg ' + (S.clef === 'bass' ? 'L' : 'R'));
            if (showNames) g += text(x, S.names, lo.map(function (n) { return noteShort(spell(n).name); }).join(lo.length > 1 ? ' ' : ''), 'nn');
          }
        });
        if (tab) {
          var rh = [], nm = [];
          e.notes.slice().sort(function (a, b) { return b.string - a.string; }).forEach(function (nt) {
            var ty = tabT + (nt.string - 1) * TS;
            g += '<circle class="tabbg" cx="' + x.toFixed(1) + '" cy="' + ty + '" r="7.5"/>' + text(x, ty + 4.5, nt.fret, 'fr');
            if (nt.rh) rh.push(nt.rh); nm.push(noteShort(spell(nt).name));
          });
          if (rh.length) g += text(x, tabB + 18, rh.join(''), 'rh');
          if (showNames) g += text(x, tabB + 36, nm.join(nm.length > 2 ? '' : ' '), 'nn');
        }
        s += '<g class="ev" data-i="' + idx + '"><rect class="hit" x="' + (x - 13).toFixed(1) + '" y="13" width="26" height="' + (h - 15) + '" rx="6"/>' + g + '</g>';
      });
      out += '<svg class="sys" width="' + Math.ceil((xr + 4) * zoom) + '" height="' + Math.ceil(h * zoom) + '" viewBox="0 0 ' + Math.ceil(xr + 4) + ' ' + h + '" role="img" aria-label="' + (opt.label || '') + '">' + s + '</svg>';
    }
    return { html: out, pos: pos, cells: cells };
  }

  // One note on a staff, for the note trainer
  function staffNote(n) {
    var sp = spell(n), c = CLEF[!n.string && n.midi < 60 ? 'bass' : 'treble'], y = function (s) { return 84 - (s - c.base) * 6; }, s = '', i;
    var g = function (name, x, yy) { return '<path class="ink" transform="translate(' + x + ' ' + yy + ') scale(.048 -.048)" d="' + G[name] + '"/>'; };
    for (i = 0; i < 5; i++) s += line(10, 84 - i * 12, 210, 84 - i * 12);
    s += g(c.glyph, 16, 84 - c.at * 12);
    for (i = c.base - 2; i >= sp.step; i -= 2) s += line(118, y(i), 150, y(i));
    for (i = c.base + 10; i <= sp.step; i += 2) s += line(118, y(i), 150, y(i));
    if (sp.acc) s += g(sp.acc > 0 ? 'sharp' : 'flat', 106, y(sp.step));
    var up = sp.step < c.base + 4, sx = up ? 140.4 : 127.6;
    s += g('black', 127, y(sp.step)) + line(sx, y(sp.step), sx, y(sp.step) + (up ? -42 : 42), 'stem');
    return '<svg class="onestaff" viewBox="0 0 220 165" role="img">' + s + '</svg>';
  }

  // ------------------------------------------------------------------ fretboard (string 1 on top, like tablature)
  function fretboard(dots, maxFret) {
    var F = Math.max(4, maxFret || 4), W = Math.max(F > 5 ? 400 : 330, Math.min(520, innerWidth - 60)), x0 = 58, fw = (W - x0 - 10) / F, y0 = 18, sh = 20, s = '';
    s += '<rect class="fbwood" x="' + x0 + '" y="' + (y0 - 8) + '" width="' + (F * fw) + '" height="' + (5 * sh + 16) + '" rx="3"/>';
    [3, 5, 7, 9].forEach(function (f) { if (f <= F) s += '<circle class="fbmark" cx="' + (x0 + (f - .5) * fw) + '" cy="' + (y0 + 2.5 * sh) + '" r="5"/>'; });
    for (var f = 0; f <= F; f++) { s += '<line class="' + (f ? 'fbfret' : 'fbnut') + '" x1="' + (x0 + f * fw) + '" x2="' + (x0 + f * fw) + '" y1="' + (y0 - 8) + '" y2="' + (y0 + 5 * sh + 8) + '"/>'; if (f) s += text(x0 + (f - .5) * fw, y0 + 5 * sh + 25, f, 'fbn'); }
    for (var i = 0; i < 6; i++) { s += '<line class="fbstr" style="stroke-width:' + (1 + i * .45) + '" x1="' + (x0 - 24) + '" x2="' + W + '" y1="' + (y0 + i * sh) + '" y2="' + (y0 + i * sh) + '"/>' + text(9, y0 + i * sh + 4, i + 1, 'fbn'); }
    dots.forEach(function (d) {
      var x = d.fret ? x0 + (d.fret - .28) * fw : x0 - 20, y = y0 + (d.string - 1) * sh;
      s += '<g class="fbdot ' + (d.cls || '') + (d.fret ? '' : ' open') + '">' + (String(d.label).length < 3 ? '<circle cx="' + x + '" cy="' + y + '" r="9.5"/>' : '<rect x="' + (x - 3 - d.label.length * 3.3) + '" y="' + (y - 9.5) + '" width="' + (6 + d.label.length * 6.6) + '" height="19" rx="9.5"/>') + text(x, y + 4.5, d.label, '') + '</g>';
    });
    return '<svg class="fb" viewBox="0 0 ' + W + ' ' + (y0 + 5 * sh + 32) + '" role="img" aria-label="' + Lang.two(['Fretboard', 'Cần đàn']) + '">' + s + '</svg>';
  }

  // ------------------------------------------------------------------ keyboard
  var BLACK = { 1: 1, 3: 1, 6: 1, 8: 1, 10: 1 };
  // width: how wide it will be drawn, in pixels; a narrow keyboard gets longer keys, so that it can be read and touched
  // the drawn keyboard. With a width (the room there is) and a height (the most it may take) the keys keep the shape of real piano keys:
  // only the part of the piano that the piece needs, in the middle, and smaller when that part does not fit. A name on every white key
  // the keys that sound now, on a keyboard that is already drawn: only what changed is touched, so all 88 keys cost no more than a few
  function lamps(el, dots) {
    var by = {}; dots.forEach(function (d) { by[d.midi] = d; });
    el.querySelectorAll('.key').forEach(function (g) {
      var d = by[g.dataset.m], r = g.firstChild, c = r.classList[0] + (d ? ' on ' + (d.cls || '') : ''), was = g.querySelector('.kd'), k = g.querySelector('.kc'), l = d && d.label || '', cy = +g.dataset.c;
      if (r.getAttribute('class') !== c) { r.setAttribute('class', c); if (k) k.classList.toggle('lit', !!d); } if ((was ? was.textContent + was.classList[1] : '') === (l ? l + (d.cls || '') : '')) return;
      if (was) was.remove(); if (!l || !cy) return; var cx = +r.getAttribute('x') + r.getAttribute('width') / 2, z = +g.parentNode.dataset.z || 1; g.insertAdjacentHTML('beforeend', '<g class="kd ' + (d.cls || '') + '"' + (z > 1 ? ' transform="translate(' + cx + ' ' + cy + ') scale(' + z + ') translate(' + -cx + ' ' + -cy + ')"' : '') + '><circle cx="' + cx + '" cy="' + cy + '" r="8.5"/>' + text(cx, cy + 4.5, l, '') + '</g>');
    });
  }
  // the whole piano, A0 to C8. Where 88 keys would be too narrow to read (a phone held upright), all of them stand in a slim strip
  // above the larger keys of this piece, so that every key that is pressed still lights up
  function piano(range, width, height) {
    if (!height) return keyboard([], [21, 108], width, 0);
    if (width / 52 >= 12.5) return keyboard([], [21, 108], width, height);
    return keyboard([], [21, 108], width, 0) + keyboard([], range, width, height);
  }
  // the black keys of a piano do not stand in the middle between two white ones: how far each leans, in 24ths of a white key
  var LEAN = { 1: -1.9, 3: 1.9, 6: -2.2, 8: 0, 10: 2.2 }, boards = 0;
  function keyboard(dots, range, width, height) {
    var lo = Math.min(range[0], range[1] - 12), hi = Math.max(range[1], range[0] + 12), m, x = 0, w = '', b = '', cs = '';
    while (BLACK[lo % 12]) lo--; while (BLACK[hi % 12]) hi++;
    while (hi - lo < (width ? 23 : 16)) { hi++; if (BLACK[hi % 12]) hi++; if (width && hi - lo < 23) { lo--; if (BLACK[lo % 12]) lo--; } }
    // it begins at a C or an F and ends at an E or a B, where the groups of black keys begin and end
    if (width) { while (lo > 21 && lo % 12 !== 0 && lo % 12 !== 5) lo--; while (hi < 108 && hi % 12 !== 4 && hi % 12 !== 11) hi++; }
    function whites() { var n = 0; for (var k = lo; k <= hi; k++) if (!BLACK[k % 12]) n++; return n; }
    var n = whites(), slim = width && !height, kw = slim ? width / n : width ? Math.min(height / 5.4, width / n) : 24, px = width ? kw / 24 : 1, T = slim ? Math.min(118, 52 / px) : width ? Math.max(Math.min(84, height), Math.min(height, kw * 6.6)) / px : 106, KH = T * (width ? .6 : .625), f = width ? Math.max(9, Math.min(16, 24 * px * .5)) / px : 8, long = noteShort('G').length > 1; if (long) f = Math.min(f, 14);
    // drawn like a real keyboard seen from above: light keys with a front edge in a dark bed, dark keys with a raised face and a shadow, a strip of
    // felt behind them. The first shape of each key carries its color alone; light and shade lie over it, so they suit every color. u: one pixel
    var by = {}, u = width ? 1 / px : .58, id = 'kb' + (++boards), gap = slim ? .7 * u : 1.05 * u, lip = slim ? 1.4 * u : 3.4 * u, r3 = Math.min(3.2, slim ? 1.2 * u : 3 * u), sh = ''; dots.forEach(function (d) { by[d.midi] = d; });
    function v(n) { return +n.toFixed(2); }
    // a shape that hangs down from behind the felt, with round lower corners
    function tongue(x, w, y, h, r) { return 'M' + v(x) + ' ' + v(y) + 'h' + v(w) + 'v' + v(h - r) + 'a' + v(r) + ' ' + v(r) + ' 0 0 1 ' + v(-r) + ' ' + v(r) + 'h' + v(2 * r - w) + 'a' + v(r) + ' ' + v(r) + ' 0 0 1 ' + v(-r) + ' ' + v(-r) + 'z'; }
    for (m = lo; m <= hi; m++) {
      var d = by[m], blk = BLACK[m % 12], cx = blk ? x - 7.25 + LEAN[m % 12] : x + gap / 2, wd = blk ? 14.5 : 24 - gap, mid = cx + wd / 2, cl = (blk ? 'kb' : 'kw') + (d ? ' on ' + (d.cls || '') : ''), ht = blk ? KH : T, name = 'C D EF G A B'[m % 12];
      var low = T - f * .55 - (slim ? 0 : lip * .55), cy = slim ? 0 : blk ? ht - 17 : width ? low - f * 1.1 - 11 : ht - 16;
      var r = '<g class="key" data-c="' + cy.toFixed(1) + '" data-m="' + m + '"><rect class="' + cl + '" x="' + v(cx) + '" y="-9" width="' + v(wd) + '" height="' + v(ht + 10) + '" rx="' + v(blk ? Math.min(2.4, 2 * u) : r3) + '"/>';
      if (blk) { r += '<path class="kf" fill="url(#' + id + 'b)" d="' + tongue(cx + 1.9, wd - 3.8, -9, ht + 10 - (slim ? 9 : 6.5), 1.8) + '"/>'; sh += tongue(cx + .4, wd + (slim ? 1 : 2.4 * u), -9, ht + 10 + (slim ? 1 : 2.6 * u), 2.4); }
      else r += '<path class="ks" fill="url(#' + id + 'w)" d="' + tongue(cx, wd, -9, ht + 10, r3) + '"/><path class="kl" d="M' + v(cx) + ' ' + v(ht + 1 - lip) + 'h' + v(wd) + 'v' + v(lip - r3) + 'a' + v(r3) + ' ' + v(r3) + ' 0 0 1 ' + v(-r3) + ' ' + v(r3) + 'h' + v(2 * r3 - wd) + 'a' + v(r3) + ' ' + v(r3) + ' 0 0 1 ' + v(-r3) + ' ' + v(-r3) + 'z"/><path class="kp" d="M' + v(cx) + ' 0h' + v(1.7 * u) + 'v' + v(ht - r3 * .3) + 'h' + v(-1.7 * u) + 'zM' + v(cx + wd) + ' 0h' + v(-1.7 * u) + 'v' + v(ht - r3 * .3) + 'h' + v(1.7 * u) + 'z"/>';
      if (d && d.label) r += '<g class="kd ' + (d.cls || '') + '"><circle cx="' + v(mid) + '" cy="' + v(cy) + '" r="8.5"/>' + text(v(mid), v(cy + 4.5), d.label, '') + '</g>';
      if (slim) { if (name === 'C') cs += '<text class="kc c" x="' + (m === 108 ? cx + 23 : cx + 12) + '" y="' + (T - 5) + '" style="stroke-width:' + (2.6 / px).toFixed(1) + 'px;font-size:' + (9 / px).toFixed(1) + 'px' + (m === 108 ? ';text-anchor:end' : '') + '">' + noteShort('C') + (m / 12 - 1) + '</text>'; } else if (width ? !blk && (24 * px > (long ? 14.5 : 13) || name === 'C') : m === 60 && !d) r += '<text class="kc' + (m === 60 ? ' mid' : name === 'C' ? ' c' : '') + (d ? ' lit' : '') + '" x="' + v(mid) + '" y="' + v(low) + '" style="font-size:' + f.toFixed(1) + 'px">' + noteShort(name) + (name === 'C' && (!width || 24 * px > (long ? 30 : 17)) ? '<tspan class="oc">' + (m / 12 - 1) + '</tspan>' : '') + '</text>';
      r += '</g>'; if (blk) b += r; else { w += r; x += 24; }
    }
    function fade(k, l) { return '<linearGradient id="' + id + k + '" x1="0" y1="0" x2="0" y2="1">' + l.map(function (q) { return '<stop offset="' + q[0] + '" stop-color="' + q[1] + '" stop-opacity="' + q[2] + '"/>'; }).join('') + '</linearGradient>'; }
    var defs = '<defs>' + fade('w', [[0, '#1b2330', .13], [.3, '#1b2330', .035], [.62, '#1b2330', 0], [1, '#1b2330', .03]]) + fade('b', [[0, '#fff', .05], [.5, '#fff', .1], [.92, '#fff', .2], [1, '#fff', .34]]) + fade('t', [[0, '#000', .42], [1, '#000', 0]]) + '</defs>', felt = slim ? 1.2 * u : 2.4 * u;
    return '<svg class="kbd' + (width ? ' full' : '') + (slim ? ' slim" aria-hidden="true' : '') + '" data-z="' + (width && px < .9 ? Math.min(1.35, .9 / px).toFixed(2) : 1) + '" viewBox="-1 0 ' + (x + 2) + ' ' + (T + 3) + '"' + ' style="' + (width ? 'width:' + Math.floor(n * kw) + 'px' : 'max-width:' + Math.max(460, x * 1.7) + 'px') + '"' + ' role="img" aria-label="' + Lang.two(['Keyboard', 'Bàn phím']) + '">' + defs +
      '<rect class="kbed" x="-1" y="-9" width="' + (x + 2) + '" height="' + v(T + 11.6) + '" rx="' + v(r3 * 1.2) + '"/>' + w + '<path class="ksh" d="' + sh + '"/>' + b + '<g class="ktop"><rect x="-1" y="0" width="' + (x + 2) + '" height="' + v(slim ? 3 * u : 9 * u) + '" fill="url(#' + id + 't)"/><rect class="kfelt" x="-1" y="0" width="' + (x + 2) + '" height="' + v(felt) + '"/></g>' + cs + '</svg>';
  }

  // ------------------------------------------------------------------ sound
  var ctx, off, out, seen = null, micOn = false, bufs = {}, have = {}, RANGE = { guitar: [38, 84], piano: [33, 96] };
  function audio() {
    // iPhone and iPad: play even when the side switch is on silent
    try { if (navigator.audioSession) navigator.audioSession.type = micOn || window.Listen && Listen.on() ? 'play-and-record' : 'playback'; } catch (e) {}
    // an iPhone or iPad can leave the sound engine standing still after a call, another app or a locked screen: then it is made anew
    var w = performance.now(), dead = ctx && (ctx.state === 'closed' || ctx.state === 'running' && seen && w - seen[0] > 400 && ctx.currentTime === seen[1]);
    if (!ctx || dead) {
      if (ctx) try { ctx.close(); } catch (e) { /* closed already */ }
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      // about as loud as other music apps (-15 LUFS, measured on whole sheets); the limiter only holds back the strongest chords
      out = ctx.createGain(); out.gain.value = 1.5; var top = ctx.createDynamicsCompressor(), end = ctx.createGain();
      top.threshold.value = -6; top.knee.value = 6; top.ratio.value = 20; top.attack.value = .002; top.release.value = .2; end.gain.value = .9; out.connect(top); top.connect(end); end.connect(ctx.destination);
    }
    if (ctx.state !== 'running') ctx.resume().catch(function () {});
    seen = [w, ctx.currentTime]; return ctx;
  }
  // true once the sound clock moves; a clock that does not is replaced once
  function awake(again) {
    var c = ctx, a = c.currentTime, t0 = performance.now(); return new Promise(function (ok) {
      (function look() {
        if (c.state === 'running' && c.currentTime !== a) return ok(true); if (performance.now() - t0 < 700) return setTimeout(look, 25); if (again || c !== ctx) return ok(false);
        try { c.close(); } catch (e) { /* closed already */ } ctx = null; audio(); awake(true).then(ok);
      })();
    });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(function () {}); });
  function sample(set, midi) {
    var near = Math.max(RANGE[set][0], Math.min(RANGE[set][1], midi)), m = set + '/' + near;
    if (near !== midi) return sample(set, near).then(function (s) { return Object.assign({}, s, { r: Math.pow(2, (midi - near) / 12) }); });    // beyond the recorded keys: the nearest one, tuned
    if (!bufs[m]) bufs[m] = fetch('samples/' + m + '.mp3').then(function (r) { if (!r.ok) throw new Error('sample ' + m); return r.arrayBuffer(); })
      .then(function (a) { return new Promise(function (ok, no) { (ctx || (off = off || new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100))).decodeAudioData(a, ok, no); }); })
      .then(function (b) { var d = b.getChannelData(0), i = 0; while (i < d.length && Math.abs(d[i]) < .004) i++; return { b: b, r: 1, at: Math.max(0, i / b.sampleRate - .002), g: set === 'piano' ? even(d, i, b.sampleRate, near) : 1, up: set === 'piano' ? 1.75 : 1 }; })
      .then(function (s) { have[m] = s; return s; }).catch(function (e) { delete bufs[m]; throw e; });
    return bufs[m];
  }
  // the recorded keys differ in loudness by up to 10 dB: bring them to one smooth line, a little stronger in the bass, which small speakers and ears lose first
  function even(d, i, sr, m) { var e = 0, n = Math.min(d.length - i, sr * .5 | 0); for (var k = 0; k < n; k++) e += d[i + k] * d[i + k]; var db = 10 * Math.log10(e / n + 1e-9), want = -28 - (m - 33) * .17; return Math.max(.6, Math.min(3, Math.pow(10, (want - db) / 20))); }
  // get the sounds of a sheet ready while it is being looked at, a few at a time, without starting the sound engine; then the other keys
  function warm(ex, all) {
    var l = []; function put(m) { m = Math.max(RANGE[ex.sound][0], Math.min(RANGE[ex.sound][1], m)); if (l.indexOf(m) < 0) l.push(m); }
    ex.events.forEach(function (e) { e.notes.forEach(function (n) { put(n.midi); }); }); if (all) for (var k = 36; k <= RANGE[ex.sound][1]; k++) put(k);
    (function next() { if (l.length) Promise.all(l.splice(0, 4).map(function (m) { return sample(ex.sound, m).catch(function () { l = []; }); })).then(next); })();
  }
  function source(c, s) { var x = c.createBufferSource(); x.buffer = s.b; x.playbackRate.value = s.r; return x; }
  var live = [];
  // soft: the sound of a key that is pressed gently is not only quieter but also darker
  function pluck(s, when, dur, vol, soft) {
    if (!s || !s.b) return;                              // still on its way (only when this run began silent)
    var src = source(ctx, s), g = ctx.createGain(); if (soft && soft < 80 && ctx.createBiquadFilter) { var low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 2200 * Math.pow(2, (Math.max(36, soft) - 36) / 44 * 2.9); src.connect(low); low.connect(g); } else src.connect(g); g.connect(out);
    var v = 2 * s.g * s.up * (vol || 1), end = when + Math.min(dur, 2.8);
    g.gain.setValueAtTime(v, when); g.gain.setValueAtTime(v, end); g.gain.exponentialRampToValueAtTime(.001, end + .15);
    src.start(when, s.at); src.stop(end + .2); live.push(src); src.onended = function () { live = live.filter(function (x) { return x !== src; }); };
  }
  function click(when, strong) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = strong ? 1500 : 1000; o.connect(g); g.connect(out);
    g.gain.setValueAtTime(strong ? .5 : .32, when); g.gain.exponentialRampToValueAtTime(.001, when + .05); o.start(when); o.stop(when + .06); live.push(o);
  }
  function hush() { live.forEach(function (s) { try { s.stop(); } catch (e) {} }); live = []; }
  function playNote(set, m, d) { audio(); return sample(set, m).then(function (s) { pluck(s, ctx.currentTime + .02, d || 2.5); }); }
  // a key that is still on its way: the nearest one that is here, tuned
  function near(set, m) {
    if (!have[set + '/' + Math.max(RANGE[set][0], Math.min(RANGE[set][1], m))]) for (var d = 1; d < 13; d++) { var h = have[set + '/' + (m - d)], k = h ? -d : d; h = h || have[set + '/' + (m + d)]; if (h) return Promise.resolve(Object.assign({}, h, { r: Math.pow(2, -k / 12) })); }
    return sample(set, m);
  }
  // one key of a digital piano, sounding into "to" until it is let go
  function voice(set, m, vel, to) {
    var off = false, src, g; sample(set, m).catch(function () {}); near(set, m).then(function (s) { if (off) return; src = source(ctx, s); g = ctx.createGain(); g.gain.value = s.g * (.4 + 2.2 * vel * vel); src.connect(g); g.connect(to); src.start(0, s.at); }).catch(function () {});
    return { stop: function () { off = true; if (!src) return; var n = ctx.currentTime; g.gain.setTargetAtTime(0, n, .06); try { src.stop(n + .5); } catch (e) {} src = null; } };
  }
  function chime() { audio(); [76, 80, 83].forEach(function (m, i) { sample('piano', m).then(function (s) { pluck(s, ctx.currentTime + .05 + i * .13, 1.2, .8); }); }); }

  // Backing chords by name: bass first, then the chord. "DG" is two beats of each.
  var CHORDS = { G: [43, 50, 55, 59], D: [50, 57, 62, 66], C: [48, 52, 55, 60], A: [45, 52, 57, 61], E: [40, 47, 52, 56], F: [41, 48, 53, 57], Am: [45, 52, 57, 60], Em: [40, 47, 52, 55], Dm: [50, 57, 62, 65] };
  function backing(ex) {
    if (ex.back) return ex.back;
    var r = [];
    (ex.chords || []).forEach(function (name, bar) {
      var parts = CHORDS[name] ? [name] : (name.match(/[A-G][#b]?m?/g) || []), len = ex.bpb / (parts.length || 1);
      parts.forEach(function (p, i) { (CHORDS[p] || []).forEach(function (m, k) { for (var b = k ? 1 : 0; b < (k ? len : 1); b++) r.push({ at: bar * ex.bpb + i * len + b, midi: m, dur: k ? 1 : len }); }); });
    });
    return r;
  }
  // ---- the sustain pedal. Printed marks win (ex.peds). Without any, the app's own choice: down with the harmony of the left hand,
  // up and down again at each bar and whenever the harmony changes, and none under scales or fast runs. Spans of [down, up] in beats.
  var CH = [[0, 4, 7], [0, 3, 7], [0, 4, 7, 10], [0, 3, 7, 10], [0, 4, 7, 11], [0, 3, 6, 9], [0, 3, 6, 10], [0, 5, 7], [0, 2, 7]];
  function chordal(pc) { if (pc.length < 2) return true; for (var r = 0; r < 12; r++) for (var k = 0; k < CH.length; k++) if (pc.every(function (p) { return CH[k].indexOf((p - r + 12) % 12) >= 0; })) return true; return false; }
  function pedal(ex) {
    if (ex.peds && ex.peds.length) return ex.peds; if (ex.auto) return ex.auto;
    var u = ex.unit === .5 && ex.bpb % 1.5 === 0 ? 1.5 : 1, r = [], all = [];
    ex.events.forEach(function (e) { e.notes.forEach(function (n) { all.push({ at: e.start, m: n.midi, d: n.dur, low: n.hand === 'L' || n.midi < 55 }); }); });
    for (var b = 0; b < ex.bars; b++) {
      var a = ex.barAt[b], z = ex.barAt[b + 1], bar = all.filter(function (n) { return n.at >= a - 1e-6 && n.at < z - 1e-6; }), low = bar.filter(function (n) { return n.low; }), step = 0, moves = 0;
      for (var q = 1; q < low.length; q++) if (low[q].at > low[q - 1].at) { moves++; if (Math.abs(low[q].m - low[q - 1].m) <= 2 && low[q].m !== low[q - 1].m) step++; }
      if (!low.length || z - a < .3 || step > moves / 3) continue;
      var pc = [], s = a, on = [];
      for (var t = a; t < z - 1e-6; t += u) {
        var now = []; low.forEach(function (n) { if (n.at >= t - 1e-6 && n.at < t + u - 1e-6 && now.indexOf(n.m % 12) < 0) now.push(n.m % 12); });
        var both = pc.concat(now.filter(function (p) { return pc.indexOf(p) < 0; }));
        if (t > a && now.length && !chordal(both)) { on.push([s, t]); s = t; pc = now; } else pc = both;
      }
      on.push([s, z]); on.forEach(function (x) { if (!bar.some(function (n) { return n.at < x[1] && n.low && n.at >= x[0] - 1e-6; })) return; var top = bar.filter(function (n) { return !n.low && n.at >= x[0] - 1e-6 && n.at < x[1] - 1e-6; }); var hues = []; top.concat(low.filter(function (n) { return n.at >= x[0] - 1e-6 && n.at < x[1] - 1e-6; })).forEach(function (n) { if (hues.indexOf(n.m % 12) < 0) hues.push(n.m % 12); }); if (top.length / Math.max(1, (x[1] - x[0])) < 3.5 || chordal(hues)) r.push(x); });
    }
    return ex.auto = r;
  }
  /* Player. A run is: count-in beats, then passes over the chosen bars. opts are read live, so tempo and
     click can change while it plays. */
  function Player(ex, opts, cb) {
    var timer, raf, run = null, self = this;
    this.playing = false;
    // notes for the connected piano follow the page's own clock, so they never depend on the sound of this device
    function clock() { return run && run.piano ? performance.now() / 1000 : ctx.currentTime; }
    function T(g) { return run.t0 + (g - run.g0) * 60 / run.bpm; }
    function now() { return run.g0 + (clock() - run.t0) * run.bpm / 60; }
    function rebase(g, bpm) { run.t0 = T(g); run.g0 = g; run.bpm = bpm; }
    this.setTempo = function () { if (run && self.playing) rebase(now() + .15 * run.bpm / 60 > run.next ? run.next : now(), ex.bpm * opts.speed); };
    this.start = function () {
      if (self.playing) return Promise.resolve();
      audio(); self.playing = true; var token = run = {};
      var need = {}; var piano = token.piano = opts.piano, back = piano ? [] : backing(ex);
      if (!piano) { ex.events.forEach(function (e) { e.notes.forEach(function (n) { need[n.midi] = 1; }); }); back.forEach(function (b) { need[b.midi] = 1; }); }
      function ms(at) { return at * 1000; }
      // a silent run (the count before a recording) does not wait for the sounds
      var got = Promise.all(Object.keys(need).map(function (m) { return sample(ex.sound, +m).then(function (s) { need[m] = s; }); })), slow = setTimeout(function () { if (cb.slow && run === token) cb.slow(true); }, 300);
      if (opts.sound === 'none') { got.catch(function () {}); got = Promise.resolve(); }
      return got.then(function () { return piano || awake(); }).then(function (ok) {
        clearTimeout(slow); if (cb.slow && run === token) cb.slow(false);
        if (!self.playing || run !== token) return;
        if (!ok) throw new Error('no sound clock');
        var segs = path(ex, opts.from, opts.to, opts.reps !== false, opts.start), len = segs.len, lead = 0; if (len < .01) return self.stop();
        // expression: loudness always follows the sheet; the speed breathes only when nobody plays along (no click, no slow practice, no second player, no count)
        var feel = opts.feel !== false && window.Feel ? Feel.plan(ex) : null, free = feel && ex.osmd && !opts.click && !opts.trainer && opts.speed > .94 && opts.sound === 'all' && !opts.steady ? Feel.warp(ex, segs, len, !opts.loop) : null;
        var W = free ? free.to : function (x) { return x; }, back2 = free ? free.back : W, len0 = len; if (free) len = free.len;
        // a moment of the sheet, in every stretch that contains it, on the clock of this run
        function each(beat, f) { segs.forEach(function (s) { var a = ex.barAt[s.a]; if (beat >= a - 1e-6 && beat < ex.barAt[s.b + 1] - 1e-6) f(beat - a + s.at, s); }); }
        if (opts.start != null) { var got1 = false; each(opts.start, function (at) { if (!got1) { got1 = true; lead = W(Math.min(len0 - .1, at)); } }); }
        var unit = ex.unit, ci = opts.now ? 0 : ex.count || ex.bpb, clicks = [];
        for (var c = 0; c < ci - 1e-6; c += unit) clicks.push({ at: c - ci, strong: c === 0 });
        segs.forEach(function (s) { for (var b = s.a; b <= s.b; b++) for (c = 0; ex.barAt[b] + c < ex.barAt[b + 1] - 1e-6; c += unit) clicks.push({ at: W(ex.barAt[b] + c - ex.barAt[s.a] + s.at), strong: c === 0, bar: 1 }); });
        opts.now = false; var peds = []; if (opts.pedal) segs.forEach(function (s) { var a = ex.barAt[s.a], z = ex.barAt[s.b + 1]; pedal(ex).forEach(function (x) { var p = Math.max(a, x[0]), q = Math.min(z, x[1]); if (q - p > .05) peds.push([W(p - a + s.at), W(q - a + s.at)]); }); });
        function held(at) { for (var k = 0; k < peds.length; k++) if (at >= peds[k][0] - 1e-6 && at < peds[k][1] - .02) return peds[k][1]; return at; }
        run = { piano: piano }; run.t0 = clock() + .12; Object.assign(run, { g0: 0, bpm: ex.bpm * opts.speed, next: 0, pass: 0 });
        var evs = passOf(ex, segs, opts.start), chords = []; back.forEach(function (b) { each(b.at, function (at) { chords.push({ at: at, midi: b.midi, dur: b.dur }); }); });
        evs.forEach(function (o) { var at = o.at; o.at = W(at); o.notes = o.e.notes.map(function (n) { var x = feel && feel.v(o.e.start, n.midi); return { midi: n.midi, hand: n.hand, w: W(at + n.dur) - o.at, v: x ? x.v : 0, l: x ? x.l : 0, dry: x && x.dry, late: free && x ? x.late : 0 }; }); });
        var passes = opts.loop ? Infinity : 1, total = ci + passes * len - lead; run.t0 = clock() + .12;
        var tick = function () {
          var horizon = now() + .25 * run.bpm / 60, step = .25;
          while (run.next < horizon && run.next < total) {
            var g = run.next, rel = g - ci, inPass = rel < 0 ? rel : rel + lead - Math.floor((rel + lead) / len + 1e-9) * len;
            var w = Math.min(step, rel < 0 ? -rel : len - inPass); if (w < 1e-6) w = step;
            if (rel > 1e-6 && inPass < 1e-6) { run.pass++; if (opts.trainer && opts.speed < 1) { opts.speed = Math.min(1, Math.round((opts.speed + .05) * 100) / 100); rebase(g, ex.bpm * opts.speed); cb.speed && cb.speed(opts.speed); } }
clicks.forEach(function (k) { if (k.at >= inPass - 1e-6 && k.at < inPass + w - 1e-6 && (!k.bar || opts.click) && (rel < 0) === !k.bar) click(T(g + k.at - inPass) + (piano ? ctx.currentTime - clock() : 0), k.strong); });
            // the foot follows the hand: up on the beat, down again a moment later, so that the new harmony is clean
            if (piano && rel >= 0) peds.forEach(function (p) {
              if (p[0] >= inPass - 1e-6 && p[0] < inPass + w - 1e-6 || rel < 1e-6 && p[0] < inPass && p[1] > inPass + .1) { var d0 = ms(T(g + Math.max(0, p[0] - inPass))); Out.pedal(true, d0 + 70); }
              if (p[1] > inPass + 1e-6 && p[1] <= inPass + w + 1e-6) Out.pedal(false, ms(T(g + p[1] - inPass)) - 5);
            });
            if (rel >= 0 && opts.sound !== 'none') {
              if (opts.sound !== 'backing') evs.forEach(function (o) {
                if (o.at >= inPass - 1e-6 && o.at < inPass + w - 1e-6 && !(o.once && run.pass)) o.notes.forEach(function (n) {
                  if (opts.hand && (n.hand === 'L' ? 'L' : 'R') !== opts.hand) return; var one = 60000 / run.bpm, v = n.v || (n.hand === 'L' ? 62 : 67) - (o.notes.length > 3 ? 4 : 0);
                  // a key goes up a little before its written end, never more than a twelfth of a second; in a slur only just before the next one
                  if (piano) return Out.note(n.midi, ms(T(g + o.at - inPass)) + n.late, Math.max(n.dry ? 70 : 0, n.dry ? n.w * n.l * one : n.w * one - Math.min(n.w * one * (1 - (n.l || .95)), 80) - 10), v);
                  var d = ex.ring ? Math.max(n.w, ex.bpb - (o.e.start % ex.bpb)) : n.dry ? n.w * n.l : n.w; if (peds.length) d = Math.max(d, held(o.at + d - .02) - o.at); pluck(need[n.midi], T(g + o.at - inPass) + n.late / 1000, d * 60 / run.bpm + (n.dry ? .03 : .1), feel ? Math.pow(v / 70, 1.45) * (o.notes.length > 3 ? .72 : .85) : o.notes.length > 1 ? .75 : 1, feel && v);
                });
              });
              chords.forEach(function (b) { var at = b.at; if (at >= inPass - 1e-6 && at < inPass + w - 1e-6) pluck(need[b.midi], T(g + at - inPass), b.dur * 60 / run.bpm, .4); });
            }
            run.next += w;
          }
          if (now() > total + .2) self.stop(true);
        };
        tick(); timer = setInterval(tick, 60);
        var paint = function () {
          if (!self.playing) return;
          // the screen needs about 25 ms to show a change, and the notes for a real piano leave a little early: the lights start that much
          // sooner, and later when the sound itself comes late (Bluetooth headphones)
          var g = now() + (piano ? .045 : Math.max(-.4, .025 - (ctx.outputLatency || .025))) * run.bpm / 60, rel = g - ci;
          if (rel < 0) cb.count && cb.count(Math.max(1, Math.min(Math.round(ci / unit), Math.ceil(-rel / unit - 1e-6))));
          else { var p = back2((rel + lead) % len), seg = segs.filter(function (s) { return p >= s.at - 1e-6; }).pop() || segs[0]; cb.at && cb.at(rel < total - ci ? ex.barAt[seg.a] + p - seg.at : null, seg); }
          raf = requestAnimationFrame(paint);
        };
        paint();
      }).catch(function (e) { clearTimeout(slow); self.stop(); cb.error && cb.error(e); });
    };
    this.stop = function (ended) { if (!self.playing) return; self.playing = false; clearInterval(timer); cancelAnimationFrame(raf); if (!ended) hush(); if (opts.piano) { opts.piano = false; Out.stop(); } cb.stop && cb.stop(!!ended); };
  }

  function Metronome(get, beat) {
    var id, nextT, n;
    this.on = false; var self = this;
    this.toggle = function () {
      if (self.on) { self.on = false; clearInterval(id); return; }
      audio(); self.on = true; nextT = ctx.currentTime + .08; n = 0;
      id = setInterval(function () { while (nextT < ctx.currentTime + .15) { var o = get(), k = n % o.beats; click(nextT, k === 0); setTimeout(function (k) { if (self.on) beat(k); }, Math.max(0, (nextT - ctx.currentTime) * 1000), k); nextT += 60 / o.bpm; n++; } }, 30);
    };
    this.stop = function () { if (self.on) self.toggle(); };
  }

  // ------------------------------------------------------------------ microphone: pitch by the YIN method
  function yin(d, sr) {
    var W = 1024, maxLag = Math.min(Math.floor(sr / 70), d.length - W), minLag = Math.floor(sr / 1000), sum = 0, i, tau, y = new Float32Array(maxLag + 1); y[0] = 1;
    for (tau = 1; tau <= maxLag; tau++) { var s = 0; for (i = 0; i < W; i++) { var q = d[i] - d[i + tau]; s += q * q; } sum += s; y[tau] = sum ? s * tau / sum : 1; }
    for (tau = minLag; tau < maxLag; tau++) if (y[tau] < .15) { while (tau + 1 < maxLag && y[tau + 1] < y[tau]) tau++; var a = y[tau - 1], b = y[tau], c = y[tau + 1], den = a + c - 2 * b; return sr / (tau + (den ? (a - c) / (2 * den) : 0)); }
    return 0;
  }
  // Is this an instrument? The partials of a plucked or struck string stay on their pitch and fade, or go on when it is struck again; those of a voice glide, and a click, a knock or
  // noise has none that last. A frame says yes when a third of its energy or more lies in partials that have been steady for a quarter of a second,
  // and playing is reported (true) once three frames within two and a half seconds say yes. A tone that never fades, like the hum of a lamp,
  // and the echo of this app's metronome (1000 and 1500 Hz) are left out
  function Ear() {
    var N = 4096, H = N / 2, re = new Float32Array(N), im = new Float32Array(N), pw, win = new Float32Array(N), co = new Float32Array(H), si = new Float32Array(H), rev = new Uint16Array(N), i, b, lines = [], yes = [], ring = new Float32Array(N), full = 0, since = 0;
    for (i = 0; i < N; i++) { win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); for (b = 0; b < 12; b++) if (i >> b & 1) rev[i] |= 1 << 11 - b; }
    for (i = 0; i < H; i++) { co[i] = Math.cos(2 * Math.PI * i / N); si[i] = -Math.sin(2 * Math.PI * i / N); }
    function fft() {
      for (var s = 2; s <= N; s *= 2) for (var h = s / 2, st = N / s, a = 0; a < N; a += s) for (var j = 0, k = 0; j < h; j++, k += st) { var p = a + j, q = p + h, x = re[q] * co[k] - im[q] * si[k], y = re[q] * si[k] + im[q] * co[k]; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; }
    }
    // d: the last 4096 samples, sr: samples in a second, at: the time of their end in ms. Music.Ear.last tells what it heard, for tests on a real device
    function frame(d, sr, at) {
      var e = 0, k; for (k = 0; k < N; k++) { re[rev[k]] = d[k] * win[k]; im[rev[k]] = 0; e += d[k] * d[k]; } e = Math.sqrt(e / N); Ear.last = { level: e, share: 0, playing: false }; if (e < .0002) { lines = []; return false; } fft();
      var lo = Math.floor(75 * N / sr), hi = Math.ceil(2600 * N / sr), max = 0, sum = 0, tops = [], next = [], firm = 0; pw = pw || new Float32Array(H + 1);
      for (k = lo - 1; k <= hi + 1; k++) { pw[k] = re[k] * re[k] + im[k] * im[k]; if (k >= lo && k <= hi) { sum += pw[k]; max = Math.max(max, pw[k]); } }
      for (k = lo; k <= hi; k++) if (pw[k] > pw[k - 1] && pw[k] >= pw[k + 1] && pw[k] > max * .003) { var x = Math.log(pw[k - 1] + 1e-20), y = Math.log(pw[k]), z = Math.log(pw[k + 1] + 1e-20); tops.push({ f: (k + .5 * (x - z) / (x - 2 * y + z)) * sr / N, e: pw[k - 1] + pw[k] + pw[k + 1] }); }
      tops.sort(function (a, b) { return b.e - a.e; }); tops.length = Math.min(tops.length, 14); lines.sort(function (a, b) { return b.e - a.e; });
      lines.forEach(function (l) {
        var t = null, off = Math.max(4, l.f * .012); tops.forEach(function (q) { if (!q.used && Math.abs(q.f - l.f) < off) { off = Math.abs(q.f - l.f); t = q; } });
        if (!t) { if (!l.gone) { l.gone = true; next.push(l); } return; } t.used = true; l.gone = false; l.f = t.f; l.e = t.e; l.h.push([at, t.f, t.e]); while (l.h[0][0] < at - 600) l.h.shift(); if (at - l.at > 1000 && !l.e1) l.e1 = t.e; next.push(l);
      });
      tops.forEach(function (q) { if (!q.used) next.push({ f: q.f, e: q.e, at: at, h: [[at, q.f, q.e]] }); }); lines = next;
      lines.forEach(function (l) {
        if (l.gone || at - l.at < 215) return; if (at - l.at > 5000 && l.e1 && l.e > .6 * l.e1 || Math.abs(l.f - 1000) < 5 || Math.abs(l.f - 1500) < 6) { sum -= l.e; return; }
        var h = l.h.filter(function (q) { return q[0] >= at - 265; }), a = Infinity, z = 0, was = l.h.filter(function (q) { return q[0] >= at - 135; })[0]; h.forEach(function (q) { a = Math.min(a, q[1]); z = Math.max(z, q[1]); });
        if (z - a <= Math.max(2.5, l.f * .008) && (l.e <= was[2] * 1.15 || at - l.at > 600 && l.h.every(function (q) { return Math.abs(q[1] - l.f) <= Math.max(2.5, l.f * .006); }))) firm += l.e;
      });
      Ear.last.share = sum > 0 ? firm / sum : 0; if (Ear.last.share < .33) return false; yes.push(at); while (yes[0] < at - 2500) yes.shift(); return Ear.last.playing = yes.length > 2;
    }
    this.frame = frame;
    // sound in blocks of any length; "at" is the time of the last sample. Tells the time of the last playing in it, or 0
    this.push = function (b, sr, at) {
      var got = 0, k = 0; while (k < b.length) { var n = Math.min(b.length - k, H - since); ring.copyWithin(0, n); ring.set(b.subarray(k, k + n), N - n); k += n; since += n; full = Math.min(N, full + n); if (since === H) { since = 0; var end = at - (b.length - k) / sr * 1000; if (full === N && frame(ring, sr, end)) got = end; } } return got;
    };
  }
  function Mic(onFrame) {
    var stream, node, an, raf, d, ear = new Ear(), self = this; this.on = false;
    // given: a stream that is being recorded already; it is only listened to
    var lent = false; this.start = function (given) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('unsupported'));
      self.want = true; micOn = true; audio();
      lent = !!given; return (given ? Promise.resolve(given) : window.MicPick.stream()).then(function (s) {
        if (!self.want) { if (!lent) s.getTracks().forEach(function (t) { t.stop(); }); return; }
        audio(); stream = s; node = ctx.createMediaStreamSource(s); an = ctx.createAnalyser(); an.fftSize = 4096; node.connect(an); d = new Float32Array(an.fftSize); self.on = true;
        var f = function () {
          if (!self.on) return;
          an.getFloatTimeDomainData(d); var tail = d.subarray(d.length - 2048), e = 0, r = 0, i;
          for (i = d.length - 1024; i < d.length; i++) r += d[i] * d[i]; r = Math.sqrt(r / 1024);
          e = r > .004 ? yin(d.subarray(d.length - 2048), ctx.sampleRate) : 0;
          // whatever the microphone is open for, a tuner, a recording or waiting for the right note: playing that is heard is practice time
          var now = performance.now(); if (ear.frame(d, ctx.sampleRate, now) && !Listen.hears() && !Listen.noisy()) Real.touch(now, true);
          onFrame(e, r); raf = setTimeout(f, 33);
        }; f();
      });
    };
    this.stop = function () { self.want = false; self.on = false; if (node) node.disconnect(); node = null; if (!lent) micOn = false; clearTimeout(raf); if (stream && !lent) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; };
  }

  window.Music = { no: no, out: function () { audio(); return out; }, between: between, warm: warm, pluck: pluck, soundAt: soundAt, passOf: passOf, sounding: function () { return live.some(function (s) { return !!s.buffer; }); }, barOf: barOf, setMic: function (v) { micOn = v; if (ctx) audio(); }, OPEN: OPEN, SOLFA: SOLFA, midiOf: midiOf, nameOf: nameOf, spell: spell, normalize: normalize, score: score, staffNote: staffNote, fretboard: fretboard, keyboard: keyboard, piano: piano, lamps: lamps, late: function () { return ctx ? Math.round((ctx.outputLatency || 0) * 1000) : 0; }, playNote: playNote, voice: voice, source: source, pedal: pedal, path: path, order: order, ready: function (set, m) { audio(); return sample(set, m); }, chime: chime, audio: audio, awake: awake, Player: Player, Metronome: Metronome, Ear: Ear, Mic: Mic };
})();
