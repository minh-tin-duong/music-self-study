/* The day's grade and the teacher-style review.
   The grade is worked out here from the recordings of that day. The review is written once a day outside the app and put in the
   family's own private storage as reviews.json {for: [learners], profiles: {learner: {day: {good, fix, next, note, parent}}},
   weeks: {learner: {last day: {sum, trend, weak, focus, idea}}}}, by whatever
   the family sets up for that; js/sync.js brings it in. This file only shows it, and says nothing about it if there is none. */
(function () {
  'use strict';
  var KEY = 'study.reviews', all = {};
  try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { all = {}; }
  // was this stretch of playing (start and length in ms) recorded with the button as well?
  function taped(p, a, len) { return Object.keys(p.takes).reduce(function (n, id) { var m = p.takes[id]; return m.auto || m.score == null ? n : n + Math.max(0, Math.min(a + len, m.at + 2000) - Math.max(a, m.at - (m.secs + 2) * 1000)); }, 0) > .3 * len; }
  // one day, piece by piece: every try is either a recording or a run found in what was played on a connected piano.
  // The grade is that of the best try of the whole piece. Bars or one hand played alone are practice: listed, but without a grade.
  // The same piece opened from two courses is one piece, and a run that was also recorded with the button counts once.
  function pieces(p, d) {
    var by = {}, name = {}, add = function (k, x) { var id = k.split('/').slice(1).join('/') || k; k = name[id] = name[id] || k; (by[k] = by[k] || []).push(x); };
    Object.keys(p.takes).forEach(function (id) { var m = p.takes[id], s = m.sum; if (m.score == null || m.gone || Store.day(new Date(m.at)) !== d) return; add(m.key, { m: m, id: id, n: m.score, at: m.at, w: !s || !!s.w, a: s && s.a, b: s && s.b, q: s && s.q, take: true }); });
    Object.keys(p.plays || {}).forEach(function (id) { var c = p.plays[id]; if (c.del || Store.day(new Date(c.at)) !== d) return; (c.runs || []).forEach(function (r) { if (taped(p, c.at + r.o * 1000, r.d * 1000)) return; add(r.k, { m: { name: r.name, sum: r.sum }, n: r.n, at: c.at + r.o * 1000, w: !!r.w, a: r.a, b: r.b, q: r.q, h: r.h }); }); });
    return Object.keys(by).map(function (k) {
      var l = by[k].sort(function (a, b) { return a.at - b.at; }), w = l.filter(function (x) { return x.w; }), top = w.length ? w.reduce(function (a, b) { return b.n >= a.n ? b : a; }) : null, c = change(l);
      return { k: k, m: (top || l[l.length - 1]).m, id: top && top.id, n: top ? top.n : null, first: top ? w[0].n : null, tries: l.filter(function (x) { return !x.m || !x.m.auto; }).length || 1, whole: w.length, at: l[l.length - 1].at, better: c.better, still: c.still };
    }).sort(function (a, b) { return a.at - b.at; });
  }
  // bars that went wrong at first and right at the last try, and bars still wrong; a hand played alone is left out
  function change(l) {
    var bars = {}, r = { better: [], still: null }; l.forEach(function (x) { if (x.h || !x.q) return; r.still = r.still || []; for (var i = 0; i < x.q.length; i++) if (x.q[i] !== '-') { var n = x.a + i; if (!bars[n]) bars[n] = [+x.q[i]]; bars[n][1] = +x.q[i]; } });
    Object.keys(bars).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) { var b = bars[n]; if (b[1] < 8) r.still.push(n); else if (b[0] < 8) r.better.push(n); }); return r;
  }
  function score(p, d) { var l = pieces(p, d).filter(function (x) { return x.n != null; }); return l.length ? Math.round(l.reduce(function (s, x) { return s + x.n; }, 0) / l.length) : null; }
  function bars(m) { return m.sum ? (m.sum.bars || []).map(function (b) { return b[0]; }).sort(function (a, b) { return a - b; }) : []; }
  // one to five stars for a grade of 0 to 100: the only place that knows the limits
  var LIMITS = [90, 75, 60, 40, 0], WORDS = ['gd3', 'gd2', 'gd1', 'gd0', 'gdS'];
  window.Stars = {
    of: function (n) { return 5 - LIMITS.findIndex(function (l) { return n >= l; }); },
    row: function (k) { return '<span class="stars" role="img" aria-label="' + t('nStars', { n: k }) + '">' + [1, 2, 3, 4, 5].map(function (x) { return '<i' + (x <= k ? ' class="on"' : '') + '>★</i>'; }).join('') + '</span>'; },
    word: function (n) { return t(WORDS[5 - Stars.of(n)]); },
    table: function () { return '<ul class="startab">' + LIMITS.map(function (l, q) { return '<li>' + Stars.row(5 - q) + '<b>' + l + '–' + (q ? LIMITS[q - 1] - 1 : 100) + '</b><span>' + t(WORDS[q]) + '</span></li>'; }).join('') + '</ul>'; }
  };
  function get(who, d) { var r = (((all.profiles || {})[who] || {})[d]); return r && typeof r === 'object' && !Store.past(who, r.t || 1) ? r : null; }
  function para(k, o) { var x = L(o); if (k === 'rvNext') { x = x.replace(/^(tomorrow|ngày mai|mai)[,:]?\s+/i, ''); x = x.charAt(0).toUpperCase() + x.slice(1); } return x ? '<p><b>' + t(k) + '</b> ' + esc(x) + '</p>' : ''; }
  function nice(d) { return new Date(d + 'T12:00').toLocaleDateString(Lang.loc, { weekday: 'long', day: 'numeric', month: 'long' }); }
  function avg(n, a) { return t(n === 1 ? 'rvAvg1' : 'rvAvg', { n: n }) + '\u00a0· ' + t('rvMin', { a: a }); }
  // 1, 2, 3, 5 becomes 1–3, 5
  function runs(l) { var o = []; l.forEach(function (n) { var z = o[o.length - 1]; if (z && n === z[1] + 1) z[1] = n; else if (!z || n !== z[1]) o.push([n, n]); }); return o.map(function (z) { return z[0] === z[1] ? z[0] : z[0] + (z[1] === z[0] + 1 ? Lang.mark(', ') : '–') + z[1]; }).join(Lang.mark(', ')); }
  window.Review = {
    score: score, pieces: pieces, taped: taped, get: get,
    take: function (o) { if (!o || !o.profiles || JSON.stringify(o) === JSON.stringify(all)) return false; all = o; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { console.warn(e); } return true; },
    clear: function () { all = {}; try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ } },
    // the newest review of the last three days
    last: function (who) { for (var k = 0; k > -3; k--) if (get(who, Store.addDays(k))) return Store.addDays(k); return ''; },
    // the newest weekly summary, for ten days; for the family only
    week: function (who) {
      var w = (all.weeks || {})[who] || {}, d = Object.keys(w).sort().pop(), r = d && w[d]; if (!r || d < Store.addDays(-10) || Store.past(who, r.t || 1)) return '';
      return '<div class="card" id="wk"><h3>' + t('rwT') + '</h3><p class="small muted">' + t('rwTo', { d: esc(nice(d)) }) + '</p>' + para('rwSum', r.sum) + para('rwTrend', r.trend) + para('rwWeak', r.weak) + para('rwFocus', r.focus) + para('rwIdea', r.idea) + '</div>';
    },
    // one day: the grade, a line per piece, then the review; "family" adds the line written for the parent
    html: function (who, p, d, names, family) {
      var l = pieces(p, d), n = score(p, d), r = get(who, d), real = Real.html(who, p, d, names); if (n == null && !r && !real && !l.length) return family ? '<h3>' + t('rvDay') + '</h3><p class="small muted">' + esc(Lang.big(nice(d))) + Lang.mark('. ') + t(Day.recs(d, p) ? 'rvNoScore' : 'rvNone') + '</p>' : '';
      return '<h3>' + t('rvDay') + '</h3><p class="small muted">' + esc(Lang.big(nice(d))) + '</p>' + (n == null ? '' : '<div class="gtop"><div class="gnum"><b>' + n + '</b><small>/100</small></div><div>' + Stars.row(Stars.of(n)) + ' <b>' + Stars.word(n) + '</b><div class="small muted">' + avg(l.filter(function (x) { return x.n != null; }).length, Math.floor(Day.secs(d, p) / 60)) + '</div></div></div>') + (l.length ? '<ul class="rvl">' + l.map(function (x) {
        var b = x.still || bars(x.m), s = []; if (x.tries > 1) s.push(t('rvTries', { n: x.tries })); if (x.n == null) s.push(t('rvPart')); if (x.better.length) s.push('<span class="ok-ink">' + t('rvBetter', { n: runs(x.better) }) + '</span>'); if (b.length) s.push(t('rvFix', { n: runs(b) })); else if (x.n >= 99 && (x.still || x.m.sum)) s.push(t('rvClean'));
        return '<li><b>' + esc(names(x.k, x.m)) + '</b> ' + (x.n == null ? '' : x.n) + (x.tries > 1 && x.n > x.first ? ' <span class="ok-ink">+' + (x.n - x.first) + '</span>' : '') + '<small class="muted">' + s.join('\u00a0· ') + '</small></li>';
      }).join('') + '</ul>' : '') + real +
        (family && l.some(function (x) { return x.n != null; }) ? '<details class="more"><summary>' + t('gWhyT') + '</summary><p class="small">' + t('gWhy') + '</p>' + Stars.table() + '</details>' : '') +
        (r ? '<div class="rvai"><h4>' + t('rvAI') + '</h4>' + para('rvGood', r.good) + para('rvWork', r.fix) + para('rvNext', r.next) + (L(r.note) ? '<p class="rvn">' + esc(L(r.note)) + '</p>' : '') + (family ? para('rvPar', r.parent) : '') + '<p class="small muted">' + t('rvLimit') + '</p></div>' : d === Store.day() && (all.for || []).indexOf(who) >= 0 ? '<p class="small muted">' + t('rvSoon') + '</p>' : '');
    }
  };
})();
