/* Full pieces and the learner's own MusicXML files: engraved with OpenSheetMusicDisplay, with the notes read out for
   playback and grading. Repeats are played once, going straight to the last ending, and grace notes are shown but not played. */
(function () {
  'use strict';
  var V = (document.currentScript.src.match(/v=([^&]+)/) || [0, '1'])[1], lib;
  window.loadScript = function (src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src + '?v=' + V; s.onload = ok; s.onerror = function () { s.remove(); no(new Error(src)); }; document.head.appendChild(s); }); };
  function load() { return lib || (lib = loadScript('vendor/osmd/osmd.js').catch(function (e) { lib = null; throw e; })); }
  // string, fret and finger numbers, by bar, beat and pitch
  function hints(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml'), out = {}, part = doc.querySelector('part'); if (!part) return out;
    var num = function (el, q, d) { var x = el.querySelector(q); return x ? +x.textContent : d; }, div = 1;
    [].forEach.call(part.querySelectorAll(':scope > measure'), function (m, b) {
      var at = 0, last = 0;
      [].forEach.call(m.children, function (c) {
        if (c.tagName === 'attributes') div = num(c, 'divisions', div);
        if (c.tagName === 'backup') at -= num(c, 'duration', 0) / div;
        if (c.tagName === 'forward') at += num(c, 'duration', 0) / div;
        if (c.tagName !== 'note' || c.querySelector('grace')) return;
        var d = num(c, 'duration', 0) / div, st = c.querySelector('chord') ? last : at, p = c.querySelector('pitch');
        if (p) {
          var midi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[p.querySelector('step').textContent] + num(p, 'alter', 0) + 12 * (num(p, 'octave', 4) + 1), h = {}, f = c.querySelector('fingering');
          h.pitch = p.querySelector('step').textContent + (num(p, 'alter', 0) > 0 ? '#' : num(p, 'alter', 0) < 0 ? 'b' : '');
          if (f && /^\d/.test(f.textContent)) h.finger = +f.textContent[0]; if (c.querySelector('technical string')) { h.string = num(c, 'technical string'); h.fret = num(c, 'technical fret', 0); }
          out[b + '|' + st.toFixed(2) + '|' + midi] = h;
        }
        if (!c.querySelector('chord')) { last = at; at += d; }
      });
    });
    return out;
  }
  // printed pedal marks: [bar, beat in the bar, down?]
  function pedals(xml) {
    var out = [], part = new DOMParser().parseFromString(xml, 'application/xml').querySelector('part'), div = 1; if (!part || xml.indexOf('<pedal') < 0) return out; function num(el, q) { var x = el.querySelector(q); return x ? +x.textContent : 0; }
    [].forEach.call(part.querySelectorAll(':scope > measure'), function (m, b) {
      var at = 0; [].forEach.call(m.children, function (c) {
        if (c.tagName === 'attributes') div = num(c, 'divisions') || div; if (c.tagName === 'backup') at -= num(c, 'duration') / div; if (c.tagName === 'forward') at += num(c, 'duration') / div;
        if (c.tagName === 'direction') [].forEach.call(c.querySelectorAll('pedal'), function (p) { var y = p.getAttribute('type'), t = Math.max(0, at + num(c, 'offset') / div); if (y === 'stop' || y === 'change') out.push([b, t, false]); if (y === 'start' || y === 'change' || y === 'resume') out.push([b, t, true]); });
        if (c.tagName === 'note' && !c.querySelector('chord') && !c.querySelector('grace')) at += num(c, 'duration') / div;
      });
    });
    return out;
  }
  // bars of a first ending, when a later ending follows
  function skipped(xml) {
    var out = {}, ms = new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('part:first-of-type > measure'), open = null;
    [].forEach.call(ms, function (m, b) {
      var s = m.querySelector('ending[type=start]'), e = m.querySelector('ending[type=stop], ending[type=discontinue]');
      if (s) open = { a: b, n: parseInt(s.getAttribute('number'), 10) || 1 };
      if (open && e) { var nx = ms[b + 1] && ms[b + 1].querySelector('ending[type=start]'); if (nx && (parseInt(nx.getAttribute('number'), 10) || 1) > open.n) for (var k = open.a; k <= b; k++) out[k] = 1; open = null; }
    });
    return out;
  }
  window.XmlScore = {
    open: function (xml, meta, inst) {
      return load().then(function () {
        var box = document.createElement('div'); box.className = 'osmd';
        var o = new window.opensheetmusicdisplay.OpenSheetMusicDisplay(box, { backend: 'svg', autoResize: false, drawTitle: false, drawSubtitle: false, drawComposer: false, drawLyricist: false, drawPartNames: false, drawCredits: false, drawingParameters: 'compacttight', followCursor: false, drawMeasureNumbersOnlyAtSystemStart: true });
        return o.load(xml).then(function () {
          var none = {}, ms = o.Sheet.SourceMeasures, tech = typeof xml === 'string' && xml.indexOf('<') >= 0 && xml.slice(0, 2) !== 'PK' ? hints(xml) : none, skip = tech === none ? {} : skipped(xml), recs = [], byNote = new Map(), at = 0, barAt = [];
          ms.forEach(function (m, b) {
            barAt.push(at); if (skip[b]) return; var len = m.Duration.RealValue * 4;
            m.VerticalSourceStaffEntryContainers.forEach(function (c) { c.StaffEntries.forEach(function (se) { if (se) se.VoiceEntries.forEach(function (v) {
              if (v.IsGrace) return;
              v.Notes.forEach(function (n) {
                if (n.isRest() || n.IsCueNote) return;
                var beat = v.Timestamp.RealValue * 4, midi = n.halfTone + 12, dur = n.Length.RealValue * 4, tie = n.NoteTie;
                if (tie && tie.StartNote !== n && byNote.get(tie.StartNote)) { var r0 = byNote.get(tie.StartNote); r0.dur += dur; byNote.set(n, r0); return; }
                var h = tech[b + '|' + beat.toFixed(2) + '|' + midi] || {}, r = { start: at + beat, midi: midi, dur: dur, lh: h.finger, pitch: h.pitch || '', rh: '', src: n, hand: n.ParentStaff && n.ParentStaff.idInMusicSheet > 0 ? 'L' : 'R' };
                if (h.string) { r.string = h.string; r.fret = h.fret; } byNote.set(n, r); recs.push(r);
              });
            }); }); });
            at += len;
          });
          barAt.push(at); var peds = [], dn = null; (tech === none ? [] : pedals(xml)).forEach(function (p) { if (skip[p[0]]) return; var x = barAt[p[0]] + p[1]; if (dn != null && x > dn) peds.push([dn, x]); dn = p[2] ? x : null; }); if (dn != null) peds.push([dn, at]);
          recs.sort(function (a, b) { return a.start - b.start || a.midi - b.midi; });
          if (!recs.length) throw new Error('no notes');
          var ev = []; recs.forEach(function (r) { var e = ev[ev.length - 1]; if (!e || r.start - e.start > .01) ev.push(e = { start: r.start, notes: [] }); if (!e.notes.some(function (n) { return n.midi === r.midi; })) e.notes.push(r); });
          ev.forEach(function (e) { e.dur = Math.min.apply(null, e.notes.map(function (n) { return n.dur; })); });
          var ts = ms[Math.min(1, ms.length - 1)].ActiveTimeSignature, unit = ts && ts.Denominator >= 8 ? .5 : 1, full = ts ? ts.RealValue * 4 : 4, pick = barAt[1] < full - .01 && ms.length > 1;
          var frets = inst.view === 'fretboard' && recs.every(function (r) { return r.string; });
          return { id: meta.id, title: meta.title, bpm: meta.bpm || Math.round(o.Sheet.DefaultStartTempoInBpm) || 72, bpb: full, unit: unit, count: full, firstBar: meta.firstBar || (pick ? 0 : 1), bars: ms.length, barAt: barAt, peds: peds, events: ev, view: inst.view === 'fretboard' && !frets ? 'none' : inst.view, sound: inst.samples, credit: meta.credit, sight: meta.kind === 'sight-reading', osmd: o, box: box };
        });
      });
    },
    // draw into the page and mark each note's drawing with its event number
    draw: function (ex, host, zoom) {
      var R = ex.osmd.EngravingRules; host.replaceChildren(ex.box); ex.osmd.zoom = zoom; ex.osmd.render();
      // lines whose notes and beams reach into the next line's height are set a little further apart, once, so that each can be shown alone
      var close = lines(ex, zoom); if (close > 0 && !ex.apart) { ex.apart = true; R.MinSkyBottomDistBetweenSystems += close / (10 * zoom) + .4; ex.osmd.render(); lines(ex, zoom); }
      ex.events.forEach(function (e, i) { e.notes.forEach(function (n) { try { var g = R.GNote(n.src), el = g && g.getSVGGElement && g.getSVGGElement(); if (el) { el.classList.add('ev'); el.dataset.i = i; } } catch (err) { /* a note without a drawing */ } }); });
    }
  };
  // where each line of music is on the page, in pixels; returns how far neighbors overlap at most
  function lines(ex, zoom) {
    var l = ex.lines = [], y0 = ex.box.getBoundingClientRect().top; ex.osmd.GraphicSheet.MusicPages.forEach(function (p) { p.MusicSystems.forEach(function (s) { var b = s.PositionAndShape, y = b.AbsolutePosition.y; l.push([(y + b.BorderTop) * 10 * zoom, (y + b.BorderBottom) * 10 * zoom]); }); });
    var mid = l.map(function (x) { return x.slice(); });
    ex.box.querySelectorAll('.vf-stavenote,.vf-beam').forEach(function (g) { var b = g.getBoundingClientRect(), a = b.top - y0, z = b.bottom - y0, m = (a + z) / 2, k = 0, d = 1e9; if (!b.height) return; mid.forEach(function (x, i) { var q = Math.max(x[0] - m, m - x[1], 0) + Math.abs((x[0] + x[1]) / 2 - m) / 1e4; if (q < d) { d = q; k = i; } }); l[k][0] = Math.min(l[k][0], a - 2); l[k][1] = Math.max(l[k][1], z + 2); });
    return l.reduce(function (m, x, k) { return k ? Math.max(m, l[k - 1][1] - x[0]) : m; }, 0);
  }
})();
