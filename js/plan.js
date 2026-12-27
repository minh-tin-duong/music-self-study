/* The long-term plan of a course (content/<id>/plan.json) and, where there is one, the longer path in stages.
   Stage tests are ticked by the learner or the family; an app grade alone never passes a stage. */
(function () {
  'use strict';
  var A = window.App, app = document.getElementById('app');
  function ul(l) { return '<ul>' + l.map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</ul>'; }
  function part(k, l) { return l && l.length ? '<h4>' + t(k) + '</h4>' + ul(l) : ''; }
  function links(l) { return '<ul>' + l.map(function (x) { return '<li><a target="_blank" rel="noopener" href="' + esc(x.url) + '">' + esc(Whole(L(x.title))) + ' ' + Ic('ext') + '</a></li>'; }).join('') + '</ul>'; }
  function span(a, b, one, two) { return a === b ? t(one, { n: a }) : t(two, { a: a, b: b }); }
  // how long the lessons that are ready last with the learner's own week: sessions left / (sessions on a practice day x practice days)
  function pace(i, left) {
    if (!left || !P.set.min || P.set.course !== i.id) return ''; var g = Day.goal(), day = g.min >= 30 && i.lesson <= 15 ? 2 : Math.min(1, g.min / (i.lesson || g.min)), d = new Date(); d.setDate(d.getDate() + Math.ceil(left / (day * g.days) * 7));
    return '<p>' + t('paceEst', { t: '<b>' + Week.time(g.total) + '</b>', d: '<b>' + d.toLocaleDateString(Lang.loc, { month: 'long', year: 'numeric' }) + '</b>' }) + '</p>';
  }
  A.pages.plan = function (i) {
    return A.load([A.get('content/' + i.id + '/plan.json'), A.indexOf(i), A.sheets(i)]).then(function (r) {
      var p = r[0], ix = r[1], lib = {}, y = p.yearOne || p; r[2].forEach(function (x) { lib[x.id] = x; });
      var ss = A.sessions(ix), n = A.nextOf(i, ix), done = ss.filter(function (x) { return P.done[A.key(i, x.w, x.s)]; }).length, total = y.weeks.length || y.weeks, now = n ? n.w : ss.length ? ss[ss.length - 1].w + 1 : 1;
      function pieces(l, ids) {
        if (!l || !l.length) return ''; return '<h4>' + t('pieces') + '</h4><ul>' + l.map(function (x) {
          var id = x.libraryIds, name = x.title || x, rcm = x.rcmLevel ? ' <small class="muted">RCM ' + esc(Lang.name(x.rcmLevel)) + '</small>' : ''; id = (id || []).filter(function (z) { return lib[z]; });
          return '<li>' + (id.length ? '<a href="' + A.href(i.id, 'play', id[0]) + '">' + esc(L(name)) + '</a>' + id.slice(1).map(function (z, k) { return '\u00a0· <a href="' + A.href(i.id, 'play', z) + '">' + (k + 2) + '</a>'; }).join('') : esc(L(name))) + rcm + '</li>';
        }).join('') + '</ul>' + (ids && ids.length ? '<p class="chips">' + ids.filter(function (z) { return lib[z]; }).map(function (z) { return '<a class="chip" href="' + A.href(i.id, 'play', z) + '">' + Ic('note') + ' ' + esc(Whole(L(lib[z].title))) + '</a>'; }).join('') + '</p>' : '');
      }
      var h = '<a class="back" href="' + A.href(i.id, 'lessons') + '">' + Ic('left') + ' ' + t('learn') + '</a><div class="hero"><h1>' + t('plYear') + '</h1><p class="muted">' + t('plNow', { a: Math.min(now, total), b: total }) + '\u00a0· ' + t('plDone', { a: done, b: ss.length, w: (ix.weeks.filter(function (x) { return x.ready; }).pop() || { week: 1 }).week }) + '</p></div>';
      h += '<div class="yearbar" aria-hidden="true">' + y.blocks.map(function (b) { var a = b.weeks ? b.weeks[0] : b.fromWeek, z = b.weeks ? b.weeks[1] : b.toWeek, f = Math.max(0, Math.min(1, (now - a) / (z - a + 1))); return '<span style="flex:' + (z - a + 1) + '"><i style="width:' + f * 100 + '%"></i><b>' + a + '–' + z + '</b></span>'; }).join('') + '</div>';
      h += pace(i, ss.length - done) + '<p>' + md(y.expect || y.note) + '</p><p class="small muted">' + t('weekNote') + '</p>' + (y.weeklyMix ? '<div class="card"><h3>' + t('plMix') + '</h3>' + ul(y.weeklyMix) + '</div>' : '');
      h += y.blocks.map(function (b) {
        var a = b.weeks ? b.weeks[0] : b.fromWeek, z = b.weeks ? b.weeks[1] : b.toWeek, here = now >= a && now <= z, chips = '', later = 0;
        for (var w = a; w <= z; w++) { var x = ix.weeks.filter(function (q) { return q.week === w; })[0]; if (x && x.ready) { var c = x.sessions.every(function (s, k) { return P.done[A.key(i, w, k + 1)]; }); chips += '<a class="chip' + (c ? ' ok' : '') + '" href="' + A.href(i.id, 'week', w) + '" title="' + esc(Whole(L(x.title))) + '">' + (c ? Ic('check') + ' ' : '') + w + '</a>'; } else later++; }
        return '<details class="card plb ph' + (here ? ' here' : '') + '"' + (here ? ' open' : '') + '><summary><span class="wk">' + t('plWeeks', { a: a, b: z }) + (here ? ' <span class="tag ok">' + t('plHere') + '</span>' : '') + '</span><b>' + esc(Whole(L(b.title))) + '</b><span class="muted small">' + esc(L(b.goal)) + '</span></summary>' + (chips ? '<div class="chips">' + chips + '</div>' : '') + (later && (!chips || later > 1) ? '<p class="small muted">' + t(chips ? 'plSome' : 'plOutline', { n: later }) + '</p>' : '') +
          part('plSkills', b.skills) + pieces(b.pieces, b.libraryIds) + part('plTheory', b.theory) + (b.recital ? '<h4>' + t('plRecital') + '</h4><p>' + md(b.recital) + '</p>' : '') + '</details>';
      }).join('');
      if (p.stages) {
        h += '<h2 class="phase">' + esc(Whole(L(p.title))) + '</h2><p>' + md(p.intro) + '</p><div class="card">' + ul(p.honest) + '</div>';
        // a stage counts as passed only when each of its tests is ticked by hand
        var cur = -1; p.stages.forEach(function (s, k) { s.ok = s.test.every(function (x, q) { return (P.checks['plan/' + i.id + '/' + s.id + '/' + q] || {}).on; }); if (cur < 0 && !s.ok) cur = k; });
        h += p.stages.map(function (s, k) {
          return '<details class="card plb ph' + (k === cur ? ' here' : '') + '"><summary><span class="wk">' + t('plStage', { n: s.n }) + (s.ok ? ' <span class="tag ok">' + Ic('check') + '</span>' : k === cur ? ' <span class="tag ok">' + t('plHere') + '</span>' : '') + '</span><b>' + esc(Whole(L(s.title))) + '</b><span class="muted small">' + esc(L(s.exams)) + '\u00a0· ' + esc(L(s.duration)) + '\u00a0· ' + (s.hoursPerWeek[0] === s.hoursPerWeek[1] ? t('plHr', { t: Week.time(s.hoursPerWeek[0] * 60) }) : t('plHrs', { a: s.hoursPerWeek[0], b: s.hoursPerWeek[1] })) + '</span></summary>' +
            part('plSkills', s.skills) + part('plTech', s.technique) + pieces(s.pieces) + part('plTheory', s.theory) + part('plEar', s.ear) + part('plPerf', s.performing) + '<h4>' + t('plTest') + '</h4><p class="small muted">' + t('plTestN') + '</p>' + s.test.map(function (x, q) { var id = 'plan/' + i.id + '/' + s.id + '/' + q; return '<label class="chk"><input type="checkbox" data-c="' + id + '"' + ((P.checks[id] || {}).on ? ' checked' : '') + '><span>' + md(x) + '</span></label>'; }).join('') + '</details>';
        }).join('');
        h += '<p class="small muted">' + md(p.examNote) + '</p><div class="grid2"><div class="card"><h3>' + t('plSafe') + '</h3>' + ul(p.safety) + '</div><div class="card"><h3>' + t('plSelf') + '</h3>' + ul(p.teacher) + '</div></div>';
        var u = p.audition; h += '<details class="card plb"><summary><b>' + esc(Whole(L(u.title))) + '</b></summary><p>' + md(u.intro) + '</p><h4>' + t('plAsk') + '</h4>' + ul(u.common) + '<h4>' + t('plBack') + '</h4><dl>' + u.timeline.map(function (x) { return '<dt>' + (x.yearsBefore[0] ? span(x.yearsBefore[1], x.yearsBefore[0], x.yearsBefore[0] === 1 ? 'plY1' : 'plYn', 'plYs') : t('plY0')) + '</dt><dd>' + md(x.text) + '</dd>'; }).join('') + '</dl>' + links(u.links) + '<p class="small muted">' + md(u.note) + ' ' + t('checkedOn', { d: esc(u.checked) }) + '</p></details><details class="more"><summary>' + t('plLinks') + '</summary>' + links(p.links) + '</details>';
      }
      A.frame(i, 'learn', h);
      app.querySelectorAll('[data-c]').forEach(function (c) { c.onchange = function () { P.checks[c.dataset.c] = { on: c.checked, t: Date.now() }; Store.progress(); }; });
    });
  };
})();
