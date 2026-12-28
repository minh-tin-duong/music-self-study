/* A digital piano on a USB cable or paired in the system (Web MIDI), or straight over Bluetooth (js/ble.js). The app reads which keys are pressed, so notes and timing need no guessing.
   While recording, the same keys are played into a sound file with the app's own piano, so the family can listen as usual. */
(function () {
  'use strict';
  // our own app for iPhone and iPad shows this page and hands it the piano as Web MIDI; its Bluetooth list opens with showBluetoothPicker()
  var APP = window.MusicNative || null, acc = null, subs = [], held = {}, pedal = false, voices = {}, sink = null, state = [];
  function inputs() { var r = []; if (acc) acc.inputs.forEach(function (i) { if (i.state !== 'disconnected' && !/through|network session|iac driver/i.test(i.name || '')) r.push(i); }); return r; }
  function tell(e) { subs.slice().forEach(function (f) { f(e); }); }
  // a piano with two ports appears once
  function names() { return Ble.on() ? [Ble.name()] : inputs().map(function (i) { return (i.name || 'MIDI').replace(/\s*(?:midi\s*)?(?:port\s*)?#?\d$/i, '').trim() || i.name; }).filter(function (n, k, l) { return l.indexOf(n) === k; }); }
  function drop() { Object.keys(voices).forEach(function (k) { voices[k].stop(); delete voices[k]; }); Object.keys(held).forEach(function (k) { delete held[k]; tell({ on: false, midi: +k, at: performance.now() }); }); pedal = false; }
  // the same piano can arrive twice. Over Bluetooth and through the system: Bluetooth wins. By cable and by a Bluetooth adapter paired
  // in the system: only the one heard first counts, until it is silent for 3 s or gone, so that no key press is counted double
  var from = null, fromAt = 0;
  // each key brings its own time. It counts also when the page was busy and reads the key seconds later; only a time that can't be right is not used
  function msg(m) { var now = performance.now(), at = m.timeStamp, me = m.target || this; if (S.midi === false || Ble.on()) return; if (from && from !== me && now - fromAt < 3000 && inputs().indexOf(from) >= 0) return; from = me; fromAt = now; take(m.data, at > now - 10000 && at <= now ? at : now); }
  function outputs() { var r = []; if (acc && acc.outputs) acc.outputs.forEach(function (o) { if (o.state !== 'disconnected' && !/through|network session|iac driver/i.test(o.name || '')) r.push(o); }); return r; }
  // the piano that was heard last, else the first one
  function port() { var l = outputs(); return l.filter(function (o) { return from && o.name === from.name; })[0] || l[0]; }
  // how late a pressed key arrives (Bluetooth) and how long until it is on the screen: kept with the playing, to find out why lights lag
  var lags = [];
  function lagged(at) {
    var now = performance.now(), x = [Ble.on() ? Ble.late : now - at, 0]; if (document.hidden) return; lags.push(x); if (lags.length > 400) lags.shift();
    requestAnimationFrame(function () { var c = new MessageChannel(); c.port1.onmessage = function () { x[1] = performance.now() - now; c.port1.close(); }; c.port2.postMessage(0); });
  }
  function take(d, at) {
    // the app itself is playing the piano: a key pressed by the learner counts as playing time, nothing else is taken from it
    if (window.Out && Out.deaf() && !((d[0] & 0xe0) === 0x80 && (held[d[1]] || Out.duet(d[1])))) { if ((d[0] & 0xf0) === 0x90 && (d[0] & 15) !== 9 && d[2] > 0 && Out.other(d[1], d[2], at)) Real.touch(at); return; }
    if ((d[0] & 0xef) === 0x89) return;                          // channel 10 is the rhythm box, not the keys
    var c = d[0] & 0xf0, on = c === 0x90 && d[2] > 0, off = c === 0x80 || c === 0x90 && !d[2];
    if (on) { held[d[1]] = 1; lagged(at); sound(d[1], d[2]); dispatchEvent(new Event('midikey')); tell({ on: true, midi: d[1], vel: d[2] / 127, at: at }); }
    else if (off) { delete held[d[1]]; release(d[1]); tell({ on: false, midi: d[1], at: at }); }
    else if (c === 0xb0 && d[1] === 64) { if (pedal !== d[2] >= 64) { if (Midi.onpedal) Midi.onpedal(d[2] >= 64, at); dispatchEvent(new CustomEvent('pianopedal', { detail: { down: d[2] >= 64, at: at } })); } pedal = d[2] >= 64; if (!pedal) Object.keys(voices).forEach(function (k) { if (!held[k]) release(k); }); }
  }
  function hook() { var l = inputs(); l.forEach(function (i) { i.onmidimessage = S.midi === false ? null : msg; }); if (l.length) via('sys'); drop(); if (window.Out) Out.change(); state.slice().forEach(function (f) { f(); }); label(); }
  // how the piano was connected last, so that the app knows what to offer when it is missing
  function via(x) { if (S.via !== x && !(x === 'sys' && Ble.on())) { S.via = x; Store.settings(); } }
  function ask() {
    if (acc) { hook(); return Promise.resolve(); } if (!Midi.usb) return Promise.reject(new Error('unsupported'));
    return navigator.requestMIDIAccess({ sysex: false }).then(function (a) { acc = a; a.onstatechange = hook; hook(); });
  }
  // the keys as sound, into the recording only: the piano itself is what the player hears
  function sound(m, v) { if (!sink || sink.context !== Music.audio()) return; release(m); voices[m] = Music.voice('piano', m, v / 127, sink); }
  function release(m) { if (!voices[m] || pedal && !held[m]) return; voices[m].stop(); delete voices[m]; }
  function label() { document.querySelectorAll('[data-midi]').forEach(function (b) { b.innerHTML = Ic('piano') + ' ' + (Midi.ready() ? Ic('check') + ' ' + t('miOn') : t('miB')); }); document.querySelectorAll('[data-letgo]').forEach(function (b) { b.hidden = !Midi.frees(); }); document.documentElement.classList.toggle('has-midi', Midi.ready()); if (window.Real) Real.strip(); }
  // in every open tab of the app: whatever sounds is ended first, then the connection
  var tabs = window.BroadcastChannel ? new BroadcastChannel('music-piano-off') : null; if (tabs) tabs.onmessage = function () { letGo(true); };
  function letGo(other) {
    var bt = Ble.on() || Ble.waiting(), sys = !bt && inputs().some(function (i) { return /bluetooth|\bBT|WU-/i.test(i.name || ''); }), n = 0;
    stopSound(); if (window.Out) Out.stop(); S.midi = false; Midi.freed = sys && !APP ? 'miFreeSys' : 'miFree'; if (!other) Store.settings();
    inputs().forEach(function (i) { i.onmidimessage = null; if (i.close) try { i.close(); } catch (e) { /* closed already */ } }); from = null; drop();
    (function end() { if (bt && !Ble.idle() && ++n < 12) return setTimeout(end, 40); if (S.midi !== false) return; if (bt) Ble.close(); if (APP && APP.disconnectPiano && !other) APP.disconnectPiano(); state.slice().forEach(function (f) { f(); }); label(); })();
  }
  function wanted() { S.midi = true; Midi.freed = false; Store.settings(); }
  // our app brings the same piano back without a list
  function native() { if (APP.connectPiano) APP.connectPiano(); else APP.showBluetoothPicker(); }
  var Midi = window.Midi = {
    usb: !!navigator.requestMIDIAccess, can: !!navigator.requestMIDIAccess || Ble.can,
    ready: function () { return S.midi !== false && names().length > 0; },
    listen: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; },
    // f() after every change of the connection
    change: function (f) { state.push(f); return function () { state = state.filter(function (x) { return x !== f; }); }; },
    held: function () { return held; },
    // [median, 95 of 100, longest] in ms: on the way, and until painted
    lag: function () { if (lags.length < 8) return null; function s(i) { var l = lags.map(function (x) { return x[i]; }).sort(function (a, b) { return a - b; }); return [l[l.length >> 1], l[Math.floor(l.length * .95)], l[l.length - 1]].map(Math.round); } return { by: Ble.on() ? 'ble' : 'sys', way: s(0), scr: s(1), out: Music.late() }; }, clear: drop,
    // to the piano: Bluetooth first, as for the keys
    sends: function () { return Ble.on() ? Ble.sends() : outputs().length > 0; },
    send: function (d, at) { if (Ble.on()) return Ble.send(d); var o = port(); if (!o) return false; try { if (at) o.send(d, at); else o.send(d); return true; } catch (e) { return false; } },
    drain: function () { if (Ble.on()) Ble.drain(); else { var o = port(); if (o && o.clear) try { o.clear(); } catch (e) { /* not in every browser */ } } },
    button: function (cls) { return '<button class="btn ' + (cls || 'sm ghost') + '" data-midi>' + Ic('piano') + ' ' + (Midi.ready() ? Ic('check') + ' ' + t('miOn') : t('miB')) + '</button>'; },
    // lets the piano go, so that another device can take it; it stays free until someone presses Connect again
    frees: function () { return Midi.ready() && (!APP || typeof APP.disconnectPiano === 'function'); }, freed: false,
    offButton: function (cls) { return '<button class="btn ' + (cls || 'sm') + '" data-letgo' + (Midi.frees() ? '' : ' hidden') + '><span class="tabL">' + t('miOff1') + '</span><span class="tabS">' + t('miOffS') + '</span></button>'; },
    off: function () { if (tabs) tabs.postMessage('off'); letGo(); },
    // a sound stream made from the key presses, for the recorder
    // first: the keys that the piece needs first. The others follow by themselves, and until then the nearest key sounds for them
    stream: function (first) {
      // (a sound engine that stands still is replaced first: a stream made from the old one stays empty)
      Music.audio(); var up = Music.awake(), rest = []; for (var m = 21; m <= 108; m++) if (first.indexOf(m) < 0) rest.push(m);
      function get(l) { return Promise.all(l.map(function (m) { return Music.ready('piano', m).catch(function () {}); })); }
      var now = get(first); now.then(function next() { if (rest.length) return get(rest.splice(0, 6)).then(next); });
      return Promise.all([up, Promise.race([now, new Promise(function (ok) { setTimeout(ok, 3000); })])]).then(function () {
        var ctx = Music.audio(); sink = ctx.createMediaStreamDestination(); var hum = ctx.createConstantSource(), g = ctx.createGain(); g.gain.value = .00001; hum.connect(g); g.connect(sink); hum.start();
        sink.stream.end = function () { Object.keys(voices).forEach(function (k) { voices[k].stop(); }); voices = {}; hum.stop(); sink = null; }; return sink.stream;
      });
    },
    // one press for a piano that was connected before: the browser's own list opens at once
    quick: function () {
      if (APP) {
        var was = Midi.freed || S.midi === false; wanted(); if (was && APP.connectPiano) { APP.connectPiano(); label(); setTimeout(function () { if (!Midi.ready() && S.midi !== false && !isPractising()) Midi.open(); }, 8000); ask().catch(function () {}); return; }
        ask().catch(function () {}).then(function () { if (!Midi.ready()) Midi.open(); }); return;
      }
      if (S.via !== 'ble' || !Ble.can) return Midi.open(); wanted();
      Ble.connect(false).catch(function (e) { if (e.name !== 'NotFoundError') Midi.open(); });
    },
    // the panel: connect by Bluetooth or cable, see the keys light up, and a guide for each kind of device
    open: function (at) {
      
      var modal = document.getElementById('modal'), un = null, d = MicPick.device(), say = ''; stopSound(); if (d === 'safari') d = 'mac'; if (d === 'other') d = 'win'; if (APP) d = 'ios';
      dialog('<h2>' + t('miT') + '</h2><div class="micbox mibox" role="status"></div><details class="miother plain" open><summary>' + t('miMore') + '</summary><div class="row center"><button class="btn primary" data-ble>' + t('miBle') + '</button><button class="btn" data-again>' + t('miUsb') + '</button><button class="btn" data-mic2>' + Ic('mic') + ' ' + t('miMic') + '</button></div><div class="miguide"></div></details><div class="row center"><button class="btn" data-x>' + t('micDone') + '</button></div>');
      var dlg = modal.querySelector('.dlg'), box = modal.querySelector('.mibox'), guide = modal.querySelector('.miguide'), $$ = function (x) { return modal.querySelector(x); };
      dlg.classList.add('roomy');
      function end() { if (un) un(); un = null; state = state.filter(function (f) { return f !== draw; }); watch.disconnect(); label(); }
      var watch = new MutationObserver(function () { if (!dlg.isConnected) end(); }); watch.observe(modal, { childList: true });
      $$('[data-x]').onclick = function () { modal.innerHTML = ''; end(); };
      $$('[data-mic2]').onclick = function () { end(); S.midi = false; Store.settings(); label(); MicPick.open(); };
      $$('[data-ble]').hidden = !Ble.can && !APP; $$('[data-again]').hidden = !Midi.usb;
      $$('[data-ble]').onclick = function () { if (APP) { var back = S.midi === false || Midi.freed; wanted(); if (back) native(); else APP.showBluetoothPicker(); say = md(t('miNat')); draw(); ask().catch(function () {}); } else blue(false); }; $$('[data-again]').onclick = go;
      function list(k) { return '<ol class="todo">' + t(k).split('|').map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</ol>'; }
      // the left end of the keyboard, with the key that starts pairing for sound
      function pairKey() {
        var o = ''; for (var i = 0; i < 8; i++) o += '<rect x="' + (i * 40 + 1) + '" y="1" width="40" height="130" rx="4" fill="#fff" stroke="#8b919c"/><text x="' + (i * 40 + 21) + '" y="120" text-anchor="middle" font-size="16" fill="#4a5160">' + (i + 1) + '</text>';
        [1, 3, 4, 6, 7].forEach(function (x, k) { o += '<rect x="' + (x * 40 - 11) + '" y="1" width="24" height="82" rx="3" fill="' + (k === 1 ? '#f8552f' : '#22272e') + '" stroke="#22272e"/>'; });
        return '<figure class="pairkey"><svg viewBox="0 0 322 132" role="img" aria-label="' + esc(t('mgSpkKey')) + '">' + o + '</svg><figcaption class="small">' + t('mgSpkKey') + '</figcaption></figure>';
      }
      function help() {
        var ios = d === 'ios' && !Midi.usb;
        guide.innerHTML = '<h3>' + t('mgT') + '</h3>' + (APP ? '' : '<div class="seg" role="group" aria-label="' + t('mgDev') + '">' + ['mac', 'win', 'ios', 'android'].map(function (x) { return '<button class="btn sm' + (x === d ? ' primary' : '') + '" aria-pressed="' + (x === d) + '" data-dev="' + x + '">' + t('mg_' + x) + '</button>'; }).join('') + '</div>') +
          (ios ? (Midi.can ? '<p>' + t('mgIos') + '</p>' : '') : d === 'ios' ? '<details open><summary>' + t('mgBle') + '</summary>' + list('mgNat') + '</details><details><summary>' + t('mgUsb') + '</summary>' + list('miSteps') + '</details>' : '<details open><summary>' + t('mgBle') + '</summary><p class="small">' + md(t('mgKind')) + '</p>' + (Ble.can ? '' : '<p class="small note">' + md(t('mgNoBle')) + '</p>') + list('mgBle1') + (d === 'mac' ? '<p class="small">' + md(t('mgMac')) + '</p>' : '') + '</details><details><summary>' + t('mgUsb') + '</summary>' + list('miSteps') + (d === 'android' ? '<p class="small">' + t('mgOtg') + '</p>' : '') + '</details>') +
          '<details' + (ios && at !== 'spk' ? ' open' : '') + '><summary>' + t('mgMic') + '</summary>' + list('mgMic1') + '</details>' + '<details class="mispk"' + (at === 'spk' ? ' open' : '') + '><summary>' + t('mgSpk') + '</summary><p class="small">' + md(t('mgSpkW')) + '</p>' + (APP ? '<p class="small">' + md(t('mgSpkNat')) + '</p>' : '') + list('mgSpk0') + '<p class="small">' + md(t('mgSpkOff')) + '</p><details class="incas"><summary>' + t('mgSpkCas') + '</summary>' + list('mgSpk1') + pairKey() + '</details></details>' + (d === 'ios' ? '' : '<details class="mifix"><summary>' + t('mgFix') + '</summary>' + list('mgFix_' + d) + (Ble.can ? '<button class="btn sm" data-all>' + t('miAll') + '</button>' : '') + '</details>');
        guide.querySelectorAll('[data-dev]').forEach(function (b) { b.onclick = function () { d = b.dataset.dev; help(); }; }); var a = guide.querySelector('[data-all]'); if (a) a.onclick = function () { blue(true); };
      }
      // with a piano connected the window says so and offers Done and Disconnect; everything for connecting is folded away
      function more(on) { var o = $$('.miother'); if (o.classList.contains('plain') !== on) return; o.classList.toggle('plain', !on); o.open = !on; $$('h2').textContent = t(on ? 'miOn' : 'miT'); $$('[data-x]').parentNode.hidden = on; }
      function draw() {
        if (!box.isConnected) return; var l = S.midi === false ? [] : names(); $$('[data-ble]').classList.toggle('primary', !l.length); more(!!l.length);
        if (l.length) { box.innerHTML = '<p><b class="ok-ink">' + Ic('check') + ' ' + esc(l.join(', ')) + '</b></p><p class="mik">' + t('miPress') + '</p><div class="inst"></div><p class="small muted">' + t('miNote') + '</p><div class="row center"><button class="btn primary" data-ok>' + t('micDone') + '</button>' + Midi.offButton('x') + '</div>'; box.querySelector('[data-ok]').onclick = $$('[data-x]').onclick; keys(); }
        else box.innerHTML = '<p>' + (Midi.freed ? '<b>' + t('miFree') + '</b>' + (Midi.freed === 'miFree' ? '' : ' ' + t(Midi.freed)) : say || (Ble.can || Midi.usb ? t('miStart') : t('miNo'))) + '</p>';
      }
      function keys() { var b = box.querySelector('.inst'); if (!b) return; if (!b.firstChild) b.innerHTML = Music.piano([48, 83], b.clientWidth || 300, innerHeight < 500 ? 64 : 100); Music.lamps(b, Object.keys(held).map(function (m) { return { midi: +m, label: '', cls: 'R' }; })); }
      function tell2(x) { say = '<b>' + x + '</b>'; draw(); }
      // nothing in the browser's list: nearly always a phone still holds the piano, so that comes first
      function lostList(x) {
        say = '<b>' + x + '</b></p>' + list('miFind') + (d === 'mac' ? '<p class="small">' + md(t('miFindMac')) + '</p>' : '') + '<p class="row center"><button class="btn primary" data-re>' + t('miRetry') + '</button> <button class="btn" data-all>' + t('miAll') + '</button>'; draw();
        box.querySelector('[data-re]').onclick = function () { blue(false); }; box.querySelector('[data-all]').onclick = function () { blue(true); };
      }
      function blue(all) {
        wanted(); say = t('miPick'); draw();
        Ble.connect(all).then(function () { say = ''; draw(); }, function (e) {
          if (e.name === 'NoMidi') return tell2(t('miAudio')); if (e.name === 'NotAllowedError' || e.name === 'SecurityError') { var f = guide.querySelector('.mifix'); if (f) f.open = true; return tell2(t('miBlock')); }
          if (e.name !== 'NotFoundError') return lostList(t('miFail'));
          (navigator.bluetooth.getAvailability ? navigator.bluetooth.getAvailability() : Promise.resolve(true)).then(function (y) { if (y) lostList(t('miNoPick')); else tell2(t('miOff')); });
        });
      }
      function go() {
        wanted(); say = t('miAsk'); draw();
        ask().then(function () { say = '<b>' + t('miNone') + '</b> ' + t('miNoneN'); draw(); }, function () { say = '<b>' + t('miDenied') + '</b><br>' + md(t('miDeniedN')); draw(); });
      }
      state.push(draw); help(); draw(); if (at === 'spk') guide.querySelector('.mispk').scrollIntoView({ block: 'start' });
      un = Midi.listen(function (e) { keys(); var p = box.querySelector('.mik'); if (e.on && p) p.innerHTML = '<b class="ok-ink">' + Ic('check') + ' ' + t('miKey', { n: esc(noteLabel(Music.nameOf(e.midi).replace('#', '♯'))) }) + '</b> ' + t('miReady'); });
      // after Disconnect the piano stays free until Connect is pressed in this panel
      if (!Midi.freed && S.midi !== false && (acc || !Ble.can && Midi.usb && !APP)) go();
    }
  };
  Ble.onmidi = function (d, at) { if (S.midi !== false) take(d, at); }; Ble.onchange = function () { if (Ble.on()) via('ble'); drop(); if (window.Out) Out.change(); state.slice().forEach(function (f) { f(); }); label(); };
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-letgo]')) return Midi.off(); if (e.target.closest && e.target.closest('[data-quick]')) return Midi.quick(); if (e.target.closest && e.target.closest('[data-midi],[data-chip]') && !isPractising(true)) Midi.open(); });
  // allowed before on this device: connect again without asking
  if (S.midi !== false && S.via === 'ble') Ble.known();
  if (Midi.usb && S.midi !== false && navigator.permissions) navigator.permissions.query({ name: 'midi' }).then(function (p) { if (p.state === 'granted') return ask(); }).catch(function () {});
  if (APP && Midi.usb && S.midi !== false) ask().catch(function () {});
  // no notice of a piano that was switched on again: look when the page comes back into view
  if (APP) document.addEventListener('visibilitychange', function () { if (!document.hidden && acc && S.midi !== false) hook(); });
})();
