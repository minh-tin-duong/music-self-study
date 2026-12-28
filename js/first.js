/* The first minute of a course: something to play before anything is read. A course names it in js/instruments.js as "first":
   { notes: [the notes to play, in order], t: title, p: one sentence that says where they are }. The app plays them, and listens when asked:
   to a connected piano at once, with the microphone only after its button is pressed. */
(function () {
  'use strict';
  function done(i) { return !!(S.first || {})[S.who + '/' + i.id]; }
  window.First = {
    html: function (i) { return i.first && !done(i) ? '<section class="card first"><h2>' + esc(L(i.first.t)) + '</h2><p>' + esc(L(i.first.p)) + '</p><div class="fsd"></div><p class="fsm" role="status"></p><div class="row nomt"></div></section>' : ''; },
    // next: what "Go on" does. Gives back the function that ends the listening
    mount: function (box, i, next) {
      var want = i.first.notes, at = 0, end = false, un = null, timer = 0, hist = [], from = 0, heard = false, pic = box.querySelector('.fsd'), msg = box.querySelector('.fsm'), row = box.querySelector('.row'), name = function (m) { return noteShort(Music.nameOf(m)); }, N = i.strings ? i.strings.length : 0;
      function stringOf(m) { return N - i.strings.reduce(function (p, x, k) { return Math.abs(x - m) < Math.abs(i.strings[p] - m) ? k : p; }, 0); }
      function draw() {
        if (i.view === 'keyboard') { var w = Math.min(620, pic.clientWidth || 320); pic.innerHTML = Music.keyboard([], [want[0] - 7, want[want.length - 1] + 5], w, Math.min(150, Math.max(w * .22, Math.min(136, w * .43)))); lamps(); }
        else { pic.innerHTML = Music.fretboard(want.map(function (m) { return { string: stringOf(m), fret: 0, label: name(m), cls: end ? 'good' : '' }; }), 4); pic.querySelectorAll('.fbstr')[stringOf(want[0]) - 1].classList.add(end ? 'good' : 'hit'); }
      }
      function lamps(bad) { Music.lamps(pic, want.map(function (m, k) { return { midi: m, label: k < at ? '✓' : name(m), cls: 'R' + (k < at ? ' good' : k > at ? ' h' : '') }; }).concat(bad != null && want.indexOf(bad) < 0 ? [{ midi: bad, label: '✕', cls: 'bad' }] : [])); }
      function say(x, c) { msg.innerHTML = x; msg.className = 'fsm ' + (c || ''); }
      function buttons() {
        row.innerHTML = end ? '<button class="btn primary" data-n>' + t('fsNext') + '</button><button class="btn ghost" data-h>' + Ic('play') + ' ' + t('fsAgain') + '</button>'
          : '<button class="btn' + (un || mic.on ? '' : ' primary') + '" data-h>' + Ic('play') + ' ' + t('fsHear') + '</button>' + (un ? '' : '<button class="btn" data-m>' + Ic(mic.on ? 'stop' : 'mic') + ' ' + t(mic.on ? 'micOff' : 'fsTry') + '</button>');
        row.querySelector('[data-h]').onclick = hear; if (row.querySelector('[data-m]')) row.querySelector('[data-m]').onclick = listen; if (end) row.querySelector('[data-n]').onclick = next;
      }
      function hear() { mic.stop(); keepAwake(Clock.on); if (!end) buttons(); stopSound(); Music.audio(); want.forEach(function (m, k) { setTimeout(function () { if (box.isConnected) Music.playNote(i.samples, m, i.strings ? 3 : 1.1); }, k * 650); }); }
      function listen() {
        if (mic.on) { mic.stop(); say(''); return buttons(); } stopSound(); hist = []; heard = false; from = Date.now();
        mic.start().then(function () { if (!box.isConnected) return mic.stop(); say(t(want.length > 1 ? 'fsPlay' : 'fsPlay1')); keepAwake(true); buttons(); }).catch(function (e) { MicPick.open(e); say(t('micErr')); });
      }
      // one note that was heard. "near": how far a string that is not tuned yet may be from its note
      function note(m, near) {
        if (end) return; var z = want[at];
        if (Math.abs(m - z) <= near) { at++; if (at < want.length) { say(t('fsOne', { n: name(z), m: name(want[at]) }), 'ok'); lamps(); return; } return finish(Math.abs(m - z)); }
        if (at && Math.abs(m - want[at - 1]) < .6) return; // the note before still sounds
        if (i.strings) say(t('fsNoS', { n: stringOf(m), m: stringOf(z) })); else { say(t('fsNo', { n: name(Math.round(m)), m: name(z) })); lamps(Math.round(m)); }
      }
      function finish(off) {
        end = true; mic.stop(); keepAwake(Clock.on); if (un) un(); un = null; S.first = S.first || {}; S.first[S.who + '/' + i.id] = 1; Store.settings(); draw(); buttons();
        say('<b>' + t(want.length > 1 ? 'fsAll' : 'fsYes', { n: name(want[0]) }) + '</b> ' + (i.strings && off > .3 ? t('fsTune') : ''), 'ok'); Cheer(null, msg.querySelector('b'));
      }
      var mic = new Music.Mic(function (hz) {
        if (!hz) { hist = []; if (!heard && Date.now() - from > 6000) { heard = true; say(t('tnNone')); } return; }
        heard = true; hist.push(69 + 12 * Math.log2(hz / 440)); if (hist.length < 4) return; if (hist.length > 4) hist.shift();
        var l = hist.slice().sort(function (a, b) { return a - b; }); if (l[3] - l[0] < .5) note(l[1], i.strings ? 2.4 : .6); // the same pitch four times running
      });
      function keys() { if (i.view !== 'keyboard' || end) return; var r = Midi.ready(); if (r && !un) { mic.stop(); un = Midi.listen(function (e) { if (e.on) note(e.midi, 0); }); say(t('fsCable')); buttons(); } else if (!r && un) { un(); un = null; say(''); buttons(); } }
      pic.onclick = function (e) { var k = e.target.closest && e.target.closest('.key'); if (k) { Music.audio(); Music.playNote(i.samples, +k.dataset.m, 1.2); Real.touch(performance.now(), true); } };
      var off = i.view === 'keyboard' && Midi.change ? Midi.change(keys) : null; draw(); buttons(); keys(); addEventListener('resize', draw);
      return function () { mic.stop(); if (un) un(); if (off) off(); removeEventListener('resize', draw); };
    }
  };

  // a short moment of joy: notes and stars fly up from what was reached, with a line of text for two seconds if there is one. It never takes a tap
  window.Cheer = function (text, from) {
    document.querySelectorAll('.cheer').forEach(function (x) { x.remove(); }); var calm = Glide() === 'auto', r = from && from.isConnected ? from.getBoundingClientRect() : null, me = document.createElement('div'), h = '', k;
    if (!text && calm) return; if (!r || !r.width || r.bottom < 60 || r.top > innerHeight - 20) r = { left: innerWidth / 2, width: 0, top: innerHeight * .3, height: 0 };
    me.className = 'cheer'; me.setAttribute('role', 'status'); if (text) h = '<b>' + Ic('star') + ' ' + text + '</b>';
    if (!calm) for (k = 0; k < 16; k++) { var a = Math.PI * (k + .5) / 16, d = 70 + k * 37 % 60; h += '<i aria-hidden="true" class="c' + k % 4 + '" style="left:' + Math.round(r.left + r.width / 2) + 'px;top:' + Math.round(r.top + r.height / 2) + 'px;--x:' + Math.round(Math.cos(a) * d * 1.5) + 'px;--y:' + Math.round(-Math.sin(a) * d) + 'px;--r:' + (k * 53 % 80 - 40) + 'deg">' + '★♪♫♪'.charAt(k % 4) + '</i>'; }
    me.innerHTML = h; document.body.appendChild(me); setTimeout(function () { me.remove(); }, text ? 2600 : 1500);
  };
  // after the grade of a whole piece: the first one of all, or a new best
  Cheer.grade = function (r, from) {
    var n = 0; Object.keys(P.grades).forEach(function (k) { n += (P.grades[k].h || []).length; });
    if (r.score >= 25 && (n === 1 || r.up > 0)) Cheer(n === 1 ? t('chFirst') : t('chBest', { n: r.score, d: r.up }), from);
  };
  // the goal of the week, once a week, as soon as the hands are free
  Cheer.week = function () {
    if (document.hidden || !P.set.course || !document.querySelector('.app, main')) return; var w = Day.week(), s = S.cheered = S.cheered || {}; if (!w.done || s[S.who] === w.from) return;
    s[S.who] = w.from; Store.settings(); Cheer(t('chWeek', { t: Week.time(w.total) }));
  };
})();
