/* Learner profiles, settings, sync set-up, joining from another device, and the family's view of each learner. */
(function () {
  'use strict';
  var A = window.App, app = document.getElementById('app'), modal = document.getElementById('modal');
  var picks = window.MusicNative || navigator.standalone;                  // there a file goes through the share window of the iPhone or iPad
  function $(q) { return app.querySelector(q); }
  function all(q, f) { [].forEach.call(app.querySelectorAll(q), f); }
  var when = function (x) { return When(x); };
  function mins(s) { return Math.floor(s / 60); }
  function nice(d) { return new Date(d + 'T12:00').toLocaleDateString(Lang.loc, { weekday: 'long', day: 'numeric', month: 'long' }); }
  // the learner in use keeps the very object that pages write to; a copy would lose what is written later
  function data(id) { return id === S.who ? P : Store.fill((Family.profiles[id] || {}).data); }
  // without a course and minutes nobody has set a goal yet
  function aimed(p) { return !!(p.set.course || p.set.min); }
  function courseName(p) { var c = p.set.course && A.course(p.set.course); return c ? L(c.name) + Lang.mark(', ') + L(c.level).toLowerCase() : t('noCourse'); }

  // ------------------------------------------------------------------ the learner button in the header
  A.me = function () {
    var b = document.getElementById('me'); if (!b) return; state();
    b.onclick = function () {
      dialog('<h2>' + t('whoNow') + '</h2><div class="wholist">' + Store.live().map(function (id) { return '<button class="btn' + (id === S.who ? ' primary' : '') + '" aria-pressed="' + (id === S.who) + '" data-w="' + id + '">' + esc(Store.name(id)) + '</button>'; }).join('') + '</div><div class="row center"><a class="btn" href="#/family">' + t('family') + '</a><a class="btn" href="#/settings">' + t('settings') + '</a></div><div class="row center"><button class="btn ghost" data-x>' + t('close') + '</button></div>');
      modal.querySelector('[data-x]').onclick = function () { modal.innerHTML = ''; };
      modal.querySelectorAll('[data-w]').forEach(function (x) { x.onclick = function () { Clock.set(false); Store.now(); Store.pick(x.dataset.w); A.route(true); }; });
    };
  };
  function state() { var i = document.getElementById('sy'), c = Sync.info(); if (!i) return; i.className = !Sync.on() ? '' : c.err ? 'bad' : 'ok'; i.title = !Sync.on() ? '' : t(c.err ? 'syErr_' + c.err : 'syOk'); var s = document.getElementById('systate'); if (s) s.innerHTML = syncLine(); }
  function syncLine() { var c = Sync.info(); return c.err ? '<span class="bad-ink">' + t('syErr_' + c.err) + '</span>' : c.last ? '<span class="ok-ink">' + Ic('check') + ' ' + t('syLast', { t: esc(when(c.last)) }) + '</span>' : t('loading'); }
  Sync.onstate = state;
  // News from another device: a page that lists progress is drawn again as soon as nobody plays, types or listens there; a sheet only renews its
  // recordings. all: the learner began again from zero, so no page may go on showing the old numbers
  var news = 0;
  function busyHere() {
    var a = document.activeElement || {}, quiet = Date.now() - Clock.last(), text = /^(INPUT|TEXTAREA)$/.test(a.tagName) && !/^(checkbox|radio|range|button|file)$/.test(a.type);
    return isPractising() || !!modal.innerHTML || quiet < 1200 || a.tagName === 'SELECT' && quiet < 8000 || text && (quiet < 60000 || a.value !== a.defaultValue) || !!document.querySelector('.sbar[data-on], #qr > *, #app progress:not([hidden])') || [].some.call(document.querySelectorAll('input[type=search]'), function (x) { return x.value; });
  }
  function renew() {
    if (!news || busyHere()) return; var h = location.hash || '#/', all = news === 2;
    if (/^#\/join/.test(h)) return;
    if (!(all && !Clock.on) && !/^#\/$|^#\/settings$|^#\/family(\/\w+)?$|^#\/[\w-]+(\/(progress|lessons|pieces|plan|events))?$/.test(h)) { news = 0; dispatchEvent(new Event('progressnews')); return; }
    news = 0; function parts(s) { return [].slice.call(app.querySelectorAll(s)); } var was = parts('details').map(function (d) { return d.open; }), can = 'a[href],button,input,select,summary', f = document.activeElement, s = parts(can).indexOf(f) < 0 ? '' : f.outerHTML;
    // what was open stays open, the chosen month stays, and so does the place of the keyboard
    A.renewing = true; A.route(true).then(function () {
      A.renewing = false; if ((location.hash || '#/') !== h) return; var l = parts('details'), g = s && parts(can).filter(function (x) { return x.outerHTML === s; })[0]; if (l.length === was.length) l.forEach(function (d, k) { if (d.open !== was[k]) d.open = was[k]; });
      if (g && document.activeElement === document.body) g.focus({ preventScroll: true });
    });
  }
  Sync.onnews = function (all) { news = all === true ? 2 : Math.max(news, 1); renew(); }; setInterval(renew, 1500); addEventListener('hashchange', function () { if (news === 1) news = 0; });

  // ------------------------------------------------------------------ settings
  // one group of settings: its title and how things stand are always in view, the rest unfolds. What was opened stays open while Settings is on screen
  var opened = {};
  // what happened with the backup file: beside its buttons for some seconds, also when the page is drawn again meanwhile
  var filed = '', filedT;
  function file1(x) { filed = x; clearTimeout(filedT); filedT = setTimeout(function () { filed = ''; }, 8000); var m = $('#lm'); if (m) { m.textContent = x; if (x) m.scrollIntoView({ block: 'nearest' }); } }
  function group(id, title, state, body, open) {
    if (opened[id] != null) open = opened[id];
    return '<details class="card setg" id="' + id + '"' + (open ? ' open' : '') + '><summary><span class="grow"><b>' + title + '</b><small class="muted">' + state + '</small></span><span class="chev" aria-hidden="true"></span></summary><div class="sgb">' + body + '</div></details>';
  }
  function goalName(p) { var i = p.set.course && A.course(p.set.course); return i ? esc(L(i.name) + Lang.mark(', ') + L(i.level).toLowerCase()) : t('setNoC'); }
  function lrnState(p) { return goalName(p) + (p.set.min || p.set.days || p.set.course ? '\u00a0· ' + Week.goal(p) : ''); }
  A.pages.settings = function () {
    var on = Sync.on(), c = Sync.info();
    // a device that is connected already shows this first: adding another device is what its owner opens Settings for
    var sync = SHOP ? group('sync', t('sync'), on ? '<span id="systate" role="status">' + syncLine() + '</span>' : A.cloudSet.state(on), A.cloudSet.html(on, c), on) : group('sync', t('sync'), on ? '<span id="systate" role="status">' + syncLine() + '</span>' : t('setSync0'), on ?
        '<div class="row"><button class="btn primary" id="inv">' + t('addDevice') + '</button><button class="btn" id="now">' + t('syNow') + '</button></div><div id="qr"></div><details class="more"><summary>' + t('syAbout') + '</summary><p>' + t('syWhere') + ' <a target="_blank" rel="noopener" href="https://github.com/' + esc(c.repo) + '">' + esc(c.repo) + ' ' + Ic('ext') + '</a>. ' + t('syWhat', { n: Sync.keep, h: Sync.hours }) + '</p><button class="btn ghost" id="off">' + t('syOff') + '</button><p class="small muted">' + t('syOffN') + '</p></details>' :
        '<p>' + t('jnCard') + '</p><button class="btn primary" data-join>' + t('jnJoin') + '</button><details class="more"><summary>' + t('syFirst') + '</summary><p>' + t('syIntro') + '</p><ol class="todo"><li>' + t('sy1') + ' <a class="btn sm" target="_blank" rel="noopener" href="https://github.com/new?name=music-practice-data&visibility=private&description=Private%20data%20of%20Music%20Self-Study">' + t('sy1b') + ' ' + Ic('ext') + '</a><br><span class="small muted">' + t('sy1n') + '</span></li><li>' + t('sy2') + ' <a class="btn sm" target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new?name=Music%20Self-Study&description=Music%20Self-Study%20sync&expires_in=366&contents=write">' + t('sy2b') + ' ' + Ic('ext') + '</a><br><span class="small muted">' + t('sy2n') + '</span></li><li>' + t('sy3') + '</li></ol><form id="syf"><label>' + t('syRepo') + '<input type="text" id="rp" autocomplete="off" autocapitalize="none" spellcheck="false" value="music-practice-data"></label><label>' + t('syTok') + '<input type="password" id="tk" autocomplete="off" placeholder="github_pat_…"></label><button class="btn primary">' + t('syGo') + '</button><p role="status" id="sym"></p></form></details><details class="more"><summary>' + t('syAbout') + '</summary><p>' + t('syPriv', { n: Sync.keep, h: Sync.hours }) + '</p></details>', on);
    A.frame(null, 'settings', '<a class="back" href="#/">' + Ic('left') + ' ' + t('home') + '</a><div class="hero"><h1>' + t('settings') + '</h1></div>' + (on ? sync : '') + '<h2>' + t('learners') + '</h2>' + Store.live().map(function (id) {
      var p = data(id), g = Day.goal(p), has = p.set.min || p.set.days || p.set.course, me = id === S.who;
      function tog(k, x) { return '<label class="tog"><input type="checkbox" data-f="' + k + '"' + (p.set[k] === false ? '' : ' checked') + '><span>' + t(x) + '</span></label>'; }
      return '<div class="lrn" data-l="' + id + '">' + group('l-' + id, esc(Store.name(id)) + (me ? ' <span class="tag ok">' + t('thisDevice') + '</span>' : ''), '<span data-wst>' + lrnState(p) + '</span>',
        (me ? '' : '<p><button class="btn" data-use>' + t('useHere') + '</button></p>') + '<div class="setf"><label>' + t('name') + '<input type="text" maxlength="30" data-f="name" value="' + esc(Family.profiles[id].name) + '" placeholder="' + esc(Store.name(id)) + '"></label><label>' + t('course') + '<select data-f="course"><option value="">' + t('chooseLater') + '</option>' + A.shown.concat(INSTRUMENTS.filter(function (i) { return i.hidden && i.id === p.set.course; })).map(function (i) { return '<option value="' + i.id + '"' + (p.set.course === i.id ? ' selected' : '') + '>' + esc(L(i.name) + Lang.mark(', ') + L(i.level).toLowerCase()) + '</option>'; }).join('') + '</select></label>' +
        (has ? '<label>' + t('goalMin') + '<select data-f="min">' + Day.mins.map(function (m) { return '<option value="' + m + '"' + (m === g.min ? ' selected' : '') + '>' + t('min', { n: m }) + '</option>'; }).join('') + '</select></label>' : '') + '</div>' + (has ? '<p class="nomb">' + t('goalDays') + '</p>' + Week.pick(p) : '') +
        '<details class="more"><summary>' + t('setMore') + '</summary>' + tog('game', 'gmOn') + tog('real', 'rlSet') + tog('ask', 'askOn') + '<p class="small muted">' + t('askAge') + '</p>' + (Store.live().length > 1 ? '<button class="btn sm ghost" data-rm>' + t('removeL') + '</button>' : '') + '</details>', me) + '</div>';
    }).join('') + '<div class="row"><button class="btn" id="addl">+ ' + t('addL') + '</button><small class="muted grow">' + t('learnersNote') + '</small></div><h2>' + t('setApp') + '</h2>' + (on ? '' : sync) +
      '<div class="card setr"><b class="grow">' + t('micPiano') + '</b><div class="row nomt">' + MicPick.button('x') + Midi.button('x') + Midi.offButton('x') + '</div></div><div class="card setr"><b class="grow">' + t('looks') + '</b><div class="row nomt" role="group" aria-label="' + t('looks') + '">' + [['', 'lookAuto'], ['light', 'light'], ['dark', 'dark']].map(function (x) { var on = (S.theme || '') === x[0]; return '<button class="btn' + (on ? ' primary' : '') + '" aria-pressed="' + on + '" data-look="' + x[0] + '">' + t(x[1]) + '</button>'; }).join('') + '</div></div>' +
      group('offline', t(SHOP ? 'opH' : 'offH'), t(SHOP ? 'opS' : 'offS'), A.offline.html()) + group('backup', t('backup'), t('bkS'), '<p>' + t('backupNote') + '</p><div class="row"><button class="btn" id="sv">' + t('save') + '</button><label class="btn">' + t('load') + '<input type="file" accept="application/json,.json" id="ld" class="sr"></label><span id="lm" role="status">' + esc(filed) + '</span></div>') +
      '<p class="small muted">' + (window.MusicNative && /^\d/.test(MusicNative.version || '') ? t('verApp', { v: esc(MusicNative.version) }) + '\u00a0· ' : '') + t('ver', { n: A.version.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d).*/, '$1.$2$3.$4$5') }) + '</p>' + (SHOP ? A.links() : ''));
    all('.setg', function (d) { d.ontoggle = function () { opened[d.id] = d.open; }; });
    all('[data-look]', function (b) { b.onclick = function () { S.theme = b.dataset.look; Store.settings(); A.route(true); }; });
    A.offline.wire(app);
    all('[data-l]', function (d) {
      var id = d.dataset.l, pr = Family.profiles[id]; pr.data = data(id);
      [].forEach.call(d.querySelectorAll('[data-f]'), function (f) {
        f.onchange = function () {
          var k = f.dataset.f; if (k === 'min' && f.value) { Day.setMin(+f.value, pr.data); if (id === S.who) Store.pick(id); Store.progress(); return A.route(true).then(function () { Told(t('saved')); }); }
          if (k === 'course') Day.keepGoal(pr.data); var set = Object.assign({}, pr.data.set, { t: Date.now() });
          if (k === 'name') { pr.name = f.value.trim(); pr.t = Date.now(); }
          else if (k === 'ask' || k === 'game' || k === 'real') { set[k] = f.checked; if (k === 'ask') delete set.aiOk; } else if (k === 'course') { set.course = f.value || undefined; /* minutes and days that the learner chose go along to the next level or instrument */ if (f.value && !set.wd) { set.min = (A.course(f.value).goal || Day.start).min; set.days = Day.suggest(set.min); } }
          if (k !== 'name') pr.data.set = set; if (id === S.who) Store.pick(id); Store.progress(); if (k !== 'ask' && k !== 'game' && k !== 'real') A.route(true); else Clock.paint(); Told(t('saved'));
        };
      });
      [].forEach.call(d.querySelectorAll('[data-wd]'), function (b) { b.onclick = function () { if (!Day.setDays(Week.mark(b), pr.data)) return; if (id === S.who) Store.pick(id); Store.progress(); d.querySelector('[data-wst]').innerHTML = lrnState(pr.data); Clock.paint(); Told(t('saved')); }; });
      var u = d.querySelector('[data-use]'), r = d.querySelector('[data-rm]'); if (u) u.onclick = function () { Store.now(); Store.pick(id); A.route(true); };
      if (r) r.onclick = function () { if (!sure(r)) { r.textContent = t('removeSure'); r.classList.add('danger'); return; } Store.remove(id); Sync.changed(true); A.route(true); };
    });
    $('#addl').onclick = function () { var me = S.who, id = Store.add(''); Family.profiles[id].data.set = { ask: false, t: Date.now() }; Store.pick(me); Store.progress(); opened['l-' + id] = true; Promise.resolve(A.route(true)).then(function () { var x = $('[data-l="' + id + '"] input'); if (x) { x.focus(); x.scrollIntoView({ block: 'center' }); } }); };
    if (SHOP) A.cloudSet.wire(app); else if (on) {
      $('#now').onclick = function () { $('#systate').textContent = t('loading'); Sync.run(); };
      $('#off').onclick = function () { if (!sure(this)) { this.textContent = t('syOffSure'); return; } Sync.off(); A.route(true); };
      $('#inv').onclick = function () {
        loadScript('vendor/qr/qrcode.js').then(function () {
          var u = Sync.invite(), q = window.qrcode(0, 'L'); q.addData(u); q.make();
          $('#qr').innerHTML = '<div class="qr">' + q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }) + '</div><p>' + t('invT') + '</p><p>' + md(t('invApp')) + '</p><p class="small"><b>' + t('invWarn') + '</b></p><button class="btn" id="cl">' + t('invCopy') + '</button> <span role="status" id="clm"></span>';
          $('#cl').onclick = function () { navigator.clipboard.writeText(u).then(function () { $('#clm').textContent = t('copiedOk'); }, function () { $('#clm').textContent = t('copyBad'); }); };
        });
      };
    } else {
      $('#syf').onsubmit = function (e) { e.preventDefault(); var m = $('#sym'), b = this.querySelector('button'); m.textContent = t('loading'); b.disabled = true; Sync.connect($('#tk').value.trim(), $('#rp').value).then(function () { A.route(true); }, function (x) { b.disabled = false; m.innerHTML = '<span class="bad-ink">' + why(x) + '</span>'; }); };
    }
    $('#sv').onclick = function () { A.download(new Blob([JSON.stringify({ app: 'music-self-study', v: 1, profiles: Family.profiles })], { type: 'application/json' }), 'music-self-study-progress.json'); file1(picks ? '' : '✓ ' + t('savedFile')); };
    $('#ld').onchange = function () { var f = this.files[0]; if (!f) return; f.text().then(function (x) { var o = JSON.parse(x); if (o.app !== 'music-self-study' || !o.profiles) throw 0; 
      // on a new device the loaded learner takes the place of the empty one
      Store.absorb({ profiles: o.profiles }); var me = S.who, from = Store.live().filter(function (id) { return id !== me && o.profiles[id] && !o.profiles[id].del; })[0], pr = Family.profiles[me]; if (from && !o.profiles[me] && !pr.name && Store.idle(pr.data)) { Store.pick(from); Store.remove(me); }
      Store.progress(); return A.route(true); }).then(function () { file1('✓ ' + t('loaded')); }).catch(function () { file1(t('loadBad')); }); };
    if (A.goto) { var g = document.getElementById(A.goto); A.goto = ''; if (g) { g.open = true; setTimeout(function () { g.scrollIntoView(); }, 60); } }
  };
  function why(x) { return t(!x ? 'syErr_net' : x.classic ? 'syClassic' : x.bad ? 'syBad' : x.open ? 'syOpen' : x.perm ? 'syPerm' : x.gone ? 'syNoRepo' : x.auth ? 'syErr_auth' : x.limit ? 'syErr_wait' : 'syErr_net'); }

  // ------------------------------------------------------------------ a new device: alone, or together with another one? Offered on the Daily practice page
  A.known = function () { return Sync.on() || !!S.alone || !!(Family.profiles[S.who] || {}).name; };
  function joinHelp() {
    // in our iPad and iPhone app the camera is no help, because it opens the link in the browser
    var app = !!window.MusicNative, clip = !!(navigator.clipboard && navigator.clipboard.readText), m = document.getElementById('modal');
    // app 1.3 and later can read the code by itself; the link stays as the second way
    var cam = app && !!window.MusicNative.scanCode; function steps(k) { return '<ol class="todo">' + t(k).split('|').map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</ol>'; }
    dialog('<h2>' + t('joinT') + '</h2>' + (cam ? steps('jnScanS') + '<div class="row center"><button class="btn primary lg" data-scan>' + t('jnScan') + '</button></div><details class="more"><summary>' + t('jnLink') + '</summary>' : '') + steps(app ? 'jnApp' : 'jnSteps') + (clip ? '<div class="row"><button class="btn' + (app && !cam ? ' primary lg' : '') + '" data-paste>' + t('jnPaste') + '</button></div>' : '') + '<div class="row"><input type="text" class="grow" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="…#/join/…" aria-label="' + t('jnPaste') + '"><button class="btn' + (app && clip ? '' : ' primary') + '" data-ok>' + t('joinB') + '</button></div>' + (cam ? '</details>' : '') + '<p class="bad-ink small" role="status"></p><div class="row center"><button class="btn ghost" data-x>' + t('close') + '</button></div>'); m.querySelector('[data-x]').onclick = function () { m.innerHTML = ''; };
    var f = m.querySelector('input'), say = m.querySelector('[role=status]'), pb = m.querySelector('[data-paste]');
    function join(v) { v = (v || '').trim(); if (!v) say.textContent = t('jnEmpty'); else if (Sync.readInvite(v)) { m.innerHTML = ''; A.joinNow = true; location.hash = '#/join/' + v.replace(/^.*#\/join\//, ''); } else say.textContent = t(/#\/join\//.test(v) ? 'joinBad' : 'jnOther'); }
    m.querySelector('[data-ok]').onclick = function () { join(f.value); };
    if (cam) m.querySelector('[data-scan]').onclick = function () { var b = this; b.disabled = true; say.textContent = ''; window.MusicNative.scanCode().then(function (v) { b.disabled = false; if (v) join(v); }, function () { b.disabled = false; }); };
    if (pb) pb.onclick = function () { navigator.clipboard.readText().then(join, function () { say.textContent = t('jnHand'); f.focus(); }); };
  }
  document.addEventListener('click', function (e) { if (!(e.target.closest && e.target.closest('[data-join]'))) return; if (SHOP) { A.goto = 'sync'; location.hash = '#/settings'; } else joinHelp(); });

  // ------------------------------------------------------------------ a device joining the family
  A.pages.join = function (a) {
    var x = Sync.readInvite(a[1] || ''); if (a[1]) history.replaceState(null, '', '#/join');       // the key should not stay in the address bar
    if (SHOP && A.joining) { var j = A.joining; A.joining = null; A.frame(null, '', '<div class="hero"><h1>' + t('joinT') + '</h1></div><p>' + t('loading') + '</p>'); return j.then(who, who); }
    if (!x && !Sync.on()) return A.frame(null, '', '<div class="hero"><h1>' + t('joinT') + '</h1></div><div class="card"><p>' + t('joinBad') + '</p><a class="btn" href="#/settings">' + t('settings') + '</a></div>');
    function who() {
      A.frame(null, '', '<div class="hero"><h1>' + t('joinWho') + '</h1><p class="muted">' + t('joinWhoT') + '</p></div><div class="wholist big">' + Store.live().map(function (id) { return '<button class="btn lg" data-w="' + id + '">' + esc(Store.name(id)) + '</button>'; }).join('') + '<button class="btn lg ghost" data-w="">+ ' + t('addL') + '</button></div><p class="row center"><a class="btn ghost" href="#/family">' + t('joinLook') + '</a></p><div class="card"><p class="small">' + t('sharedNote') + '</p><p class="small muted">' + t(window.MusicNative ? 'joinApp' : 'joinIos') + '</p></div>');
      all('[data-w]', function (b) { b.onclick = function () { if (b.dataset.w) { Store.pick(b.dataset.w); location.hash = P.set.course ? '#/' + P.set.course : '#/'; } else { Store.add(''); P.set = { ask: false, t: Date.now() }; Store.progress(); location.hash = '#/settings'; } }; });
    }
    if (!x) return who();
    A.frame(null, '', '<div class="hero"><h1>' + t('joinT') + '</h1></div><div class="card"><p>' + t('joinText') + '</p><p class="small">' + t('sharedNote') + '</p><button class="btn primary lg" id="go">' + t('joinB') + '</button><p role="status" id="jm"></p></div>');
    $('#go').onclick = function () { var b = this; b.disabled = true; $('#jm').textContent = t('loading'); Sync.connect(x[0], x[1]).then(who, function (e) { b.disabled = false; $('#jm').innerHTML = '<span class="bad-ink">' + why(e) + '</span>'; }); };
    if (A.joinNow) { A.joinNow = false; $('#go').click(); }
  };

  // ------------------------------------------------------------------ notes from the family
  var QUICK = { c1: 'cheer', c2: 'cheer', c3: 'cheer', c4: 'cheer', r1: 'remind', r2: 'remind' };
  function noteText(n) { return n.q ? t('q' + n.q) : n.text; }
  // (a mark without "of" is from before 2026-12-27, when three stars were the most)
  function noteHtml(n) { return '<b>' + Ic(n.kind === 'cheer' ? 'star' : n.kind === 'remind' ? 'clock' : 'pen') + ' ' + esc(noteText(n)) + '</b>' + (n.mark ? ' ' + Stars.row(Math.min(5, n.of ? n.mark : n.mark + 2)) : '') + '<br><small class="muted">' + esc(n.by || t('byFam')) + '\u00a0· ' + esc(when(n.at)) + (n.title ? '\u00a0· ' + esc(Whole(L(n.title))) : '') + '</small>'; }
  function live1(p) { return Object.keys(p.notes).filter(function (k) { return !p.notes[k].del; }).sort(function (a, b) { return p.notes[b].at - p.notes[a].at; }); }
  function send(who, n) { var p = Family.profiles[who]; p.data = data(who); n.at = n.t = Date.now(); n.by = who === S.who ? '' : Store.name(S.who); p.data.notes[Store.rid()] = n; var ks = Object.keys(p.data.notes).sort(function (a, b) { return p.data.notes[a].at - p.data.notes[b].at; }); while (ks.length > 150) delete p.data.notes[ks.shift()]; if (who === S.who) Store.pick(who); Store.progress(true); Sync.changed(true); }
  window.Notes = {
    show: function (box, again) {
      var l = live1(P).filter(function (k) { return !P.notes[k].seen && !Store.past(S.who, P.notes[k].at); }); if (!l.length) return; // words from before a new beginning stay in the list, but do not greet an empty page
      var d = document.createElement('div'); d.className = 'card fam'; d.innerHTML = '<h3>' + t('fromFam') + '</h3>' + l.slice(0, 5).map(function (k) { return '<p>' + noteHtml(P.notes[k]) + '</p>'; }).join('') + '<button class="btn primary">' + t('thanks') + '</button>';
      d.querySelector('button').onclick = function () { l.forEach(function (k) { P.notes[k].seen = P.notes[k].t = Date.now(); }); Store.progress(true); Sync.changed(true); again(); }; box.insertBefore(d, box.firstChild);
    }
  };
  function sentOk() { Told(t('sentNote')); }
  function compose(who, extra, after) {
    var p = data(who), near = Day.secs(Store.day(), p) >= Day.goal(p).min * 57 && !Day.recs(Store.day(), p);
    dialog('<h2>' + t('sendTo', { n: esc(Store.name(who)) }) + '</h2><div class="wholist">' + Object.keys(QUICK).filter(function (q) { return q !== 'r2' || near; }).map(function (q) { return '<button class="btn" data-q="' + q + '">' + Ic(QUICK[q] === 'cheer' ? 'star' : 'clock') + ' ' + t('q' + q) + '</button>'; }).join('') + '</div><textarea rows="3" maxlength="500" placeholder="' + t('ownWords') + '" aria-label="' + t('ownWords') + '"></textarea><div class="row center"><button class="btn ghost" data-x>' + t('close') + '</button><button class="btn primary" data-s disabled>' + t('sendB') + '</button></div>');
    function done(n) { send(who, Object.assign(n, extra || {})); modal.innerHTML = ''; sentOk(); if (after) after(); }
    modal.querySelectorAll('[data-q]').forEach(function (b) { b.onclick = function () { done({ kind: QUICK[b.dataset.q], q: b.dataset.q }); }; });
    modal.querySelector('textarea').oninput = function () { modal.querySelector('[data-s]').disabled = !this.value.trim(); }; modal.querySelector('[data-x]').onclick = function () { modal.innerHTML = ''; }; modal.querySelector('[data-s]').onclick = function () { var x = modal.querySelector('textarea').value.trim(); if (x) done({ kind: 'note', text: x }); };
  }

  // ------------------------------------------------------------------ family progress
  function title(p, nm, k, m) { return Whole((m && m.name) || (p.grades[k] || {}).name || nm(k)); }
  function shared(p) { return Object.keys(p.takes).filter(function (k) { return !p.takes[k].del; }).sort(function (a, b) { return p.takes[b].at - p.takes[a].at; }); }
  // the first ones of a list, and a button for all the others. Once pressed, the lists of this page stay open
  A.more = function (l, n) { return l.length <= n + 1 || A.opened === location.hash ? l.join('') : l.slice(0, n).join('') + '<div hidden>' + l.slice(n).join('') + '</div><button class="btn sm mrb" data-more>' + t('erMore', { n: l.length - n }) + '</button>'; };
  app.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-more]'); if (!b) return; A.opened = location.hash; b.previousElementSibling.hidden = false; b.remove(); });
  // (put away: a grade without anything to hear)
  function recRow(who, p, id, nm) { var m = p.takes[id], to = ' href="#/family/' + who + '/take/' + id + '"'; return '<div class="recrow rr" data-take="' + who + '/' + id + '"><' + (m.del ? 'span class="grow"' : 'a class="grow"' + to) + '><b>' + esc(title(p, nm, m.key, m)) + '</b><small class="muted">' + esc(when(m.at)) + '\u00a0· ' + mins(m.secs) + ':' + ('0' + m.secs % 60).slice(-2) + (m.score != null && Coach.part(m.sum) ? '\u00a0· ' + Coach.part(m.sum) : '') + '</small>' + (m.del ? '<small class="muted">' + Lang.big(t('rdKept')) + '</small>' : '') + '</' + (m.del ? 'span' : 'a') + '>' + (m.score != null ? '<b>' + m.score + '</b>' : '') + '<span class="rb">' + (m.del ? '' : '<a class="btn sm"' + to + '>' + Ic('play') + ' ' + t('hearIt') + '</a>') + '<button class="btn sm" data-rd aria-label="' + esc(t('del') + Lang.mark(': ') + title(p, nm, m.key, m)) + '">' + t('del') + '</button></span></div>'; }
  // delete a recording: asked once, and its grade goes too, wherever the button is
  function askDel(who, id, after) {
    var p = data(who), m = p.takes[id]; if (!m || m.gone) return after(); A.load([A.names()]).then(function (r) {
      dialog('<h2>' + t('rdT') + '</h2><p><b>' + esc(title(p, r[0], m.key, m)) + '</b><br><small class="muted">' + esc(when(m.at)) + (m.score != null ? '\u00a0· ' + m.score + '/100' : '') + '</small></p><p>' + t(m.score == null ? 'rdOnly' : 'rdAll') + '</p>' + (Sync.on() ? '<p class="small muted">' + t('rdDev') + '</p>' : '') + '<div class="row center"><button class="btn" data-x>' + t('keepIt') + '</button><button class="btn danger" data-y>' + t('delSure') + '</button></div>');
      modal.querySelector('[data-x]').onclick = function () { modal.innerHTML = ''; };
      modal.querySelector('[data-y]').onclick = function () { this.disabled = true; Takes.drop(who, id).then(function () { modal.innerHTML = ''; after(); Told(t('rdDone')); }); };
    });
  }
  // every row of recordings, wherever it is shown
  app.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-rd]'), x = b && b.closest('[data-take]').dataset.take.split('/'); if (b) askDel(x[0], x[1], function () { if (/\/(play|week)\//.test(location.hash)) dispatchEvent(new Event('progressnews')); else A.route(true); }); });
  // recordings made on the learner's other devices, for the progress page and (key) for a sheet
  A.others = function (have, key) { var l = shared(P).filter(function (k) { return have.indexOf(k) < 0 && (!key || P.takes[k].key === key); }); return !l.length ? Promise.resolve('') : A.names().then(function (nm) { return '<h4 class="els">' + t('recsElse') + '</h4>' + A.more(l.map(function (k) { return recRow(S.who, P, k, nm); }), key ? 5 : 15); }); };
  function todayTag(p) { var d = Store.day(), st = Day.state(d, p); return st === 'full' ? '<span class="tag ok">' + Ic('check') + ' ' + t('tdDone') + '</span>' : st === 'part' ? '<span class="tag warn">' + t(aimed(p) ? 'tdPart' : 'tdPart0', { a: mins(Day.secs(d, p)), b: Day.goal(p).min }) + (Day.recs(d, p) ? '' : Lang.mark(', ') + t('recNone').toLowerCase()) + '</span>' : '<span class="tag">' + t(aimed(p) && !Day.on(d, p) ? 'offDay' : 'tdNone') + '</span>'; }

  A.pages.family = function (a) {
    if (a[1] && !Family.profiles[a[1]]) a = ['family'];
    return A.load([A.names()]).then(function (r) { var nm = r[0]; return a[2] === 'take' ? takePage(a[1], a[3], nm) : a[2] === 'real' ? Real.page(a[1], a[3], function (k, m) { return title(data(a[1]), nm, k, m); }, Store.name(a[1])) || onePage(a[1], nm) : a[1] ? onePage(a[1], nm) : listPage(nm); });
  };
  // today's grade and the newest word from the review
  function dayLine(id, p, nm) { var n = Review.score(p, Store.day()), of = Review.pieces(p, Store.day()).filter(function (x) { return x.n != null; }), d = Review.last(id), r = d && Review.get(id, d), x = r && (L(r.parent) || L(r.good)), old = d && d !== Store.day() ? '<b>' + t('rvOf', { d: esc(nice(d)) }) + '</b> ' : ''; var s = Day.reals(Store.day(), p); return (n == null ? '' : '<p>' + t('rvToday') + ' <b>' + n + '/100</b><br><small class="muted">' + t(of.length > 1 ? 'rvFrom' : 'rvFrom1', { l: of.map(function (x) { return esc(title(p, nm, x.k, x.m)) + ' <b>' + x.n + '</b>'; }).join('\u00a0· ') }) + '</small></p>') + (s >= 60 ? '<p>' + Ic('piano') + ' ' + t('rlToday', { a: mins(s), b: Day.goal(p).min }) + '</p>' : '') + (x ? '<p class="rvn">' + old + esc(x) + '</p>' : ''); }
  function listPage(nm) {
    var ids = Store.live();
    A.frame(null, '', '<a class="back" href="#/">' + Ic('left') + ' ' + t('home') + '</a><div class="hero"><h1>' + t('family') + '</h1><p class="muted">' + t('familyT') + '</p></div>' + (Sync.on() ? '' : '<div class="card fam"><p>' + t('familyNoSync') + '</p><a class="btn primary" href="#/settings" id="tosync">' + t('syGoSet') + '</a></div>') + ids.map(function (id) {
      var p = data(id), w = Day.week(null, p), st = Day.weeks(p), recs = shared(p).slice(0, 2);
      return '<div class="card"><div class="row between nomt"><h2 class="nomb">' + esc(Store.name(id)) + '</h2>' + todayTag(p) + '</div><p class="small muted">' + esc(courseName(p)) + '</p>' + Week.dots(p) + '<p>' + (aimed(p) ? Week.line(p) + '\u00a0· ' + t('weekSum', { n: w.played }) : t('weekSum0', { a: Week.time(w.secs / 60) })) + (st > 1 ? '\u00a0· ' + t('streak', { n: st }) : '') + '</p>' + dayLine(id, p, nm) + recs.map(function (r) { return recRow(id, p, r, nm); }).join('') + '<div class="row"><a class="btn primary" href="#/family/' + id + '">' + t('seeAll') + '</a><button class="btn" data-n="' + id + '">' + Ic('star') + ' ' + t('encourage') + '</button></div></div>';
    }).join(''));
    if ($('#tosync')) $('#tosync').onclick = function () { A.goto = 'sync'; };
    all('[data-n]', function (b) { b.onclick = function () { compose(b.dataset.n, null, function () { b.textContent = '✓ ' + t('sentNote'); }); }; });
  }
  function spark(h) { if (h.length < 2) return ''; var w = 90, pts = h.slice(-12).map(function (x, i, l) { return (i / (l.length - 1) * w).toFixed(0) + ',' + (26 - x[1] * .24).toFixed(0); }); return '<svg class="spark" viewBox="-2 0 94 28" width="94" height="28" aria-hidden="true"><polyline points="' + pts.join(' ') + '"/></svg>'; }
  var dayOf = {};
  function onePage(who, nm) {
    var p = data(who), g = Day.goal(p), w = Day.week(null, p), wm = Math.floor(w.secs / 60), gs = Object.keys(p.grades).sort(function (a, b) { return p.grades[b].t - p.grades[a].t; }), weak = gs.filter(function (k) { return p.grades[k].last < 75; }), notes = live1(p);
    function N(k) { return title(p, nm, k); }
    A.frame(null, '', '<a class="back" href="#/family">' + Ic('left') + ' ' + t('family') + '</a><div class="hero row between"><h1 class="nomb">' + esc(Store.name(who)) + '</h1>' + todayTag(p) + '</div><div class="stats"><div class="card"><b>' + wm + (aimed(p) ? '/' + w.total : '') + '</b><span class="muted small">' + t('minWeek') + '</span></div><div class="card"><b>' + w.played + (aimed(p) ? '/' + g.days : '') + '</b><span class="muted small">' + t('daysWeek') + '</span></div><div class="card"><b>' + Day.weeks(p) + '</b><span class="muted small">' + t('inRow') + '</span></div></div><div class="card">' + (aimed(p) ? Week.dots(p) + A.dotKey() + '<p class="small muted">' + Week.say(p) + '</p>' : Week.dots(p) + A.dotKey()) + '</div><div class="row"><button class="btn primary" id="en">' + Ic('star') + ' ' + t('encourage') + '</button>' + (gs.length ? '<button class="btn" id="ask">' + t('askWeek') + '</button>' : '') + (window.MusicNative ? '' : '<button class="btn ghost" id="prt">' + t('printB') + '</button>') + '</div>' +
      '<div class="card" id="rv"></div>' + Review.week(who) + A.last14(p) + '<div class="grid2 gap"><div class="card"><div id="cal"></div><div id="dayr"></div></div><div class="card"><h3>' + t('byPiece') + '</h3>' + (gs.length ? gs.slice(0, 15).map(function (k) { var q = p.grades[k], n = 0; for (var d in q.n) n += q.n[d]; var f = (q.h || [[0, q.last]])[0][1]; return '<div class="prow"><span class="grow"><b>' + esc(N(k)) + '</b><small class="muted">' + t('tries', { n: n }) + (q.last > f ? ' · <span class="ok-ink">+' + (q.last - f) + '</span>' : '') + '</small></span>' + spark(q.h || []) + '<b>' + q.last + '</b></div>'; }).join('') : '<p class="muted">' + t('noGrades') + '</p>') + (weak.length ? '<h3>' + t('needsWork') + '</h3><p>' + weak.slice(0, 4).map(function (k) { return esc(N(k)); }).join('\u00a0· ') + '</p>' : '') + '</div></div>' +
      '<div class="card"><h3>' + t('recsF') + '</h3>' + (A.more(shared(p).map(function (r) { return recRow(who, p, r, nm); }), 15) || '<p class="muted">' + t('noRecsF') + '</p>') + '</div><div class="card"><h3>' + t('notesT') + '</h3>' + (notes.slice(0, 15).map(function (k) { return '<p>' + noteHtml(p.notes[k]) + ' <small class="muted">' + (p.notes[k].seen ? '· ' + Ic('check') + ' ' + t('seen') : '') + '</small>' + (who === S.who && p.notes[k].by ? '' : ' <button class="btn sm ghost" data-un="' + k + '">' + t('del') + '</button>') + '</p>'; }).join('') || '<p class="muted">' + t('noNotes') + '</p>') + '</div>');
    function day(d) { var l = shared(p).filter(function (r) { return Store.day(new Date(p.takes[r].at)) === d; }).concat(Review.pieces(p, d).map(function (x) { return x.id; }).filter(function (r) { return r && p.takes[r].del; })); $('#dayr').innerHTML = l.map(function (r) { return recRow(who, p, r, nm); }).join(''); $('#rv').innerHTML = Review.html(who, p, d, function (k, m) { return title(p, nm, k, m); }, true); }
    var d0 = Review.score(p, Store.day()) == null && !Day.reals(Store.day(), p) && Review.last(who) || Store.day(); if (dayOf.who === who) d0 = dayOf.d; Calendar.mount($('#cal'), p, N, function (d) { dayOf = { who: who, d: d }; day(d); }, d0); day(d0);
    A.cleanup.push(function () { if (location.hash.indexOf('#/family/' + who) !== 0) dayOf = {}; }); if ($('#prt')) $('#prt').onclick = function () { print(); };
    all('[data-un]', function (b) { b.onclick = function () { if (!sure(b)) { b.textContent = t('delSure'); b.classList.add('danger'); return; } var x = p.notes[b.dataset.un]; x.del = true; x.t = Date.now(); delete x.text; if (who === S.who) Store.pick(who); Store.progress(true); Sync.changed(true); A.route(true); }; });
    $('#en').onclick = function () { compose(who, null, function () { A.route(true); }); };
    if ($('#ask')) $('#ask').onclick = function () {
      var since = Date.now() - 7 * 864e5, l = gs.filter(function (k) { return p.grades[k].t > since; }).concat(gs).filter(function (k, i, a) { return a.indexOf(k) === i; }).slice(0, 12);
      askAI(t('qWeek', { c: courseName(p), a: wm, b: w.total, d: w.played, e: g.days }) + '\n' + l.map(function (k) { return '- ' + N(k) + ': ' + (p.grades[k].h || []).slice(-6).map(function (x) { return x[1]; }).join(', '); }).join('\n') + '\n\n' + t('qWeekAsk'));
    };
  }
  // one recording beside its sheet, with the listener's own mark
  function takePage(who, id, nm) {
    var p = data(who), m = p.takes[id]; if (!m || m.del) return onePage(who, nm);
    var cid = m.key.split('/')[0], ex = m.key.slice(cid.length + 1), i = INSTRUMENTS.filter(function (x) { return x.id === cid; })[0], mark = 0;
    A.frame(null, '', '<a class="back" href="#/family/' + who + '">' + Ic('left') + ' ' + esc(Store.name(who)) + '</a><div class="hero"><h1>' + esc(title(p, nm, m.key, m)) + '</h1><p class="muted">' + esc(when(m.at)) + (m.score != null ? '\u00a0· ' + t('aiGrade') + ' <b id="rdn">' + m.score + '/100</b>' + (Coach.part(m.sum) ? Lang.mark(' (') + Coach.part(m.sum) + Lang.mark(')') : '') : '') + '</p></div><div class="card" id="au"><p class="muted">' + t('loading') + '</p></div><div class="card"><h3>' + t('yourMark') + '</h3><div class="row nomt"><span class="marks" role="group" aria-label="' + t('yourMark') + '">' + [1, 2, 3, 4, 5].map(function (n) { return '<button data-m="' + n + '" aria-label="' + t('nStars', { n: n }) + '">' + Ic('star') + '</button>'; }).join('') + '</span><input type="text" id="nt" maxlength="500" class="grow" placeholder="' + t('ownWords') + '" aria-label="' + t('ownWords') + '"><button class="btn primary" id="sd">' + t('sendB') + '</button></div><p role="status" class="ok-ink" id="sm"></p>' + live1(p).filter(function (k) { return p.notes[k].take === id; }).map(function (k) { return '<p>' + noteHtml(p.notes[k]) + '</p>'; }).join('') + '</div><div class="card" id="sheet"></div><p id="rdp"><button class="btn ghost" id="rdl">' + t('rdB') + '</button></p>');
    $('#rdl').onclick = function () { askDel(who, id, function () { location.hash = '#/family/' + who; }); };
    all('[data-m]', function (b) { b.onclick = function () { mark = +b.dataset.m; all('[data-m]', function (z) { z.classList.toggle('on', +z.dataset.m <= mark); }); }; });
    $('#sd').onclick = function () { var x = $('#nt').value.trim(); if (!x && !mark) return; send(who, { kind: 'note', text: x || t('listened'), mark: mark || undefined, of: mark ? 5 : undefined, take: id, title: title(p, nm, m.key, m) }); $('#nt').value = ''; $('#sm').textContent = '✓ ' + t('sentNote'); };
    var pr = null, blob = null, keys = null, own = !i || /^free-/.test(ex), mine = /^mine-/.test(ex), ready = 0;
    // recorded on a connected piano: the notes show by themselves once both the sheet and the recording are here
    function go() { if (++ready === 2 && pr && keys && blob) { pr.review(Object.assign({}, m, { blob: blob, keys: keys.keys, p: keys.p, of: [who, id], raised: function (n) { if ($('#rdn')) $('#rdn').textContent = n + '/100'; } })); var lb = $('#sheet [data-lb]'); if (lb && A.played && Date.now() - A.played < 15000) { A.played = 0; lb.click(); } } }
    // (without its sound, a recording from a connected piano is played again from its keys)
    Promise.all([Sync.sound(who, id).catch(function (e) { if (!m.k || own) throw e; return e; }), Sync.takeKeys(who, id)]).then(function (z) {
      var b = blob = z[0]; keys = z[1]; if (!(b instanceof Blob)) { if (!keys) throw b; blob = new Blob([]); } if (!$('#au')) return; if (keys && !own) { $('#au').hidden = true; return go(); } $('#au').innerHTML = '<div class="au"></div><div class="row">' + (own ? '' : '<button class="btn" id="rg">' + t('showNotes') + '</button>') + '<button class="btn ghost" id="svr">' + t('saveRec') + '</button><small id="svm" role="status"></small></div>'; soundBar($('.au'), b, m); if (A.played && Date.now() - A.played < 15000) { A.played = 0; $('.au button').click(); }
      $('#svr').onclick = function () { var n = (title(p, nm, m.key, m) + ' ' + Store.day(new Date(m.at))).replace(/[\\/:*?"<>|]+/g, ' ') + '.' + (/mp4|aac/.test(b.type) ? 'm4a' : /ogg/.test(b.type) ? 'ogg' : 'webm'); A.download(b, n); $('#svm').textContent = picks ? '' : '✓ ' + t('savedAs', { n: n }); };
      if ($('#rg')) $('#rg').onclick = function () { if (pr) { pr.review(Object.assign({ blob: blob }, m)); $('#sheet').scrollIntoView({ behavior: Glide() }); } };
    }).catch(function (e) { if ($('#au')) $('#au').innerHTML = '<p>' + t(e && e.ns ? 'recOld' : e && e.gone ? (Sync.on() ? 'notYet' : 'notHere') : 'soundErr') + '</p>'; });
    if (own) { if (/^free-/.test(ex)) $('#sheet').remove(); else $('#sheet').innerHTML = '<p class="muted">' + t('ownSheetHere') + '</p>'; return; }
    function put(x) { if (x && $('#sheet')) return A.mount($('#sheet'), x, i, { view: true }).then(function (q) { pr = q; go(); }); $('#au').hidden = false; if ($('#sheet')) $('#sheet').innerHTML = '<p class="muted">' + t('ownSheetHere') + '</p>'; }
    if (mine) return Sheets.get(ex).then(function (x) { return put(x && x.type === 'xml' ? { id: ex, title: x.title, xmlText: x.data, own: true } : null); });
    return Promise.all([A.pieces(i).catch(function () { return {}; }), A.sheets(i)]).then(function (r) { var x = r[0][ex] || r[1].filter(function (z) { return z.id === ex; })[0]; if (!x && r[1].lost && $('#sheet')) { $('#au').hidden = false; $('#sheet').innerHTML = '<p class="muted">' + t('exOff') + '</p>'; return; } return put(x); });
  }
})();
