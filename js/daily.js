/* Daily practice: today's plan, the practice clock, the calendar and a calendar reminder.
   A day is complete when the time goal is met and something was recorded. A missed day simply carries on with the next session. */
(function () {
  'use strict';
  var A = window.App, app = document.getElementById('app');
  function $(q) { return app.querySelector(q); }
  function mm(s) { return Math.floor(s / 60); }
  function loc() { return Lang.loc; }
  function nice(d, o) { return new Date(d + 'T12:00').toLocaleDateString(loc(), o || { weekday: 'long', day: 'numeric', month: 'long' }); }

  // ------------------------------------------------------------------ practice clock: only the learner's own playing counts.
  // Keys of a connected piano, keys tapped on the screen and playing heard by the microphone all come from one place (js/real.js, time). Nothing else adds
  // to it: not the app's own playing, not a video, and not a lesson block that is running. The clock only shows the time: a tap on it does nothing. "on" is only the timer of a lesson block
  var last = Date.now(), Clock = window.Clock = {
    on: false, last: function () { return last; },
    // seconds of playing
    count: function (n) { var was = Day.state(Store.day()); Day.tick(n); settle(); paint(); if (was !== 'full' && Day.state(Store.day()) === 'full') dispatchEvent(new Event('dayfull')); },
    set: function (v) { Clock.on = v; last = Date.now(); keepAwake(v || isPractising()); paint(); },
    pill: function () { return '<div class="clock" id="clock" role="timer"></div>'; }
  };
  function paint() {
    var b = document.getElementById('clock'); if (!b) return; var s = Day.secs(), g = Day.goal().min, run = Real.active();
    b.className = 'clock' + (run ? ' run' : '') + (s >= g * 60 ? ' full' : ''); b.setAttribute('aria-label', t('clock') + Lang.mark(': ') + mm(s) + ':' + ('0' + s % 60).slice(-2) + ' / ' + t('min', { n: g }));
    b.innerHTML = '<i>' + Ic('clock') + '</i> <b>' + mm(s) + ':' + ('0' + s % 60).slice(-2) + '</b><span> / ' + t('min', { n: g }) + '</span>';
  }
  Clock.paint = paint;
  function keys() { return !Clock.course || Clock.course.view === 'keyboard'; }
  function measured() { return Listen.hears() || Real.keys() || Midi.ready() && keys(); }
  // The microphone button of a guitar page is at its top. When a block begins further down (el: its text) and nothing can hear the guitar, the block itself has a quiet line with it
  Clock.hint = function (el) {
    document.querySelectorAll('.micline').forEach(function (x) { if (x.parentNode !== el) x.remove(); });
    setTimeout(function () {
      var top = document.getElementById('ps'); if (keys() || measured() || !Listen.can || !el.isConnected || el.querySelector('.micline') || top && !top.hidden && top.getBoundingClientRect().bottom > 100) return;
      el.insertAdjacentHTML('afterbegin', '<p class="micline small muted">' + t('clkHowG') + ' <button class="btn sm" data-listen="start">' + Ic('mic') + ' ' + t('micOn') + '</button></p>');
    }, 900);
  };
  ['pointerdown', 'keydown', 'scroll', 'midikey'].forEach(function (n) { addEventListener(n, function () { last = Date.now(); }, { passive: true, capture: true }); });
  var rest = 0; setInterval(function () {
    if (Clock.off) return; if (isPractising() || Real.active()) last = Date.now(); else if (Clock.on && Date.now() - last > 20 * 60000) Clock.set(false);
    paint();
    if (!isPractising() && !Real.active() && ++rest > 4) { rest = 0; Cheer.week(); }
  }, 1000);

  // until a learner has practised for a minute, the goal is the one of the course on screen
  function goalFor(i) { return P.set.course === i.id || !P.set.course && P.set.min ? Day.goal() : i.goal || Day.start; }
  function settle() { var i = Clock.course; if (i && !P.set.course && Day.secs() >= 60) { P.set = Object.assign({}, P.set, { course: i.id, min: goalFor(i).min, days: Day.suggest(goalFor(i).min), t: Date.now() }); Store.progress(); } }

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
    } else if (goal < 30 && sum < goal) {
      // a short lesson and a little time left: something learned before once more, due or weak pieces first, or else today's own
      var due1 = Object.keys(P.review).filter(function (x) { return P.review[x].due <= day && x.indexOf(i.id + '/') === 0; }).map(function (x) { return x.slice(i.id.length + 1); }).filter(function (id) { return all0[id]; }), old1 = [];
      A.sessions(ix).forEach(function (x) { if (P.done[A.key(i, x.w, x.s)] && !list.some(function (y) { return y.w === x.w && y.s === x.s; })) old1 = x.d.exercises.concat(old1); });
      due1.concat(old1).forEach(function (id) { add(id, 5, 'pReview'); }); used = {}; list.forEach(function (x) { x.d.exercises.forEach(function (id) { add(id, 5, 'pAgain'); }); });
    }
    if (items.length) { P.plan[day] = P.plan[day] || {}; P.plan[day][i.id] = { items: items, t: Date.now() }; var past = Object.keys(P.plan).sort(); while (past.length > 60) delete P.plan[past.shift()]; Store.progress(); }
    return items;
  }

  // The week is the main goal: its total time, whichever days it comes from. Days off are never "missed", and a missed day can be made up on another
  window.Week = {
    time: function (m) { m = Math.floor(m); var h = Math.floor(m / 60); return (!h ? t('min', { n: m }) : m % 60 ? t('hm', { h: h, m: m % 60 }) : t('hOnly', { h: h })).replace(/ /g, '\u00a0'); },
    goal: function (p, n) { var g = Day.goal(p); n = n || g.days; return t('goalIs', { t: '<b>' + Week.time(g.min * n) + '</b>', a: g.min, b: n }); },
    line: function (p) { var w = Day.week(null, p); return t('wkOf', { a: Week.time(w.secs / 60), b: Week.time(w.total) }); },
    dots: function (p) {
      var ns = Lang.days(); return '<div class="dots">' + Day.week(null, p).days.map(function (x, k) {
        var off = !x.on && x.st === 'none'; return '<span class="dot' + (x.st === 'full' ? ' on' : x.st === 'part' ? ' half' : off ? ' off' : '') + (x.now ? ' today' : '') + '" title="' + t(off ? 'offDay' : x.later ? 'wdPlan' : 'st_' + x.st) + '">' + ns[k] + '</span>';
      }).join('') + '</div>';
    },
    // what is left, in days of the usual length, and how to make up for lost time
    say: function (p) {
      var w = Day.week(null, p), g = w.goal, on = 0, free = 0, need, tm = { t: Week.time(w.left) };
      if (w.done) return t('wkDone'); w.days.forEach(function (x) { if (x.later || x.now && x.secs < g.min * 57) { if (x.on) on++; else free++; } });
      need = Math.ceil(w.left / g.min - .1); if (need <= 1 && on + free) return t(on ? 'wkLeft1' : 'wkMake', tm);
      if (need <= on) return t('wkLeft', { t: tm.t, n: need, m: Math.min(g.min, Math.ceil(w.left / need / 5) * 5) });
      return need <= on + free + 1 ? t('wkMake', tm) : t('wkLate');
    },
    bar: function (p) { var w = Day.week(null, p); return '<div class="meter wkm' + (w.done ? ' ok' : '') + '" role="progressbar" aria-valuemin="0" aria-valuemax="' + w.total + '" aria-valuenow="' + Math.floor(w.secs / 60) + '" aria-label="' + t('thisweek') + '"><i style="width:' + Math.min(100, w.secs / w.total / .6) + '%"></i></div>'; },
    html: function (p) { return '<h3>' + Week.line(p) + '</h3>' + Week.bar(p) + Week.dots(p) + '<p class="small muted">' + Week.say(p) + '</p>'; },
    // seven buttons, one for each day
    pick: function (p) { var g = Day.goal(p), ns = Lang.days(true); return '<div class="row wdp" role="group" aria-label="' + t('goalDays') + '">' + ns.map(function (x, k) { var on = g.wd.indexOf(k) >= 0; return '<button class="btn sm' + (on ? ' primary' : '') + '" aria-pressed="' + on + '" data-wd="' + k + '" aria-label="' + new Date(2024, 0, 1 + k).toLocaleDateString(Lang.loc, { weekday: 'long' }) + '">' + x + '</button>'; }).join('') + '</div>'; },
    marked: function (box) { return [].map.call(box.querySelectorAll('[data-wd].primary'), function (b) { return +b.dataset.wd; }); },
    // turns one day on or off; the last day stays on
    mark: function (b) {
      var box = b.parentNode, l = Week.marked(box), on = b.classList.contains('primary'); if (on && l.length < 2) return [];
      b.classList.toggle('primary', !on); b.setAttribute('aria-pressed', !on); return Week.marked(box);
    }
  };
  function dayGrades(p, d) { var r = []; Object.keys(p.grades).forEach(function (k) { (p.grades[k].h || []).forEach(function (h) { if (Store.day(new Date(h[0])) === d) r.push({ k: k, n: h[1], t: h[0] }); }); }); return r.sort(function (a, b) { return a.t - b.t; }); }
  function offOn(d, p, st) { return st === 'none' && !Day.on(d, p); }
  // one month as a grid; "p" is any learner's data
  function month(p, y, m, pick) {
    var first = new Date(y, m, 1), pad = (first.getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), names = Lang.days(true), today = Store.day(), h = names.map(function (x) { return '<span class="cn">' + x + '</span>'; }).join('');
    for (var k = 0; k < pad; k++) h += '<span></span>';
    for (k = 1; k <= n; k++) { var d = Store.day(new Date(y, m, k)), st = d > today ? 'none' : Day.state(d, p); h += '<button class="cd ' + st + (d === today ? ' today' : '') + (d === pick ? ' dsel' : '') + '" aria-pressed="' + (d === pick) + '" data-day="' + d + '"' + (d > today ? ' disabled' : '') + ' aria-label="' + esc(nice(d)) + Lang.mark(': ') + t(offOn(d, p, st) ? 'offDay' : 'st_' + st) + '">' + k + (st === 'full' ? '<i>' + Ic('check') + '</i>' : '') + '</button>'; }
    return h;
  }
  function dayText(p, d, names) {
    var st = Day.state(d, p), l = (p.log[d] || {}).i || {}, g = dayGrades(p, d);
    return '<b>' + esc(Lang.big(nice(d))) + '</b>' + Lang.mark(': ') + t(offOn(d, p, st) ? 'offDay' : 'st_' + st) + Lang.mark('. ') + t('minOf', { a: mm(Day.secs(d, p)), b: Day.goalOn(d, p) }) + Lang.mark('. ') + (Day.recs(d, p) ? t('recMade') : l.norec ? t('noRecNeeded') : t('recNone')) + (g.length ? '<br>' + g.reduce(function (o, x) { var y = o.filter(function (z) { return z.k === x.k; })[0]; if (y) y.n.push(x.n); else o.push({ k: x.k, n: [x.n] }); return o; }, []).map(function (x) { return esc(names(x.k)) + ' <b>' + x.n.join(Lang.mark(', ')) + '</b>'; }).join('\u00a0· ') : '');
  }
  var calAt = null; // the month and the day that somebody chose, kept when news from another device draws the page again
  window.Calendar = {
    text: dayText, grades: dayGrades,
    mount: function (box, p, names, onpick, day0) {
      var pickd = day0 || Store.day(), y = +pickd.slice(0, 4), m = +pickd.slice(5, 7) - 1; if (!A.renewing) calAt = null; if (calAt) { pickd = calAt.d; y = calAt.y; m = calAt.m; } function chosen() { calAt = { d: pickd, y: y, m: m }; }
      function draw() {
        var full = 0; for (var k = 1; k <= 31; k++) { var d = new Date(y, m, k); if (d.getMonth() === m && Day.state(Store.day(d), p) === 'full') full++; }
        box.innerHTML = '<div class="row between calh"><button class="btn icon" data-mv="-1" aria-label="' + t('prev') + '">‹</button><b>' + Lang.big(new Date(y, m, 1).toLocaleDateString(loc(), { month: 'long', year: 'numeric' })) + '</b><button class="btn icon" data-mv="1" aria-label="' + t('nextM') + '">›</button></div><div class="cal">' + month(p, y, m, pickd) + '</div><p class="legend small"><span class="c-full">' + t('st_full') + '</span><span class="c-part">' + t('st_part') + '</span><span class="c-now">' + t('today') + '</span></p><p class="small muted">' + t('fullDays', { n: full }) + '</p><p class="small dayinfo" role="status">' + dayText(p, pickd, names) + '</p>';
        box.querySelectorAll('[data-mv]').forEach(function (b) { b.onclick = function () { m += +b.dataset.mv; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } chosen(); draw(); }; });
        box.querySelectorAll('[data-day]').forEach(function (b) { b.onclick = function () { pickd = b.dataset.day; chosen(); box.querySelectorAll('.dsel').forEach(function (z) { z.classList.remove('dsel'); z.setAttribute('aria-pressed', false); }); b.classList.add('dsel'); b.setAttribute('aria-pressed', true); box.querySelector('.dayinfo').innerHTML = dayText(p, pickd, names); if (onpick) onpick(pickd); }; });
      } draw(); return draw;
    }
  };

  // a quick look at how the player sits; the app cannot see it, so the learner or a helper checks
  var POST = {
    fretboard: [['Sit on the front half of a chair, back tall, shoulders loose.', 'Ngồi nửa trước của ghế, lưng thẳng, vai thả lỏng.'], ['The neck of the guitar points up a little, with the head near eye level.', 'Cần đàn hơi hướng lên, đầu đàn ngang tầm mắt.'], ['The right forearm rests on the edge of the guitar. The wrist is relaxed, not pressed against the top.', 'Cẳng tay phải tựa lên cạnh đàn. Cổ tay thả lỏng, không tì vào mặt đàn.'], ['The left thumb is behind the neck. Fingers are curved and press with the tips, just behind the fret.', 'Ngón cái tay trái đặt sau cần đàn. Các ngón khum lại, bấm bằng đầu ngón, sát thanh phím.']],
    keyboard: [['Sit on the front half of the bench with both feet on the floor or on a footstool.', 'Ngồi nửa trước của ghế, hai bàn chân đặt trên sàn hoặc bục kê chân.'], ['Elbows are level with the keys or a little higher, with some space from the body.', 'Khuỷu tay ngang mặt phím hoặc cao hơn một chút, cách thân người một khoảng nhỏ.'], ['Shoulders are down. Take one breath and let them drop.', 'Vai hạ thấp. Hít một hơi rồi thả lỏng vai.'], ['Hands are round as if holding a ball. The wrist is neither high nor sunk.', 'Bàn tay khum như đang ôm quả bóng. Cổ tay không gồng cao, không trũng xuống.']]
  }, postOpen = false;
  function posture(i) { return '<details class="more post" id="post"' + (postOpen ? ' open' : '') + '><summary>' + t('postT') + '</summary><ul>' + POST[i.view].map(function (x) { return '<li>' + Lang.two(x) + '</li>'; }).join('') + '</ul><p class="small muted">' + t('postN') + ' <b>' + t('postPain') + '</b></p></details>'; }

  // the course on screen belongs to somebody else's day: time and grades would land there, so offer the right learner
  function full(c) { return L(c.name) + Lang.mark(' (') + L(c.level).toLowerCase() + Lang.mark(')'); }
  function mixed(i) {
    var c = P.set.course && P.set.course !== i.id && A.course(P.set.course); if (!c) return '';
    var o = Store.live().filter(function (id) { return id !== S.who && ((Family.profiles[id].data || {}).set || {}).course === i.id; })[0];
    return '<p class="note small">' + t('mixN', { who: esc(Store.name(S.who)), a: esc(full(c)), b: esc(full(i)) }) + ' <button class="btn sm" data-mix="' + (o || '') + '">' + (o ? t('mixGo', { who: esc(Store.name(o)) }) : t('mixAdd')) + '</button></p>';
  }
  function unmix(i, id) {
    Store.now(); if (!id) { var m = (i.goal || Day.start).min; id = Store.add(''); Family.profiles[id].data.set = { course: i.id, min: m, days: Day.suggest(m), ask: false, t: Date.now() }; }
    Store.pick(id); Store.progress(); A.route(true);
  }
  // the goal, picked with one press; asked at the top of the page until a learner has chosen how long and on which days
  // the same choices for every course. Marked is the learner's own number, also on the page of another course; "asked": nothing is chosen yet, so nothing is marked
  function goalPick(asked) { var n = asked ? 0 : Day.goal().min, l = Day.mins; return '<div class="gpick" style="--n:' + l.length + '" role="group" aria-label="' + t('goalAsk') + '">' + l.map(function (m) { return '<button class="btn sm' + (m === n ? ' primary' : '') + '" aria-pressed="' + (m === n) + '" data-goal="' + m + '">' + t('min', { n: m }).split(/[ \u00a0]/).map(function (x) { return '<span>' + x + '</span>'; }).join(' ') + '</button>'; }).join('') + '</div>'; }
  function goalAsk() {
    if (P.set.min && P.set.wd) return '';
    return '<div class="goalq">' + (P.set.min ? '<p><b>' + t('wdAsk') + '</b></p>' + Week.pick(P) + '<p data-wks>' + Week.goal(P) + '</p><p class="small muted">' + t('wdTip') + '</p><button class="btn sm primary" data-wdok>' + t('wdOk') + '</button>'
      : '<p><b>' + t('goalAsk') + '</b></p>' + goalPick(true) + '<p class="small muted">' + t('goalLess') + '</p>') + '</div>';
  }
  function kept() { Store.progress(); Promise.resolve(A.route(true)).then(function () { Note('✓ ' + t('saved') + Lang.mark(': ') + Week.goal(P)); }); }
  app.addEventListener('click', function (e) {
    var b = e.target.closest('[data-goal]'), i = Clock.course, w = e.target.closest('#goal [data-wd], .goalq [data-wd]'), ok = e.target.closest('[data-wdok]'); if (!i) return;
    if (b) { Day.setMin(+b.dataset.goal, P, { course: P.set.course || i.id }); kept(); }
    // while the question is open, the days are only marked; the button keeps them
    if (w && w.closest('.goalq')) { var n = Week.mark(w).length; if (n) w.closest('.goalq').querySelector('[data-wks]').innerHTML = Week.goal(P, n); } else if (w) { if (Day.setDays(Week.mark(w), P)) kept(); }
    if (ok && Day.setDays(Week.marked(ok.closest('.goalq')), P)) kept();
  });
  // ------------------------------------------------------------------ the page
  function page(i) {
    return A.load([A.indexOf(i), A.sheets(i), A.names()]).then(function (r) {
      var ix = r[0], lib = r[1], names = r[2], byId = {}; ix.pieces.concat(lib).forEach(function (p) { byId[p.id] = p; });
      A.frame(i, 'daily', '<div id="dp"></div><div id="fav"></div><div id="rv"></div><div id="gm"></div><div class="grid2"><div class="card"><div id="cal"></div></div><div><div class="card"><h3>' + t('remind') + '</h3><p class="small muted">' + t('remindNote') + '</p><div class="row"><label class="barsel">' + t('remindAt') + ' <input type="time" id="rt" value="' + esc(S.remind || '21:00') + '"></label><button class="btn" id="ics">' + t('remindBtn') + '</button></div></div><div class="card" id="goal"><h3>' + t('goalT') + '</h3><p>' + Week.goal(P) + '</p>' + goalPick() + '<h4>' + t('goalDays') + '</h4>' + Week.pick(P) + '<p class="small muted">' + t('wdTip') + '</p></div></div></div>'); $('#gm').innerHTML = Game.html(i, ix, lib);
      function favs() { var b = $('#fav'); if (b) A.own.mine(i).then(function (l) { b.innerHTML = l.length ? '<div class="card"><h3>' + t('ownT') + '</h3><p class="small muted">' + t('ownFav') + '</p><div data-fav></div></div>' : ''; if (l.length) A.own.picks(b.querySelector('[data-fav]'), i); }); }
      favs(); addEventListener('sheetsnew', favs); A.cleanup.push(function () { removeEventListener('sheetsnew', favs); });
      var redraw = Calendar.mount($('#cal'), P, names);
      function draw() {
        var items = plan(i, ix, lib), day = Store.day(), secs = Day.secs(), goal = Day.goal().min, rec = Day.recs(), st = Day.state(day), l = (P.log[day] || {}).i || {}, first = true, fresh1 = !Object.keys(P.done).length && !Object.keys(P.log).some(function (d) { return Day.secs(d) >= 60 || Day.recs(d); }), rest = !fresh1 && !Day.on(day) && secs < 60 && !rec;
        function done(x) { return x.w ? x.re ? (P.done[A.key(i, x.w, x.s)] || {}).d === day : !!P.done[A.key(i, x.w, x.s)] : Day.has(i.id + '/' + x.id); }
        var rows = items.map(function (x) {
          var d = done(x), go = !d && first; if (go) first = false; var u, title, sub, stars = '';
          if (x.w) { var s = ((ix.weeks.filter(function (w) { return w.week === x.w; })[0] || { sessions: [] }).sessions)[x.s - 1]; if (!s) return ''; u = A.href(i.id, 'week', x.w, x.s); title = L(s.title); sub = (x.re ? t('pAgain') + '\u00a0· ' : '') + t('week', { n: x.w }) + '\u00a0· ' + t('session', { n: x.s }); if (s.blocks) { for (var q = 0, b = 0; q < s.blocks; q++) { var ch = P.checks[A.key(i, x.w, x.s) + '/b' + q] || {}; if (ch.on && !ch.self) b++; } if (b || !P.done[A.key(i, x.w, x.s)]) stars = '<span class="stars">' + new Array(b + 1).join('<i class="on">★</i>') + new Array(s.blocks - b + 1).join('<i>★</i>') + '</span>'; } }
          else { if (!byId[x.id]) return ''; u = A.href(i.id, 'play', x.id) + (x.fix ? '/fix' : ''); title = L(byId[x.id].title); sub = t(x.why) + (x.fix ? Lang.mark(', ') + Coach.barName({ firstBar: x.fix[2] || 1, no: x.fix[4] == null ? null : [[x.fix[0], x.fix[3]], [x.fix[1], x.fix[4]]].reduce(function (o, z) { o[z[0]] = z[1]; return o; }, {}) }, x.fix[0], x.fix[1]) : ''); }
          return '<li class="card pl' + (d ? ' ok' : '') + '"><span class="num">' + (d ? Ic('check') : '') + '</span><span class="grow"><b>' + esc(Whole(title)) + '</b><small class="muted">' + esc(sub).split(/\s· /).map(function (z) { return z.length < 24 ? '<span class="nb">' + z + '</span>' : z; }).join('\u00a0· ') + '\u00a0· <span class="nb">' + t('min', { n: x.w ? s.minutes : x.min }) + '</span></small>' + stars + '</span><a class="btn' + (go ? ' primary' : '') + '" href="' + u + '">' + t(d ? 'open' : go ? (secs ? 'cont' : 'startS') : 'open') + '</a></li>';
        }).join('');
        var recKey = null; items.slice().reverse().forEach(function (x) { if (recKey) return; if (!x.w) recKey = x.id; else { var s = ix.weeks.filter(function (w) { return w.week === x.w; })[0]; recKey = s && (s.sessions[x.s - 1] || { exercises: [] }).exercises.slice(-1)[0]; } });
        var recOk = rec || l.norec, all = items.length && items.every(done), nx = all && A.nextOf(i, ix);
        // the plan stands first: what to do now matters more than the numbers, which come after it (beside it on a wide screen)
        var planBox = (st === 'full' || rest ? '<h2>' + t(rest ? 'offPlan' : 'todayPlan') + '</h2>' : '') + (rows ? '<ol class="plan">' + rows + '</ol>' : '<div class="card"><p>' + t('alldone') + '</p></div>') + (nx ? '<p><a class="btn" href="' + A.href(i.id, 'week', nx.w, nx.s) + '">' + t('moreToday') + Lang.mark(': ') + esc(Whole(L(nx.d.title))) + '</a></p>' : '');
        $('#dp').innerHTML = '<div class="hero"><h4>' + esc(Lang.big(nice(day))) + '</h4><h1>' + (st === 'full' ? t('dayDone') : fresh1 ? t('hello') : rest ? t('offDay') : t('todayPlan')) + '</h1>' + (fresh1 && items[0] && items[0].w ? '<p class="muted">' + t('helloP', { n: items[0].min }) + '</p>' : rest ? '<p class="muted">' + t('offText') + '</p>' : '') + '</div><div class="dcols' + (items.length < 3 ? ' few' : '') + '"><div>' + planBox + '</div><div><div class="card today' + (st === 'full' ? ' full' : '') + '"><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="' + goal + '" aria-valuenow="' + mm(secs) + '" aria-label="' + t('today') + '"><i style="width:' + Math.min(100, secs / goal / .6) + '%"></i></div><ul class="need"><li class="' + (secs >= goal * 57 ? 'ok' : '') + '">' + t('minOf', { a: mm(secs), b: goal }) + '</li><li class="' + (recOk ? 'ok' : '') + '">' + (rec ? t('recMade') : l.norec ? t('noRecNeeded') : t('recTodo')) + '</li></ul>' +
          mixed(i) + '<div class="wk7">' + Week.html(P) + '</div>' + goalAsk() + (st === 'full' ? '<p>' + t('dayDoneText') + '</p>' : '<p class="small muted">' + t('dayRule') + Lang.mark(' ') + t('clkKeys') + '</p>') + (!recOk && recKey && all ? '<a class="btn primary" href="' + A.href(i.id, 'play', recKey) + '">' + Ic('rec') + ' ' + t('goRecord') + '</a> ' : '') + (Listen.can && !(i.view === 'keyboard' && Midi.ready()) && !Listen.busy() ? '<div class="row lsrow">' + Listen.button('primary') + '<span class="small muted">' + t(i.view === 'keyboard' ? 'lsWhy' : 'lsWhyG') + '</span></div>' : '') + (i.view === 'keyboard' && Midi.ready() ? '' : '<div class="row">' + MicPick.button('x') + (i.view === 'keyboard' ? Midi.button('x') : '') + '</div>') + '</div>' +
          posture(i) + (A.known() ? '' : '<div class="card jnl"><p class="small muted nomt">' + t('jnCard') + '</p><div class="row nomt"><button class="btn sm" data-join>' + t('jnJoin') + '</button> <button class="btn sm ghost" data-solo>' + t('jnSolo') + '</button></div></div>') + '</div></div>';
        var pb = $('#post'); if (pb) pb.ontoggle = function () { postOpen = pb.open; };
        var rd = Review.score(P, day) != null || Day.reals() ? day : Review.last(S.who), rh = rd ? Review.html(S.who, P, rd, function (k, m) { return (m && m.name) || names(k); }) : ''; if ($('#rv').dataset.h !== rh) { $('#rv').innerHTML = rh ? '<div class="card">' + rh + '</div>' : ''; $('#rv').dataset.h = rh; }
        var so = $('[data-solo]'); if (so) so.onclick = function () { S.alone = 1; Store.settings(); draw(); }; Notes.show($('#dp'), draw); Real.strip(); /* the bar above goes at once when the page itself has the button: nothing moves half a second later */ var mx = $('[data-mix]'); if (mx) mx.onclick = function () { unmix(i, mx.dataset.mix); };
      }
      draw(); var iv = setInterval(function () { if (!document.hidden && $('#dp') && (Clock.on || isPractising() || Real.active())) draw(); }, 10000), fresh = function () { if ($('#dp')) draw(); }, unM = Midi.change(fresh); addEventListener('realrun', fresh); A.cleanup.push(function () { unM(); removeEventListener('realrun', fresh);  clearInterval(iv); });
      $('#ics').onclick = function () {
        var v = $('#rt').value || '21:00', wd = Day.goal().wd, k = 0; while (!Day.on(Store.addDays(k))) k++; var d = Store.addDays(k).replace(/-/g, ''), z = function (x) { return x.replace(/([,;\\])/g, '\\$1'); }; S.remind = v; Store.settings();
        var goal = Day.goal(), end = new Date(2000, 0, 1, +v.slice(0, 2), +v.slice(3) + goal.min), hh = function (n) { return ('0' + n).slice(-2); }, dayRoll = end.getDate() > 1;
        var e = (dayRoll ? '2359' : hh(end.getHours()) + hh(end.getMinutes())) + '00';
        var x = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Music Self-Study//EN', 'BEGIN:VEVENT', 'UID:' + S.device + '-' + S.who + '@music-self-study', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART:' + d + 'T' + v.replace(':', '') + '00', 'DTEND:' + d + 'T' + e, 'RRULE:FREQ=WEEKLY;BYDAY=' + wd.map(function (k) { return ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'][k]; }).join(','), 'SUMMARY:' + z(t('remindTitle')), 'DESCRIPTION:' + z(location.origin + location.pathname + '#/' + i.id), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + z(t('remindTitle')), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
        A.download(new Blob([x], { type: 'text/calendar' }), 'music-practice.ics');
      };
    });
  }
  App.pages.daily = page;
  addEventListener('dayfull', function () { if (!isPractising()) Music.chime(); });
})();
