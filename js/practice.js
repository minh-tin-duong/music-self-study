/* The practice widget: sheet music, live fretboard or keyboard, player controls, "my pace" listening and recording. */
(function () {
  'use strict';
  var current = null;                                   // only one widget makes sound at a time
  var lock = null;
  window.keepAwake = function (on) {
    if (window.MusicNative && MusicNative.keepAwake) MusicNative.keepAwake(!!on);
    if (on && !lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }).catch(function () {});
    if (!on && window.Listen && Listen.on()) return;
    if (!on && lock) { lock.release(); lock = null; }
  };
  window.stopSound = function () { if (current) current.stopAll(); };
  window.isPractising = function () { return !!(current && current.busy()); };

  window.Practice = function (host, ex, inst, o) {
    o = o || {};
    var opts = { speed: 1, from: 0, to: ex.bars - 1, loop: false, click: false, trainer: false, sound: ex.chords ? 'backing' : 'all' }, draw, self = this;
    var staff = S.staff !== false, names = S.names !== false, wait = null, mic = null, rec = null, showOpts = false, curKey = '';
    var maxFret = 4; ex.events.forEach(function (e) { e.notes.forEach(function (n) { if (n.fret > maxFret) maxFret = n.fret; }); });
    var range = ex.range || ex.events.reduce(function (r, e) { e.notes.forEach(function (n) { r = [Math.min(r[0], n.midi), Math.max(r[1], n.midi)]; }); return r; }, [127, 0]);
    var bars = ''; for (var i = 0; i < ex.bars; i++) bars += '<option value="' + i + '">' + (ex.firstBar + i) + '</option>';
    function opt(k, on) { return '<label class="tog"><input type="checkbox" data-o="' + k + '"' + (on ? ' checked' : '') + '><span>' + t(k) + '</span></label>'; }
    host.className = 'px' + (o.big ? ' big' : '');
    host.innerHTML =
      '<div class="px-h"><b>' + esc(L(ex.title)) + '</b>' + (o.big ? '' : '<a class="btn sm" href="#/' + inst.id + '/play/' + encodeURIComponent(ex.id) + '">' + t('big') + '</a>') + '</div>' +
      (ex.sight ? '<p class="sight small"><b>' + t('sight') + '</b> ' + t('sightText') + ' <button class="btn sm ghost unl">' + t('sightDone') + '</button></p>' : '') + '<div class="sheet" tabindex="0"></div><div class="inst"></div><div class="status" role="status" aria-live="polite"></div>' +
      '<div class="ctl"><button class="btn primary play">▶ ' + t('playBtn') + '</button>' + (inst.view === 'keyboard' && Midi.can ? '<button class="btn pianob">🎹 ' + t('poBtn') + '</button>' : '') +
      '<span class="spd"><button class="btn icon" data-s="-5" aria-label="' + t('slower') + '">−</button><output></output><button class="btn icon" data-s="5" aria-label="' + t('faster') + '">+</button></span>' +
      (ex.chords ? '<label class="barsel">' + t('sound') + ' <select data-snd><option value="backing">' + t('sBack') + '</option><option value="all">' + t('sAll') + '</option><option value="none">' + t('sNone') + '</option></select></label>' : '') +
      '<button class="btn own">' + t('ownPace') + '</button><button class="btn recb">● ' + t('recGrade') + '</button>' + MicPick.button('ghost') + (inst.view === 'keyboard' ? Midi.button('ghost') : '') + '<button class="btn ghost more" aria-expanded="false">' + t('options') + '</button></div>' +
      '<div class="opts" hidden>' + opt('loop') + opt('trainer') + opt('click') + (ex.osmd ? '<span class="barsel">' + t('size') + ' <button class="btn icon" data-z="-.1" aria-label="' + t('smaller') + '">−</button><button class="btn icon" data-z=".1" aria-label="' + t('larger') + '">+</button></span>' : opt('names', names)) + (!ex.osmd && inst.view === 'fretboard' ? opt('staff', staff) : '') +
      (ex.bars > 1 ? '<span class="barsel">' + t('bars') + ' <select data-b="from" aria-label="' + t('bars') + '">' + bars + '</select> ' + t('to') + ' <select data-b="to" aria-label="' + t('to') + '">' + bars + '</select></span>' : '') +
      (ex.audio ? '<a class="small" href="content/' + inst.id + '/' + esc(ex.audio) + '" download>' + t('mp3') + '</a>' : '') + '<p class="muted small">' + t('trainerTip') + '. ' + t('tapNote') + '</p></div>' + (ex.credit ? '<p class="credit small muted">' + (ex.where ? esc(ex.where) + ' ' : '') + esc(L(ex.credit)) + (ex.licenseUrl ? ' <a target="_blank" rel="license noopener" href="' + esc(ex.licenseUrl) + '">' + esc(ex.license) + '</a>' : '') + (ex.lib || ex.libraryId ? ' <a href="#/' + inst.id + '/play/' + esc(ex.lib || ex.libraryId) + '">' + t('wholeP') + '</a>' : '') + '</p>' : '') + '<div class="result" aria-live="polite"></div><div class="takes"></div>';
    var $ = function (q) { return host.querySelector(q); }, sheet = $('.sheet'), instEl = $('.inst'), status = $('.status'), playB = $('.play'), pianoB = $('.pianob'), ownB = $('.own'), recB = $('.recb'), out = $('output'), result = $('.result'), marks = null;
    if ($('[data-b=to]')) $('[data-b=to]').value = ex.bars - 1;

    host.querySelectorAll('[data-z]').forEach(function (b) { b.onclick = function () { S.sheetSize = Math.max(.5, Math.min(1.8, (S.sheetSize || 1) + +b.dataset.z)); Store.settings(); engrave(); }; });
    function engrave() {
      var w = sheet.clientWidth || 600, zoom = o.big ? Math.max(1.05, Math.min(1.35, w / 640)) : w > 700 ? 1.1 : 1;
      if (ex.osmd) { XmlScore.draw(ex, sheet, (S.sheetSize || 1) * (w < 520 ? .72 : o.big ? 1 : .9)); band = document.createElement('div'); band.className = 'band'; band.hidden = true; ex.box.appendChild(band); index(); curKey = ''; range_(); mark(marks); return; }
      draw = Music.score(ex, w - 2, { staff: staff, names: names, zoom: zoom, label: esc(L(ex.title)) }); sheet.innerHTML = draw.html; index(); curKey = ''; range_(); mark(marks);
    }
    // colour the notes after a grade
    function mark(state) { marks = state; sheet.querySelectorAll('.ev').forEach(function (g) { g.classList.remove('g-ok', 'g-miss', 'g-late', 'g-early'); if (state && state[g.dataset.i]) g.classList.add('g-' + state[g.dataset.i]); }); }
    var els = [], band = null;
    function index() { els = []; sheet.querySelectorAll('.ev').forEach(function (g) { (els[+g.dataset.i] = els[+g.dataset.i] || []).push(g); }); }
    function range_() { sheet.querySelectorAll('.ev').forEach(function (g) { var b = Music.barOf(ex, ex.events[+g.dataset.i].start); g.classList.toggle('dim', b < opts.from || b > opts.to); }); }
    function showInst(idx) {
      var ns = []; idx.forEach(function (i) { ns = ns.concat(ex.events[i].notes); });
      if (ex.view === 'none') return;
      if (inst.view === 'keyboard') instEl.innerHTML = Music.keyboard(ns.map(function (n) { return { midi: n.midi, label: n.lh || '', cls: n.hand === 'L' ? 'L' : 'R' }; }), range);
      else {
        // at rest: every place this piece uses, faint
        var idle = !ns.length, seen = {}, dots = [];
        (idle ? ex.events.reduce(function (a, e) { return a.concat(e.notes); }, []) : ns).forEach(function (n) { var k = n.string + ':' + n.fret; if (!seen[k]) { seen[k] = 1; dots.push({ string: n.string, fret: n.fret, label: Music.spell(n).name, cls: idle ? 'idle' : '' }); } });
        instEl.innerHTML = Music.fretboard(dots, maxFret);
      }
    }
    function light(idx, scroll) {
      var k = idx.join(); if (k === curKey) return; curKey = k;
      sheet.querySelectorAll('.ev.on').forEach(function (g) { g.classList.remove('on'); });
      idx.forEach(function (i) { (els[i] || []).forEach(function (g) { g.classList.add('on'); }); if (els[i] && scroll && !ex.osmd) follow(els[i][0].ownerSVGElement); });
      if (band) place(idx, scroll);
      showInst(idx);
    }
    // full scores: a coloured band over the notes that are sounding, and the page follows line by line
    function place(idx, scroll) {
      var gs = els[idx[idx.length - 1]]; band.hidden = !gs; if (!gs) return;
      var o0 = ex.box.getBoundingClientRect(), l = 1e9, r = 0, y = 0; gs.forEach(function (g) { var b = g.getBoundingClientRect(); l = Math.min(l, b.left); r = Math.max(r, b.right); y = (b.top + b.bottom) / 2 - o0.top; });
      var q = ex.lines.reduce(function (a, b) { var d = function (z) { return Math.max(z[0] - y, y - z[1], 0); }; return d(b) < d(a) ? b : a; });
      band.style.cssText = 'left:' + (l - o0.left - 4) + 'px;width:' + (r - l + 8) + 'px;top:' + (q[0] - 6) + 'px;height:' + (q[1] - q[0] + 12) + 'px';
      if (!scroll || sheet._l === q) return; sheet._l = q;
      if (o.big) sheet.scrollTo({ top: q[0] - 24, behavior: 'smooth' }); else { var b = band.getBoundingClientRect(); if (b.top < 60 || b.bottom > innerHeight - 90) scrollTo({ top: scrollY + b.top - innerHeight / 3, behavior: 'smooth' }); }
    }
    function follow(svg) {
      if (o.big) { if (sheet._l !== svg) { sheet._l = svg; sheet.scrollTo({ top: svg.offsetTop - sheet.offsetTop - 8, behavior: 'smooth' }); } }
      else { var r = svg.getBoundingClientRect(); if (sheet._l !== svg && (r.top < 60 || r.bottom > innerHeight - 90)) svg.scrollIntoView({ block: 'center', behavior: 'smooth' }); sheet._l = svg; }
    }
    function speed() { out.innerHTML = '<b>' + Math.round(opts.speed * 100) + '%</b><small>' + Math.round(ex.bpm * opts.speed) + ' bpm</small>'; out.title = t('bpm', { n: Math.round(ex.bpm * opts.speed) }); }
    var player = new Music.Player(ex, opts, {
      at: function (idx) { if (opts.piano) { if (!status.querySelector('.pon')) status.innerHTML = '<span class="pon">🎹 ' + t('poOn') + '</span>'; } else if (!rec) status.textContent = ''; else if (rec.from == null) { rec.from = (performance.now() - rec.t0) / 1000; say(t('recOn')); } light(idx, true); },
      count: function (n) { status.innerHTML = '<span class="count">' + n + '</span>'; },
      speed: speed, error: function () { status.textContent = t('sndErr'); },
      stop: function () { playB.innerHTML = '▶ ' + t('playBtn'); if (pianoB) { pianoB.textContent = '🎹 ' + t('poBtn'); if (status.querySelector('.pon')) status.textContent = ''; } if (status.querySelector('.count')) status.textContent = ''; light([]); showInst([]); if (!rec) keepAwake(false); }
    });
    this.review = function (take) { take.view = true; grade(take); };
    this.busy = function () { return player.playing || !!wait || !!rec; };
    this.stopAll = function () { player.stop(); endWait(); if (rec) rec.stop(); };
    this.destroy = function () { self.stopAll(); unKeys(); removeEventListener('realrun', heard); if (current === self) current = null; removeEventListener('resize', onSize); };
    this.play = play;
    function claim() { if (current && current !== self) current.stopAll(); current = self; keepAwake(true); }
    function play() { if (rec || locked) return; if (player.playing) return player.stop(); endWait(); claim(); sheet._l = null; playB.textContent = '■ ' + t('stop'); player.start(); }
    function again() { var p = opts.piano; player.stop(); if (p) pianoB.onclick(); else play(); }
    playB.onclick = function () { opts.hand = null; play(); };
    // the connected piano plays the sheet; without one, the button leads to the connection panel
    if (pianoB) pianoB.onclick = function () {
      if (rec || locked) return; if (player.playing) return player.stop(); if (!Midi.ready()) return Midi.open(); if (!Midi.sends()) { status.textContent = t('poNo'); return; }
      endWait(); claim(); sheet._l = null; opts.hand = null; opts.piano = true; pianoB.textContent = '■ ' + t('stop'); Out.start(function () { player.stop(); status.textContent = t('poLost'); }); player.start();
    };
    function say(x) { status.innerHTML = '<span class="reco"><i></i>' + x + '</span>'; }
    host.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { opts.speed = Math.max(.3, Math.min(1.5, Math.round((opts.speed + b.dataset.s / 100) * 100) / 100)); speed(); player.setTempo(); }; });
    $('.more').onclick = function () { showOpts = !showOpts; $('.opts').hidden = !showOpts; this.setAttribute('aria-expanded', showOpts); };
    host.querySelectorAll('[data-o]').forEach(function (c) {
      c.onchange = function () {
        var k = c.dataset.o;
        if (k === 'names' || k === 'staff') { S[k] = c.checked; names = S.names !== false; staff = S.staff !== false; Store.settings(); engrave(); return; }
        opts[k] = c.checked; if (k === 'trainer' && c.checked) { opts.loop = true; $('[data-o=loop]').checked = true; if (opts.speed >= 1) { opts.speed = .6; speed(); player.setTempo(); } }
        if (player.playing && k !== 'click') again();
      };
    });
    host.querySelectorAll('[data-b]').forEach(function (s) {
      s.onchange = function () {
        var a = +$('[data-b=from]').value, b = +$('[data-b=to]').value;
        if (a > b) { if (s.dataset.b === 'from') b = a; else a = b; $('[data-b=from]').value = a; $('[data-b=to]').value = b; }
        opts.from = a; opts.to = b; opts.loop = true; $('[data-o=loop]').checked = true; range_(); if (player.playing) again();
      };
    });
    if ($('[data-snd]')) $('[data-snd]').onchange = function () { opts.sound = this.value; if (this.value === 'none') { opts.click = true; $('[data-o=click]').checked = true; } };
    sheet.onclick = function (e) {
      if (player.playing || wait || rec || locked) return;
      var g = e.target.closest && e.target.closest('.ev'), best = 26;
      if (!g && ex.osmd) sheet.querySelectorAll('.ev').forEach(function (x) { var r = x.getBoundingClientRect(), d = Math.hypot(e.clientX - (r.left + r.right) / 2, e.clientY - Math.max(r.top, Math.min(r.bottom, e.clientY))); if (d < best) { best = d; g = x; } });
      if (!g) return;
      var i = +g.dataset.i; light([i]); ex.events[i].notes.forEach(function (n) { Music.playNote(ex.sound, n.midi, 2); });
    };
    instEl.onclick = function (e) { var k = e.target.closest && e.target.closest('.key'); if (k && !wait) Music.playNote(ex.sound, +k.dataset.m, 2); };

    // ---- my pace: wait until the right note is heard
    function endWait() { if (mic) mic.stop(); mic = null; if (!wait) return; wait = null; ownB.textContent = t('ownPace'); status.textContent = ''; light([]); showInst([]); if (!rec) keepAwake(false); }
    ownB.onclick = function () {
      if (rec) return; if (wait) return endWait();
      player.stop(); claim();
      var list = ex.events.map(function (e, i) { return i; }).filter(function (i) { var b = Music.barOf(ex, ex.events[i].start); return b >= opts.from && b <= opts.to; });
      wait = { list: list, k: 0, floor: 1, hits: 0, armed: true, heard: '' }; ownB.textContent = '■ ' + t('stop'); sheet._l = null;
      var show = function () {
        var i = wait.list[wait.k]; light([i], true);
        status.innerHTML = '<span>' + t('hear') + ': <b>' + ex.events[i].notes.map(function (n) { return esc(noteLabel(Music.spell(n).name)); }).join(' + ') + '</b></span> <span class="muted heard"></span> <button class="btn sm skip">' + t('skip') + '</button>';
        $('.skip').onclick = next;
      };
      var next = function () { if (++wait.k >= wait.list.length) { endWait(); status.innerHTML = '<b class="ok-ink">' + t('waitDone') + '</b>'; Music.chime(); return; } wait.hits = 0; show(); };
      if (inst.view === 'keyboard' && Midi.ready()) {
        // a chord counts when all of its keys were pressed since the last step
        var down = {}, un = Midi.listen(function (e) {
          if (!wait) return; if (!e.on) return; var want = ex.events[wait.list[wait.k]].notes, h = $('.heard'); if (h) h.textContent = want.some(function (n) { return n.midi === e.midi; }) ? '' : t('heard', { n: noteLabel(Music.nameOf(e.midi).replace('#', '♯')) });
          down[e.midi] = 1; if (want.every(function (n) { return down[n.midi]; })) { down = {}; next(); }
        });
        mic = { stop: un }; show(); return;
      }
      mic = new Music.Mic(function (hz, rms) {
        if (!wait) return;
        // a new pluck is a clear rise in loudness over the recent quietest level
        if (rms > .012 && rms > wait.floor * 1.7) wait.armed = true;
        wait.floor = Math.min(rms, wait.floor * 1.06 + 1e-5);
        if (!hz) { wait.hits = 0; return; }
        var m = Math.round(69 + 12 * Math.log2(hz / 440)), h = $('.heard'); if (h) h.textContent = t('heard', { n: noteLabel(Music.nameOf(m).replace('#', '♯')) });
        var want = ex.events[wait.list[wait.k]].notes, prev = wait.k ? ex.events[wait.list[wait.k - 1]].notes : [];
        var same = function (n) { return n.midi % 12 === m % 12 && Math.abs(n.midi - m) <= 12; };
        if (want.some(same) && (wait.armed || !prev.some(same))) { if (++wait.hits >= 2) { wait.armed = false; wait.floor = rms; next(); } } else wait.hits = 0;
      });
      status.textContent = t('waitText');
      mic.start().then(function () { if (wait) show(); }).catch(function (e) { endWait(); status.textContent = t('micErr'); MicPick.open(e); });
    };

    // sight-reading: the sound stays off until the first try
    var locked = false;
    function lock(on) { locked = on; playB.disabled = ownB.disabled = on; if (pianoB) pianoB.disabled = on; var p = $('.sight'); if (p) p.hidden = !on; }
    if (ex.sight) { lock(!P.grades[inst.id + '/' + ex.id]); $('.unl').onclick = function () { lock(false); }; }

    // ---- recording, and the grade worked out from it on this device
    var key = inst.id + '/' + ex.id, busy = false;
    function takes() {
      Takes.mine().then(function (all) {
        var box = $('.takes'); if (!box) return; all = all.filter(function (x) { return x.key === key; }); if (locked && all.length) lock(false);
        takeList(box, all.reverse().slice(0, 5), takes, grade);
      });
    }
    // a recording that was left before its grade was ready is graded when the piece is opened again
    function catchUp() { if (o.view) return; Takes.mine().then(function (l) { var x = l.filter(function (z) { return z.key === key; }).pop(); if (x && x.score == null && !x.none && x.from != null && Store.day(new Date(x.at)) === Store.day() && host.isConnected && !busy && !rec && P.takes[x.rid]) grade(x); }).catch(function () {}); }
    recB.onclick = function () {
      if (rec) return rec.stop(); if (busy) return; if (!App.known()) return App.ready(recB.onclick);
      var cable = inst.view === 'keyboard' && Midi.ready(), keys = [], un = null;
      if (!window.MediaRecorder || !cable && !navigator.mediaDevices) return MicPick.open(new Error('unsupported'));
      player.stop(); endWait(); claim(); busy = true; result.innerHTML = ''; mark(null); Music.audio();
      // the count-in clicks, then the app stays silent so that only the player is heard
      var was = { sound: opts.sound, click: opts.click, loop: opts.loop, trainer: opts.trainer }, range = [opts.from, opts.to];
      function restore() { for (var k in was) opts[k] = was[k]; }
      Grade.load().catch(function () {});
      if (!cable) Music.setMic(true);
      (cable ? Midi.stream() : MicPick.stream()).then(function (st) {
        var chunks = [], mr = new MediaRecorder(st, { audioBitsPerSecond: 64000 }), me = rec = { t0: performance.now(), from: null, stop: function () { if (mr.state !== 'inactive') mr.stop(); } }, limit;
        busy = false; if (cable || Listen.on()) Real.recording(true);
        mr.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
        mr.onstart = function () { me.t0 = performance.now(); if (cable) { var down = {}; un = Midi.listen(function (e) { var s = (e.at - me.t0) / 1000; if (e.on) { keys.push(down[e.midi] = [s, .1, e.midi, Math.round(e.vel * 100)]); } else if (down[e.midi]) { down[e.midi][1] = Math.round((s - down[e.midi][0]) * 1000) / 1000; delete down[e.midi]; } }); } opts.sound = 'none'; opts.click = opts.loop = opts.trainer = false; sheet._l = null; player.start(); };
        mr.onstop = function () {
          clearTimeout(limit); var secs = (performance.now() - me.t0) / 1000;
          rec = null; if (un) un(); Real.recording(false); player.stop(); restore(); if (st.end) st.end(); st.getTracks().forEach(function (x) { x.stop(); }); Music.setMic(false);
          recB.textContent = '● ' + t('recGrade'); recB.classList.remove('danger'); playB.disabled = ownB.disabled = locked; if (pianoB) pianoB.disabled = locked; status.textContent = ''; keepAwake(false);
          if (me.from == null || secs - me.from < 1 || !chunks.length) { status.textContent = t('recShort'); return; }
          var take = { rid: Store.rid(), who: S.who, name: ex.own ? L(ex.title) : undefined, key: key, title: ex.title, at: Date.now(), secs: Math.round(secs - me.from), from: Math.max(0, me.from - .25), a: range[0], b: range[1], blob: new Blob(chunks, { type: mr.mimeType }) }; if (cable) take.keys = keys.filter(function (n) { return n[0] >= take.from - .5; });
          Day.recorded(key); Takes.share(take);
          Takes.add(take).then(function (id) { take.id = id; }).catch(function () {}).then(function () { takes(); grade(take); });
        };
        mr.start(); limit = setTimeout(me.stop, 12 * 60000); recB.textContent = '■ ' + t('recStop'); recB.classList.add('danger'); playB.disabled = ownB.disabled = true; if (pianoB) pianoB.disabled = true;
      }).catch(function (e) { busy = false; rec = null; restore(); Music.setMic(false); keepAwake(false); status.textContent = t('micErr'); MicPick.open(e); });
    };
    function grade(take) {
      if (busy || rec) return; busy = true; mark(null);
      var a = take.a || 0, b = take.b == null ? ex.bars - 1 : take.b, tick = function (x) { var p = result.querySelector('progress'); if (p) p.value = x; };
      result.innerHTML = '<div class="grade"><p>' + t('grading') + '</p><progress max="1" value="0"></progress></div>'; result.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      (take.keys ? Promise.resolve().then(function () { return take.keys.length > 1 ? Grade.keys(take.keys, ex, a, b) : { heard: 0 }; }) : take.blob.arrayBuffer().then(function (d) { return new Promise(function (ok, no) { Music.audio().decodeAudioData(d, ok, no); }); })
        .then(function (buf) { return Grade.run(buf, take.from || 0, ex, a, b, tick); }))
        .then(function (r) {
          busy = false; var here = host.isConnected; if (S.who !== take.who && !take.view) return;
          if (r.heard < 2) { take.none = 1; if (take.id && !take.view) Takes.put(take).catch(function () {}); if (here) result.innerHTML = '<div class="grade"><p>' + t(take.keys ? 'miEmpty' : 'heardNone') + '</p></div>'; return; }
          var whole = a === 0 && b === ex.bars - 1;
          var fresh = take.score == null && !take.view; if (fresh) {
            take.score = r.score; r.exact = !!take.keys; var mt = P.takes[take.rid]; if (mt) { mt.score = r.score; mt.sum = Coach.facts(r, ex, a, b, whole); mt.t = Date.now(); Store.progress(true); Sync.changed(true); } if (take.id) Takes.put(take).then(takes).catch(function () {});
            if (whole) { var g = P.grades[key] || { best: 0, n: {}, h: [] }; r.up = g.best && r.score > g.best ? r.score - g.best : 0; g.best = Math.max(g.best, r.score); g.last = r.score; g.n[S.device] = (g.n[S.device] || 0) + 1; g.t = take.at; if (ex.own) g.name = L(ex.title); g.h = (g.h || []).concat([[take.at, r.score]]).slice(-30); P.grades[key] = g; Store.progress(); }
          }
          if (!here) return; r.exact = !!take.keys; mark(r.state); show(r, a, b, whole, fresh);
        }).catch(function (e) { console.warn(e); busy = false; if (host.isConnected) result.innerHTML = '<div class="grade"><p>' + t(navigator.onLine ? 'gradeErr' : 'gradeOff') + '</p></div>'; });
    }
    // one button of the short exercise: set the player up, then play or record
    var fix = null, fast = 1;
    function set(a, b, sp, x) {
      player.stop(); endWait(); opts.from = a; opts.to = b; opts.speed = sp; opts.hand = null; opts.loop = opts.click = opts.trainer = false; opts.sound = ex.chords && !(x && x.sound) ? 'backing' : 'all'; for (var k in x || {}) opts[k] = x[k];
      ['loop', 'click', 'trainer'].forEach(function (k) { $('[data-o=' + k + ']').checked = opts[k]; }); if ($('[data-b=from]')) { $('[data-b=from]').value = a; $('[data-b=to]').value = b; } if ($('[data-snd]')) $('[data-snd]').value = opts.sound; speed(); range_();
    }
    function act(d) {
      if (rec || busy) return; var f = fix, w = ex.bars - 1; sheet.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (d === 'hear') set(f.a, f.b, f.speed, { sound: 'all' }); else if (d === 'clap') set(f.a, f.b, f.speed, { sound: 'none', click: true, loop: true }); else if (d === 'R' || d === 'L') set(f.a, f.b, f.speed, { sound: 'all', hand: d, loop: true });
      else if (d === 'loop') set(f.a, f.b, f.speed, { sound: 'all', loop: true, click: true }); else if (d === 'rec') { set(f.a, f.b, f.speed); mark(null); return recB.onclick(); }
      else if (d === 'whole') { set(0, w, f ? Math.max(.6, f.speed) : 1); mark(null); return recB.onclick(); }
      else if (d === 'slow') set(0, w, .6, { sound: 'all', loop: true, click: true }); else if (d === 'click') set(0, w, .8, { loop: true, click: true }); else if (d === 'faster') set(0, w, Math.max(.6, Math.min(1, fast || 1)), { sound: 'all', loop: true });
      play();
    }
    function wire(el) { el.querySelectorAll('[data-do]').forEach(function (x) { x.onclick = function () { act(x.dataset.do); }; }); }
    function showFix(head) { result.innerHTML = '<div class="grade">' + head + Coach.drill(ex, inst, fix) + '</div>'; wire(result); }
    function keep(f) { f.t = Date.now(); f.f0 = ex.firstBar; P.focus[key] = f; Store.progress(); }
    function show(r, a, b, whole, fresh, auto) {
      var stars = r.score >= 90 ? 3 : r.score >= 75 ? 2 : r.score >= 60 ? 1 : 0, g = P.grades[key], c = Coach.look(r, ex, a, b), tried = !whole && fix && fix.a === a && fix.b === b, say2 = '', btn = '';
      function b1(d, x, p) { return '<button class="btn' + (p === false ? '' : ' primary') + '" data-do="' + d + '">' + x + '</button>'; }
      if (tried) { var v = fresh ? Coach.verdict(r, fix) : r.score >= 80 ? 'dOk' : 'dAgain'; say2 = t(v, { n: Coach.barName(ex, a, b), p: Math.round(fix.speed * 100) }); if (fresh) keep(fix); btn = v === 'dAgain' ? '' : b1('whole', '● ' + t('dWhole')); }
      else {
        if (whole || c.fix) fix = c.fix ? c.fix : null;
        if (whole && fresh && !c.unsure) { if (c.fix) keep(c.fix); else if (P.focus[key]) { P.focus[key].ok = true; keep(P.focus[key]); } }
        say2 = t('n_' + c.next); fast = r.bpm / ex.bpm + .1; btn = c.next === 'slow' ? b1('slow', '▶ ' + t('nbSlow'), !c.fix) : c.next === 'click' ? b1('click', '▶ ' + t('nbClick')) : c.next === 'faster' ? b1('faster', '▶ ' + t('nbFast')) : c.next === 'on' ? '' : c.next === 'fix' ? '' : b1('whole', '● ' + t('dWhole'));
      }
      var drill = fix && (!tried || say2 && !fix.ok && fix.tries < 3);
      result.innerHTML = '<div class="grade">' + (auto ? '<p class="small muted">' + (r.exact ? '🎹 ' + t('rlAuto') : '🎤 ' + t('lsAuto')) + '</p>' : '') + '<div class="gtop"><div class="gnum"><b>' + r.score + '</b><small>/100</small></div><div><div class="stars" aria-hidden="true">' + [1, 2, 3].map(function (n) { return '<i' + (n <= stars ? ' class="on"' : '') + '>★</i>'; }).join('') + '</div><b>' + t('g' + stars) + '</b>' + (whole && g ? '<div class="small muted">' + (r.up ? '<b class="ok-ink">🎉 ' + t('gmBest', { n: r.up }) + '</b> ' : '') + t('best', { n: g.best }) + '</div>' : !whole ? '<div class="small muted">' + t('partOnly', { a: ex.firstBar + a, b: ex.firstBar + b }) + '</div>' : '') + '</div></div>' +
        (c.good.length ? '<p class="cgood"><b>' + t('cGood') + '</b> ' + c.good.join(' ') + '</p>' : '') + (c.probs.length ? '<div class="cfix"><b>' + t('cFix') + '</b><ul>' + c.probs.map(function (x) { return '<li>' + (x.n ? '<b>' + t('cBar1', { n: x.n }) + ':</b> ' : '') + x.html + '</li>'; }).join('') + '</ul></div>' : '') +
        '<p class="cnext"><b>' + t('cNext') + '</b> ' + say2 + '</p>' + (btn ? '<div class="row nomt">' + btn + '</div>' : '') + (drill ? Coach.drill(ex, inst, fix) + (whole ? '<p class="small">' + t('dThen') + ' <button class="btn sm" data-do="whole">● ' + t('dWhole') + '</button></p>' : '') : '') +
        '<details class="more"><summary>' + t('gMore') + '</summary><div class="gbits"><span>' + t('gNotes') + ' <b>' + r.right + '/' + r.total + '</b></span><span>' + t('gTime') + ' <b>' + r.timing + '%</b></span>' + (r.bpm ? '<span>' + t('gTempo') + ' <b>' + r.bpm + '</b> <small class="muted">(' + t('gTarget', { n: ex.bpm }) + ')</small></span>' : '') + (r.extra ? '<span>' + t('gExtra') + ' <b>' + r.extra + '</b></span>' : '') + '</div></details>' +
        '<p class="legend small"><span class="l-ok">' + t('lOk') + '</span><span class="l-miss">' + t('lMiss') + '</span><span class="l-late">' + t('lLate') + '</span></p><div class="row">' + (P.set.ask === false ? '' : '<button class="btn askb">' + t('ask') + '</button>') + '<button class="btn ghost clr">' + t('clear') + '</button></div><p class="small muted">' + t(r.exact ? 'miGrade' : 'gradeNote') + '</p></div>';
      wire(result); result.querySelector('.clr').onclick = function () { mark(null); result.innerHTML = ''; };
      if (P.set.ask !== false) result.querySelector('.askb').onclick = function () { askAI(question(ex, inst, r, a, b)); };
      if (!auto) result.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    // this piece was played on a connected piano without the record button: its grade appears after a short pause
    function heard(e) { var x = e.detail, f = x.full; if (x.k !== key || x.h || o.view || rec || busy || wait || player.playing || !host.isConnected) return; var had = fix; if (!x.w) fix = had && had.a === f.a && had.b === f.b ? had : null; f.r.up = f.up || 0; mark(f.r.state); show(f.r, f.a, f.b, !!x.w, false, true); if (locked) lock(false); }
    if (inst.view === 'keyboard') { Real.meet(key, ex, host); addEventListener('realrun', heard); }
    // show the keys of a connected piano on the drawn keyboard
    var unKeys = inst.view === 'keyboard' ? Midi.listen(function (e) { var k = instEl.querySelector('.key[data-m="' + e.midi + '"]'); if (k) k.classList.toggle('dn', e.on); }) : function () {};
    var lastW = innerWidth, onSize = function () { if (innerWidth !== lastW) { lastW = innerWidth; engrave(); } };
    addEventListener('resize', onSize);
    engrave(); showInst([]); speed(); takes(); catchUp();
    if (o.fix) { fix = Object.assign({}, o.fix, { tries: 0 }); set(fix.a, fix.b, fix.speed); showFix('<p>' + t('dFrom', { n: Coach.barName(ex, fix.a, fix.b) }) + '</p>'); }
  };

  // the words sent to the learner's own chat: results only, nothing about the person
  function question(ex, inst, r, a, b) {
    var bars = {}; Object.keys(r.state).forEach(function (i) {
      if (r.state[i] === 'ok') return; var e = ex.events[i], n = ex.firstBar + Music.barOf(ex, e.start);
      (bars[n] = bars[n] || []).push(e.notes.map(function (x) { return Music.spell(x).name; }).join('+') + ' ' + t('q_' + r.state[i]));
    });
    var l = Object.keys(bars).map(function (n) { return t('qBar', { n: n }) + ': ' + bars[n].slice(0, 6).join(', '); }), text = l.slice(0, 12).join('\n');
    return t('qText', { inst: L(inst.name), title: L(ex.title), a: ex.firstBar + a, b: ex.firstBar + b, score: r.score, right: r.right, total: r.total, tim: r.timing, extra: r.extra, bpm: r.bpm || '?', want: ex.bpm }) + '\n' + (text ? t('qProblems') + '\n' + text + (l.length > 12 ? '\n…' : '') : t('qNone')) + '\n\n' + t('qAsk');
  }
  function copy(area) {
    var old = function () { area.focus(); area.select(); try { return document.execCommand('copy'); } catch (e) { return false; } };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(area.value).then(function () { return true; }, old) : Promise.resolve(old());
  }
  // opens the learner's own chat app in a new tab; there is no login, key or connection here
  window.askAI = function (text) {
    var AI = [['ChatGPT', 'https://chatgpt.com/', '?q='], ['Gemini', 'https://gemini.google.com/app', ''], ['Claude', 'https://claude.ai/new', '?q=']];
    dialog('<h2>' + t('ask') + '</h2><p>' + t('askHow') + '</p><textarea rows="9" aria-label="' + t('ask') + '"></textarea><div class="row">' + AI.map(function (x, i) { return '<a class="btn' + (i ? '' : ' primary') + ' stay" target="_blank" rel="noopener noreferrer" data-ai="' + i + '" href="' + x[1] + '">' + t('openIn', { n: x[0] }) + ' ↗</a>'; }).join('') + '<button class="btn" data-copy>' + t('copy') + '</button>' + (navigator.share ? '<button class="btn" data-share>' + t('share') + '</button>' : '') + '</div><p role="status" class="ok-ink"></p><p class="small muted">' + t('askNote') + '</p><div class="row center"><button class="btn ghost" data-x>' + t('close') + '</button></div>');
    var m = document.getElementById('modal'), area = m.querySelector('textarea'), msg = m.querySelector('[role=status]'); area.value = text;
    function copied(ok) { msg.textContent = t(ok ? 'copied' : 'copyBad'); }
    m.querySelectorAll('[data-ai]').forEach(function (l) { l.onclick = function (e) { if (!navigator.onLine) { e.preventDefault(); msg.textContent = t('askOff'); return; } var x = AI[+l.dataset.ai]; l.href = x[1] + (x[2] ? x[2] + encodeURIComponent(area.value) : ''); copy(area).then(copied); }; });
    m.querySelector('[data-copy]').onclick = function () { copy(area).then(copied); };
    if (navigator.share) m.querySelector('[data-share]').onclick = function () { navigator.share({ text: area.value }).catch(function () {}); };
    m.querySelector('[data-x]').onclick = function () { m.innerHTML = ''; };
  };

  window.takeList = function (box, list, again, grade) {
    box.innerHTML = list.length ? '<h4>' + t('recs') + '</h4>' + list.map(function (x) { return '<div class="take" data-id="' + x.id + '"><span class="small">' + esc(L(x.title)) + ' · ' + new Date(x.at).toLocaleString(S.lang === 'vi' ? 'vi' : 'en', { dateStyle: 'medium', timeStyle: 'short' }) + (Sync.on() && (P.takes[x.rid] || {}).up ? ' · ' + t('sent') : '') + (x.score != null ? ' · <b>' + x.score + '/100</b>' : '') + '</span><audio controls preload="none"></audio><span>' + (/\/free-/.test(x.key) ? '' : grade ? '<button class="btn sm gr">' + t(x.score != null ? 'seeGrade' : 'getGrade') + '</button>' : '<a class="btn sm" href="#/' + x.key.replace('/', '/play/') + '">' + t('open') + '</a>') + '<button class="btn sm ghost dl">' + t('del') + '</button></span></div>'; }).join('') + '<p class="muted small">' + t(Sync.on() ? 'recShared' : 'recNote') + '</p>' : '';
    list.forEach(function (x) {
      var d = box.querySelector('[data-id="' + x.id + '"]'), b = d.querySelector('.dl'); if (d.querySelector('.gr')) d.querySelector('.gr').onclick = function () { grade(x); }; d.querySelector('audio').src = URL.createObjectURL(x.blob);
      b.onclick = function () { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = t('delSure'); return; } Takes.unshare(x.rid); Takes.del(x.id).then(again); };
    });
  };
})();
