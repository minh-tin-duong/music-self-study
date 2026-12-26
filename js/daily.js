/* Daily practice: today's plan, the practice clock, the calendar and a calendar reminder.
   A day is complete when the time goal is met and something was recorded. A missed day simply carries on with the next session. */
(function () {
  'use strict';
  var A = window.App, app = document.getElementById('app');
  function $(q) { return app.querySelector(q); }
  function mm(s) { return Math.floor(s / 60); }
  function loc() { return S.lang === 'vi' ? 'vi' : 'en'; }
  function big(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function nice(d, o) { return new Date(d + 'T12:00').toLocaleDateString(loc(), o || { weekday: 'long', day: 'numeric', month: 'long' }); }

  // ------------------------------------------------------------------ practice clock: runs by hand, or by itself while something plays
  var last = Date.now(), Clock = window.Clock = {
    on: false, last: function () { return last; },
    set: function (v) { Clock.on = v; last = Date.now(); keepAwake(v || isPractising()); paint(); },
    pill: function () { return '<button class="clock" id="clock" title="' + t('clock') + '"></button>'; }
  };
  function paint() {
    var b = document.getElementById('clock'); if (!b) return; var s = Day.secs(), g = Day.goal().min, run = Clock.on || isPractising() || Real.active();
    b.className = 'clock' + (run ? ' run' : '') + (s >= g * 60 ? ' full' : ''); b.setAttribute('aria-label', t(Clock.on ? 'clockStop' : 'clockStart'));
    b.innerHTML = '<i>' + Ic('clock') + '</i> <b>' + mm(s) + ':' + ('0' + s % 60).slice(-2) + '</b><span> / ' + t('min', { n: g }) + '</span>';
  }
  Clock.paint = paint;
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#clock')) Clock.set(!Clock.on); });
  ['pointerdown', 'keydown', 'scroll', 'midikey'].forEach(function (n) { addEventListener(n, function () { last = Date.now(); }, { passive: true, capture: true }); });
  setInterval(function () {
    if (Clock.off) return; var real = Real.keys(); if (isPractising() || Real.active()) last = Date.now(); else if (Clock.on && Date.now() - last > 20 * 60000) Clock.set(false);
    if (real || (Clock.on || isPractising()) && !document.hidden && !Out.busy()) { var was = Day.state(Store.day()); Day.tick(1); settle(); paint(); if (was !== 'full' && Day.state(Store.day()) === 'full') dispatchEvent(new Event('dayfull')); }
  }, 1000);

  // until a learner has practised for a minute, the goal is the one of the course on screen
  function goalFor(i) { return P.set.course === i.id || !P.set.course && P.set.min ? Day.goal() : i.goal; }
  function settle() { var i = Clock.course; if (i && !P.set.course && Day.secs() >= 60) { P.set = Object.assign({}, P.set, { course: i.id, min: i.goal.min, days: i.goal.days, t: Date.now() }); Store.progress(); } }

  // ------------------------------------------------------------------ today's plan, fixed once per day so that it does not change while practising
  function plan(i, ix, lib) {
    var day = Store.day(), had = (P.plan[day] || {})[i.id]; if (had && had.items.length) return had.items;
    var goal = goalFor(i).min, items = [], sum = 0, now = A.sessions(ix).filter(function (x) { return (P.done[A.key(i, x.w, x.s)] || {}).d === day; }), rp = P.focus[i.id], n = now.length ? null : A.nextOf(i, ix), used = {}, k = function (id) { return i.id + '/' + id; };
    function add(id, min, why) { if (!id || used[id] || sum >= goal) return; used[id] = 1; min = Math.min(min, Math.max(3, goal - sum)); items.push({ id: id, min: min, why: why }); sum += min; }
    // a session to do once more comes before the next one, with its blocks open again
    if (!now.length && rp && !rp.ok && Store.day(new Date(rp.t)) < day) { var rs = A.sessions(ix).filter(function (x) { return x.w === rp.w && x.s === rp.s; })[0]; if (rs) { n = rs; for (var q = 0; q < (rs.d.blocks || 0); q++) P.checks[A.key(i, rs.w, rs.s) + '/b' + q] = { on: false, t: Date.now() }; rp.ok = true; rp.t = Date.now(); } }
    // first, the bars that went wrong last time
    var all0 = {}; ix.pieces.concat(lib).forEach(function (p) { all0[p.id] = 1; }); Coach.open(i).filter(function (id) { return all0[id]; }).slice(0, goal >= 30 ? 2 : 1).forEach(function (id) { var m = goal >= 30 ? 5 : 3, f = P.focus[k(id)]; items.push({ id: id, min: m, why: 'pFix', fix: [f.a, f.b, f.f0].concat(f.no || []) }); sum += goal >= 30 ? m : 0; });
    // short lessons and a long goal: a second lesson the same day (up to four on the very first days, which have nothing to play yet), the rest is repeating
    var small = goal >= 30 && i.lesson <= 15, list = now.concat(n || []), plays = function () { return list.some(function (x) { return x.d.exercises.length; }); }, inList = function (x) { return list.some(function (y) { return y.w === x.w && y.s === x.s; }); };
    if (small) A.sessions(ix).forEach(function (x) { if (!inList(x) && !P.done[A.key(i, x.w, x.s)] && (list.length < 2 || !plays() && list.length < 4)) list.push(x); });
    list.forEach(function (n) { items.push({ w: n.w, s: n.s, min: n.d.minutes, re: rp && rp.ok && rp.w === n.w && rp.s === n.s && Store.day(new Date(rp.t)) === day ? 1 : undefined }); sum += n.d.minutes; n.d.exercises.forEach(function (x) { used[x] = 1; }); });
    if (small || sum < goal * .5) {
      var known = {}; ix.pieces.concat(lib).forEach(function (p) { known[p.id] = p; });
      var due = Object.keys(P.review).filter(function (x) { return P.review[x].due <= day; }).map(function (x) { return x.slice(i.id.length + 1); }).filter(function (id) { return known[id] && P.review[k(id)]; });
      var graded = Object.keys(P.grades).filter(function (x) { return x.indexOf(i.id + '/') === 0 && known[x.slice(i.id.length + 1)]; }).map(function (x) { return x.slice(i.id.length + 1); }), g = function (id) { return P.grades[k(id)]; };
      var weak = graded.filter(function (id) { return g(id).last < 75; }).sort(function (a, b) { return g(a).last - g(b).last; }), top = small ? Math.floor(((list[0] || {}).w || 999) / 13) : 9, libs = lib.filter(function (p) { return p.level >= i.sheets[0] && p.level <= Math.min(top, i.sheets[1]); });
      var current = libs.filter(function (p) { return g(p.id) && g(p.id).best < 85; }).sort(function (a, b) { return g(b.id).t - g(a.id).t; })[0] || libs.filter(function (p) { return !g(p.id); })[0], fresh = libs.filter(function (p) { return p !== current && !g(p.id); })[0];
      var reach = n ? n.w : now.length ? now[0].w : 999, seen = ix.pieces.filter(function (p) { return p.week <= reach; });
      if (small) {
        // what was learned before comes back first (due, then weak, then the newest), then today's own pieces once more
        var old = [], mine = []; A.sessions(ix).forEach(function (x) { if (!inList(x) && P.done[A.key(i, x.w, x.s)]) old = x.d.exercises.filter(function (e) { return old.indexOf(e) < 0; }).concat(old); }); list.forEach(function (x) { mine = mine.concat(x.d.exercises); });
        used = {}; due.concat(weak).slice(0, 2).forEach(function (id) { add(id, 10, 'pReview'); }); if (current) add(current.id, 15, 'pMain'); if (!list.length && fresh) add(fresh.id, 10, 'pNew'); old.slice(0, 4).forEach(function (id) { add(id, 5, 'pReview'); }); mine.forEach(function (id) { add(id, 5, 'pAgain'); });
        var again = items.filter(function (x) { return x.id; }), left = goal - sum; for (var c = 0; left > 0 && again.length && c < 60; c++) { var y = again[c % again.length]; if (y.min < 15) { y.min++; left--; sum++; } } due = weak = seen = libs = [];
      } else if (goal >= 30) {
        add((seen.filter(function (p) { return p.kind === 'technique'; }).pop() || {}).id, 10, 'pWarm'); add(due[0] || weak[0], 10, 'pReview'); if (current) add(current.id, 25, 'pMain'); if (fresh) add(fresh.id, 10, 'pNew');
      }
      due.concat(weak).forEach(function (id) { add(id, 5, 'pReview'); });
      seen.slice().reverse().filter(function (p) { return P.log && !g(p.id); }).slice(0, 2).forEach(function (p) { add(p.id, 5, 'pReview'); });
      libs.forEach(function (p) { add(p.id, 10, 'pNew'); });
    }
    if (items.length) { P.plan[day] = P.plan[day] || {}; P.plan[day][i.id] = { items: items, t: Date.now() }; var old = Object.keys(P.plan).sort(); while (old.length > 60) delete P.plan[old.shift()]; Store.progress(); }
    return items;
  }

  function dayGrades(p, d) { var r = []; Object.keys(p.grades).forEach(function (k) { (p.grades[k].h || []).forEach(function (h) { if (Store.day(new Date(h[0])) === d) r.push({ k: k, n: h[1], t: h[0] }); }); }); return r.sort(function (a, b) { return a.t - b.t; }); }
  // one month as a grid; "p" is any learner's data
  function month(p, y, m, pick) {
    var first = new Date(y, m, 1), pad = (first.getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), names = S.lang === 'vi' ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], today = Store.day(), h = names.map(function (x) { return '<span class="cn">' + x + '</span>'; }).join('');
    for (var k = 0; k < pad; k++) h += '<span></span>';
    for (k = 1; k <= n; k++) { var d = Store.day(new Date(y, m, k)), st = d > today ? 'none' : Day.state(d, p); h += '<button class="cd ' + st + (d === today ? ' today' : '') + (d === pick ? ' dsel' : '') + '" data-day="' + d + '"' + (d > today ? ' disabled' : '') + ' aria-label="' + esc(nice(d)) + ': ' + t('st_' + st) + '">' + k + (st === 'full' ? '<i>✓</i>' : '') + '</button>'; }
    return h;
  }
  function dayText(p, d, names) {
    var st = Day.state(d, p), l = (p.log[d] || {}).i || {}, g = dayGrades(p, d);
    return '<b>' + esc(nice(d)) + '</b>: ' + t('st_' + st) + '. ' + t('minOf', { a: mm(Day.secs(d, p)), b: Day.goalOn(d, p) }) + '. ' + (Day.recs(d, p) ? t('recMade') : l.norec ? t('noRecNeeded') : t('recNone')) + (g.length ? '<br>' + g.reduce(function (o, x) { var y = o.filter(function (z) { return z.k === x.k; })[0]; if (y) y.n.push(x.n); else o.push({ k: x.k, n: [x.n] }); return o; }, []).map(function (x) { return esc(names(x.k)) + ' <b>' + x.n.join(', ') + '</b>'; }).join(' · ') : '');
  }
  window.Calendar = {
    text: dayText, grades: dayGrades,
    mount: function (box, p, names, onpick, day0) {
      var pickd = day0 || Store.day(), y = +pickd.slice(0, 4), m = +pickd.slice(5, 7) - 1;
      function draw() {
        var full = 0; for (var k = 1; k <= 31; k++) { var d = new Date(y, m, k); if (d.getMonth() === m && Day.state(Store.day(d), p) === 'full') full++; }
        box.innerHTML = '<div class="row between calh"><button class="btn icon" data-mv="-1" aria-label="' + t('prev') + '">‹</button><b>' + big(new Date(y, m, 1).toLocaleDateString(loc(), { month: 'long', year: 'numeric' })) + '</b><button class="btn icon" data-mv="1" aria-label="' + t('nextM') + '">›</button></div><div class="cal">' + month(p, y, m, pickd) + '</div><p class="legend small"><span class="c-full">' + t('st_full') + '</span><span class="c-part">' + t('st_part') + '</span><span class="c-now">' + t('today') + '</span></p><p class="small muted">' + t('fullDays', { n: full }) + '</p><p class="small dayinfo" role="status">' + dayText(p, pickd, names) + '</p>';
        box.querySelectorAll('[data-mv]').forEach(function (b) { b.onclick = function () { m += +b.dataset.mv; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); }; });
        box.querySelectorAll('[data-day]').forEach(function (b) { b.onclick = function () { pickd = b.dataset.day; box.querySelectorAll('.dsel').forEach(function (z) { z.classList.remove('dsel'); }); b.classList.add('dsel'); box.querySelector('.dayinfo').innerHTML = dayText(p, pickd, names); if (onpick) onpick(pickd); }; });
      } draw(); return draw;
    }
  };

  // a quick look at how the player sits; the app cannot see it, so the learner or a helper checks
  var POST = {
    fretboard: [['Sit on the front half of a chair, back tall, shoulders loose.', 'Ngồi nửa trước của ghế, lưng thẳng, vai thả lỏng.'], ['The neck of the guitar points up a little, with the head near eye level.', 'Cần đàn hơi hướng lên, đầu đàn ngang tầm mắt.'], ['The right forearm rests on the edge of the guitar. The wrist is relaxed, not pressed against the top.', 'Cẳng tay phải tựa lên cạnh đàn. Cổ tay thả lỏng, không tì vào mặt đàn.'], ['The left thumb is behind the neck. Fingers are curved and press with the tips, just behind the fret.', 'Ngón cái tay trái đặt sau cần đàn. Các ngón khum lại, bấm bằng đầu ngón, sát phím đàn.']],
    keyboard: [['Sit on the front half of the bench with both feet on the floor or on a footstool.', 'Ngồi nửa trước của ghế, hai bàn chân đặt trên sàn hoặc bục kê chân.'], ['Elbows are level with the keys or a little higher, with some space from the body.', 'Khuỷu tay ngang mặt phím hoặc cao hơn một chút, cách thân người một khoảng nhỏ.'], ['Shoulders are down. Take one breath and let them drop.', 'Vai hạ thấp. Hít một hơi rồi thả lỏng vai.'], ['Hands are round as if holding a ball. The wrist is neither high nor sunk.', 'Bàn tay khum như đang ôm quả bóng. Cổ tay không gồng cao, không trũng xuống.']]
  }, postOpen = false;
  function posture(i) { return '<details class="more post" id="post"' + (postOpen ? ' open' : '') + '><summary>' + t('postT') + '</summary><ul>' + POST[i.view].map(function (x) { return '<li>' + x[S.lang === 'vi' ? 1 : 0] + '</li>'; }).join('') + '</ul><p class="small muted">' + t('postN') + ' <b>' + t('postPain') + '</b></p></details>'; }

  // the course on screen belongs to somebody else's day: time and grades would land there, so offer the right learner
  function full(c) { return L(c.name) + ' (' + L(c.level).toLowerCase() + ')'; }
  function mixed(i) {
    var c = P.set.course && P.set.course !== i.id && A.course(P.set.course); if (!c) return '';
    var o = Store.live().filter(function (id) { return id !== S.who && ((Family.profiles[id].data || {}).set || {}).course === i.id; })[0];
    return '<p class="note small">' + t('mixN', { who: esc(Store.name(S.who)), a: esc(full(c)), b: esc(full(i)) }) + ' <button class="btn sm" data-mix="' + (o || '') + '">' + (o ? t('mixGo', { who: esc(Store.name(o)) }) : t('mixAdd')) + '</button></p>';
  }
  function unmix(i, id) {
    Store.now(); if (!id) { id = Store.add(''); Family.profiles[id].data.set = { course: i.id, min: i.goal.min, days: i.goal.days, ask: false, t: Date.now() }; }
    Store.pick(id); Store.progress(); A.route(true);
  }
  // the goal, picked with one press; asked at the top of the page until a learner has chosen
  function goalPick(i) { var n = P.set.min || 0; return '<div class="row gpick" role="group" aria-label="' + t('goalT') + '">' + [15, 30, 45, 60].map(function (m) { return '<button class="btn sm' + (m === n ? ' primary' : '') + '" aria-pressed="' + (m === n) + '" data-goal="' + m + '">' + t('min', { n: m }) + '</button>'; }).join('') + '</div>'; }
  app.addEventListener('click', function (e) {
    var b = e.target.closest('[data-goal]'), i = Clock.course; if (!b || !i) return;
    Day.keepGoal(); P.set = Object.assign({}, P.set, { course: P.set.course || i.id, min: +b.dataset.goal, days: P.set.days || i.goal.days, t: Date.now() }); Store.progress(); Promise.resolve(A.route(true)).then(function () { Note('✓ ' + t('saved')); });
  });
  // ------------------------------------------------------------------ the page
  function page(i) {
    return A.load([A.indexOf(i), A.sheets(i), A.names()]).then(function (r) {
      var ix = r[0], lib = r[1], names = r[2], byId = {}; ix.pieces.concat(lib).forEach(function (p) { byId[p.id] = p; });
      A.frame(i, 'daily', '<div id="dp"></div><div id="fav"></div><div id="rv"></div><div id="gm"></div><div class="grid2"><div class="card"><div id="cal"></div></div><div><div class="card"><h3>' + t('remind') + '</h3><p class="small muted">' + t('remindNote') + '</p><div class="row"><label class="barsel">' + t('remindAt') + ' <input type="time" id="rt" value="' + esc(S.remind || '21:00') + '"></label><button class="btn" id="ics">' + t('remindBtn') + '</button></div></div><div class="card"><h3>' + t('goalT') + '</h3><p>' + t('goalIs', { a: Day.goal().min, b: Day.goal().days }) + '</p>' + goalPick(i) + '</div></div></div>'); $('#gm').innerHTML = Game.html(i, ix, lib);
      function favs() { var b = $('#fav'); if (b) A.own.mine(i).then(function (l) { b.innerHTML = l.length ? '<div class="card"><h3>' + t('ownT') + '</h3><p class="small muted">' + t('ownFav') + '</p><div data-fav></div></div>' : ''; if (l.length) A.own.picks(b.querySelector('[data-fav]'), i); }); }
      favs(); addEventListener('sheetsnew', favs); A.cleanup.push(function () { removeEventListener('sheetsnew', favs); });
      var redraw = Calendar.mount($('#cal'), P, names);
      function draw() {
        var items = plan(i, ix, lib), day = Store.day(), secs = Day.secs(), goal = Day.goal().min, rec = Day.recs(), st = Day.state(day), l = (P.log[day] || {}).i || {}, first = true;
        function done(x) { return x.w ? x.re ? (P.done[A.key(i, x.w, x.s)] || {}).d === day : !!P.done[A.key(i, x.w, x.s)] : Day.has(i.id + '/' + x.id); }
        var rows = items.map(function (x) {
          var d = done(x), go = !d && first; if (go) first = false; var u, title, sub, stars = '';
          if (x.w) { var s = ((ix.weeks.filter(function (w) { return w.week === x.w; })[0] || { sessions: [] }).sessions)[x.s - 1]; if (!s) return ''; u = A.href(i.id, 'week', x.w, x.s); title = L(s.title); sub = (x.re ? t('pAgain') + ' · ' : '') + t('week', { n: x.w }) + ' · ' + t('session', { n: x.s }); if (s.blocks) { for (var q = 0, b = 0; q < s.blocks; q++) { var ch = P.checks[A.key(i, x.w, x.s) + '/b' + q] || {}; if (ch.on && !ch.self) b++; } if (b || !P.done[A.key(i, x.w, x.s)]) stars = '<span class="stars">' + new Array(b + 1).join('<i class="on">★</i>') + new Array(s.blocks - b + 1).join('<i>★</i>') + '</span>'; } }
          else { if (!byId[x.id]) return ''; u = A.href(i.id, 'play', x.id) + (x.fix ? '/fix' : ''); title = L(byId[x.id].title); sub = t(x.why) + (x.fix ? ', ' + Coach.barName({ firstBar: x.fix[2] || 1, no: x.fix[4] == null ? null : [[x.fix[0], x.fix[3]], [x.fix[1], x.fix[4]]].reduce(function (o, z) { o[z[0]] = z[1]; return o; }, {}) }, x.fix[0], x.fix[1]) : ''); }
          return '<li class="card pl' + (d ? ' ok' : '') + '"><span class="num">' + (d ? '✓' : '') + '</span><span class="grow"><b>' + esc(title) + '</b><small class="muted">' + esc(sub) + ' · ' + t('min', { n: x.w ? s.minutes : x.min }) + '</small>' + stars + '</span><a class="btn' + (go ? ' primary' : '') + '" href="' + u + '">' + t(d ? 'open' : go ? (secs ? 'cont' : 'startS') : 'open') + '</a></li>';
        }).join('');
        var recKey = null; items.slice().reverse().forEach(function (x) { if (recKey) return; if (!x.w) recKey = x.id; else { var s = ix.weeks.filter(function (w) { return w.week === x.w; })[0]; recKey = s && (s.sessions[x.s - 1] || { exercises: [] }).exercises.slice(-1)[0]; } });
        var recOk = rec || l.norec, all = items.length && items.every(done), nx = all && A.nextOf(i, ix);
        $('#dp').innerHTML = '<div class="hero"><h4>' + esc(nice(day)) + '</h4><h1>' + (st === 'full' ? t('dayDone') : t('daily')) + '</h1></div><div class="card today' + (st === 'full' ? ' full' : '') + '"><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="' + goal + '" aria-valuenow="' + mm(secs) + '"><i style="width:' + Math.min(100, secs / goal / .6) + '%"></i></div><ul class="need"><li class="' + (secs >= goal * 57 ? 'ok' : '') + '">' + t('minOf', { a: mm(secs), b: goal }) + '</li><li class="' + (recOk ? 'ok' : '') + '">' + (rec ? t('recMade') : l.norec ? t('noRecNeeded') : t('recTodo')) + '</li></ul>' +
          mixed(i) + (P.set.min ? '' : '<div class="goalq"><p><b>' + t('goalAsk') + '</b></p>' + goalPick(i) + '<p class="small muted">' + t('goalLess') + '</p></div>') + (st === 'full' ? '<p>' + t('dayDoneText') + '</p>' : '<p class="small muted">' + t('dayRule') + '</p>') + (!recOk && recKey && all ? '<a class="btn primary" href="' + A.href(i.id, 'play', recKey) + '">' + Ic('rec') + ' ' + t('goRecord') + '</a> ' : '') + (i.view === 'keyboard' && Listen.can && !Midi.ready() && !Listen.busy() ? '<div class="row lsrow">' + Listen.button('primary') + '<span class="small muted">' + t('lsWhy') + '</span></div>' : '') + (i.view === 'keyboard' && Midi.ready() ? '' : '<div class="row">' + MicPick.button('x') + (i.view === 'keyboard' ? Midi.button('x') : '') + '</div>') + '</div>' +
          posture(i) + '<h2>' + t('todayPlan') + '</h2>' + (rows ? '<ol class="plan">' + rows + '</ol>' : '<div class="card"><p>' + t('alldone') + '</p></div>') + (nx ? '<p><a class="btn" href="' + A.href(i.id, 'week', nx.w, nx.s) + '">' + t('moreToday') + ': ' + esc(L(nx.d.title)) + '</a></p>' : '') +
          (A.known() ? '' : '<div class="card jnl"><p class="small muted nomt">' + t('jnCard') + '</p><div class="row nomt"><button class="btn sm" data-join>' + t('jnJoin') + '</button> <button class="btn sm ghost" data-solo>' + t('jnSolo') + '</button></div></div>');
        var pb = $('#post'); if (pb) pb.ontoggle = function () { postOpen = pb.open; };
        var rd = Review.score(P, day) != null || Day.reals() ? day : Review.last(S.who), rh = rd ? Review.html(S.who, P, rd, function (k, m) { return (m && m.name) || names(k); }) : ''; if ($('#rv').dataset.h !== rh) { $('#rv').innerHTML = rh ? '<div class="card">' + rh + '</div>' : ''; $('#rv').dataset.h = rh; }
        var so = $('[data-solo]'); if (so) so.onclick = function () { S.alone = 1; Store.settings(); draw(); }; Notes.show($('#dp'), draw); var mx = $('[data-mix]'); if (mx) mx.onclick = function () { unmix(i, mx.dataset.mix); };
      }
      draw(); var iv = setInterval(function () { if (!document.hidden && $('#dp') && (Clock.on || isPractising() || Real.active())) draw(); }, 10000), fresh = function () { if ($('#dp')) draw(); }, unM = Midi.change(fresh); addEventListener('realrun', fresh); A.cleanup.push(function () { unM(); removeEventListener('realrun', fresh);  clearInterval(iv); });
      $('#ics').onclick = function () {
        var v = $('#rt').value || '21:00', d = Store.day().replace(/-/g, ''), z = function (x) { return x.replace(/([,;\\])/g, '\\$1'); }; S.remind = v; Store.settings();
        var goal = Day.goal(), end = new Date(2000, 0, 1, +v.slice(0, 2), +v.slice(3) + goal.min), hh = function (n) { return ('0' + n).slice(-2); }, dayRoll = end.getDate() > 1;
        var e = (dayRoll ? '2359' : hh(end.getHours()) + hh(end.getMinutes())) + '00';
        var x = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Music Self-Study//EN', 'BEGIN:VEVENT', 'UID:' + S.device + '-' + S.who + '@music-self-study', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART:' + d + 'T' + v.replace(':', '') + '00', 'DTEND:' + d + 'T' + e, 'RRULE:FREQ=DAILY', 'SUMMARY:' + z(t('remindTitle')), 'DESCRIPTION:' + z(location.origin + location.pathname + '#/' + i.id), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + z(t('remindTitle')), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
        A.download(new Blob([x], { type: 'text/calendar' }), 'music-practice.ics');
      };
    });
  }
  App.pages.daily = page;
  addEventListener('dayfull', function () { if (!isPractising()) Music.chime(); });
})();
