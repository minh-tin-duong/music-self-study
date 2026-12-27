/* A light game on top of the practice data: stars, levels, a gift piece per level and one "boss" piece a week.
   Everything is worked out from practice that is already saved, so nothing can be lost, and a missed day costs nothing. */
(function () {
  'use strict';
  var A = window.App, GOAL = 80;
  function monday() { return Store.addDays(-((new Date().getDay() + 6) % 7)); }
  function need(n) { return 15 * n * (n - 1) / 2; }                      // stars for level n
  function stars(i, ix) {
    var n = 0, d; A.sessions(ix).forEach(function (x) { var k = A.key(i, x.w, x.s), b = x.d.blocks || 0; for (var q = 0; q < b; q++) { var c = P.checks[k + '/b' + q] || {}; if (!c.self && (c.on || P.done[k])) n++; } });
    Object.keys(P.grades).forEach(function (k) { if (k.indexOf(i.id + '/')) return; var g = P.grades[k].best; n += g >= 90 ? 3 : g >= 75 ? 2 : g >= 60 ? 1 : 0; });
    for (d in P.log) if (Day.state(d) === 'full' && (!P.set.course || P.set.course === i.id)) n += 2;
    Object.keys(P.focus).forEach(function (k) { if (k.indexOf('boss/' + i.id + '/') === 0 && P.focus[k].won) n += 5; }); return n;
  }
  function level(n) { var l = 1; while (need(l + 1) <= n) l++; return l; }
  function gift(i, lib, l) { var x = lib.filter(function (p) { return p.level >= i.sheets[0] && p.level <= i.sheets[1]; }).sort(function (a, b) { return a.level - b.level; }); return l > 1 ? x[(l - 2) % (x.length || 1)] : null; }
  // the boss: the longest piece of this week's lessons, chosen once a week
  function boss(i, ix) {
    var k = 'boss/' + i.id + '/' + monday(), f = P.focus[k], w = (A.nextOf(i, ix) || { w: 999 }).w, ok = {}; ix.pieces.forEach(function (p) { ok[p.id] = p; });
    if (!f || !ok[f.id]) {
      var l = ix.pieces.filter(function (p) { return p.week <= w && p.kind !== 'technique' && p.kind !== 'sight-reading' && p.kind !== 'exercise'; }), top = Math.max.apply(null, l.map(function (p) { return p.week; }).concat(0)); l = l.filter(function (p) { return p.week === top; }).sort(function (a, b) { return b.bars - a.bars; });
      if (!l.length) return null; f = P.focus[k] = { id: l[0].id, t: Date.now() }; Store.progress(true);
    }
    var g = P.grades[i.id + '/' + f.id], from = new Date(monday() + 'T00:00').getTime(), best = Math.max.apply(null, ((g && g.h) || []).filter(function (h) { return h[0] >= from; }).map(function (h) { return h[1]; }).concat(0));
    if (best >= GOAL && !f.won) { f.won = f.t = Date.now(); Store.progress(); } return { p: ok[f.id], best: best, won: !!f.won };
  }
  window.Game = {
    on: function () { return P.set.game !== false; },
    html: function (i, ix, lib) {
      if (!Game.on()) return ''; var b = boss(i, ix), n = stars(i, ix), l = level(n), a = need(l), z = need(l + 1), g = gift(i, lib, l), seen = (S.level || {})[S.who + i.id] || 1, up = l > seen;
      if (up) { S.level = S.level || {}; S.level[S.who + i.id] = l; Store.settings(); }
      return '<div class="grid2 game"><div class="card' + (up ? ' lvup' : '') + '"><h4>' + t(up ? 'gmUp' : 'gmLevel') + '</h4><div class="row nomt"><b class="lvn"><span class="stars"><i class="on">★</i></span> ' + n + '</b><span class="grow"><small class="muted">' + t('gmNext', { n: z - n }) + '</small><span class="meter"><i style="width:' + (n - a) / (z - a) * 100 + '%"></i></span></span></div>' + (g ? '<p class="small">' + t('gmGift') + ' <a href="' + A.href(i.id, 'play', g.id) + '">' + esc(Whole(L(g.title))) + '</a></p>' : '') + '<p class="small muted">' + t('gmHow') + '</p></div>' +
        (b ? '<div class="card"><h4>' + t('gmBoss') + '</h4><p><b>' + (b.won ? '<span class="ok-ink">' + Ic('check') + '</span> ' : '') + esc(Whole(L(b.p.title))) + '</b></p><span class="meter"><i style="width:' + Math.min(100, b.best / GOAL * 100) + '%"></i></span><p class="small muted">' + (b.won ? t('gmWon') : b.best ? t('gmTry', { a: b.best, b: GOAL }) : t('gmGo', { b: GOAL })) + '</p><a class="btn sm" href="' + A.href(i.id, 'play', b.p.id) + '">' + t(b.won ? 'gmMore' : 'gmFight') + '</a></div>' : '') + '</div>';
    }
  };
})();
