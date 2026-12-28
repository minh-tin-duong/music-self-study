/* Pages and navigation. Routes, where "guitar" is any course id: #/  #/guitar  #/guitar/week/1  #/guitar/week/1/2  #/guitar/pieces  #/guitar/play/<id>
   #/guitar/tools[/tuner|metronome|notes]  #/guitar/progress */
(function () {
  'use strict';
  var app = document.getElementById('app'), modal = document.getElementById('modal'), V = (document.currentScript.src.match(/v=([^&]+)/) || [0, '1'])[1];
  // each instrument from its first level up, wherever the courses are listed
  function rank(i) { return INSTRUMENTS.findIndex(function (x) { return x.family === i.family; }) * 10 + LEVELS.list.findIndex(function (l) { return l.en === i.level.en; }); }
  var SHOWN = INSTRUMENTS.filter(function (i) { return !i.hidden; }).sort(function (a, b) { return rank(a) - rank(b); });
  var cleanup = [], cache = {}, token = 0;
  function get(url) { return Promise.all([read(url), Lang.need(url)]).then(function (r) { return r[0]; }); }
  function read(url) { return cache[url] || (cache[url] = fetch(url + '?v=' + V).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }).catch(function (e) { delete cache[url]; throw e; })); }
  // loads for a page: when another page was opened in the meantime, nothing more happens
  function load(l) { var my = token; return Promise.all(l).then(function (r) { return my === token ? r : new Promise(function () {}); }); }
  function indexOf(i) { return get('content/' + i.id + '/index.json').then(function (x) { i.credits = x.credits; return x; }); }
  function pieces(i) { return get('content/' + i.id + '/exercises.json').then(function (l) { var m = {}; l.forEach(function (e) { m[e.id] = e; if (e.musicxml) e.xml = 'content/' + i.id + '/' + e.musicxml; var lb = e.libraryBars; if (lb) e.where = t('fromBars', { a: lb.from || lb[0], b: lb.to || lb[1] }); }); return m; }); }
  function week(i, n) { return get('content/' + i.id + '/week-' + ('0' + n).slice(-2) + '.json'); }
  function href() { return '#/' + [].slice.call(arguments).join('/'); }
  function icon(d) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; }
  function key(i, w, s) { return i.id + '/' + w + '/' + s; }
  function ready(ix) { return ix.weeks.filter(function (w) { return w.ready; }); }
  function sessions(ix) { var r = []; ready(ix).forEach(function (w) { w.sessions.forEach(function (s, k) { r.push({ w: w.week, s: k + 1, d: s, week: w }); }); }); return r; }
  function nextOf(i, ix) { return sessions(ix).filter(function (x) { return !P.done[key(i, x.w, x.s)]; })[0]; }
  function mins(sec) { return Math.floor(sec / 60); }

  // the second press counts, but not a double tap: the words under the finger have just changed
  window.sure = function (b) { var n = Date.now(), was = +b.dataset.sure || 0; if (was && n - was > 500) return true; if (!was) b.dataset.sure = n; return false; };
  // ------------------------------------------------------------------ frame
  var tabsNow = null; ['tabroom', 'resize'].forEach(function (n) { addEventListener(n, function () { if (tabsNow) tabsNow(); }); });
  var GEAR = Ic('gear'), barSeen = window.IntersectionObserver && new IntersectionObserver(function (l) { var off = !l[l.length - 1].isIntersecting; if (off !== document.body.classList.contains('nobar')) { document.body.classList.toggle('nobar', off); dispatchEvent(new Event('tabroom')); } });
  // the button for light and dark; when the device itself changes, only its icon and word change, the page stays (a recording may be running)
  function lookWord() { return Ic(Store.dark() ? 'sun' : 'moon') + '<span>' + t(Store.dark() ? 'light' : 'dark') + '</span>'; }
  addEventListener('devicelook', function () {
    var b = document.getElementById('theme'); if (b) { b.innerHTML = lookWord(); b.setAttribute('aria-label', t(Store.dark() ? 'light' : 'dark')); }
    if (tabsNow) tabsNow();
  });
  function frame(i, tab, body, cls) {
    if (i) { Clock.course = i; Day.def = i.goal || Day.start; }
    if (cls === 'stand') app.innerHTML = SKIP() + '<header class="deckbar"><a class="btn ghost bk" href="' + (from1 || href(i.id, tab)) + '" aria-label="' + t(from1 ? 'back' : tab) + '">' + Ic('back') + '</a><div class="dt" id="dt"></div><span id="dx"></span><div class="pstat mini" id="ps" role="status" hidden></div>' + Clock.pill() + '<a class="btn ghost" href="#/settings" aria-label="' + t('settings') + '" title="' + t('settings') + '">' + GEAR + '</a></header><p class="nonet" role="status">' + t('noNet') + '</p><main class="stand">' + body + '</main>';
    else app.innerHTML = SKIP() + '<header class="appbar"><a class="brand" href="#/" aria-label="' + t('app') + '"><span class="logo">' + Mark + '</span><span>' + t('app') + '</span></a><span class="grow"></span>' +
      '<button class="btn ghost chip-me" id="me" aria-haspopup="dialog">' + Ic('person') + '<span>' + esc(Store.name(S.who)) + '</span><i id="sy"></i></button><label class="langsel"><span class="sr">' + t('lang') + '</span><select id="lang">' + Lang.all.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn ghost" id="theme" aria-label="' + t(Store.dark() ? 'light' : 'dark') + '">' + lookWord() + '</button><a class="btn ghost gear" href="#/settings"' + (tab === 'settings' ? ' aria-current="page"' : '') + '>' + GEAR + '<span>' + t('settings') + '</span></a></header>' +
      (i ? '<nav class="tabs"><a class="who" href="#/" title="' + t('change') + '">' + i.icon + ' ' + esc(L(i.name)) + '<span class="wide">' + Lang.mark(', ') + esc(L(i.level)).toLowerCase() + '</span><i class="chev"></i></a>' + [['daily', href(i.id)], ['learn', href(i.id, 'lessons')], ['pieces', href(i.id, 'pieces')], ['tools', href(i.id, 'tools')], ['progress', href(i.id, 'progress')]].concat(i.events ? [['events', href(i.id, 'events')]] : []).map(function (x) { return '<a href="' + x[1] + '"' + (x[0] === tab ? ' class="on" aria-current="page"' : '') + '>' + [['tabL', t(x[0] === 'daily' ? 'dailyS' : x[0])], ['tabS', t(x[0] + 'S')]].map(function (z) { return '<span class="' + z[0] + '" data-t="' + esc(z[1]) + '">' + z[1] + '</span>'; }).join('') + '</a>'; }).join('') + '<span class="grow"></span><span class="tabr"><a class="gear2" href="#/settings" aria-label="' + t('settings') + '" title="' + t('settings') + '">' + GEAR + '</a>' + Clock.pill() + '</span></nav>' + '<div class="pstat" id="ps" role="status" hidden></div>' : '') +
      '<p class="nonet" role="status">' + t('noNet') + '</p><main class="wrap ' + (cls || '') + '">' + body + '</main>' + '<footer class="foot wrap small muted"><details><summary>' + t('footT') + '</summary><p>' + t('foot') + '</p><p>' + t('credits') + (i && i.credits ? ' ' + i.credits.map(function (c) { return esc(L(c)); }).join(' ') : '') + '</p></details>' + (i && tab !== 'settings' ? '' : '<p class="made">© 2026 Minh Tin Duong</p>') + '</footer>';
    var l = document.getElementById('lang'); if (l) l.value = S.lang; if (l) l.onchange = function () { var to = l.value; Lang.load(to).then(function () { S.lang = to; Store.settings(); route(true); }, function (e) { console.warn(e); l.value = S.lang; Line(t('failed')); }); };
    var tb = document.getElementById('theme'); if (tb) tb.onclick = function () { S.theme = Store.dark() ? 'light' : 'dark'; Store.settings(); route(true); };
    // the Settings button stays in reach in the tab bar when the top bar is out of view
    if (barSeen) { barSeen.disconnect(); document.body.classList.remove('nobar'); if (l) barSeen.observe(app.querySelector('.appbar')); }
    // keep the open tab in view, clear of the practice clock that covers the right end
    // and never leave the tab before it cut in half beside the course name
    function tabs() {
      // larger letters or a narrow window: the word beside the gear goes first
      var top1 = app.querySelector('.appbar'), me1 = top1 && top1.querySelector('.chip-me span'); if (top1) { top1.classList.remove('tight'); top1.classList.toggle('tight', top1.scrollWidth > top1.clientWidth + 1 || me1.scrollWidth > me1.clientWidth + 1); top1.classList.remove('bare'); top1.classList.toggle('bare', top1.scrollWidth > top1.clientWidth + 1 || me1.scrollWidth > me1.clientWidth + 1); }
      // less air between the names, then the course and the clock in short, and only then a second row
      var on = app.querySelector('.tabs .on'); if (!on) return; var b = on.parentNode; [[], ['tight'], ['brief'], ['tight', 'brief'], ['tight', 'brief', 'two']].some(function (l) { ['tight', 'brief', 'two'].forEach(function (c) { b.classList.toggle(c, l.indexOf(c) >= 0); }); return b.scrollWidth <= b.clientWidth + 1; }); var gr = b.querySelector('.grow'), at = function (e) { return e.getBoundingClientRect(); };
      b.classList.remove('six', 'thin'); gr.style.minWidth = ''; b.scrollLeft = 0;
      // six names that don't fit in one row with some air between them stand in two rows of three, not five and one
      if (getComputedStyle(b).flexWrap === 'wrap') { var ts = [].filter.call(b.querySelectorAll('a'), function (x) { return !x.classList.contains('who') && !x.classList.contains('gear2'); });
        var words = ts.reduce(function (n, x) { var g = document.createRange(); g.selectNodeContents(x); return n + at(g).width; }, 0); b.classList.toggle('thin', ts.length < 6 && b.clientWidth - words < 14 * ts.length); if (ts.length > 5 && (at(ts[ts.length - 1]).top > at(ts[0]).top + 4 || b.clientWidth - words < 14 * ts.length)) b.classList.add('six'); return; } var from = at(b.querySelector('.who')).right + 4, need = at(on).right + 2 - at(b.querySelector('.tabr')).left; if (need <= 0) return;
      var all = b.querySelectorAll('a:not(.who):not(.gear2)'), to = 0; for (var z = 0; z < all.length; z++) { to = at(all[z]).left - from; if (to >= need || all[z] === on) break; }
      var miss = to - (b.scrollWidth - b.clientWidth); if (miss > 0) gr.style.minWidth = (gr.offsetWidth + miss) + 'px'; b.scrollLeft = to;
    }
    tabsNow = tabs; tabs(); setTimeout(tabs, 0); if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(tabs);
    App.me(); Clock.paint(); if (window.Real) Real.strip(); Line.draw(); course1 = i; tidy();
  }
  // ---- for the keyboard and for screen readers: a way past the menu, headings without a gap between their levels (h2 to h4 are chosen by their look),
  // and a title for every page, which also names it in the history of the browser. Parts of a page come later, so this looks again when something changed
  var course1 = null, tidyT = 0;
  function SKIP() { return '<button class="skip btn primary" type="button" onclick="App.top(true)">' + t('skip') + '</button>'; }
  function tidy() {
    var l = [].slice.call(app.querySelectorAll('h1,h2,h3,h4')), up = [], one = topOf(), old = one && !/^H1$/.test(one.tagName); if (old) { one.setAttribute('role', 'heading'); one.setAttribute('aria-level', 1); up.push(1); }
    l.forEach(function (h) {
      var n = +h.tagName[1]; if (h.nextElementSibling && h.nextElementSibling.tagName === 'H1') { h.setAttribute('role', 'presentation'); return; }
      while (up.length && up[up.length - 1] >= n) up.pop(); up.push(n); if (up.length !== n) h.setAttribute('aria-level', up.length); else h.removeAttribute('aria-level');
    });
    // a learner's name stays out of the browser's history
    var n = /^#\/family/.test(location.hash) ? t('family') : one ? one.textContent.trim().replace(/[.。]$/, '') : ''; document.title = (n ? n + ' · ' : '') + (course1 ? L(course1.name) + ' · ' : '') + t('app');
  }
  function topOf() { return app.querySelector('main h1') || app.querySelector('#dt b'); }
  function toTop(must) { var h = topOf() || app.querySelector('main'); if (!h || !must && document.activeElement !== document.body) return; h.tabIndex = -1; h.setAttribute('data-top', ''); h.focus({ preventScroll: !must }); }
  new MutationObserver(function () { if (!tidyT) tidyT = setTimeout(function () { tidyT = 0; if (!isPractising()) tidy(); }, 200); }).observe(app, { childList: true, subtree: true });
  function $(q) { return app.querySelector(q); }
  function list(xs, tag) { return '<' + (tag || 'ul') + '>' + xs.map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</' + (tag || 'ul') + '>'; }
  function text(url) { return fetch(url + '?v=' + V).then(function (r) { if (!r.ok) throw new Error(url); return r.text(); }); }
  // course exercises come as events; full engravings and library pieces as MusicXML
  function openEx(ex, i) {
    if (ex.xmlText) return XmlScore.open(ex.xmlText, ex, i).then(function (e) { e.own = true; return e; });
    // the App Store version: the notes of some exercises may not be packed into the app, it asks the website for them and keeps them
    if (!ex.xml && ex.away && !ex.events) return read('site/content/' + i.id + '/exercises.json').then(function (l) { var x = l.filter(function (z) { return z.id === ex.id; })[0]; if (!x || !x.events) throw new Error('no notes: ' + ex.id); ex.events = x.events; return openEx(ex, i); });
    if (!ex.xml) return Promise.resolve(Music.normalize(ex.id, ex, i));
    return text(ex.xml).then(function (x) { return XmlScore.open(x, ex, i); }).then(function (e) { ['credit', 'license', 'licenseUrl', 'where', 'audio', 'libraryId'].forEach(function (k) { e[k] = ex[k]; }); return e; });
  }
  function mount(host, ex, i, o) {
    var dead = false, p; cleanup.push(function () { dead = true; if (p) p.destroy(); }); host.innerHTML = '<p class="muted">' + t('loading') + '</p>';
    return openEx(ex, i).then(function (e) { e.raw = ex; if (!dead && host.isConnected) p = new Practice(host, e, i, o); return p; }).catch(function (e) { console.warn(e); host.innerHTML = '<div class="card"><p>' + t('exOff') + '</p><button class="btn primary">' + t('tryAg') + '</button></div>'; host.querySelector('button').onclick = function () { mount(host, ex, i, o); }; });
  }
  function sheets(i) { return get('content/sheets/index.json').then(function (l) { return l.filter(function (x) { return x.instrument === i.family; }).map(function (x) { x.xml = 'content/sheets/' + x.file; return x; }); }).catch(function () { var l = []; l.lost = true; return l; }); }                         // lost: no internet, not an empty library

  // a lesson video: nothing is loaded from YouTube before the button is pressed
  function vidHtml(v) {
    return '<div class="card vid"><div class="yt"' + (v.youtube ? ' data-yt="' + esc(v.youtube) + '" data-s="' + (+v.start || '') + '" data-e="' + (+v.end || '') + '" data-t="' + esc(Whole(L(v.title))) + '"><button class="ytb">' + Ic('play') + '<span>' + t('play') + (v.end ? ' (' + clock(v.end - (v.start || 0)) + ')' : '') + '</span></button>' : '>') + '</div><div class="pad"><b>' + esc(Whole(L(v.title))) + '</b>' + (v.lang && v.lang !== S.lang ? ' <span class="tag">' + t('vidLang_' + v.lang) + '</span>' : '') + '<p class="small muted">' + (v.note ? md(v.note) : '') + (v.credit ? (v.note ? '<br>' : '') + esc(L(v.credit)) : '') + '</p>' + (v.url ? '<a class="small" target="_blank" rel="noopener" href="' + esc(v.url) + '">' + t(v.youtube ? 'lessonPage' : 'watchThere') + ' ' + Ic('ext') + '</a>' : '') + '</div></div>';
  }
  // videos in the reader's language first; the first one is in full view, the others one tap away
  // a video that an earlier week has shown already is folded into one line. "seen" tells which ones
  function vids(l, seen) {
    var old = seen ? l.filter(seen) : []; if (old.length && old.length < l.length) { var nw = l.filter(function (v) { return !seen(v); }); return vids(nw) + vids(old, seen); }
    l = l.slice().sort(function (a, b) { var w = l.some(function (x) { return x.lang === S.lang; }) ? S.lang : 'en'; return (b.lang === w) - (a.lang === w); });
    var one = '<div class="vids one">' + vidHtml(l[0]) + '</div>'; if (old.length) return '<details class="more vagain"><summary>' + t('vidAgain') + Lang.mark(': ') + esc(Whole(L(l[0].title))) + '</summary>' + one + (l.length > 1 ? '<div class="vids">' + l.slice(1).map(vidHtml).join('') + '</div>' : '') + '</details>';
    return one + (l.length > 1 ? '<details class="more"><summary>' + t('moreVids', { n: l.length - 1 }) + '</summary><div class="vids">' + l.slice(1).map(vidHtml).join('') + '</div></details>' : '');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.yt[data-yt] button'); if (!b) return; var d = b.parentNode, x = d.dataset; stopSound();
    if (!navigator.onLine) { d.innerHTML = '<p>' + t('vidOff') + '</p>'; return; }
    if (SHOP) return App.playVideo(d, x);
    var was = d.innerHTML;
    d.innerHTML = '<iframe allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="' + esc(x.t) + '" src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(x.yt) + '?autoplay=1&enablejsapi=1&rel=0&playsinline=1' + (x.s ? '&start=' + x.s : '') + (x.e ? '&end=' + x.e : '') + '&hl=' + Lang.loc + '"></iframe>';
    // the whole picture with its full screen button, clear of the course bar above and the bar of a running block below
    var gb = document.querySelector('.gbar'); d.style.scrollMarginBottom = (gb ? gb.offsetHeight : 0) + 12 + 'px'; d.scrollIntoView({ block: 'nearest', behavior: Glide() });
    // connected to a network, but the video site cannot be reached: say so in place of an empty dark box. A player that answers is
    // never taken away, even when a content blocker stops the check itself
    var f = d.firstChild, alive = false, late = setTimeout(fail, 12000);
    function hear(e) { if (f.contentWindow && e.source === f.contentWindow) { alive = true; clearTimeout(late); removeEventListener('message', hear); } }
    function ask() { try { f.contentWindow.postMessage('{"event":"listening","id":1,"channel":"widget"}', 'https://www.youtube-nocookie.com'); } catch (x) { /* not loaded yet */ } }
    function fail() {
      removeEventListener('message', hear); if (alive || d.firstChild !== f) return;
      d.innerHTML = '<p>' + t('vidDead') + ' <button class="btn sm">' + t('tryAg') + '</button></p>'; d.querySelector('button').onclick = function (e) { e.stopPropagation(); d.innerHTML = was; };
    }
    addEventListener('message', hear); f.addEventListener('load', ask);
    fetch('https://www.youtube-nocookie.com/favicon.ico', { mode: 'no-cors', cache: 'no-store' }).then(function () { clearTimeout(late); }, function () { ask(); clearTimeout(late); late = setTimeout(fail, 3000); });
  });

  // ------------------------------------------------------------------ pages
  function pHome() {
    return load(SHOWN.map(function (i) { return indexOf(i).catch(function () { return { weeks: [], pieces: [] }; }); })).then(function (ixs) {
      var me = P.set.course && App.course(P.set.course), goal = Day.goal().min, sec = Day.secs();
      frame(null, '', (me ? '<div class="card today hi' + (Day.state(Store.day()) === 'full' ? ' full' : '') + '"><h4>' + esc(L(me.name)) + '</h4><h1>' + t(Day.state(Store.day()) === 'full' ? 'dayDone' : Day.on(Store.day()) || sec >= 60 ? 'daily' : 'offDay') + '</h1><div class="meter" role="progressbar" aria-label="' + t('today') + '" aria-valuemin="0" aria-valuemax="' + goal + '" aria-valuenow="' + Math.floor(sec / 60) + '"><i style="width:' + Math.min(100, sec / goal / .6) + '%"></i></div><p class="muted">' + t('today') + Lang.mark(': ') + t('minOf', { a: Math.floor(sec / 60), b: goal }) + '</p>' + Week.bar(P) + '<p class="muted">' + Week.line(P) + '</p><a class="btn primary lg" href="' + href(me.id) + '">' + t(sec ? 'cont' : 'startS') + '</a></div><h2>' + t('courses') + '</h2>' : '<div class="hero hi"><h1>' + t('tagline') + '</h1><p class="muted">' + t('hero') + '</p></div><h2>' + t('choose') + '</h2>') + (LEVELS.soon ? ladders(ixs) : '<div class="grid2">' + SHOWN.map(function (i, k) {
        var n = count(i, ixs[k]);
        return '<a class="card pick" href="' + href(i.id) + '"><span class="pic">' + Art(i.family) + '</span><span><b>' + esc(L(i.name)) + '</b> <span class="lvl">' + esc(L(i.level)) + '</span><span class="muted">' + esc(L(i.sub)) + '</span>' + (n ? '<span class="small">' + n + '</span>' : '<span class="tag">' + t('soon') + '</span>') + '</span></a>';
      }).join('') + '</div>'));
    });
  }
  function count(i, ix) { var ss = sessions(ix); return ss.length ? t('sessionsDone', { a: ss.filter(function (x) { return P.done[key(i, x.w, x.s)]; }).length, b: ss.length }) : ''; }
  // one card per instrument with all its levels: the open ones are links, the others say "Coming soon"
  // a word with a hyphen, like "10-minute", stays on one line
  function whole(x) { return esc(x).replace(/[^\s,.()]+-[^\s,.()]+/g, '<span class="nb">$&</span>'); }
  function ladders(ixs) {
    var fam = SHOWN.map(function (i) { return i.family; }).filter(function (f, k, a) { return a.indexOf(f) === k; });
    return '<div class="grid2 ladders">' + fam.map(function (f) {
      var own = SHOWN.filter(function (i) { return i.family === f; });
      return '<section class="card ladder f-' + f + '"><h3><span class="pic">' + Art(own[0].family) + '</span>' + esc(L(own[0].name)) + '</h3><ol>' + LEVELS.list.map(function (l, k) {
        var i = own.filter(function (x) { return x.level.en === l.en; })[0], name = '<span class="num" aria-hidden="true">' + (k + 1) + '</span><span class="what"><b>' + whole(L(l)) + '</b>';
        return i ? '<li><a href="' + href(i.id) + '">' + name + '<span class="muted">' + whole(L(i.sub)) + '</span><span class="small">' + count(i, ixs[SHOWN.indexOf(i)]) + '</span></span><i class="chev"></i></a></li>'
          : '<li class="shut">' + name + '</span><span class="tag">' + t('comingSoon') + '</span></li>';
      }).join('') + '</ol></section>';
    }).join('') + '</div>';
  }
  function weekDots() { return '<div class="card"><h3>' + Week.line(P) + '</h3>' + Week.bar(P) + Week.dots(P) + App.dotKey() + '<p class="small muted">' + Week.say(P) + '</p></div>'; }
  function due(i) { return Object.keys(P.review).filter(function (k) { return k.indexOf(i.id + '/') === 0 && P.review[k].due <= Store.day(); }).map(function (k) { return k.slice(i.id.length + 1); }); }
  // a course is shown in its parts of a few weeks: only the part where the learner is stands open, the others are one line each
  function phases(ix) { var l = []; ready(ix).forEach(function (w) { var z = l[l.length - 1]; if (!z || z.n !== w.phase.n) l.push(z = { n: w.phase.n, title: w.phase.title, weeks: [] }); z.weeks.push(w); }); return l; }
  function countOf(i, ws) {
    var a = 0, b = 0; ws.forEach(function (w) { w.sessions.forEach(function (x, k) { b++; if (P.done[key(i, w.week, k + 1)]) a++; }); });
    return a ? '<span class="tag' + (a === b ? ' ok' : '') + '" role="img" aria-label="' + t('sessionsDone', { a: a, b: b }) + '">' + (a === b ? Ic('check') + ' ' : '') + a + '/' + b + '</span>' : '';
  }
  function phase(i, f, open, inner, cls, note) {
    var k = i.id + '/' + cls + f.n, a = f.weeks[0].week, b = f.weeks[f.weeks.length - 1].week; if (openPh[k] != null) open = openPh[k];
    return '<details class="phs" data-ph="' + k + '"' + (open ? ' open' : '') + '><summary><span class="grow"><b role="heading" aria-level="2">' + esc(Whole(L(f.title))) + '</b><small class="muted">' + (a === b ? t('week', { n: a }) : t('plWeeks', { a: a, b: b })) + '</small></span>' + (note || '') + '<i class="chev"></i></summary>' + (cls === 'weeks' ? '<div class="weeks">' + inner + '</div>' : inner) + '</details>';
  }
  var openPh = {}; app.addEventListener('toggle', function (e) { var d = e.target; if (d.dataset && d.dataset.ph && !d.dataset.find) openPh[d.dataset.ph] = d.open; }, true);
  function pInst(i) {
    return load([indexOf(i).catch(function () { return { weeks: [], pieces: [] }; })]).then(function (r) { var ix = r[0];
      if (!ix.weeks.length) return frame(i, 'learn', '<div class="hero"><h1>' + esc(L(i.name)) + '</h1></div><div class="card"><p>' + t('soonAll') + '</p></div>');
      var n = nextOf(i, ix), ss = sessions(ix), started = ss.some(function (x) { return P.done[key(i, x.w, x.s)]; }), title = {}; ix.pieces.forEach(function (p) { title[p.id] = p; });
      var last = ss.filter(function (x) { return P.done[key(i, x.w, x.s)]; }).pop(), lastEx = last && (last.d.exercises.slice(-1)[0]);
      var rv = due(i).filter(function (id) { return title[id]; }), quick = rv[0] || lastEx || (ss.filter(function (x) { return x.d.exercises.length; })[0] || { d: { exercises: [] } }).d.exercises[0];
      var h = '<h1 class="sr">' + t('learn') + '</h1><div class="grid2 top"><div class="card next">' + (n ? '<h4>' + t('next') + '</h4><h2>' + esc(Whole(L(n.d.title))) + '</h2><p class="muted">' + t('week', { n: n.w }) + '\u00a0· ' + t('session', { n: n.s }) + '\u00a0· ' + t('min', { n: n.d.minutes }) + '</p><a class="btn primary lg" href="' + href(i.id, 'week', n.w, n.s) + '">' + t(started ? 'cont' : 'startS') + '</a>' : '<p>' + t('alldone') + '</p><a class="btn primary" href="' + href(i.id, 'pieces') + '">' + t('pieces') + '</a>') +
        (quick && started ? '<div class="quick"><b>' + t('short') + '</b> ' + t('shortText') + ' <a href="' + href(i.id, 'play', quick) + '">' + t('shortBtn') + Lang.mark(': ') + esc(Whole(L(title[quick].title))) + '</a></div>' : '') + '</div>' + weekDots() + '</div>';
      if (rv.length) h += '<div class="card"><h3>' + t('review') + '</h3><div class="chips">' + rv.map(function (id) { return '<a class="chip" href="' + href(i.id, 'play', id) + '">' + esc(Whole(L(title[id].title))) + '</a>'; }).join('') + '</div><p class="small muted">' + t('reviewText') + '</p></div>';
      h += '<a class="card pick planl" href="' + href(i.id, 'plan') + '"><span class="pic">' + Ic('cal') + '</span><span><b>' + t('plYear') + '</b><span class="muted">' + t('plYearN', { n: n ? n.w : ready(ix).length }) + '</span></span></a><p class="small muted">' + t('weekNote') + '</p>';
      phases(ix).forEach(function (f) { var here = f.weeks.some(function (w) { return n && w.week === n.w; }); h += phase(i, f, here || !n && f.n === 1, f.weeks.map(function (w) {
        var c = w.sessions.filter(function (s, k) { return P.done[key(i, w.week, k + 1)]; }).length;
        var inner = '<span class="wk">' + t('week', { n: w.week }) + '</span><b>' + esc(Whole(L(w.title))) + '</b><span class="muted small">' + esc(L(w.goal)) + '</span>' + ('<span class="pips" aria-label="' + t('sessionsDone', { a: c, b: w.sessions.length }) + '">' + w.sessions.map(function (s, k) { return '<i' + (P.done[key(i, w.week, k + 1)] ? ' class="on"' : '') + '></i>'; }).join('') + '</span>');
        return '<a class="card wkc" href="' + href(i.id, 'week', w.week) + '">' + inner + '</a>';
      }).join(''), 'weeks', countOf(i, f.weeks)); });
      frame(i, 'learn', h);
    });
  }
  function pWeek(i, n) {
    return load([week(i, n), indexOf(i)]).then(function (r) { var w = r[0], ix = r[1];
      var h = '<a class="back" href="' + href(i.id, 'lessons') + '">' + Ic('left') + ' ' + t('learn') + '</a><div class="hero"><h4>' + t('week', { n: n }) + '</h4><h1>' + esc(Whole(L(w.title))) + '</h1><p>' + md(w.goal) + '</p></div>';
      if ((w.before || []).length) h += '<div class="card"><h3>' + t('before') + '</h3>' + list(w.before) + '</div>';
      h += '<div class="weeks">' + w.sessions.map(function (s, k) { var d = P.done[key(i, n, k + 1)]; return '<a class="card wkc" href="' + href(i.id, 'week', n, k + 1) + '"><span class="wk">' + t('session', { n: k + 1 }) + '\u00a0· ' + t('min', { n: s.minutes }) + (d ? ' <span class="tag ok">' + Ic('check') + ' ' + t('done') + '</span>' : '') + '</span><b>' + esc(Whole(L(s.title))) + '</b><span class="muted small">' + esc(L(s.doneWhen)) + '</span></a>'; }).join('') + '</div>';
      if ((w.words || []).length) h += '<div class="card"><h3>' + t('words') + '</h3><dl>' + w.words.map(function (x) { return '<dt>' + md(x.term) + '</dt><dd>' + md(x.meaning) + '</dd>'; }).join('') + '</dl></div>';
      if ((w.trouble || []).length) h += '<div class="card"><h3>' + t('trouble') + '</h3><dl>' + w.trouble.map(function (x) { return '<dt>' + md(x.problem) + '</dt><dd>' + md(x.fix) + '</dd>'; }).join('') + '</dl></div>';
      if ((w.checklist || []).length) h += '<div class="card"><h3>' + t('check') + '</h3>' + w.checklist.map(function (x, k) { var id = i.id + '/' + n + '/' + k; return '<label class="chk"><input type="checkbox" data-c="' + id + '"' + ((P.checks[id] || {}).on ? ' checked' : '') + '><span>' + md(x) + '</span></label>'; }).join('') + '<p class="small muted">' + t('checkNote') + '</p></div>';
      var ws = ready(ix), at = ws.findIndex(function (x) { return x.week === n; }), wb = ws[at - 1], wf = ws[at + 1]; function wkBtn(x) { return x ? '<a class="btn" href="' + href(i.id, 'week', x.week) + '">' + (x === wb ? Ic('left') + ' ' : '') + t('week', { n: x.week }) + (x === wf ? ' ' + Ic('right') : '') + '</a>' : '<span></span>'; }
      h += '<div class="row between">' + wkBtn(wb) + wkBtn(wf) + '</div>';
      frame(i, 'learn', h);
      app.querySelectorAll('[data-c]').forEach(function (c) { c.onchange = function () { P.checks[c.dataset.c] = { on: c.checked, t: Date.now() }; Store.progress(); }; });
    });
  }
  function clock(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

  function pSession(i, n, k) {
    return load([week(i, n), pieces(i), indexOf(i), get('content/videos.json').catch(function () { return {}; })]).then(function (r) {
      var firstIn = r[3][i.id] || {}, seenV = function (v) { return firstIn[(v.youtube || v.url) + '@' + (+v.start || 0)] < n; };
      var w = r[0], ex = r[1], s = w.sessions[k - 1]; if (!s) return pMissing();
      var used = {}, all = sessions(r[2]), at = all.findIndex(function (x) { return x.w === n && x.s === k; }), nx = all[at + 1], pv = all[at - 1];
      var h = '<a class="back" href="' + href(i.id, 'week', n) + '">' + Ic('left') + ' ' + t('week', { n: n }) + '</a><div class="hero"><h4>' + t('session', { n: k }) + '\u00a0· ' + t('min', { n: s.minutes }) + '</h4><h1>' + esc(Whole(L(s.title))) + '</h1></div>', new1 = n === 1 && k === 1, dl = function (l, a, b) { return '<dl>' + l.map(function (x) { return '<dt>' + md(x[a]) + '</dt><dd>' + md(x[b]) + '</dd>'; }).join('') + '</dl>'; };
      // a first lesson begins with a note to play. The first lesson names the things to have ready in one line before the blocks; the words and the help come after them
      if (new1 && !P.done[key(i, n, k)]) h += First.html(i);
      var need = new1 ? (w.before || []).map(function (x) { return (/^\*\*(.+?)\*\*/.exec(L(x)) || ['', ''])[1].replace(/[:：]\s*$/, ''); }).filter(Boolean).slice(0, 4) : []; if (need.length < 3) need = [];
      var lists = !need.length ? '' : '<details class="card wkh"><summary><b>' + t('before') + '</b><small class="muted">' + esc(need.join('\u00a0· ')) + '</small></summary>' + list(w.before) + '</details>', ready = lists; lists = '';
      var hlp = (!need.length && (w.before || []).length ? '<h3>' + t('before') + '</h3>' + list(w.before) : '') + ((w.words || []).length ? '<h3>' + t('words') + '</h3>' + dl(w.words, 'term', 'meaning') : '') + ((w.trouble || []).length ? '<h3>' + t('trouble') + '</h3>' + dl(w.trouble, 'problem', 'fix') : ''); if (hlp) lists += '<details class="card wkh"><summary><b>' + t('wkHelp') + '</b><small class="muted">' + t('wkHelpN') + '</small></summary>' + hlp + '</details>';
      if ((s.watch || []).length) h += '<section><h2>' + t('watch') + '</h2><div class="vids">' + s.watch.map(vidHtml).join('') + '</div>' + (s.watch.some(function (v) { return v.youtube; }) ? '<p class="small muted">' + t('ytNote') + '</p>' : '') + '</section>';
      var ck = function (q) { return key(i, n, k) + '/b' + q; }, tick = function (q) { return !!(P.checks[ck(q)] || {}).on; }, star = function (q) { return tick(q) && !P.checks[ck(q)].self; }, extra = {}, short = Day.goal().min;
      // a step that speaks of bars but has no music of its own can open the sheet it means: the one of this session, or of the same piece when the bars are not in it
      function sheetOf(q) {
        var x = s.steps[q], txt = [x.title.en, x.text.en].concat((x.bullets || []).map(function (b) { return b.en; })).join(' '); if (x.exercise || /^(Your own favorites|Keep an earlier piece alive)$/.test(x.title.en) || !/\bbars? \d|hands together|the piece\b|whole piece/i.test(txt)) return null;
        var real = function (e) { return e && !/^(technique|sight-reading)$/.test(e.kind); }, mine = null, z; for (z = q - 1; z >= 0 && !mine; z--) if (real(ex[s.steps[z].exercise])) mine = ex[s.steps[z].exercise]; for (z = q + 1; z < s.steps.length && !mine; z++) if (real(ex[s.steps[z].exercise])) mine = ex[s.steps[z].exercise];
        if (!mine) mine = (s.exercises || []).map(function (id) { return ex[id]; }).filter(real)[0]; if (!mine) return null;
        var nums = (txt.match(/\bbars? \d[\d, ]*(?:(?:and|to) \d+)?/gi) || []).join(' ').match(/\d+/g) || [], span = function (e) { var b = e.libraryBars; return b ? [+(b.from || b[0]), +(b.to || b[1])] : [e.firstBar || 1, (e.firstBar || 1) + e.bars - 1]; }, same = function (e) { return mine.libraryId ? e.libraryId === mine.libraryId : L(e.title).split(',')[0] === L(mine.title).split(',')[0]; }, has = function (e) { var b = span(e); return nums.every(function (v) { return +v >= b[0] && +v <= b[1]; }); };
        if (has(mine)) return mine; return Object.keys(ex).map(function (id) { return ex[id]; }).filter(function (e) { return real(e) && same(e) && has(e); }).sort(function (a, b) { return Math.abs(a.week - n) - Math.abs(b.week - n) || a.bars - b.bars; })[0] || mine;
      }
      h += ready + '<section><div class="row between nomt"><h2>' + t('blocks') + '</h2><div class="stars big" id="bs"></div></div><p class="small muted">' + t('blocksNote') + '</p><div class="row nomt">' + MicPick.button('sm') + (i.view === 'keyboard' ? Midi.button('sm') : '') + '</div>' + (short && s.minutes > 1.4 * short ? '<p class="small">' + t('sesLong', { a: s.minutes, b: short, c: Math.ceil(s.minutes / short) }) + '</p>' : '') + '<ol class="steps">' + s.steps.map(function (x, q) {
        return '<li class="card step" data-q="' + q + '"><button class="step-h" aria-expanded="false"><span class="num"></span><h3>' + esc(Whole(L(x.title))) + '</h3><span class="tag">' + t('min', { n: x.minutes }) + '</span><span class="chev" aria-hidden="true"></span></button><div class="body" hidden><p>' + md(x.text) + '</p>' + ((x.bullets || []).length ? list(x.bullets) : '') + (i.strings && /^(Tune|Tune and sit|Tune strings 6 to 1|Check all six again)$/.test(x.title.en) ? '<div class="card tuner tnb" data-tn></div>' : '') + (x.videos && x.videos.length ? vids(x.videos, seenV) : '') + (x.figure ? [].concat(x.figure).map(figure).join('') : '') + (x.audio ? '<p class="small muted">' + t('listen') + '</p><audio controls preload="none" src="content/' + i.id + '/' + esc(x.audio) + '"></audio>' : '') + (x.exercise ? '<div class="ex" data-e="' + esc(x.exercise) + '"></div>' : '') + (sheetOf(q) ? '<details class="more shw" data-sh="' + esc(sheetOf(q).id) + '"><summary>' + t('showSh', { n: esc(L(sheetOf(q).title)) }) + '</summary><div></div></details>' : '') + (/^(Your own favorites|Keep an earlier piece alive)$/.test(x.title.en) ? '<h4>' + t('ownT') + '</h4><div data-fav></div>' : '') + '<div class="row blockb"></div></div></li>';
      }).join('') + '</ol></section>' + lists;
      h += '<div class="card donew"><h3>' + t('doneWhen') + '</h3><p>' + md(s.doneWhen) + '</p><button class="btn" id="fin">' + t(P.done[key(i, n, k)] ? 'again' : 'markDone') + '</button></div><div class="row between">' + (pv ? '<a class="btn" href="' + href(i.id, 'week', pv.w, pv.s) + '">' + Ic('left') + ' ' + t('prev') + '</a>' : '<span></span>') + (nx ? '<a class="btn" href="' + href(i.id, 'week', nx.w, nx.s) + '">' + t('nextSession') + ' ' + Ic('right') + '</a>' : '') + '</div><div id="bar" class="gbar" hidden></div>';
      frame(i, 'learn', h);
      if ($('.first')) cleanup.push(First.mount($('.first'), i, function () { li[0].scrollIntoView({ block: 'start', behavior: Glide() }); }));
      s.steps.forEach(function (x) { if (x.exercise) used[x.exercise] = 1; }); [].forEach.call(app.querySelectorAll('[data-fav]'), function (b) { App.own.picks(b, i); });
      (s.exercises || []).forEach(function (id) { if (!used[id] && ex[id]) { var d = document.createElement('div'); d.className = 'card'; d.innerHTML = '<div></div>'; extra[id] = d; $('.donew').before(d); mount(d.firstChild, ex[id], i); } });

      // one block at a time: the next one is open, the rest are only titles. Each has its own clock and tick, kept if you leave and come back
      var g = null, bar = $('#bar'), li = [].slice.call(app.querySelectorAll('.step'));
      function nextBlock() { for (var q = 0; q < s.steps.length; q++) if (!tick(q)) return q; return -1; }
      function open(q, on) {
        var b = li[q].querySelector('.body'); b.hidden = !on; li[q].querySelector('.step-h').setAttribute('aria-expanded', on);
        var d = b.querySelector('.ex'), e = d && ex[d.dataset.e], tb = b.querySelector('[data-tn]'); if (on && tb && !tb.dataset.up) { tb.dataset.up = 1; tunerBox(tb, i); } if (on && e && !d.dataset.up) { d.dataset.up = 1; return mount(d, e, i); }
      }
      app.querySelectorAll('[data-sh]').forEach(function (d) { d.ontoggle = function () { if (d.open && !d.dataset.up) { d.dataset.up = 1; mount(d.lastChild, ex[d.dataset.sh], i); } }; });
      function draw() {
        var nb = nextBlock();
        $('#bs').style.display = P.done[key(i, n, k)] && !s.steps.some(function (x, q) { return star(q); }) ? 'none' : ''; // finished without stars: no row of empty ones
        $('#bs').innerHTML = s.steps.map(function (x, q) { return '<i' + (star(q) ? ' class="on"' : '') + '>★</i>'; }).join('') + '<span class="sr">' + t('blocksDone', { a: s.steps.filter(function (x, q) { return tick(q); }).length, b: s.steps.length }) + '</span>';
        li.forEach(function (e, q) {
          var run = g && g.q === q, row = e.querySelector('.blockb'); e.classList.toggle('past', tick(q)); e.classList.toggle('now', q === (g ? g.q : nb)); e.querySelector('.num').textContent = tick(q) ? '✓' : q + 1;
          row.innerHTML = run ? '' : '<button class="btn primary lg" data-go>' + Ic('play') + ' ' + t(tick(q) ? 'blockAgain' : clock0(q) > 15 ? 'blockCont' : 'blockStart', { n: s.steps[q].minutes }) + '</button>' + (tick(q) ? '' : '<button class="btn ghost" data-ok>' + t('blockTick') + '</button>');
          if (!run) row.querySelector('[data-go]').onclick = function () { go(q); }; if (row.querySelector('[data-ok]')) row.querySelector('[data-ok]').onclick = function () { ok(q, true); };
        });
      }
      // the floating Stop button and messages stand above this bar, however tall it is
      function room() { if (bar.offsetHeight) document.documentElement.style.setProperty('--gb', bar.offsetHeight + 'px'); }
      addEventListener('resize', room); cleanup.push(function () { removeEventListener('resize', room); });
      function paint() {
        bar.hidden = !g; document.body.classList.toggle('guiding', !!g); if (!g) return;
        var x = s.steps[g.q], full = x.minutes * 60, left = full - g.t;
        bar.innerHTML = '<div class="gfill" style="width:' + Math.min(100, g.t / full * 100) + '%"></div><div class="gin"><span class="grow"><b>' + esc(Whole(L(x.title))) + '</b><small>' + (left > 0 ? clock(left) : t('timeup')) + '</small></span></div>';
        var p = document.createElement('button'), nxt = document.createElement('button'); p.className = 'btn'; p.textContent = t(g.on ? 'pause' : 'resume'); nxt.className = 'btn primary'; nxt.setAttribute('aria-label', t('blockDone')); nxt.innerHTML = Ic('check') + ' <span class="longw">' + t('blockDone') + '</span><span class="shortw">' + t('done') + '</span>';
        p.onclick = function () { g.on = !g.on; Clock.set(g.on); paint(); }; nxt.onclick = function () { ok(g.q); }; bar.lastChild.append(p, nxt); room();
      }
      // the clock of a block starts with its button, or by itself when something in the block is played or recorded; then the page stays where it is
      // the clock of a block that was left half done; one from before a new beginning is gone
      function clock0(q) { var x = S.guide; return x && x.key === ck(q) && !Store.past(S.who, x.at || 1) ? x.t : 0; }
      function begin(q, more) { g = { q: q, t: clock0(q) + (more || 0), on: true }; g.rang = g.t >= s.steps[q].minutes * 60; Clock.set(true); Clock.hint(li[q].querySelector('.body')); draw(); paint(); }
      function go(q) {
        stopSound(); Music.audio(); var was = !li[q].querySelector('.body').hidden, y = li[q].getBoundingClientRect().top; begin(q); li.forEach(function (e, z) { open(z, z === q); });
        if (was) { scrollBy(0, li[q].getBoundingClientRect().top - y); var it = li[q].querySelector('.body .px, .body .tnb') || li[q], at = it.getBoundingClientRect().top; if (y > innerHeight * .6) li[q].scrollIntoView({ block: 'start', behavior: Glide() }); else if (y < 40 && (at < 40 || at > innerHeight * .6)) it.scrollIntoView({ block: 'start', behavior: Glide() }); } else li[q].scrollIntoView({ block: 'start', behavior: Glide() });
      }
      li.forEach(function (e, q) { e.addEventListener('click', function (v) { if (v.target.closest('.play,.recb,.own,.pianob,[data-do],[data-tmic],.yt button') && !tick(q) && !(g && g.q === q)) begin(q); }); });
      // a star stands for practice: some real time in the block, or a recording of its piece today
      function earned(q) { var x = s.steps[q], sec = g && g.q === q ? g.t : clock0(q); return sec >= Math.min(60, x.minutes * 15) || !!x.exercise && Day.has(i.id + '/' + x.exercise); }
      function ok(q, self) {
        if (!self && !earned(q)) { self = true; Told(t('noStar')); } stopSound(); P.checks[ck(q)] = self ? { on: true, self: 1, t: Date.now() } : { on: true, t: Date.now() }; if (S.guide && S.guide.key === ck(q)) delete S.guide; g = null; Clock.set(false); Store.progress(); Store.settings(); paint(); draw(); Music.chime();
        var nb = nextBlock(); if (nb < 0) return finish();
        li.forEach(function (e, z) { open(z, z === nb); }); li[nb].scrollIntoView({ block: 'start', behavior: Glide() });
      }
      li.forEach(function (e, q) { e.querySelector('.step-h').onclick = function () { open(q, e.querySelector('.body').hidden); }; });
      draw(); var came = back1 && spot1 && spot1.key === key(i, n, k) ? spot1 : null; spot1 = null;
      // back from the big view: the same blocks are open, the page stands where it was, and the clock of the block goes on
      if (came) {
        var up = came.open.map(function (q) { return open(q, true); }), stay = function () { if (li[came.q]) scrollTo(0, scrollY + li[came.q].getBoundingClientRect().top - came.top); }, t0 = Date.now(); if (came.g != null && !tick(came.g)) begin(came.g, Math.max(0, Day.secs() - came.sec));
        setTimeout(stay, 0); Promise.all(up).then(function () { if (App.moved < t0) { stay(); setTimeout(function () { if (App.moved < t0) stay(); }, 400); } });
      } else if (nextBlock() >= 0) open(nextBlock(), true);
      cleanup.push(function () { var o = li.map(function (e, q) { return e.isConnected && !e.querySelector('.body').hidden ? q : -1; }).filter(function (q) { return q >= 0; }), q = o.filter(function (z) { return li[z].getBoundingClientRect().bottom > 60; })[0]; spot1 = q == null ? null : { key: key(i, n, k), open: o, q: q, top: li[q].getBoundingClientRect().top, g: g && g.on ? g.q : null, sec: Day.secs() }; });
      var iv = setInterval(function () {
        if (!g || !g.on) return;
        if (!Clock.on) { g.on = false; paint(); return; } if (document.hidden) return;
        g.t++; S.guide = { key: ck(g.q), t: g.t, at: Date.now() }; if (g.t % 5 === 0) Store.settings(); var full = s.steps[g.q].minutes * 60;
        if (g.t >= full && !g.rang) { g.rang = true; if (!isPractising()) Music.chime(); }
        // refresh only the clock, so buttons keep focus
        var left = full - g.t; bar.querySelector('small').textContent = left > 0 ? clock(left) : t('timeup'); bar.querySelector('.gfill').style.width = Math.min(100, g.t / full * 100) + '%';
      }, 1000);
      cleanup.push(function () { clearInterval(iv); document.body.classList.remove('guiding'); });
      if (!Object.keys(used).length && !(s.exercises || []).length) { var fr = document.createElement('div'); fr.className = 'card'; $('.donew').before(fr); fr.innerHTML = '<h3>' + t('freeRec') + '</h3><p class="small muted">' + t('freeRecN') + '</p><div></div>'; App.own.recorder(fr.lastChild, i, 'free-' + n + '-' + k, L(s.title)); }
      // the piece to record in this session: the last step that has one
      var toRec = s.steps.filter(function (x) { return x.exercise; }).map(function (x) { return x.exercise; }).pop() || (s.exercises || []).slice(-1)[0];
      function finish(skip) {
        if (toRec && !Day.has(i.id + '/' + toRec) && !skip) {
          stopSound(); g = null; paint(); draw(); Clock.set(false);
          dialog('<h2>' + t('oneLeft') + '</h2><p>' + t('oneLeftText', { n: esc(Whole(L(ex[toRec].title))) }) + '</p><div class="row center"><button class="btn primary" data-r>' + Ic('rec') + ' ' + t('goRecord') + '</button>' + MicPick.button('x') + '</div><div class="row center"><button class="btn ghost" data-n>' + t('noRecFin') + '</button></div><p class="small muted">' + t('noRecFinN') + '</p>');
          modal.querySelector('[data-r]').onclick = function () { modal.innerHTML = ''; var box = extra[toRec]; for (var z = li.length - 1; z >= 0 && !box; z--) if (s.steps[z].exercise === toRec) { open(z, true); box = li[z]; } if (!box) return;
            // the sheet may still be loading: go to its record button as soon as it is there
            var n0 = 0, w0 = setInterval(function () { var b = box.querySelector('.recb'); if (!b && ++n0 < 40) return; clearInterval(w0); (b || box).scrollIntoView({ block: b ? 'center' : 'start', behavior: Glide() }); if (b) { b.focus({ preventScroll: true }); b.classList.add('pulse'); setTimeout(function () { b.classList.remove('pulse'); }, 4000); } }, 100); };
          modal.querySelector('[data-n]').onclick = function () { modal.innerHTML = ''; finish(true); };
          return;
        }
        if (!toRec) Day.mark('norec'); s.steps.forEach(function (x, q) { if (!tick(q)) P.checks[ck(q)] = { on: true, self: 1, t: Date.now() }; }); g = null; Clock.set(false); draw();
        stopSound(); paint();
        P.done[key(i, n, k)] = { d: Store.day(), t: Date.now() }; Store.progress();
        // repeat, go on with a review, or simply go on: from today's grade of the piece that was recorded
        var pick = (s.exercises || []).slice(-1)[0], gr = toRec && P.grades[i.id + '/' + toRec], sc = gr && Store.day(new Date(gr.t)) === Store.day() ? Math.max.apply(null, gr.h.filter(function (x) { return Store.day(new Date(x[0])) === Store.day(); }).map(function (x) { return x[1]; }).concat(0)) : null, name = toRec && ex[toRec] ? esc(Whole(L(ex[toRec].title))) : '';
        if (sc != null && sc < 85) P.review[i.id + '/' + toRec] = { due: Store.addDays(sc < 75 ? 1 : 3), days: sc < 75 ? 1 : 3, t: Date.now() };
        var adv = sc == null ? '' : '<p>' + t(sc < 60 ? 'aRepeat' : sc < 85 ? 'aReview' : 'aOn', { n: name, s: sc }) + '</p>' + (sc < 60 ? '<div class="row center"><button class="btn" data-rep>' + Ic('redo') + ' ' + t('aRepeatB') + '</button></div>' : '');
        dialog('<h2>' + t(s.steps.some(function (x, q) { return star(q); }) ? 'well' : 'wellSelf') + '\u00a0' + Ic('check') + '</h2>' + (s.steps.some(function (x, q) { return star(q); }) ? '<div class="stars big">' + $('#bs').innerHTML + '</div>' : '') + adv + (sc == null && pick ? '<p>' + t('feelQ') + '</p><div class="row center feel"><button class="btn" data-d="1">' + t('hard') + '</button><button class="btn" data-d="3">' + t('ok') + '</button><button class="btn" data-d="7">' + t('easy') + '</button></div><p class="small muted">' + t('feelNote') + '</p>' : '') + '<div class="row center"><a class="btn primary" href="' + href(i.id) + '">' + t('daily') + '</a>' + (nx ? '<a class="btn" href="' + href(i.id, 'week', nx.w, nx.s) + '">' + t('nextSession') + '</a>' : '') + '</div>');
        modal.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { var d = +b.dataset.d; P.review[i.id + '/' + pick] = { due: Store.addDays(d), days: d, t: Date.now() }; Store.progress(); modal.querySelectorAll('[data-d]').forEach(function (z) { z.classList.toggle('primary', z === b); }); }; });
        if (modal.querySelector('[data-rep]')) modal.querySelector('[data-rep]').onclick = function () { P.focus[i.id] = { w: n, s: k, t: Date.now() }; Store.progress(); this.classList.add('primary'); this.textContent = '✓ ' + t('aRepeatOk'); };
        $('#fin').textContent = t('again');
      }
      $('#fin').onclick = function () { finish(); };
    });
  }
  window.dialog = dialog;
  function dialog(html) { modal.innerHTML = '<div class="veil"><div class="dlg" role="dialog" aria-modal="true" tabindex="-1">' + html + (/data-x\b/.test(html) ? '' : '<button class="dclose" aria-label="' + t('close') + '">' + Ic('close') + '</button>') + '</div></div>'; modal.querySelector('.dlg').focus(); if (modal.querySelector('.dclose')) modal.querySelector('.dclose').onclick = function () { modal.innerHTML = ''; }; modal.firstChild.onclick = function (e) { if (e.target === modal.firstChild || (e.target.closest && e.target.closest('a:not(.stay)'))) modal.innerHTML = ''; }; }
  addEventListener('keydown', function (e) { if (e.key === 'Escape') modal.innerHTML = ''; });
  // while a dialog is open, the page behind it is out of reach; afterwards the keyboard is back where it was
  var open1 = null, was1 = null; ['focusin', 'click'].forEach(function (n) { addEventListener(n, function (e) { var b = e.target.closest && e.target.closest('a[href],button,input,select,summary'); if (b && app.contains(b)) was1 = b; }, true); });
  new MutationObserver(function () {
    var d = modal.querySelector('.dlg'), h = d && d.querySelector('h2'); if (h) { h.id = 'dlgt'; d.setAttribute('aria-labelledby', 'dlgt'); } if (!!d === !!open1) return; app.inert = !!d;
    if (!d && open1.isConnected && document.activeElement === document.body) open1.focus({ preventScroll: true }); open1 = d ? was1 || app : null;
  }).observe(modal, { childList: true });

  function pPieces(i) {
    return load([indexOf(i), sheets(i), App.own.mine(i).catch(function () { return []; })]).then(function (r) {
      var ix = r[0], lib = r[1], own = r[2].length, by = {}, lv = {}; ix.pieces.forEach(function (p) { (by[p.week] = by[p.week] || []).push(p); });
      lib.forEach(function (p) { (lv[p.level] = lv[p.level] || []).push(p); });
      function best(id) { var g = P.grades[i.id + '/' + id]; return g ? '<span class="tag' + (g.best >= 75 ? ' ok' : '') + '">' + g.best + '/100</span>' : ''; }
      function libHtml() {
        var a = i.sheets[0], b = i.sheets[1], one = function (n) { return '<h3 class="phase lv' + n + '">' + t('lv' + n) + '</h3><div class="plist">' + lv[n].map(function (p) { return '<a class="card" href="' + href(i.id, 'play', p.id) + '"><b>' + esc(Whole(L(p.title))) + '</b><span class="muted small">' + esc(Whole(Lang.name(p.composer))) + '</span>' + best(p.id) + '</a>'; }).join('') + '</div>'; };
        var ks = Object.keys(lv).map(Number), mine = ks.filter(function (n) { return n >= a && n <= b; }), rest = ks.filter(function (n) { return n < a || n > b; });
        return mine.map(one).join('') + (rest.length ? '<details class="more"' + (openMore[i.id] ? ' open' : '') + '><summary>' + t(rest.every(function (n) { return n > b; }) ? 'hardSheets' : rest.every(function (n) { return n < a; }) ? 'easySheets' : 'otherSheets') + '</summary>' + rest.map(one).join('') + '</details>' : '');
      }
      var nx = nextOf(i, ix), now = nx ? nx.w : 0, card1 = function (p) { return '<a class="card" href="' + href(i.id, 'play', p.id) + '"><b>' + esc(Whole(L(p.title))) + '</b><span class="muted small">' + p.bars + ' ' + t('bars').toLowerCase() + '\u00a0· ' + p.bpm + ' bpm</span>' + best(p.id) + '</a>'; }, ps = (by[now] || []).filter(function (p) { return !/^(technique|sight-reading)$/.test(p.kind); }), wk = ps.length ? '<h3 class="phase" data-now>' + t('nowSh', { n: now }) + '</h3><div class="plist" data-now>' + ps.map(card1).join('') + '</div>' : '';
      frame(i, 'pieces', '<div class="hero"><h1>' + t('pieces') + '</h1><p class="muted">' + t('piecesNote') + '</p><input type="search" id="fp" class="find" placeholder="' + t('findP') + '" aria-label="' + t('findP') + '" autocomplete="off" autocapitalize="none" spellcheck="false"></div><p class="muted" id="fno" role="status" hidden>' + t('findNo') + '</p>' + (own ? '' : wk) + '<section id="own"></section>' + (own ? wk : '') + (lib.length ? '<h2 class="phase">' + t('libT') + '</h2>' + (i.strings ? '<p class="small muted" data-now>' + t('libWhen') + '</p>' : '') : '') + (lib.lost ? '<h2 class="phase">' + t('libT') + '</h2><p class="muted" data-now>' + t('libOff') + '</p>' : '') + libHtml() + (ix.pieces.length ? '<h2 class="phase">' + t('exLessons') + '</h2>' : '') + phases(ix).map(function (f) { var ws = f.weeks.filter(function (w) { return by[w.week]; }); return ws.length ? phase(i, f, false, ws.map(function (w) { return '<h3 class="phase">' + t('week', { n: w.week }) + '</h3><div class="plist">' + by[w.week].map(card1).join('') + '</div>'; }).join(''), 'plists') : ''; }).join('')); App.own.block($('#own'), i);
      var more = $('.more'), f = $('#fp'); if (more) more.ontoggle = function () { if (!f.value) openMore[i.id] = more.open; };
      // finds without accents too: "fur elise", "ngay tho"
      function flat(x) { return x.normalize('NFD').replace(/[\u0300-\u036f\u200b]/g, '').replace(/\s+/g, ' ').replace(/đ/gi, 'd').toLowerCase(); }
      f.oninput = function () {
        var q = flat(f.value.trim()), n = 0; app.querySelectorAll('.plist:not([data-now])').forEach(function (l) { var on = 0; [].forEach.call(l.children, function (c) { var ok = flat(c.textContent).indexOf(q) >= 0; c.hidden = !ok; if (ok) on++; }); n += on; l.hidden = !on; if (l.previousElementSibling) l.previousElementSibling.hidden = !on; });
        $('#own').classList.toggle('seek', !!q); app.querySelectorAll('h2.phase,[data-now]').forEach(function (h) { h.hidden = !!q; }); if (more) { more.open = q ? true : !!openMore[i.id]; more.hidden = !!q && !more.querySelector('.plist:not([hidden])'); }
        // the parts with a hit open while something is searched, and go back to how they were
        app.querySelectorAll('[data-ph]').forEach(function (d) { if (q) { d.dataset.find = 1; d.open = !!d.querySelector('.plist:not([hidden])'); d.hidden = !d.open; } else if (d.dataset.find) { d.hidden = false; d.open = !!openPh[d.dataset.ph]; setTimeout(function () { delete d.dataset.find; }, 50); } }); $('#fno').hidden = !q || n > 0;
      };
    });
  }
  var openMore = {};
  function pPlay(i, id, fx) {
    if (/^mine-/.test(id)) return App.own.play(i, id);
    var lost = false; return load([pieces(i).catch(function () { lost = true; return {}; }), sheets(i)]).then(function (r) {
      var m = r[0]; r[1].forEach(function (x) { m[x.id] = x; });
      if (!m[id]) { if (lost || r[1].lost) throw new Error('not loaded: ' + id); return pMissing(); }
      frame(i, 'pieces', '<div id="stand"></div>', 'stand');
      var p; mount($('#stand'), m[id], i, { big: true, by: m[id].composer && Lang.name(m[id].composer), fix: fx && P.focus[i.id + '/' + id] }).then(function (x) { p = x; }); var onKey = function (e) { if (e.code === 'Space' && !/^(INPUT|SELECT|BUTTON|A|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); if (p) p.play(); } };
      addEventListener('keydown', onKey); cleanup.push(function () { removeEventListener('keydown', onKey); });
      var rk = i.id + '/' + id; if (P.review[rk] && P.review[rk].due <= Store.day()) { var dd = Math.min(30, P.review[rk].days * 2); P.review[rk] = { due: Store.addDays(dd), days: dd, t: Date.now() }; Store.progress(); }
    });
  }

  // ------------------------------------------------------------------ tools
  function pTools(i) {
    frame(i, 'tools', '<div class="hero"><h1>' + t('tools') + '</h1></div><div class="weeks">' + (i.strings ? [['tuner', 'tuner', 'tunerSub', 'tuner']] : []).concat([['metronome', 'metro', 'metroSub', 'metro'], ['notes', 'notes', 'notesSub', 'reading']]).map(function (x) { return '<a class="card wkc" href="' + href(i.id, 'tools', x[0]) + '"><span class="pic">' + Ic(x[3]) + '</span><span class="what"><b>' + t(x[1]) + '</b><span class="muted">' + t(x[2]) + '</span></span></a>'; }).join('') + '</div>');
  }
  function pTuner(i) {
    if (!i.strings) return pMissing();
    frame(i, 'tools', '<a class="back" href="' + href(i.id, 'tools') + '">' + Ic('left') + ' ' + t('tools') + '</a><h1>' + t('tuner') + '</h1><div class="card tuner"></div>'); tunerBox($('.tuner'), i);
  }
  function tunerBox(host, i) {
    var N = i.strings.length, fix = null, hist = [], quiet = 0, heard1 = false, since = 0, tuned = {}, was = [0, 0], $ = function (q) { return host.querySelector(q); };
    host.innerHTML = '<div class="tn">–</div><div class="gauge"><i class="mid"></i><i class="needle"></i></div><div class="gends small muted"><span>' + t('tnLow') + '</span><span>' + t('tnHigh') + '</span></div><p class="tmsg" role="status">' + t('tnStart') + '</p><div class="level" hidden><i></i></div><button class="btn primary lg" data-tmic>' + t('micOn') + '</button><div class="strs">' + i.strings.map(function (m, k) { return '<button class="btn" aria-pressed="false" data-m="' + m + '"><b>' + noteShort(Music.nameOf(m)) + '</b><small>' + t('string', { n: N - k }) + '</small></button>'; }).join('') + '</div><p class="small muted">' + t('auto') + Lang.mark(' ') + t('micNote') + '</p>';
    var tn = $('.tn'), nd = $('.needle'), msg = $('.tmsg'), mb = $('[data-tmic]'), lev = $('.level');
    function idle() { return all() ? t('tnAll', { n: N }) + ' ✓' : fix != null ? t('tnOne', { n: noteShort(Music.nameOf(fix)), k: N - i.strings.indexOf(fix) }) : t('pluck'); }
    var mic = new Music.Mic(function (hz, rms) {
      lev.firstChild.style.width = Math.min(100, Math.sqrt(rms || 0) * 220) + '%';
      if (!hz) { if (++quiet > 20) hist = []; if (quiet === 90 && host.classList.contains('heard')) { host.classList.remove('heard', 'ok'); msg.textContent = idle(); } if (!heard1 && Date.now() - since > 4000) { heard1 = true; msg.textContent = t('tnNone'); } return; }
      quiet = 0; heard1 = true; hist.push(hz); if (hist.length > 7) hist.shift(); if (hist.length < 3) return;
      hz = hist.slice().sort(function (a, b) { return a - b; })[hist.length >> 1];
      var m = 69 + 12 * Math.log2(hz / 440), target = fix != null ? fix : i.strings.reduce(function (a, b) { return Math.abs(b - m) < Math.abs(a - m) ? b : a; }), c = (m - target) * 100;
      tn.textContent = noteShort(Music.nameOf(target)); nd.style.left = 50 + Math.max(-48, Math.min(48, c * .96)) + '%';
      var d = Math.abs(c), ok = d <= 6, now = Date.now(), st = ok ? 1 : d > 12 ? 2 : 0; host.classList.toggle('ok', ok); host.classList.add('heard');
      // a string that stays on its note for half a second gets its check, and loses it when it is heard off the note as long
      if (was[0] !== target + st / 10) was = [target + st / 10, now]; else if (now - was[1] > 500 && st && !!tuned[target] !== (st === 1)) { if (st === 1) tuned[target] = 1; else delete tuned[target]; marks(); if (all()) Music.chime(); }
      msg.innerHTML = ok ? (all() ? t('tnAll', { n: N }) : t('good')) + ' ✓' : t(c < 0 ? (d > 60 ? 'tnFarL' : 'low') : d > 60 ? 'tnFarH' : 'high') + '<small>' + t('tnCent', { n: (c > 0 ? '+' : '−') + Math.min(999, Math.round(d)) }) + '</small>';
      host.querySelectorAll('[data-m]').forEach(function (b) { b.classList.toggle('near', +b.dataset.m === target); });
    });
    function all() { return i.strings.every(function (m) { return tuned[m]; }); }
    function marks() { host.querySelectorAll('[data-m]').forEach(function (b, k) { var on = !!tuned[b.dataset.m]; b.classList.toggle('tuned', on); b.querySelector('small').textContent = t('string', { n: N - k }) + (on ? ' ✓' : ''); }); }
    cleanup.push(mic.stop);
    function off() { mic.stop(); keepAwake(Clock.on); mb.textContent = t('micOn'); mb.classList.add('primary'); lev.hidden = true; host.classList.remove('heard', 'ok'); msg.textContent = all() ? idle() : t('tnStart'); host.querySelectorAll('.near').forEach(function (b) { b.classList.remove('near'); }); }
    mb.onclick = function () { if (mic.on) return off(); stopSound(); quiet = 0; heard1 = false; since = Date.now(); tuned = {}; marks(); mic.start().then(function () { mb.textContent = t('micOff'); mb.classList.remove('primary'); lev.hidden = false; msg.textContent = idle(); keepAwake(true); }).catch(function (e) { MicPick.open(e); msg.textContent = t('micErr'); }); };
    host.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () { var m = +b.dataset.m, off = fix === m; fix = off ? null : m; hist = []; host.classList.remove('heard', 'ok'); host.querySelectorAll('[data-m]').forEach(function (z) { z.classList.toggle('primary', !off && z === b); z.setAttribute('aria-pressed', !off && z === b); }); tn.textContent = off ? '–' : noteShort(Music.nameOf(m)); msg.textContent = mic.on || !off ? idle() : t('tnStart'); if (!off) Music.playNote(i.samples, m, 2.8); }; });
  }
  function pMetro(i) {
    var o = { bpm: S.bpm || 60, beats: S.beats || 4 };
    frame(i, 'tools', '<a class="back" href="' + href(i.id, 'tools') + '">' + Ic('left') + ' ' + t('tools') + '</a><h1>' + t('metro') + '</h1><div class="card tuner"><div class="tn" id="bv"></div><p class="muted">bpm</p><div class="beats"></div><input type="range" min="30" max="180" id="br" aria-label="' + t('speed') + '"><div class="row center"><button class="btn icon" data-d="-1">−</button><button class="btn primary lg" id="mg">' + Ic('play') + ' ' + t('playBtn') + '</button><button class="btn icon" data-d="1">+</button></div><label class="barsel">' + t('beats') + ' <select id="bb">' + [2, 3, 4, 6].map(function (n) { return '<option' + (n === o.beats ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label></div>');
    var m = new Music.Metronome(function () { return o; }, function (k) { app.querySelectorAll('.beats i').forEach(function (e, z) { e.classList.toggle('on', z === k); }); });
    function p() { $('#bv').textContent = o.bpm; $('#br').value = o.bpm; $('.beats').innerHTML = new Array(o.beats + 1).join('<i></i>'); S.bpm = o.bpm; S.beats = o.beats; Store.settings(); }
    $('#br').oninput = function () { o.bpm = +this.value; p(); }; $('#bb').onchange = function () { o.beats = +this.value; p(); };
    app.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { o.bpm = Math.max(30, Math.min(180, o.bpm + +b.dataset.d)); p(); }; });
    $('#mg').onclick = function () { m.toggle(); keepAwake(m.on); this.innerHTML = m.on ? Ic('stop') + ' ' + t('stop') : Ic('play') + ' ' + t('playBtn'); }; cleanup.push(function () { m.stop(); keepAwake(false); }); p();
  }
  function pNotes(i) {
    return load([pieces(i), indexOf(i)]).then(function (r) {
      var n = nextOf(i, r[1]), upto = n ? n.w : 99, pool = {}, right = 0, asked = 0, mode = 'inst', cur;
      Object.keys(r[0]).forEach(function (id) { var e = r[0][id]; if (e.events && e.week <= Math.max(2, upto)) Music.normalize(id, e, i).events.forEach(function (ev) { ev.notes.forEach(function (x) { pool[x.string ? x.string + ':' + x.fret : x.midi] = x; }); }); });
      if (i.strings) i.strings.forEach(function (m, k) { var s = i.strings.length - k; pool[s + ':0'] = { string: s, fret: 0, midi: m }; });
      pool = Object.keys(pool).map(function (k) { return pool[k]; });
      // full scores carry no note list here: ask over five octaves, up to the ledger lines a reader of this level meets
      var wide = !pool.length; if (wide) for (var m = 36; m <= 88; m++) pool.push({ midi: m });
      frame(i, 'tools', '<a class="back" href="' + href(i.id, 'tools') + '">' + Ic('left') + ' ' + t('tools') + '</a><h1>' + t('notes') + '</h1><div class="card tuner"><div class="seg" role="group" aria-label="' + t('notes') + '"><button data-md="inst" class="on" aria-pressed="true">' + t('onInst') + '</button><button data-md="staff" aria-pressed="false">' + t('onStaff') + '</button></div><p>' + t('whichPos') + '</p><div id="q"></div><div class="ans"></div><p class="tmsg" role="status"></p><p class="small muted"><span id="sc"></span> ' + t(wide ? 'notesWide' : 'notesOnly') + '</p></div>');
      function ask() {
        var x; do { x = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && x === cur); cur = x; var nm = Music.spell(x).name;
        $('#q').innerHTML = mode === 'staff' ? Music.staffNote(x) : i.view === 'keyboard' ? Music.keyboard([{ midi: x.midi, label: '?', cls: x.midi < 60 ? 'L' : 'R' }], innerWidth < 560 ? [x.midi - 8, x.midi + 8] : [Math.min(x.midi, 55), Math.max(x.midi, 72)]) : Music.fretboard([{ string: x.string, fret: x.fret, label: '?' }], 4);
        var opts = {}; pool.forEach(function (p) { opts[Music.spell(p).name] = 1; }); 'CDEFGAB'.split('').forEach(function (c) { opts[c] = 1; });
        $('.ans').innerHTML = Object.keys(opts).sort(function (a, b) { return 'CDEFGAB'.indexOf(a[0]) - 'CDEFGAB'.indexOf(b[0]) || a.length - b.length; }).map(function (o) { return '<button class="btn" data-a="' + o + '">' + noteLabel(o) + '</button>'; }).join(''); $('.tmsg').textContent = '';
        app.querySelectorAll('[data-a]').forEach(function (b) {
          b.onclick = function () {
            asked++; var ok = b.dataset.a === nm; if (ok) right++; Music.playNote(i.samples, x.midi, 2); $('#sc').textContent = t('score', { a: right, b: asked }) + Lang.mark('.');
            app.querySelectorAll('[data-a]').forEach(function (z) { z.disabled = true; if (z.dataset.a === nm) z.classList.add('primary'); }); $('.tmsg').innerHTML = (ok ? '<b class="ok-ink">' + t('right') + '</b> ' : t('itIs', { n: '<b>' + noteLabel(nm) + '</b>' }) + ' ') + '<button class="btn sm" id="nq">' + t('nextQ') + ' ' + Ic('right') + '</button>'; $('#nq').onclick = ask; $('#nq').focus();
          };
        });
      }
      app.querySelectorAll('[data-md]').forEach(function (b) { b.onclick = function () { mode = b.dataset.md; app.querySelectorAll('[data-md]').forEach(function (z) { z.classList.toggle('on', z === b); z.setAttribute('aria-pressed', z === b); }); ask(); }; }); ask();
    });
  }

  function pProgress(i) {
    return load([indexOf(i)]).then(function (r) {
      var tot = 0, dn = 0; Object.keys(P.log).forEach(function (d) { var x = Day.secs(d); tot += x; if (x >= 30) dn++; });
      var done = Object.keys(P.done).filter(function (x) { return x.indexOf(i.id + '/') === 0; }).length;
      frame(i, 'progress', '<div class="hero"><h1>' + t('progress') + '</h1></div><div class="stats"><div class="card"><b>' + (tot && tot < 60 ? '&lt; ' + t('min', { n: 1 }) : Week.time(mins(tot))) + '</b><span class="muted small">' + t('total') + '</span></div><div class="card"><b>' + dn + '</b><span class="muted small">' + t('daysP') + '</span></div><div class="card"><b>' + done + '/' + sessions(r[0]).length + '</b><span class="muted small">' + esc(t('sess', { i: S.lang === 'vi' || S.lang === 'es' ? L(i.name).toLowerCase() : L(i.name) })) + '</span></div></div>' +
        (function () { var nx = nextOf(i, r[0]); return '<div class="grid2 top">' + (nx ? '<div class="card next"><h4>' + t('next') + '</h4><h2>' + esc(Whole(L(nx.d.title))) + '</h2><p class="muted">' + t('week', { n: nx.w }) + '\u00a0· ' + t('session', { n: nx.s }) + '\u00a0· ' + t('min', { n: nx.d.minutes }) + '</p><a class="btn primary" href="' + href(i.id, 'week', nx.w, nx.s) + '">' + t(done ? 'cont' : 'startS') + '</a></div>' : '') + weekDots() + '</div>'; })() +
        App.last14(P) + '<div class="card" id="tk"></div>');
      var again = function () { Takes.mine().then(function (all) { all.reverse(); takeList($('#tk'), all, again); if (!all.length) $('#tk').innerHTML = '<h3>' + t('recs') + '</h3><p class="muted">' + t('noRecs') + '</p>'; return App.others(all.map(function (x) { return x.rid; })).then(function (h) { if (!h || !$('#tk')) return; if (!all.length) $('#tk').innerHTML = '<h3>' + t('recs') + '</h3>'; $('#tk').insertAdjacentHTML('beforeend', h); }); }); }; again();
    });
  }
  function pMissing() { frame(null, '', '<div class="card"><h1 class="h2">' + t('notFound') + '</h1><a class="btn" href="#/">' + t('home') + '</a></div>'); }

  // ------------------------------------------------------------------ router
  // back from a piece or a lesson: the list stands where it was left
  var spot1 = null, from1 = '', spots = {}, at0 = '', left0 = 0, back1 = false; addEventListener('scroll', function () { if (at0 === location.hash) left0 = scrollY; }, { passive: true });
  var moved = 0; ['touchstart', 'wheel', 'keydown'].forEach(function (n) { addEventListener(n, function () { moved = Date.now(); }, { passive: true }); });
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a.recrow,.recrow a')) { App.played = Date.now(); Music.audio(); } });
  var moved1 = false;
  function route(keep) {
    var y = scrollY, my = ++token, here = location.hash; if (at0 !== here) { spots[at0] = left0; back1 = at0.indexOf(here.replace(/\/(pieces|lessons)$/, '') + '/') === 0 && /\/(pieces|lessons)$/.test(here) || here === from1 && /\/play\//.test(at0);
      if (/\/play\//.test(here)) { if (at0 && !/\/play\/|^#\/settings/.test(at0)) from1 = at0; } else if (!/^#\/settings/.test(here)) from1 = ''; } else back1 = false; at0 = here; stopSound(); cleanup.splice(0).forEach(function (f) { f(); }); modal.innerHTML = '';
    var a = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent), i = INSTRUMENTS.filter(function (x) { return x.id === a[0]; })[0], p;
    if (i) Day.def = i.goal || Day.start;                             // the parts of a page are made before its frame
    var run = function () {
      Clock.off = a[0] === 'family'; if (!a[0]) return pHome(); if (a[0] !== 'daily' && a[0] !== 'plan' && a[0] !== 'events' && App.pages[a[0]]) return App.pages[a[0]](a); if (!i) return pMissing();
      if (!a[1]) return App.pages.daily(i); if (a[1] === 'lessons') return pInst(i); if (a[1] === 'plan') return App.pages.plan(i); if (a[1] === 'events' && i.events) return App.pages.events(i);
      if (a[1] === 'week' && +a[2]) return +a[3] ? pSession(i, +a[2], +a[3]) : pWeek(i, +a[2]);
      if (a[1] === 'pieces') return pPieces(i); if (a[1] === 'play' && a[2]) return pPlay(i, a[2], a[3] === 'fix');
      if (a[1] === 'tools') return a[2] === 'tuner' ? pTuner(i) : a[2] === 'metronome' ? pMetro(i) : a[2] === 'notes' ? pNotes(i) : pTools(i);
      if (a[1] === 'progress') return pProgress(i);
      return pMissing();
    };
    try { p = Promise.resolve(run()); } catch (e) { p = Promise.reject(e); }
    return p.catch(function (e) { console.error(e); if (my === token) frame(i, i ? { lessons: 'learn', week: 'learn', plan: 'learn', pieces: 'pieces', play: 'pieces', tools: 'tools', progress: 'progress', events: 'events' }[a[1]] || 'daily' : '', '<div class="card"><p>' + t('failed') + '</p><div class="row nomt"><button class="btn primary" id="tryag">' + t('tryAg') + '</button><a class="btn" href="' + (i ? href(i.id) : '#/') + '">' + t('home') + '</a></div></div>'); if (my === token) { $('#tryag').onclick = function () { route(); }; var back2 = function () { route(); }; addEventListener('online', back2); cleanup.push(function () { removeEventListener('online', back2); }); } }).then(function () { if (my === token) { scrollTo(0, keep === true ? y : back1 ? spots[here] || 0 : 0); if (keep !== true && moved1) toTop(); moved1 = true; } left0 = scrollY;
      // Safari can finish a movement of the last page after this, and a sheet must begin at its first line
      if (my === token && keep !== true && /\/play\//.test(here)) { var t0 = Date.now(); setTimeout(function () { if (my === token && scrollY && moved < t0) scrollTo(0, 0); }, 350); } });
  }
  // what the other page files use
  window.App = { pages: {}, top: toTop, load: load, pieces: pieces, openEx: openEx, frame: frame, indexOf: indexOf, sheets: sheets, nextOf: nextOf, sessions: sessions, key: key, href: href, mount: mount, cleanup: cleanup, shown: SHOWN, get: get, version: V, route: route,
    dotKey: function () { return '<p class="legend small"><span class="c-full">' + t('st_full') + '</span><span class="c-half">' + t('st_part') + '</span><span class="c-off">' + t('offDay') + '</span><span class="c-now">' + t('today') + '</span></p>'; },
    last14: function (p) {
      var ds = [], mx = 10; for (var k = 13; k >= 0; k--) { var d = Store.addDays(-k), m = mins(Day.secs(d, p)); mx = Math.max(mx, m); ds.push([d, m]); }
      return '<div class="card"><h3>' + t('last14') + '</h3>' + (ds.some(function (x) { return x[1]; }) ? '<div class="barsx">' + ds.map(function (x) { return '<div>' + (x[1] ? '<span>' + x[1] + '</span><i style="height:' + Math.max(2, Math.round(x[1] / mx * 90)) + 'px"></i>' : '') + '<small>' + +x[0].slice(8) + '</small></div>'; }).join('') + '</div>' : '<p class="muted">' + t('noMin') + '</p>') + '</div>';
    },
    course: function (id) { return INSTRUMENTS.filter(function (x) { return x.id === id; })[0] || SHOWN[0]; },
    download: function (blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); },
    // [[course, index, library]] -> function(progress key) -> title
    names: function () { return Promise.all(INSTRUMENTS.map(function (i) { return Promise.all([indexOf(i).catch(function () { return { pieces: [], weeks: [] }; }), sheets(i)]).then(function (r) { return [i, r[0], r[1]]; }); })).then(App.namer); },
    namer: function (l) { var m = {}; l.forEach(function (x) { x[1].pieces.concat(x[2]).forEach(function (p) { m[x[0].id + '/' + p.id] = L(p.title); }); }); return function (k) { return Whole(m[k] || (P.grades[k] || {}).name || k.split('/').pop()); }; }
  };
  // when the learner last moved the page by hand
  App.moved = 0; ['wheel', 'touchmove'].forEach(function (n) { addEventListener(n, function () { App.moved = Date.now(); }, { passive: true }); }); addEventListener('keydown', function (e) { if (/^(Page|Arrow)(Up|Down)$|^(Home|End)$/.test(e.key)) App.moved = Date.now(); });
  // in the iPad and iPhone app the clock stands on a bar of its own above the page: no halves of buttons under it while the header leaves
  if (window.MusicNative || navigator.standalone) addEventListener('scroll', function () { document.documentElement.classList.toggle('left', scrollY > 6); }, { passive: true });
  addEventListener('hashchange', route); addEventListener('DOMContentLoaded', route);
  // a recording that was cut off when the app closed is there again: on its own page it is graded right away, elsewhere a line leads to it
  addEventListener('load', function () { Draft.rescue().then(function (x) {
    if (!x || x.who !== S.who) return; var to = '#/' + (/\/free-\d+-\d+$/.test(x.key) ? x.key.replace(/\/free-(\d+)-(\d+)$/, '/week/$1/$2') : x.key.replace('/', '/play/'));
    function go(open) { App.wanted = open ? S.unseen : null; Unseen(); if (!open) return; if (location.hash !== to) location.hash = to; else if (!isPractising() && !document.querySelector('.rvbar:not([hidden]), .grading')) route(); }
    if (location.hash === to) go(true); else Line(t('recBack'), { stay: true, to: to, then: go });
  }).catch(function () {}); });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hash === '#sw')) addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  // a newer release is out (said by sw.js, or seen by js/offline.js): a page that stayed open loads it by itself, because an older version can show
  // things that a newer one corrected. Right away when somebody comes back to the page and has not touched it yet; else after three quiet minutes,
  // but not on a sheet or a lesson, which may be read while playing. Never while something runs, is typed or is open.
  var newer = '', tried = [], seen = Date.now(), touched = 0; try { tried = (sessionStorage.getItem('study.release') || '').split('@'); } catch (e) { /* private window */ }
  function typing() { return /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName) || [].some.call(document.querySelectorAll('#app textarea, #app input[type=text], #app input[type=search]'), function (x) { return x.value !== x.defaultValue; }); }
  function quiet() { return navigator.onLine && Real.idle() && !isPractising() && !isPractising('grade') && !Clock.on && !typing() && !modal.innerHTML && !document.querySelector('#app iframe, #app progress:not([hidden])'); }
  function fresh() {
    // a reload that still brought the old version (the site hands out copies for some minutes) is tried again after ten minutes
    if (!newer || tried[0] === newer && !(Date.now() - tried[1] > 6e5) || !quiet()) return;
    if (!(document.hidden || touched < seen && Date.now() - seen < 15000 || Date.now() - Clock.last() > 3 * 60000 && !/\/(play|week)\//.test(location.hash))) return;
    try { sessionStorage.setItem('study.release', newer + '@' + Date.now()); } catch (e) { return; } newer = ''; Store.now(); location.reload();
  }
  App.newer = function (v) { if (+v > +V && V !== '1') { newer = String(v); fresh(); } };
  ['pointerdown', 'keydown', 'wheel'].forEach(function (n) { addEventListener(n, function () { touched = Date.now(); }, { passive: true, capture: true }); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { seen = Date.now(); fresh(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.release) App.newer(e.data.release); });
  setInterval(fresh, 15000);
})();
