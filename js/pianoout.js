/* The app plays a sheet on the connected piano: notes go out over the cable, over Bluetooth, or through our own iPhone and iPad app.
   Stop silences every note, also when the page is closed or hidden. While the app plays, and for a moment after, incoming keys are
   ignored in every tab (some pianos send back what they receive), so nothing it plays is ever saved, counted or graded. */
(function () {
  'use strict';
  var AHEAD = 40, AFTER = 700, began = 0, list = [], on = {}, id = 0, timer = null, playing = false, quietTo = 0, gone = null, told = 0, stuck = null, duet = false, sent = {}, past = [], held = [], lag = null, ended = -9999;
  var tabs = window.BroadcastChannel ? new BroadcastChannel('music-piano-out') : null;
  if (tabs) tabs.onmessage = function (e) { if (e.data > 0) quietTo = Math.max(quietTo, performance.now() + Math.min(3000, e.data)); };
  function quiet(ms) { if (tabs) tabs.postMessage(ms); told = performance.now(); }
  function send(d, at) { if (Midi.send(d, at)) return true; lost(); return false; }
  // cut off in the middle of a note: the piano hears its end as soon as it is back
  function lost() { var f = gone, l = Object.keys(on); Out.stop(); if (l.length) stuck = l; if (f) f(); }
  // the page is busiest when the music begins: the first notes are handed over sooner, with their time (Bluetooth from the browser has no times)
  function ahead(now) { return now < began + 400 && !Ble.on() ? 160 : AHEAD; }
  function pump() {
    clearTimeout(timer); timer = null; var now = performance.now(), x;
    while (list.length && list[0].at <= now + ahead(now)) {
      x = list.shift(); if (x.ped != null) { if (!send([0xb0, 64, x.ped ? 127 : 0], x.at)) return; continue; } if (!x.on && on[x.m] !== x.id) continue;       // this key was struck again since: the newer note ends it
      if (x.on && x.at < now - 250) continue;                          // the computer was busy: better skipped than late
      if (x.on) { if (on[x.m] && !send([0x80, x.m, 0], x.at)) return; on[x.m] = x.id; sent[x.m] = x.at; past.push({ m: x.m, v: x.v, at: x.at }); if (past.length > 60) past.shift(); if (!send([0x90, x.m, x.v], x.at)) return; }
      else { delete on[x.m]; sent[x.m] = x.at; if (!send([0x80, x.m, 0], x.at)) return; }
    }
    if (now - told > 800) quiet(2500); if (list.length) timer = setTimeout(pump, Math.max(4, Math.min(400, list[0].at - now - AHEAD / 2)));
  }
  function add(x) { var k = list.length; while (k && (list[k - 1].at > x.at)) k--; list.splice(k, 0, x); }
  function silence(at) { Object.keys(on).forEach(function (m) { Midi.send([0x80, +m, 0], at); }); Midi.send([0xb0, 64, 0], at); Midi.send([0xb0, 123, 0], at); }
  var Out = window.Out = {
    can: function () { return Midi.ready() && Midi.sends(); },
    busy: function () { return playing; },
    // the piano came or went
    change: function () { lag = null; if (playing && !Midi.sends()) lost(); else if (stuck && Midi.sends()) { stuck.forEach(function (m) { on[m] = 1; }); stuck = null; silence(); on = {}; } },
    // incoming keys do not count now
    deaf: function () { return playing || performance.now() < quietTo; },
    // the app plays one hand and the learner the other: keys count then, except the app's own notes sent back by the piano
    duet: function (m) { return duet && playing && !on[m] && !(performance.now() - (sent[m] || -9999) < 1200); },
    // Is this key the learner's own, and not a note of the app that the piano sends back? Each note comes back once at most, with the loudness that was sent
    // (the time of a Bluetooth message can be wrong by a quarter of a second).
    // A piano that changes the loudness gives itself away: nearly all notes come back, always equally late, as nobody can play. Until that is clear, keys
    // that could be either are held back, and count afterwards when they were the learner's
    other: function (m, v, at) {
      var now = performance.now(); if (!playing && now > ended + 1200) return false;
      var same = past.filter(function (x) { return x.m === m && at >= x.at - 300 && at <= x.at + 1200; }), x = same.filter(function (x) { return !x.back && Math.abs(x.v - v) <= 1; })[0];
      if (x) { x.back = true; if (x.late == null) x.late = at - x.at; return false; }
      x = same.filter(function (x) { return !x.back && x.late == null; }).sort(function (a, b) { return Math.abs(at - a.at) - Math.abs(at - b.at); })[0]; if (!x) return true; x.late = at - x.at;
      if (lag != null && Math.abs(x.late - lag) < 45) return false;
      var l = past.filter(function (x) { return x.at < at - 400; }).slice(-16), d = l.filter(function (x) { return x.late != null && x.late < 400; }).map(function (x) { return x.late; }).sort(function (a, b) { return a - b; });
      if (l.length < 8) { held.push(at); return false; }
      if (l.filter(function (x) { return x.back; }).length < .6 * l.length && d.length >= .9 * l.length && d[Math.floor(d.length * .9)] - d[Math.floor(d.length * .1)] < 45) { lag = d[d.length >> 1]; held = []; return false; }
      held.forEach(function (a) { Real.touch(a); }); held = []; return true;
    },
    start: function (lost, two) { Out.stop(); playing = true; began = performance.now(); duet = !!two; sent = {}; past = []; held = []; gone = lost; Midi.clear(); quiet(2500); },
    // one note: key, start in ms (performance.now), length in ms, loudness 1 to 127
    note: function (m, at, dur, v) { if (!playing || m < 21 || m > 108) return; var n = ++id; add({ on: true, m: m, at: at, v: v, id: n }); add({ on: false, m: m, at: at + Math.max(40, dur), id: n }); pump(); },
    // the sustain pedal, down or up
    pedal: function (down, at) { if (!playing) return; add({ ped: down, at: at }); pump(); },
    // now, and once more after the notes that were already on their way
    stop: function () {
      if (!playing) return; playing = false; ended = performance.now(); gone = null; clearTimeout(timer); timer = null; list = []; Midi.drain(); silence(); silence(performance.now() + ahead(performance.now()) + 20); on = {};
      quiet(duet ? 1 : AFTER); if (duet) { duet = false; return; } quietTo = performance.now() + AFTER; if (window.Real) Real.skip(quietTo);
    }
  };
  addEventListener('pagehide', function () { stopSound(); Out.stop(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && playing) { stopSound(); Out.stop(); } });
})();
