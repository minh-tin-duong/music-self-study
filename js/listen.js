/* A practice session heard through the microphone, for devices that cannot read the piano's keys (iPhone, iPad, an acoustic piano).
   One press starts it; it never starts by itself. The sound is turned into notes on this device, a few seconds at a time, and the notes go the same way
   as the keys of a connected piano (js/real.js): minutes with real playing, pieces found, grades. The sound itself is thrown away, except for
   the best whole run of each piece, which becomes a normal recording. Talking in the room is not kept.
   On the pages of a guitar only the time with playing is counted (Music.Ear): no notes and no sound are kept. */
(function () {
  'use strict';
  var V = (document.currentScript.src.match(/v=([^&]+)/) || [0, '1'])[1], RATE = 16000, KEEP = 20 * 60, IDLE = 15 * 60000;
  var st = null, track = null, src = null, node = null, off = null, who = '', state = '', t0 = 0, note = '', noteT = 0;
  var q = [], lim = 0, hadLoud = false, loudAt = 0, floor = .01, lastEnd = 0, busy = null, musicAt = 0, startAt = 0, video = {}, deafTo = 0, hiddenAt = 0, seen = 0;
  var tape = [];                                         // the last 20 minutes at 16 kHz, 8 bits (mu-law), only in memory

  // ------------------------------------------------------------------ is the app itself making sound? Then nothing is listened to
  function noisy() {
    if (App.video || Out.deaf() || Music.sounding() || Real.sounding() || isPractising('app') || videoOn()) return true;
    return [].some.call(document.querySelectorAll('audio,video'), function (a) { return !a.paused && !a.muted; });
  }
  // YouTube's player tells the page whether it is playing, once it is asked
  addEventListener('message', function (e) {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return; var d; try { d = JSON.parse(e.data); } catch (x) { return; }
    var s = d.event === 'onStateChange' ? d.info : d.info && d.info.playerState; if (typeof s !== 'number') return;
    [].forEach.call(document.querySelectorAll('.yt iframe'), function (f) { if (f.contentWindow === e.source) video[f.src] = { el: f, on: s === 1 || s === 3 }; });
  });
  // a video on the page that has not answered yet begins by itself, so it counts as playing
  function videoOn() { var l = document.querySelectorAll('.yt iframe'); if (l.length) askVideos(); return [].some.call(l, function (f) { var v = video[f.src]; return !v || v.el !== f || v.on; }); }
  function askVideos() { [].forEach.call(document.querySelectorAll('.yt iframe'), function (f) { if (!video[f.src] || video[f.src].el !== f) try { f.contentWindow.postMessage('{"event":"listening","id":1,"channel":"widget"}', 'https://www.youtube-nocookie.com'); } catch (e) { /* not loaded yet */ } }); }

  // the page belongs to an instrument that no cable can hear
  function strings() { return !!Clock.course && Clock.course.view !== 'keyboard'; }
  // the ear (js/music.js) tells playing from talking and noise, also when it is quiet or slow. It runs the clock, live; earMs: playing in the present stretch
  var ear = null, earMs = 0, top = 0, log = [];

  // ------------------------------------------------------------------ sound in, a block of 4096 samples at a time
  function block(b, at, sr) {
    var ms = b.length / sr * 1000, r = 0, i, deaf = Date.now() < deafTo || noisy(); if (deaf && Date.now() >= deafTo - 200) deafTo = Date.now() + 500;
    if (lastEnd && at - lastEnd > 250) { flush(true); lim = at; q = []; } else if (!lastEnd) lim = at; lastEnd = at + ms; seen = Date.now();
    ear = ear || new Music.Ear(); var heard = ear.push(deaf ? new Float32Array(b.length) : b, sr, lastEnd);
    if (heard) { loudAt = heard; musicAt = Date.now(); earMs += ms; Real.touch(heard, strings()); }
    if (strings()) { if (lim < at && (hadLoud || q.length)) flush(); q = []; hadLoud = false; lim = lastEnd; earMs = 0; return; }
    if (heard) hadLoud = true;
    if (deaf) b = new Float32Array(b.length); else { for (i = 0; i < b.length; i += 2) r += b[i] * b[i]; r = Math.sqrt(r / (b.length / 2)); }
    if (!deaf) { top = Math.max(top, r); floor = Math.min(.008, r < floor ? Math.max(r, .0004) : floor * 1.002); if (r > Math.max(.001, floor * 3)) { hadLoud = true; loudAt = lastEnd; } }
    q.push({ b: b, at: at, sr: sr }); var len = lastEnd - lim;
    if (busy) return;
    if (!hadLoud) { if (len > 3000) { lim = lastEnd - 300; trim(); Real.heard([], lim); } return; }
    if (len >= 4000 && lastEnd - loudAt >= 700) hear(lastEnd); else if (len >= (earMs > .4 * len ? 15000 : 5000)) hear(lastEnd - 600); // the clock waits for the notes where the ear could not tell (very short or fast notes)
  }
  function trim() { while (q.length && q[0].at + q[0].b.length / q[0].sr * 1000 < lim - 1000) q.shift(); }
  // the notes that begin between "lim" and "end"; one second before is heard again for context
  function hear(end) {
    var l = q.filter(function (x) { return x.at < end; }); if (!l.length) return Promise.resolve(); var sr = l[0].sr, a0 = l[0].at, n = l.reduce(function (s, x) { return s + x.b.length; }, 0), buf = Music.audio().createBuffer(1, n, sr), d = buf.getChannelData(0), k = 0, from = lim, em = earMs, note = { at: Math.round(from), len: Math.round(end - from), top: top, ear: Math.round(em) };
    l.forEach(function (x) { d.set(x.b, k); k += x.b.length; }); hadLoud = false; earMs = top = 0; lim = end; trim(); if (loudAt > end) hadLoud = true;
    return busy = Promise.all([Grade.hear(buf, 0), save(buf, a0, from, end)]).then(function (r) {
      var notes = r[0].map(function (n) { return { at: a0 + n.at * 1000, dur: n.dur * 1000, midi: n.midi, amp: n.amp }; }).filter(function (n) { return n.at >= from && n.at < end && n.midi >= 21 && n.midi <= 108; });
      note.notes = notes.length; if (!music(notes, em)) notes = []; note.kept = notes.length; log.push(note); if (log.length > 40) log.shift(); if (notes.length) musicAt = Date.now(); Real.heard(notes, end);
    }).catch(function (e) { console.warn(e); }).then(function () { busy = null; });
  }
  // speech and noise also give a few "notes": short, weak and scattered. Playing gives clear ones. Measured without the overtones:
  // half of the notes or fewer are clear in speech, 60 to 100 % in playing. Where the ear heard an instrument too, a few slow notes are enough
  function music(l, em) {
    var c = Real.clear(l.map(function (n) { return [n.at, n.dur, n.midi, n.amp * 100]; })); function n(a, d) { return c.filter(function (x) { return x[3] >= a && x[1] >= d; }).length; }
    return em >= 400 && n(45, 90) >= Math.max(1, .4 * c.length) || n(50, 90) >= .53 * c.length && n(55, 120) >= Math.max(em >= 180 ? 1 : c.length < 10 ? 4 : 3, .5 * c.length);
  }
  function flush(all) { return (busy || Promise.resolve()).then(function () { return hadLoud && q.length ? hear(lastEnd) : null; }).then(function () { return busy; }); }

  // ------------------------------------------------------------------ the tape, and a recording cut from it
  function mu(x) { var s = x < 0 ? 0 : 0x80, v = Math.min(32635, Math.abs(x) * 32767) + 132, e = 7, m = 0x4000; while (e > 0 && !(v & m)) { e--; m >>= 1; } return ~(~s & 0x80 | e << 4 | v >> e + 3 & 15) & 255; }
  function un(v) { v = ~v & 255; var x = ((v & 15) << 3) + 132 << (v >> 4 & 7); return (v & 0x80 ? 132 - x : x - 132) / 32768; }
  // a far or quiet microphone: the recording is made louder, so that it can be heard well
  function louder(u) { var m = 0, i; for (i = 0; i < u.length; i++) m = Math.max(m, Math.abs(un(u[i]))); if (m < .0005 || m > .35) return; var g = Math.min(24, .6 / m); for (i = 0; i < u.length; i++) u[i] = mu(un(u[i]) * g); }
  function save(buf, a0, from, end) {
    var off0 = Math.max(0, from - a0) / 1000, len = Math.min(buf.duration - off0, (end - from) / 1000); if (len <= 0) return Promise.resolve();
    var o = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.ceil(len * RATE), RATE), s = o.createBufferSource(); s.buffer = buf; s.connect(o.destination); s.start(0, off0);
    return o.startRendering().then(function (r) { var d = r.getChannelData(0), u = new Uint8Array(d.length); for (var i = 0; i < d.length; i++) u[i] = mu(d[i]); tape.push({ at: from, u: u }); var n = 0; for (i = tape.length - 1; i >= 0; i--) { n += tape[i].u.length / RATE; if (n > KEEP) { tape.splice(0, i); break; } } });
  }
  function cut(from, to) {
    var n = Math.round((to - from) / 1000 * RATE), u = new Uint8Array(n).fill(255), any = false, top = 1; tape.forEach(function (x) { var k = Math.round((x.at - from) / 1000 * RATE), a = Math.max(0, -k), b = Math.min(x.u.length, n - k); if (b > a) { u.set(x.u.subarray(a, b), k + a); any = true; } }); if (!any) return null; louder(u);
    var h = new DataView(new ArrayBuffer(58)), w = function (o, s) { for (var i = 0; i < 4; i++) h.setUint8(o + i, s.charCodeAt(i)); }; w(0, 'RIFF'); h.setUint32(4, 50 + n, true); w(8, 'WAVE'); w(12, 'fmt '); h.setUint32(16, 18, true); h.setUint16(20, 7, true); h.setUint16(22, 1, true); h.setUint32(24, RATE, true); h.setUint32(28, RATE, true); h.setUint16(32, 1, true); h.setUint16(34, 8, true); h.setUint16(36, 0, true); w(38, 'fact'); h.setUint32(42, 4, true); h.setUint32(46, n, true); w(50, 'data'); h.setUint32(54, n, true);
    return new Blob([h, u], { type: 'audio/wav' });
  }
  // the best whole run of a piece today becomes the recording that the family can hear
  function clip(at, r, f) {
    var p = at - (Date.now() - performance.now()), b = cut(p + r.o * 1000 - 600, p + (r.o + r.d) * 1000 + 800); if (!b || who !== S.who) return;
    var x = { rid: Store.rid(), who: who, key: r.k, name: r.name, title: f.ex.title, at: Math.round(at + (r.o + r.d) * 1000), secs: r.d, from: 0, a: f.a, b: f.b, blob: b, score: r.n };
    Takes.share(x, true); Day.recorded(r.k, Store.day(new Date(x.at))); var m = P.takes[x.rid]; m.score = r.n; m.sum = r.sum; Store.progress(true); return Takes.add(x).catch(function (e) { console.warn(e); });
  }

  // ------------------------------------------------------------------ start, stop, and what iPhone and iPad do to a page in the background
  function say(k) { note = k; noteT = Date.now(); Real.strip(); }
  function wire() {
    var ctx = Music.audio(); track = st.getAudioTracks()[0]; track.onended = function () { if (state === 'on') lost(); };
    return (ctx.tapReady = ctx.tapReady || ctx.audioWorklet.addModule('js/tap.js?v=' + V)).then(function () {
      if (!st) return; src = ctx.createMediaStreamSource(st); node = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' }); off = null; lastEnd = 0; seen = Date.now();
      node.port.onmessage = function (e) { if (state !== 'on') return; var end = e.data.t * 1000, now = performance.now(), d = now - end; if (off === null || d < off || d > off + 5000) off = d; block(e.data.b, end + off - e.data.b.length / ctx.sampleRate * 1000, ctx.sampleRate); };
      src.connect(node); node.connect(ctx.destination);
    });
  }
  function unwire() { if (src) src.disconnect(); if (node) { node.port.onmessage = null; node.disconnect(); } if (st) st.getTracks().forEach(function (x) { x.onended = null; x.stop(); }); src = node = st = track = null; }
  function start() {
    if (state === 'on' || state === 'ask') return; if (!navigator.mediaDevices || !window.AudioWorkletNode) return MicPick.open(new Error('unsupported'), null, t('clkNoMic'));
    var again = state === 'cut'; stopSound(); state = 'ask'; Music.audio(); Music.setMic(true); Real.strip(); if (!strings()) Grade.load().catch(function () {});
    MicPick.stream().then(function (s) { st = s; return wire(); }).then(function () {
      state = 'on'; who = S.who; if (!again) { startAt = Date.now(); tape = []; } musicAt = Date.now(); q = []; hadLoud = false; keepAwake(true); Real.strip();
    }).catch(function (e) { console.warn(e); unwire(); state = ''; Music.setMic(false); Real.strip(); MicPick.open(e, null, t('clkNoMic')); });
  }
  // the system took the microphone away (screen locked, another app, a phone call): keep what was played, wait for a press
  function lost() { if (state !== 'on') return; state = 'cut'; flush().then(function () { Real.flush(); }); unwire(); Music.setMic(false); keepAwake(isPractising() || Clock.on); Real.strip(); }
  function stop(k) {
    if (state !== 'on' && state !== 'cut') return Promise.resolve(); var was = state; state = 'end'; Real.strip();
    return (was === 'on' ? flush() : Promise.resolve()).then(function () { return Real.flush(); }).then(function () { unwire(); state = ''; q = []; lastEnd = 0; setTimeout(function () { if (!state) tape = []; }, 30000); Music.setMic(false); keepAwake(isPractising() || Clock.on); say(k || 'lsDone'); });
  }
  setInterval(function () {
    if (state === 'cut' && Date.now() - seen > IDLE) return stop('lsAway');
    if (state !== 'on') return; askVideos(); if (S.who !== who) return stop(); if (Midi.ready() && !strings()) return stop('lsPiano');
    var ctx = Music.audio();                             // starts the sound again after a call or an alarm
    if (!document.hidden && Date.now() - seen > 4000) return lost();
    if (Date.now() - Math.max(musicAt, startAt) > IDLE) stop('lsQuiet');
  }, 1000);
  document.addEventListener('visibilitychange', function () {
    if (state !== 'on') return; if (document.hidden) { hiddenAt = Date.now(); flush(); return; }
    // back again: the system usually gives the microphone back within a moment; after two minutes away it takes a press
    if (Date.now() - seen > 120000) return lost(); seen = Date.now(); Music.audio(); keepAwake(true);
  });
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-listen]'); if (!b) return; if (b.dataset.listen === 'stop') stop(); else start(); });

  window.Listen = {
    can: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.AudioWorkletNode),
    on: function () { return state === 'on'; }, hears: function () { return state === 'on' || state === 'end'; }, video: videoOn, noisy: noisy, strings: strings, busy: function () { return !!state; }, start: start, stop: stop, clip: clip, block: block, log: log, music: music, flush: flush, cut: cut, wait: function () { return busy || Promise.resolve(); },
    // playing right now, for the practice clock
    active: function () { return state === 'on' && performance.now() - loudAt < 4000 && Date.now() - musicAt < 25000; },
    // another part of the app wants the microphone too: a second request would end the first one on iPhone and iPad
    share: function () { try { return state === 'on' && st ? st.clone() : null; } catch (e) { return null; } },
    button: function (cls) { return '<button class="btn ' + (cls || 'sm primary') + '" data-listen="start">' + Ic('mic') + ' ' + Listen.word() + '</button>'; },
    // what the button says that turns it on
    word: function () { return t(strings() ? 'micOn' : 'lsStart'); },
    small: function () {
      if (state === 'on') return '<button class="btn sm pcon" data-listen="stop" title="' + t('lsFin') + '"><i class="dotr"></i>' + Ic('stop') + '<span class="lg">' + t('lsFin') + '</span></button>';
      if (state === 'cut') return '<button class="btn sm primary" data-listen="start">' + Ic('mic') + t('lsGo') + '</button><button class="btn sm" data-listen="stop">' + Ic('stop') + '<span class="lg">' + t('lsFin') + '</span></button>'; return '<span class="small">' + Ic('mic') + '…</span>';
    },
    html: function () {
      var got = strings() ? Day.secs() : Day.reals();
      if (state === 'ask') return '<span>' + Ic('mic') + ' ' + t('micAsk') + '</span>'; if (state === 'end') return '<span>' + Ic('mic') + ' ' + t(strings() ? 'lsEndG' : 'lsEnd') + '</span>';
      if (state === 'cut') return '<span>' + Ic('mic') + ' ' + t('lsCut') + '</span> <button class="btn sm primary" data-listen="start">' + t('lsGo') + '</button> <button class="btn sm" data-listen="stop">' + t('lsFin') + '</button>';
      if (state === 'on') return '<span class="on"><i class="dotr"></i>' + t('lsOn') + '</span> <span>' + (Date.now() < deafTo ? t('lsDeaf') : t(strings() ? 'lsNoteG' : 'lsNote')) + (got >= 60 ? ' · <b>' + t('lsMin', { n: Real.mins(got) }) + '</b>' : '') + '</span> <button class="btn sm" data-listen="stop">' + Ic('stop') + ' ' + t('lsFin') + '</button>';
      return note && Date.now() - noteT < 20000 ? '<span class="on">' + (got >= 60 || note === 'lsPiano' ? t(note, { n: Real.mins(got) }) : t(note, { n: '#' }).replace(/ [^.]*#[^.]*\./, '')) + '</span> ' + Listen.button('sm') : '';
    }
  };
})();
