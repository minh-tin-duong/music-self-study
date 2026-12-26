/* Exams, festivals, competitions and summer programmes for one instrument (content/events/<family>.json).
   What a learner saves here (checklist, pieces, result) stays in their own data. */
(function () {
  'use strict';
  var A = window.App, app = document.getElementById('app'), showAll = false;
  function day(d) { return new Date(d + 'T12:00').toLocaleDateString(Lang.loc, { day: 'numeric', month: 'short', year: 'numeric' }); }
  function row(k, x) { x = L(x); return x ? '<dt>' + t(k) + '</dt><dd>' + esc(x) + '</dd>' : ''; }
  function card(x) {
    var m = P.events[x.id] || {}, on = !!m.on, now = Store.day(), late = x.deadline && x.deadline < now;
    return '<details class="card plb ev-c' + (on ? ' here' : '') + '" data-ev="' + x.id + '"' + (on && m.open ? ' open' : '') + '><summary><span class="wk">' + t('ev_' + x.type) + (on ? ' <span class="tag ok">' + Ic('star') + ' ' + t('es_' + (m.status || 'think')) + '</span>' : '') + (x.entryWithoutTeacher === 'yes' ? ' <span class="tag ok">' + t('evNoT') + '</span>' : x.entryWithoutTeacher === 'ask' ? ' <span class="tag warn">' + t('evAskT') + '</span>' : ' <span class="tag">' + t('evNeedT') + '</span>') + '</span><b>' + esc(L(x.name)) + '</b><span class="muted small">' + esc(x.organiser) + '</span><span class="small">' + (x.deadline ? (late ? t('evPast', { d: day(x.deadline) }) : t('evBy', { d: day(x.deadline) })) : t('evNoDate')) + '</span></summary>' +
      '<div class="row"><button class="btn sm' + (on ? '' : ' primary') + '" data-save>' + t(on ? 'evUnsave' : 'evSave') + '</button></div>' +
      (on ? '<div class="evme"><h4>' + t('evSteps') + '</h4>' + x.steps.map(function (s, k) { return '<label class="chk"><input type="checkbox" data-st="' + k + '"' + ((m.steps || {})[k] ? ' checked' : '') + '><span>' + esc(L(s)) + '</span></label>'; }).join('') + '<label>' + t('evPieces') + '<textarea rows="2" maxlength="600" data-f="pieces">' + esc(m.pieces || '') + '</textarea></label><label>' + t('evStatus') + ' <select data-f="status">' + ['think', 'prep', 'reg', 'done'].map(function (z) { return '<option value="' + z + '"' + ((m.status || 'think') === z ? ' selected' : '') + '>' + t('es_' + z) + '</option>'; }).join('') + '</select></label><label>' + t('evResult') + '<input type="text" maxlength="300" data-f="result" value="' + esc(m.result || '') + '"></label></div>' : '') +
      '<dl>' + (x.deadline || L(x.deadlineNote) ? '<dt>' + t('evDeadline') + '</dt><dd>' + (x.deadline ? '<b>' + day(x.deadline) + '</b> ' : '') + esc(L(x.deadlineNote)) + '</dd>' : '') + (x.dates.length ? '<dt>' + t('evDates') + '</dt><dd>' + x.dates.map(function (z) { return day(z.date) + (z.end ? ' – ' + day(z.end) : '') + Lang.mark(': ') + esc(L(z.label)); }).join('<br>') + '</dd>' : '') + row('evAge', x.age) + row('level', x.level) + row('evRep', x.repertoire) + row('evPlace', x.place) + row('evFee', x.fee) + row('evWho', x.teacher && x.teacher.note) + '</dl>' +
      '<ul>' + x.links.map(function (l) { return '<li><a target="_blank" rel="noopener" href="' + esc(l.url) + '">' + esc(L(l.title)) + ' ' + Ic('ext') + '</a></li>'; }).join('') + '</ul><p class="small muted">' + t('evCheck', { d: day(x.checked) }) + '</p></details>';
  }
  A.pages.events = function (i) {
    return A.load([A.get('content/events/' + i.family + '.json')]).then(function (r) { var d = r[0];
      var by = {}; d.events.forEach(function (x) { by[x.id] = x; });
      function draw() {
        var ok = function (id) { return by[id] && (showAll || by[id].entryWithoutTeacher !== 'no'); }, mine = d.events.filter(function (x) { return (P.events[x.id] || {}).on; }), y = scrollY;
        A.frame(i, 'events', '<div class="hero"><h1>' + t('events') + '</h1><p class="muted">' + t('evIntro') + '</p></div><div class="card"><p>' + t('evWhen') + '</p><p class="small muted">' + t('evCheckAll', { d: day(d.checked) }) + '</p></div>' + (mine.length ? '<h2>' + t('evMine') + '</h2>' + mine.map(card).join('') : '') +
          '<label class="tog"><input type="checkbox" id="evall"' + (showAll ? ' checked' : '') + '><span>' + t('evAll') + '</span></label>' + d.stages.map(function (s) {
            var a = s.ids.filter(ok).filter(function (z) { return mine.indexOf(by[z]) < 0; }), b = s.training.filter(ok).filter(function (z) { return mine.indexOf(by[z]) < 0; }); a.sort(function (p, q) { return (by[p].entryWithoutTeacher === 'yes' ? 0 : 1) - (by[q].entryWithoutTeacher === 'yes' ? 0 : 1); });
            return '<h2 class="phase">' + s.stage + '. ' + esc(L(s.title)) + '</h2><p class="muted">' + esc(L(s.goal)) + '</p>' + (a.concat(b).map(function (z) { return card(by[z]); }).join('') || '<p class="small muted">' + t('evHidden') + '</p>');
          }).join('') + '<div class="card"><h3>' + t('evElse') + '</h3><p>' + t('evElseT') + '</p><ul>' + [['ABRSM', 'https://www.abrsm.org/'], ['Trinity College London', 'https://www.trinitycollege.com/'], ['The Royal Conservatory (RCM)', 'https://www.rcmusic.com/'], ['Music Teachers National Association (MTNA, USA)', 'https://www.mtna.org/']].map(function (x) { return '<li><a target="_blank" rel="noopener" href="' + x[1] + '">' + x[0] + ' ' + Ic('ext') + '</a></li>'; }).join('') + '</ul></div>');
        document.getElementById('evall').onchange = function () { showAll = this.checked; draw(); };
        app.querySelectorAll('[data-ev]').forEach(function (e) {
          var id = e.dataset.ev; function put(f) { var m = Object.assign({}, P.events[id]); f(m); m.t = Date.now(); P.events[id] = m; Store.progress(); }
          e.querySelector('[data-save]').onclick = function () { put(function (m) { m.on = !m.on; m.open = m.on; }); draw(); };
          e.querySelectorAll('[data-st]').forEach(function (c) { c.onchange = function () { put(function (m) { m.steps = Object.assign({}, m.steps); m.steps[c.dataset.st] = c.checked ? 1 : 0; }); }; });
          e.querySelectorAll('[data-f]').forEach(function (c) { c.oninput = function () { put(function (m) { m[c.dataset.f] = c.value; }); }; });
        });
        scrollTo(0, y);
      }
      draw();
    });
  };
})();
