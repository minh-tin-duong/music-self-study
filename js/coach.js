/* The teaching part: turns a grade into plain words, picks a short exercise for the weakest spot, and says whether to
   repeat, slow down or move on. It only knows what the grader heard, so it says "heard", never "you did". */
(function () {
  'use strict';
  function lab(n) { return noteLabel(n).replace(' ', '\u00a0'); }              // both names of a note stay on one line
  function sp(n) { return Music.spell(n).name; }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  function join(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(S.lang === 'zh' ? '、' : ', ') + ' ' + t('and') + ' ' + a[a.length - 1]; }
  // where to find a note on a fretted instrument
  function place(n) { return n.string == null ? '' : Lang.mark(' (') + t(n.fret ? 'cAt' : 'cOpen', { s: n.string, f: n.fret }) + (n.fret && n.lh ? Lang.mark(', ') + t('cFinger', { n: n.lh }) : '') + Lang.mark(')'); }
  function evs(ex, a, b) { return ex.events.map(function (e, i) { return { e: e, i: i, bar: Music.barOf(ex, e.start) }; }).filter(function (x) { return x.bar >= a && x.bar <= b; }); }
  function barName(ex, a, b) { var g = Music.between(ex, a, b); return !g[1] ? t('cBar0') : g[0] === g[1] ? t('cBar', { n: g[0] }) : t('cBars', { a: g[0], b: g[1] }); }
  // how the printed numbers differ from counting the bars: [[from this bar on, by so much], ...]; kept with a grade, because the sheet isn't at hand later
  function shift(ex) { var l = [], d = 0; for (var k = 0; k < ex.bars; k++) { var x = Music.no(ex, k) - k - ex.firstBar; if (x !== d) l.push([k + ex.firstBar, d = x]); } return l.length ? l : undefined; }
  function printed(s, n) { return n + (s && s.nb || []).reduce(function (d, x) { return x[0] <= n ? x[1] : d; }, 0); }

  // what went wrong in one bar, at most three sentences
  function barText(r, ex, bar) {
    var out = [], miss = [], swap = [], stop = null, late = [], early = [];
    evs(ex, bar, bar).forEach(function (x) {
      (r.lost[x.i] || []).forEach(function (m) { var n = x.e.notes.filter(function (z) { return z.midi === m.midi; })[0]; if (!n) return; if (m.as === m.midi) (m.by > 0 ? late : early).push(n); else if (m.as != null) swap.push([n, m.as]); else miss.push(n); });
      var g = r.gap[x.i], h = (r.state.heads || {})[x.i] || {}; if (g == null) return; var l0 = x.e.notes.filter(function (n) { return h[n.midi] === 'late'; }); if (!l0.length) return;
      if (g > .7 && !stop) stop = l0[l0.length - 1]; else (g > 0 ? late : early).push.apply(g > 0 ? late : early, l0);
    });
    if (swap.length > 2) out.push(t('cMoreS', { n: swap.length - 2 })); swap.slice(0, 2).reverse().forEach(function (s) { out.unshift(t(r.exact ? 'cSwapX' : 'cSwap', { a: lab(Music.nameOf(s[1]).replace('#', '♯')), b: '<b>' + lab(sp(s[0])) + '</b>' + place(s[0]) })); });
    // from the keys of a piano it is certain which notes are missing, and in which hand
    var both = r.exact && !r.hand && ex.events.some(function (e) { return e.notes.some(function (n) { return n.hand === 'L'; }); }); if (r.exact && miss.length) { ['R', 'L'].forEach(function (h) { var m = both ? miss.filter(function (n) { return (n.hand === 'L') === (h === 'L'); }) : h === 'R' ? miss : [], l = uniq(m.map(function (n) { return '<b>' + lab(sp(n)) + '</b>'; })); if (l.length) out.push(((both ? t(h === 'L' ? 'dL' : 'dR') + Lang.mark(': ') : '') + t(l.length > 1 ? 'cGoneN' : 'cGone1', { n: join(l.slice(0, 4)) })).replace(/^[a-zà-ỹ]/, function (c) { return c.toUpperCase(); })); }); }
    else if (miss.length) { var l = uniq(miss.map(function (n) { return '<b>' + lab(sp(n)) + '</b>' + (miss.length < 3 ? place(n) : ''); })); out.push(t(l.length > 1 ? 'cMissN' : 'cMiss1', { n: join(l.slice(0, 4)) })); }
    if (stop) out.push(t('cStop', { n: '<b>' + lab(sp(stop)) + '</b>' }));
    else if (late.length) out.push(many('cLate', late)); if (early.length) out.push(many('cEarly', early));
    return { html: out.slice(0, 4).join(Lang.mark(' ')), kind: swap.length + miss.length > (stop ? 2 : late.length + early.length) ? 'notes' : stop ? 'stop' : late.length + early.length ? 'time' : 'notes' };
  }

  function many(k, l) { l = uniq(l.map(function (n) { return '<b>' + lab(sp(n)) + '</b>'; })); return t(k + (l.length > 1 ? 'N' : ''), { n: join(l.slice(0, 4)) }); }
  // every mistake of a grade, one line for each place, under the same words and with the same numbers as in the bar beside the sheet. r.errs has them note by note
  function errors(r, ex, inst) {
    var two = !r.hand && inst.view === 'keyboard' && ['L', 'R'].every(function (h) { return ex.events.some(function (e) { return e.notes.some(function (n) { return (n.hand === 'L' ? 'L' : 'R') === h; }); }); });
    function key(m) { return '<b>' + lab(Music.nameOf(m).replace('#', '♯')) + '</b>'; }
    function own(e, m) { var l = ex.events[e.i] ? ex.events[e.i].notes.filter(function (n) { return n.midi === m; }) : []; return l.filter(function (n) { return (n.hand === 'L') === (e.h === 'L'); })[0] || l[0]; }
    function name(e, m) { var n = own(e, m); return n ? '<b>' + lab(sp(n)) + '</b>' + (inst.strings ? place(n) : '') : key(m); }
    function text(l) {
      var e = l[0], hs = [], by = {}; if (e.k === 'bad') return e.to == null ? t('erX', { a: key(e.midi) }) : (two && e.h ? hand(e.h) : '') + t('erFor', { a: key(e.midi), b: name(e, e.to) });
      l.forEach(function (x) { var h = two ? x.h : ''; if (!by[h]) { by[h] = []; hs.push(h); } by[h].push(name(x, x.midi)); });
      var add = []; if (e.by > .7) add.push(t('erStop')); if (e.rep) add.push(t('erRep')); if (l.length === 1 && e.as != null) add.push(t(r.exact ? 'erAs' : 'erAsM', { a: key(e.as) }));
      return hs.sort().reverse().map(function (h) { return '<span class="erp">' + (h ? hand(h) : '') + by[h].join(S.lang === 'zh' ? '、' : ', ') + '</span>'; }).join('\u00a0· ') + (add.length ? '<small class="muted">' + Lang.mark(' (') + add.join(Lang.mark(', ')) + Lang.mark(')') + '</small>' : '');
    }
    function hand(h) { return '<span class="erh">' + t(h === 'L' ? 'dL' : 'dR') + '</span> '; }
    function cut(k) {
      var l = (r.errs || []).filter(function (e) { return e.k === k; }), rows = []; if (!l.length) return '';
      // the notes of one chord, missed or out of time together, share a line
      l.forEach(function (e) { var z = rows[rows.length - 1], p = z && z[0]; if (p && k !== 'bad' && p.i === e.i && Math.abs(p.at - e.at) < .5 && p.rep === e.rep) z.push(e); else rows.push([e]); });
      var most = rows.length > 15 ? 12 : 15; // the rest behind a button, unless it is only a few
      return '<div class="ers"><h4 class="rvc ' + (k === 'miss' ? 'gone' : k === 'bad' ? 'bad' : 'off') + '"><b>' + l.length + '</b> ' + t(Coach.word(k, l.length, inst)) + '</h4><div class="erl">' + rows.map(function (x, q) { var b = Music.between(ex, Music.barOf(ex, ex.events[x[0].i].start), Music.barOf(ex, ex.events[x[0].i].start)); return '<button data-er="' + x[0].i + '"' + (q >= most ? ' hidden' : '') + '><b class="erb">' + (b[1] ? t('cBar1', { n: b[1] }) : t('pick0')) + '</b><span>' + text(x) + '</span></button>'; }).join('') + '</div>' + (rows.length > most ? '<button class="btn sm" data-era>' + t('erMore', { n: rows.length - most }) + '</button>' : '') + '</div>';
    }
    var h = ['late', 'early', 'miss', 'bad'].map(cut).join(''); return h ? '<div class="errs"><h3>' + t('erT') + '</h3><p class="small muted">' + t('erHint') + '</p>' + h + '</div>' : '';
  }

  // the bars to repair: the weakest one, with a neighbour if it is weak too, or if there are too few notes to judge
  function range(r, ex, a, b, kind, bar) {
    var w = r.weak.map(function (n) { return n - ex.firstBar; }), x = bar, y = x;
    if (kind === 'stop' && x > a) x--; else if (w.indexOf(x + 1) >= 0) y++; else if (w.indexOf(x - 1) >= 0) x--;
    function n() { return evs(ex, x, y).length; } if (n() < 4 && y < b) y++; if (n() < 4 && x > a) x--;
    return [x, y];
  }
  // no word of praise for the beat beside points that were lost for it
  function steady(r) { return r.timing >= 88 && !(r.cost && r.cost.rhythm >= .5) && !r.stops; }
  function listBars(ex, l) { var g = [], i; for (i = 0; i < l.length; i++) { var z = g[g.length - 1]; if (z && z[1] === l[i] - 1) z[1] = l[i]; else g.push([l[i], l[i]]); } return join(g.slice(0, 4).map(function (x) { var y = Music.between(ex, x[0] - ex.firstBar, x[1] - ex.firstBar); return y[0] === y[1] ? y[0] + '' : y[0] + '–' + y[1]; })); }

  window.Coach = {
    // what a saved grade is for when it isn't the whole piece: one hand, some bars
    part: function (s) { return !s || s.w || s.a == null ? '' : s.h && s.f ? t(s.h === 'L' ? 'hdL' : 'hdR') : (s.h ? t(s.h === 'L' ? 'hdL' : 'hdR') + ', ' : '') + (function () { var a = printed(s, s.a), b = printed(s, s.b); if (!a && s.b > s.a) a = printed(s, s.a + 1); return !a && !b ? t('gShort0') : t(a >= b ? 'gShort1' : 'gShort', { a: a, b: b }); })(); },
    // the grade in a few numbers, kept with the recording so that a day can be summed up later:
    // bars: [bar, right, notes, [not heard], [[heard, written]], "stop", "late" or "early"], the weakest six
    facts: function (r, ex, a, b, whole) {
      var l = Object.keys(r.bars).map(Number).filter(function (n) { return r.bars[n].ok < r.bars[n].n; }).sort(function (x, y) { return r.bars[x].ok / r.bars[x].n - r.bars[y].ok / r.bars[y].n || x - y; }).slice(0, 6);
      return { ok: r.right, n: r.total, tm: r.timing, bpm: r.bpm, tg: ex.bpm, a: ex.firstBar + a, b: ex.firstBar + b, nb: shift(ex), w: whole ? 1 : 0, h: r.hand || undefined, f: !a && b === ex.bars - 1 ? 1 : undefined, x: r.exact ? 1 : 0, q: Coach.quality(r, ex, a, b), dr: r.drift || 0, bars: l.map(function (n) {
        var miss = [], swap = [], gap = ''; evs(ex, n - ex.firstBar, n - ex.firstBar).forEach(function (x) { (r.lost[x.i] || []).forEach(function (m) { var w = x.e.notes.filter(function (z) { return z.midi === m.midi; })[0]; if (!w) return; if (m.as === m.midi) gap = gap || (m.by > 0 ? 'late' : 'early'); else if (m.as != null) swap.push([Music.nameOf(m.as), sp(w)]); else miss.push(sp(w)); }); var g = r.gap[x.i]; if (g != null && gap !== 'stop') gap = g > .7 ? 'stop' : g > 0 ? 'late' : 'early'; });
        return [n, r.bars[n].ok, r.bars[n].n, uniq(miss).slice(0, 4), swap.slice(0, 2), gap];
      }) };
    },
    // how each bar went, one digit per bar: 9 is all right, "-" has no notes
    quality: function (r, ex, a, b) { var s = '', x; for (var n = a + ex.firstBar; n <= b + ex.firstBar; n++) { x = r.bars[n]; s += x ? Math.max(0, Math.floor(9 * x.ok / x.n + .001)) : '-'; } return s; },
    barName: barName, shift: shift, errors: errors,
    word: function (k, n, inst) { return k === 'late' ? 'rvLate' : k === 'early' ? 'rvEarly' : k === 'miss' ? 'rvGone' : (inst.strings ? 'rvBadG' : 'rvBad') + (n === 1 ? '1' : ''); },
    // r: result of Grade.compare; a, b: bars played; whole: the whole piece was played
    look: function (r, ex, a, b) {
      var acc = r.right / r.total, probs = [], fix = null, clean = [], good = [], lastE = evs(ex, a, b).pop(), next;
      if (acc < .35) return { unsure: true, good: [], probs: [], next: r.exact ? 'keys' : 'unsure' };
      if (r.one) return { good: steady(r) ? [t('cSteady')] : [], probs: [], fix: null, next: 'one' };
      for (var k = a; k <= b; k++) if (Music.no(ex, k) && r.bars[k + ex.firstBar] && r.bars[k + ex.firstBar].ok >= r.bars[k + ex.firstBar].n) clean.push(k + ex.firstBar);
      if (r.right === r.total) good.push(t('cAll')); else if (clean.length) good.push(t(clean.length > 1 ? 'cCleanN' : 'cClean1', { n: listBars(ex, clean) }));
      if (steady(r) && r.total > 3) good.push(t('cSteady')); if (!good.length) { good.push(t('cSome', { a: r.right, b: r.total })); if (lastE && r.state[lastE.i] !== 'miss') good.push(t('cEnd')); }
      // the bars with the most trouble, in playing order; single slips are named too, even when no exercise is needed
      var bad = Object.keys(r.bars).map(Number).filter(function (n) { return r.bars[n].ok < r.bars[n].n; }).sort(function (x, y) { return r.bars[x].ok / r.bars[x].n - r.bars[y].ok / r.bars[y].n || x - y; }), rest = Math.max(0, bad.length - 4); bad = bad.slice(0, 4).sort(function (x, y) { return x - y; });
      if (r.drift) probs.push({ html: t(r.drift > 0 ? 'cRush' : 'cDrag') });
      bad.forEach(function (n) { var x = barText(r, ex, n - ex.firstBar); if (x.html && !(r.drift && x.kind === 'time')) probs.push({ n: n, at: barName(ex, n - ex.firstBar, n - ex.firstBar), html: x.html }); });
      if (rest) probs.push({ html: t(rest > 1 ? 'cMoreB' : 'cMoreB1', { n: rest }) });
      // the exercise is for the bar that would raise the grade most
      var first = r.gain && r.gain[0] && (r.gain[0].up >= 2 || r.weak.length) ? r.gain[0].n : r.weak.length ? r.worst : null;
      if (first != null) fix = Coach.fixFor(r, ex, first - ex.firstBar, a, b);
      next = (r.own || r.score) < 60 ? 'slow' : fix ? 'fix' : r.timing < 75 ? 'click' : (r.own || r.score) >= 88 && r.bpm && r.bpm < ex.bpm * .88 ? 'faster' : r.score >= 88 ? 'on' : 'again';
      return { good: good, probs: probs, fix: fix, next: next };
    },
    fixFor: function (r, ex, bar, a, b) {
      var k = barText(r, ex, bar).kind, g = range(r, ex, a || 0, b == null ? ex.bars - 1 : b, k, bar), own = r.bpm ? Math.min(1, r.bpm / ex.bpm) : .8;
      var f = { a: g[0], b: g[1], kind: k, speed: Math.max(.4, Math.min(.8, Math.round(own * 15) / 20)) }; if (r.hand) f.h = r.hand; return f;
    },
    // the short exercise, as numbered steps with a button each; h: the learner played this hand alone
    drill: function (ex, inst, f) {
      var pct = Math.round(f.speed * 100), l = evs(ex, f.a, f.b), names = [], both = !f.h && inst.view === 'keyboard' && l.some(function (x) { return x.e.notes.some(function (n) { return n.hand === 'L'; }); }) && l.some(function (x) { return x.e.notes.some(function (n) { return n.hand !== 'L'; }); });
      l.forEach(function (x) { var n = x.e.notes.filter(function (z) { return !f.h || (z.hand === 'L') === (f.h === 'L'); }).sort(function (p, q) { return q.midi - p.midi; })[0]; if (n) names.push(lab(sp(n))); });
      function b(d, x) { return ' <button class="btn sm' + (d === 'hear' ? ' primary' : '') + '" data-do="' + d + '">' + Ic('play') + ' ' + x + '</button>'; }
      var s = [t('dHear') + b('hear', t('dHearB'))];
      if (f.kind === 'time') s.push(t('dClap') + b('clap', t('dClapB'))); else if (f.kind === 'stop') s.push(t('dCross', { n: Music.no(ex, f.b) })); else s.push(t('dSay') + ' <b>' + esc(names.slice(0, 12).join('\u00a0· ')) + (names.length > 12 ? ' …' : '') + '</b>');
      if (both) s.push(t('dHands') + b('R', t('dR')) + b('L', t('dL')));
      s.push(t('dLoop', { n: pct }) + b('loop', t('dLoopB', { n: pct })));
      s.push(t('dRec', { n: barName(ex, f.a, f.b) }) + ' <button class="btn sm" data-do="rec">' + Ic('rec') + ' ' + t('dRecB') + '</button>');
      return '<div class="drill"><h3>' + t('dTitle', { n: barName(ex, f.a, f.b) }) + '</h3><ol class="todo">' + s.map(function (x) { return '<li>' + x.replace(/ (<button.*)$/, ' <span class="db">$1</span>') + '</li>'; }).join('') + '</ol></div>';
    },
    // after the repaired bars were recorded on their own
    verdict: function (r, f) { f.tries = (f.tries || 0) + 1; if (r.score >= 80) { f.ok = true; return 'dOk'; } if (f.tries >= 3) return 'dLater'; f.speed = Math.max(.4, Math.round((f.speed - .1) * 20) / 20); return 'dAgain'; },
    // open repairs from earlier days, newest first
    open: function (i) { return Object.keys(P.focus).filter(function (k) { var f = P.focus[k]; return k.indexOf(i.id + '/') === 0 && !f.ok && f.b != null && Store.day(new Date(f.t)) < Store.day(); }).sort(function (a, b) { return P.focus[b].t - P.focus[a].t; }).map(function (k) { return k.slice(i.id.length + 1); }); }
  };
})();
