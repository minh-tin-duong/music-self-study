/* A digital piano on a USB cable (Web MIDI). The app reads which keys are pressed, so notes and timing need no guessing.
   While recording, the same keys are played into a sound file with the app's own piano, so the family can listen as usual. */
(function () {
  'use strict';
  var acc = null, subs = [], held = {}, pedal = false, voices = {}, sink = null, state = [];
  function inputs() { var r = []; if (acc) acc.inputs.forEach(function (i) { if (i.state !== 'disconnected' && !/through/i.test(i.name || '')) r.push(i); }); return r; }
  function tell(e) { subs.slice().forEach(function (f) { f(e); }); }
  function msg(m) {
    var d = m.data, c = d[0] & 0xf0, on = c === 0x90 && d[2] > 0, off = c === 0x80 || c === 0x90 && !d[2];
    if (on) { held[d[1]] = 1; sound(d[1], d[2]); dispatchEvent(new Event('midikey')); tell({ on: true, midi: d[1], vel: d[2] / 127, at: performance.now() }); }
    else if (off) { delete held[d[1]]; release(d[1]); tell({ on: false, midi: d[1], at: performance.now() }); }
    else if (c === 0xb0 && d[1] === 64) { pedal = d[2] >= 64; if (!pedal) Object.keys(voices).forEach(function (k) { if (!held[k]) release(k); }); }
  }
  function hook() { inputs().forEach(function (i) { i.onmidimessage = msg; }); held = {}; state.slice().forEach(function (f) { f(); }); label(); }
  function ask() {
    if (acc) { hook(); return Promise.resolve(); } if (!Midi.can) return Promise.reject(new Error('unsupported'));
    return navigator.requestMIDIAccess({ sysex: false }).then(function (a) { acc = a; a.onstatechange = hook; hook(); });
  }
  // the keys as sound, into the recording only: the piano itself is what the player hears
  function sound(m, v) { if (!sink) return; release(m); voices[m] = Music.voice('piano', m, v / 127, sink); }
  function release(m) { if (!voices[m] || pedal && !held[m]) return; voices[m].stop(); delete voices[m]; }
  function label() { document.querySelectorAll('[data-midi]').forEach(function (b) { b.innerHTML = '🎹 ' + (Midi.ready() ? '✓ ' + t('miOn') : t('miB')); }); document.documentElement.classList.toggle('has-midi', Midi.ready()); }
  var Midi = window.Midi = {
    can: !!navigator.requestMIDIAccess,
    ready: function () { return S.midi !== false && inputs().length > 0; },
    listen: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; },
    held: function () { return held; },
    button: function (cls) { return '<button class="btn ' + (cls || 'sm ghost') + '" data-midi>🎹 ' + (Midi.ready() ? '✓ ' + t('miOn') : t('miB')) + '</button>'; },
    // a sound stream made from the key presses, for the recorder
    stream: function () {
      var ctx = Music.audio(), lo = 21, all = []; for (; lo <= 108; lo++) all.push(Music.ready('piano', lo));
      return Promise.all(all.map(function (p) { return p.catch(function () {}); })).then(function () {
        sink = ctx.createMediaStreamDestination(); var hum = ctx.createConstantSource(), g = ctx.createGain(); g.gain.value = .00001; hum.connect(g); g.connect(sink); hum.start();
        sink.stream.end = function () { Object.keys(voices).forEach(function (k) { voices[k].stop(); }); voices = {}; hum.stop(); sink = null; }; return sink.stream;
      });
    },
    open: function () {
      var modal = document.getElementById('modal'), un = null, seen = {}; stopSound();
      dialog('<h2>' + t('miT') + '</h2><div class="micbox mibox"></div><div class="row center"><button class="btn" data-again>↻ ' + t('micAgain') + '</button><button class="btn" data-mic2>🎤 ' + t('miMic') + '</button><button class="btn primary" data-x>' + t('micDone') + '</button></div>');
      var dlg = modal.firstChild, box = modal.querySelector('.mibox');
      function end() { if (un) un(); un = null; state = state.filter(function (f) { return f !== draw; }); watch.disconnect(); label(); }
      var watch = new MutationObserver(function () { if (!dlg.isConnected) end(); }); watch.observe(modal, { childList: true });
      modal.querySelector('[data-x]').onclick = function () { modal.innerHTML = ''; end(); };
      modal.querySelector('[data-mic2]').onclick = function () { end(); S.midi = false; Store.settings(); label(); MicPick.open(); };
      modal.querySelector('[data-again]').onclick = go;
      var steps = '<ol class="todo">' + t('miSteps').split('|').map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</ol>';
      function draw() {
        var l = inputs(); if (!box.isConnected) return;
        box.innerHTML = l.length ? '<p><b class="ok-ink">✓ ' + esc(l.map(function (i) { return i.name || 'MIDI'; }).join(', ')) + '</b></p><p class="mik">' + t('miPress') + '</p><div class="inst"></div><p class="small muted">' + t('miNote') + '</p>' : '<p><b>' + t('miNone') + '</b></p>' + steps;
        if (l.length) keys();
      }
      function keys() { var b = box.querySelector('.inst'); if (b) b.innerHTML = Music.keyboard(Object.keys(held).map(function (m) { return { midi: +m, label: '', cls: 'R' }; }), [36, 84]); }
      function go() {
        if (!Midi.can) { box.innerHTML = '<p>' + t('miNo') + '</p>'; modal.querySelector('[data-again]').hidden = true; return; }
        box.innerHTML = '<p>' + t('miAsk') + '</p>' + steps; S.midi = true; Store.settings();
        ask().then(function () { if (!dlg.isConnected) return; if (state.indexOf(draw) < 0) state.push(draw); draw(); }, function (e) { if (box.isConnected) box.innerHTML = '<p><b>' + t('miDenied') + '</b></p><p>' + md(t('miDeniedN')) + '</p>'; });
        if (!un) un = Midi.listen(function (e) { keys(); var p = box.querySelector('.mik'); if (e.on && p) p.innerHTML = '<b class="ok-ink">✓ ' + t('miKey', { n: esc(noteLabel(Music.nameOf(e.midi).replace('#', '♯'))) }) + '</b> ' + t('miReady'); });
      }
      go();
    }
  };
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-midi]') && !isPractising()) Midi.open(); });
  // allowed before on this device: connect again without asking
  if (Midi.can && S.midi && navigator.permissions) navigator.permissions.query({ name: 'midi' }).then(function (p) { if (p.state === 'granted') return ask(); }).catch(function () {});
})();
