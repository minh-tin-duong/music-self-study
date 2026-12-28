/* The practice widget: sheet music, live fretboard or keyboard, player controls, "my pace" listening and recording. */
(function () {
  'use strict';
  var current = null;                                   // only one widget makes sound at a time
  // the screen stays on while something plays or records, while the practice clock runs and while the microphone listens
  var lock = null, awake = false;
  window.keepAwake = function (on) {
    awake = !!(on || (window.Clock && Clock.on) || (window.Listen && Listen.on()));
    if (window.MusicNative && MusicNative.keepAwake) MusicNative.keepAwake(awake);
    if (awake) hold(); else if (lock) { lock.release(); lock = null; }
  };
  function hold() {
    if (lock || document.hidden || !navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(function (l) { if (!awake || lock) return l.release(); lock = l; l.addEventListener('release', function () { if (lock === l) lock = null; }); }).catch(function () {});
  }
  // the browser takes it back whenever the page is left
  document.addEventListener('visibilitychange', function () { if (awake) hold(); });
  window.stopSound = function () { if (current) current.stopAll(); };
  // what: true, only while recording; 'grade', while a recording is being graded
  window.isPractising = function (what) { return !!(current && (what === 'app' ? current.sounds() : what === 'grade' ? current.grading() : what ? current.taking() : current.busy())); };
  // larger letters set on an iPhone or iPad (17 is Apple's normal size): the text of the app follows, up to a quarter larger
  function letters() {
    if (!window.CSS || !CSS.supports('font', '-apple-system-body') || !CSS.supports('-webkit-touch-callout', 'none')) return; var e = document.createElement('span'); e.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden'; document.body.appendChild(e);
    var k = parseFloat(getComputedStyle(e).fontSize) / 17; e.remove(); document.documentElement.style.setProperty('--tz', k > 1.03 ? Math.round(Math.min(1.25, k) * 100) / 100 : 1);
  }
  // a phone or tablet turned while something is typed: the field must not end up behind the keyboard
  try {
    matchMedia('(orientation: portrait)').addEventListener('change', function () {
      [350, 900].forEach(function (ms) { setTimeout(function () {
        var e = document.activeElement, v = window.visualViewport, r; if (!v || !e || !/^(INPUT|TEXTAREA)$/.test(e.tagName) || /^(checkbox|radio|range|file|button)$/.test(e.type)) return;
        r = e.getBoundingClientRect(); if (r.top < v.offsetTop + 8 || r.bottom > v.offsetTop + v.height - 12) scrollBy(0, r.top - v.offsetTop - v.height * .35);
      }, ms); });
    });
  } catch (e) { /* an old browser */ }
  addEventListener('DOMContentLoaded', letters); document.addEventListener('visibilitychange', function () { if (!document.hidden) letters(); });
  // a grade that came while the app was out of sight: iOS may close the app before anyone has read it, then the next start says so (Draft.rescue).
  // Read is a grade when the app is back in view with its sheet still open
  var unread = null;
  window.Unseen = function (rid, host) { unread = rid ? host : null; if (rid) S.unseen = rid; else if (S.unseen) delete S.unseen; else return; Store.settings(); };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && unread && unread.isConnected) Unseen(); });
  // a short message at the bottom of any page, with a link if there is something to open. With "stay" (true, or a function that is told which) it has buttons to open and to close it,
  // and waits for one of them; other short messages stand in for it without taking it away
  var note = null, noteT, kept = null;
  window.Note = function (html, href, stay) {
    if (note) note.remove(); clearTimeout(noteT); var me = document.createElement(href && !stay ? 'a' : 'div'); note = me; me.className = 'note1' + (stay ? ' stay' : ''); me.setAttribute('role', 'status'); if (href && !stay) me.href = href; me.innerHTML = html;
    function off() { if (note === me) note = null; me.remove(); if (!note && kept && kept !== me) document.body.appendChild(note = kept); }
    // already on that page: the grade may be there by now, or on its way; then the way leads to it
    function go() { if (!href || location.hash !== href) return; var g = document.querySelector('.rvbar:not([hidden]), .grading'); if (g) (g.closest('.deck') || g).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); else App.route(); }
    document.body.appendChild(me);
    if (stay) {
      kept = me; me.insertAdjacentHTML('beforeend', '<span class="row"><a class="btn sm primary" href="' + href + '">' + t('open') + '</a><button class="btn sm">' + t('close') + '</button></span>');
      me.querySelector('a').onclick = function () { kept = null; off(); if (stay.call) stay(true); go(); }; me.querySelector('button').onclick = function () { kept = null; off(); if (stay.call) stay(false); }; return;
    }
    me.onclick = function () { off(); go(); }; noteT = setTimeout(off, href ? 9000 : Math.max(1600, Math.min(3500, 55 * me.textContent.length))); // a short word goes again soon
  };

  // the title above a sheet: when it is too long for its place, first three lines, then four, then smaller letters in as many lines as it needs, so that its end (which bars) is never cut off
  window.FitTitle = function (b) {
    if (!b) return; var L = ['long', 'four', 'least'], over = function () { return b.scrollHeight > b.clientHeight + 2 || b.scrollWidth > b.clientWidth + 1; }; b.classList.remove('long', 'four', 'least');
    for (var k = 0; k < L.length && over(); k++) b.classList.add(L[k]);
  };
  window.Practice = function (host, ex, inst, o) {
    o = o || {};
    var opts = { speed: 1, from: 0, to: ex.bars - 1, loop: false, click: false, trainer: false, feel: S.feel !== false, sound: ex.chords ? 'backing' : 'all' }, draw, self = this;
    var staff = S.staff !== false, names = S.names !== false, wait = null, mic = null, rec = null, showOpts = false, curKey = '', told = false, flashT = null;
    var maxFret = 4; ex.events.forEach(function (e) { e.notes.forEach(function (n) { if (n.fret > maxFret) maxFret = n.fret; }); });
    var range = ex.range || ex.events.reduce(function (r, e) { e.notes.forEach(function (n) { r = [Math.min(r[0], n.midi), Math.max(r[1], n.midi)]; }); return r; }, [127, 0]);
    var bars = ''; for (var i = 0; i < ex.bars; i++) bars += '<option value="' + i + '">' + (Music.no(ex, i) || t('pick0')) + '</option>';
    function opt(k, on) { return '<label class="tog"><input type="checkbox" data-o="' + k + '"' + (on ? ' checked' : '') + '><span>' + t(k) + '</span></label>'; }
    // both hands are written: one of them can be chosen for listening, practice and the grade
    var two = ['L', 'R'].every(function (h) { return ex.events.some(function (e) { return e.notes.some(function (n) { return (n.hand === 'L' ? 'L' : 'R') === h; }); }); }), hands = null, late = null;
    // the repeats of the sheet are played as written, unless switched off
    opts.reps = S.reps !== false; var segOn = null;
    // the sustain pedal while the app plays: as printed, else the app's own choice for pieces of a style that uses it
    var foot = inst.view === 'keyboard' && ex.view !== 'none' && Music.pedal(ex).length > 0, en = function (x) { return x && x.en || x || ''; }, what = [ex.id, ex.libraryId, ex.lib, en(ex.title), en(ex.credit), o.by].join(' '), pk = ex.libraryId || ex.id;
    opts.pedal = foot && ((S.pedal || {})[pk] != null ? !!S.pedal[pk] : !!((ex.peds || []).length || (ex.own || ex.lib || ex.libraryId || o.by) && !/bach|petzold|mozart|clementi|kuhlau|haydn|h[aä]ndel|scarlatti|diabelli|anonym|czerny|hanon/i.test(what)));
    host.className = 'px' + (o.big ? ' big' : '');
    // a button: icon, full words, and short words for a narrow toolbar
    // the name for screen readers and voice control: the long words, with the short ones before them when they are others
    function said(full, brief) { var a = t(full), b = t(brief || full); return a.toLowerCase().indexOf(b.toLowerCase()) < 0 ? b + ', ' + a : a; }
    function face(b, ic, full, brief) { b.innerHTML = Ic(ic) + '<span class="lg">' + t(full) + '</span><span class="st">' + t(brief || full) + '</span>'; b.setAttribute('aria-label', said(full, brief)); b.classList.toggle('stp', ic === 'stop'); }
    function btn(cls, ic, full, brief) { return '<button class="btn ' + cls + '" aria-label="' + said(full, brief) + '">' + Ic(ic) + '<span class="lg">' + t(full) + '</span><span class="st">' + t(brief || full) + '</span></button>'; }
    function pm(cls) { return '<span class="spd ' + cls + '"><button class="btn icon" data-s="-5" aria-label="' + t('slower') + '">−</button><output></output><button class="btn icon" data-s="5" aria-label="' + t('faster') + '">+</button></span>'; }
    var handSel = '<label class="barsel hdsel"><span>' + t('hdPick') + '</span> <select data-hand><option value="">' + t('hdBoth') + '</option><option value="R">' + t('hdR') + '</option><option value="L">' + t('hdL') + '</option></select></label>';
    var sndSel = ex.chords ? '<label class="barsel">' + t('sound') + ' <select data-snd><option value="backing">' + t('sBack') + '</option><option value="all">' + t('sAll') + '</option><option value="none">' + t('sNone') + '</option></select></label>' : '';
    host.classList.toggle('view', !!o.view);
    host.innerHTML = '<div class="deck">' +
      '<div class="px-h"><b>' + esc(Whole(L(ex.title))) + '</b>' + (o.big ? '' : '<a class="btn sm" href="#/' + inst.id + '/play/' + encodeURIComponent(ex.id) + '">' + t('big') + '</a>') + '</div>' +
      (ex.sight ? '<p class="sight small"><b>' + t('sight') + '</b> ' + t('sightText') + ' <button class="btn sm ghost unl">' + t('sightDone') + '</button></p>' : '') + '<div class="paper"><div class="sheet" tabindex="0"></div><div class="under"></div><div class="foot2"><div class="picked" hidden></div><div class="status" role="status" aria-live="polite"></div></div></div><div class="rvbar" hidden></div><div class="inst"></div>' +
      '<div class="ctl"><span class="tg">' + btn('primary play', 'play', 'lisBtn', 'lisS') + (inst.view === 'keyboard' && (Midi.can || MicPick.device() === 'ios') ? btn('pianob', 'piano', 'poBtn', 'poS') : '') + (o.big ? '<button class="btn again" aria-pressed="false">' + Ic('loop') + '<span class="st sm1">' + t('loop') + '</span></button><button class="btn again mtb" aria-pressed="false" aria-label="' + t('click') + '" title="' + t('click') + '">' + Ic('metro') + '</button>' : '') + '</span>' +
      pm('tg') +
      (o.big ? '' : sndSel) +
      '<span class="tg">' + btn('own', 'wait', 'ownPace', 'paceS') + btn('recb', 'rec', 'recGrade', 'recS') + '</span>' + (o.big ? '' : (two ? handSel : '') + MicPick.button('ghost') + (inst.view === 'keyboard' ? Midi.button('ghost') : '')) + btn('ghost more', 'more', 'options', 'optS') + '</div>' +
      '<div class="opts" hidden>' + (o.big ? pm('') + sndSel : '') + opt('loop') + (ex.way ? '<span class="pdl">' + opt('reps', opts.reps) + '<small class="muted">' + t('rpOrder', { o: Music.order(ex) }) + '</small></span>' : '') + '<span class="pdl">' + opt('trainer') + '<small class="muted">' + t('trainerTip') + '</small></span>' + opt('click') + (two && o.big ? handSel : '') + (foot ? '<span class="pdl">' + opt('pedal', opts.pedal) + '<small class="muted">' + t((ex.peds || []).length ? 'pdPrint' : 'pdAuto') + '</small></span>' : '') + (ex.osmd ? '<span class="pdl">' + opt('feel', opts.feel) + '<small class="muted">' + t('feelS') + '</small></span>' : '') + (ex.osmd ? '<span class="barsel">' + t('size') + ' <button class="btn icon" data-z="-.1" aria-label="' + t('smaller') + '">−</button><b class="zv" role="status">' + Math.round(100 * (S.noteSize || 1)) + '%</b><button class="btn icon" data-z=".1" aria-label="' + t('larger') + '">+</button></span>' : opt('names', names)) + (o.big && ex.view !== 'none' ? opt(inst.view === 'keyboard' ? 'kbd' : 'fbd', S.kbd !== false) : '') + (!ex.osmd && inst.view === 'fretboard' ? opt('staff', staff) : '') +
      (ex.bars > 1 ? '<span class="barsel">' + t('bars') + ' <select data-b="from" aria-label="' + t('bars') + '">' + bars + '</select> ' + t('to') + ' <select data-b="to" aria-label="' + t('to') + '">' + bars + '</select></span>' : '') +
      (ex.audio ? '<a class="small" href="content/' + inst.id + '/' + esc(ex.audio) + '" download>' + t('mp3') + '</a>' : '') + (o.big ? '<span class="row nomt">' + MicPick.button('') + '<button class="btn" data-down>' + t('recs') + '</button>' + (ex.osmd && ex.raw && Print.can() ? '<button class="btn" data-print>' + t('prS') + '</button>' : '') + '</span>' : '') + '<p class="muted small">' + t('tapNote') + '</p></div></div>' + '<div class="result" aria-live="polite"></div><div class="takes"></div>' + (ex.credit ? '<details class="credit small muted"><summary>' + t('about') + '</summary><p>' + (ex.way ? t('rpOrder', { o: Music.order(ex) }) + ' ' : '') + (ex.where ? esc(ex.where) + ' ' : '') + esc(L(ex.credit)) + (ex.licenseUrl ? ' <a target="_blank" rel="license noopener" href="' + esc(ex.licenseUrl) + '">' + esc(ex.license) + '</a>' : '') + (ex.lib || ex.libraryId ? ' <a href="#/' + inst.id + '/play/' + esc(ex.lib || ex.libraryId) + '">' + t('wholeP') + '</a>' : '') + '</p></details>' : '');
    var $ = function (q) { return host.querySelector(q); }, sheet = $('.sheet'), instEl = $('.inst'), status = $('.status'), playB = $('.play'), pianoB = $('.pianob'), ownB = $('.own'), recB = $('.recb'), outs = host.querySelectorAll('output'), result = $('.result'), marks = null;
    if ($('[data-b=to]')) $('[data-b=to]').value = ex.bars - 1;

    host.querySelectorAll('[data-z]').forEach(function (b) { b.onclick = function () { S.noteSize = Math.max(.5, Math.min(1.8, Math.round(10 * ((S.noteSize || 1) + +b.dataset.z)) / 10)); Store.settings(); $('.zv').textContent = Math.round(100 * S.noteSize) + '%'; engrave(); }; });
    // a grade or a message below the sheet makes the page lower: the print stays as it is, with the same bars in each line, and fewer lines show.
    // Where only one or two lines fit, the whole print gets a little smaller instead
    var inked = null, sizes = {}; // the print by the width of the sheet: a device turned sideways and back finds the size it had
    // less room than before, because a grade came under the sheet: the notes keep their size. First the space between the lines goes, then the notes
    // get a little smaller, but only as far as the lines that were in view then really fit. Else one line less is better than small notes
    function lower(z) {
      var d = inked.d, n = inked.n, H = lastH - 14, l, h; function high(m) { l = ex.lines; return l[Math.min(m, l.length) - 1][1] - l[0][0]; } function put(k, gap) { if (k < 1) { ex.box.style.width = 100 * k + '%'; ex.box.style.marginLeft = 50 * (1 - k) + '%'; } XmlScore.draw(ex, sheet, d[0] * k, d[1], gap); }
      // three lines and more: the gaps between them give the room that the grade takes, so that as many lines stay in view as before
      var all = ex.lines.length === n, g = d[2] - (inked.e - lastH + 2) / (n - (all ? 1 : .5)); if (n > 2 && inked.e > lastH) {
        if (g >= 0) { put(1, g); if (high(n) <= H + 8) return; } if (all) { put(1, 0); h = high(n); if (h <= H + 8) return; if (H / h >= .9) { put(H / h, 0); return; }
          // else fewer lines with more bars in each, if the notes stay nearly as large
          snug(z, 2); l = ex.lines; if (high(l.length) <= H + 8 && ex.drawn[0] >= .75 * d[0]) return; ex.box.style.width = ex.box.style.marginLeft = ''; } put(1, d[2]); return;
      }
      put(1, d[2]); if (n > 2 || inked.e <= lastH) return; if (d[2]) put(1, 0); l = ex.lines; h = high(n); if (h <= H) { if (n > 1 && d[2]) put(1, Math.min(d[2], (H - h) / (n - 1) * .96)); return; }
      if (H / h < .7) h = high(1); if (h > H) put(Math.max(.6, H / h), 0);
    }
    function engrave() {
      if (o.big) { lastW = sheet.clientWidth; lastH = sheet.clientHeight; } var w = sheet.clientWidth || 600, zoom = o.big ? Math.max(1.05, Math.min(1.35, w / 640)) : w > 700 ? 1.1 : 1;
      if (ex.osmd) { var size = S.noteSize || 1, z = (o.big ? 1 : size) * (w < 520 ? o.big ? .78 : .72 : !o.big ? .9 : w < 900 ? 1 : 1.12); if (o.big && sizes[lastW] && host.querySelector('.grade')) inked = sizes[lastW]; var same = o.big && inked && inked.w === lastW && inked.s === size && lastH < inked.h && host.querySelector('.grade'); ex.box.style.width = ex.box.style.marginLeft = ''; if (same) lower(z); else { XmlScore.draw(ex, sheet, z); if (o.big) { snug(z); if (size !== 1) XmlScore.draw(ex, sheet, ex.drawn[0] * size); inked = sizes[lastW] = { w: lastW, h: lastH, s: size, d: ex.drawn }; } } XmlScore.tidy(ex); middle(); if (band) band.remove(); band = document.createElement('div'); band.className = 'band'; band.hidden = true; ex.box.appendChild(band); index(); curKey = ''; range_(); mark(marks); if (o.big) { rows(); if (!same) { inked.n = lastFrom(0) + 1; inked.e = (edge[inked.n] || 0) - edge[0]; } } wrongs(); if (litAt != null) light(litAt, false, litP); return; }
      var cs = getComputedStyle(sheet), room = w - 2 - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), tall = function () { return Math.max.apply(null, [].map.call(sheet.querySelectorAll('.sys'), function (x) { return x.getBoundingClientRect().height; })); };
      var put = function (k) { draw = Music.score(ex, room, { staff: staff, names: names, zoom: zoom * k, label: esc(L(ex.title)) }); sheet.innerHTML = draw.html; var s = sheet.querySelectorAll('.sys'); return s.length ? s[s.length - 1].getBoundingClientRect().bottom - s[0].getBoundingClientRect().top : Infinity; }, H = sheet.clientHeight - 24;
      if (put(1) < H * .72 && o.big && w >= 520) { var big = 1.75; while (big > 1.1 && put(big) > H) big -= .15; if (big <= 1.1) put(1); }
      // a phone held upright: two bars in a line instead of one, when slightly smaller notes make that possible
      function one() { return ex.bars > 2 && draw.cells.filter(function (c) { return c.line === 0; }).length < 2; }
      if (o.big && w < 520 && one()) { [.95, .9, .86].some(function (k) { put(k); return !one(); }); if (one()) put(1); }
      // a phone held sideways: a whole line fits, with the fingers and note names under it
      if (o.big && H > 60 && tall() > H + 14) put(Math.max(.7, (H + 14) / tall())); middle(); index(); curKey = ''; range_(); mark(marks); if (o.big) rows(); wrongs(); if (litAt != null) light(litAt, false, litP);
    }
    // music that leaves much of the page empty stands near its middle, not at the top edge
    function middle() {
      if (!o.big) return; var a, b, l, el; if (ex.osmd) { l = ex.lines; a = l[0][0]; b = l[l.length - 1][1]; el = ex.box; } else { l = sheet.querySelectorAll('.sys'); if (!l.length) return; a = l[0].getBoundingClientRect().top; b = l[l.length - 1].getBoundingClientRect().bottom; el = l[0]; }
      var free = sheet.clientHeight - 16 - (b - a); el.style.marginTop = free > 60 ? Math.round(free * .42) + 'px' : '';
    }
    // ---- the big view shows whole lines of music only: it comes to rest at the start of a line, and what is left at the bottom stays blank
    var edge = [], under = $('.under'), restT = null, touching = false, goal = null, lastW = 0, lastH = 0, lastK = 0, lastTall = 0;
    // a learner's own size (more options) counts from here: 100% is the print that fills the page best
    // a slightly larger or smaller print when that fills the page with whole lines. Most lines count, not the one that is taller than all others: a page with
    // such a line shows one line less
    function snug(z, page) {
      var H = sheet.clientHeight - 16, l = ex.lines, most = function (a) { return a.sort(function (x, y) { return x - y; })[Math.floor((a.length - 1) * .75)]; }, high = l.map(function (x, k) { return k ? x[1] - l[k - 1][1] : x[1] - x[0]; }), p = Math.max(1, most(high)), max = Math.max.apply(null, high), n = Math.max(1, Math.floor(H / p)), f = H / (n * p); if (H < 80) return;
      // a short piece: all of it on one page, with the bars shared out over the lines so that the notes are as large as possible
      var all = function () { var q = ex.lines; return q[q.length - 1][1] - q[0][0]; };
      if (l.length && all() < H * (page || 1.5)) {
        var gaps, room, best = null, m, per, was = 0, k, i, h; for (m = 1; m <= 6 && m <= ex.bars; m++) {
          per = Math.ceil(ex.bars / m); if (per === was) continue; was = per;
          for (k = 1.9, i = 0; i < 12 && k > (best ? best.k * 1.02 : page ? .72 : .8); i++) { XmlScore.draw(ex, sheet, z * k, per); h = all(); if (ex.lines.length <= Math.ceil(ex.bars / per) && h <= H) { best = { k: k, per: per }; break; } k *= h > H ? Math.max(.7, Math.min(.96, Math.sqrt(H / h))) : .94; }
        }
        if (best) {
          XmlScore.draw(ex, sheet, z * best.k, best.per); gaps = ex.lines.length - 1; room = gaps ? Math.min((H - all()) / gaps, .45 * (ex.lines[0][1] - ex.lines[0][0])) : 0;
          if (room > 6) { XmlScore.draw(ex, sheet, z * best.k, best.per, room); if (all() > H + 4) XmlScore.draw(ex, sheet, z * best.k, best.per); } return;
        } XmlScore.draw(ex, sheet, z); l = ex.lines;
      }
      if (l.length < 2) return;
      // two lines are worth smaller notes: the next line is then in view
      if (f > 1.12) { var g = H / ((n + 1) * p); if (g >= (n === 1 ? .66 : .84)) { f = g; n++; } else f = 1.12; } f = Math.max(.66, Math.min(f, H / max)) * .985; if (Math.abs(f - 1) <= .03) f = 1; else XmlScore.draw(ex, sheet, z * f);
      // another size can break the lines at other bars: once or twice more, until n lines really fit everywhere
      var top = 0, tall = function () { l = ex.lines; var e = [-8], k; top = 0; for (k = 1; k < l.length; k++) e.push((l[k - 1][1] + l[k][0]) / 2); e.push(l[l.length - 1][1] + 8); var w = []; for (k = 0; k + n < e.length; k++) w.push(e[k + n] - e[k]); top = w.length ? Math.max(w[0], most(w)) : 0; return top; };
      for (var q = 0; q < 3 && n > 1 && tall() > H + 8 && f >= .62; q++) { f *= Math.max(.88, (H + 6) / top); XmlScore.draw(ex, sheet, z * f); }
      // what is still left at the bottom goes between the lines
      if (n > 1 && (gaps = Math.min((H - tall()) / n, .35 * p * f)) > 6) { XmlScore.draw(ex, sheet, z * f, 0, gaps * .96); if (tall() > H + 8) XmlScore.draw(ex, sheet, z * f); }
    }
    // the row of buttons always fits: shorter words first, then letters of the normal size
    // what was folded for a width stays folded: "Stop" is shorter than "Record and grade", and buttons that come and go would jump under the finger
    var fitAt = '';
    function fitRow() { var c = $('.ctl'), k = ['t0', 't1', 't2'], l = c.querySelectorAll('button,output'), at = c.offsetWidth + (Midi.ready() ? 'p' : ''); if (!c.offsetWidth) return; if (at !== fitAt) { fitAt = at; k.forEach(function (x) { c.classList.remove(x); }); } k.some(function (x) { var r = c.getBoundingClientRect().right; if (![].some.call(l, function (b) { return b.offsetWidth && (b.getBoundingClientRect().right > r - 3 || b.scrollWidth > b.clientWidth + 1); })) return true; c.classList.add(x); }); }
    var rowEye = o.big && window.ResizeObserver ? new ResizeObserver(fitRow) : null; if (rowEye) [].forEach.call($('.ctl').children, function (x) { rowEye.observe(x); });
    // set the music again for another size of the page; the line that was at the top stays there
    function anew() {
      var k = goal != null ? Math.max(0, edge.indexOf(goal)) : first(), a = edge[k], z = edge[k + 1], i = -1; if (k && z) els.some(function (gs, q) { var r = rowOf(gs), m = (r[0] + r[1]) / 2; if (m > a && m < z) i = q; return i >= 0; });
      engrave(); goal = null; clearTimeout(restT); var y = 0; if (i >= 0 && els[i]) { var r = rowOf(els[i]), m = (r[0] + r[1]) / 2; for (k = 0; k + 1 < edge.length && edge[k + 1] <= m; k++); y = edge[Math.min(k, edge.last || 0)]; } sheet.scrollTop = y; cover();
    }
    function rows() {
      var l, o0 = sheet.getBoundingClientRect().top - sheet.scrollTop; edge = [0]; var tail = sheet.querySelector('.tail'); if (tail) tail.remove();
      if (ex.osmd) { var y0 = ex.box.getBoundingClientRect().top - o0; l = ex.lines.map(function (x) { return [x[0] + y0, x[1] + y0]; }); }
      else l = [].map.call(sheet.querySelectorAll('.sys'), function (s) { var b = s.getBoundingClientRect(); return [b.top - o0, b.bottom - o0]; });
      for (var k = 1; k < l.length; k++) edge.push((l[k - 1][1] + l[k][0]) / 2); if (!l.length) return; edge.push(l[l.length - 1][1] + 8);
      // room below the end, so that the last lines can come to rest at the top as well
      var top = edge.length - 2, H = sheet.clientHeight; while (top > 0 && edge[edge.length - 1] - edge[top - 1] <= H) top--;
      tail = document.createElement('div'); tail.className = 'tail'; sheet.appendChild(tail); tail.style.height = '0'; tail.style.height = Math.max(0, edge[top] + H - sheet.scrollHeight) + 'px'; edge.last = top; rest();
    }
    function first() { var y = sheet.scrollTop, k = 0; for (var i = 0; i <= (edge.last || 0); i++) if (Math.abs(edge[i] - y) < Math.abs(edge[k] - y)) k = i; return k; }
    function lastFrom(k) { var m = k; while (m + 2 < edge.length && edge[m + 2] - edge[k] <= sheet.clientHeight + 2) m++; return m; }
    function rest() {
      clearTimeout(restT); if (!edge.length || touching) return; var k = first(), y = edge[k] || 0; if (goal != null) { y = goal; goal = null; }
      if (Math.abs(sheet.scrollTop - y) > 1.5) { sheet.scrollTo({ top: y, behavior: Glide() }); restT = setTimeout(function () { sheet.scrollTop = y; cover(); }, 700); return; } cover();
    }
    function cover() { var k = first(), m = lastFrom(k), h = sheet.clientHeight - (edge[m + 1] - edge[k]); under.style.height = m + 2 < edge.length && h > 1 ? h + 'px' : '0'; under.classList.add('on'); under.classList.toggle('peek', h > .27 * sheet.clientHeight); }
    // to the next lines the paper glides; back to a repeat many pages away it is there at once, because the first notes there are already due
    function turn(k) { k = Math.min(k, edge.last || 0); under.classList.remove('on'); sheet.scrollTo({ top: edge[k], behavior: Math.abs(edge[k] - sheet.scrollTop) > 1.6 * sheet.clientHeight ? 'auto' : Glide() }); clearTimeout(restT); goal = edge[k]; restT = setTimeout(rest, 450); }
    // while playing: the next line is always in view; the page turns when the last visible line begins
    function reach(k) { var a = first(), z = lastFrom(a); if (goal != null) { a = edge.indexOf(goal); if (a < 0) a = first(); z = lastFrom(a); } if (k < a || k > z || k === z && z > a && a < (edge.last || 0)) turn(k); }
    if (o.big) {
      sheet.addEventListener('scroll', function () { under.classList.remove('on'); clearTimeout(restT); restT = setTimeout(rest, goal != null ? 260 : 140); }, { passive: true });
      sheet.addEventListener('touchstart', function () { touching = true; goal = null; }, { passive: true }); ['touchend', 'touchcancel'].forEach(function (n) { sheet.addEventListener(n, function () { touching = false; clearTimeout(restT); restT = setTimeout(rest, 160); }, { passive: true }); });
      sheet.addEventListener('keydown', function (e) { var d = { PageDown: 1, ArrowDown: 1, PageUp: -1, ArrowUp: -1 }[e.key], a = first(); if (!d) return; e.preventDefault(); turn(/Page/.test(e.key) ? d > 0 ? lastFrom(a) + (lastFrom(a) === a ? 1 : 0) : Math.max(0, a - Math.max(1, lastFrom(a) - a)) : Math.max(0, a + d)); });
    }
    // the colors of a grade go away when the practicing begins; the button in the grade brings them back
    function bare() { if (!marks) return; mark(null); var c = result.querySelector('.clr'); if (c) c.textContent = t('tint'); }
    // colour the notes after a grade
    function mark(state) { marks = state; if (!state && seenR) unback(); sheet.querySelectorAll('.ev').forEach(function (g) { g.classList.remove('g-ok', 'g-miss', 'g-late', 'g-early'); 
      var hs = g.querySelectorAll('.vf-notehead'), h = state && state.heads && state.heads[g.dataset.i], l = (g.midis || []).slice().sort(function (x, y) { return x - y; }); hs.forEach(function (x) { x.classList.remove('h-ok', 'h-miss', 'h-late'); });
      // a chord with some notes right and some missed: each head in its own color
      if (h && l.length && hs.length === l.length) { var c = l.map(function (m) { return h[m]; }); if (c.every(function (x) { return x === c[0]; })) { if (c[0]) g.classList.add('g-' + c[0]); } else hs.forEach(function (x, k) { if (c[k]) x.classList.add('h-' + c[k]); }); return; }
      if (state && state[g.dataset.i]) g.classList.add('g-' + state[g.dataset.i]);
    });
      // held notes that were pressed again where the playing began
      tails.forEach(function (x) { var i = evAt(x.at), h = state && state.heads && i >= 0 && Math.abs(ex.events[i].start - x.at) < .01 && state.heads[i]; x.g.classList.toggle('g-ok', x.g.midis.every(function (m) { var f = state && state.heads && state.heads[(x.g.from || {})[m]]; return h && h[m] === 'ok' || f && f[m] === 'ok'; })); });
    }
    // els: the drawings of each event; tails: the printed ends of ties, with the beat where they stand
    var els = [], tails = [], band = null, litAt = null, litP = null;
    function index() { els = []; sheet.querySelectorAll('.ev').forEach(function (g) { (els[+g.dataset.i] = els[+g.dataset.i] || []).push(g); }); tails = [].map.call(sheet.querySelectorAll('.tl'), function (g) { return { at: +g.dataset.at, g: g }; }); }
    // what is printed at a beat: the notes that begin there, or the ends of ties if nothing begins
    function drawn(beat) {
      var i = evAt(beat), l = tails.filter(function (x) { return Math.abs(x.at - beat) < .01; }).map(function (x) { return x.g; });
      return i >= 0 && Math.abs(ex.events[i].start - beat) < .01 && els[i] ? els[i] : l.length ? l : null;
    }
    // the last event that has begun
    function evAt(beat) { for (var i = ex.events.length - 1; i >= 0 && ex.events[i].start > beat + 1e-6; i--); return i; }
    // ---- the chosen place: a flag at the note to start from, or a tint over the bars to repeat
    var chip = $('.picked'), pickEnd = false;
    // Repeat for the whole piece, always in reach in the toolbar; for chosen bars the same switch
    var again1 = $('.again'); if (again1) again1.onclick = function () { opts.loop = !opts.loop; loopUi(); if (!part()) { S.loop = opts.loop; Store.settings(); } showPick(); if (player.playing) again(); };
    // the metronome too, where there is room for it
    var clickB = $('.mtb'); if (clickB) clickB.onclick = function () { $('[data-o=click]').click(); loopUi(); };
    // what is switched on shows everywhere it can be switched; speeding up slowly needs the repeat, so it goes off with it
    function loopUi() { if (!opts.loop) opts.trainer = false; $('[data-o=trainer]').checked = opts.trainer; $('[data-o=click]').checked = opts.click; if (clickB) clickB.setAttribute('aria-pressed', !!opts.click); $('[data-o=loop]').checked = opts.loop; if (again1) { again1.setAttribute('aria-pressed', opts.loop); again1.setAttribute('aria-label', t('loop')); again1.title = t(opts.loop ? 'loopOn' : 'loopOff'); } }
    function part() { return opts.from > 0 || opts.to < ex.bars - 1; }
    function rowOf(gs) {
      var b = gs[0].getBoundingClientRect(), o0 = sheet.getBoundingClientRect(), dy = sheet.scrollTop - o0.top; if (!ex.osmd) { var s = gs[0].ownerSVGElement.getBoundingClientRect(); return [s.top + dy, s.bottom + dy]; }
      var y0 = ex.box.getBoundingClientRect().top, m = (b.top + b.bottom) / 2 - y0, q = ex.lines.reduce(function (p, x) { var d = function (z) { return Math.max(z[0] - m, m - z[1], 0); }; return d(x) < d(p) ? x : p; }); return [q[0] + y0 + dy - 6, q[1] + y0 + dy + 6];
    }
    function showPick() {
      sheet.querySelectorAll('.zone,.fog,.pin').forEach(function (x) { x.remove(); }); var o0 = sheet.getBoundingClientRect(), dx = sheet.scrollLeft - o0.left;
      function put(cls, l, y, w, h) { var d = document.createElement('div'); d.className = cls; d.style.cssText = 'left:' + l + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px'; sheet.appendChild(d); }
      if (part()) {
        // the chosen bars are tinted from bar line to bar line, everything else on the page steps back behind a fog
        var sys = ex.osmd ? null : sheet.querySelectorAll('.sys'), box0 = ex.osmd && ex.box.getBoundingClientRect(), run = null, dy = sheet.scrollTop - o0.top;
        var flush = function () { if (run) put(run.on ? 'zone' : 'fog', run.l, run.y[0], run.r - run.l + (run.on ? 0 : 6), run.y[1] - run.y[0]); run = null; };
        var cs = ex.osmd ? XmlScore.cells(ex) : draw.cells, has = {}; cs.forEach(function (c) { if (c.bar >= opts.from && c.bar <= opts.to) has[c.line] = 1; });
        cs.forEach(function (c) {
          var on = c.bar >= opts.from && c.bar <= opts.to, q = sys ? sys[c.line].getBoundingClientRect() : box0, y = sys ? [q.top + dy, q.bottom + dy] : [ex.lines[c.line][0] + q.top + dy - 4, ex.lines[c.line][1] + q.top + dy + 4], l = c.l + q.left + dx, r = c.r + q.left + dx;
          // a line without a chosen bar steps back from its brace on, with whatever slur or mark begins there
          if (!has[c.line] && !(run && run.line === c.line)) l = Math.min(l, q.left + dx);
          // the tempo word begins above the clef: it steps back as a whole
          if (box0 && !c.line && !on && has[0] && c.bar === 0) { var st = sheet.querySelector('.vf-stave'), h = st ? st.getBoundingClientRect().top + dy - y[0] - 2 : 0; if (h > 0) put('fog', q.left + dx, y[0], l - q.left - dx, h); }
          if (run && run.line === c.line && run.on === on) { run.r = r; return; } flush(); run = { line: c.line, on: on, l: l, r: r, y: y };
        }); flush();
      }
      if (opts.start != null) { var gs0 = drawn(opts.start) || els[startEv()]; if (gs0) { var r = rowOf(gs0), l = Math.min.apply(null, gs0.map(function (g) { return g.getBoundingClientRect().left; })); put('pin', l + dx - 7, r[0], 2, r[1] - r[0]); } }
      var on = part() || opts.start != null || pickEnd || hands; chip.hidden = !on; if (!on) { chip.innerHTML = ''; return; } var g2 = Music.between(ex, opts.from, opts.to), a = g2[0], b = g2[1];
      var one = hands ? '<button class="btn" data-pk="hands" aria-label="' + t('hdBoth') + '">' + t(hands === 'L' ? 'hdL' : 'hdR') + ' ×</button>' : ''; if (one && !pickEnd && !part() && opts.start == null) { chip.innerHTML = one; return; }
      chip.innerHTML = pickEnd ? '<span>' + t('pkTap') + '</span><button class="btn icon" data-pk="x" aria-label="' + t('pkClear') + '">×</button>' :
        one + '<b>' + (part() ? a === b ? t('cBar1', { n: a }) : t('pkBars', { a: a, b: b }) : t('pkFrom', { n: Music.no(ex, Music.barOf(ex, opts.start)) || 1 })) + '</b>' + (part() ? '<button class="btn" data-pk="loop" aria-pressed="' + opts.loop + '">' + t('loop') + '</button>' : ex.bars > 1 ? '<button class="btn" data-pk="end">' + t('pkEnd') + '</button>' : '') + '<button class="btn icon" data-pk="x" aria-label="' + t('pkClear') + '">×</button>';
    }
    function startEv() { for (var i = 0; i < ex.events.length; i++) if (ex.events[i].start >= opts.start - 1e-6) return i; return ex.events.length - 1; }
    function choose(a, b, start, loop) {
      opts.from = a; opts.to = b; opts.start = start; pickEnd = false; if (loop != null) { opts.loop = loop || !!(o.big && S.loop && a === 0 && b === ex.bars - 1); loopUi(); } if ($('[data-b=from]')) { $('[data-b=from]').value = a; $('[data-b=to]').value = b; } range_();
    }
    chip.onclick = function (e) {
      var b = e.target.closest('[data-pk]'); if (!b || rec) return; e.stopPropagation(); var k = b.dataset.pk;
      if (k === 'hands') { var hs = $('[data-hand]'); hs.value = ''; hs.onchange(); } else if (k === 'end') { pickEnd = true; showPick(); } else if (k === 'loop') { opts.loop = !opts.loop; loopUi(); showPick(); if (player.playing) again(); }
      else if (pickEnd) { pickEnd = false; showPick(); } else { var was = part(); choose(0, ex.bars - 1, null, was ? false : null); if (was) usual(); if (was && player.playing) player.stop(); }
    };
    // with one hand chosen the other staff steps back, with its beams, slurs and rests; our own sheets do the same note by note,
    // and so do pieces where one hand also plays on the staff of the other
    function range_() {
      showPick(); var l = [].slice.call(sheet.querySelectorAll('.osmd-staffline')), n = ex.osmd ? ex.osmd.Sheet.Staves.length : 0, whole = l.length > 0 && n > 1 && l.length % n === 0 && !ex.crossed; if (whole) l.forEach(function (g, k) { g.classList.toggle('dim', !!hands && (k % n ? 'L' : 'R') !== hands); });
      sheet.querySelectorAll('.ev').forEach(function (g) { g.classList.toggle('dim', !whole && other(g, ex.events[+g.dataset.i].notes)); });
      if (ex.crossed) crossed();
    }
    function crossed() {
      var all = []; ex.events.forEach(function (e) { all = all.concat(e.notes); }); var box = function (e) { return e.getBoundingClientRect(); };
      tails.forEach(function (x) { x.g.classList.toggle('dim', other(x.g, all.filter(function (n) { return (n.on || []).some(function (o) { return Math.abs(o.at - x.at) < .01; }); }))); });
      // drawn beside the notes: the short lines before their note, the stems of a beamed group at the heads that they touch, the beam at its stems
      if (!hands) { sheet.querySelectorAll('.vf-measure > .dim:not(.ev):not(.tl)').forEach(function (e) { e.classList.remove('dim'); }); return; }
      var touch = function (p, q) { return p.left < q.right + 1 && p.right > q.left - 1 && p.top < q.bottom + 1 && p.bottom > q.top - 1; };
      function of(e, l) { var q = box(e); l = l.filter(function (x) { return touch(x.q, q); }); var d = l.length > 0 && l.every(function (x) { return x.d; }); e.classList.toggle('dim', d); return { q: q, d: d }; }
      sheet.querySelectorAll('.vf-measure').forEach(function (m) {
        var kids = [].slice.call(m.children), is = function (c) { return kids.filter(function (e) { return e.classList.contains(c); }); }, heads = [], stems = is('vf-stem');
        kids.forEach(function (e, i) { if (!e.classList.contains('vf-ledgers')) return; var n = kids[i + 1]; e.classList.toggle('dim', !!n && n.classList.contains('dim')); });
        if (!stems.length) return; m.querySelectorAll('.vf-notehead').forEach(function (h) { var g = h.closest('.vf-stavenote'); heads.push({ q: box(h), d: !!g && g.classList.contains('dim') }); });
        stems = stems.map(function (e) { return of(e, heads); }); is('vf-beam').forEach(function (e) { of(e, stems); });
      });
    }
    // only one hand is chosen: is this drawing the other hand's?
    function other(g, l) { if (!hands) return false; l = l.filter(function (n) { return !g.midis || g.midis.indexOf(n.midi) >= 0; }); return l.length && l.every(function (n) { return (n.hand === 'L' ? 'L' : 'R') !== hands; }); }
    // a key of the connected piano, down or up. A very short note stays lit for a moment, else it could fall between two pictures of the screen
    var lit = {}, hue = {}, roam = null;
    // the piano does not say which hand pressed a key: the hand is the one that has this note on the sheet around event i, the nearest one counts.
    // N: the note is not on the sheet there, so no hand is claimed
    function handAt(m, i) {
      if (i == null || !ex.events[i]) return 'N'; var b0 = Music.barOf(ex, ex.events[i].start), h = '';
      function at(k) { var e = ex.events[k]; if (!e || Math.abs(Music.barOf(ex, e.start) - b0) > 2) return false; e.notes.some(function (n) { if (n.midi !== m) return false; h = n.hand === 'L' ? 'L' : 'R'; return !hands || h === hands; }); return !!h; }
      for (var d = 0, up = true, dn = true; up || dn; d++) { if (dn && at(i - d) || up && at(i + d)) return h; dn = dn && !!ex.events[i - d] && b0 - Music.barOf(ex, ex.events[i - d].start) <= 2; up = up && !!ex.events[i + d] && Music.barOf(ex, ex.events[i + d].start) - b0 <= 2; }
      return 'N';
    }
    // played freely, without the record button: the place on the sheet is followed all the same, and looked for anew after a pause.
    // "Wait for me" and the app's own playing show the hands on the keys themselves; there green means: this is the key you pressed
    function handNow(e) {
      if (wait || back || player.playing || host.classList.contains('taping')) return ''; var k = opts.from + '|' + opts.to + '|' + hands;
      if (!roam || roam.k !== k || e.at - roam.at > 6000) roam = { k: k, f: follower(opts.from, opts.to) }; roam.at = e.at; return handAt(e.midi, roam.f(e.midi, e.at));
    }
    function tint(m, h) { hue[m] = h; instEl.querySelectorAll('.key[data-m="' + m + '"]').forEach(function (k) { shade(k, m, k.classList.contains('dn')); }); }
    function shade(k, m, v) { ['L', 'R', 'N'].forEach(function (h) { k.classList.toggle('p' + h, v && hue[m] === h); }); }
    function press(m, on) {
      function set(v) { instEl.querySelectorAll('.key[data-m="' + m + '"]').forEach(function (k) { k.classList.toggle('dn', v); shade(k, m, v); if (!v) { k.classList.remove('no'); cross(k, false); } }); }
      var now = performance.now(), rest = (lit[m] || 0) + 110 - now; if (on) { lit[m] = now; return set(true); } if (rest <= 0) return set(false);
      setTimeout(function () { if (!Midi.held()[m]) set(false); }, rest);
    }
    // a red key gets a cross, so that the color alone does not have to tell that it is wrong
    function cross(k, on) {
      var x = k.querySelector('.kx'); if (!on || x) { if (x && !on) x.remove(); return; }
      var r = k.firstChild, h = r.getAttribute('height') - 10, y = +k.dataset.c, z = 5 * (+k.parentNode.dataset.z || 1), m = +r.getAttribute('x') + r.getAttribute('width') / 2;
      if (!y && !instEl.querySelector('.kbd:not(.slim)')) y = r.classList.contains('kb') ? h - 11 : h * .6 + 9; // on a phone held sideways the narrow keys are the only ones
      if (y) k.insertAdjacentHTML('beforeend', '<path class="kx" d="M' + (m - z) + ' ' + (y - z) + 'l' + 2 * z + ' ' + 2 * z + 'm0 ' + -2 * z + 'l' + -2 * z + ' ' + 2 * z + '"/>');
    }
    // "Wait for me": this key is not the one that is waited for
    function wrongKey(m) { instEl.querySelectorAll('.key[data-m="' + m + '"]').forEach(function (k) { k.classList.add('no'); cross(k, true); }); }
    // how tall the keys are: none on a phone held sideways, where only the narrow row fits
    function tallK() { return !o.big ? 120 : innerHeight <= 500 ? 0 : Math.max(96, Math.min(176, innerHeight * .19)); }
    function showInst(ns) {
      if (ex.view === 'none') return;
      if (inst.view === 'keyboard') {
        if (!instEl.firstChild) instEl.textContent = '\u00a0'; // an empty box is not shown and has no width
        // drawn once for this width; after that only the keys that change. While it is hidden the last drawing stays
        var kw = instEl.clientWidth || lastK || 0, tall = tallK(), form = [kw, Math.round(tall), range].join(); lastK = kw; lastTall = tall;
        if (form !== instEl._f || !instEl.firstElementChild) { instEl._f = form; instEl.innerHTML = kw ? Music.piano(range, kw, tall) : Music.keyboard([], range, 0, tall); Object.keys(Midi.held()).forEach(function (m) { press(+m, true); }); }
        instEl.querySelectorAll('.key[data-p]').forEach(function (k) { delete k.dataset.p; });
        Music.lamps(instEl, ns.map(function (n) { return { midi: n.midi, label: n.lh || '', cls: (n.hand === 'L' ? 'L' : 'R') + (kept && kept[n.midi] ? ' h' : '') }; }));
        if (back) back.k = null;
      }
      else {
        // at rest: every place this piece uses, faint
        var idle = !ns.length, seen = {}, dots = [];
        (idle ? ex.events.reduce(function (a, e) { return a.concat(e.notes); }, []) : ns).forEach(function (n) { var k = n.string + ':' + n.fret; if (!seen[k]) { seen[k] = 1; dots.push({ string: n.string, fret: n.fret, label: noteShort(Music.spell(n).name), cls: idle ? 'idle' : kept && kept[n.midi] ? 'h' : '' }); } });
        instEl.innerHTML = Music.fretboard(dots, maxFret);
      }
    }
    // the sheet and the keys at one moment of the music: every note that sounds there; null: nothing. A key is in full color when it is
    // pressed and paler while it is only held: "kept" has those keys. press: the keys that have to be pressed now, whatever is printed
    var kept = null, trails = [], keepSaid = false;
    function light(beat, scroll, press) {
      litAt = beat; litP = press; var l = beat == null ? [] : Music.soundAt(ex, beat).filter(function (x) { return !hands || opts.piano || (x.n.hand === 'L' ? 'L' : 'R') === hands; }), i = l.length ? evAt(beat) : -1, gs = i >= 0 ? els[i] : null, from = i >= 0 ? ex.events[i].start : -1, on = [], pale = [], full = [], keep = {}, enter = opts.start != null ? opts.start : ex.barAt[opts.from];
      if (l.length) tails.forEach(function (x) { if (x.at <= beat + 1e-6 && x.at > from + .01) { if (gs === els[i] || x.at > from) { gs = [x.g]; from = x.at; } else gs.push(x.g); } });
      l.forEach(function (x) {
        var at = null, mine = []; (x.n.on || []).forEach(function (z) { if (z.at <= beat + 1e-6) at = z.at; });
        if (at == null) (els[x.i] || []).forEach(function (g) { if (!g.midis || g.midis.indexOf(x.n.midi) >= 0) mine.push(g); }); else tails.forEach(function (z) { if (Math.abs(z.at - at) < .01 && z.g.midis.indexOf(x.n.midi) >= 0) mine.push(z.g); });
        // pressed here: it begins here, or it is printed here and the music is entered at this place
        var hit = press ? press.indexOf(x.n.midi) >= 0 : x.at >= from - .01 || at != null && at >= from - .01 && Math.abs(from - enter) < .01;
        if (!hit) keep[x.n.midi] = 1; mine.forEach(function (g) { on.push(g); (hit ? full : pale).push(g); });
      });
      pale = pale.filter(function (g, k) { return full.indexOf(g) < 0 && pale.indexOf(g) === k; });
      var k = i + '|' + from + '|' + l.map(function (x) { return x.i + ':' + x.n.midi + (keep[x.n.midi] ? 'h' : ''); }).join(); if (k === curKey) return; curKey = k; kept = keep;
      sheet.querySelectorAll('.ev.on,.tl.on').forEach(function (g) { if (on.indexOf(g) < 0) g.classList.remove('on', 'h'); }); on.forEach(function (g) { g.classList.add('on'); g.classList.toggle('h', pale.indexOf(g) >= 0); });
      trail(l, keep, pale, gs);
      if (gs && scroll && !ex.osmd) follow(gs[0].ownerSVGElement);
      if (band) place(gs, scroll);
      if (o.big && status.firstChild) dodge();
      if (inst.strings || !back && !host.classList.contains('taping')) showInst(l.map(function (x) { return x.n; })); // while recording or listening back, the drawn keys show what the learner plays
    }
    // from each held note a soft line to the place that is played now, in the color of its key. The first few times also in words
    function trail(l, keep, pale, gs) {
      trails.forEach(function (d) { d.remove(); }); trails = []; if (!gs || !pale.length) return;
      var o0 = sheet.getBoundingClientRect(), dx = sheet.scrollLeft - o0.left, dy = sheet.scrollTop - o0.top, end = gs.reduce(function (m, g) { return Math.max(m, g.getBoundingClientRect().right); }, 0), top = gs[0].ownerSVGElement, row = ex.osmd ? rowOf(gs) : null;
      pale.forEach(function (g) {
        if (g.ownerSVGElement !== top) return; var held = l.filter(function (x) { return keep[x.n.midi] && (!g.midis || g.midis.indexOf(x.n.midi) >= 0); }), left = held.length && held[0].n.hand === 'L';
        g.querySelectorAll('.vf-notehead,.hd').forEach(function (e) {
          var b = e.getBoundingClientRect(), y = Math.max(3, b.height * .42), z = (b.top + b.bottom) / 2 + dy; if (!b.width || end - b.right < 5 || row && (z < row[0] || z > row[1]) || e.dataset.m && !keep[e.dataset.m]) return;
          var d = document.createElement('div'); d.className = 'trail ' + (left || inst.view !== 'keyboard' ? 'L' : 'R'); d.style.cssText = 'left:' + (b.right + dx + 1) + 'px;top:' + (z - y / 2) + 'px;width:' + (end - b.right) + 'px;height:' + y + 'px'; sheet.appendChild(d); trails.push(d);
        });
      });
      if (!trails.length || keepSaid || rec || wait || back || (S.keepSaid || 0) >= 3) return; keepSaid = true; S.keepSaid = (S.keepSaid || 0) + 1; Store.settings(); setTimeout(function () { if (litAt != null && !rec) flash(t(inst.view === 'keyboard' ? 'keepOn' : 'keepOnG'), 2000); }, 60);
    }
    // full scores: a coloured band over the notes that are sounding, and the page follows line by line
    // in a lesson the page follows the music, but not any more once the learner has scrolled away from it
    var began1 = 0; function with1(b) { return (App.moved || 0) < began1 || !b || !b.height || b.bottom > 50 && b.top < innerHeight - 120; }
    // in a lesson: the sheet and the keyboard, or if that is too tall one line of music, go to the middle of what the tabs and the floating buttons leave free
    function view1(q) { var low = innerHeight - 10, top = 8, bar = document.querySelector('.tabs'), a = sheet.getBoundingClientRect(), z = instEl.getBoundingClientRect(); if (bar && getComputedStyle(bar).position === 'sticky') top += bar.offsetHeight; [document.querySelector('.gbar'), $('.ctl')].forEach(function (x) { if (!x || x.hidden || getComputedStyle(x).position !== 'fixed') return; var b = x.getBoundingClientRect(); if (b.height && b.bottom > innerHeight - 200) low = Math.min(low, b.top - 6); });
      if (z.height && z.top > a.top && z.bottom - a.top <= low - top) q = { top: a.top, bottom: z.bottom, height: z.bottom - a.top }; if (q.top < top || q.bottom > low) scrollTo({ top: scrollY + q.top - Math.max(top, top + (low - top - q.height) / 2), behavior: Glide() }); }
    function place(gs, scroll) {
      var was1 = band.hidden ? null : band.getBoundingClientRect(); band.hidden = !gs; if (!gs) return;
      var o0 = ex.box.getBoundingClientRect(), l = 1e9, r = 0, y = 0; gs.forEach(function (g) { var b = g.getBoundingClientRect(); l = Math.min(l, b.left); r = Math.max(r, b.right); y = (b.top + b.bottom) / 2 - o0.top; });
      var q = ex.lines.reduce(function (a, b) { var d = function (z) { return Math.max(z[0] - y, y - z[1], 0); }; return d(b) < d(a) ? b : a; });
      band.style.cssText = 'left:' + (l - o0.left - 4) + 'px;width:' + (r - l + 8) + 'px;top:' + (q[0] - 6) + 'px;height:' + (q[1] - q[0] + 12) + 'px';
      if (!scroll || sheet._l === q) return; sheet._l = q;
      if (o.big) reach(ex.lines.indexOf(q)); else if (with1(was1)) view1(band.getBoundingClientRect());
    }
    function follow(svg) {
      if (o.big) { if (sheet._l !== svg) { sheet._l = svg; reach([].indexOf.call(sheet.querySelectorAll('.sys'), svg)); } }
      else { var r = svg.getBoundingClientRect(); if (sheet._l !== svg && with1(sheet._l && sheet._l.getBoundingClientRect && sheet._l.getBoundingClientRect()) ) view1(r); sheet._l = svg; }
    }
    function speed() { outs.forEach(function (out) { out.innerHTML = '<b>' + Math.round(opts.speed * 100) + '%</b><small>' + Math.round(ex.bpm * opts.speed) + ' bpm</small>'; out.title = t('bpm', { n: Math.round(ex.bpm * opts.speed) }); }); }
    var player = new Music.Player(ex, opts, {
      at: function (beat, seg) {
        if (rec) { if (rec.from == null) go4(); return; }
        if (seg !== segOn) { segOn = seg; if (seg && seg.n > 1 && beat != null) flash(t('rpTime', { n: seg.n })); }
        if (opts.piano && !told) { told = true; flash(Ic('piano') + ' ' + t(hands ? 'poDuet' + hands : 'poOn')); }
        if (!status.querySelector('.flash')) status.textContent = '';
        light(beat, true);
      },
      slow: function (on) { var w = status.querySelector('.wait'); if (on) status.innerHTML = '<span class="wait">' + t('sndLoad') + '</span>'; else if (w) w.remove(); },
      count: function (n) { var h = '<small>' + t(rec && !rec.cable ? 'readyR' : 'ready') + '</small> ' + n, c = status.querySelector('.count'); if (c && c.innerHTML === h) return; status.innerHTML = '<span class="count">' + h + '</span>'; },
      speed: speed, error: function () { status.textContent = t('sndErr'); },
      stop: function () { host.classList.remove('going'); told = false; clearTimeout(flashT); face(playB, 'play', 'lisBtn', 'lisS'); if (pianoB) { face(pianoB, 'piano', 'poBtn', 'poS'); } if (status.querySelector('.count, .flash, .wait')) status.textContent = ''; light(null); showInst([]); if (!rec) keepAwake(false); if (late) { var l = late; late = null; held1 = null; setTimeout(function () { heard(l); }, 50); } unhold(); }
    });
    if (o.big) setTimeout(function () { if (host.isConnected) Music.warm(ex, inst.view === 'keyboard'); }, 300);
    // the count is over (or the learner did not wait for it): from here on nothing follows the app's clock
    function go4() {
      rec.from = (performance.now() - rec.t0) / 1000; var me = rec; player.stop(); say(t(me.cable ? 'recKeys' : !inst.strings && o.big && edge.last ? 'recTap' : 'recOn'));
      me.iv = setInterval(function () { var s = Math.round((performance.now() - me.t0) / 1000 - me.from); if (rec === me && s >= 2) clock(Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2)); }, 1000);
    }
    // the running time: on the Stop button, because a label would lie over the notes
    function clock(x) {
      if (status.querySelector('.reco')) status.textContent = '';
      var l = recB.querySelector('.lg'), m = recB.querySelector('.st'); if (l) l.textContent = t('recStop') + ' ' + x; if (m) m.textContent = x;
    }
    // a label over the sheet never covers the line that is played now. It lies at the bottom, at the top or between two lines, where it covers the fewest
    // notes, and stays there as long as that is nearly as good as any other place. On a phone held sideways it lies in the title bar (style.css)
    var dodgeT = null; function dodge() {
      var f = $('.foot2'), g = sheet.querySelector('.ev.on,.tl.on') || (els[evAt(opts.start != null ? opts.start : ex.barAt[opts.from])] || [])[0], h = status.offsetHeight, w = status.offsetWidth, up = false, y = null; if (!f) return;
      if (g && h && (player.playing || wait || rec) && getComputedStyle(status).position !== 'fixed') {
        var box = $('.paper').getBoundingClientRect(), r = rowOf([g]), d = sheet.getBoundingClientRect().top - sheet.scrollTop, x0 = (box.left + box.right - w) / 2, ink = inks(box), low = box.height - 10 - h, was = parseFloat(f.style.top), best = 1e9, l = [[low, 0], [10, .5]];
        for (var k = first() + 1; k < edge.length - 1; k++) { var m = edge[k] + d - box.top - h / 2; if (m > 10 && m < low) l.push([m, .3]); } if (was >= 10 && was <= low) l.push([was, -2.5]);
        l.forEach(function (c) {
          var a = c[0] + box.top, n = c[1]; if (a < r[1] + d + 4 && a + h > r[0] + d - 4) n += 1000; ink.forEach(function (q) { if (q.right > x0 && q.left < x0 + w && q.bottom > a && q.top < a + h) n++; });
          if (n < best) { best = n; y = c[0]; }
        }); if (y === 10) up = true;
      }
      if (!h && !self.busy()) { f.style.top = f.style.bottom = ''; return spot(f); }
      f.style.top = y == null ? '' : y.toFixed(1) + 'px'; f.style.bottom = y == null ? '' : 'auto'; f.classList.toggle('up', up); if (h) f.classList.remove('atl', 'atr');
    }
    function inks(b) { return [].slice.call(sheet.querySelectorAll('svg text, .vf-stavenote, .vf-beam, .ev')).map(function (x) { return x.getBoundingClientRect(); }).filter(function (r) { return r.width && r.bottom > b.top && r.top < b.bottom; }); }
    // while nothing plays, the label of the chosen bars lies where it covers the fewest notes and signs
    function spot(f) {
      var k = f.querySelector('.picked'), w = k.offsetWidth, h = k.offsetHeight, b = $('.paper').getBoundingClientRect(), best = 1e9, to = [0, 'mid']; if (!h) return;
      var ink = inks(b), z = [].slice.call(sheet.querySelectorAll('.zone')).map(function (x) { return x.getBoundingClientRect(); });
      // the bars outside the choice are behind the fog and count less
      ink.forEach(function (r) { r.k = !z.length || z.some(function (q) { return r.right > q.left && r.left < q.right && r.bottom > q.top && r.top < q.bottom; }) ? 1 : .2; });
      [0, 1].forEach(function (up) { ['mid', 'end', 'beg'].forEach(function (at, i) {
        var l = at === 'mid' ? (b.left + b.right - w) / 2 : at === 'end' ? b.right - 11 - w : b.left + 11, y = up ? b.top + 11 : b.bottom - 11 - h, c = up * .5 + (i ? .3 : 0) - (at === f.dataset.at && up === +f.classList.contains('up') ? .3 : 0);
        ink.forEach(function (r) { if (r.right > l && r.left < l + w && r.bottom > y && r.top < y + h) c += r.k; }); if (c < best) { best = c; to = [up, at]; }
      }); });
      f.dataset.at = to[1]; f.classList.toggle('up', !!to[0]); f.classList.toggle('atl', to[1] === 'beg'); f.classList.toggle('atr', to[1] === 'end');
    }
    if (o.big) { [status, chip].forEach(function (x) { new MutationObserver(dodge).observe(x, { childList: true }); }); sheet.addEventListener('scroll', function () { clearTimeout(dodgeT); dodgeT = setTimeout(dodge, 90); }, { passive: true }); }
    this.review = function (take) { take.view = true; grade(take); };
    this.busy = function () { return player.playing || !!wait || !!rec || !!back; };
    // the app itself makes the music now, or plays a recording back
    this.sounds = function () { return !rec && player.playing && !/none|backing/.test(opts.sound) || !!back; };
    this.taking = function () { return !!rec; }; this.grading = function () { return busy; };
    this.stopAll = function () { player.stop(); endWait(); if (back) back.stop(); if (rec) rec.stop(); };
    this.destroy = function () { self.stopAll(); unKeys(); removeEventListener('realrun', heard); if (current === self) current = null; removeEventListener('resize', brief); removeEventListener('resize', onSize); document.removeEventListener('click', shut); if (eye) eye.disconnect(); if (eye2) eye2.disconnect(); clearTimeout(restT); clearTimeout(sizeT); clearInterval(lateT); };
    this.play = play;
    // in a lesson the first line to be played is in view before the count begins
    function seeStart() { var g = els[evAt(opts.start != null ? opts.start : ex.barAt[opts.from])], y = g && host.isConnected && rowOf(g), t0 = sheet.getBoundingClientRect().top - sheet.scrollTop; if (y) view1({ top: y[0] + t0, bottom: y[1] + t0, height: y[1] - y[0] }); }
    // newly chosen bars come into view
    function seeBars() { if (!o.big) return seeStart(); var c = (ex.osmd ? XmlScore.cells(ex) : draw.cells).filter(function (c) { return c.bar === opts.from; })[0]; if (c) reach(c.line); }
    function claim() { if (back) back.stop(); if (current && current !== self) current.stopAll(); current = self; began1 = Date.now(); keepAwake(true); if (!o.big) requestAnimationFrame(seeStart); else if (scrollY > 2) scrollTo(0, 0); }
    var held1 = null, upTo = 0; function hold() { if (marks && seenA && seenR) held1 = seenA; bare(); }
    function unhold() { var z = held1; if (!z) return; setTimeout(function () { if (held1 !== z || player.playing || rec || busy || wait || back || marks || !host.isConnected) return; held1 = null; mark(z[0].state); review(z[0], z[1], z[2], z[3], true); var c = result.querySelector('.clr'); if (c) c.textContent = t('clear'); }, 80); }
    function play() { if (rec || locked) return; if (player.playing) return player.stop(); endWait(); claim(); hold(); sheet._l = null; face(playB, 'stop', 'stop'); atPlace(); host.classList.add('going'); player.start(); }
    // from a chosen note the music starts at once; the count-in stays for playing along with the click
    function atPlace() { if (opts.start != null && !opts.click) opts.now = true; }
    function again() { var p = opts.piano; player.stop(); if (p) pianoB.onclick(); else play(); }
    playB.onclick = function () { opts.hand = hands; opts.steady = false; play(); };
    if ($('[data-hand]')) $('[data-hand]').onchange = function () { hands = opts.hand = this.value || null; range_(); curKey = ''; if (player.playing) again(); else if (wait) endWait(); else if (litAt != null) light(litAt); };
    // the connected piano plays the sheet; without one, the button leads to the connection panel
    if (pianoB) pianoB.onclick = function () {
      if (rec || locked) return; if (player.playing) return player.stop(); if (!Midi.ready()) return Midi.open(Midi.can ? '' : 'spk'); if (!Midi.sends()) { status.textContent = t('poNo'); return; }
      endWait(); claim(); hold(); sheet._l = null; opts.hand = hands; opts.piano = true; opts.steady = !!hands; face(pianoB, 'stop', 'stop'); Out.start(function () { player.stop(); status.textContent = t('poLost'); }, !!hands); atPlace(); host.classList.add('going'); player.start();
    };
    // a few words about what just began; they go by themselves
    function flash(x, ms) { status.innerHTML = '<span class="flash">' + x + '</span>'; clearTimeout(flashT); flashT = setTimeout(function () { var f = status.querySelector('.flash'); if (f) f.remove(); }, ms || 1600); }
    function say(x) { status.innerHTML = '<span class="reco"><i></i>' + x + '</span>'; }
    host.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { sp0 = null; opts.speed = Math.max(.3, Math.min(1.5, Math.round((opts.speed + b.dataset.s / 100) * 100) / 100)); speed(); player.setTempo(); }; });
    if (o.big) outs.forEach(function (z) { if (z.closest('.ctl')) z.onclick = function (e) { e.stopPropagation(); $('.more').click(); }; }); $('.more').onclick = function () { showOpts = !showOpts; $('.opts').hidden = !showOpts; this.setAttribute('aria-expanded', showOpts); };
    host.querySelectorAll('[data-o]').forEach(function (c) {
      c.onchange = function () {
        var k = c.dataset.o;
        if (k === 'kbd' || k === 'fbd') { S.kbd = c.checked; Store.settings(); host.classList.toggle('nokbd', !c.checked); showInst([]); return; }
        if (k === 'names' || k === 'staff') { S[k] = c.checked; names = S.names !== false; staff = S.staff !== false; Store.settings(); engrave(); return; }
        opts[k] = c.checked; if (k === 'trainer' && c.checked) { opts.loop = true; $('[data-o=loop]').checked = true; if (opts.speed >= 1) { opts.speed = .6; speed(); player.setTempo(); } }
        if (k === 'reps' || k === 'feel') { S[k] = c.checked; Store.settings(); } if (k === 'pedal') { S.pedal = S.pedal || {}; S.pedal[pk] = c.checked ? 1 : 0; Store.settings(); } if (k === 'click') loopUi(); if (k === 'loop' || k === 'trainer') { loopUi(); showPick(); if (k === 'loop' && o.big && !part()) { S.loop = opts.loop; Store.settings(); } } if (player.playing && (k !== 'click' || ex.osmd && opts.feel)) again();
      };
    });
    host.querySelectorAll('[data-b]').forEach(function (s) {
      s.onchange = function () {
        var a = +$('[data-b=from]').value, b = +$('[data-b=to]').value;
        if (a > b) { if (s.dataset.b === 'from') b = a; else a = b; $('[data-b=from]').value = a; $('[data-b=to]').value = b; }
        opts.from = a; opts.to = b; opts.loop = true; loopUi(); opts.start = null; range_(); if (player.playing) again(); else seeBars();
      };
    });
    if ($('[data-snd]')) $('[data-snd]').onchange = function () { opts.sound = this.value; if (this.value === 'none') { opts.click = true; loopUi(); } };
    // a tap on the music starts there: at once while the app plays, else with the next press of a button. Holding and dragging
    // (or dragging the mouse) chooses the bars to repeat.
    // the beat of the printed note next to a point
    function near(x, y) {
      var best = null, bd = 1e9, o0 = sheet.getBoundingClientRect(), dy = sheet.scrollTop - o0.top;
      function test(gs, at) { var r = rowOf(gs), v = Math.max(r[0] - dy - y, y - r[1] + dy, 0); gs.forEach(function (g) { var q = g.getBoundingClientRect(), d = v * 6 + Math.max(q.left - x, x - q.right, 0); if (d < bd) { bd = d; best = at; } }); }
      els.forEach(function (gs, i) { test(gs, ex.events[i].start); }); tails.forEach(function (x) { test([x.g], x.at); }); return best;
    }
    var swipe = 0;
    sheet.onclick = function (e) {
      if (rec && o.big && Date.now() - swipe > 350) { var f0 = first(), z0 = lastFrom(f0), sr = sheet.getBoundingClientRect(); return turn(e.clientY < sr.top + sr.height * .3 ? Math.max(0, f0 - Math.max(1, z0 - f0)) : z0 === f0 ? f0 + 1 : z0); }
      if (rec || locked || Date.now() - swipe < 350) return; if (back) back.stop(); var at = near(e.clientX, e.clientY); if (at == null) return; var b = Music.barOf(ex, at), inside = b >= opts.from && b <= opts.to;
      if (pickEnd) { var s = Music.barOf(ex, opts.start); choose(Math.min(s, b), Math.max(s, b), null, true); if (player.playing) again(); return; }
      if (wait) { if (!inside) choose(0, ex.bars - 1, null, false); wait.go(at); return; }
      choose(inside ? opts.from : 0, inside ? opts.to : ex.bars - 1, at, inside ? null : false);
      if (player.playing) { opts.now = true; again(); } else { light(at); Music.soundAt(ex, at).forEach(function (x) { if (!hands || (x.n.hand === 'L' ? 'L' : 'R') === hands) Music.playNote(ex.sound, x.n.midi, 2); }); }
    };
    (function () {
      var from = null, x0 = 0, y0 = 0, held = null, on = false;
      function begin() { if (rec || locked || wait) { from = null; return; } on = true; if (player.playing) player.stop(); var b = bar(x0, y0); from = b; choose(b, b, null, true); if (navigator.vibrate) navigator.vibrate(12); }
      function bar(x, y) { var at = near(x, y); return at == null ? 0 : Music.barOf(ex, at); }
      function to(x, y) { var b = bar(x, y), a = Math.min(from, b), z = Math.max(from, b); if (a !== opts.from || z !== opts.to) choose(a, z, null, true); }
      function end() { clearTimeout(held); if (on) swipe = Date.now(); on = false; from = null; }
      if (ex.bars < 2) return;
      sheet.addEventListener('touchstart', function (e) { clearTimeout(held); if (e.touches.length > 1) return end(); x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; held = setTimeout(begin, 420); }, { passive: true });
      sheet.addEventListener('touchmove', function (e) { var p = e.touches[0]; if (on) { e.preventDefault(); to(p.clientX, p.clientY); } else if (Math.hypot(p.clientX - x0, p.clientY - y0) > 9) clearTimeout(held); }, { passive: false });
      sheet.addEventListener('touchend', function (e) { if (on) e.preventDefault(); end(); }); sheet.addEventListener('touchcancel', end); sheet.addEventListener('contextmenu', function (e) { if (on || e.pointerType === 'touch') e.preventDefault(); });
      sheet.addEventListener('mousedown', function (e) { if (e.button || e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return; x0 = e.clientX; y0 = e.clientY; from = -1;
        var mv = function (m) { if (from == null) return; if (!on) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 10) return; begin(); if (from == null) return; } m.preventDefault(); to(m.clientX, m.clientY); }, up = function () { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); end(); };
        addEventListener('mousemove', mv); addEventListener('mouseup', up); });
    })();
    instEl.onclick = function (e) { var k = e.target.closest && e.target.closest('.key'); if (k && !wait) { Music.playNote(ex.sound, +k.dataset.m, 2); Real.touch(performance.now(), true); } };

    // ---- my pace: wait until the right note is heard
    function endWait() { if (mic) mic.stop(); mic = null; if (!wait) return; wait = null; face(ownB, 'wait', 'ownPace', 'paceS'); status.textContent = ''; light(null); showInst([]); if (!rec) keepAwake(false); }
    // the notes of the chosen hand
    function mineOf(i) { return ex.events[i].notes.filter(function (n) { return !hands || (n.hand === 'L' ? 'L' : 'R') === hands; }); }
    ownB.onclick = function () {
      if (rec) return; if (wait) return endWait();
      player.stop(); claim();
      // the steps: {at, need}. Where the music is entered in the middle of held notes, those have to be pressed as well
      var list = [], segs = Music.path(ex, opts.from, opts.to, false, opts.start); function own(l) { return l.filter(function (n) { return !hands || (n.hand === 'L' ? 'L' : 'R') === hands; }); }
      function heldAt(at) { return own(Music.soundAt(ex, at, true).map(function (x) { return x.n; })); }
      function low(l) { return l.sort(function (x, y) { return x.midi - y.midi; }); }
      segs.forEach(function (s, k) {
        var a = ex.barAt[s.a], z = ex.barAt[s.b + 1], h = k && segs[k - 1].b === s.a - 1 ? [] : heldAt(a), l = []; ex.events.forEach(function (e) { if (e.start >= a - 1e-6 && e.start < z - 1e-6) { var n = own(e.notes); if (n.length) l.push({ at: e.start, own: n, need: low(n.slice()) }); } });
        if (h.length) { if (l[0] && l[0].at < a + .05) l[0].need = low(h.concat(l[0].own)); else l.unshift({ at: a, own: [], need: low(h) }); } list = list.concat(l);
      }); if (!list.length) return;
      // the step to begin with after a tap in the middle
      function enter(at) { for (var k = 0; k < list.length - 1 && list[k].at < at - 1e-6; k++); var h = heldAt(at); if (list[k].at > at + .05 && h.length) list.splice(k, 0, { at: at, own: [], need: low(h) }); else if (list[k].own.length) list[k].need = low(list[k].own.concat(heldAt(list[k].at))); return k; }
      wait = { list: list, k: 0, floor: 1, hits: 0, armed: true, heard: '' }; face(ownB, 'stop', 'stop'); sheet._l = null;
      var show = function () {
        var x = wait.list[wait.k]; light(x.at, true, x.need.map(function (n) { return n.midi; }));
        status.innerHTML = '<span><span' + (x.need.length > 2 ? ' class="many"' : '') + '>' + t(x.need.length > 1 ? 'hearN' : 'hear') + Lang.mark(': ') + '</span><b>' + x.need.map(function (n) { n = Music.spell(n).name; return esc(x.need.length > 2 || x.need.length > 1 && innerWidth < 640 ? noteShort(n) : noteLabel(n)); }).join(' + ') + '</b></span> <span class="muted heard"></span> <button class="btn sm skip">' + t('skip') + '</button>';
        $('.skip').onclick = next;
      };
      var next = function () { if (++wait.k >= wait.list.length) { endWait(); status.innerHTML = '<b class="ok-ink">' + t('waitDone') + '</b>'; Music.chime(); return; } wait.hits = 0; show(); };
      wait.go = function (at) { if (!wait.list.some(function (x) { return Music.barOf(ex, x.at) === Music.barOf(ex, at); }) && opts.start != null) { endWait(); return ownB.onclick(); } wait.k = enter(at); wait.hits = 0; show(); }; if (opts.start != null) wait.k = enter(opts.start);
      if (inst.view === 'keyboard' && Midi.ready()) {
        // a chord counts when all of its keys were pressed since the last step
        var down = {}, un = Midi.listen(function (e) {
          if (!wait) return; if (!e.on) return; var want = wait.list[wait.k].need, h = $('.heard'); var hit = want.some(function (n) { return n.midi === e.midi; }); if (h) h.textContent = hit ? '' : t('heard', { n: noteLabel(Music.nameOf(e.midi).replace('#', '♯')) }); if (!hit) setTimeout(function () { if (wait && Midi.held()[e.midi]) wrongKey(e.midi); }, 0);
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
        var want = wait.list[wait.k].need, prev = wait.k ? wait.list[wait.k - 1].need : [];
        var same = function (n) { return n.midi % 12 === m % 12 && Math.abs(n.midi - m) <= 12; };
        if (want.some(same) && (wait.armed || !prev.some(same))) { if (++wait.hits >= 2) { Real.touch(performance.now(), inst.strings); wait.armed = false; wait.floor = rms; next(); } } else wait.hits = 0;
      });
      status.textContent = t('waitText');
      mic.start().then(function () { if (wait) show(); }).catch(function (e) { endWait(); flash(t('micErr'), 6000); MicPick.open(e); });
    };

    // sight-reading: the sound stays off until the first try
    var locked = false;
    function lock(on) { locked = on; playB.disabled = ownB.disabled = on; if (pianoB) pianoB.disabled = on; var p = $('.sight'); if (p) p.hidden = !on; }
    if (ex.sight) { lock(!P.grades[inst.id + '/' + ex.id]); $('.unl').onclick = function () { lock(false); }; }

    // ---- recording, and the grade worked out from it on this device
    var t0of = {}, got1 = [], key = inst.id + '/' + ex.id, busy = false, why1 = null, listed = null;
    function takes(soft) {
      Takes.mine().then(function (all) {
        var box = $('.takes'); if (!box || o.view) return; all = all.filter(function (x) { return x.key === key; }); if (locked && all.length) lock(false);
        // (soft: news from another device, the list stays as it is when nothing in it has changed)
        var mine = all.map(function (x) { return x.rid; }), now = Object.keys(P.takes).filter(function (k) { var m = P.takes[k]; return m.key === key && !m.del; }).map(function (k) { return k + P.takes[k].score + !!P.takes[k].up; }).join() + mine.join(); if (soft === true && now === listed) return; listed = now;
        takeList(box, all.reverse(), takes, grade, 5); App.others(mine, key).then(function (h) { if (h && listed === now && box.isConnected) box.insertAdjacentHTML('beforeend', h); });
      });
    }
    function news() { takes(true); } addEventListener('progressnews', news); App.cleanup.push(function () { removeEventListener('progressnews', news); });
    // grades from before a change in js/grade.js: worked out again from the saved keys, on the device that has them
    function renew() {
      if (o.view) return; Takes.mine().then(function (l) {
        var g = P.grades[key], fresh = g && (g.v || 0) < Grade.V ? Grade.book(g) : null, n = 0; l.forEach(function (x) {
          if (x.key !== key || x.score == null || !x.keys || busy || rec) return;
          if ((x.v || 1) >= Grade.V) { if ((x.e || 0) < Grade.E) { var y = Grade.recording(x.keys, ex, x.a || 0, x.b == null ? ex.bars - 1 : x.b, x.hand, false); x.e = Grade.E; if (!y.few && y.r.score > x.score) { y.r.exact = true; y.r.hand = x.hand; x.score = y.r.score; Takes.raise(S.who, x.rid, x.score, Coach.facts(y.r, ex, y.a, y.b, y.a === 0 && y.b === ex.bars - 1 && !x.hand)); } Takes.put(x).then(takes).catch(function () {}); } return; }
          var z = Grade.recording(x.keys, ex, x.a || 0, x.b == null ? ex.bars - 1 : x.b, x.hand, false), m = P.takes[x.rid], r = z.r, w = z.a === 0 && z.b === ex.bars - 1 && !x.hand; n++; x.v = Grade.V; x.e = Grade.E; r.exact = true; r.hand = x.hand; if (z.few) { delete x.score; x.none = 1; } else x.score = r.score; Takes.put(x).then(takes).catch(function () {});
          if (m) { m.v = Grade.V; m.t = Date.now(); if (z.few) { delete m.score; delete m.sum; } else { m.score = r.score; m.sum = Coach.facts(r, ex, z.a, z.b, w); } }
          if (fresh && w && !z.few) fresh.h.push([x.at, r.score]);
        });
        if (fresh && fresh.h.length) { fresh.h.sort(function (p, q) { return p[0] - q[0]; }); fresh.best = Math.max.apply(null, fresh.h.map(function (q) { return q[1]; })); fresh.last = fresh.h[fresh.h.length - 1][1]; fresh.t = g.t; P.grades[key] = fresh; }
        if (n) { Store.progress(true); Sync.changed(true); }
      }).catch(function (e) { console.warn(e); });
    }
    // a recording that was left before its grade was ready is graded when the piece is opened again
    function catchUp() { if (o.view) return; Takes.mine().then(function (l) { var x = l.filter(function (z) { return z.key === key; }).pop(), miss = x && x.rid && (x.rid === S.unseen || x.rid === App.wanted); if (!x || !host.isConnected || busy || rec) return; if (miss) { App.wanted = null; Unseen(); } if (miss || x.score == null && !x.none && x.from != null && Store.day(new Date(x.at)) === Store.day() && P.takes[x.rid]) grade(x); }).catch(function () {}); }
    // the keys of the next eight bars, in the order they are played
    function firstKeys(from) { var l = []; ex.events.forEach(function (e) { var b = Music.barOf(ex, e.start); if (b >= from && b < from + 8) e.notes.forEach(function (n) { if (l.indexOf(n.midi) < 0) l.push(n.midi); }); }); return l; }
    recB.onclick = function () {
      if (rec) return rec.stop(); if (busy) return; if (!o.big) setTimeout(function () { var l1 = sheet.querySelector('.sys') || sheet; if (host.isConnected) view1(l1.getBoundingClientRect()); }, 60);
      var cable = inst.view === 'keyboard' && Midi.ready(), atEnd = false, quiet1 = 0, keys = [], feet = [], un = null, me = null, lost = '', down = {}, ear = null, idle = 0, fol = null, spot = null, foot = false, soft = false, rest1 = function () {}, foot1 = function (e) { foot = !!e.detail.down; feet.push([e.detail.at, foot ? 1 : 0]); if (foot) clearTimeout(quiet1); else rest1(); };
      if (!window.MediaRecorder || !cable && !navigator.mediaDevices) return MicPick.open(new Error('unsupported'));
      player.stop(); endWait(); claim(); if (o.big && Math.abs(sheet.clientHeight - lastH) > 40) anew(); busy = true; result.innerHTML = ''; mark(null); Music.audio(); host.classList.add('taping'); host.classList.toggle('mute', !cable && !inst.strings); showInst([]); held1 = null; upTo = Date.now();
      // the count-in clicks, then the app stays silent so that only the player is heard
      var was = { sound: opts.sound, click: opts.click, loop: opts.loop, trainer: opts.trainer, from: opts.from, start: opts.start }; if (opts.start != null) { opts.from = Music.barOf(ex, opts.start); opts.start = null; } var range = [opts.from, opts.to];
      // lost: the text that says why the recording ended by itself. iPhone and iPad stop a page that is left, so a recording would go on with a gap
      // calm: the time of the music is over, so it is probably the end; the reason is said only if the last bar turns out not to have been played
      function cut(why, n, calm) { if (lost) return; lost = t(why, { n: n }); soft = !!calm; if (me && me.on) me.stop(); }
      function left() { if (document.hidden && (window.MusicNative || MicPick.device() === 'ios')) cut('recLeft'); }
      document.addEventListener('visibilitychange', left);
      function restore() { document.removeEventListener('visibilitychange', left); for (var k in was) opts[k] = was[k]; host.classList.remove('taping', 'mute'); }
      Grade.load().catch(function () {});
      if (!cable) Music.setMic(true);
      if (cable) {
        fol = follower(range[0], range[1]); var final = -1, many = 0; ex.events.forEach(function (e, i) { var b = Music.barOf(ex, e.start), l = b >= range[0] && b <= range[1] ? mineOf(i).filter(function (n) { return !n.tied; }).length : 0; if (l) { final = i; many += l; } });
        // the last note was played, every key and the pedal are up: after three quiet seconds the recording ends by itself
        // a first and a second ending often close with the same notes: either of them is the end
        var close1 = function (i) { return Music.barOf(ex, ex.events[i].start) >= Music.barOf(ex, ex.events[final].start) - 1 && [i, final].map(function (q) { return mineOf(q).filter(function (n) { return !n.tied; }).map(function (n) { return n.midi; }).sort().join(); }).reduce(function (x, y) { return x === y; }); };
        rest1 = function (i) { if (i != null) atEnd = i === final || close1(i); clearTimeout(quiet1); if (atEnd && !foot && keys.length >= .6 * many && !Object.keys(down).length) quiet1 = setTimeout(function () { if (rec === me && me) me.stop(); }, 3000); };
        var un1 = Midi.listen(function (e) {
          if (!e.on) { setTimeout(rest1, 0); if (down[e.midi]) { down[e.midi][1] = Math.round(e.at - down[e.midi][0]) / 1000; delete down[e.midi]; } return; }
          keys.push(down[e.midi] = [e.at, .1, e.midi, Math.round(e.vel * 100)]); if (me && me.on && me.from == null) go4(); var fi = fol(e.midi, e.at); tint(e.midi, handAt(e.midi, fi)); rest1(fi); if (fi != null && spot == null) requestAnimationFrame(function () { var x = spot; spot = null; if (un) light(ex.events[x].start, true); }); if (fi != null) spot = fi;
        });
        // the piano went away: nothing more can be heard, so the recording ends here and what was played is graded
        var un2 = Midi.change(function () { if (!Midi.ready()) cut('recLost'); });
        addEventListener('pianopedal', foot1); un = function () { un1(); un2(); removeEventListener('pianopedal', foot1); un = null; }; status.innerHTML = '<span class="count">…</span>';
      }
      (cable ? Midi.stream(firstKeys(range[0])) : MicPick.stream()).then(function (st) {
        var chunks = [], mr = new MediaRecorder(st, { audioBitsPerSecond: 64000 }), limit; me = rec = { t0: performance.now(), from: null, cable: cable, stop: function () { if (mr.state !== 'inactive') { me.end = performance.now(); mr.stop(); } } };
        if (!host.isConnected) { busy = false; if (un) un(); restore(); if (st.end) st.end(); st.getTracks().forEach(function (x) { x.stop(); }); return; }
        busy = false; if (cable || Listen.on()) Real.recording(true);
        var meta = { rid: Store.rid(), who: S.who, name: ex.own ? L(ex.title) : undefined, key: key, title: ex.title, at: Date.now(), a: range[0], b: range[1], hand: hands || undefined, type: mr.mimeType }, inTime = function (l) { return l.map(function (n) { var z = n.slice(); z[0] = Math.round(z[0] - me.t0) / 1000; return z; }); };
        Draft.begin(meta); mr.ondataavailable = function (e) { if (!e.data.size) return; chunks.push(e.data); if (rec === me) Draft.add(e.data, { secs: (performance.now() - me.t0) / 1000, from: me.from, keys: cable ? inTime(keys) : null, p: feet.length ? inTime(feet) : null }); };
        mr.onstart = function () { me.t0 = performance.now(); me.on = true; if (lost) return me.stop(); if (keys.length) return go4(); opts.sound = 'none'; opts.click = opts.loop = opts.trainer = false; sheet._l = null; player.start(); };
        mr.onstop = function () {
          clearTimeout(limit); clearTimeout(quiet1); clearInterval(me.iv); clearInterval(idle); if (ear) ear.stop(); if (un) un(); [keys, feet].forEach(function (l) { l.forEach(function (n) { n[0] = Math.round(n[0] - me.t0) / 1000; }); }); if (cable && keys.length) me.from = Math.max(0, keys[0][0] - .25); var secs = ((me.end || performance.now()) - me.t0) / 1000;
          rec = null; light(null); Real.recording(false); player.stop(); restore(); if (st.end) st.end(); st.getTracks().forEach(function (x) { x.stop(); }); Music.setMic(false);
          face(recB, 'rec', 'recGrade', 'recS'); recB.classList.remove('danger'); playB.disabled = ownB.disabled = locked; if (pianoB) pianoB.disabled = locked; status.textContent = ''; keepAwake(false);
          // nothing to keep: the reason is said for a moment, or until the next tap. Why a recording ended by itself (lost) stays until a tap
          var none = me.from == null ? 'recShort' : cable && !keys.length ? 'recNoKey' : secs - me.from < 1 ? 'recTiny' : !chunks.length && !cable ? 'recNoSnd' : '';
          if (none) {
            Draft.end(); if (lost) status.textContent = none = lost; else flash(none = t(none), 3000);
            host.addEventListener('pointerdown', function seen1() { host.removeEventListener('pointerdown', seen1); if (status.textContent === none) { status.textContent = ''; if (lost) swipe = Date.now(); } }); return;
          }
          var take = { rid: meta.rid, who: S.who, name: ex.own ? L(ex.title) : undefined, key: key, title: ex.title, at: Date.now(), secs: Math.round(secs - me.from), len: Math.round(secs * 100) / 100, from: Math.max(0, me.from - .25), a: range[0], b: range[1], blob: new Blob(chunks, { type: mr.mimeType }) }; t0of = { rid: take.rid, at: me.t0 + take.from * 1000 }; if (hands) take.hand = hands; if (cable) { take.keys = keys; if (feet.length) take.p = feet; }
          // said for a moment on the sheet, and it stays beside the grade
          if (lost) { if (!soft) flash('<span class="lost1">' + lost + '</span>', 3000); why1 = { rid: take.rid, text: lost, soft: soft }; }
          Day.recorded(key); Takes.share(take);
          Takes.keep(take).then(function () { Draft.end(); }).catch(function () {}).then(function () { takes(); grade(take); });
        };
        if (!cable) ear = follow1(st, range, function () { return rec === me && me; }, cut); else idle = setInterval(function () { var k = keys[keys.length - 1]; if (rec === me && k && !Object.keys(down).length && performance.now() - Math.max(k[0], me.t0) > 12000) cut('recIdle', 12, k[0] - keys[0][0] + 5000 > span1(range, false)); }, 1000);
        mr.start(1000); limit = setTimeout(me.stop, 12 * 60000); face(recB, 'stop', 'recStop', 'stop'); recB.classList.add('danger'); playB.disabled = ownB.disabled = true; if (pianoB) pianoB.disabled = true;
      }).catch(function (e) { busy = false; rec = null; if (un) un(); restore(); Music.setMic(false); keepAwake(false); flash(t('micErr'), 6000); MicPick.open(e); });
    };
    // the time of some bars at the chosen speed, with or without repeats, and five seconds
    function span1(range, reps) { return Music.path(ex, range[0], range[1], reps).len * 54000 / (ex.bpm * opts.speed) + 5000; }
    // recording by microphone: a guitar is followed on the sheet, one pitch at a time. Any instrument: the recording ends by itself after the last note,
    // or when nothing has been heard for a while
    function follow1(st, range, now1, cut) {
      var fol = follower(range[0], range[1]), final = -1, first = {}, all = {}, n = 0, got = 0, atEnd = false, low = 1, base = 1, armed = true, last = 0, cand = 0, hits = 0, loud = 0, note = 0, k = 0, span = [span1(range, opts.reps !== false), span1(range, false)];
      ex.events.forEach(function (e, i) { var b = Music.barOf(ex, e.start), l = b >= range[0] && b <= range[1] ? mineOf(i).filter(function (x) { return !x.tied; }) : []; if (!l.length) return; final = i; l.forEach(function (x) { all[x.midi] = 1; if (n < 2) first[x.midi] = 1; }); n++; });
      function near(m, set) { return set[m] ? m : set[m + 12] ? m + 12 : set[m - 12] ? m - 12 : 0; }
      var ear = new Music.Mic(function (hz, rms) {
        var me = now1(), at = performance.now(); if (!me) return;
        if (k++ > 5 && rms > 5e-5) base = Math.min(base, rms); if (rms > .004 && rms > base * 3 || Music.Ear.last && Music.Ear.last.playing) loud = at; // some devices begin with a moment of digital silence: that is not the noise of the room
        // quiet for five seconds after the time of the music, repeats included, or for nine seconds anywhere
        var been = me.from == null ? 0 : at - me.t0 - me.from * 1000, still = been > span[0] ? 5 : 9;
        if (me.from != null && loud > me.t0 + me.from * 1000 && at - Math.max(loud, note) > still * 1000) return atEnd ? me.stop() : cut('recIdle', still, been > span[1]);
        if (!inst.strings) return; if (atEnd && got >= .5 * n && at - note > 3000) return me.stop();
        if (rms > .012 && rms > low * 1.7) armed = true; low = Math.min(rms, low * 1.06 + 1e-5); if (!hz) { hits = 0; return; }
        var m = Math.round(69 + 12 * Math.log2(hz / 440)); if (m !== cand) { cand = m; hits = 0; } if (++hits < 2 || m === last && !armed) return;
        // before the count is over: only a note of the beginning that goes on sounding, never the click
        if (me.from == null) { if (hits < 5 || !near(m, first)) return; go4(); me.from = Math.max(0, (at - me.t0) / 1000 - .4); }
        armed = false; low = rms; last = m; note = at; got++; var fi = fol(near(m, all) || m, at); if (fi == null) return; atEnd = fi === final; light(ex.events[fi].start, true);
      });
      ear.start(st).catch(function () {}); return ear;
    }
    function grade(take, hear1) {
      // the notes of a new microphone recording also tell the clock what it could not hear live, such as very short notes
      function late() { if (t0of.rid === take.rid) Real.late(got1.map(function (n) { return t0of.at + n.at * 1000; }), inst.strings); }
      if (busy || rec) return; busy = true; held1 = null; upTo = Date.now(); mark(null);
      var a = take.a || 0, b = take.b == null ? ex.bars - 1 : take.b, tick = function (x) { host.querySelectorAll('.grading').forEach(function (p) { p.value = x; }); }, meter = '<progress class="grading" max="1" value="0"></progress>', said = why1 && why1.rid === take.rid && !why1.soft ? why1.text + ' ' : '', why = why1 && why1.rid === take.rid ? '<p class="small gwhy">' + why1.text + '</p>' : '';
      result.innerHTML = '<div class="grade"><p>' + t('grading') + '</p>' + meter + '</div>';
      // on the sheet page the sheet stays where it is, with a word over it while the recording is being graded; the colored notes appear there
      if (!take.keys) { if (o.big && scrollY < 80) { clearTimeout(flashT); status.innerHTML = '<span class="grdn">' + said + t('gradingS') + ' ' + meter + '</span>'; } else result.scrollIntoView({ block: 'nearest', behavior: Glide() }); }
      (take.keys ? Promise.resolve().then(function () { return take.keys.length > 1 ? Grade.recording(take.keys, ex, a, b, take.hand, !take.view) : { r: { heard: 0 }, a: a, b: b }; }) : take.blob.arrayBuffer().then(function (d) { return new Promise(function (ok, no) { Music.audio().decodeAudioData(d, ok, no); }); })
        .then(function (buf) {
          // a busy device can lose the first moments of the sound: then the music begins earlier in the recording than the clock says
          var gap = take.len && !take.keys ? take.len - buf.duration : 0; delete take.len; if (gap > .15) take.from = Math.max(0, (take.from || 0) - gap);
          var w = Grade.wanted(ex, a, b, '').map(function (n) { return n.midi; }); return Grade.hear(buf, take.from || 0, tick, w.length ? [Math.min.apply(null, w), Math.max.apply(null, w)] : null); }).then(function (got) {
          got1 = got; if (Listen.music(got.map(function (n) { return { at: n.at * 1000, dur: n.dur * 1000, midi: n.midi, amp: n.amp }; }), 0)) late();
          return Grade.tries(got, function (from, until, lo, hi) {
            var some = function (end) { return got.filter(function (n) { return n.at >= from && n.at < end; }); };
            var a1 = lo == null ? a : lo, b1 = hi == null ? b : hi; return Grade.settle(Grade.fit(some(until), ex, a1, b1, take.hand), function (end, x, y) { return Grade.fit(some(Math.min(end, until)), ex, x, y, take.hand); }, ex, a1, b1, take.hand);
          }, ex, a, b, take.hand);
        }))
        .then(function (z) {
          var r = z.r; a = z.a; b = z.b;
          busy = false; if (status.querySelector('.grading')) status.textContent = ''; var here = host.isConnected; if (S.who !== take.who && !take.view) return; if (!take.view) { if (take.a0 == null) { take.a0 = take.a; take.b0 = take.b; } take.a = a; take.b = b; }
          if (r.heard < 2 || z.few) { take.none = 1; if (take.id && !take.view) Takes.put(take).catch(function () {}); if (here) result.innerHTML = '<div class="grade">' + why + '<p>' + t(z.few ? 'tooFew' : take.keys ? 'miEmpty' : 'heardNone') + '</p></div>'; if (here) result.scrollIntoView({ block: 'nearest', behavior: Glide() }); return; }
          var whole = a === 0 && b === ex.bars - 1 && !take.hand, ends = r.bars[Math.max.apply(null, Object.keys(r.bars))]; r.hand = take.hand; r.at = take.at;
          if (why1 && why1.soft && ends && ends.ok > 0 && b === (take.b0 != null ? take.b0 : z.b)) { why = ''; why1 = null; }
          // the microphone recognized too little of the sheet to be fair: nothing is saved as a grade
          if (!take.keys && r.right < .35 * r.total) { take.none = 1; if (take.id && !take.view) Takes.put(take).then(takes).catch(function () {}); if (!here) return; fix = { a: a, b: Math.min(a + 1, b), kind: 'notes', speed: .6, h: r.hand || undefined }; showFix(why + '<p><b>' + t('gUnsure', { a: r.right, b: r.total }) + '</b></p><p>' + t('gUnsureT') + '</p>'); result.scrollIntoView({ block: 'nearest', behavior: Glide() }); return; }
          var fresh = take.score == null && !take.view; if (fresh) {
            if (!take.keys) late();
            take.score = r.score; take.v = Grade.V; take.e = Grade.E; r.exact = !!take.keys; var mt = P.takes[take.rid]; if (mt) { mt.score = r.score; mt.a = a; mt.b = b; mt.sum = Coach.facts(r, ex, a, b, whole); mt.v = Grade.V; mt.t = Date.now(); Store.progress(true); Sync.changed(true); } if (take.id) Takes.put(take).then(takes).catch(function () {});
            if (whole) { var g = Grade.book(P.grades[key]); r.up = g.best && r.score > g.best ? r.score - g.best : 0; g.best = Math.max(g.best, r.score); g.last = r.score; g.n[S.device] = (g.n[S.device] || 0) + 1; g.t = take.at; if (ex.own) g.name = L(ex.title); g.h = (g.h || []).concat([[take.at, r.score]]).slice(-30); P.grades[key] = g; Store.progress(); }
          }
          if (take.of && take.keys && Takes.raise(take.of[0], take.of[1], r.score, Coach.facts(Object.assign(r, { exact: true }), ex, a, b, whole)) && take.raised) take.raised(r.score);
          if (fresh && document.hidden) Unseen(take.rid, here && host);
          if (!here) { if (fresh) Note('✓ ' + t('recKept', { n: r.score }), '#/' + key.replace('/', '/play/')); return; } r.exact = !!take.keys; mark(r.state); lastT = take.view ? null : take; r.why = why; show(r, a, b, whole, fresh); review(r, take, a, b); if (whole && fresh) Cheer.grade(r, bar1.querySelector('.rvs')); if (hear1) listen();
        }).catch(function (e) { console.warn(e); busy = false; if (status.querySelector('.grading')) status.textContent = ''; if (!host.isConnected) return; result.innerHTML = '<div class="grade"><p>' + t(navigator.onLine ? 'gradeErr' : 'gradeOff') + '</p></div>'; if (!take.keys) result.scrollIntoView({ block: 'nearest', behavior: Glide() }); });
    }
    // ---- the sheet follows the learner: after each key, the place in the music that explains the latest keys best. Wrong notes, pauses,
    // skipped bars and a start in the middle are all allowed. Whoever plays goes on from where they are: another place, also one that sounds alike, is
    // taken only when the keys show it clearly. The more keys have fitted here, the clearer; after a pause a few are enough, after the last note many are needed
    function follower(a, b) {
      var at = [], S1 = [], G = [], here = -1, t0 = -1e9, fit = 0, calm = 0, off = 0; Music.path(ex, a, b, opts.reps !== false).forEach(function (s) { ex.events.forEach(function (e, i) { var c = Music.barOf(ex, e.start), m = {}; if (c < s.a || c > s.b) return; mineOf(i).forEach(function (n) { if (!n.tied) m[n.midi] = 1; }); var c1 = Object.keys(m).length; if (c1) at.push({ i: i, m: m, n: c1, t: s.at + e.start - ex.barAt[s.a] }); }); });
      at.forEach(function (x, k) { S1.push(-Math.min(3, k * .4)); G.push({}); });
      var over = a > 0 ? Music.soundAt(ex, ex.barAt[a], true).map(function (x) { return x.n.midi; }) : [];
      // going on from a chord that is not complete costs a little, and more when the key came together with the last one
      function on1(k, together) { return k < 0 ? -9 : S1[k] - .6 * (1 - Object.keys(G[k]).length / at[k].n) - (together ? .5 : 0); }
      return function (key, ms) {
        if (over.length && here <= 0 && over.indexOf(key) >= 0 && at[0] && !at[0].m[key]) { over.splice(over.indexOf(key), 1); here = 0; return at[0].i; }
        var gap = ms ? ms - t0 : 99, tg = gap < 35, top = -9; if (ms) t0 = ms; S1.forEach(function (v) { top = Math.max(top, v); }); var S2 = [], G2 = [], bk = here, bs = -99, ok = -1, os = -99, y = at[here];
        at.forEach(function (x, k) {
          var v = S1[k] * .94 - .6, g = G[k];
          if (x.m[key]) {
            var from = Math.max(k ? on1(k - 1, tg) : here < 0 ? 0 : -9, on1(k - 2, tg) - .7, on1(k - 3, tg) - 1.2, top - 3.5), w = from * .94 + 1; if (w > v) { v = w; g = {}; g[key] = 1; }
            if (!G[k][key] && S1[k] * .94 + 1.05 > v) { v = S1[k] * .94 + 1.05; g = Object.assign({}, G[k]); g[key] = 1; }
          }
          S2.push(v); G2.push(g);
          if (y && (x.t < y.t - ex.bpb || x.t > y.t + ex.bpb * 1.5)) { if (v > os) { os = v; ok = k; } return; }
          var z = v + (k === here ? .3 : k === here + 1 ? .15 : 0); if (z > bs) { bs = z; bk = k; }
        });
        // need: by how much the other place has to explain the keys better
        S1 = S2; G = G2; if (gap > 1200) calm = 6; else if (calm) calm--;
        var need = Math.min(5.5, .3 + .22 * fit); if (calm || off >= 3) need = Math.min(need, 1.5); if (here === at.length - 1) need += 3;
        if (ok >= 0 && os > .5 && os - bs > need) { here = ok; fit = 3; calm = 0; } else if (bs > .5) here = bk;
        if (here >= 0) { if (at[here].m[key]) { fit = Math.min(24, fit + 1); off = 0; } else { fit = Math.max(0, fit - 3); off++; } } return here < 0 ? null : at[here].i;
      };
    }
    // ---- what was played, shown on the sheet and on the keyboard, and heard again
    var back = null, seenR = null, seenA = null, bar1 = $('.rvbar');
    function unback() { if (back) back.stop(); seenR = null; bar1.hidden = true; host.classList.remove('rev'); sheet.querySelectorAll('.wr').forEach(function (x) { x.remove(); }); }
    // a wrong key has no place in the printed music: its name stands in red beside the note it was played with, on the side of the hand that
    // played it, where it covers no notes, stems, beams, slurs, words or numbers
    function wrongs() {
      sheet.querySelectorAll('.wr').forEach(function (x) { x.remove(); }); if (!seenR) return; var by = {}, o0 = sheet.getBoundingClientRect(), dy = sheet.scrollTop - o0.top, dx = sheet.scrollLeft - o0.left;
      function left(g, e) { var l = e.notes.filter(function (n) { return !g.midis || g.midis.indexOf(n.midi) >= 0; }); return l.length > 0 && l.every(function (n) { return n.hand === 'L'; }); }
      function side(n, e) { if (n.h) return n.h; var c = e.notes.slice().sort(function (x, y) { return Math.abs(x.midi - n.midi) - Math.abs(y.midi - n.midi); })[0]; return c && c.hand === 'L' && Math.abs(c.midi - n.midi) < 10 || n.midi < 55 ? 'L' : 'R'; }
      seenR.r.play.forEach(function (n) { if (n.st !== 'bad' || !ex.events[n.by]) return; var k = n.by + '|' + (inst.view === 'keyboard' ? side(n, ex.events[n.by]) : '') + '|' + (n.to == null ? '+' : ''), x = noteShort(Music.nameOf(n.midi).replace('#', '♯').replace(/\d+$/, '')); by[k] = by[k] || []; if (by[k].indexOf(x) < 0) by[k].push(x); }); if (!Object.keys(by).length) return;
      // what a name must not cover: a thin stem counts as much as a head, a bar line a little less
      var full = []; [['svg text, .vf-notehead, svg .hd, .vf-flag, .vf-beam, .vf-modifiers path', 1, 1], ['.vf-stem', 2.5, 1.5], ['.vf-ledgers path', 1, .5], ['rect.vf-stavebarline, .vf-stavebarline rect', 1.5, 1.2]].forEach(function (x) { sheet.querySelectorAll(x[0]).forEach(function (e) { var q = e.getBoundingClientRect(); if (q.width || q.height) full.push({ left: q.left - x[1], right: q.right + x[1], top: q.top - .5, bottom: q.bottom + .5, w: x[2] }); }); });
      var head = sheet.querySelector('.vf-notehead, svg .hd'); head = head ? head.getBoundingClientRect().height : 10;
      sheet.querySelectorAll('.vf-curve path, .vf-stavetie path').forEach(function (e) { var m = e.getScreenCTM(), n = e.getTotalLength(); if (m) for (var k = 0; k < 16; k++) { var q = e.getPointAtLength(n * k / 16).matrixTransform(m); full.push({ left: q.x - 3, right: q.x + 3, top: q.y - 2, bottom: q.y + 2, w: 1 }); } });
      Object.keys(by).forEach(function (key1) {
        var k1 = key1.split('|'), e = ex.events[k1[0]], gs = els[k1[0]], aft = k1[2], l = by[key1], d = document.createElement('span'), x = 1e9, y = 1e9, low = [], k0 = 0, own; if (!gs) return;
        own = k1[1] ? gs.filter(function (g) { return left(g, e) === (k1[1] === 'L'); }) : []; if (own.length) gs = own; gs.forEach(function (g) { var q = g.getBoundingClientRect(); x = Math.min(x, aft ? q.right : q.left); y = Math.min(y, q.top); low.push(q.bottom); });
        low.sort(function (p, q) { return p - q; }); while (k0 + 2 < edge.length && edge[k0 + 1] <= y + dy + 4) k0++; d.className = 'wr' + (head < 9 ? ' sm' : ''); d.textContent = l.slice(0, 3).join(' ') + (l.length > 3 ? '…' : ''); sheet.appendChild(d);
        var w = d.offsetWidth, h = d.offsetHeight, bot = low[low.length - 1], least = 1e9, at = null, min = (edge[k0] || 0) - dy, max = (edge[k0 + 1] || 1e9) - dy, by1 = full.filter(function (q) { return q.right > x - 60 && q.left < x + w + 60 && q.bottom > y - 4 * h && q.top < bot + 4 * h; });
        // every place near the note is tried: the one that covers least, then the nearest one, on the side of the hand that played
        function test(z, far) {
          for (var s = -30; s <= 30; s += 3) {
            var x1 = Math.max(o0.left + 2, Math.min(x + s, o0.left + sheet.clientWidth - w - 4)), c = far + Math.abs(s) * .8 + (z < min || z + h > max ? 200 : 0); if (c >= least) continue;
            by1.forEach(function (q) { var a = Math.min(x1 + w, q.right) - Math.max(x1, q.left), b = Math.min(z + h, q.bottom) - Math.max(z, q.top); if (a > 0 && b > 0) c += q.w * a * b + 6; }); if (c < least) { least = c; at = [x1, z]; }
          }
        }
        for (var n = 0; n <= 3 * h; n += 3) { var f = k1[1] === 'L' ? 8 : 0; test(y - h - 3 - n, n * .8 + f); test(low[0] + 3 + n, n * .8 + 8 - f); if (bot > low[0]) test(bot + 3 + n, n * .8 + 9 - f); }
        d.style.left = at[0] + dx + 'px'; d.style.top = at[1] + dy + 'px'; full.push({ left: at[0] - 2, right: at[0] + w + 2, top: at[1] - 1, bottom: at[1] + h + 1, w: 6 });
      });
    }
    function review(r, take, a, b, still) {
      seenA = [r, take, a, b]; if (!r.play) return; var part = a == null || !a && b === ex.bars - 1 && !r.hand ? '' : Coach.part({ a: ex.firstBar + a, b: ex.firstBar + b, nb: Coach.shift(ex), h: r.hand, f: !a && b === ex.bars - 1 }); seenR = { r: r, take: take, sure: r.exact || r.right >= .7 * r.total }; var no = function (k) { return r.errs.filter(function (e) { return e.k === k; }).length; }, late1 = no('late'), soon = no('early'), miss = no('miss'), bad = no('bad'), can = take ? take.blob : r.exact;
      function n1(c, n, k, of) { return '<span class="rvc ' + c + '"><b>' + n + '</b>' + (of ? '<small>/' + of + '</small>' : '') + ' ' + t(k) + '</span>'; }
      bar1.innerHTML = (can ? '<button class="btn primary" data-lb>' + hearIt() + '</button>' : '') + '<b class="rvs">' + r.score + '<small>/100</small></b>' + (part ? '<span class="rvw">' + part + '</span>' : '') + '<span class="rvk">' + n1('ok', r.total - late1 - soon - miss, 'rvOk', r.total) + (late1 ? n1('off', late1, 'rvLate') : '') + (soon ? n1('off', soon, 'rvEarly') : '') + n1('gone', miss, 'rvGone') + n1('bad', bad, Coach.word('bad', bad, inst)) + '</span><span class="ped" hidden>' + t('rvPed') + '</span>' + (o.big && take && why1 && why1.rid === take.rid ? '<span class="small muted rvy">' + why1.text + '</span>' : '') + (o.view && r.extra ? '<span class="small muted lbn">' + t(inst.strings ? 'labG' : 'labN') + '</span>' : '') + (o.big ? '<button class="btn" data-md>' + t('rvMore') + '</button>' : '');
      bar1.hidden = false; brief(); host.classList.add('rev'); if (can) bar1.querySelector('[data-lb]').onclick = listen; if (o.big) bar1.querySelector('[data-md]').onclick = function () { if (row1 && row1.isConnected) return row1.scrollIntoView({ block: 'center', behavior: Glide() }); result.scrollIntoView({ block: 'start', behavior: Glide() }); };
      if (inst.view === 'keyboard') { r.play.forEach(function (n) { if (n.st) range = [Math.min(range[0], n.midi), Math.max(range[1], n.midi)]; }); showInst([]); } wrongs(); if (!o.big || !take || still) return; scrollTo({ top: 0, behavior: Glide() });
      // back to the line where the playing began
      var fp = r.play.filter(function (n) { return n.i >= 0; })[0]; if (!fp || !els[fp.i] || !edge.length) return; rows(); var y = rowOf(els[fp.i]), k = 0; while (k + 1 < edge.length && edge[k + 1] < (y[0] + y[1]) / 2) k++; turn(k);
    }
    // a line of the list of mistakes was pressed: its notes, with a ring around them. "Details" then leads back to that line
    var row1 = null, ringT;
    function see(b) {
      var gs = els[+b.dataset.er], e = ex.events[+b.dataset.er]; if (!gs || !gs.length || rec || busy) return; if (player.playing) player.stop(); row1 = b; sheet.querySelectorAll('.ring').forEach(function (x) { x.remove(); }); clearTimeout(ringT);
      if (!marks && seenA) { mark(seenA[0].state); review(seenA[0], seenA[1], seenA[2], seenA[3], true); var c = result.querySelector('.clr'); if (c) c.textContent = t('clear'); }
      if (o.big) { scrollTo({ top: 0, behavior: Glide() }); rows(); var y = rowOf(gs), k = 0, a = first(); while (k + 1 < edge.length && edge[k + 1] < (y[0] + y[1]) / 2) k++; if (k < a || k > lastFrom(a)) turn(k); }
      var o0 = sheet.getBoundingClientRect(), dx = sheet.scrollLeft - o0.left, dy = sheet.scrollTop - o0.top, l = 1e9, r = -1e9, u = 1e9, d = -1e9;
      gs.forEach(function (g) { var hs = g.querySelectorAll('.vf-notehead'); (hs.length ? [].slice.call(hs) : [g]).forEach(function (h) { var q = h.getBoundingClientRect(); if (!q.width) return; l = Math.min(l, q.left); r = Math.max(r, q.right); u = Math.min(u, q.top); d = Math.max(d, q.bottom); }); });
      var x = document.createElement('div'); x.className = 'ring'; x.style.cssText = 'left:' + (l + dx - 7) + 'px;top:' + (u + dy - 7) + 'px;width:' + (r - l + 14) + 'px;height:' + (d - u + 14) + 'px'; sheet.appendChild(x); ringT = setTimeout(function () { x.remove(); }, 6000);
      if (!o.big) { var z = rowOf(gs), t0 = sheet.getBoundingClientRect().top - sheet.scrollTop; scrollBy({ top: z[0] + t0 - Math.max(80, (innerHeight - (z[1] - z[0])) / 2), behavior: Glide() }); }
    }
    // "Hear the recording" becomes one word where it would push "Details" to a second row and make the sheet smaller
    function brief() { var a = bar1.querySelector('[data-lb]'), d = bar1.querySelector('[data-md]'); if (!a || !d || back) return; bar1.classList.remove('short'); bar1.classList.toggle('short', d.offsetTop > a.offsetTop + 8); }
    function hearIt() { return Ic('play') + '<span class="longw">' + t('rvPlay') + '</span><span class="shortw">' + t('rvPlayS') + '</span>'; }
    function listen() {
      if (back) return back.stop(); if (!seenR || rec) return; var z = seenR, take = z.take, l = z.r.play.filter(function (n) { return n.st; }), b = bar1.querySelector('[data-lb]'), off = take && !take.keys ? take.from || 0 : 0; if (!l.length) return;
      player.stop(); endWait(); claim(); sheet._l = null; var me = {}, raf, au = null, url, t0 = 0, k = 0, start = l[0].at + off - .3, last = l.reduce(function (m, n) { return Math.max(m, n.at + n.dur); }, 0) + off, ped = bar1.querySelector('.ped'), feet = take && take.p || [], onL = null;
      back = me; host.classList.add('lis'); host.classList.toggle('blind', !z.sure); b.style.minWidth = b.getBoundingClientRect().width + 'px'; showInst([]); b.innerHTML = Ic('stop') + '<span>' + t('stop') + '</span>'; // as wide as before: the counts beside it stay where they are
      me.stop = function () { if (back !== me) return; back = null; cancelAnimationFrame(raf); if (au) { au.onerror = null; au.pause(); au.removeAttribute('src'); au.remove(); URL.revokeObjectURL(url); } host.classList.remove('blind', 'lis'); ped.hidden = true; b.innerHTML = hearIt(); b.style.minWidth = ''; light(null); showInst([]); keepAwake(false); };
      function paint() {
        if (back !== me) return; if (!host.isConnected) return me.stop(); var at = au ? au.currentTime : (performance.now() - t0) / 1000 + start, now = {}, ev = null;
        if (!au) while (k < l.length && l[k].at <= at + .03) { Music.playNote(ex.sound, l[k].midi, Math.max(.2, l[k].dur)); k++; }
        l.forEach(function (n) { var s = n.at + off; if (s <= at) { if (n.i >= 0) ev = n.i; if (at < s + Math.max(.14, n.dur)) now[n.midi] = n.st === 'late' || n.st === 'early' ? 'off' : n.st; } });
        z.r.gone.forEach(function (n) { if (n.at + off <= at && at < n.at + off + .45 && !now[n.midi]) now[n.midi] = 'gone'; });
        var s1 = JSON.stringify(now); if (s1 !== me.k) { me.k = s1; instEl.querySelectorAll('.key').forEach(function (g) { var c = now[g.dataset.m]; if (c) g.dataset.p = c; else delete g.dataset.p; cross(g, c === 'bad'); }); }
        if (z.sure && ev != null && ev !== onL) { onL = ev; light(ex.events[ev].start, true); } var d = 0; feet.forEach(function (x) { if (x[0] <= at) d = x[1]; }); ped.hidden = !d;
        if (at > last + .8 || au && au.ended) return me.stop(); raf = requestAnimationFrame(paint);
      }
      if (!take || !take.blob.size) { Music.audio(); t0 = performance.now(); return paint(); }
      au = document.createElement('audio'); au.hidden = true; bar1.appendChild(au); url = URL.createObjectURL(take.blob); au.src = url; au.onerror = me.stop; au.onloadedmetadata = function () { if (start > .3) au.currentTime = start; }; au.play().then(paint, me.stop);
    }
    // one button of the short exercise: set the player up, then play or record
    var fix = null, fast = 1;
    var sp0 = null; function usual() { if (sp0 == null) return; opts.speed = sp0; sp0 = null; speed(); player.setTempo(); }
    function set(a, b, sp, x) {
      var was0 = opts.speed; player.stop(); endWait(); opts.from = a; opts.to = b; opts.start = null; pickEnd = false; opts.speed = sp; if (sp0 == null) sp0 = was0; hands = opts.hand = x && x.hand || null; if ($('[data-hand]')) $('[data-hand]').value = hands || ''; opts.loop = opts.click = opts.trainer = false; opts.sound = ex.chords && !(x && x.sound) ? 'backing' : 'all'; for (var k in x || {}) opts[k] = x[k];
      ['loop', 'click', 'trainer'].forEach(function (k) { $('[data-o=' + k + ']').checked = opts[k]; }); loopUi(); if ($('[data-b=from]')) { $('[data-b=from]').value = a; $('[data-b=to]').value = b; } if ($('[data-snd]')) $('[data-snd]').value = opts.sound; speed(); range_();
    }
    function act(d) {
      if (rec || busy) return; if (d === 'only') return only(); if (/^bar/.test(d)) { fix = Coach.fixFor(lastR, ex, +d.slice(3)); keep(fix); var dr = result.querySelector('.drill'), nd = document.createElement('div'); nd.innerHTML = Coach.drill(ex, inst, fix); nd = nd.firstChild; if (dr) dr.replaceWith(nd); else result.querySelector('.grade .more').before(nd); wire(nd); return nd.scrollIntoView({ block: 'nearest', behavior: Glide() }); }
      var f = fix, w = ex.bars - 1, h = f && f.h || null; sheet.scrollIntoView({ block: 'nearest', behavior: Glide() });
      if (d === 'hear') set(f.a, f.b, f.speed, { sound: 'all', hand: h }); else if (d === 'clap') set(f.a, f.b, f.speed, { sound: 'none', click: true, loop: true, hand: h }); else if (d === 'R' || d === 'L') set(f.a, f.b, f.speed, { sound: 'all', hand: d, loop: true });
      else if (d === 'loop') set(f.a, f.b, f.speed, { sound: 'all', loop: true, click: true, hand: h }); else if (d === 'rec') { set(f.a, f.b, f.speed, { hand: h }); mark(null); return recB.onclick(); }
      else if (d === 'whole') { set(0, w, f ? Math.max(.6, f.speed) : 1, { hand: h }); mark(null); return recB.onclick(); }
      else if (d === 'slow') set(0, w, .6, { sound: 'all', loop: true, click: true, hand: h }); else if (d === 'click') set(0, w, .8, { loop: true, click: true, hand: h }); else if (d === 'faster') set(0, w, Math.max(.6, Math.min(1, fast || 1)), { sound: 'all', loop: true, hand: h });
      play();
    }
    function wire(el) { el.querySelectorAll('[data-do]').forEach(function (x) { x.onclick = function () { act(x.dataset.do); }; }); }
    function showFix(head) { result.innerHTML = '<div class="grade">' + head + Coach.drill(ex, inst, fix) + '</div>'; wire(result); }
    function keep(f) { f.t = Date.now(); f.f0 = ex.firstBar; f.no = Music.between(ex, f.a, f.b); P.focus[key] = f; Store.progress(); }
    function bars2(a, b) { var g = Music.between(ex, a, b); return a === b ? t('gBar', { n: g[1] || 1 }) : t('gBars', { a: g[0], b: g[1], c: b - a + 1, d: ex.bars }); }
    function partText(r, a, b) { return (r.hand ? t(r.hand === 'L' ? 'hdL' : 'hdR') : '') + (a || b < ex.bars - 1 ? (r.hand ? ', ' : '') + bars2(a, b) : ''); }
    // earlier tries of the same thing: of the whole piece, or of just these bars with the same hands
    function since(r, a, b, whole) {
      var l = whole ? ((P.grades[key] || {}).v === Grade.V && P.grades[key].h || []) : Object.keys(P.takes).map(function (id) { return P.takes[id]; }).filter(function (m) { return m.key === key && !m.gone && m.v === Grade.V && m.score != null && m.sum && !m.sum.w && (m.sum.h || '') === (r.hand || '') && m.sum.a === a + ex.firstBar && m.sum.b === b + ex.firstBar; }).map(function (m) { return [m.at, m.score]; });
      l = l.filter(function (x) { return r.at && x[0] < r.at; }).sort(function (x, y) { return x[0] - y[0]; }); if (!l.length) return whole && r.at ? '<div class="small muted">' + t('gFirst') + '</div>' : '';
      var last = l[l.length - 1][1], top = Math.max.apply(null, l.map(function (x) { return x[1]; })), d = function (n) { return '<b class="' + (n > 0 ? 'ok-ink' : 'muted') + '">' + (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n) + '</b>'; };
      return '<div class="gsince">' + (r.score > top ? '<b class="ok-ink">' + Ic('star') + ' ' + t(whole ? 'gmBest' : 'gmBestP', { n: r.score - top }) + '</b> ' : '') + '<span>' + t('gLast', { n: last }) + ' ' + d(r.score - last) + '</span><span>' + t(whole ? 'gTop' : 'gTopP', { n: top }) + '</span></div>';
    }
    // a sentence for what a number alone would hide: slow practice, one hand left out
    function remark(r, whole) {
      var h = ''; if (r.one) h += '<div class="gnote"><p class="nomt">' + t(r.one === 'L' ? 'gNoL' : 'gNoR') + '</p>' + (lastT ? '<button class="btn sm" data-do="only">' + t(r.one === 'L' ? 'gOnlyR' : 'gOnlyL') + '</button>' : '') + '</div>';
      if (whole && r.cost && r.cost.tempo >= 1 && r.pace < 1) h += '<p class="gnote">' + t('gSlow', { p: Math.round(r.pace * 100), n: r.own }) + '</p>'; else if (whole && r.cost && r.cost.tempo >= 1) h += '<p class="gnote">' + t('gFast', { n: ex.bpm }) + '</p>'; return h;
    }
    // where the points went, and the bars that would bring most of them back, each with its own exercise
    function spent(r) {
      var c = r.cost || {}, k1 = ['notes', 'rhythm', 'stops', 'drift', 'tempo', 'hand'].filter(function (k) { return c[k] >= .5; }), n = {}, left = 100 - r.score; k1.forEach(function (k) { left -= n[k] = Math.round(c[k]); });
      if (k1.length) { var top = k1.reduce(function (p, k) { return n[k] > n[p] ? k : p; }); n[top] = Math.max(1, n[top] + left); }
      var l = k1.map(function (k) { return '<span>' + t('gl_' + k) + ' <b>−' + n[k] + '</b></span>'; }); return l.length ? '<div class="glost"><b>' + t('gLost') + '</b>' + l.join('') + '</div>' : ''; }
    function worth(r) {
      var l = r.one || r.right < .35 * r.total ? [] : (r.gain || []).filter(function (x) { return x.up >= 2; }).slice(0, 2); return l.length ? '<div class="gworth"><b>' + t('gWorth') + '</b><div class="row nomt">' + l.map(function (x) { return '<button class="btn sm" data-do="bar' + (x.n - ex.firstBar) + '">' + t('gWorthB', { n: Music.no(ex, x.n - ex.firstBar) || 1, p: x.up }) + '</button>'; }).join('') + '</div></div>' : '';
    }
    // loud and soft, beside the printed marks: advice only
    function cap(g) { return t(g[0] === g[1] ? 'cBar1' : 'cBar1s', { n: g[0] === g[1] ? g[1] || 1 : g[0] + '–' + g[1] }); }
    function dyn(r) {
      var d = r.exact && !r.one && r.right >= .6 * r.total && window.Feel ? Feel.hear(ex, r.vel) : null, l; if (!d) return ''; l = d.tips.map(function (x) { return '<b>' + cap(Music.between(ex, x.a, x.b)) + Lang.mark(':') + '</b> ' + t('v_' + x.k) + (x.m ? Lang.mark(' (') + '<i class="dynm">' + x.m + '</i>' + Lang.mark(')') : '') + Lang.mark('.'); });
      if (d.flat) l.unshift(t('vFlat', { a: '<i class="dynm">' + d.flat[0] + '</i>', b: '<i class="dynm">' + d.flat[1] + '</i>' })); if (d.good) l = [t(d.more ? 'vMore' : 'vGood')]; return l.length ? '<div class="cfix cdyn"><b>' + t('vT') + '</b> <span class="muted small">' + t('vNo') + '</span><ul>' + l.slice(0, 2).map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' : '';
    }
    var lastR = null, lastT = null;
    // one hand was practiced and that was the plan: grade the same recording for that hand, and take the low grade of the whole piece back
    function only() {
      var x = lastT, g = P.grades[key]; if (!x || !lastR || !lastR.one) return; if (g && g.h) { g.h = g.h.filter(function (q) { return q[0] !== x.at; }); g.best = g.h.reduce(function (n, q) { return Math.max(n, q[1]); }, 0); if (g.h.length) g.last = g.h[g.h.length - 1][1]; else delete P.grades[key]; }
      // the whole recording again, not only the bars that the first grade kept
      x.hand = lastR.one === 'L' ? 'R' : 'L'; delete x.score; if (x.a0 != null) { x.a = x.a0; x.b = x.b0; } grade(x);
    }
    function show(r, a, b, whole, fresh, auto) {
      var stars = Stars.of(r.score), g = P.grades[key], c = Coach.look(r, ex, a, b), tried = !whole && fix && fix.a === a && fix.b === b, say2 = '', btn = '';
      function b1(d, x, p) { return '<button class="btn' + (p === false ? '' : ' primary') + '" data-do="' + d + '">' + x + '</button>'; }
      if (tried) { var v = fresh ? Coach.verdict(r, fix) : r.score >= 80 ? 'dOk' : 'dAgain'; say2 = t(v, { n: Coach.barName(ex, a, b), p: Math.round(fix.speed * 100) }); if (fresh) keep(fix); btn = v === 'dAgain' ? '' : b1('whole', Ic('rec') + ' ' + t('dWhole')); }
      else {
        if (whole || c.fix) fix = c.fix ? c.fix : null; if (c.next === 'keys') fix = { a: a, b: Math.min(a + 1, b), kind: 'notes', speed: .6 };
        if (whole && fresh && !c.unsure) { if (c.fix) keep(c.fix); else if (P.focus[key]) { P.focus[key].ok = true; keep(P.focus[key]); } }
        // fewer bars than were to be played: the next step is the rest of them
        if (c.next === 'on' && !whole && lastT && lastT.a0 != null && (a > lastT.a0 || b < lastT.b0)) c.next = 'rest';
        say2 = t('n_' + c.next); fast = r.bpm / ex.bpm + .1; btn = c.next === 'slow' ? b1('slow', Ic('play') + ' ' + t('nbSlow'), !c.fix) : c.next === 'click' ? b1('click', Ic('play') + ' ' + t('nbClick')) : c.next === 'faster' ? b1('faster', Ic('play') + ' ' + t('nbFast')) : c.next === 'on' ? '' : c.next === 'fix' || c.next === 'keys' ? '' : b1('whole', Ic('rec') + ' ' + t('dWhole'));
      }
      var drill = fix && (!tried || say2 && !fix.ok && fix.tries < 3), more = whole ? worth(r) : '', bad1 = r.errs.filter(function (e) { return e.k === 'bad'; }).length; lastR = r;
      result.innerHTML = '<div class="grade">' + (auto ? '<p class="small muted">' + (r.exact ? Ic('piano') + ' ' + t('rlAuto') : Ic('mic') + ' ' + t('lsAuto')) + '</p>' : '') + '<div class="gtop"><div class="gnum"><b>' + r.score + '</b><small>/100</small></div><div>' + (whole ? '<div>' + Stars.row(stars) + '</div><b>' + t(r.score < 25 ? 'g00' : 'g' + Math.max(0, stars - 2)) + '</b>' : '<b class="gpart">' + partText(r, a, b) + '</b><div class="small">' + t('gPartN') + '</div>') + since(r, a, b, whole) + (r.tries ? '<div class="small">' + t(r.tries > 1 ? 'gTries' : 'gTries1', { n: r.tries }) + '</div>' : '') + '</div></div>' + (r.why || '') + (r.score < 25 && r.right >= .35 * r.total ? '<p class="gwarm">' + t(r.extra >= .2 * r.total ? 'gWarmX' : 'gWarmM') + '</p>' : '') + remark(r, whole) + spent(r) +
        (c.good.length ? '<p class="cgood"><b>' + t('cGood') + '</b> ' + c.good.join(Lang.mark(' ')) + '</p>' : '') + (c.probs.length ? '<div class="cfix"><b>' + t('cFix') + '</b><ul>' + c.probs.map(function (x) { return '<li>' + (x.n != null ? '<b>' + cap(Music.between(ex, x.n - ex.firstBar, x.n - ex.firstBar)) + Lang.mark(':') + '</b> ' : '') + x.html + '</li>'; }).join('') + '</ul></div>' : '') + Coach.errors(r, ex, inst) +
        dyn(r) + '<p class="cnext"><b>' + t('cNext') + '</b> ' + say2 + '</p>' + (drill ? Coach.drill(ex, inst, fix) + more + (whole ? '<p class="small">' + t('dThen') + ' ' + (btn ? btn.replace('btn primary', 'btn') : '') + ' <button class="btn" data-do="whole">' + Ic('rec') + ' ' + t('dWhole') + '</button></p>' : btn ? '<div class="row nomt">' + btn + '</div>' : '') : more + (btn ? '<div class="row nomt">' + btn + '</div>' : '')) +
        '<details class="more"><summary>' + t('gMore') + '</summary><div class="gbits"><span>' + t('gNotes') + ' <b>' + (r.total - r.errs.filter(function (e) { return e.k === 'miss'; }).length) + '/' + r.total + '</b></span><span>' + t('gTime') + ' <b>' + r.timing + '%</b></span>' + (r.bpm ? '<span>' + t('gTempo') + ' <b>' + r.bpm + '</b> <small class="muted">(' + t('gTarget', { n: ex.bpm }) + ')</small></span>' : '') + (bad1 ? '<span>' + t(inst.strings ? 'gExtraG' : 'gExtra') + ' <b>' + bad1 + '</b></span>' : '') + '</div>' + (r.exact && r.loud > 8 ? '<p class="small">' + t('gLoud') + '</p>' : '') + (r.extra ? '<p class="small">' + t(inst.strings ? 'labG' : 'labN') + '</p>' : '') + '<p class="small"><b>' + t('gWhyT') + Lang.mark(':') + '</b> ' + t('gWhy') + '</p>' + Stars.table() + '<p class="small muted">' + t(r.exact ? 'miGrade' : 'gradeNote') + '</p></details>' +
        (r.play ? '' : '<p class="legend small"><span class="l-ok">' + t('lOk') + '</span><span class="l-miss">' + t('lMiss') + '</span><span class="l-late">' + t('lLate') + '</span></p>') + '<div class="row">' + (P.set.ask === false ? '' : '<button class="btn askb">' + t('ask') + '</button>') + '<button class="btn ghost clr">' + t('clear') + '</button></div></div>';
      row1 = null; result.querySelectorAll('[data-er]').forEach(function (x) { x.onclick = function () { see(x); }; }); result.querySelectorAll('[data-era]').forEach(function (x) { x.onclick = function () { x.parentNode.querySelectorAll('[hidden]').forEach(function (y) { y.hidden = false; }); x.remove(); }; });
      wire(result); result.querySelector('.clr').onclick = function () { if (marks) return bare(); var z = seenA; if (!z || rec || busy) return; player.stop(); endWait(); mark(z[0].state); review.apply(null, z); this.textContent = t('clear'); };
      if (P.set.ask !== false) result.querySelector('.askb').onclick = function () { askAI(question(ex, inst, r, a, b, o.view)); };
      // in a lesson the colored sheet, the grade and the first advice are seen together
      if (!auto && !o.big && !o.view) setTimeout(function () { (bar1.hidden ? result : bar1).scrollIntoView({ block: bar1.hidden ? 'nearest' : 'center', behavior: Glide() }); }, 60); else if (!auto && !r.play) result.scrollIntoView({ block: 'nearest', behavior: Glide() });
    }
    // this piece was played on a connected piano without the record button: its grade appears after a short pause. Only what was set to be played counts here,
    // the whole piece or the chosen bars: a few bars tried in between never take the place of a grade. And nothing older than the grade on the page, such as a
    // warm-up before the recording, which is found only after it
    function heard(e) { var x = e.detail, f = x.full; if (x.k !== key || x.h && x.h !== hands || o.view || rec || busy || wait || !host.isConnected || f.at < upTo || f.a > opts.from || f.b < opts.to) return; if (player.playing) { late = e; return; } upTo = Date.now(); f.r.hand = x.h; f.r.at = f.at; var had = fix; lastT = null; held1 = null; if (!x.w) fix = had && had.a === f.a && had.b === f.b ? had : null; f.r.up = f.up || 0; mark(f.r.state); show(f.r, f.a, f.b, !!x.w, false, true); review(f.r, null, f.a, f.b); if (x.w) Cheer.grade(f.r, bar1.querySelector('.rvs')); if (locked) lock(false); }
    if (inst.view === 'keyboard') { Real.meet(key, ex, host); addEventListener('realrun', heard); }
    // show the keys of a connected piano on the drawn keyboard
    var unKeys = inst.view === 'keyboard' ? Midi.listen(function (e) { if (e.on) hue[e.midi] = handNow(e); press(e.midi, e.on); }) : function () {};
    var wide0 = innerWidth, onSize = function () { if (!o.big && innerWidth !== wide0) { wide0 = innerWidth; engrave(); } }, eye = null, eye2 = null, sizeT = null, lateT = null;
    addEventListener('resize', onSize); addEventListener('resize', brief);
    // inside a lesson the keyboard is drawn before the page has a width: draw it to size once it does
    if (!o.big && inst.view === 'keyboard' && window.ResizeObserver) { eye = new ResizeObserver(function () { if (instEl.clientWidth && instEl.clientWidth !== lastK && !player.playing) showInst([]); }); eye.observe(instEl); }
    if (o.big) {
      host.classList.toggle('nokbd', S.kbd === false); var dt = document.getElementById('dt'); if (dt) dt.classList.toggle('long', L(ex.title).length > 24); if (dt) dt.innerHTML = '<b>' + esc(Whole(L(ex.title))) + '</b>' + (o.by ? '<small>' + esc(o.by) + '</small>' : '');
      // the deck fills the screen below the bar; turning the device or opening a panel sets the music again
      var bar = document.querySelector('.deckbar'), fit = function () {
        FitTitle(bar && bar.querySelector('.dt b'));
        document.documentElement.style.setProperty('--deck', (host.getBoundingClientRect().top + scrollY) + 'px');
      };
      if (window.ResizeObserver) { eye = new ResizeObserver(function () { fit(); clearTimeout(sizeT); sizeT = setTimeout(function () { if (!sheet.clientWidth) return; if ((instEl.clientWidth !== lastK || inst.view === 'keyboard' && tallK() !== lastTall) && !player.playing) showInst([]); if (Math.abs(sheet.clientWidth - lastW) > 4 || Math.abs(sheet.clientHeight - lastH) > 40 && !self.busy()) anew(); else { rows(); if (Math.abs(sheet.clientHeight - lastH) > 40) { clearInterval(lateT); lateT = setInterval(function () { if (self.busy()) return; clearInterval(lateT); if (host.isConnected && Math.abs(sheet.clientHeight - lastH) > 40) anew(); }, 1000); } } }, 120); }); eye.observe(sheet); if (bar) { eye.observe(bar); eye2 = new ResizeObserver(fit); eye2.observe(bar.querySelector('.dt')); } } fit();
      var pr = host.querySelector('[data-print]'); Print.now(ex, o.by, inst); if (pr) pr.onclick = function () { pr.disabled = true; Print.sheet(ex.raw, inst, o.by).catch(function (e) { console.warn(e); Note(t('failed')); }).then(function () { pr.disabled = false; }); };
      host.querySelector('[data-down]').onclick = function () { $('.takes').scrollIntoView({ block: 'start', behavior: Glide() }); };
      document.addEventListener('click', shut);
    }
    // a tap outside closes the options
    function shut(e) { if (showOpts && !e.target.closest('.opts,.more')) $('.more').click(); }
    if (o.big && S.loop && !o.fix) opts.loop = true; loopUi();
    // the keyboard first: the music then fills exactly what is left
    showInst([]); engrave(); speed(); takes(); catchUp(); setTimeout(renew, 1500);
    if (o.fix) { fix = Object.assign({}, o.fix, { tries: 0 }); set(fix.a, fix.b, fix.speed); showFix('<p>' + t('dFrom', { n: Coach.barName(ex, fix.a, fix.b) }) + '</p>'); }
  };

  // the words sent to the learner's own chat: results only, nothing about the person
  function question(ex, inst, r, a, b, other) {
    var bars = {}; Object.keys(r.state).forEach(function (i) {
      if (r.state[i] === 'ok') return; var e = ex.events[i], n = Music.no(ex, Music.barOf(ex, e.start)) || 1;
      (bars[n] = bars[n] || []).push(e.notes.map(function (x) { return Music.spell(x).name; }).join('+') + ' ' + t('q_' + r.state[i]));
    });
    var l = Object.keys(bars).map(function (n) { return t('qBar', { n: n }) + ': ' + bars[n].slice(0, 6).join(', '); }), text = l.slice(0, 12).join('\n');
    return t(other ? 'qTextF' : 'qText', { inst: L(inst.name), title: L(ex.title), a: Music.between(ex, a, b)[0], b: Music.between(ex, a, b)[1], score: r.score, right: r.right, total: r.total, tim: r.timing, extra: r.extra, bpm: r.bpm || '?', want: ex.bpm }) + '\n' + (text ? t('qProblems') + '\n' + text + (l.length > 12 ? '\n…' : '') : t('qNone')) + '\n\n' + t(other ? 'qAskF' : 'qAsk');
  }
  function copy(area) {
    var old = function () { area.focus(); area.select(); try { return document.execCommand('copy'); } catch (e) { return false; } };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(area.value).then(function () { return true; }, old) : Promise.resolve(old());
  }
  // opens the learner's own chat app in a new tab; there is no login, key or connection here
  window.askAI = function (text) {
    var AI = [['ChatGPT', 'https://chatgpt.com/', '?q='], ['Gemini', 'https://gemini.google.com/app', ''], ['Claude', 'https://claude.ai/new', '?q=']];
    dialog('<h2>' + t('ask') + '</h2><p>' + t('askHow') + '</p><textarea rows="9" aria-label="' + t('ask') + '"></textarea><div class="row">' + AI.map(function (x, i) { return '<a class="btn' + (i ? '' : ' primary') + ' stay" target="_blank" rel="noopener noreferrer" data-ai="' + i + '" href="' + x[1] + '">' + t('openIn', { n: x[0] }) + ' ' + Ic('ext') + '</a>'; }).join('') + '<button class="btn" data-copy>' + t('copy') + '</button>' + (navigator.share ? '<button class="btn" data-share>' + t('share') + '</button>' : '') + '</div><p role="status" class="ok-ink"></p><p class="small muted">' + t('askNote') + '</p><div class="row center"><button class="btn ghost" data-x>' + t('close') + '</button></div>');
    var m = document.getElementById('modal'), area = m.querySelector('textarea'), msg = m.querySelector('[role=status]'); area.value = text;
    function copied(ok) { msg.textContent = t(ok ? 'copied' : 'copyBad'); }
    m.querySelectorAll('[data-ai]').forEach(function (l) { l.onclick = function (e) { if (!navigator.onLine) { e.preventDefault(); msg.textContent = t('askOff'); return; } var x = AI[+l.dataset.ai]; l.href = x[1] + (x[2] ? x[2] + encodeURIComponent(area.value) : ''); copy(area).then(copied); }; });
    m.querySelector('[data-copy]').onclick = function () { copy(area).then(copied); };
    if (navigator.share) m.querySelector('[data-share]').onclick = function () { navigator.share({ text: area.value }).catch(function () {}); };
    m.querySelector('[data-x]').onclick = function () { m.innerHTML = ''; };
  };

  // a recording with its length from the start: a browser finds the length of a fresh recording only after playing it, and shows "-00:00" until then
  window.soundBar = function (box, blob, m, onplay) {
    var from = m.from || 0, len = Math.max(1, m.secs || 0), au = null, url = null; function mm(x) { x = Math.max(0, Math.round(x)); return Math.floor(x / 60) + ':' + ('0' + x % 60).slice(-2); }
    box.classList.add('sbar'); box.innerHTML = '<button class="btn sm" aria-label="' + t('playBtn') + '">' + Ic('play') + '</button><input type="range" min="0" max="' + len + '" step="1" value="0" aria-label="' + t('rlSeek') + '"><span class="small muted"></span>';
    var b = box.querySelector('button'), sl = box.querySelector('input'), tx = box.querySelector('span');
    function show() { tx.textContent = mm(+sl.value) + ' / ' + mm(len); } show();
    function face() { var on = au && !au.paused; b.innerHTML = Ic(on ? 'stop' : 'play'); b.setAttribute('aria-label', t(on ? 'stop' : 'playBtn')); if (on) box.dataset.on = 1; else delete box.dataset.on; }
    function make() {
      url = URL.createObjectURL(blob); au = new Audio(url); au.onplay = au.onpause = face; au.onended = function () { sl.value = 0; show(); face(); };
      au.ontimeupdate = function () { if (!au) return; if (!box.isConnected) return end(); if (!au.paused) { sl.value = au.currentTime - from; show(); } }; au.onerror = function () { if (url) tx.textContent = t('soundErr'); };
    }
    function end() { if (!au) return; au.pause(); au = null; URL.revokeObjectURL(url); url = null; }
    b.onclick = function () {
      if (au && !au.paused) return au.pause(); stopSound(); document.querySelectorAll('.sbar').forEach(function (x) { if (x !== box && x.halt) x.halt(); }); if (onplay) onplay();
      if (!au) make(); au.currentTime = from + +sl.value; au.play().catch(function () { face(); });
    };
    sl.oninput = function () { show(); if (au) au.currentTime = from + +sl.value; };
    box.halt = function () { if (au) au.pause(); }; App.cleanup.push(end);
  };

  window.takeList = function (box, list, again, grade, most) {
    box.innerHTML = list.length ? '<h4>' + t('recs') + '</h4>' + App.more(list.map(function (x) { return '<div class="take" data-id="' + x.id + '"><span class="small">' + (grade ? '' : '<b>' + esc(Whole(L(x.title))) + '</b><br>') + When(x.at) + (Sync.on() && (P.takes[x.rid] || {}).up ? '\u00a0· ' + t('sent') : '') + (x.score != null ? '\u00a0· <b>' + x.score + '/100</b>' + (Coach.part((P.takes[x.rid] || {}).sum) ? Lang.mark(' (') + Coach.part(P.takes[x.rid].sum) + Lang.mark(')') : '') : '') + '</span>' + (grade && x.keys ? '<button class="btn sm lb">' + Ic('play') + ' ' + t('rvPlay') + '</button>' : x.blob.size ? '<div class="au"></div>' : '<span></span>') + '<span>' + (/\/free-/.test(x.key) ? '' : grade ? '<button class="btn sm gr">' + t(x.score != null ? 'seeGrade' : 'getGrade') + '</button>' : '<a class="btn sm" href="#/' + x.key.replace('/', '/play/') + '">' + t('open') + '</a>') + '<button class="btn sm ghost dl">' + t('del') + '</button></span></div>'; }), most || 15) + '<p class="muted small recn">' + t(Sync.on() ? 'recShared' : 'recNote') + '</p>' : '';
    list.forEach(function (x) {
      var d = box.querySelector('[data-id="' + x.id + '"]'), b = d.querySelector('.dl'), lb = d.querySelector('.lb'); if (lb) { lb.onclick = function () { grade(x, true); }; d.querySelector('.gr').onclick = function () { grade(x); }; b.onclick = del; return; } if (d.querySelector('.gr')) d.querySelector('.gr').onclick = function () { grade(x); }; if (x.blob.size) soundBar(d.querySelector('.au'), x.blob, x);
      b.onclick = del;
      // the button under the finger keeps the recording; deleting is the new one beside it
      function del() {
        var y = d.querySelector('.dy'), n = d.querySelector('.dn1'); if (y) { y.remove(); n.remove(); b.textContent = t('del'); return; } b.textContent = t('keepIt'); y = document.createElement('button'); y.className = 'btn sm danger dy'; y.textContent = t('delSure'); y.onclick = function () { Takes.unshare(x.rid); Takes.del(x.id).then(again); }; b.before(y);
        n = document.createElement('small'); n.className = 'muted dn1'; n.textContent = x.score != null ? t('rdAll') : ''; d.appendChild(n);
      }
    });
  };
})();
