/* Only in the App Store version of our own app (window.MUSIC_STORE, set by the app before the page loads). Everything is inside the app there. This file holds what
   takes the place of the website's ways: sync through iCloud, loading the sheets whose license keeps them out of the app, videos in the app's own player,
   the question before "Ask my AI", and the page with all licenses. On the website it does nothing. */
(function () {
  'use strict';
  if (!window.SHOP) return;
  var A = window.App, SITE = 'https://minh-tin-duong.github.io/music-self-study/', modal = document.getElementById('modal');
  function out(url, name) { return '<a target="_blank" rel="noopener" href="' + url + '">' + name.replace(/([^ \u00a0]+)$/, '<span class="nobr">$1 ' + Ic('ext') + '</span>') + '</a>'; }

  // ------------------------------------------------------------------ Settings: sync through iCloud
  var said = '';                                         // stays in view when the page is drawn again
  A.cloudSet = {
    state: function (on) { return on ? null : t(Sync.info().ended ? 'csEnded' : 'setSync0'); },
    html: function (on, c) {
      var note = '<p role="status" id="cloudm">' + said + '</p>'; said = '';
      if (!on) return '<p>' + t('csIntro') + '</p><p>' + t('csWhat') + '</p><p><b>' + t('csChild') + '</b></p><button class="btn primary" data-cloud="on">' + t('csOn') + '</button>' + note + '<p class="small muted">' + t('csGot') + '</p>';
      var guest = c.role === 'guest';
      return '<div class="row">' + (guest ? '' : '<button class="btn primary" data-cloud="invite">' + t('csInvite') + '</button>') + '<button class="btn" id="now">' + t('syNow') + '</button></div>' + (c.people && !guest ? '<p>' + t('csPeople', { n: c.people }) + '</p>' : '') + '<p class="small muted">' + t(guest ? 'csGuest' : 'csInvN') + '</p>' + note +
        '<details class="more"><summary>' + t('syAbout') + '</summary><p>' + t('csWhat') + '</p></details><details class="more"><summary>' + t('csEnd') + '</summary>' +
        '<button class="btn" data-cloud="off" data-ask="syOffSure">' + t('syOff') + '</button><p class="small muted">' + t('syOffN') + '</p><button class="btn" data-cloud="erase" data-ask="' + (guest ? 'csLeave2' : 'csErase2') + '">' + t(guest ? 'csLeave' : 'csErase') + '</button><p class="small muted">' + t(guest ? 'csLeaveN' : 'csEraseN') + '</p></details>';
    },
    wire: function (root) {
      var m = root.querySelector('#cloudm'), now = root.querySelector('#now'), l = [].slice.call(root.querySelectorAll('[data-cloud]')); if (now) now.onclick = function () { var s = root.querySelector('#systate'); if (s) s.textContent = t('loading'); Sync.run(); };
      l.forEach(function (b) {
        b.onclick = function () {
          var k = b.dataset.cloud; if (b.dataset.ask && !sure(b)) { b.textContent = t(b.dataset.ask); b.classList.add('danger'); return; }
          l.forEach(function (x) { x.disabled = true; }); m.textContent = t('loading');
          Sync.shop[k]().then(function () { said = ''; }, function (e) { said = '<span class="bad-ink">' + t('syErr_' + (e && e.full ? 'full' : e && e.auth ? 'auth' : e && e.limit ? 'wait' : navigator.onLine ? 'net' : 'off')) + '</span>'; }).then(function () { if (m.isConnected) A.route(true); });
        };
      });
    }
  };
  // the numbers of people change while Apple's window for invitations is open, and sync can end from outside
  Sync.onended = function () { if (/^#\/settings/.test(location.hash) && !modal.innerHTML) A.route(true); else Line(t('csEnded'), { stay: true }); };
  // somebody opened an invitation on this device: the family's learners arrive first, then the page asks who practices here
  addEventListener('cloudjoined', function () { A.joining = Sync.shop.joined(); if (/^#\/join/.test(location.hash)) A.route(); else location.hash = '#/join'; });

  // ------------------------------------------------------------------ Settings: the sheets that come from the website
  var busy = null, part = 0;
  function list() { return fetch('content/open.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
  // six at a time, in any order
  function each(l, f) { l = l.slice(); function one() { var x = l.shift(); return x ? Promise.resolve(f(x)).then(one) : null; } return Promise.all([one(), one(), one(), one(), one(), one()]); }
  function missing() { var out1 = []; return list().then(function (l) { return each(l, function (x) { return fetch(x[0], { method: 'HEAD' }).then(function (r) { return r.ok; }, function () { return false; }).then(function (ok) { if (!ok) out1.push(x); }); }).then(function () { return { all: l.length, l: out1 }; }); }); }
  function size(l) { return l.reduce(function (n, x) { return n + x[1]; }, 0); }
  function loadAll(l) {
    var total = size(l) || 1, got = 0; part = 0;
    return busy = busy || each(l, function (x) { return fetch(x[0]).then(function (r) { if (!r.ok) throw new Error(x[0] + ' ' + r.status); return r.arrayBuffer(); }).then(function () { got += x[1]; part = got / total; }); }).then(function () { busy = null; }, function (e) { busy = null; throw e; });
  }
  A.offline = {
    html: function () { return '<p>' + t('opT') + '</p><p class="opn" role="status">' + t('loading') + '</p><progress max="1" value="0" hidden></progress><button class="btn" hidden></button>'; },
    wire: function (root) {
      var g = root.querySelector('#offline'); if (!g) return; var say = g.querySelector('.opn'), bar = g.querySelector('progress'), b = g.querySelector('button'), looked = false;
      function run(l) {
        b.hidden = true; bar.hidden = false; say.textContent = t('opGo'); var iv = setInterval(function () { bar.value = part; }, 200);
        loadAll(l).then(look, function (e) { console.warn(e); return look(t(e && e.name === 'QuotaExceededError' ? 'offFull' : 'offBad')); }).then(function () { clearInterval(iv); bar.hidden = true; });
      }
      function look(bad) {
        return missing().then(function (r) {
          say.innerHTML = r.l.length ? t('opHave', { a: r.all - r.l.length, b: r.all }) + (bad ? '<br><span class="bad-ink">' + bad + '</span>' : '') : '<span class="ok-ink">' + Ic('check') + ' ' + t('opDone') + '</span>';
          b.hidden = !r.l.length; b.textContent = t('opB', { n: Math.max(1, Math.round(size(r.l) / 1e6)) }); b.onclick = function () { if (!navigator.onLine) { look(t('offBad')); return; } run(r.l); };
        }, function (e) { console.warn(e); say.textContent = t('failed'); });
      }
      function first() { if (looked || !g.open) return; looked = true; if (busy) run([]); else look(); }
      g.addEventListener('toggle', first); first();
    }
  };

  // ------------------------------------------------------------------ a lesson video in the app's own player
  A.playVideo = function (box, x) {
    var was = box.innerHTML; box.querySelector('button').disabled = true; A.video = true;
    window.MusicNative.playVideo({ id: x.yt, start: +x.s || 0, end: +x.e || 0, title: x.t, lang: Lang.loc }).then(function () { box.innerHTML = was; }, function (e) {
      console.warn(e); box.innerHTML = '<p>' + t('vidDead') + ' <button class="btn sm">' + t('tryAg') + '</button></p>'; box.querySelector('button').onclick = function (z) { z.stopPropagation(); box.innerHTML = was; };
    }).then(function () { A.video = false; });
  };

  // ------------------------------------------------------------------ before the first question to an AI chat, for each learner
  var ask = window.askAI;
  window.askAI = function (text) {
    if (P.set.aiOk) return ask(text);
    dialog('<h2>' + t('aiQ') + '</h2><p>' + t('aiT') + '</p><p>' + t('aiW') + '</p><p class="small muted">' + t('aiB') + '</p><div class="row center"><button class="btn" data-x>' + t('aiNo') + '</button><button class="btn primary" data-y>' + t('aiYes') + '</button></div>');
    modal.querySelector('[data-x]').onclick = function () { modal.innerHTML = ''; };
    modal.querySelector('[data-y]').onclick = function () { P.set = Object.assign({}, P.set, { aiOk: Date.now(), t: Date.now() }); Store.progress(); ask(text); };
  };

  // ------------------------------------------------------------------ the links at the end of Settings, and the page with all licenses
  A.links = function () {
    var q = '?lang=' + S.lang;
    return '<ul class="lcl small"><li>' + out(SITE + 'privacy.html' + q, t('lcP')) + '</li><li>' + out(SITE + 'support.html' + q, t('lcH')) + '</li><li><a href="#/licenses">' + t('lcT') + '</a></li><li>' + out('https://www.youtube.com/t/terms', t('lcY')) + '</li><li>' + out('https://policies.google.com/privacy', t('lcG')) + '</li></ul>';
  };
  // name, whose work, license, file with its text
  var USED = [
    ['FluidR3 GM', 'Frank Wen', 'MIT', 'fluidr3'], ['OpenSheetMusicDisplay', 'PhonicScore', 'BSD 3-Clause', 'osmd'], ['VexFlow', 'Mohit Muthanna Cheppudira', 'MIT', 'vexflow'], ['JSZip', 'Stuart Knightley, David Duponchel, Franz Buchinger, António Afonso', 'MIT', 'jszip'],
    ['Bravura', 'Steinberg Media Technologies', 'SIL Open Font License 1.1', 'bravura'], ['Basic Pitch', 'Spotify', 'Apache 2.0', 'apache-2.0'], ['TensorFlow.js', 'Google', 'Apache 2.0', 'apache-2.0'], ['PDF.js', 'Mozilla Foundation', 'Apache 2.0', 'apache-2.0'], ['qrcode-generator', 'Kazuhiko Arase', 'MIT', 'qrcode-generator']
  ];
  A.pages.licenses = function () {
    return A.load([A.get('content/sheets/index.json')].concat(A.shown.map(A.pieces))).then(function (r) {
      var seen = {}, l = []; r[0].concat.apply(r[0], r.slice(1).map(function (m) { return Object.keys(m).map(function (k) { return m[k]; }); })).forEach(function (x) { var k = x.credit && (x.credit.en || x.credit); if (!k || seen[k]) return; seen[k] = 1; l.push(x); });
      A.frame(null, '', '<a class="back" href="#/settings">' + Ic('left') + ' ' + t('settings') + '</a><div class="hero"><h1>' + t('lcT') + '</h1><p class="muted">' + t('lcI') + '</p></div><h2>' + t('lcS') + '</h2>' + USED.map(function (x) {
        return '<div class="card lcc"><b>' + x[0] + '</b><br><span class="small muted">' + x[1] + '\u00a0· ' + x[2] + '</span><details class="more" data-lic="' + x[3] + '"><summary>' + t('lcL') + '</summary><pre class="small">' + t('loading') + '</pre></details></div>';
      }).join('') + '<h2>' + t('lcM') + '</h2><ul class="lcl small">' + l.map(function (x) { return '<li>' + esc(L(x.credit).replace(/\b(CC0|CC|BY|BY-SA) (?=BY|\d\.\d)/g, '$1\u00a0').replace(/BY-SA/g, 'BY\u2011SA')) + (x.licenseUrl ? ' ' + out(esc(x.licenseUrl), esc(String(x.license).replace(/^(CC0?)-/, '$1\u00a0').replace(/-(\d\.\d)$/, '\u00a0$1'))) : '') + '</li>'; }).join('') + '</ul>');
      document.querySelectorAll('[data-lic]').forEach(function (d) { d.ontoggle = function () { if (d.dataset.lic) { var p = d.querySelector('pre'); fetch('vendor/licenses/' + d.dataset.lic + '.txt').then(function (x) { if (!x.ok) throw 0; return x.text(); }).then(function (x) { p.textContent = x; }, function () { p.textContent = t('failed'); }); d.dataset.lic = ''; } }; });
    });
  };
})();
