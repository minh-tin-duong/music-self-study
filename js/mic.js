/* The microphone: one place that asks for it, remembers which one to use on this device, shows a live level,
   and explains how to allow it when the browser or the system blocks it. Nothing is recorded or kept here. */
(function () {
  'use strict';
  var WANT = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  function get(c) { return navigator.mediaDevices.getUserMedia({ audio: c }); }
  function stopS(s) { if (s) s.getTracks().forEach(function (x) { x.stop(); }); }
  function device() {
    var u = navigator.userAgent, ipad = /Macintosh/.test(u) && navigator.maxTouchPoints > 1;
    return /iPhone|iPod|iPad/.test(u) || ipad ? 'ios' : /Android/.test(u) ? 'android' : /Mac/.test(u) ? (/Chrome|Chromium|Edg/.test(u) ? 'mac' : /Firefox/.test(u) ? 'other' : 'safari') : /Windows/.test(u) ? 'win' : 'other';
  }
  // blocked, none, busy or unsupported
  function why(e) { var n = (e && e.name) || ''; return n === 'NotAllowedError' || n === 'SecurityError' ? 'blocked' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'none' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'unsup'; }
  function help(kind) {
    var d = device(), app = window.MusicNative, k = kind === 'blocked' ? 'mh_' + (app ? 'app' : d) : 'mh_' + kind;
    return '<div class="mhelp"><p><b>' + t('mw_' + kind) + '</b></p>' + (kind === 'unsup' ? '' : '<ol class="todo">' + t(k).split('|').map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</ol>') + (kind === 'blocked' && app && typeof app.openSettings === 'function' ? '<p><button class="btn primary" data-sysset>' + t('mhOpen') + '</button></p>' + (app.host === 'mac' ? '' : '<p class="small muted">' + t('mhList') + '</p>') : '') + '</div>';
  }
  var Rec = window.MicPick = {
    why: why, device: device,
    // the chosen microphone, or the default one if it is not plugged in any more
    stream: function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error('unsupported'));
      var mine = window.Listen && Listen.share(); if (mine) return Promise.resolve(mine);
      if (!S.mic) return get(WANT);
      return get(Object.assign({ deviceId: { exact: S.mic } }, WANT)).catch(function (e) { if (why(e) === 'blocked') throw e; return get(WANT); });
    },
    button: function (cls) { return '<button class="btn ' + (cls || 'sm ghost') + '" data-mic>' + Ic('mic') + ' ' + t('micSet') + '</button>'; },
    // the panel: permission, choice, live level, try again, and what to do when it is blocked
    open: function (err, after, more) {
      var modal = document.getElementById('modal'), st = null, raf = 0, dead = false, node;
      stopSound(); dialog('<h2>' + t('micT') + '</h2><div class="micbox"></div><div class="row center"><button class="btn" data-again>' + Ic('redo') + ' ' + t('micAgain') + '</button><button class="btn primary" data-x>' + t('micDone') + '</button></div><p class="small muted">' + t('micNote') + '</p>');
      var dlg = modal.firstChild, box = modal.querySelector('.micbox');
      function close() { if (dead) return; dead = true; cancelAnimationFrame(raf); watch.disconnect(); if (node) node.disconnect(); stopS(st); Music.setMic(false); }
      var watch = new MutationObserver(function () { if (!dlg.isConnected) close(); }); watch.observe(modal, { childList: true });
      modal.querySelector('[data-x]').onclick = function () { modal.innerHTML = ''; close(); if (after) after(); };
      modal.querySelector('[data-again]').onclick = function () { start(); };
      function fail(e) { box.innerHTML = (more ? '<p>' + more + '</p>' : '') + help(why(e)); }
      function start() {
        cancelAnimationFrame(raf); if (node) node.disconnect(); stopS(st); st = null; box.innerHTML = '<p>' + t('micAsk') + '</p>'; Music.setMic(true);
        Rec.stream().then(function (s) { if (dead) return stopS(s); st = s; return navigator.mediaDevices.enumerateDevices().then(show); }).catch(fail);
      }
      function show(list) {
        var tr = st.getAudioTracks()[0], now = (tr.getSettings && tr.getSettings().deviceId) || '', mics = list.filter(function (d) { return d.kind === 'audioinput' && d.deviceId; });
        box.innerHTML = '<label class="micsel">' + t('micWhich') + ' <select>' + (mics.length ? mics : [{ deviceId: '', label: tr.label }]).map(function (d, i) { return '<option value="' + esc(d.deviceId) + '"' + (d.deviceId === now ? ' selected' : '') + '>' + esc(d.label || t('micN', { n: i + 1 })) + '</option>'; }).join('') + '</select></label><p>' + t('micPlay') + '</p><div class="level" role="img" aria-label="' + t('micLevel') + '"><i></i></div><p class="micsay" role="status">' + t('micQuiet') + '</p>';
        box.querySelector('select').onchange = function () { S.mic = this.value; Store.settings(); start(); };
        var ctx = Music.audio(), an = ctx.createAnalyser(), d = new Float32Array(1024), bar = box.querySelector('.level i'), say = box.querySelector('.micsay'), top = 0, t0 = Date.now(), ok = false; node = ctx.createMediaStreamSource(st); node.connect(an); an.fftSize = 1024;
        (function f() {
          if (dead || !box.isConnected) return; an.getFloatTimeDomainData(d); var m = 0; for (var i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); top = Math.max(m, top * .93);
          bar.style.width = Math.max(0, Math.min(100, 100 + 20 * Math.log10(top + 1e-6) * 1.9)) + '%'; bar.className = top > .97 ? 'hot' : '';
          if (!ok && top > .03) { ok = true; say.innerHTML = '<b class="ok-ink">' + Ic('check') + ' ' + t('micOk') + '</b>'; } else if (!ok && Date.now() - t0 > 6000) say.textContent = t('micSilent');
          raf = requestAnimationFrame(f);
        })();
      }
      if (err) fail(err); else start();
    }
  };
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-sysset]')) return MusicNative.openSettings(); var b = e.target.closest && e.target.closest('[data-mic]'); if (b && !isPractising()) Rec.open(); });
})();
