/* "Save for offline": copies a whole course (lessons, sheets, sounds and the listening model) into the app's saved files,
   then keeps that copy up to date. Videos and "Ask my AI" always need the internet. */
(function () {
  'use strict';
  var A = window.App, NAME = 'music-study-v1', busy = null;
  function have() { try { return JSON.parse(localStorage.getItem('study.offline')) || {}; } catch (e) { return {}; } }
  function keep(h) { localStorage.setItem('study.offline', JSON.stringify(h)); }
  function base() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }
  // a line at the top while there is no connection
  function net() { document.documentElement.classList.toggle('offline', !navigator.onLine); } addEventListener('online', net); addEventListener('offline', net); net();
  if (window.SHOP) return;                                   // there everything is inside the app: see js/shop.js
  function list() { return fetch('content/files.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
  function changed(files, id, h) { return files.core.concat(files[id] || []).filter(function (f) { return h.files[f[0]] !== f[2]; }); }
  function size(l) { return l.reduce(function (n, f) { return n + f[1]; }, 0); }
  function save(id, tick) {
    if (busy) return busy;
    return busy = Promise.all([list(), caches.open(NAME)]).then(function (r) {
      var h = have(); h.files = h.files || {}; h.courses = h.courses || {}; var todo = changed(r[0], id, h), total = size(todo) || 1, got = 0, k = 0;
      function one() {
        var f = todo[k++]; if (!f) return;
        // the fingerprint in the address skips older copies on the way
        return fetch(f[0] + '?h=' + f[2], { cache: 'no-cache' }).then(function (x) { if (x.status !== 200) throw new Error(f[0]); return r[1].put(base() + f[0], x); }).then(function () {
          if (f[0] === 'index.html') return fetch(base(), { cache: 'no-cache' }).then(function (x) { if (x.ok) return r[1].put(base(), x); });
        }).then(function () { h.files[f[0]] = f[2]; got += f[1]; if (k % 20 === 0) keep(h); if (tick) tick(got / total); return one(); });
      }
      return Promise.all([one(), one(), one(), one(), one(), one()]).then(function () { h.courses[id] = Date.now(); keep(h); }, function (e) { keep(h); throw e; });
    }).then(function () { busy = null; }, function (e) { busy = null; throw e; });
  }
  A.offline = {
    can: !!(window.caches && navigator.serviceWorker), save: save, saved: function (id) { return (have().courses || {})[id]; },
    html: function () {
      if (!A.offline.can) return '<p>' + t('offNo') + '</p>';
      return '<p>' + t('offT') + '</p>' + A.shown.map(function (i) { return '<div class="row between offrow" data-off="' + i.id + '"><span class="grow"><b>' + i.icon + ' ' + esc(L(i.name)) + Lang.mark(' (') + esc(L(i.level).toLowerCase()) + Lang.mark(')') + '</b> <small class="muted"></small><progress max="1" value="0" hidden></progress></span><button class="btn"></button></div>'; }).join('') + '<p role="status" id="offm" class="small"></p>' + (window.MusicNative ? '' : '<p class="small muted">' + t('offIos') + '</p>');
    },
    wire: function (root) {
      var rows = [].slice.call(root.querySelectorAll('[data-off]')); if (!rows.length) return; var msg = root.querySelector('#offm');
      function paint(files) {
        rows.forEach(function (d) {
          var id = d.dataset.off, at = A.offline.saved(id), todo = files ? changed(files, id, Object.assign({ files: {} }, have())) : [], mb = Math.max(1, Math.round(size(todo) / 1e6)), b = d.querySelector('button');
          d.querySelector('small').textContent = at && !todo.length ? '✓ ' + t('offSaved') : files ? t(at ? 'offNew' : 'offSize', { n: mb }) : ''; b.textContent = t(at && !todo.length ? 'offAgain' : at ? 'offUp' : 'offB'); b.hidden = !!at && !todo.length; b.disabled = !files;
          b.onclick = function () {
            var p = d.querySelector('progress'); p.hidden = false; rows.forEach(function (x) { x.querySelector('button').disabled = true; }); msg.textContent = t('offGo');
            save(id, function (x) { p.value = x; }).then(function () { msg.innerHTML = '<span class="ok-ink">' + t('offDone') + '</span>'; }, function (e) { console.warn(e); msg.textContent = t(e && e.name === 'QuotaExceededError' ? 'offFull' : 'offBad'); }).then(function () { p.hidden = true; paint(files); });
          };
        });
      }
      paint(null); list().then(paint, function () { msg.textContent = t('offNeedNet'); });
    }
  };
  // a saved course follows new versions by itself, quietly
  addEventListener('load', function () { setTimeout(function () { if (!A.offline.can || !navigator.onLine) return; var c = Object.keys(have().courses || {}); (function next() { var id = c.shift(); if (id) save(id).then(next, function () {}); })(); }, 8000); });
  // is there a newer version on the site? The page itself is asked past every cache
  var told = false;
  // a reload would end a recording, a grade that is being worked out, or a practice clock that is running
  function busyNow() { return isPractising() || isPractising('grade') || Clock.on || Real.active(); }
  function look() {
    if (!navigator.onLine || Ble.on()) return; // a reload would cut off a Bluetooth piano
    fetch('index.html?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (x) {
      var m = /js\/app\.js\?v=(\d+)/.exec(x); if (!m || +m[1] <= +A.version) return; A.newer(m[1]); if (told) return; told = true;
      var b = document.createElement('button'); b.className = 'newver'; b.innerHTML = Ic('redo') + ' ' + t('newVer'); b.onclick = function () { if (busyNow()) return; Store.now(); location.reload(); }; var see = function () { b.hidden = busyNow(); }; see(); setInterval(see, 500); document.body.appendChild(b);
    }).catch(function () {});
  }
  addEventListener('load', function () { setTimeout(look, 1500); }); document.addEventListener('visibilitychange', look); addEventListener('online', look); setInterval(look, 3 * 60000);
})();
