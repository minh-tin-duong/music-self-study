/* The practice widget: sheet music, live fretboard or keyboard, player controls, "my pace" listening and recording. */
(function () {
  'use strict';
  var current = null;                                   // only one widget makes sound at a time
  var lock = null;
  window.keepAwake = function (on) {
    if (on && !lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }).catch(function () {});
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
      '<div class="sheet" tabindex="0"></div><div class="inst"></div><div class="status" role="status" aria-live="polite"></div>' +
      '<div class="ctl"><button class="btn primary play">▶ ' + t('playBtn') + '</button>' +
      '<span class="spd"><button class="btn icon" data-s="-5" aria-label="' + t('slower') + '">−</button><output></output><button class="btn icon" data-s="5" aria-label="' + t('faster') + '">+</button></span>' +
      (ex.chords ? '<label class="barsel">' + t('sound') + ' <select data-snd><option value="backing">' + t('sBack') + '</option><option value="all">' + t('sAll') + '</option><option value="none">' + t('sNone') + '</option></select></label>' : '') +
      '<button class="btn own">' + t('ownPace') + '</button><button class="btn recb">● ' + t('rec') + '</button><button class="btn ghost more" aria-expanded="false">' + t('options') + '</button></div>' +
      '<div class="opts" hidden>' + opt('loop') + opt('trainer') + opt('click') + opt('names', names) + (inst.view === 'fretboard' ? opt('staff', staff) : '') +
      (ex.bars > 1 ? '<span class="barsel">' + t('bars') + ' <select data-b="from" aria-label="' + t('bars') + '">' + bars + '</select> ' + t('to') + ' <select data-b="to" aria-label="' + t('to') + '">' + bars + '</select></span>' : '') +
      (ex.audio ? '<a class="small" href="content/' + inst.id + '/' + esc(ex.audio) + '" download>' + t('mp3') + '</a>' : '') + '<p class="muted small">' + t('trainerTip') + '. ' + t('tapNote') + '</p></div><div class="takes"></div>';
    var $ = function (q) { return host.querySelector(q); }, sheet = $('.sheet'), instEl = $('.inst'), status = $('.status'), playB = $('.play'), ownB = $('.own'), recB = $('.recb'), out = $('output');
    if ($('[data-b=to]')) $('[data-b=to]').value = ex.bars - 1;

    function engrave() {
      var w = sheet.clientWidth || 600, zoom = o.big ? Math.max(1.05, Math.min(1.35, w / 640)) : w > 700 ? 1.1 : 1;
      draw = Music.score(ex, w - 2, { staff: staff, names: names, zoom: zoom, label: esc(L(ex.title)) }); sheet.innerHTML = draw.html; curKey = ''; range_();
    }
    function range_() { sheet.querySelectorAll('.ev').forEach(function (g) { var b = Math.floor(ex.events[+g.dataset.i].start / ex.bpb + 1e-6); g.classList.toggle('dim', b < opts.from || b > opts.to); }); }
    function showInst(idx) {
      var ns = []; idx.forEach(function (i) { ns = ns.concat(ex.events[i].notes); });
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
      idx.forEach(function (i) { var g = sheet.querySelector('.ev[data-i="' + i + '"]'); if (g) { g.classList.add('on'); if (scroll) follow(g.ownerSVGElement); } });
      showInst(idx);
    }
    function follow(svg) {
      if (o.big) { if (sheet._l !== svg) { sheet._l = svg; sheet.scrollTo({ top: svg.offsetTop - sheet.offsetTop - 8, behavior: 'smooth' }); } }
      else { var r = svg.getBoundingClientRect(); if (sheet._l !== svg && (r.top < 60 || r.bottom > innerHeight - 90)) svg.scrollIntoView({ block: 'center', behavior: 'smooth' }); sheet._l = svg; }
    }
    function speed() { out.innerHTML = '<b>' + Math.round(opts.speed * 100) + '%</b><small>' + Math.round(ex.bpm * opts.speed) + ' bpm</small>'; out.title = t('bpm', { n: Math.round(ex.bpm * opts.speed) }); }
    var player = new Music.Player(ex, opts, {
      at: function (idx) { status.textContent = ''; light(idx, true); },
      count: function (n) { status.innerHTML = '<span class="count">' + n + '</span>'; },
      speed: speed, error: function () { status.textContent = t('sndErr'); },
      stop: function () { playB.innerHTML = '▶ ' + t('playBtn'); if (!status.querySelector || status.querySelector('.count')) status.textContent = ''; light([]); showInst([]); if (!rec) keepAwake(false); }
    });
    this.busy = function () { return player.playing || !!wait || !!rec; };
    this.stopAll = function () { player.stop(); endWait(); if (rec) rec.stop(); };
    this.destroy = function () { self.stopAll(); if (current === self) current = null; removeEventListener('resize', onSize); };
    this.play = play;
    function claim() { if (current && current !== self) current.stopAll(); current = self; keepAwake(true); }
    function play() { if (player.playing) return player.stop(); endWait(); claim(); sheet._l = null; playB.textContent = '■ ' + t('stop'); player.start(); }
    playB.onclick = play;
    host.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { opts.speed = Math.max(.3, Math.min(1.5, Math.round((opts.speed + b.dataset.s / 100) * 100) / 100)); speed(); player.setTempo(); }; });
    $('.more').onclick = function () { showOpts = !showOpts; $('.opts').hidden = !showOpts; this.setAttribute('aria-expanded', showOpts); };
    host.querySelectorAll('[data-o]').forEach(function (c) {
      c.onchange = function () {
        var k = c.dataset.o;
        if (k === 'names' || k === 'staff') { S[k] = c.checked; names = S.names !== false; staff = S.staff !== false; Store.settings(); engrave(); return; }
        opts[k] = c.checked; if (k === 'trainer' && c.checked) { opts.loop = true; $('[data-o=loop]').checked = true; if (opts.speed >= 1) { opts.speed = .6; speed(); player.setTempo(); } }
        if (player.playing && k !== 'click') { player.stop(); play(); }
      };
    });
    host.querySelectorAll('[data-b]').forEach(function (s) {
      s.onchange = function () {
        var a = +$('[data-b=from]').value, b = +$('[data-b=to]').value;
        if (a > b) { if (s.dataset.b === 'from') b = a; else a = b; $('[data-b=from]').value = a; $('[data-b=to]').value = b; }
        opts.from = a; opts.to = b; opts.loop = true; $('[data-o=loop]').checked = true; range_(); if (player.playing) { player.stop(); play(); }
      };
    });
    if ($('[data-snd]')) $('[data-snd]').onchange = function () { opts.sound = this.value; if (this.value === 'none') { opts.click = true; $('[data-o=click]').checked = true; } };
    sheet.onclick = function (e) {
      var g = e.target.closest && e.target.closest('.ev'); if (!g || player.playing || wait) return;
      var i = +g.dataset.i; light([i]); ex.events[i].notes.forEach(function (n) { Music.playNote(ex.sound, n.midi, 2); });
    };
    instEl.onclick = function (e) { var k = e.target.closest && e.target.closest('.key'); if (k && !wait) Music.playNote(ex.sound, +k.dataset.m, 2); };

    // ---- my pace: wait until the right note is heard
    function endWait() { if (mic) mic.stop(); mic = null; if (!wait) return; wait = null; ownB.textContent = t('ownPace'); status.textContent = ''; light([]); showInst([]); if (!rec) keepAwake(false); }
    ownB.onclick = function () {
      if (wait) return endWait();
      player.stop(); claim();
      var list = ex.events.map(function (e, i) { return i; }).filter(function (i) { var b = Math.floor(ex.events[i].start / ex.bpb + 1e-6); return b >= opts.from && b <= opts.to; });
      wait = { list: list, k: 0, floor: 1, hits: 0, armed: true, heard: '' }; ownB.textContent = '■ ' + t('stop'); sheet._l = null;
      var show = function () {
        var i = wait.list[wait.k]; light([i], true);
        status.innerHTML = '<span>' + t('hear') + ': <b>' + ex.events[i].notes.map(function (n) { return esc(noteLabel(Music.spell(n).name)); }).join(' + ') + '</b></span> <span class="muted heard"></span> <button class="btn sm skip">' + t('skip') + '</button>';
        $('.skip').onclick = next;
      };
      var next = function () { if (++wait.k >= wait.list.length) { endWait(); status.innerHTML = '<b class="ok-ink">' + t('waitDone') + '</b>'; Music.chime(); return; } wait.hits = 0; show(); };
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
      mic.start().then(function () { if (wait) show(); }).catch(function () { endWait(); status.textContent = t('micErr'); });
    };

    // ---- recording
    var mine = 'takes' + ex.id;
    function takes() {
      Takes.all().then(function (all) {
        var l = all.filter(function (x) { return x.key === inst.id + '/' + ex.id; }).reverse().slice(0, 5), box = $('.takes'); if (!box) return;
        takeList(box, l, takes); box.id = mine;
      });
    }
    recB.onclick = function () {
      if (rec) return rec.stop();
      if (!window.MediaRecorder || !navigator.mediaDevices) { status.textContent = t('micErr'); return; }
      player.stop(); endWait(); claim();
      Music.setMic(true);
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (st) {
        var chunks = [], mr = new MediaRecorder(st), t0 = Date.now();
        rec = { stop: function () { if (mr.state !== 'inactive') mr.stop(); } };
        mr.ondataavailable = function (e) { chunks.push(e.data); };
        mr.onstop = function () {
          st.getTracks().forEach(function (x) { x.stop(); }); Music.setMic(false); rec = null; recB.textContent = '● ' + t('rec'); recB.classList.remove('danger'); status.textContent = ''; keepAwake(false);
          Takes.add({ key: inst.id + '/' + ex.id, title: ex.title, at: Date.now(), secs: Math.round((Date.now() - t0) / 1000), blob: new Blob(chunks, { type: mr.mimeType }) }).then(takes);
        };
        mr.start(); recB.textContent = '■ ' + t('recStop'); recB.classList.add('danger');
      }).catch(function () { Music.setMic(false); status.textContent = t('micErr'); });
    };
    var lastW = innerWidth, onSize = function () { if (innerWidth !== lastW) { lastW = innerWidth; engrave(); } };
    addEventListener('resize', onSize);
    engrave(); showInst([]); speed(); takes();
  };

  window.takeList = function (box, list, again) {
    box.innerHTML = list.length ? '<h4>' + t('recs') + '</h4>' + list.map(function (x) { return '<div class="take" data-id="' + x.id + '"><span class="small">' + esc(L(x.title)) + ' · ' + new Date(x.at).toLocaleString(S.lang === 'vi' ? 'vi' : 'en', { dateStyle: 'medium', timeStyle: 'short' }) + '</span><audio controls preload="none"></audio><button class="btn sm ghost">' + t('del') + '</button></div>'; }).join('') + '<p class="muted small">' + t('recNote') + '</p>' : '';
    list.forEach(function (x) {
      var d = box.querySelector('[data-id="' + x.id + '"]'), b = d.querySelector('button'); d.querySelector('audio').src = URL.createObjectURL(x.blob);
      b.onclick = function () { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = t('delSure'); return; } Takes.del(x.id).then(again); };
    });
  };
})();
