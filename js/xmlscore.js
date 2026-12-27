/* Full pieces and the learner's own MusicXML files: engraved with OpenSheetMusicDisplay, with the notes read out for
   playback and grading. Repeats are played once, going straight to the last ending, and grace notes are shown but not played. */
(function () {
  'use strict';
  var V = (document.currentScript.src.match(/v=([^&]+)/) || [0, '1'])[1], lib;
  window.loadScript = function (src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src + '?v=' + V; s.onload = ok; s.onerror = function () { s.remove(); no(new Error(src)); }; document.head.appendChild(s); }); };
  function load() { return lib || (lib = loadScript('vendor/osmd/osmd.js').catch(function (e) { lib = null; throw e; })); }
  // string, fret and finger numbers, by bar, beat and pitch, and the hand where it is not the one of the staff:
  // <play><other-play type="hand">left</other-play></play> in a note of the upper staff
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
          var hd = c.querySelector('play > other-play[type=hand]'); if (hd) h.hand = hd.textContent.trim() === 'left' ? 'L' : 'R';
          var k = b + '|' + st.toFixed(2) + '|' + midi; if (out[k] && out[k].finger && !h.finger) h.finger = out[k].finger; out[k] = h;   // the finger may stand at the other voice's note of the same pitch
        }
        if (!c.querySelector('chord')) { last = at; at += d; }
      });
    });
    return out;
  }
  // guitar pieces that come with a string and a fret for every note get a TAB line under the staff. The numbers then stand there, and no longer
  // crowd the notes
  function withTab(xml) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml'), part = doc.querySelector('part'), sp = doc.querySelector('score-part'), notes = part ? [].slice.call(part.querySelectorAll('note > pitch')) : [];
    if (!notes.length || doc.querySelectorAll('part').length > 1 || doc.querySelector('staves, clef sign') && /TAB/.test(doc.querySelector('clef sign').textContent) || !notes.every(function (p) { return p.parentNode.querySelector('technical > string'); })) return xml;
    var tab = part.cloneNode(true), sp2 = sp.cloneNode(true), rid = function (root, q) { [].forEach.call(root.querySelectorAll(q), function (x) { x.remove(); }); }; tab.setAttribute('id', 'TAB'); sp2.setAttribute('id', 'TAB'); sp.parentNode.appendChild(sp2);
    rid(part, 'fingering[print-object=no]');                          // known to the fretboard, not printed again
    rid(tab, 'key, direction, harmony, lyric, fingering, tied, tie, slur, articulations, ornaments, fermata, accidental, dynamics, arpeggiate, print, ending, note:has(> grace)');
    var clef = tab.querySelector('clef'); clef.innerHTML = '<sign>TAB</sign><line>5</line>'; var sd = doc.createElement('staff-details'); sd.innerHTML = '<staff-lines>6</staff-lines>'; clef.parentNode.insertBefore(sd, clef.nextSibling);
    rid(part, 'technical > string, technical > fret'); part.parentNode.appendChild(tab); return new XMLSerializer().serializeToString(doc);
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
  // the repeat signs, endings and jumps of the sheet. steps(off) gives the bars in playing order, first bar 0; "off" names repeats
  // (by their number) that are not taken. skip: bars of a first ending, left out when nothing is repeated
  function route(xml) {
    var ms = new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('part:first-of-type > measure'), n = ms.length, fwd = {}, back = {}, end = [], open = null, seg = 0, coda = -1, dc = {}, fine = {}, to = {}, skip = {}, any = 0;
    [].forEach.call(ms, function (m, b) {
      [].forEach.call(m.querySelectorAll('repeat'), function (r) { if (r.getAttribute('direction') === 'forward') fwd[b] = 1; else { back[b] = +r.getAttribute('times') || 2; any = 1; } });
      var s = m.querySelector('ending[type=start]'), e = m.querySelector('ending[type=stop], ending[type=discontinue]');
      if (s) open = { a: b, n: (s.getAttribute('number') || '1').split(/[^0-9]+/).filter(Boolean).map(Number) }; if (open && e) { open.b = b; end.push(open); open = null; }
      if (m.querySelector('direction segno, sound[segno]')) seg = b; if (m.querySelector('direction coda, sound[coda]') && !m.querySelector('sound[tocoda]')) coda = b;
      if (m.querySelector('sound[fine]')) fine[b] = 1; if (m.querySelector('sound[tocoda]')) to[b] = 1; if (m.querySelector('sound[dacapo]')) { dc[b] = 1; any = 1; } if (m.querySelector('sound[dalsegno]')) { dc[b] = 2; any = 1; }
    });
    // endings that stand side by side belong together; the last one is played when nothing is repeated
    end.forEach(function (e, k) { var p = end[k - 1]; e.g = p && p.b === e.a - 1 && e.n[0] > p.n[0] ? p.g : { l: [] }; e.g.l.push(e); }); end.forEach(function (e) { e.last = e.g.l[e.g.l.length - 1] === e; if (!e.last) for (var k = e.a; k <= e.b; k++) skip[k] = 1; });
    function at(b) { return end.filter(function (e) { return b >= e.a && b <= e.b; })[0]; }
    function steps(off) {
      var out = [], i = 0, start = 0, pass = 1, jumped = false; off = off || {};
      while (i < n && out.length < 5000) {
        if (fwd[i] && start !== i) { start = i; pass = 1; }
        var e = at(i); if (e && i === e.a) {
          // which repeat this group belongs to is known by the sign that closes its first ending
          var sign = e.g.l[0].b, lastWay = jumped || off[sign]; if (lastWay ? !e.last : e.n.indexOf(pass) < 0 && !(e.last && pass > e.n[e.n.length - 1])) { i = e.b + 1; continue; }
        }
        out.push(i); if (jumped && fine[i]) break; if (jumped && to[i] && coda >= 0) { i = coda; continue; }
        var times = Math.max(back[i] || 0, 0); if (times && e) times = Math.max.apply(null, e.g.l.map(function (x) { return x.n[x.n.length - 1]; }));
        if (back[i] && !jumped && !off[i]) { if (pass < times) { pass++; i = start; continue; } } if (back[i] || e && e.last && i === e.b) { pass = 1; start = i + 1; }
        if (dc[i] && !jumped && !off['d' + i]) { jumped = true; i = dc[i] === 2 ? seg : 0; continue; }
        i++;
      }
      return out;
    }
    return { skip: skip, steps: steps, signs: any ? Object.keys(back).concat(Object.keys(dc).map(function (b) { return 'd' + b; })) : [] };
  }
  window.XmlScore = {
    open: function (xml, meta, inst) {
      return load().then(function () {
        // the notation library takes any other text for an address and would ask the server for it
        if (typeof xml === 'string' && xml.slice(0, 2) !== 'PK' && !/<score-(part|time)wise\b/.test(xml)) throw new Error('not MusicXML');
        var box = document.createElement('div'); box.className = 'osmd';
        var o = new window.opensheetmusicdisplay.OpenSheetMusicDisplay(box, { backend: 'svg', autoResize: false, drawTitle: false, drawSubtitle: false, drawComposer: false, drawLyricist: false, drawPartNames: false, drawCredits: false, drawingParameters: 'compacttight', followCursor: false, drawMeasureNumbersOnlyAtSystemStart: true }); o.EngravingRules.TabTupletsBracketed = o.EngravingRules.TupletNumbersInTabs = false;
        var tabbed = inst.view === 'fretboard' && typeof xml === 'string' && xml.slice(0, 2) !== 'PK' ? withTab(xml) : xml, tabs = [];
        return o.load(tabbed).then(function () {
          var none = {}, ms = o.Sheet.SourceMeasures, tech = typeof xml === 'string' && xml.indexOf('<') >= 0 && xml.slice(0, 2) !== 'PK' ? hints(xml) : none, way = tech === none ? null : route(xml), recs = [], byNote = new Map(), at = 0, barAt = [];
          ms.forEach(function (m, b) {
            barAt.push(at); var len = m.Duration.RealValue * 4;
            m.VerticalSourceStaffEntryContainers.forEach(function (c) { c.StaffEntries.forEach(function (se) { if (se) se.VoiceEntries.forEach(function (v) {
              if (v.IsGrace) return;
              v.Notes.forEach(function (n) {
                if (n.isRest() || n.IsCueNote) return;
                if (n.ParentStaff && n.ParentStaff.isTab) { tabs.push({ at: at + v.Timestamp.RealValue * 4, midi: n.halfTone + 12, src: n }); return; }
                var beat = v.Timestamp.RealValue * 4, midi = n.halfTone + 12, dur = n.Length.RealValue * 4, tie = n.NoteTie;
                if (tie && tie.StartNote !== n && byNote.get(tie.StartNote)) { var r0 = byNote.get(tie.StartNote); r0.dur = at + beat + dur - r0.start; r0.on.push({ at: at + beat, src: n }); byNote.set(n, r0); return; }
                var h = tech[b + '|' + beat.toFixed(2) + '|' + midi] || {}, r = { start: at + beat, midi: midi, dur: dur, lh: h.finger, pitch: h.pitch || '', rh: '', src: n, on: [], hand: h.hand || (n.ParentStaff && n.ParentStaff.idInMusicSheet > 0 ? 'L' : 'R') };
                if (h.string) { r.string = h.string; r.fret = h.fret; } byNote.set(n, r); recs.push(r);
              });
            }); }); });
            at += len;
          });
          barAt.push(at); var peds = [], dn = null; (tech === none ? [] : pedals(xml)).forEach(function (p) { var x = barAt[p[0]] + p[1]; if (dn != null && x > dn) peds.push([dn, x]); dn = p[2] ? x : null; }); if (dn != null) peds.push([dn, at]);
          recs.sort(function (a, b) { return a.start - b.start || a.midi - b.midi; });
          if (!recs.length) throw new Error('no notes');
          var ev = []; recs.forEach(function (r) { var e = ev[ev.length - 1]; if (!e || r.start - e.start > .01) ev.push(e = { start: r.start, notes: [] }); var same = e.notes.filter(function (n) { return n.midi === r.midi; })[0]; if (!same) e.notes.push(r); else { same.dur = Math.max(same.dur, r.dur); (same.twins = same.twins || []).push(r.src); same.on = same.on.concat(r.on); } });
          // a key that is struck again while another voice still holds it: the first stroke ends there, the second lasts as long as either voice
          var last = {}; ev.forEach(function (e) { e.notes.forEach(function (n) { var p = last[n.midi], x = p && p.start + p.dur; if (p && x > n.start + .01) { n.dur = Math.max(n.dur, x - n.start); p.dur = n.start - p.start; n.on = n.on.concat(p.on.filter(function (o) { return o.at > n.start - .01; })); p.on = p.on.filter(function (o) { return o.at <= n.start - .01; }); } last[n.midi] = n; }); });
          // the numbers of the TAB line belong to the same notes
          tabs.forEach(function (x) { ev.forEach(function (e) { if (Math.abs(e.start - x.at) < .01) e.notes.forEach(function (n) { if (n.midi === x.midi) (n.tabs = n.tabs || []).push(x.src); }); }); });
          ev.forEach(function (e) { e.dur = Math.min.apply(null, e.notes.map(function (n) { return n.dur; })); });
          var ts = ms[Math.min(1, ms.length - 1)].ActiveTimeSignature, unit = ts && ts.Denominator >= 8 ? .5 : 1, full = ts ? ts.RealValue * 4 : 4, pick = barAt[1] < full - .01 && ms.length > 1;
          var frets = inst.view === 'fretboard' && recs.every(function (r) { return r.string; });
          return { id: meta.id, title: meta.title, bpm: meta.bpm || Math.round(o.Sheet.DefaultStartTempoInBpm) || 72, bpb: full, unit: unit, count: full, firstBar: meta.firstBar || (pick ? 0 : 1), no: tech === none ? null : numbers(xml), bars: ms.length, barAt: barAt, crossed: recs.some(function (r) { return r.hand !== (r.src.ParentStaff && r.src.ParentStaff.idInMusicSheet > 0 ? 'L' : 'R'); }), peds: peds, marks: tech === none ? [] : Feel.read(xml), skip: way ? way.skip : {}, way: way && way.signs.length ? way : null, events: ev, view: inst.view === 'fretboard' && !frets ? 'none' : inst.view, sound: inst.samples, credit: meta.credit, sight: meta.kind === 'sight-reading', osmd: o, box: box };
        });
      });
    },
    cells: cells,
    // after the last drawing: tempo words, loudness marks and hairpins that touch a note, a stem or a beam step aside a little, as an
    // engraver would set them, and the bar number 1 after an upbeat goes: beside the first notes it looks like a fingering
    tidy: function (ex) {
      var box = ex.box, solid = [], rows = [], movers = [], rect = function (e) { var q = e.getBoundingClientRect(); return { l: q.left - 1.5, r: q.right + 1.5, t: q.top - 1, b: q.bottom + 1 }; }, over = function (q, z, dy, dx) { return Math.max(0, Math.min(q.r + (dx || 0), z.r) - Math.max(q.l + (dx || 0), z.l)) * Math.max(0, Math.min(q.b + dy, z.b) - Math.max(q.t + dy, z.t)); };
      if (ex.firstBar === 0) box.querySelectorAll('.osmd-measure-number').forEach(function (g) { if (g.textContent.trim() === '1') g.remove(); });
      // a slur that goes on from the line before begins after the clef and the key, not at the edge of the staff
      box.querySelectorAll('.osmd-staffline').forEach(function (l) {
        var st = l.querySelector('.vf-stave'), c = l.querySelectorAll('.vf-curve path'), edge = -1; if (!st || !c.length) return; var x0 = st.getBoundingClientRect().left, n1 = l.querySelector('.vf-notehead'), x1 = n1 ? n1.getBoundingClientRect().left : 1e9;
        l.querySelectorAll('.vf-measure:first-of-type .vf-clef, .vf-measure:first-of-type .vf-keysignature, .vf-measure:first-of-type .vf-timesignature').forEach(function (e) { var q = e.getBoundingClientRect(); if (q.width && q.left < x1) edge = Math.max(edge, q.right + 3); });
        c.forEach(function (e) {
          var q = e.getBoundingClientRect(), m = e.getScreenCTM(); if (!m || q.left > x0 + 4 || edge < 0) return; var r = (q.right - m.e) / m.a, k = (q.right - Math.min(edge, q.right - 12)) / q.width, n = 0; if (k <= 0 || k >= 1) return;
          e.setAttribute('d', e.getAttribute('d').replace(/-?\d*\.?\d+(?:e-?\d+)?/g, function (v) { return n++ % 2 ? v : (r + (v - r) * k).toFixed(2); }));
        });
      });
      box.querySelectorAll('.vf-notehead, .vf-stem, .vf-flag, .vf-clef path, .vf-timesignature path').forEach(function (e) { solid.push(rect(e)); });
      box.querySelectorAll('.vf-modifiers path').forEach(function (e) { var q = rect(e); q.w = .5; solid.push(q); });
      box.querySelectorAll('.vf-beam').forEach(function (e) { var m = e.getScreenCTM(), n = e.getTotalLength ? e.getTotalLength() : 0; for (var k = 0; m && n && k < 24; k++) { var p = e.getPointAtLength(n * k / 24).matrixTransform(m); solid.push({ l: p.x - 4, r: p.x + 4, t: p.y - 2, b: p.y + 2 }); } });
      box.querySelectorAll('.vf-stave path').forEach(function (e) { var q = e.getBoundingClientRect(); if (q.width) rows.push({ l: q.left, r: q.right, t: q.top - 1, b: q.bottom + 1 }); });
      box.querySelectorAll('.vf-text:not(.osmd-fingering):not(.osmd-measure-number), text.vf-repetition').forEach(function (g) { movers.push({ g: [g], q: rect(g), up: g.classList.contains('osmd-tempo') || g.classList.contains('vf-repetition') }); });
      var w = [].slice.call(box.querySelectorAll('.osmd-wedge')); for (var k = 0; k + 1 < w.length; k += 2) { var p = rect(w[k]), q = rect(w[k + 1]); if (Math.abs(p.l - q.l) < 3 && Math.abs(p.r - q.r) < 3) movers.push({ g: [w[k], w[k + 1]], q: { l: p.l, r: p.r, t: Math.min(p.t, q.t), b: Math.max(p.b, q.b) } }); }
      var nums = [].map.call(box.querySelectorAll('.osmd-fingering'), function (e) { var q = e.getBoundingClientRect(); return { l: q.left - 1, r: q.right + 1, t: q.top + .2 * q.height, b: q.bottom - .2 * q.height }; }), threes = [].map.call(box.querySelectorAll('.vf-tuplet'), function (e) { var q = rect(e); q.t -= 2; q.b += 2; return q; });
      movers.forEach(function (m) {
        var at1 = function (z) { return z.l < m.q.r && z.r > m.q.l && z.t < m.q.b + 18 && z.b > m.q.t - 18; }, by = solid.concat(nums, threes).filter(at1), ln = rows.filter(at1), best = 0, least = 1e9; if (!by.some(function (z) { return over(m.q, z, 0) > 0; })) return;
        [0, -2, 2, -4, 4, -6, 6, -9, 9, -12, 12, -15, 15].forEach(function (dy) {
          if (m.up && dy > 0) return; var c = Math.abs(dy) * .4; by.forEach(function (z) { var a = over(m.q, z, dy); if (a > 0) c += z.w ? 3 * z.w * a : 3 * a + 8; }); ln.forEach(function (z) { c += Math.max(0, over(m.q, z, dy) - over(m.q, z, 0)); }); movers.forEach(function (z) { if (z !== m) c += 3 * over(m.q, z.q, dy); }); if (c < least) { least = c; best = dy; }
        });
        if (!best) return; m.q.t += best; m.q.b += best; m.g.forEach(function (g) { var c = g.getScreenCTM(); g.setAttribute('transform', 'translate(0,' + (best / (c ? c.d : 1)).toFixed(2) + ')'); });
      });
      // "Fine" and "D.C." keep a small distance from a finger number: a little to the right, or up when there is no room
      box.querySelectorAll('text.vf-repetition').forEach(function (e) {
        var q = e.getBoundingClientRect(), c = e.getScreenCTM(), k = c ? c.a : 1, near = nums.filter(function (z) { return z.l < q.right + 3 && z.r > q.left - 4 && z.t < q.bottom - 3 && z.b > q.top + 3; }); if (!near.length) return;
        var dx = Math.max.apply(null, near.map(function (z) { return z.r + 5 - q.left; })), up = Math.min.apply(null, near.map(function (z) { return z.t - q.bottom; })), side = dx < 14 && q.right + dx < box.getBoundingClientRect().right - 14;
        e.setAttribute('transform', side ? 'translate(' + (dx / k).toFixed(2) + ',0)' : 'translate(0,' + (up / k).toFixed(2) + ')');
      });
      // a bar line that runs through a word stops around the letters
      var rods = [].map.call(box.querySelectorAll('.vf-connector rect'), function (e) { return { e: e, q: e.getBoundingClientRect() }; }).filter(function (z) { return z.q.width < 5 && z.q.height; });
      movers.forEach(function (m) {
        var g = m.g[0]; if (m.g.length > 1) return; var z = rods.filter(function (z) { return z.q.left > m.q.l + 2 && z.q.right < m.q.r - 2 && z.q.top < m.q.b - 5 && z.q.bottom > m.q.t + 5; })[0]; if (!z) return;
        z.e.closest('.osmd-staffline').appendChild(g); g.classList.add('onbar');
      });
      // a slur or a tie that runs through an accent, a beam, a flag, a clef or a word is set a little further out, away from the notes
      box.querySelectorAll('.vf-curve path, .vf-stavetie path').forEach(function (e) {
        var m = e.getScreenCTM(), n = m && e.getTotalLength ? e.getTotalLength() : 0, q = e.getBoundingClientRect(), P = [], k, best = 0, least; if (!n || q.width < 8) return; var tie = !!e.closest('.vf-stavetie');
        for (k = 0; k <= 60; k++) { var p = e.getPointAtLength(n * k / 60).matrixTransform(m), f = (p.x - q.left) / q.width; P.push([p.x, p.y, f < .07 || f > .93 || p.x - q.left < 9 || q.right - p.x < 9]); }
        var l = solid.concat(movers.map(function (o) { return { l: o.q.l, r: o.q.r, t: o.q.t + 2, b: o.q.b - 2, w: 1 }; })).filter(function (z) { return z.l < q.right && z.r > q.left && z.t < q.bottom + 20 && z.b > q.top - 20; });
        function hits(dy) { return P.reduce(function (c, p) { return c + (l.some(function (z) { return (z.w || !p[2]) && p[0] > z.l + 1.6 && p[0] < z.r - 1.6 && p[1] + dy > z.t + 1.1 && p[1] + dy < z.b - 1.1; }) ? 1 : 0); }, 0); }
        least = hits(0); if (!least) return; var mid = P.reduce(function (c, p) { return Math.abs(p[0] - q.left - q.width / 2) < Math.abs(c[0] - q.left - q.width / 2) ? p : c; }), up = mid[1] < (P[0][1] + P[30][1]) / 2 ? -1 : 1;
        (tie ? [1, 2, 3, 4] : [2, 4, 6, 8, 10, 12, 14]).some(function (d) { var h = hits(up * d); if (h < least) { least = h; best = up * d; } return !h; });
        if (best) e.setAttribute('transform', 'translate(0,' + (best / m.d).toFixed(2) + ')');
      });
      // a finger number that a slur or a tie runs through steps aside, together with the numbers above and below it
      var arcs = [], piles = [], digit = function (e) { var q = e.getBoundingClientRect(), h = q.height; return { g: e, l: q.left - .5, r: q.right + .5, t: q.top + .2 * h, b: q.bottom - .22 * h, h: h }; };
      box.querySelectorAll('.vf-curve path, .vf-stavetie path').forEach(function (e) { var m = e.getScreenCTM(), n = m && e.getTotalLength ? e.getTotalLength() : 0; for (var k = 0; n && k < 40; k++) { var p = e.getPointAtLength(n * k / 40).matrixTransform(m); arcs.push({ l: p.x - 2, r: p.x + 2, t: p.y - 1.5, b: p.y + 1.5 }); } });
      var fg = [].map.call(box.querySelectorAll('.osmd-fingering'), digit); if (arcs.length) fg.forEach(function (d) { var y = piles.filter(function (z) { return z.some(function (o) { return Math.abs(o.l - d.l) < 4 && Math.min(Math.abs(o.t - d.b), Math.abs(d.t - o.b)) < .7 * d.h; }); })[0]; if (y) y.push(d); else piles.push([d]); });
      piles.forEach(function (z) {
        var cut = function (l, dy, w, dx, each) { return z.reduce(function (c, d) { return l.reduce(function (c, o) { var a = over(d, o, dy, dx); return a > 0 ? c + w * a + (each || 0) : c; }, c); }, 0); }, l = Math.min.apply(null, z.map(function (d) { return d.l; })) - 12, r = Math.max.apply(null, z.map(function (d) { return d.r; })) + 12, near = function (o) { return o.l < r && o.r > l && Math.abs((o.t + o.b) / 2 - (z[0].t + z[0].b) / 2) < 90; }, a1 = arcs.filter(near), best = null, least = 1e9;
        if (!a1.length || !cut(a1, 0, 1)) return;
        var s1 = solid.concat(movers.map(function (m) { return m.q; })).filter(near), r1 = rows.filter(near), f1 = fg.filter(function (d) { return z.indexOf(d) < 0 && near(d); });
        [0, 3, -3, 6, -6, 9, -9, 12, -12, 15, -15, 18, -18, 22, -22].forEach(function (dy) { [0, 5, -5, 8, -8, 11, -11].forEach(function (dx) {
          var c = Math.abs(dy) * .5 + Math.abs(dx) + cut(a1, dy, 3, dx, 4) + cut(s1, dy, 3, dx, 10) + cut(f1, dy, 3, dx, 10) + cut(r1, dy, 0, dx, 25); if (c < least) { least = c; best = [dx, dy]; }
        }); });
        if (best[0] || best[1]) z.forEach(function (d) { var c = d.g.getScreenCTM(), k = c ? c.d : 1; d.t += best[1]; d.b += best[1]; d.l += best[0]; d.r += best[0]; d.g.setAttribute('transform', 'translate(' + (best[0] / k).toFixed(2) + ',' + (best[1] / k).toFixed(2) + ')'); });
      });
      // the letters of the right hand under two chords that stand close together: a small gap between them, so that they do not read as one word
      box.querySelectorAll('.osmd-staffline').forEach(function (l) {
        var w = [].map.call(l.querySelectorAll('.osmd-lyrics'), function (g) { var q = g.getBoundingClientRect(); return { g: g, l: q.left, r: q.right, t: q.top, h: q.height, x: 0 }; }).sort(function (x, y) { return x.l - y.l; }), gap = function (i) { return w[i] && w[i + 1] ? Math.abs(w[i].t - w[i + 1].t) > 4 ? 99 : w[i + 1].l + w[i + 1].x - w[i].r - w[i].x : 9; };
        w.forEach(function (o, i) { var want = .28 * o.h, need = want - gap(i), d; if (need <= 0 || i + 1 >= w.length) return; d = Math.max(0, Math.min(need, 6, gap(i + 1) - want)); w[i + 1].x += d; if (need > d) o.x -= Math.max(0, Math.min(need - d, 6, gap(i - 1) - want)); });
        w.forEach(function (o) { if (!o.x) return; var c = o.g.getScreenCTM(); o.g.setAttribute('transform', 'translate(' + (o.x / (c ? c.a : 1)).toFixed(2) + ',0)'); });
      });
      // a word such as "Fine" that would lie on finger numbers in a narrow line goes above them
      var marks1 = [].map.call(box.querySelectorAll('.osmd-fingering'), digit), firm = marks1.concat([].map.call(box.querySelectorAll('.vf-notehead, .vf-stem, .vf-flag'), rect));
      movers.forEach(function (m) {
        var g = m.g[0], q = rect(g), h = q.b - q.t, d; if (m.g.length > 1 || !/[a-z]{3}/i.test(g.textContent) || !marks1.some(function (z) { return over(q, z, 0) > 4; })) return;
        for (d = 2; d <= 3 * h; d += 2) if (!firm.some(function (z) { return over(q, z, -d) > 0; })) break; if (d > 3 * h) return;
        var c = g.getScreenCTM(), was = /translate\((-?[\d.]+)[ ,]+(-?[\d.]+)/.exec(g.getAttribute('transform') || '') || [0, 0, 0]; g.setAttribute('transform', 'translate(' + was[1] + ',' + (+was[2] - d / (c ? c.d : 1)).toFixed(2) + ')');
      });
    },
    // draw into the page and mark each note's drawing with its event number; per: at most so many bars in a line, all lines to the full width
    // room: more space between the lines, in pixels
    draw: function (ex, host, zoom, per, room) {
      var R = ex.osmd.EngravingRules, n, wide = host.clientWidth >= 700; ex.drawn = [zoom, per || 0, room || 0]; host.replaceChildren(ex.box); ex.osmd.zoom = zoom; if (ex.gap == null) ex.gap = R.MinSkyBottomDistBetweenSystems; R.MinSkyBottomDistBetweenSystems = ex.gap + (room || 0) / (10 * zoom);
      // notes as far apart as in a printed book where the page is wide enough
      R.VoiceSpacingMultiplierVexflow = wide ? .9 : .68; R.VoiceSpacingAddendVexflow = wide ? 3 : 2;
      R.TabBeamsRendered = false; R.RenderXMeasuresPerLineAkaSystem = per || 0; R.StretchLastSystemLine = !!per; ex.osmd.render();
      // like a printed page: the last line also reaches the right side, unless it holds only a few bars
      n = bars(ex); if (n.length === 1 || n[n.length - 1] > .5 * n[n.length - 2]) { if (!per) { R.StretchLastSystemLine = true; ex.osmd.render(); } } else if (per) { R.StretchLastSystemLine = false; ex.osmd.render(); }
      // lines whose notes, beams, fingerings and ending brackets reach into the next line's height are set a little further apart, so that each can be shown alone
      var close = lines(ex, zoom); for (ex.apart = ex.apart || 0; close > 0 && ex.apart < 3; ex.apart++) { ex.gap += close / (10 * zoom) + .4; R.MinSkyBottomDistBetweenSystems = ex.gap + (room || 0) / (10 * zoom); ex.osmd.render(); close = lines(ex, zoom); }
      // "ev": the notes that begin at an event; "tl": the printed end of a tie, which only goes on sounding; data-at: its beat
      function tag(src, midi, i, at) { try { var g = R.GNote(src), el = g && g.getSVGGElement && g.getSVGGElement(); if (!el || at != null && el.classList.contains('ev')) return; el.classList.add(at == null ? 'ev' : 'tl'); if (at == null) { el.classList.remove('tl'); el.dataset.i = i; } else el.dataset.at = at; (el.midis = el.midis || []).push(midi); if (at != null) (el.from = el.from || {})[midi] = i; } catch (err) { /* a note without a drawing */ } }
      ex.events.forEach(function (e, i) { e.notes.forEach(function (n) { tag(n.src, n.midi, i); (n.twins || []).concat(n.tabs || []).forEach(function (s) { tag(s, n.midi, i); }); }); });
      ex.events.forEach(function (e, i) { e.notes.forEach(function (n) { n.on.forEach(function (x) { tag(x.src, n.midi, i, x.at); }); }); });
    }
  };
  // the bar numbers printed on the sheet: a part cut from a piece keeps its own, and both halves of a bar with a repeat sign in the middle have the same
  function numbers(xml) { var l = []; new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('part:first-of-type > measure').forEach(function (m) { l.push(parseInt((m.getAttribute('number') || '').replace(/^X/, ''), 10)); }); return l.some(isNaN) ? null : l; }
  // where each bar stands: its line, its left side behind clef and key, and its right side, in pixels
  function cells(ex) {
    var out = [], k = 10 * ex.osmd.zoom, line = 0, staffs = ex.box.querySelectorAll('.osmd-staffline'), n = ex.osmd.Sheet.Staves.length, x0 = ex.box.getBoundingClientRect().left; ex.osmd.GraphicSheet.MusicPages.forEach(function (p) { p.MusicSystems.forEach(function (s) { s.GraphicalMeasures.forEach(function (g) {
      var m = g[0], x = m.PositionAndShape.AbsolutePosition.x; out.push({ line: line, bar: m.parentSourceMeasure.measureListIndex, l: x * k, r: (x + m.PositionAndShape.Size.width) * k });
    }); line++; }); });
    // a line begins at its first note or rest
    if (staffs.length === line * n) out.forEach(function (c, i) { if (i && out[i - 1].line === c.line) return; for (var q = 0, a = c.r; q < n; q++) { var m = staffs[c.line * n + q].querySelector('.vf-measure'); if (m) m.querySelectorAll('.vf-stavenote,.vf-tabnote').forEach(function (g) { a = Math.min(a, g.getBoundingClientRect().left - x0 - 6); }); } c.l = Math.max(c.l, a); });
    return out;
  }
  // the number of bars in each line
  function bars(ex) { var n = []; ex.osmd.GraphicSheet.MusicPages.forEach(function (p) { p.MusicSystems.forEach(function (s) { n.push(s.GraphicalMeasures.length); }); }); return n; }
  // where each line of music is on the page, in pixels; returns how far neighbors overlap at most
  function lines(ex, zoom) {
    var l = ex.lines = [], y0 = ex.box.getBoundingClientRect().top; ex.osmd.GraphicSheet.MusicPages.forEach(function (p) { p.MusicSystems.forEach(function (s) { var b = s.PositionAndShape, y = b.AbsolutePosition.y; l.push([(y + b.BorderTop) * 10 * zoom, (y + b.BorderBottom) * 10 * zoom]); }); });
    var mid = l.map(function (x) { return x.slice(); });
    ex.box.querySelectorAll('.vf-stavenote,.vf-beam,text').forEach(function (g) { var b = g.getBoundingClientRect(), a = b.top - y0, z = b.bottom - y0, m = (a + z) / 2, k = 0, d = 1e9; if (!b.height) return; mid.forEach(function (x, i) { var q = Math.max(x[0] - m, m - x[1], 0) + Math.abs((x[0] + x[1]) / 2 - m) / 1e4; if (q < d) { d = q; k = i; } }); l[k][0] = Math.min(l[k][0], a - (g.nodeName === 'text' ? 9 * zoom : 2)); l[k][1] = Math.max(l[k][1], z + 2); });
    return l.reduce(function (m, x, k) { return k ? Math.max(m, l[k - 1][1] - x[0]) : m; }, 0);
  }
})();
