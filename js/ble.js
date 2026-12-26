/* A piano over Bluetooth, straight from the browser (Bluetooth LE MIDI through Web Bluetooth: Chrome and Edge, not Safari).
   Ble.connect(all) opens the browser's own list of devices; the notes go to Ble.onmidi([status, a, b], time in ms).
   Audio Bluetooth (speaker, headphones) is a different thing and carries no keys. */
(function () {
  'use strict';
  var SVC = '03b80e5a-ede8-4b33-a751-6ce34ec4c700', CHR = '7772e5db-3868-4112-a1a9-f2669d106bf3', dev = null, on = false, off0 = null, last = 0, run = 0, wait = 0, gone = 0, chr = null, queue = [], writing = false;
  // one packet: a header byte, then messages, each with a time byte in front; a message may leave out its status byte
  function parse(b, now) {
    var hi = (b[0] & 0x3f) << 7, i = 1, lo = -1, st = run, len, at = now, out = [];
    while (i < b.length) {
      if (b[i] & 0x80) {                                        // time byte, then maybe a status byte
        var l = b[i++] & 0x7f; if (l < lo) hi += 128; lo = l; at = clock((hi + l) & 0x1fff, now);
        if (b[i] & 0x80) { st = b[i++]; if (st === 0xf0) { while (i < b.length && !(b[i] & 0x80)) i++; st = 0; continue; } if (st >= 0xf8) { st = run; continue; } if (st >= 0xf0) { while (i < b.length && !(b[i] & 0x80)) i++; st = run = 0; continue; } run = st; }
      }
      if (!st) { i++; continue; }
      len = (st & 0xe0) === 0xc0 ? 1 : 2; if (i + len > b.length) break; out.push([[st, b[i], len > 1 ? b[i + 1] : 0], at]); i += len;
    }
    return out;
  }
  // the piano's own clock (13 bits of ms) evens out the uneven delivery of Bluetooth; never more than 250 ms before arrival
  function clock(ts, now) {
    if (off0 === null || now - last > 4000) { off0 = now - ts; } last = now;
    var at = ts + off0, d; while (at < now - 4096) { at += 8192; off0 += 8192; } while (at > now + 4096) { at -= 8192; off0 -= 8192; }
    d = at - now; Ble.late = Math.max(0, -d); if (d > 0) { off0 -= d; at = now; } else if (d < -250) { off0 += -250 - d; at = now - 250; } else off0 += .02; return at;
  }
  function data(e) { var v = e.target.value, now = performance.now(); parse(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), now).forEach(function (m) { Ble.onmidi(m[0], m[1]); }); }
  // to the piano: up to four messages in one packet of at most 20 bytes, one packet after the other
  function write() {
    if (writing || !queue.length) return; if (!on || !chr) { queue = []; return; } var ts = Math.floor(performance.now()) & 0x1fff, b = [0x80 | ts >> 7], c = chr;
    queue.splice(0, 4).forEach(function (d) { b.push(0x80 | ts & 0x7f); b.push.apply(b, d); }); writing = true; b = new Uint8Array(b);
    var p; try { p = c.writeValueWithoutResponse ? c.writeValueWithoutResponse(b) : c.writeValue(b); } catch (e) { p = Promise.reject(e); }
    p.catch(function (e) { console.warn('piano', e.name); }).then(function () { writing = false; write(); });
  }
  function limit(p) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error('timeout')); }, 15000); })]); }
  function link() {
    var d = dev; return limit(d.gatt.connect().then(function (g) { return g.getPrimaryService(SVC).catch(function () { var e = new Error('audio'); e.name = 'NoMidi'; throw e; }); }).then(function (s) { return s.getCharacteristic(CHR); }).then(function (c) {
      chr = c; c.addEventListener('characteristicvaluechanged', data); return c.startNotifications().then(function () { return c.readValue().catch(function () {}); });
    })).then(function () { if (d !== dev) { d.gatt.disconnect(); return; } on = true; queue = []; writing = false; off0 = null; run = 0; Ble.onchange(); }, function (e) { try { d.gatt.disconnect(); } catch (x) { /* was not connected */ } throw e; });
  }
  // the connection stays until Disconnect is pressed, also while the page is in the background. Switched off or out of range: keep trying
  // quietly while the page is open, so the piano is back a few seconds after it is switched on
  function lost() { if (this !== dev) return; var was = on; on = false; if (was) { gone = Date.now(); Ble.onchange(); wait = 0; again(); } }
  function again() { var d = dev; if (!d || on) return; wait++; setTimeout(function () { if (d === dev && !on) link().catch(again); }, Math.min(8000, 1000 * wait)); }
  // browsers that remember a chosen piano (not Chrome by default yet) can open it again without a press
  function known() {
    if (dev || !navigator.bluetooth || !navigator.bluetooth.getDevices) return; navigator.bluetooth.getDevices().then(function (l) {
      l.forEach(function (d) { if (!d.watchAdvertisements) return; var ac = new AbortController(); d.addEventListener('advertisementreceived', function () { if (dev) return; ac.abort(); d.addEventListener('gattserverdisconnected', lost); dev = d; link().catch(again); }, { once: true }); d.watchAdvertisements({ signal: ac.signal }).catch(function () {}); });
    }).catch(function () {});
  }
  // a piano talks to one place at a time: when another tab of the app wants it, this one lets go
  var tabs = window.BroadcastChannel ? new BroadcastChannel('music-piano') : null; if (tabs) tabs.onmessage = function () { if (dev) Ble.close(); };
  var Ble = window.Ble = {
    can: !!(navigator.bluetooth && navigator.bluetooth.requestDevice), parse: parse, onmidi: function () {}, onchange: function () {}, late: 0,                 // late: how much longer than the quickest one the last packet was on its way, in ms
    name: function () { return on && dev ? dev.name || 'Bluetooth' : ''; }, on: function () { return on; }, sends: function () { return !!(on && chr && chr.properties && (chr.properties.writeWithoutResponse || chr.properties.write)); }, send: function (d) { if (!on || !chr) return false; queue.push(d); write(); return true; }, drain: function () { queue = []; }, idle: function () { return !queue.length && !writing; }, known: known, since: function () { return gone; }, waiting: function () { return !!dev && !on && wait > 0; },
    connect: function (all) {
      if (tabs) tabs.postMessage('free');
      return navigator.bluetooth.requestDevice(all ? { acceptAllDevices: true, optionalServices: [SVC] } : { filters: [{ services: [SVC] }, { namePrefix: 'WU-BT' }, { namePrefix: 'CASIO' }], optionalServices: [SVC] }).then(function (d) {
        if (dev && dev !== d) Ble.close(); if (dev !== d) d.addEventListener('gattserverdisconnected', lost); dev = d; wait = 0; if (on && d.gatt.connected) return; return link();
      });
    },
    close: function () { var d = dev; dev = null; on = false; if (d && d.gatt.connected) d.gatt.disconnect(); Ble.onchange(); }
  };
})();
